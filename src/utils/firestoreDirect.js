import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import {
  ensureFirebaseSession,
  getFirebaseDb,
  isFirebaseWebConfigured,
} from './firebaseWeb';

const DEFAULT_TIER_PRICES = {
  front: 220,
  standard: 320,
  prime: 460,
  vip: 680,
};

export const FIREBASE_PROJECT_ID =
  import.meta.env.VITE_FIREBASE_PROJECT_ID || 'moviebookingapp3d';

export function toFirestoreDocId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function clampStr(val, maxLen, fallback = '') {
  const s = String(val ?? fallback).trim();
  if (!s) return fallback;
  return s.slice(0, maxLen);
}

function clampEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(clean) && clean.length <= 254) {
    return clean;
  }
  return 'guest@cinesight.com';
}

function pickLimitedKeys(obj, maxKeys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const entries = Object.entries(obj).slice(0, maxKeys);
  return Object.fromEntries(entries);
}

function buildBookedMap(rows) {
  const bookedSeatsByShow = {};
  rows.forEach((r) => {
    if (!r?.showtime_id || !r?.seat_label) return;
    if (!bookedSeatsByShow[r.showtime_id]) bookedSeatsByShow[r.showtime_id] = [];
    if (!bookedSeatsByShow[r.showtime_id].includes(r.seat_label)) {
      bookedSeatsByShow[r.showtime_id].push(r.seat_label);
    }
  });
  return bookedSeatsByShow;
}

function buildHeldMap(rows, now = Date.now()) {
  const heldSeatsByShow = {};
  rows.forEach((r) => {
    if (!r?.showtime_id || !r?.seat_label) return;
    if (Number(r.locked_until || 0) <= now) return;
    if (!heldSeatsByShow[r.showtime_id]) heldSeatsByShow[r.showtime_id] = [];
    heldSeatsByShow[r.showtime_id].push({
      seatId: r.seat_label,
      sessionId: r.session_id,
      userEmail: r.user_email,
      lockedUntil: Number(r.locked_until),
    });
  });
  return heldSeatsByShow;
}

async function getReadyDb() {
  if (!isFirebaseWebConfigured) return null;
  await ensureFirebaseSession();
  return getFirebaseDb();
}

export async function fsFetchCatalog() {
  const db = await getReadyDb();
  if (!db) throw new Error('Firebase Web SDK not configured');

  const [theatersSnap, bookedSnap, heldSnap, configSnap] = await Promise.all([
    getDocs(collection(db, 'theaters')),
    getDocs(collection(db, 'booked_seats')),
    getDocs(collection(db, 'held_seats')),
    getDoc(doc(db, 'admin_config', 'pricing')),
  ]);

  const theaters = theatersSnap.docs.map((d) => d.data());
  const bookedRows = bookedSnap.docs.map((d) => d.data());
  const heldRows = heldSnap.docs.map((d) => d.data());
  const cfg = configSnap.exists() ? configSnap.data() : null;

  const cities = Array.from(
    new Set(theaters.map((t) => t.city).filter(Boolean))
  );

  return {
    ok: true,
    provider: 'firestore-web',
    firebaseProjectId: FIREBASE_PROJECT_ID,
    cities: cities.length > 0 ? cities : undefined,
    theaters: theaters.length > 0 ? theaters : undefined,
    bookedSeatsByShow: buildBookedMap(bookedRows),
    heldSeatsByShow: buildHeldMap(heldRows),
    tierPrices: cfg?.tierPrices || DEFAULT_TIER_PRICES,
  };
}

