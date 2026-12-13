import fs from 'node:fs';
import path from 'node:path';

export const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

/**
 * Loads key=value pairs from project .env into process.env without overwriting existing vars.
 */
export function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

/**
 * Dual in-memory + SQLite persistent TTL cache (minimum 6h for quota-limited APIs).
 */
export function createPersistentCache(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_cache (
      cache_key TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );
  `);

  const memory = new Map();
  const selectStmt = db.prepare(
    'SELECT expires_at, payload_json FROM api_cache WHERE cache_key = ?'
  );
  const upsertStmt = db.prepare(`
    INSERT OR REPLACE INTO api_cache (cache_key, provider, expires_at, created_at, payload_json)
    VALUES (?, ?, ?, ?, ?)
  `);

  return {
    get(key) {
      const now = Date.now();
      const memHit = memory.get(key);
      if (memHit) {
        if (memHit.expiresAt > now) {
          return memHit.value;
        }
        memory.delete(key);
      }

      const row = selectStmt.get(key);
      if (!row) return null;
      if (row.expires_at <= now) {
        db.prepare('DELETE FROM api_cache WHERE cache_key = ?').run(key);
        return null;
      }

      try {
        const parsed = JSON.parse(row.payload_json);
        memory.set(key, { expiresAt: row.expires_at, value: parsed });
        return parsed;
      } catch {
        return null;
      }
    },

    set(key, provider, value, ttlMs = SIX_HOURS_MS) {
      const safeTtl = Math.max(ttlMs, SIX_HOURS_MS);
      const now = Date.now();
      const expiresAt = now + safeTtl;
      memory.set(key, { expiresAt, value });
      upsertStmt.run(key, provider, expiresAt, now, JSON.stringify(value));
    },
  };
}
