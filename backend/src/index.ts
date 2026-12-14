import Fastify, { FastifyReply, FastifyRequest } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { MODES, Mode, fetchIsochrone } from './isochrone';
import { CATEGORIES, SearchOpts, photoUrl, placeDetails, searchPlaces } from './places';

for (const k of ['TRAVELTIME_APP_ID', 'TRAVELTIME_API_KEY', 'GOOGLE_PLACES_API_KEY', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY']) {
  if (!process.env[k]) {
    console.error(`Missing ${k}. Put it in the repo-root .env.`);
    process.exit(1);
  }
}

declare module 'fastify' { interface FastifyRequest { user: string | null } }

// no automatic HEAD routes: each HEAD was a second billed call with its own rate-limit count
// trust X-Forwarded-For only from Caddy on the same machine, so req.ip is the phone's IP, not the proxy's
const app = Fastify({ logger: true, exposeHeadRoutes: false, trustProxy: '127.0.0.1' });
// counted per signed-in user, per IP otherwise; runs at preHandler so the user is known by then.
// ponytail: in-memory, so limits reset on restart and don't share across servers; add a Redis store when there's more than one
app.register(rateLimit, { max: 30, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: req => req.user ?? req.ip });

// who's calling, from the Supabase access token. Asks Supabase and remembers the answer 5 minutes;
// the pending lookup is shared, so a page of photo thumbnails costs one (a signed-out token keeps working up to 5 minutes).
// Down, slow (3s) or garbled Supabase = signed out. ponytail: verify the JWT locally against Supabase's JWKS if this shows up in latency
const lookup = (auth: string): Promise<string | null> =>
  fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY! }, signal: AbortSignal.timeout(3000),
  }).then(r => (r.ok ? r.json() : null)).then(u => u?.id ?? null).catch(() => null);
const users = new Map<string, { id: Promise<string | null>; until: number }>();
// unknown tokens each cost a Supabase call before the rate limiter runs, so cap them per IP per minute
const misses = new Map<string, number>();
setInterval(() => misses.clear(), 60_000).unref();
async function userOf(auth = '', ip: string): Promise<string | null> {
  if (!auth.startsWith('Bearer ')) return null;
  const hit = users.get(auth);
  if (hit && hit.until > Date.now()) return hit.id;
  const n = (misses.get(ip) ?? 0) + 1;
  misses.set(ip, n);
  if (n > 30) return null;
  if (users.size > 10000) users.clear(); // ponytail: crude bound; tokens expire hourly anyway
  const id = lookup(auth);
  users.set(auth, { id, until: Date.now() + 5 * 60_000 });
  if (!(await id)) users.delete(auth); // don't remember failures; a retry may succeed
  return id;
}
app.decorateRequest('user', null);
app.addHook('onRequest', async req => { req.user = await userOf(req.headers.authorization, req.ip); });
// billed routes (TravelTime, Google) need an account
const signedIn = async (req: FastifyRequest, reply: FastifyReply) => {
  if (!req.user) return reply.code(401).send({ error: 'sign_in_required' });
};

type Trip = { lat: number; lng: number; minutes: number; modes: Mode[] };
const trip = {
  lat: { type: 'number', minimum: -90, maximum: 90 },
  lng: { type: 'number', minimum: -180, maximum: 180 },
  minutes: { type: 'integer', minimum: 1, maximum: 120 },
  modes: { type: 'array', minItems: 1, maxItems: 4, uniqueItems: true, items: { enum: [...MODES] } },
};
const tripBody = { type: 'object', required: Object.keys(trip), additionalProperties: false, properties: trip };

// a thrown upstream failure (TravelTime, Google) becomes a 502; validation 400s and rate-limit 429s pass through
app.setErrorHandler((err: { statusCode?: number }, req, reply) => {
  if (err.statusCode && err.statusCode < 500) return reply.send(err);
  req.log.error(err);
  return reply.code(502).send({ error: 'upstream_failed' });
});

// routes live in a plugin so they register after rate-limit has loaded and get wrapped by it
app.register(async api => {
  api.post<{ Body: Trip }>('/isochrone', { onRequest: signedIn, schema: { body: tripBody } }, async req => {
    const { lat, lng, minutes, modes } = req.body;
    return { shapes: await fetchIsochrone({ lat, lng }, minutes, modes) };
  });

  // places inside that area; recomputes the area server-side so a client can't send a huge fake polygon.
  // Billed (Google), so it gets its own tight limit (a route's config replaces the global limit).
  api.post<{ Body: Trip & SearchOpts }>('/places/search', {
    onRequest: signedIn,
    config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
    schema: {
      body: {
        ...tripBody,
        properties: {
          ...trip,
          query: { type: 'string', maxLength: 100 },
          categories: { type: 'array', maxItems: 4, uniqueItems: true, items: { enum: Object.keys(CATEGORIES) } },
          prices: { type: 'array', maxItems: 3, uniqueItems: true, items: { enum: [1, 2, 3] } },
        },
      },
    },
  }, async req => {
    const { lat, lng, minutes, modes, ...opts } = req.body;
    return { places: await searchPlaces({ latitude: lat, longitude: lng }, minutes, modes, opts) };
  });

  // a saved place the app doesn't have loaded (billed Details call, made only when the user taps it)
  api.get<{ Params: { id: string } }>('/places/:id', {
    onRequest: signedIn,
    config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
    schema: { params: { type: 'object', properties: { id: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,300}$' } } } },
  }, async req => placeDetails(req.params.id));

  // 302 to Google's keyless photo URL; each hit is a billed Photo call, hence the limit (~20 thumbnails per search).
  // Cached an hour so re-showing a row doesn't pay again; Google's photo links outlive that.
  api.get<{ Querystring: { name: string; w: number } }>('/places/photo', {
    onRequest: signedIn,
    config: { rateLimit: { max: 600, timeWindow: '1 hour' } },
    schema: {
      querystring: {
        type: 'object', required: ['name'],
        properties: {
          name: { type: 'string', pattern: '^places/[A-Za-z0-9_-]+/photos/[A-Za-z0-9_-]+$' },
          w: { type: 'integer', minimum: 50, maximum: 1200, default: 400 },
        },
      },
    },
  }, async (req, reply) => reply.header('Cache-Control', 'public, max-age=3600').redirect(await photoUrl(req.query.name, req.query.w)));
});

// 0.0.0.0 so a phone on the same Wi-Fi can reach it; the Droplet sets HOST=127.0.0.1 so only Caddy can (HTTPS only)
app.listen({ host: process.env.HOST ?? '0.0.0.0', port: Number(process.env.PORT ?? 3000) });