export async function fsSubscribeSeatStream(onUpdate) {
  const db = await getReadyDb();
  if (!db) return () => {};

  const bookedRowsRef = { current: [] };
  const heldRowsRef = { current: [] };

  const emitSeats = () => {
    onUpdate({
      type: 'snapshot',
      provider: 'firestore-web',
      bookedSeatsByShow: buildBookedMap(bookedRowsRef.current),
      heldSeatsByShow: buildHeldMap(heldRowsRef.current),
    });
  };

  const unsubBooked = onSnapshot(
    collection(db, 'booked_seats'),
    (snap) => {
      bookedRowsRef.current = snap.docs.map((d) => d.data());
      emitSeats();
    },
    (err) => {
      console.warn('Firestore booked_seats listener:', err?.message);
    }
  );

  const unsubHeld = onSnapshot(
    collection(db, 'held_seats'),
    (snap) => {
      heldRowsRef.current = snap.docs.map((d) => d.data());
      emitSeats();
    },
    (err) => {
      console.warn('Firestore held_seats listener:', err?.message);
    }
  );

  const unsubConfig = onSnapshot(
    doc(db, 'admin_config', 'pricing'),
    (snap) => {
      if (snap.exists() && snap.data()?.tierPrices) {
        onUpdate({
          type: 'prices',
          provider: 'firestore-web',
          tierPrices: snap.data().tierPrices,
        });
      }
    },
    () => {}
  );

  return () => {
    unsubBooked();
    unsubHeld();
    unsubConfig();
  };
}

let holdQueue = Promise.resolve();
let bookingEpoch = 0;

export function fsSyncSeatHolds({ showKey, seatIds = [], sessionId, userEmail }) {
  const myEpoch = bookingEpoch;
  const run = async () => {
    if (myEpoch !== bookingEpoch) return { ok: true, skipped: true };
    const db = await getReadyDb();
    const user = await ensureFirebaseSession();
    if (!db || !user?.uid) return { ok: false, error: 'Firestore unavailable' };
    if (myEpoch !== bookingEpoch) return { ok: true, skipped: true };

    const cleanShow = clampStr(showKey, 200);
    const cleanSession = clampStr(sessionId || user.uid, 120);
    const cleanEmail = clampEmail(userEmail || user.email);
    const cleanSeats = seatIds.map((s) => clampStr(s, 16)).filter(Boolean).slice(0, 20);
    const now = Date.now();
    const lockedUntil = now + 5 * 60 * 1000;

    try {
      const existingSnap = await getDocs(
        query(collection(db, 'held_seats'), where('showtime_id', '==', cleanShow))
      );
      if (myEpoch !== bookingEpoch) return { ok: true, skipped: true };

      const targetRefs = cleanSeats.map((sid) => ({
        sid,
        bookedRef: doc(db, 'booked_seats', toFirestoreDocId(`${cleanShow}__${sid}`)),
        heldRef: doc(db, 'held_seats', toFirestoreDocId(`${cleanShow}__${sid}`)),
      }));

      const [bookedSnaps, heldSnaps] = await Promise.all([
        Promise.all(targetRefs.map((x) => getDoc(x.bookedRef))),
        Promise.all(targetRefs.map((x) => getDoc(x.heldRef))),
      ]);

      for (let i = 0; i < bookedSnaps.length; i++) {
        if (bookedSnaps[i].exists()) {
          return { ok: false, error: `Seat ${targetRefs[i].sid} is already booked.` };
        }
      }

      for (let i = 0; i < heldSnaps.length; i++) {
        const snap = heldSnaps[i];
        if (!snap.exists()) continue;
        const d = snap.data();
        const isUnexpired = Number(d.locked_until || 0) > now;
        const isOwned = d.owner_uid === user.uid || d.session_id === cleanSession;
        if (isUnexpired && !isOwned) {
          return { ok: false, error: `Seat ${targetRefs[i].sid} is currently held by another viewer.` };
        }
      }

      if (myEpoch !== bookingEpoch) return { ok: true, skipped: true };

      const ops = [];
      existingSnap.docs.forEach((docSnap) => {
        const d = docSnap.data();
        const isMine = d.owner_uid === user.uid || d.session_id === cleanSession;
        if (isMine && !cleanSeats.includes(d.seat_label)) {
          ops.push(deleteDoc(docSnap.ref));
        }
      });

      targetRefs.forEach(({ sid, heldRef }) => {
        ops.push(
          setDoc(heldRef, {
            showtime_id: cleanShow,
            seat_label: sid,
            session_id: cleanSession,
            user_email: cleanEmail,
            owner_uid: user.uid,
            locked_until: lockedUntil,
            updated_at: now,
          })
        );
      });

      await Promise.all(ops);
      return { ok: true, lockedUntil };
    } catch (err) {
      return { ok: false, error: err?.message || 'Hold sync failed' };
    }
  };

  holdQueue = holdQueue.then(run, run);
  return holdQueue;
}

