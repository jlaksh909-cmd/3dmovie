import { getFirebaseIdToken, isFirebaseWebConfigured } from './firebaseWeb';
import {
  fsFetchCatalog,
  fsSubscribeSeatStream,
  fsFetchUserBookings,
  fsVerifyBooking,
  fsCreateBooking,
  fsImportBooking,
  fsDeleteBooking,
  fsSyncSeatHolds,
  fsReleaseSeatHolds,
  fsAdminFetchState,
  fsAdminUpdatePrices,
  fsAdminResetShowtime,
} from './firestoreDirect';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function isStaticHostingWithoutBackend() {
  if (API_BASE) return false;
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  return !isLocalHost;
}

export function useDirectFirestore() {
  return isStaticHostingWithoutBackend() && isFirebaseWebConfigured;
}

export function hasLiveDatabaseSync() {
  return !isStaticHostingWithoutBackend() || isFirebaseWebConfigured;
}

export function apiUrl(path) {
  return `${API_BASE}${path}`;
}

export function getSeatStreamUrl() {
  return apiUrl('/api/seats/stream');
}

async function fetchJson(path, options = {}, { throwOnHttpError = true } = {}) {
  const token = await getFirebaseIdToken();
  const headers = { ...(options.headers || {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(apiUrl(path), { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('Backend API returned non-JSON response');
    err.isStaticHostFallback = true;
    throw err;
  }
  const data = await res.json();
  if (throwOnHttpError && !res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function subscribeSeatStream(onSeats, onStatusChange) {
  if (useDirectFirestore()) {
    onStatusChange?.(true);
    return fsSubscribeSeatStream((payload) => {
      onStatusChange?.(true);
      onSeats(payload);
    });
  }
  if (isStaticHostingWithoutBackend()) {
    onStatusChange?.(false);
    return () => {};
  }
  let es = null;
  try {
    es = new EventSource(getSeatStreamUrl());
    es.addEventListener('seats', (event) => {
      try {
        const parsed = JSON.parse(event.data || '{}');
        onStatusChange?.(true);
        onSeats(parsed);
      } catch {
        // ignore malformed event payload
      }
    });
    es.onerror = () => {
      onStatusChange?.(false);
    };
  } catch {
    onStatusChange?.(false);
  }
  return () => {
    if (es) es.close();
  };
}

export async function fetchCatalog() {
  if (useDirectFirestore()) return fsFetchCatalog();
  return fetchJson('/api/catalog');
}

export async function fetchCityTheaters(city = 'Mumbai') {
  return fetchJson(`/api/theaters?city=${encodeURIComponent(city)}`);
}

export async function fetchNowPlayingMovies(region = 'IN', city = '') {
  const params = new URLSearchParams({ region });
  if (city) params.set('city', city);
  return fetchJson(`/api/movies/now-playing?${params.toString()}`);
}

export async function fetchMovieDetails(movieId, city = '') {
  const q = city ? `?city=${encodeURIComponent(city)}` : '';
  return fetchJson(`/api/movies/${encodeURIComponent(movieId)}${q}`);
}

export async function fetchShowtimes({ movieTitle, location, date = 'Today' }) {
  const params = new URLSearchParams({
    movieTitle: movieTitle || '',
    location: location || 'Mumbai',
    date,
  });
  return fetchJson(`/api/showtimes?${params.toString()}`);
}

export async function fetchSeatLayout({
  showtimeId,
  auditoriumId,
  movieId,
  showtime,
  theaterId,
  dateId,
}) {
  const params = new URLSearchParams({
    auditoriumId: auditoriumId || 'imax',
    movieId: movieId || 'ramayana-2026',
    showtime: showtime || '9:15 PM',
    theaterId: theaterId || 'pvr-palladium-mum',
    dateId: dateId || 'today',
  });
  return fetchJson(`/api/seats/${encodeURIComponent(showtimeId)}?${params.toString()}`);
}

export async function fetchRecommendedSeats({
  showtimeId,
  auditoriumId,
  movieId,
  showtime,
  theaterId,
  dateId,
  count = 2,
}) {
  const params = new URLSearchParams({
    auditoriumId: auditoriumId || 'imax',
    movieId: movieId || 'ramayana-2026',
    showtime: showtime || '7:10 PM',
    theaterId: theaterId || 'pvr-palladium-mum',
    dateId: dateId || 'today',
    count: String(count),
  });
  return fetchJson(
    `/api/seats/${encodeURIComponent(showtimeId)}/recommend?${params.toString()}`
  );
}

export async function checkDbHealth() {
  try {
    return await fetchJson('/api/health');
  } catch {
    return { ok: false };
  }
}

export async function apiRegister({ name, email, password }) {
  return fetchJson(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiLogin({ email, password }) {
  return fetchJson(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiFetchBookings(email) {
  if (useDirectFirestore()) return fsFetchUserBookings(email);
  return fetchJson(
    `/api/bookings?email=${encodeURIComponent(email || 'guest@cinesight.com')}`
  );
}

export const apiFetchTickets = apiFetchBookings;

export async function apiVerifyBooking(code) {
  if (useDirectFirestore()) return fsVerifyBooking(code);
  const cleanCode = String(code || '').trim().replace(/^#/, '');
  return fetchJson(
    `/api/bookings/verify/${encodeURIComponent(cleanCode)}`,
    {},
    { throwOnHttpError: false }
  );
}

export async function apiCreateBooking(payload) {
  if (useDirectFirestore()) return fsCreateBooking(payload);
  return fetchJson(
    '/api/bookings',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { throwOnHttpError: false }
  );
}

export async function apiFetchPaymentConfig() {
  return fetchJson('/api/payments/config', {}, { throwOnHttpError: false });
}

export async function apiCreatePaymentOrder(payload) {
  return fetchJson(
    '/api/payments/create-order',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { throwOnHttpError: false }
  );
}

export async function apiVerifyPaymentAndBook(payload) {
  return fetchJson(
    '/api/payments/verify-and-book',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { throwOnHttpError: false }
  );
}

export async function apiResendTicketEmail(code, email) {
  return fetchJson(
    `/api/bookings/${encodeURIComponent(code)}/resend-email`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiImportBooking(payload) {
  if (useDirectFirestore()) return fsImportBooking(payload);
  return fetchJson(
    '/api/bookings/import',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { throwOnHttpError: false }
  );
}

export async function apiDeleteBooking(confirmationCode, email) {
  if (useDirectFirestore()) return fsDeleteBooking(confirmationCode, email);
  return fetchJson(
    `/api/bookings/${encodeURIComponent(confirmationCode)}?email=${encodeURIComponent(
      email || 'guest@cinesight.com'
    )}`,
    { method: 'DELETE' },
    { throwOnHttpError: false }
  );
}

export function getHolderSessionId() {
  if (typeof window === 'undefined') return 'server-session';
  const key = 'cinemyshow_holder_session_id';
  let id = window.sessionStorage.getItem(key);
  if (!id) {
    id = `sess_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    window.sessionStorage.setItem(key, id);
  }
  return id;
}

export async function apiSyncSeatHolds({ showKey, seatIds, sessionId, userEmail }) {
  if (useDirectFirestore()) return fsSyncSeatHolds({ showKey, seatIds, sessionId, userEmail });
  return fetchJson(
    '/api/seats/hold',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showKey, seatIds, sessionId, userEmail }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiReleaseSeatHolds({ showKey, sessionId }) {
  if (useDirectFirestore()) return fsReleaseSeatHolds({ showKey, sessionId });
  return fetchJson(
    '/api/seats/release',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showKey, sessionId }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiAdminFetchState(pin) {
  if (useDirectFirestore()) return fsAdminFetchState(pin);
  return fetchJson(
    '/api/admin/state',
    { headers: { 'X-Admin-Pin': pin } },
    { throwOnHttpError: false }
  );
}

export async function apiAdminUpdatePrices(pin, tierPrices) {
  if (useDirectFirestore()) return fsAdminUpdatePrices(pin, tierPrices);
  return fetchJson(
    '/api/admin/prices',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': pin },
      body: JSON.stringify({ tierPrices }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiAdminResetShowtime(pin, showKey = null) {
  if (useDirectFirestore()) return fsAdminResetShowtime(pin, showKey);
  return fetchJson(
    '/api/admin/reset-showtime',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': pin },
      body: JSON.stringify({ showKey }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiAdminClearBookings(pin) {
  if (useDirectFirestore()) return fsAdminResetShowtime(pin, null);
  return fetchJson(
    '/api/admin/clear-bookings',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Pin': pin },
      body: JSON.stringify({}),
    },
    { throwOnHttpError: false }
  );
}

export async function apiAdminDeleteBooking(pin, confirmationCode, userEmail) {
  if (useDirectFirestore()) {
    const del = await fsDeleteBooking(confirmationCode, userEmail);
    if (!del?.ok) return del;
    const state = await fsAdminFetchState(pin);
    return { ...state, bookedSeatsByShow: del.bookedSeatsByShow };
  }
  return fetchJson(
    `/api/admin/bookings/${encodeURIComponent(confirmationCode)}?email=${encodeURIComponent(
      userEmail || ''
    )}`,
    {
      method: 'DELETE',
      headers: { 'X-Admin-Pin': pin },
    },
    { throwOnHttpError: false }
  );
}


export async function apiCreateGroupRoom(payload) {
  return fetchJson(
    '/api/rooms',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { throwOnHttpError: false }
  );
}

export async function apiGetGroupRoom(roomCode) {
  return fetchJson(`/api/rooms/${encodeURIComponent(roomCode)}`, {}, { throwOnHttpError: false });
}

export async function apiJoinGroupRoom(roomCode, payload) {
  return fetchJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/join`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { throwOnHttpError: false }
  );
}

export async function apiToggleGroupSeat(roomCode, { participantId, seat }) {
  return fetchJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/seats/toggle`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId, seat }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiSwapGroupSeat(roomCode, { participantId, oldSeatId, newSeat }) {
  return fetchJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/seats/swap`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId, oldSeatId, newSeat }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiUpdateGroupAddons(roomCode, { participantId, addons }) {
  return fetchJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/addons`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId, addons }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiLockGroupRoom(roomCode, { participantId }) {
  return fetchJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/lock`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId }),
    },
    { throwOnHttpError: false }
  );
}

export async function apiPayGroupShare(roomCode, { participantId, simulateAll = false, paymentMethod = 'UPI' }) {
  return fetchJson(
    `/api/rooms/${encodeURIComponent(roomCode)}/pay`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ participantId, simulateAll, paymentMethod }),
    },
    { throwOnHttpError: false }
  );
}

export function subscribeGroupRoomStream(roomCode, onRoomData, onStatusChange) {
  let es = null;
  let closed = false;
  let pollTimer = null;

  const doPoll = async () => {
    if (closed) return;
    try {
      const res = await apiGetGroupRoom(roomCode);
      if (!closed && res?.ok) {
        onRoomData({ room: res.room, participants: res.participants });
      }
    } catch {
      // ignore poll failure
    }
  };

  try {
    es = new EventSource(apiUrl(`/api/rooms/${encodeURIComponent(roomCode)}/stream`));
    es.addEventListener('room', (ev) => {
      try {
        const parsed = JSON.parse(ev.data || '{}');
        if (parsed?.room) {
          onStatusChange?.(true);
          onRoomData(parsed);
        }
      } catch {
        // ignore parse error
      }
    });
    es.onerror = () => {
      onStatusChange?.(false);
    };
  } catch {
    onStatusChange?.(false);
  }

  // Fallback polling every 2.5s so changes always appear even if SSE buffers
  pollTimer = window.setInterval(doPoll, 2500);

  return () => {
    closed = true;
    if (es) es.close();
    if (pollTimer) window.clearInterval(pollTimer);
  };
}
