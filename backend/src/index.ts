import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import { MODES, Mode, fetchIsochrone } from './isochrone';
import { CATEGORIES, Category, photoUrl, searchPlaces } from './places';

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

// routes live in a plugin so they register after rate-limit has loaded and get wrapped by it
app.register(async api => {
  // the reachable area, for drawing
  api.post<{ Body: Trip }>('/isochrone', {
    schema: { body: { type: 'object', required: ['lat', 'lng', 'minutes', 'modes'], additionalProperties: false, properties: trip } },
  }, async (req, reply) => {
    const { lat, lng, minutes, modes } = req.body;
    try {
      return { shapes: await fetchIsochrone({ lat, lng }, minutes, modes) };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'isochrone_failed' });
    }
  });

  // places inside that area; recomputes the area server-side so a client can't send a huge fake polygon.
  // Billed (Google), so it gets its own tight limit (a route's config replaces the global limit).
  api.post<{ Body: Trip & { query?: string; categories?: Category[]; prices?: number[] } }>('/places/search', {
    config: { rateLimit: { max: 30, timeWindow: '1 hour' } },
    schema: {
      body: {
        type: 'object', required: ['lat', 'lng', 'minutes', 'modes'], additionalProperties: false,
        properties: {
          ...trip,
          query: { type: 'string', maxLength: 100 },
          categories: { type: 'array', maxItems: 4, uniqueItems: true, items: { enum: Object.keys(CATEGORIES) } },
          prices: { type: 'array', maxItems: 3, uniqueItems: true, items: { enum: [1, 2, 3] } },
        },
      },
    },
  }, async (req, reply) => {
    const { lat, lng, minutes, modes, ...opts } = req.body;
    try {
      return { places: await searchPlaces({ latitude: lat, longitude: lng }, minutes, modes, opts) };
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'search_failed' });
    }
  });

  // 302 to Google's keyless photo URL; each hit is a billed Photo call, hence the limit
  api.get<{ Querystring: { name: string; w: number } }>('/places/photo', {
    config: { rateLimit: { max: 150, timeWindow: '1 hour' } },
    schema: {
      querystring: {
        type: 'object', required: ['name'],
        properties: {
          name: { type: 'string', pattern: '^places/[A-Za-z0-9_-]+/photos/[A-Za-z0-9_-]+$' },
          w: { type: 'integer', minimum: 50, maximum: 1200, default: 400 },
        },
      },
    },
  }, async (req, reply) => {
    try {
      return reply.redirect(await photoUrl(req.query.name, req.query.w));
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: 'photo_failed' });
    }
  });
});

// 0.0.0.0 so a phone on the same Wi-Fi can reach it
app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 3000) });