export async function fsReleaseSeatHolds({ showKey, sessionId }) {
  return fsSyncSeatHolds({ showKey, seatIds: [], sessionId, userEmail: 'guest@cinesight.com' });
}

export async function fsFetchUserBookings(email) {
  const db = await getReadyDb();
  const user = await ensureFirebaseSession();
  if (!db || !user?.uid) return { ok: true, tickets: [] };

  const results = new Map();
  const snaps = [];

  snaps.push(
    getDocs(query(collection(db, 'bookings'), where('ownerUid', '==', user.uid)))
  );

  const cleanEmail = String(email || user.email || '').trim().toLowerCase();
  if (user.email && cleanEmail === user.email.toLowerCase()) {
    snaps.push(
      getDocs(query(collection(db, 'bookings'), where('userEmail', '==', cleanEmail)))
    );
  }

  const settled = await Promise.allSettled(snaps);
  settled.forEach((item) => {
    if (item.status === 'fulfilled') {
      item.value.docs.forEach((d) => {
        const data = d.data();
        results.set(data.confirmationCode || d.id, data);
      });
    }
  });

  const tickets = Array.from(results.values()).sort(
    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
  );
  return { ok: true, tickets };
}

function sanitizeBookingForFirestore(booking, uid) {
  const code = clampStr(booking.confirmationCode || booking.bookingId || `CMS-${Date.now().toString(36).toUpperCase()}`, 64);
  const cleanEmail = clampEmail(booking.userEmail);
  const seats = Array.isArray(booking.seats) ? booking.seats.slice(0, 20) : [];

  return {
    bookingId: code,
    confirmationCode: code,
    qrPayload: clampStr(booking.qrPayload || JSON.stringify({ bookingId: code }), 4000),
    userEmail: cleanEmail,
    ownerUid: uid,
    theater: pickLimitedKeys(booking.theater, 20),
    auditorium: pickLimitedKeys(booking.auditorium, 25),
    movie: pickLimitedKeys(booking.movie, 50),
    showtime: clampStr(booking.showtime, 60, '9:15 PM'),
    dateId: clampStr(booking.dateId, 40, 'today'),
    dateLabel: clampStr(booking.dateLabel, 60, 'Today'),
    showKey: clampStr(booking.showKey, 250),
    seats,
    total: Math.max(0, Math.min(1000000, Number(booking.total || 0))),
    discount: Math.max(0, Math.min(1000000, Number(booking.discount || 0))),
    promoCode: booking.promoCode ? clampStr(booking.promoCode, 40) : null,
    paymentMethod: clampStr(booking.paymentMethod, 40, 'UPI'),
    hasSnacks: Boolean(booking.hasSnacks),
    createdAt: Number(booking.createdAt || Date.now()),
  };
}

