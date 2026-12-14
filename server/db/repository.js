import { SEED_CITIES, SEED_THEATERS, SEED_MOVIES, SEED_SCREENINGS } from '../seedData.js';
import { AUDITORIUMS } from '../seatLayout.js';
import { getFirestoreAdapter, toFirestoreDocId } from './firebaseClient.js';

export { toFirestoreDocId };

export function buildCanonicalShowtimes() {
  const movieById = new Map(SEED_MOVIES.map((m) => [m.id, m]));
  const rows = [];
  for (const scr of SEED_SCREENINGS) {
    const mov = movieById.get(scr.movieId);
    const aud = AUDITORIUMS[scr.auditoriumId] || AUDITORIUMS.imax;
    for (const dateId of ['today', 'tomorrow']) {
      for (const time of scr.times || []) {
        rows.push({
          id: `${scr.theaterId}-${dateId}-${scr.movieId}-${time}`,
          theater_id: scr.theaterId,
          auditorium_id: scr.auditoriumId,
          movie_id: scr.movieId,
          movie_title: mov?.title || scr.movieId,
          format_3d: aud.shortFormat || 'IMAX 3D',
          language: scr.language || 'Hindi',
          show_date: dateId === 'today' ? 'Today' : 'Tomorrow',
          show_time: time,
        });
      }
    }
  }
  return rows;
}

export function buildSeedBookedSeats() {
  return [
    {
      showtime_id: 'pvr-palladium-mum-today-ramayana-2026-7:10 PM',
      seat_label: 'F7',
      user_email: 'alex@cinesight.com',
      booking_code: 'SEED-F7',
    },
    {
      showtime_id: 'pvr-palladium-mum-today-ramayana-2026-7:10 PM',
      seat_label: 'F8',
      user_email: 'alex@cinesight.com',
      booking_code: 'SEED-F8',
    },
    {
      showtime_id: 'pvr-palladium-mum-today-avengers-doomsday-9:15 PM',
      seat_label: 'G6',
      user_email: 'alex@cinesight.com',
      booking_code: 'SEED-G6',
    },
    {
      showtime_id: 'inox-malad-mum-today-hunger-games-reaping-7:30 PM',
      seat_label: 'H7',
      user_email: 'alex@cinesight.com',
      booking_code: 'SEED-H7',
    },
  ];
}

