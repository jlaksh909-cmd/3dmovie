const USERS_KEY = 'cinesight_users_v1';
const SESSION_KEY = 'cinesight_session_v1';
const BOOKED_KEY = 'cinesight_booked_seats_v1';
const TICKETS_KEY = 'cinesight_tickets_v1';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota/storage errors in restricted environments
  }
}

export function getSavedSession() {
  return readJson(SESSION_KEY, null);
}

export function saveSession(user) {
  if (!user) return;
  writeJson(SESSION_KEY, user);
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function registerAccount({ name, email, password }) {
  const cleanEmail = email.trim().toLowerCase();
  const users = readJson(USERS_KEY, {});
  if (users[cleanEmail]) {
    return { ok: false, error: 'An account with this email already exists. Please sign in.' };
  }
  const userRecord = {
    name: name.trim(),
    email: cleanEmail,
    password,
    createdAt: Date.now(),
  };
  users[cleanEmail] = userRecord;
  writeJson(USERS_KEY, users);
  const publicUser = { name: userRecord.name, email: userRecord.email, isGuest: false };
  saveSession(publicUser);
  return { ok: true, user: publicUser };
}

export function authenticateAccount({ email, password }) {
  const cleanEmail = email.trim().toLowerCase();
  const users = readJson(USERS_KEY, {});
  const existing = users[cleanEmail];

  if (existing) {
    if (existing.password !== password) {
      return { ok: false, error: 'Incorrect password for this account.' };
    }
    const publicUser = { name: existing.name, email: existing.email, isGuest: false };
    saveSession(publicUser);
    return { ok: true, user: publicUser };
  }

  // First-time convenient login creates a local profile automatically
  const fallbackName = cleanEmail
    .split('@')[0]
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  const userRecord = {
    name: fallbackName,
    email: cleanEmail,
    password,
    createdAt: Date.now(),
  };
  users[cleanEmail] = userRecord;
  writeJson(USERS_KEY, users);
  const publicUser = { name: fallbackName, email: cleanEmail, isGuest: false };
  saveSession(publicUser);
  return { ok: true, user: publicUser };
}

export function loadBookedSeatsMap() {
  const raw = readJson(BOOKED_KEY, {});
  const result = {};
  Object.entries(raw).forEach(([showKey, ids]) => {
    if (Array.isArray(ids)) {
      result[showKey] = new Set(ids);
    }
  });
  return result;
}

export function saveBookedSeatsMap(map) {
  const serializable = {};
  Object.entries(map).forEach(([showKey, setVal]) => {
    serializable[showKey] = Array.from(setVal || []);
  });
  writeJson(BOOKED_KEY, serializable);
}

export function loadTicketsForUser(email) {
  const all = readJson(TICKETS_KEY, {});
  const key = (email || 'guest@cinesight.com').toLowerCase();
  return Array.isArray(all[key]) ? all[key] : [];
}

export function saveTicketForUser(email, ticket) {
  const all = readJson(TICKETS_KEY, {});
  const key = (email || 'guest@cinesight.com').toLowerCase();
  const list = Array.isArray(all[key]) ? all[key] : [];
  all[key] = [ticket, ...list];
  writeJson(TICKETS_KEY, all);
  return all[key];
}

export function removeTicketForUser(email, confirmationCode) {
  const all = readJson(TICKETS_KEY, {});
  const key = (email || 'guest@cinesight.com').toLowerCase();
  const list = Array.isArray(all[key]) ? all[key] : [];
  all[key] = list.filter((t) => t.confirmationCode !== confirmationCode);
  writeJson(TICKETS_KEY, all);
  return all[key];
}