export async function fsCreateBooking(bookingPayload) {
  bookingEpoch += 1;
  await holdQueue.catch(() => {});
  const db = await getReadyDb();
  const user = await ensureFirebaseSession();
  if (!db || !user?.uid) return { ok: false, error: 'Firestore unavailable' };

  const booking = sanitizeBookingForFirestore(bookingPayload, user.uid);
  const now = Date.now();
  const cleanSession = clampStr(bookingPayload.sessionId || user.uid, 120);

  try {
    await runTransaction(db, async (tx) => {
      const seatRefs = booking.seats.map((s) => ({
        seat: s,
        bookedRef: doc(db, 'booked_seats', toFirestoreDocId(`${booking.showKey}__${s.id}`)),
        heldRef: doc(db, 'held_seats', toFirestoreDocId(`${booking.showKey}__${s.id}`)),
      }));

      const bookedSnaps = await Promise.all(seatRefs.map((x) => tx.get(x.bookedRef)));
      const heldSnaps = await Promise.all(seatRefs.map((x) => tx.get(x.heldRef)));

      for (let i = 0; i < bookedSnaps.length; i++) {
        if (bookedSnaps[i].exists()) {
          throw new Error(`SEAT_CONFLICT:${seatRefs[i].seat.id}`);
        }
      }

      for (let i = 0; i < heldSnaps.length; i++) {
        if (!heldSnaps[i].exists()) continue;
        const h = heldSnaps[i].data();
        const isUnexpired = Number(h.locked_until || 0) > now;
        const isMine = h.owner_uid === user.uid || h.session_id === cleanSession;
        if (isUnexpired && !isMine) {
          throw new Error(`SEAT_HELD:${seatRefs[i].seat.id}`);
        }
      }

      seatRefs.forEach(({ seat, bookedRef, heldRef }, idx) => {
        tx.set(bookedRef, {
          showtime_id: booking.showKey,
          seat_label: clampStr(seat.id, 16),
          user_email: booking.userEmail,
          booking_code: booking.confirmationCode,
          owner_uid: user.uid,
          created_at: now,
        });
        if (heldSnaps[idx].exists()) {
          tx.delete(heldRef);
        }
      });

      tx.set(doc(db, 'bookings', booking.confirmationCode), booking);
    });

    const [bookedSnap, userRes] = await Promise.all([
      getDocs(collection(db, 'booked_seats')),
      fsFetchUserBookings(booking.userEmail),
    ]);

    return {
      ok: true,
      provider: 'firestore-web',
      bookingId: booking.bookingId,
      qrPayload: booking.qrPayload,
      total: booking.total,
      bookedSeatsByShow: buildBookedMap(bookedSnap.docs.map((d) => d.data())),
      tickets: userRes.tickets,
    };
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.startsWith('SEAT_CONFLICT:')) {
      return {
        ok: false,
        status: 409,
        error: `Seat ${msg.split(':')[1]} was just booked by another moviegoer. Please pick another seat.`,
      };
    }
    if (msg.startsWith('SEAT_HELD:')) {
      return {
        ok: false,
        status: 409,
        error: `Seat ${msg.split(':')[1]} is currently held by another viewer.`,
      };
    }
    return { ok: false, error: msg || 'Booking transaction failed' };
  }
}

export async function fsImportBooking(bookingPayload) {
  return fsCreateBooking(bookingPayload?.booking || bookingPayload);
}

