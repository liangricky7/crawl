import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { MODES, Mode, fetchIsochrone } from './isochrone';
import { CATEGORIES, SearchOpts, photoUrl, searchPlaces, withMinutes } from './places';

for (const k of ['TRAVELTIME_APP_ID', 'TRAVELTIME_API_KEY', 'GOOGLE_PLACES_API_KEY']) {
  if (!process.env[k]) {
    console.error(`Missing ${k}. Put it in the repo-root .env.`);
    process.exit(1);
  }
}

const app = Fastify({ logger: true });
// ponytail: per-IP, in-memory; move to per-user (auth) + shared store once accounts land in P2
app.register(rateLimit, { max: 30, timeWindow: '1 minute' });

type Trip = { lat: number; lng: number; minutes: number; modes: Mode[] };
const trip = {
  lat: { type: 'number', minimum: -90, maximum: 90 },
  lng: { type: 'number', minimum: -180, maximum: 180 },
  minutes: { type: 'integer', minimum: 1, maximum: 120 },
  modes: { type: 'array', minItems: 1, maxItems: 4, items: { enum: [...MODES] } },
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
  api.post<{ Body: Trip }>('/isochrone', { schema: { body: tripBody } }, async req => {
    const { lat, lng, minutes, modes } = req.body;
    return { shapes: await fetchIsochrone({ lat, lng }, minutes, modes) };
  });

  // places inside that area; recomputes the area server-side so a client can't send a huge fake polygon.
  // Billed (Google), so it gets its own tight limit (a route's config replaces the global limit).
  api.post<{ Body: Trip & SearchOpts }>('/places/search', {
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

  // travel minutes for places the app already has from an earlier search this session (TravelTime only, no Google)
  type Loc = { id: string; lat: number; lng: number };
  api.post<{ Body: Trip & { places: Loc[] } }>('/places/times', {
    config: { rateLimit: { max: 60, timeWindow: '1 hour' } },
    schema: {
      body: {
        ...tripBody,
        required: [...tripBody.required, 'places'],
        properties: {
          ...trip,
          places: {
            type: 'array', maxItems: 500,
            items: { type: 'object', required: ['id', 'lat', 'lng'], additionalProperties: false, properties: { id: { type: 'string', maxLength: 300 }, lat: trip.lat, lng: trip.lng } },
          },
        },
      },
    },
  }, async req => {
    const { lat, lng, minutes, modes, places } = req.body;
    const located = places.map(p => ({ id: p.id, location: { latitude: p.lat, longitude: p.lng }, minutes: {} }));
    const timed = await withMinutes({ latitude: lat, longitude: lng }, located, minutes, modes);
    return { minutes: Object.fromEntries(timed.map(p => [p.id, p.minutes])) }; // missing id = unreachable
  });

  // 302 to Google's keyless photo URL; each hit is a billed Photo call, hence the limit (~20 thumbnails per search).
  // Cached an hour so re-showing a row doesn't pay again; Google's photo links outlive that.
  api.get<{ Querystring: { name: string; w: number } }>('/places/photo', {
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

// 0.0.0.0 so a phone on the same Wi-Fi can reach it
app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 3000) });