export function initNormalizedSqliteSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS theaters (
      id TEXT PRIMARY KEY,
      city TEXT NOT NULL,
      chain TEXT NOT NULL,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      distance TEXT NOT NULL,
      amenities_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS showtimes (
      id TEXT PRIMARY KEY,
      theater_id TEXT NOT NULL,
      auditorium_id TEXT NOT NULL,
      movie_id TEXT NOT NULL,
      movie_title TEXT NOT NULL,
      format_3d TEXT NOT NULL,
      language TEXT NOT NULL,
      show_date TEXT NOT NULL,
      show_time TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS booked_seats (
      show_key TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      booking_code TEXT NOT NULL,
      PRIMARY KEY (show_key, seat_id)
    );

    CREATE TABLE IF NOT EXISTS held_seats (
      show_key TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      locked_until INTEGER NOT NULL,
      PRIMARY KEY (show_key, seat_id)
    );

    CREATE TABLE IF NOT EXISTS admin_config (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at INTEGER NOT NULL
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

    CREATE TABLE IF NOT EXISTS group_rooms (
      id TEXT PRIMARY KEY,
      room_code TEXT UNIQUE NOT NULL,
      showtime_id TEXT NOT NULL,
      host_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'selecting',
      movie_json TEXT NOT NULL,
      theater_json TEXT NOT NULL,
      auditorium_json TEXT NOT NULL,
      showtime TEXT NOT NULL,
      date_id TEXT NOT NULL,
      date_label TEXT NOT NULL,
      expires_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_participants (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      room_code TEXT NOT NULL,
      participant_name TEXT NOT NULL,
      user_email TEXT,
      avatar_color TEXT NOT NULL DEFAULT 'cyan',
      selected_seats_json TEXT NOT NULL DEFAULT '[]',
      addons_json TEXT NOT NULL DEFAULT '{}',
      amount_due REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      booking_code TEXT,
      qr_payload TEXT,
      created_at INTEGER NOT NULL
    );
  `);
}

export function seedSqliteDatabase(db) {
  initNormalizedSqliteSchema(db);

  const upsertTheater = db.prepare(`
    INSERT OR REPLACE INTO theaters (id, city, chain, name, location, distance, amenities_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const t of SEED_THEATERS) {
    upsertTheater.run(t.id, t.city, t.chain, t.name, t.location, t.distance, JSON.stringify(t.amenities));
  }

  const upsertShowtime = db.prepare(`
    INSERT OR REPLACE INTO showtimes (id, theater_id, auditorium_id, movie_id, movie_title, format_3d, language, show_date, show_time, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const now = Date.now();
  const canonicalShowtimes = buildCanonicalShowtimes();
  for (const s of canonicalShowtimes) {
    upsertShowtime.run(
      s.id,
      s.theater_id,
      s.auditorium_id,
      s.movie_id,
      s.movie_title,
      s.format_3d,
      s.language,
      s.show_date,
      s.show_time,
      now
    );
  }

  const insertBookedSeat = db.prepare(`
    INSERT OR IGNORE INTO booked_seats (show_key, seat_id, user_email, booking_code)
    VALUES (?, ?, ?, ?)
  `);
  for (const bs of buildSeedBookedSeats()) {
    insertBookedSeat.run(bs.showtime_id, bs.seat_label, bs.user_email, bs.booking_code);
  }

  return {
    theatersCount: SEED_THEATERS.length,
    showtimesCount: canonicalShowtimes.length,
    seededSeatsCount: buildSeedBookedSeats().length,
  };
}

/**
 * Dual Persistent Database Repository:
 * Uses Supabase PostgreSQL when SUPABASE_URL + key are set in .env;
 * otherwise uses normalized local SQLite with identical table contracts.
 */
export async function createBookingRepository(db) {
  const fb = await getFirestoreAdapter();

  const supabaseUrl = String(process.env.SUPABASE_URL || '').trim();
  const supabaseKey = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || ''
  ).trim();

  let supabase = null;
  if (!fb && supabaseUrl && supabaseKey) {
    try {
      const { createClient } = await import('@supabase/supabase-js');
      supabase = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false },
      });
    } catch (err) {
      console.warn('Supabase SDK load warning, using SQLite fallback:', err.message);
    }
  }

  function formatSqliteBookingRow(r) {
    const seats = JSON.parse(r.seats_json);
    const movie = JSON.parse(r.movie_json);
    const theater = JSON.parse(r.theater_json);
    const joinedShowtime = r.joined_showtime_id
      ? {
          id: r.joined_showtime_id,
          format3D: r.joined_format_3d,
          language: r.joined_language,
          showDate: r.joined_show_date,
          showTime: r.joined_show_time,
        }
      : null;
    const joinedTheater = r.joined_theater_name
      ? {
          id: r.theater_id,
          name: r.joined_theater_name,
          location: r.joined_theater_location,
          city: r.joined_theater_city,
        }
      : theater;

    const qrPayload = JSON.stringify({
      v: 1,
      bookingId: r.confirmation_code,
      movie: movie?.title || r.movie_id,
      theater: joinedTheater?.name || r.theater_id,
      showtime: r.showtime,
      date: r.date_label,
      seats: seats.map((s) => s.id),
    });

    return {
      bookingId: r.confirmation_code,
      confirmationCode: r.confirmation_code,
      qrPayload,
      theater: joinedTheater,
      auditorium: JSON.parse(r.auditorium_json),
      movie,
      showtimeMeta: joinedShowtime,
      showtime: r.showtime,
      dateId: r.date_id,
      dateLabel: r.date_label,
      showKey: r.show_key,
      seats,
      total: r.total,
      discount: r.discount,
      promoCode: r.promo_code,
      paymentMethod: r.payment_method,
      hasSnacks: Boolean(r.has_snacks),
      createdAt: r.created_at,
    };
  }

  return {
    provider: fb ? 'firebase' : supabase ? 'supabase' : 'sqlite',
    firebaseProjectId: fb?.projectId || null,
    firebaseMode: fb?.mode || null,
    fbClient: fb || null,
    supabaseClient: supabase || null,
    cities: SEED_CITIES,

    async getBookedSeatsMap() {
      if (fb) {
        const docs = await fb.getAllDocs('booked_seats');
        const map = {};
        for (const d of docs) {
          const stId = d.showtime_id;
          if (!map[stId]) map[stId] = [];
          map[stId].push(d.seat_label);
        }
        return map;
      }

      if (supabase) {
        const { data, error } = await supabase
          .from('booked_seats')
          .select('showtime_id, seat_label');
        if (!error && Array.isArray(data)) {
          const map = {};
          for (const row of data) {
            if (!map[row.showtime_id]) map[row.showtime_id] = [];
            map[row.showtime_id].push(row.seat_label);
          }
          return map;
        }
      }

      const rows = db.prepare('SELECT show_key, seat_id FROM booked_seats').all();
      const map = {};
      for (const r of rows) {
        if (!map[r.show_key]) map[r.show_key] = [];
        map[r.show_key].push(r.seat_id);
      }
      return map;
    },

    async getBookedSeatLabelsForShowtime(showtimeId) {
      if (fb) {
        const docs = await fb.whereEqDocs('booked_seats', 'showtime_id', showtimeId);
        return new Set(docs.map((d) => d.seat_label));
      }

      if (supabase) {
        const { data, error } = await supabase
          .from('booked_seats')
          .select('seat_label')
          .eq('showtime_id', showtimeId);
        if (!error && Array.isArray(data)) {
          return new Set(data.map((r) => r.seat_label));
        }
      }

      const rows = db
        .prepare('SELECT seat_id FROM booked_seats WHERE show_key = ?')
        .all(showtimeId);
      return new Set(rows.map((r) => r.seat_id));
    },

    async getHeldSeatsMap() {
      const now = Date.now();
      if (fb) {
        const docs = await fb.getAllDocs('held_seats');
        const map = {};
        for (const d of docs) {
          if (Number(d.locked_until || 0) <= now) continue;
          const stId = d.showtime_id;
          if (!map[stId]) map[stId] = [];
          map[stId].push({
            seatId: d.seat_label,
            sessionId: d.session_id,
            lockedUntil: Number(d.locked_until),
          });
        }
        return map;
      }

      db.prepare('DELETE FROM held_seats WHERE locked_until <= ?').run(now);
      const rows = db
        .prepare('SELECT show_key, seat_id, session_id, locked_until FROM held_seats WHERE locked_until > ?')
        .all(now);
      const map = {};
      for (const r of rows) {
        if (!map[r.show_key]) map[r.show_key] = [];
        map[r.show_key].push({
          seatId: r.seat_id,
          sessionId: r.session_id,
          lockedUntil: Number(r.locked_until),
        });
      }
      return map;
    },

    async syncSeatHolds({ showKey, seatIds = [], sessionId, userEmail = 'guest@cinesight.com', durationMs = 300000 }) {
      const cleanSession = String(sessionId || '').trim();
      if (!showKey || !cleanSession) return { conflict: false, heldSeatsByShow: await this.getHeldSeatsMap() };
      const now = Date.now();
      const lockedUntil = now + durationMs;

      if (fb?.syncSeatHoldsTx) {
        try {
          await fb.syncSeatHoldsTx({
            showKey,
            seatIds,
            sessionId: cleanSession,
            userEmail: String(userEmail).toLowerCase(),
            lockedUntil,
          });
        } catch (err) {
          if (String(err.message).startsWith('SEAT_CONFLICT:')) {
            const seatId = String(err.message).split(':')[1] || '';
            return {
              conflict: true,
              error: `Seat ${seatId} is currently held or booked by another viewer.`,
            };
          }
          throw err;
        }
        return {
          conflict: false,
          lockedUntil,
          heldSeatsByShow: await this.getHeldSeatsMap(),
        };
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare('DELETE FROM held_seats WHERE locked_until <= ?').run(now);
        const bookedCheck = db.prepare('SELECT 1 FROM booked_seats WHERE show_key = ? AND seat_id = ?');
        const holdCheck = db.prepare(
          'SELECT session_id, locked_until FROM held_seats WHERE show_key = ? AND seat_id = ?'
        );

        for (const sid of seatIds) {
          if (bookedCheck.get(showKey, sid)) {
            db.exec('ROLLBACK;');
            return { conflict: true, error: `Seat ${sid} is already booked.` };
          }
          const existingHold = holdCheck.get(showKey, sid);
          if (existingHold && existingHold.session_id !== cleanSession && existingHold.locked_until > now) {
            db.exec('ROLLBACK;');
            return { conflict: true, error: `Seat ${sid} is held by another viewer.` };
          }
        }

        db.prepare('DELETE FROM held_seats WHERE show_key = ? AND session_id = ?').run(showKey, cleanSession);
        const ins = db.prepare(
          'INSERT OR REPLACE INTO held_seats (show_key, seat_id, session_id, user_email, locked_until) VALUES (?, ?, ?, ?, ?)'
        );
        for (const sid of seatIds) {
          ins.run(showKey, sid, cleanSession, String(userEmail).toLowerCase(), lockedUntil);
        }
        db.exec('COMMIT;');
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }

      return {
        conflict: false,
        lockedUntil,
        heldSeatsByShow: await this.getHeldSeatsMap(),
      };
    },

    async releaseSeatHolds({ showKey, sessionId }) {
      const cleanSession = String(sessionId || '').trim();
      if (!showKey || !cleanSession) return await this.getHeldSeatsMap();

      if (fb?.releaseSeatHolds) {
        await fb.releaseSeatHolds({ showKey, sessionId: cleanSession });
      } else {
        db.prepare('DELETE FROM held_seats WHERE show_key = ? AND session_id = ?').run(
          showKey,
          cleanSession
        );
      }
      return await this.getHeldSeatsMap();
    },

    async getTierPrices() {
      if (fb?.getDocData) {
        const doc = await fb.getDocData('admin_config', 'pricing');
        return doc?.tierPrices || null;
      }
      const row = db.prepare('SELECT value_json FROM admin_config WHERE key = ?').get('pricing');
      if (!row) return null;
      try {
        return JSON.parse(row.value_json);
      } catch {
        return null;
      }
    },

    async updateTierPrices(tierPrices) {
      const clean = {};
      ['front', 'standard', 'prime', 'vip'].forEach((k) => {
        const val = Number(tierPrices?.[k]);
        if (Number.isFinite(val) && val > 0) clean[k] = Math.round(val);
      });
      if (fb?.setDocData) {
        await fb.setDocData('admin_config', 'pricing', {
          tierPrices: clean,
          updatedAt: Date.now(),
        });
      } else {
        db.prepare(
          'INSERT OR REPLACE INTO admin_config (key, value_json, updated_at) VALUES (?, ?, ?)'
        ).run('pricing', JSON.stringify(clean), Date.now());
      }
      return clean;
    },

    async getAdminSummary() {
      const bookedMap = await this.getBookedSeatsMap();
      const heldMap = await this.getHeldSeatsMap();
      const tierPrices = await this.getTierPrices();
      const totalBookedSeats = Object.values(bookedMap).reduce((s, arr) => s + arr.length, 0);
      const totalHeldSeats = Object.values(heldMap).reduce((s, arr) => s + arr.length, 0);

      let allBookings = [];
      if (fb) {
        allBookings = await fb.getAllDocs('bookings');
      } else {
        allBookings = db
          .prepare('SELECT * FROM bookings ORDER BY created_at DESC LIMIT 100')
          .all()
          .map((row) => ({
            bookingId: row.confirmation_code,
            confirmationCode: row.confirmation_code,
            userEmail: row.user_email,
            theater: JSON.parse(row.theater_json || '{}'),
            auditorium: JSON.parse(row.auditorium_json || '{}'),
            movie: JSON.parse(row.movie_json || '{}'),
            showtime: row.showtime,
            dateLabel: row.date_label,
            showKey: row.show_key,
            seats: JSON.parse(row.seats_json || '[]'),
            total: Number(row.total || 0),
            paymentMethod: row.payment_method,
            createdAt: Number(row.created_at || 0),
          }));
      }

      allBookings.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      const totalRevenue = allBookings.reduce((sum, b) => sum + Number(b.total || 0), 0);

      const activeHolds = [];
      Object.entries(heldMap || {}).forEach(([sk, list]) => {
        (list || []).forEach((h) => {
          activeHolds.push({ showKey: sk, ...h });
        });
      });

      return {
        provider: this.provider,
        firebaseProjectId: this.firebaseProjectId,
        bookingsCount: allBookings.length,
        totalRevenue,
        totalBookedSeats,
        totalHeldSeats,
        tierPrices,
        recentBookings: allBookings.slice(0, 25),
        activeHolds: activeHolds.slice(0, 30),
      };
    },

    async adminResetShowtime(showKey) {
      if (fb?.clearDocs) {
        if (showKey) {
          await fb.clearDocs('booked_seats', 'showtime_id', showKey);
          await fb.clearDocs('held_seats', 'showtime_id', showKey);
        } else {
          await fb.clearDocs('booked_seats');
          await fb.clearDocs('held_seats');
          const seedSeats = buildSeedBookedSeats().map((bs) => ({
            col: 'booked_seats',
            id: `${bs.showtime_id}__${bs.seat_label}`,
            data: { ...bs, created_at: Date.now() },
          }));
          await fb.upsertBatch(seedSeats);
        }
      } else {
        if (showKey) {
          db.prepare('DELETE FROM booked_seats WHERE show_key = ?').run(showKey);
          db.prepare('DELETE FROM held_seats WHERE show_key = ?').run(showKey);
        } else {
          db.exec('DELETE FROM booked_seats; DELETE FROM held_seats;');
          seedSqliteDatabase(db);
        }
      }
      return {
        bookedSeatsByShow: await this.getBookedSeatsMap(),
        heldSeatsByShow: await this.getHeldSeatsMap(),
      };
    },

    async adminClearTestBookings() {
      if (fb?.clearDocs) {
        await fb.clearDocs('bookings');
        await fb.clearDocs('booked_seats');
        await fb.clearDocs('held_seats');
      } else {
        db.exec('DELETE FROM bookings; DELETE FROM booked_seats; DELETE FROM held_seats;');
      }
      return {
        bookedSeatsByShow: await this.getBookedSeatsMap(),
        heldSeatsByShow: await this.getHeldSeatsMap(),
      };
    },

    async getJoinedBookings(userEmail) {
      const cleanEmail = String(userEmail || 'guest@cinesight.com').toLowerCase();
      if (fb) {
        const list = await fb.whereEqDocs('bookings', 'userEmail', cleanEmail);
        list.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
        return list;
      }

      if (supabase) {
        const { data, error } = await supabase
          .from('bookings')
          .select('*, theaters(id, name, location, city)')
          .eq('user_email', cleanEmail)
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          return data.map((r) => ({
            bookingId: r.confirmation_code,
            confirmationCode: r.confirmation_code,
            qrPayload: r.qr_payload,
            theater: r.theaters || r.theater_json,
            auditorium: r.auditorium_json,
            movie: r.movie_json,
            showtime: r.auditorium_json?.showtime || '',
            dateId: 'today',
            dateLabel: 'Today',
            showKey: r.showtime_id,
            seats: r.seats_json,
            total: Number(r.total),
            discount: Number(r.discount || 0),
            promoCode: r.promo_code,
            paymentMethod: r.payment_method,
            hasSnacks: Boolean(r.has_snacks),
            createdAt: new Date(r.created_at).getTime(),
          }));
        }
      }

      const rows = db
        .prepare(`
          SELECT
            b.*,
            t.name AS joined_theater_name,
            t.location AS joined_theater_location,
            t.city AS joined_theater_city,
            s.id AS joined_showtime_id,
            s.format_3d AS joined_format_3d,
            s.language AS joined_language,
            s.show_date AS joined_show_date,
            s.show_time AS joined_show_time
          FROM bookings b
          LEFT JOIN theaters t ON t.id = b.theater_id
          LEFT JOIN showtimes s ON s.id = b.show_key
          WHERE b.user_email = ?
          ORDER BY b.created_at DESC
        `)
        .all(cleanEmail);

      return rows.map(formatSqliteBookingRow);
    },

    async createAtomicBooking(booking) {
      const userEmail = String(booking.userEmail || 'guest@cinesight.com').toLowerCase();
      const showKey = booking.showKey;
      const seatList = Array.isArray(booking.seats) ? booking.seats : [];
      const bookingId = booking.confirmationCode;
      const qrPayload =
        booking.qrPayload ||
        JSON.stringify({
          v: 1,
          bookingId,
          movie: booking.movie?.title || booking.movie?.id,
          theater: booking.theater?.name || booking.theater?.id,
          showtime: booking.showtime,
          date: booking.dateLabel || 'Today',
          seats: seatList.map((s) => s.id),
        });

      if (fb) {
        try {
          await fb.runAtomicBookingTx({
            showKey,
            seatList,
            userEmail,
            sessionId: booking.sessionId || null,
            bookingId,
            bookingDoc: {
              bookingId,
              confirmationCode: bookingId,
              qrPayload,
              userEmail,
              theater: booking.theater || {},
              auditorium: booking.auditorium || {},
              movie: booking.movie || {},
              showtime: booking.showtime,
              dateId: booking.dateId || 'today',
              dateLabel: booking.dateLabel || 'Today',
              showKey,
              seats: seatList,
              total: Number(booking.total || 0),
              discount: Number(booking.discount || 0),
              promoCode: booking.promoCode || null,
              paymentMethod: booking.paymentMethod || 'UPI',
              hasSnacks: Boolean(booking.hasSnacks),
              createdAt: booking.createdAt || Date.now(),
            },
          });
        } catch (err) {
          if (String(err.message).startsWith('SEAT_CONFLICT:')) {
            const conflictSeat = String(err.message).split(':')[1] || '';
            return {
              conflict: true,
              error: `Seat ${conflictSeat} was just booked by another viewer. Please pick another seat.`,
            };
          }
          throw err;
        }

        return {
          conflict: false,
          bookingId,
          qrPayload,
          tickets: await this.getJoinedBookings(userEmail),
          bookedSeatsByShow: await this.getBookedSeatsMap(),
        };
      }

      if (supabase) {
        const seatLabels = seatList.map((s) => s.id);
        const { error } = await supabase.rpc('book_seats_atomic', {
          p_confirmation_code: bookingId,
          p_user_email: userEmail,
          p_theater_id: booking.theater?.id || 'pvr-palladium-mum',
          p_showtime_id: showKey,
          p_auditorium_json: booking.auditorium || {},
          p_movie_json: booking.movie || {},
          p_theater_json: booking.theater || {},
          p_seats_json: seatList,
          p_seat_labels: seatLabels,
          p_total: Number(booking.total || 0),
          p_discount: Number(booking.discount || 0),
          p_promo_code: booking.promoCode || null,
          p_payment_method: booking.paymentMethod || 'UPI',
          p_has_snacks: Boolean(booking.hasSnacks),
          p_qr_payload: qrPayload,
        });

        if (error) {
          if (String(error.message).includes('SEAT_CONFLICT') || error.code === '23505') {
            return {
              conflict: true,
              error: 'One or more selected seats were just booked by another viewer. Please pick another seat.',
            };
          }
          throw error;
        }

        return {
          conflict: false,
          bookingId,
          qrPayload,
          tickets: await this.getJoinedBookings(userEmail),
          bookedSeatsByShow: await this.getBookedSeatsMap(),
        };
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        const checkSeat = db.prepare('SELECT 1 FROM booked_seats WHERE show_key = ? AND seat_id = ?');
        for (const s of seatList) {
          if (checkSeat.get(showKey, s.id)) {
            db.exec('ROLLBACK;');
            return {
              conflict: true,
              error: `Seat ${s.id} was just booked by another viewer. Please pick another seat.`,
            };
          }
        }

        const insertSeat = db.prepare(
          'INSERT INTO booked_seats (show_key, seat_id, user_email, booking_code) VALUES (?, ?, ?, ?)'
        );
        const delHold = db.prepare('DELETE FROM held_seats WHERE show_key = ? AND seat_id = ?');
        for (const s of seatList) {
          insertSeat.run(showKey, s.id, userEmail, bookingId);
          delHold.run(showKey, s.id);
        }

        db.prepare(`
          INSERT INTO bookings
          (confirmation_code, user_email, theater_id, theater_json, auditorium_id, auditorium_json, movie_id, movie_json, showtime, date_id, date_label, show_key, seats_json, total, discount, promo_code, payment_method, has_snacks, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          bookingId,
          userEmail,
          booking.theater?.id || '',
          JSON.stringify(booking.theater || {}),
          booking.auditorium?.id || '',
          JSON.stringify(booking.auditorium || {}),
          booking.movie?.id || '',
          JSON.stringify(booking.movie || {}),
          booking.showtime,
          booking.dateId || 'today',
          booking.dateLabel || 'Today',
          showKey,
          JSON.stringify(seatList),
          Number(booking.total || 0),
          Number(booking.discount || 0),
          booking.promoCode || null,
          booking.paymentMethod || 'UPI',
          booking.hasSnacks ? 1 : 0,
          booking.createdAt || Date.now()
        );

        db.exec('COMMIT;');
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }

      return {
        conflict: false,
        bookingId,
        qrPayload,
        tickets: await this.getJoinedBookings(userEmail),
        bookedSeatsByShow: await this.getBookedSeatsMap(),
      };
    },

    async cancelBooking(code, userEmail) {
      const cleanEmail = String(userEmail || 'guest@cinesight.com').toLowerCase();
      if (fb) {
        await fb.deleteByFieldAndDoc({
          queryCol: 'booked_seats',
          field: 'booking_code',
          value: code,
          docCol: 'bookings',
          docId: code,
        });
        return {
          tickets: await this.getJoinedBookings(cleanEmail),
          bookedSeatsByShow: await this.getBookedSeatsMap(),
        };
      }

      if (supabase) {
        await supabase.from('booked_seats').delete().eq('booking_code', code);
        await supabase
          .from('bookings')
          .delete()
          .eq('confirmation_code', code)
          .eq('user_email', cleanEmail);
        return {
          tickets: await this.getJoinedBookings(cleanEmail),
          bookedSeatsByShow: await this.getBookedSeatsMap(),
        };
      }

      db.exec('BEGIN IMMEDIATE;');
      try {
        db.prepare('DELETE FROM booked_seats WHERE booking_code = ?').run(code);
        db.prepare('DELETE FROM bookings WHERE confirmation_code = ? AND user_email = ?').run(
          code,
          cleanEmail
        );
        db.exec('COMMIT;');
      } catch (err) {
        try {
          db.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }

      return {
        tickets: await this.getJoinedBookings(cleanEmail),
        bookedSeatsByShow: await this.getBookedSeatsMap(),
      };
    },

    async getBookingByCode(rawCode) {
      const code = String(rawCode || '').trim().toUpperCase().replace(/^#/, '');
      if (!code) return null;

      if (fb) {
        const docs = await fb.whereEqDocs('bookings', 'confirmationCode', code);
        return docs[0] || null;
      }

      if (supabase) {
        const { data, error } = await supabase
          .from('bookings')
          .select('*, theaters(id, name, location, city)')
          .eq('confirmation_code', code)
          .limit(1);
        if (!error && Array.isArray(data) && data[0]) {
          const r = data[0];
          return {
            bookingId: r.confirmation_code,
            confirmationCode: r.confirmation_code,
            qrPayload: r.qr_payload,
            theater: r.theaters || r.theater_json,
            auditorium: r.auditorium_json,
            movie: r.movie_json,
            showtime: r.auditorium_json?.showtime || '',
            dateLabel: 'Today',
            seats: r.seats_json,
            total: Number(r.total),
            paymentMethod: r.payment_method,
            createdAt: new Date(r.created_at).getTime(),
          };
        }
        return null;
      }

      const row = db
        .prepare(`
          SELECT
            b.*,
            t.name AS joined_theater_name,
            t.location AS joined_theater_location,
            t.city AS joined_theater_city,
            s.id AS joined_showtime_id,
            s.format_3d AS joined_format_3d,
            s.language AS joined_language,
            s.show_date AS joined_show_date,
            s.show_time AS joined_show_time
          FROM bookings b
          LEFT JOIN theaters t ON t.id = b.theater_id
          LEFT JOIN showtimes s ON s.id = b.show_key
          WHERE b.confirmation_code = ?
          LIMIT 1
        `)
        .get(code);
      return row ? formatSqliteBookingRow(row) : null;
    },

    subscribeBookedSeats(onChange) {
      if (fb?.subscribeCollection) {
        return fb.subscribeCollection('booked_seats', (docs) => {
          const map = {};
          for (const d of docs) {
            const stId = d.showtime_id;
            if (!stId || !d.seat_label) continue;
            if (!map[stId]) map[stId] = [];
            map[stId].push(d.seat_label);
          }
          onChange(map);
        });
      }
      return () => {};
    },

    subscribeHeldSeats(onChange) {
      if (fb?.subscribeCollection) {
        return fb.subscribeCollection('held_seats', (docs) => {
          const now = Date.now();
          const map = {};
          for (const d of docs) {
            if (Number(d.locked_until || 0) <= now) continue;
            const stId = d.showtime_id;
            if (!stId || !d.seat_label) continue;
            if (!map[stId]) map[stId] = [];
            map[stId].push({
              seatId: d.seat_label,
              sessionId: d.session_id,
              lockedUntil: Number(d.locked_until),
            });
          }
          onChange(map);
        });
      }
      return () => {};
    },
  };
}