export async function fsVerifyBooking(code) {
  const db = await getReadyDb();
  if (!db) return { ok: false, valid: false, error: 'Firestore unavailable' };

  const clean = clampStr(String(code || '').replace(/^#/, '').toUpperCase(), 64);
  if (!clean) return { ok: false, valid: false, error: 'Invalid code' };

  const snap = await getDoc(doc(db, 'bookings', clean));
  if (!snap.exists()) {
    return { ok: false, valid: false, error: `No reservation found for #${clean} in Cloud Firestore.` };
  }

  return {
    ok: true,
    valid: true,
    provider: 'firestore-web',
    ticket: snap.data(),
  };
}

export async function fsDeleteBooking(confirmationCode, userEmail) {
  const db = await getReadyDb();
  const user = await ensureFirebaseSession();
  if (!db || !user?.uid) return { ok: false, error: 'Firestore unavailable' };

  const clean = clampStr(confirmationCode, 64);
  const snap = await getDoc(doc(db, 'bookings', clean));
  const data = snap.exists() ? snap.data() : null;

  const byCodeSnap = await getDocs(
    query(collection(db, 'booked_seats'), where('booking_code', '==', clean))
  );

  const batch = writeBatch(db);
  if (snap.exists()) {
    batch.delete(doc(db, 'bookings', clean));
  }

  const deletedRefs = new Set();
  byCodeSnap.docs.forEach((d) => {
    deletedRefs.add(d.ref.path);
    batch.delete(d.ref);
  });

  if (data?.showKey && Array.isArray(data.seats)) {
    data.seats.forEach((s) => {
      const ref = doc(db, 'booked_seats', toFirestoreDocId(`${data.showKey}__${s.id}`));
      if (!deletedRefs.has(ref.path)) {
        batch.delete(ref);
      }
    });
  }

  await batch.commit();

  const [bookedSnap, userRes] = await Promise.all([
    getDocs(collection(db, 'booked_seats')),
    fsFetchUserBookings(userEmail),
  ]);

  return {
    ok: true,
    bookedSeatsByShow: buildBookedMap(bookedSnap.docs.map((d) => d.data())),
    tickets: userRes.tickets,
  };
}

export async function fsAdminFetchState(pin) {
  if (String(pin || '').trim() !== '2026') {
    return { ok: false, error: 'Invalid admin PIN.' };
  }

  const db = await getReadyDb();
  const user = await ensureFirebaseSession();
  if (!db) return { ok: false, error: 'Firestore unavailable' };

  const [bookedSnap, heldSnap, configSnap, bookingsRes] = await Promise.all([
    getDocs(collection(db, 'booked_seats')),
    getDocs(collection(db, 'held_seats')),
    getDoc(doc(db, 'admin_config', 'pricing')),
    fsFetchUserBookings(user?.email),
  ]);

  const bookedRows = bookedSnap.docs.map((d) => d.data());
  const heldRows = heldSnap.docs.map((d) => d.data());
  const now = Date.now();
  const activeHolds = heldRows.filter((h) => Number(h.locked_until || 0) > now);
  const recentBookings = bookingsRes.tickets || [];
  const totalRevenue = recentBookings.reduce((sum, b) => sum + Number(b.total || 0), 0);

  return {
    ok: true,
    provider: 'firestore-web',
    firebaseProjectId: FIREBASE_PROJECT_ID,
    bookingsCount: recentBookings.length,
    totalRevenue,
    totalBookedSeats: bookedRows.length,
    totalHeldSeats: activeHolds.length,
    recentBookings,
    activeHolds,
    tierPrices: (configSnap.exists() && configSnap.data()?.tierPrices) || DEFAULT_TIER_PRICES,
  };
}

export async function fsAdminUpdatePrices(pin, tierPrices) {
  if (String(pin || '').trim() !== '2026') {
    return { ok: false, error: 'Invalid admin PIN.' };
  }

  const db = await getReadyDb();
  const user = await ensureFirebaseSession();
  if (!db || !user) return { ok: false, error: 'Firestore unavailable' };

  if (user.isAnonymous) {
    return {
      ok: false,
      error: 'Please sign in with Google or Email first to update live Firestore pricing.',
    };
  }

  const cleanPrices = {
    front: Number(tierPrices?.front || 220),
    standard: Number(tierPrices?.standard || 320),
    prime: Number(tierPrices?.prime || 460),
    vip: Number(tierPrices?.vip || 680),
  };

  await setDoc(doc(db, 'admin_config', 'pricing'), {
    tierPrices: cleanPrices,
    updatedAt: Date.now(),
    updatedBy: user.email || 'admin',
    updatedByUid: user.uid,
  });

  return { ok: true, tierPrices: cleanPrices };
}

export async function fsAdminResetShowtime(pin, showKey = null) {
  if (String(pin || '').trim() !== '2026') {
    return { ok: false, error: 'Invalid admin PIN.' };
  }

  const db = await getReadyDb();
  const user = await ensureFirebaseSession();
  if (!db || !user) return { ok: false, error: 'Firestore unavailable' };

  const heldSnap = showKey
    ? await getDocs(query(collection(db, 'held_seats'), where('showtime_id', '==', showKey)))
    : await getDocs(collection(db, 'held_seats'));

  await Promise.allSettled(heldSnap.docs.map((d) => deleteDoc(d.ref)));

  if (!user.isAnonymous && showKey) {
    const bookedSnap = await getDocs(
      query(collection(db, 'booked_seats'), where('showtime_id', '==', showKey))
    );
    await Promise.allSettled(bookedSnap.docs.map((d) => deleteDoc(d.ref)));
  }

  const [allBooked, allHeld] = await Promise.all([
    getDocs(collection(db, 'booked_seats')),
    getDocs(collection(db, 'held_seats')),
  ]);

  return {
    ok: true,
    bookedSeatsByShow: buildBookedMap(allBooked.docs.map((d) => d.data())),
    heldSeatsByShow: buildHeldMap(allHeld.docs.map((d) => d.data())),
  };
}
