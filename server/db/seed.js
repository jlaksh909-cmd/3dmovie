import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { loadEnvFile } from '../services/cache.js';
import { SEED_THEATERS } from '../seedData.js';
import { getFirestoreAdapter } from './firebaseClient.js';
import {
  buildCanonicalShowtimes,
  buildSeedBookedSeats,
  seedSqliteDatabase,
} from './repository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(path.resolve(__dirname, '../../.env'));

async function main() {
  // Option 1: Firebase Firestore (Admin OR authenticated Modular SDK)
  const fb = await getFirestoreAdapter();
  if (fb) {
    const items = [];
    for (const t of SEED_THEATERS) {
      items.push({ col: 'theaters', id: t.id, data: t });
    }

    const showtimes = buildCanonicalShowtimes();
    for (const s of showtimes) {
      items.push({ col: 'showtimes', id: s.id, data: s });
    }

    const bookedSeats = buildSeedBookedSeats();
    for (const bs of bookedSeats) {
      items.push({
        col: 'booked_seats',
        id: `${bs.showtime_id}__${bs.seat_label}`,
        data: { ...bs, created_at: Date.now() },
      });
    }

    await fb.upsertBatch(items);
    console.log(
      `[Seed OK] Firebase Firestore (${fb.projectId}, mode=${fb.mode}) populated: ${SEED_THEATERS.length} theaters, ${showtimes.length} 3D showtimes, ${bookedSeats.length} pre-booked seats.`
    );
    return;
  }

  // Option 2: Supabase PostgreSQL
  const supabaseUrl = String(process.env.SUPABASE_URL || '').trim();
  const supabaseKey = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || ''
  ).trim();

  if (supabaseUrl && supabaseKey) {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });

    const { error: thErr } = await supabase.from('theaters').upsert(SEED_THEATERS, {
      onConflict: 'id',
    });
    if (thErr) throw new Error(`Supabase theaters seed failed: ${thErr.message}`);

    const showtimes = buildCanonicalShowtimes();
    const { error: shErr } = await supabase.from('showtimes').upsert(showtimes, {
      onConflict: 'id',
    });
    if (shErr) throw new Error(`Supabase showtimes seed failed: ${shErr.message}`);

    const bookedSeats = buildSeedBookedSeats();
    const { error: bsErr } = await supabase.from('booked_seats').upsert(bookedSeats, {
      onConflict: 'showtime_id,seat_label',
      ignoreDuplicates: true,
    });
    if (bsErr) throw new Error(`Supabase booked_seats seed failed: ${bsErr.message}`);

    console.log(
      `[Seed OK] Supabase populated: ${SEED_THEATERS.length} theaters, ${showtimes.length} 3D showtimes, ${bookedSeats.length} sample booked seats.`
    );
    return;
  }

  // Option 3: Local Persistent SQLite
  const dbPath = path.resolve(__dirname, '../cinema.db');
  const db = new DatabaseSync(dbPath);
  const stats = seedSqliteDatabase(db);
  console.log(
    `[Seed OK] SQLite (${dbPath}) populated: ${stats.theatersCount} theaters, ${stats.showtimesCount} 3D showtimes, ${stats.seededSeatsCount} pre-booked seats.`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Seed Failed]', err.message);
    process.exit(1);
  });
