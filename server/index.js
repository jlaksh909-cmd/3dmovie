import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { SEED_CITIES, SEED_THEATERS, SEED_MOVIES, SEED_SCREENINGS } from './seedData.js';
import { loadEnvFile, createPersistentCache } from './services/cache.js';
import { enrichWith3DMetadata } from './movie3dMeta.js';
import { getNowPlayingMovies, getMovieDetailsById } from './services/tmdbService.js';
import { getShowtimesForMovie } from './services/showtimesService.js';
import { getTheatersForCity } from './services/theatersService.js';
import { buildShowtimeSeatsLayout, recommendSeatsForShowtime } from './services/seatsService.js';
import { parseBookMyShowInput } from './services/bmsImporter.js';
import {
  getPublicPaymentConfig,
  computeAuthoritativeOrder,
  createPaymentOrder,
  verifyPaymentProof,
} from './services/paymentService.js';
import { sendTicketConfirmationEmail } from './services/notificationService.js';
import { createBookingRepository, seedSqliteDatabase } from './db/repository.js';
import { createGroupRoomService } from './services/groupRoomService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(path.resolve(__dirname, '../.env'));

const DB_PATH = path.join(__dirname, 'cinema.db');
const PORT = Number(process.env.PORT || 4000);

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
const apiCache = createPersistentCache(db);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS theaters (
    id TEXT PRIMARY KEY,
    city TEXT NOT NULL,
    chain TEXT NOT NULL,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    distance TEXT NOT NULL,
    amenities_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS movies (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    genre TEXT NOT NULL,
    rating TEXT NOT NULL,
    score TEXT NOT NULL,
    likes_pct INTEGER NOT NULL,
    votes_label TEXT NOT NULL,
    duration TEXT NOT NULL,
    languages_json TEXT NOT NULL,
    format TEXT NOT NULL,
    auditorium_id TEXT NOT NULL,
    accent TEXT NOT NULL,
    poster_gradient TEXT NOT NULL,
    screen_theme TEXT NOT NULL,
    tagline TEXT NOT NULL,
    showtimes_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS screenings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movie_id TEXT NOT NULL,
    theater_id TEXT NOT NULL,
    auditorium_id TEXT NOT NULL,
    language TEXT NOT NULL,
    times_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bookings (
    confirmation_code TEXT PRIMARY KEY,
    user_email TEXT NOT NULL,
    theater_id TEXT NOT NULL,
    theater_json TEXT NOT NULL,
    auditorium_id TEXT NOT NULL,
    auditorium_json TEXT NOT NULL,
    movie_id TEXT NOT NULL,
    movie_json TEXT NOT NULL,
    showtime TEXT NOT NULL,
    date_id TEXT NOT NULL,
    date_label TEXT NOT NULL,
    show_key TEXT NOT NULL,
    seats_json TEXT NOT NULL,
    total REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    promo_code TEXT,
    payment_method TEXT NOT NULL,
    has_snacks INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS booked_seats (
    show_key TEXT NOT NULL,
    seat_id TEXT NOT NULL,
    user_email TEXT NOT NULL,
    booking_code TEXT NOT NULL,
    PRIMARY KEY (show_key, seat_id)
  );
`);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, keyHex] = String(stored || '').split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function seedIfNeeded() {
  // Always sync latest catalog seed cleanly
  const upsertTheater = db.prepare(`
    INSERT OR REPLACE INTO theaters (id, city, chain, name, location, distance, amenities_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of SEED_THEATERS) {
    upsertTheater.run(t.id, t.city, t.chain, t.name, t.location, t.distance, JSON.stringify(t.amenities));
  }

  const upsertMovie = db.prepare(`
    INSERT OR REPLACE INTO movies
    (id, title, genre, rating, score, likes_pct, votes_label, duration, languages_json, format, auditorium_id, accent, poster_gradient, screen_theme, tagline, showtimes_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const m of SEED_MOVIES) {
    upsertMovie.run(
      m.id,
      m.title,
      m.genre,
      m.rating,
      m.score,
      m.likesPct,
      m.votesLabel,
      m.duration,
      JSON.stringify(m.languages),
      m.format,
      m.auditoriumId,
      m.accent,
      m.posterGradient,
      m.screenTheme,
      m.tagline,
      JSON.stringify(m.showtimes)
    );
  }

  db.exec('DELETE FROM screenings;');
  const insertScreening = db.prepare(`
    INSERT INTO screenings (movie_id, theater_id, auditorium_id, language, times_json)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const s of SEED_SCREENINGS) {
    insertScreening.run(s.movieId, s.theaterId, s.auditoriumId, s.language, JSON.stringify(s.times));
  }

  // Ensure demo user exists
  const demoExists = db.prepare('SELECT id FROM users WHERE email = ?').get('alex@cinesight.com');
  if (!demoExists) {
    db.prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      'Alex Morgan',
      'alex@cinesight.com',
      hashPassword('demo1234'),
      Date.now()
    );
  }
}

seedIfNeeded();
seedSqliteDatabase(db);
const repo = await createBookingRepository(db);

// Real-time SSE seat & group room subscribers
const seatStreamClients = new Set();
const roomStreamClients = new Map(); // roomCode -> Set<ServerResponse>

async function broadcastFullSeatState() {
  if (seatStreamClients.size === 0) return;
  try {
    const [bookedSeatsByShow, heldSeatsByShow, tierPrices] = await Promise.all([
      repo.getBookedSeatsMap(),
      repo.getHeldSeatsMap(),
      repo.getTierPrices(),
    ]);
    const payload = `event: seats\ndata: ${JSON.stringify({
      bookedSeatsByShow,
      heldSeatsByShow,
      tierPrices,
      ts: Date.now(),
    })}\n\n`;
    for (const clientRes of seatStreamClients) {
      try {
        clientRes.write(payload);
      } catch {
        seatStreamClients.delete(clientRes);
      }
    }
  } catch {
    // ignore background broadcast error
  }
}

let groupRoomService = null;

async function broadcastRoomState(roomCode) {
  const code = String(roomCode || '').trim().toUpperCase();
  const listeners = roomStreamClients.get(code);
  if (!listeners || listeners.size === 0 || !groupRoomService) return;
  try {
    const res = await groupRoomService.getRoom(code);
    if (!res?.ok) return;
    const payload = `event: room\ndata: ${JSON.stringify({
      room: res.room,
      participants: res.participants,
      ts: Date.now(),
    })}\n\n`;
    for (const clientRes of listeners) {
      try {
        clientRes.write(payload);
      } catch {
        listeners.delete(clientRes);
      }
    }
  } catch {
    // ignore room broadcast error
  }
}

groupRoomService = createGroupRoomService({
  db,
  repo,
  onRoomChanged: (code) => {
    broadcastRoomState(code);
  },
  onSeatsChanged: () => {
    broadcastFullSeatState();
  },
});

repo.subscribeBookedSeats(() => {
  broadcastFullSeatState();
});

repo.subscribeHeldSeats(() => {
  broadcastFullSeatState();
});

setInterval(() => {
  if (seatStreamClients.size > 0) {
    broadcastFullSeatState();
  }
  groupRoomService?.sweepExpiredRooms().catch(() => {});
}, 10000);

async function getCatalogPayload() {
  const theaters = db.prepare('SELECT * FROM theaters').all().map((t) => ({
    id: t.id,
    city: t.city,
    chain: t.chain,
    name: t.name,
    location: t.location,
    distance: t.distance,
    amenities: JSON.parse(t.amenities_json),
  }));

  const screeningRows = db.prepare('SELECT * FROM screenings').all();
  const screeningsByMovie = {};
  for (const s of screeningRows) {
    if (!screeningsByMovie[s.movie_id]) screeningsByMovie[s.movie_id] = [];
    screeningsByMovie[s.movie_id].push({
      theaterId: s.theater_id,
      auditoriumId: s.auditorium_id,
      language: s.language,
      times: JSON.parse(s.times_json),
    });
  }

  const movies = db
    .prepare('SELECT * FROM movies')
    .all()
    .map((m) =>
      enrichWith3DMetadata({
        id: m.id,
        title: m.title,
        genre: m.genre,
        rating: m.rating,
        score: m.score,
        likesPct: m.likes_pct,
        votesLabel: m.votes_label,
        duration: m.duration,
        languages: JSON.parse(m.languages_json),
        format: m.format,
        auditoriumId: m.auditorium_id,
        accent: m.accent,
        posterGradient: m.poster_gradient,
        screenTheme: m.screen_theme,
        tagline: m.tagline,
        showtimes: JSON.parse(m.showtimes_json),
        screenings: screeningsByMovie[m.id] || [],
      })
    );

  return {
    cities: SEED_CITIES,
    theaters,
    movies,
    bookedSeatsByShow: await repo.getBookedSeatsMap(),
    heldSeatsByShow: await repo.getHeldSeatsMap(),
    tierPrices: await repo.getTierPrices(),
  };
}

const STATIC_ALLOWED_ORIGINS = new Set([
  'https://moviebookingapp3d.web.app',
  'https://moviebookingapp3d.firebaseapp.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
]);

function resolveAllowedOrigin(reqOrigin) {
  if (!reqOrigin) return 'https://moviebookingapp3d.web.app';
  if (STATIC_ALLOWED_ORIGINS.has(reqOrigin)) return reqOrigin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/i.test(reqOrigin)) {
    return reqOrigin;
  }
  return 'https://moviebookingapp3d.web.app';
}

function corsHeaders(req, extra = {}) {
  const origin = resolveAllowedOrigin(req?.headers?.origin);
  return {
    'Access-Control-Allow-Origin': origin,
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Pin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...extra,
  };
}

const rateBuckets = new Map();
function checkRateLimit(req, pathname) {
  const ip =
    String(req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || 'local')
      .split(',')[0]
      .trim();
  const isSensitive =
    pathname.startsWith('/api/auth/') ||
    pathname.startsWith('/api/admin/') ||
    pathname.startsWith('/api/payments/');
  const limit = isSensitive ? 30 : 180;
  const bucketKey = `${ip}:${isSensitive ? 'strict' : 'std'}`;
  const now = Date.now();
  const entry = rateBuckets.get(bucketKey);
  if (!entry || now - entry.windowStart > 60000) {
    rateBuckets.set(bucketKey, { windowStart: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= limit;
}

function constantTimeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const STRICT_AUTH_REQUIRED =
  String(process.env.REQUIRE_VERIFIED_AUTH || '').trim().toLowerCase() === 'true';

function resolveMutationUserEmail(auth, bodyEmail) {
  if (auth.invalid) return { error: 'Invalid Firebase auth token.' };
  if (STRICT_AUTH_REQUIRED && !auth.email) {
    return { error: 'Verified Firebase sign-in required in strict auth mode.' };
  }
  const email = String(auth.email || (!auth.provided && bodyEmail) || '')
    .trim()
    .toLowerCase();
  if (!email || email === 'guest@cinesight.com' || !email.includes('@')) {
    return { error: 'Please sign in to your account before booking or modifying tickets.' };
  }
  return { email };
}

async function resolveVerifiedEmail(req) {
  const authHeader = String(req?.headers?.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return { provided: false, email: null };
  const idToken = authHeader.slice(7).trim();
  const apiKey = String(process.env.FIREBASE_API_KEY || '').trim();
  if (!idToken || !apiKey) return { provided: true, email: null, invalid: true };

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return { provided: true, email: null, invalid: true };
    const data = await res.json();
    const userEmail = data?.users?.[0]?.email;
    if (!userEmail) return { provided: true, email: null, invalid: true };
    return { provided: true, email: String(userEmail).toLowerCase(), invalid: false };
  } catch {
    return { provided: true, email: null, invalid: true };
  }
}

function sendJson(res, status, data, req = null) {
  res.writeHead(status, corsHeaders(req, { 'Content-Type': 'application/json' }));
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {}, req);
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  if (!checkRateLimit(req, pathname)) {
    return sendJson(
      res,
      429,
      { ok: false, error: 'Too many requests. Please wait a few seconds and try again.' },
      req
    );
  }

  try {
    if (req.method === 'GET' && pathname === '/api/health') {
      const payCfg = getPublicPaymentConfig();
      return sendJson(
        res,
        200,
        {
          ok: true,
          env: process.env.NODE_ENV || 'development',
          db: repo.provider,
          path:
            repo.provider === 'firebase'
              ? `firestore:${repo.firebaseProjectId}`
              : repo.provider === 'supabase'
                ? process.env.SUPABASE_URL
                : DB_PATH,
          firebaseConfigured: Boolean(repo.firebaseProjectId),
          tmdbConfigured: Boolean(process.env.TMDB_ACCESS_TOKEN || process.env.TMDB_API_KEY),
          serpApiConfigured: Boolean(process.env.SERPAPI_KEY),
          paymentGateway: payCfg.razorpay.enabled
            ? 'razorpay'
            : payCfg.stripe.enabled
              ? 'stripe'
              : 'sandbox',
          emailConfigured: Boolean(process.env.RESEND_API_KEY || process.env.TICKET_WEBHOOK_URL),
          strictAuth: STRICT_AUTH_REQUIRED,
        },
        req
      );
    }

    if (req.method === 'GET' && pathname === '/api/payments/config') {
      return sendJson(res, 200, { ok: true, ...getPublicPaymentConfig() }, req);
    }

    if (req.method === 'POST' && pathname === '/api/payments/create-order') {
      const auth = await resolveVerifiedEmail(req);
      const body = await readBody(req);
      const userCheck = resolveMutationUserEmail(auth, body.userEmail);
      if (userCheck.error) {
        return sendJson(res, 401, { ok: false, error: userCheck.error }, req);
      }

      const seatList = Array.isArray(body.seats) ? body.seats : [];
      if (seatList.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'Select at least one seat first.' }, req);
      }

      const tierPrices = await repo.getTierPrices();
      const summary = computeAuthoritativeOrder({
        seats: seatList,
        snackCounts: body.snackCounts || {},
        promoCode: body.promoCode || null,
        tierPrices,
      });

      const order = await createPaymentOrder({
        amountPaise: summary.amountPaise,
        receipt: `cms_${Date.now()}`,
        preferredGateway: body.preferredGateway || 'auto',
      });

      return sendJson(
        res,
        200,
        {
          ok: true,
          ...order,
          orderSummary: summary,
        },
        req
      );
    }

    if (req.method === 'POST' && pathname === '/api/payments/verify-and-book') {
      const auth = await resolveVerifiedEmail(req);
      const payload = await readBody(req);
      const userCheck = resolveMutationUserEmail(auth, payload.userEmail);
      if (userCheck.error) {
        return sendJson(res, 401, { ok: false, error: userCheck.error }, req);
      }

      const booking = payload.booking || {};
      const showKey = booking.showKey || booking.showtimeId;
      const seatList = Array.isArray(booking.seats) ? booking.seats : [];
      if (!showKey || seatList.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'Missing showKey or seats.' }, req);
      }

      const tierPrices = await repo.getTierPrices();
      const summary = computeAuthoritativeOrder({
        seats: seatList,
        snackCounts: booking.snackCounts || {},
        promoCode: booking.promoCode || null,
        tierPrices,
      });

      const proof = await verifyPaymentProof({
        provider: payload.provider || 'sandbox',
        orderId: payload.orderId || `counter_${Date.now()}`,
        paymentId: payload.paymentId,
        signature: payload.signature,
        amountPaise: summary.amountPaise,
      });

      if (!proof.ok) {
        return sendJson(res, 402, { ok: false, error: proof.error || 'Payment verification failed.' }, req);
      }

      const confirmationCode =
        booking.confirmationCode ||
        `CMS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const finalBooking = {
        ...booking,
        userEmail: userCheck.email,
        showKey,
        confirmationCode,
        total: summary.finalTotal,
        discount: summary.discount,
        promoCode: summary.promoCode,
        paymentMethod: booking.paymentMethod || `${payload.provider || 'verified'} (${proof.paymentRef})`,
      };

      const result = await repo.createAtomicBooking(finalBooking);
      if (result.conflict) {
        return sendJson(res, 409, { ok: false, error: result.error }, req);
      }

      broadcastFullSeatState();
      const emailDelivery = await sendTicketConfirmationEmail({
        toEmail: userCheck.email,
        booking: { ...finalBooking, bookingId: result.bookingId, qrPayload: result.qrPayload },
      }).catch((e) => ({ ok: false, delivered: false, error: e.message }));

      return sendJson(
        res,
        201,
        {
          ok: true,
          provider: repo.provider,
          paymentProvider: payload.provider || 'sandbox',
          paymentRef: proof.paymentRef,
          bookingId: result.bookingId,
          qrPayload: result.qrPayload,
          total: summary.finalTotal,
          tickets: result.tickets,
          bookedSeatsByShow: result.bookedSeatsByShow,
          emailDelivery,
        },
        req
      );
    }

    if (req.method === 'GET' && pathname === '/api/catalog') {
      return sendJson(res, 200, await getCatalogPayload(), req);
    }

    if (req.method === 'GET' && pathname === '/api/theaters') {
      const city = url.searchParams.get('city') || 'Mumbai';
      const payload = await getTheatersForCity({ cache: apiCache, city });
      return sendJson(res, 200, payload, req);
    }

    if (req.method === 'GET' && pathname === '/api/movies/now-playing') {
      const region = url.searchParams.get('region') || 'IN';
      const city = url.searchParams.get('city') || '';
      const catalog = await getCatalogPayload();
      const payload = await getNowPlayingMovies({
        cache: apiCache,
        dbTheaters: catalog.theaters,
        region,
        city,
      });
      return sendJson(res, 200, payload, req);
    }

    if (req.method === 'GET' && pathname.startsWith('/api/movies/')) {
      const movieId = decodeURIComponent(pathname.replace('/api/movies/', '').trim());
      const city = url.searchParams.get('city') || '';
      const catalog = await getCatalogPayload();
      const payload = await getMovieDetailsById({
        id: movieId,
        cache: apiCache,
        dbTheaters: catalog.theaters,
        city,
      });
      return sendJson(res, payload.ok ? 200 : 404, payload, req);
    }

    if (req.method === 'GET' && pathname === '/api/showtimes') {
      const movieTitle = url.searchParams.get('movieTitle') || 'Pushpa 2';
      const location = url.searchParams.get('location') || 'Mumbai';
      const date = url.searchParams.get('date') || 'Today';
      const payload = await getShowtimesForMovie({
        cache: apiCache,
        movieTitle,
        location,
        date,
      });
      return sendJson(res, 200, payload, req);
    }

    if (req.method === 'GET' && pathname === '/api/seats/stream') {
      res.writeHead(
        200,
        corsHeaders(req, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        })
      );

      seatStreamClients.add(res);
      const [initialMap, initialHolds, initialPrices] = await Promise.all([
        repo.getBookedSeatsMap(),
        repo.getHeldSeatsMap(),
        repo.getTierPrices(),
      ]);
      res.write(
        `event: seats\ndata: ${JSON.stringify({
          bookedSeatsByShow: initialMap,
          heldSeatsByShow: initialHolds,
          tierPrices: initialPrices,
          ts: Date.now(),
        })}\n\n`
      );

      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(keepAlive);
          seatStreamClients.delete(res);
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(keepAlive);
        seatStreamClients.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/seats/hold') {
      const auth = await resolveVerifiedEmail(req);
      const body = await readBody(req);
      const showKey = body.showKey || body.showtimeId;
      const seatIds = Array.isArray(body.seatIds) ? body.seatIds : [];
      const sessionId = String(body.sessionId || '').trim();
      const userEmail = auth.email || body.userEmail || 'guest@cinesight.com';
      if (!showKey || !sessionId) {
        return sendJson(res, 400, { ok: false, error: 'Missing showKey or sessionId.' }, req);
      }
      const result = await repo.syncSeatHolds({
        showKey,
        seatIds,
        sessionId,
        userEmail,
        durationMs: 300000,
      });
      if (result.conflict) {
        return sendJson(res, 409, { ok: false, error: result.error }, req);
      }
      broadcastFullSeatState();
      return sendJson(
        res,
        200,
        {
          ok: true,
          lockedUntil: result.lockedUntil,
          heldSeatsByShow: result.heldSeatsByShow,
        },
        req
      );
    }

    if (req.method === 'POST' && pathname === '/api/seats/release') {
      const body = await readBody(req);
      const showKey = body.showKey || body.showtimeId;
      const sessionId = String(body.sessionId || '').trim();
      const heldSeatsByShow = await repo.releaseSeatHolds({ showKey, sessionId });
      broadcastFullSeatState();
      return sendJson(res, 200, { ok: true, heldSeatsByShow }, req);
    }

    if (req.method === 'POST' && pathname === '/api/rooms') {
      const auth = await resolveVerifiedEmail(req);
      const body = await readBody(req);
      const result = await groupRoomService.createRoom({
        showtimeId: body.showtimeId || body.showKey,
        hostName: body.hostName || body.participantName || 'Host',
        userEmail: auth.email || body.userEmail || null,
        movie: body.movie || {},
        theater: body.theater || {},
        auditorium: body.auditorium || {},
        showtime: body.showtime || '9:15 PM',
        dateId: body.dateId || 'today',
        dateLabel: body.dateLabel || 'Today',
        initialSeats: body.initialSeats || [],
      });
      return sendJson(res, 201, result, req);
    }

    if (pathname.startsWith('/api/rooms/')) {
      const rest = pathname.replace('/api/rooms/', '');
      const segments = rest.split('/').filter(Boolean);
      const code = decodeURIComponent(segments[0] || '').toUpperCase();
      const subPath = segments.slice(1).join('/');

      if (req.method === 'GET' && subPath === 'stream') {
        res.writeHead(
          200,
          corsHeaders(req, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          })
        );
        if (!roomStreamClients.has(code)) roomStreamClients.set(code, new Set());
        roomStreamClients.get(code).add(res);

        const initial = await groupRoomService.getRoom(code);
        res.write(
          `event: room\ndata: ${JSON.stringify({
            ...(initial?.ok ? { room: initial.room, participants: initial.participants } : { error: initial?.error }),
            ts: Date.now(),
          })}\n\n`
        );

        const keepAlive = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(keepAlive);
            roomStreamClients.get(code)?.delete(res);
          }
        }, 20000);

        req.on('close', () => {
          clearInterval(keepAlive);
          roomStreamClients.get(code)?.delete(res);
        });
        return;
      }

      if (req.method === 'GET' && !subPath) {
        const result = await groupRoomService.getRoom(code);
        return sendJson(res, result.ok ? 200 : result.status || 404, result, req);
      }

      if (req.method === 'POST' && subPath === 'join') {
        const auth = await resolveVerifiedEmail(req);
        const body = await readBody(req);
        const result = await groupRoomService.joinRoom({
          roomCode: code,
          participantName: body.participantName,
          userEmail: auth.email || body.userEmail || null,
          participantId: body.participantId || null,
        });
        return sendJson(res, result.ok ? 200 : result.status || 400, result, req);
      }

      if (req.method === 'POST' && subPath === 'seats/toggle') {
        const body = await readBody(req);
        const result = await groupRoomService.toggleSeat({
          roomCode: code,
          participantId: body.participantId,
          seat: body.seat,
        });
        return sendJson(res, result.ok ? 200 : result.status || 409, result, req);
      }

      if (req.method === 'POST' && subPath === 'seats/swap') {
        const body = await readBody(req);
        const result = await groupRoomService.swapSeat({
          roomCode: code,
          participantId: body.participantId,
          oldSeatId: body.oldSeatId,
          newSeat: body.newSeat,
        });
        return sendJson(res, result.ok ? 200 : result.status || 409, result, req);
      }

      if (req.method === 'POST' && subPath === 'addons') {
        const body = await readBody(req);
        const result = await groupRoomService.updateAddons({
          roomCode: code,
          participantId: body.participantId,
          addons: body.addons,
        });
        return sendJson(res, result.ok ? 200 : result.status || 400, result, req);
      }

      if (req.method === 'POST' && subPath === 'lock') {
        const body = await readBody(req);
        const result = await groupRoomService.lockForPayment({
          roomCode: code,
          participantId: body.participantId,
        });
        return sendJson(res, result.ok ? 200 : result.status || 409, result, req);
      }

      if (req.method === 'POST' && subPath === 'pay') {
        const body = await readBody(req);
        const result = await groupRoomService.payShare({
          roomCode: code,
          participantId: body.participantId,
          simulateAll: Boolean(body.simulateAll),
          paymentMethod: body.paymentMethod || 'UPI',
        });
        return sendJson(res, result.ok ? 200 : result.status || 400, result, req);
      }
    }

    if (pathname.startsWith('/api/admin/')) {
      const expectedPin = String(process.env.ADMIN_PIN || '2026').trim();
      const providedPin = String(req.headers['x-admin-pin'] || '').trim();
      const allowedAdmins = String(process.env.AUTH_ADMIN_EMAILS || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      let adminAuthorized = constantTimeEquals(providedPin, expectedPin);
      if (!adminAuthorized && allowedAdmins.length > 0) {
        const auth = await resolveVerifiedEmail(req);
        if (auth.email && allowedAdmins.includes(auth.email)) {
          adminAuthorized = true;
        }
      }

      if (!adminAuthorized) {
        return sendJson(res, 401, { ok: false, error: 'Invalid admin PIN or unauthorized account.' }, req);
      }

      if (req.method === 'GET' && pathname === '/api/admin/state') {
        return sendJson(res, 200, { ok: true, ...(await repo.getAdminSummary()) }, req);
      }

      if (req.method === 'POST' && pathname === '/api/admin/prices') {
        const body = await readBody(req);
        const tierPrices = await repo.updateTierPrices(body.tierPrices || {});
        broadcastFullSeatState();
        return sendJson(res, 200, { ok: true, tierPrices }, req);
      }

      if (req.method === 'POST' && pathname === '/api/admin/reset-showtime') {
        const body = await readBody(req);
        const result = await repo.adminResetShowtime(body.showKey || null);
        broadcastFullSeatState();
        return sendJson(res, 200, { ok: true, ...result }, req);
      }

      if (req.method === 'POST' && pathname === '/api/admin/clear-bookings') {
        const result = await repo.adminClearTestBookings();
        broadcastFullSeatState();
        return sendJson(res, 200, { ok: true, ...result }, req);
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/admin/bookings/')) {
        const code = decodeURIComponent(
          pathname.replace('/api/admin/bookings/', '').trim()
        );
        const targetEmail = String(url.searchParams.get('email') || '').trim().toLowerCase();
        const result = await repo.cancelBooking(code, targetEmail || 'guest@cinesight.com');
        broadcastFullSeatState();
        return sendJson(
          res,
          200,
          { ok: true, ...(await repo.getAdminSummary()), ...result },
          req
        );
      }
    }

    if (req.method === 'GET' && pathname.startsWith('/api/seats/') && pathname.endsWith('/recommend')) {
      const rawId = decodeURIComponent(
        pathname.replace('/api/seats/', '').replace(/\/recommend$/, '').trim()
      );
      const auditoriumId = url.searchParams.get('auditoriumId') || 'imax';
      const movieId = url.searchParams.get('movieId') || 'ramayana-2026';
      const showtime = url.searchParams.get('showtime') || '7:10 PM';
      const theaterId = url.searchParams.get('theaterId') || 'pvr-palladium-mum';
      const dateId = url.searchParams.get('dateId') || 'today';
      const count = Number(url.searchParams.get('count') || 2);
      const payload = await recommendSeatsForShowtime({
        repo,
        db,
        showtimeId: rawId,
        auditoriumId,
        movieId,
        showtime,
        theaterId,
        dateId,
        count,
      });
      return sendJson(res, 200, payload, req);
    }

    if (req.method === 'GET' && pathname.startsWith('/api/seats/')) {
      const rawId = decodeURIComponent(pathname.replace('/api/seats/', '').trim());
      const auditoriumId = url.searchParams.get('auditoriumId') || 'imax';
      const movieId = url.searchParams.get('movieId') || 'ramayana-2026';
      const showtime = url.searchParams.get('showtime') || '7:10 PM';
      const theaterId = url.searchParams.get('theaterId') || 'pvr-palladium-mum';
      const dateId = url.searchParams.get('dateId') || 'today';
      const payload = await buildShowtimeSeatsLayout({
        repo,
        db,
        showtimeId: rawId,
        auditoriumId,
        movieId,
        showtime,
        theaterId,
        dateId,
      });
      return sendJson(res, 200, payload, req);
    }

    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const { name, email, password } = await readBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanName = String(name || '').trim();
      if (!cleanName || !cleanEmail.includes('@') || String(password || '').length < 4) {
        return sendJson(res, 400, { ok: false, error: 'Invalid name, email, or password.' });
      }
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
      if (existing) {
        return sendJson(res, 409, {
          ok: false,
          error: 'An account with this email already exists. Please sign in.',
        });
      }
      db.prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
        cleanName,
        cleanEmail,
        hashPassword(password),
        Date.now()
      );
      return sendJson(res, 201, {
        ok: true,
        user: { name: cleanName, email: cleanEmail, isGuest: false },
      });
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const { email, password } = await readBody(req);
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail.includes('@') || String(password || '').length < 4) {
        return sendJson(res, 400, { ok: false, error: 'Please enter a valid email and password.' });
      }
      const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
      if (existing) {
        if (!verifyPassword(password, existing.password_hash)) {
          return sendJson(res, 401, { ok: false, error: 'Incorrect password for this account.' });
        }
        return sendJson(res, 200, {
          ok: true,
          user: { name: existing.name, email: existing.email, isGuest: false },
        });
      }

      // Auto-register smooth first login
      const fallbackName = cleanEmail
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      db.prepare('INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
        fallbackName,
        cleanEmail,
        hashPassword(password),
        Date.now()
      );
      return sendJson(res, 201, {
        ok: true,
        user: { name: fallbackName, email: cleanEmail, isGuest: false },
      });
    }

    if (req.method === 'GET' && pathname.startsWith('/api/bookings/verify/')) {
      const code = decodeURIComponent(pathname.replace('/api/bookings/verify/', '').trim());
      const ticket = await repo.getBookingByCode(code);
      if (!ticket) {
        return sendJson(res, 404, {
          ok: false,
          valid: false,
          error: `Booking pass "${code}" was not found.`,
        });
      }
      return sendJson(res, 200, {
        ok: true,
        valid: true,
        provider: repo.provider,
        ticket,
      });
    }

    if (req.method === 'GET' && (pathname === '/api/tickets' || pathname === '/api/bookings')) {
      const auth = await resolveVerifiedEmail(req);
      if (auth.invalid) {
        return sendJson(res, 401, { ok: false, error: 'Invalid Firebase auth token.' }, req);
      }
      const requestedEmail = url.searchParams.get('email') || 'guest@cinesight.com';
      const email = auth.email || requestedEmail;
      const tickets = await repo.getJoinedBookings(email);
      return sendJson(res, 200, { ok: true, provider: repo.provider, tickets, bookings: tickets }, req);
    }

    if (req.method === 'POST' && pathname === '/api/bookings/import') {
      const auth = await resolveVerifiedEmail(req);
      if (auth.invalid) {
        return sendJson(res, 401, { ok: false, error: 'Invalid Firebase auth token.' }, req);
      }
      const payload = await readBody(req);
      const userCheck = resolveMutationUserEmail(auth, payload.userEmail);
      if (userCheck.error) {
        return sendJson(res, 401, { ok: false, error: userCheck.error }, req);
      }

      const parsed = parseBookMyShowInput(payload);
      if (!parsed.ok) {
        return sendJson(
          res,
          400,
          { ok: false, error: parsed.error, partial: parsed.partial || null },
          req
        );
      }

      const booking = parsed.booking;
      const targetEmail = userCheck.email;
      const result = await repo.createAtomicBooking({
        ...booking,
        userEmail: targetEmail,
      });

      if (result.conflict) {
        return sendJson(
          res,
          409,
          { ok: false, error: `Booking pass ${booking.confirmationCode} has already been imported.` },
          req
        );
      }

      broadcastFullSeatState();

      return sendJson(
        res,
        201,
        {
          ok: true,
          provider: repo.provider,
          bookingId: result.bookingId,
          importedBooking: { ...booking, userEmail: targetEmail },
          tickets: result.tickets,
        },
        req
      );
    }

    if (req.method === 'POST' && pathname.startsWith('/api/bookings/') && pathname.endsWith('/resend-email')) {
      const auth = await resolveVerifiedEmail(req);
      if (auth.invalid) {
        return sendJson(res, 401, { ok: false, error: 'Invalid Firebase auth token.' }, req);
      }
      const code = decodeURIComponent(
        pathname.replace('/api/bookings/', '').replace(/\/resend-email$/, '').trim()
      );
      const body = await readBody(req);
      const ticket = await repo.getBookingByCode(code);
      if (!ticket) {
        return sendJson(res, 404, { ok: false, error: `Booking #${code} not found.` }, req);
      }
      const toEmail = auth.email || body.email || ticket.userEmail;
      const delivery = await sendTicketConfirmationEmail({ toEmail, booking: ticket });
      return sendJson(res, delivery.ok ? 200 : 400, delivery, req);
    }

    if (req.method === 'POST' && pathname === '/api/bookings') {
      const auth = await resolveVerifiedEmail(req);
      const booking = await readBody(req);
      const userCheck = resolveMutationUserEmail(auth, booking.userEmail);
      if (userCheck.error) {
        return sendJson(res, 401, { ok: false, error: userCheck.error }, req);
      }
      const showKey = booking.showKey || booking.showtimeId;
      const seatList = Array.isArray(booking.seats) ? booking.seats : [];
      if (!showKey || seatList.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'Missing showKey or seats.' }, req);
      }

      const tierPrices = await repo.getTierPrices();
      const summary = computeAuthoritativeOrder({
        seats: seatList,
        snackCounts: booking.snackCounts || {},
        promoCode: booking.promoCode || null,
        tierPrices,
      });

      const confirmationCode =
        booking.confirmationCode ||
        `CMS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      const finalBooking = {
        ...booking,
        userEmail: userCheck.email,
        total: summary.finalTotal,
        discount: summary.discount,
        promoCode: summary.promoCode,
        showKey,
        confirmationCode,
      };

      const result = await repo.createAtomicBooking(finalBooking);

      if (result.conflict) {
        return sendJson(res, 409, { ok: false, error: result.error }, req);
      }

      broadcastFullSeatState();
      const emailDelivery = await sendTicketConfirmationEmail({
        toEmail: userCheck.email,
        booking: { ...finalBooking, bookingId: result.bookingId, qrPayload: result.qrPayload },
      }).catch((e) => ({ ok: false, delivered: false, error: e.message }));

      return sendJson(
        res,
        201,
        {
          ok: true,
          provider: repo.provider,
          bookingId: result.bookingId,
          qrPayload: result.qrPayload,
          total: summary.finalTotal,
          tickets: result.tickets,
          bookedSeatsByShow: result.bookedSeatsByShow,
          emailDelivery,
        },
        req
      );
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/bookings/')) {
      const auth = await resolveVerifiedEmail(req);
      const userCheck = resolveMutationUserEmail(auth, url.searchParams.get('email'));
      if (userCheck.error) {
        return sendJson(res, 401, { ok: false, error: userCheck.error }, req);
      }
      const code = pathname.replace('/api/bookings/', '').trim();
      const existing = await repo.getBookingByCode(code);
      if (existing && existing.userEmail && existing.userEmail !== userCheck.email) {
        return sendJson(
          res,
          403,
          { ok: false, error: 'You can only cancel bookings under your own account.' },
          req
        );
      }
      const result = await repo.cancelBooking(code, userCheck.email);
      broadcastFullSeatState();

      return sendJson(
        res,
        200,
        {
          ok: true,
          provider: repo.provider,
          tickets: result.tickets,
          bookedSeatsByShow: result.bookedSeatsByShow,
        },
        req
      );
    }

    return sendJson(res, 404, { ok: false, error: 'Route not found' }, req);
  } catch (err) {
    console.error('API Error:', err);
    return sendJson(res, 500, { ok: false, error: 'Internal server error' }, req);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.ADMIN_PIN || process.env.ADMIN_PIN === '2026')
  ) {
    console.warn('SECURITY NOTICE: Set a strong ADMIN_PIN in production instead of the default 2026.');
  }
  console.log(`CineSight SQLite API running on http://localhost:${PORT} (DB: ${DB_PATH})`);
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
