import fs from 'node:fs';
import path from 'node:path';

export function toFirestoreDocId(raw) {
  return String(raw || '').replace(/[^a-zA-Z0-9._-]+/g, '_');
}

function loadServiceAccountCredential() {
  const serviceAccountPath = String(process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '').trim();
  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const clientEmail = String(process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || '')
    .trim()
    .replace(/\\n/g, '\n');

  const defaultPath = path.resolve(process.cwd(), 'server/firebaseServiceAccount.json');

  if (serviceAccountPath) {
    const resolved = path.resolve(process.cwd(), serviceAccountPath);
    if (fs.existsSync(resolved)) {
      return JSON.parse(fs.readFileSync(resolved, 'utf8'));
    }
  } else if (fs.existsSync(defaultPath)) {
    return JSON.parse(fs.readFileSync(defaultPath, 'utf8'));
  } else if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }
  return null;
}

/**
 * Returns a unified Firestore adapter backed by either:
 * 1) firebase-admin (if Service Account JSON/env credentials exist), OR
 * 2) Firebase Modular JS SDK + authenticated backend user (from .env Web SDK config).
 * Returns null if neither Firebase configuration is present.
 */
export async function getFirestoreAdapter() {
  // Priority 1: Admin SDK with Service Account
  try {
    const cred = loadServiceAccountCredential();
    if (cred) {
      const adminApp = await import('firebase-admin/app');
      const adminFs = await import('firebase-admin/firestore');
      const app =
        adminApp.getApps().length > 0
          ? adminApp.getApps()[0]
          : adminApp.initializeApp({ credential: adminApp.cert(cred) });
      const db = adminFs.getFirestore(app);
      const projectId = cred.project_id || cred.projectId || process.env.FIREBASE_PROJECT_ID;

      return {
        mode: 'admin',
        projectId,

        async getDocData(col, docId) {
          const snap = await db.collection(col).doc(toFirestoreDocId(docId)).get();
          return snap.exists ? snap.data() : null;
        },

        async setDocData(col, docId, data) {
          await db.collection(col).doc(toFirestoreDocId(docId)).set(data, { merge: true });
        },

        async getAllDocs(col) {
          const snap = await db.collection(col).get();
          return snap.docs.map((d) => d.data());
        },

        async whereEqDocs(col, field, value) {
          const snap = await db.collection(col).where(field, '==', value).get();
          return snap.docs.map((d) => d.data());
        },

        async upsertBatch(items) {
          for (let i = 0; i < items.length; i += 400) {
            const batch = db.batch();
            for (const item of items.slice(i, i + 400)) {
              batch.set(db.collection(item.col).doc(toFirestoreDocId(item.id)), item.data, {
                merge: true,
              });
            }
            await batch.commit();
          }
        },

        async syncSeatHoldsTx({ showKey, seatIds, sessionId, userEmail, lockedUntil }) {
          const now = Date.now();
          await db.runTransaction(async (tx) => {
            const existingShowHolds = await db
              .collection('held_seats')
              .where('showtime_id', '==', showKey)
              .get();

            const bookedRefs = seatIds.map((sid) =>
              db.collection('booked_seats').doc(toFirestoreDocId(`${showKey}__${sid}`))
            );
            const bookedSnaps = bookedRefs.length ? await tx.getAll(...bookedRefs) : [];
            for (let i = 0; i < bookedSnaps.length; i++) {
              if (bookedSnaps[i].exists) {
                throw new Error(`SEAT_CONFLICT:${seatIds[i]}`);
              }
            }

            const requestedSet = new Set(seatIds);
            existingShowHolds.forEach((docSnap) => {
              const d = docSnap.data();
              if (
                requestedSet.has(d.seat_label) &&
                d.session_id !== sessionId &&
                Number(d.locked_until || 0) > now
              ) {
                throw new Error(`SEAT_CONFLICT:${d.seat_label}`);
              }
            });

            // Remove old holds owned by this session in this showtime (or expired holds)
            existingShowHolds.forEach((docSnap) => {
              const d = docSnap.data();
              if (d.session_id === sessionId || Number(d.locked_until || 0) <= now) {
                tx.delete(docSnap.ref);
              }
            });

            for (const sid of seatIds) {
              const ref = db.collection('held_seats').doc(toFirestoreDocId(`${showKey}__${sid}`));
              tx.set(ref, {
                showtime_id: showKey,
                seat_label: sid,
                session_id: sessionId,
                user_email: userEmail,
                locked_until: lockedUntil,
                updated_at: now,
              });
            }
          });
        },

        async releaseSeatHolds({ showKey, sessionId }) {
          const snap = await db
            .collection('held_seats')
            .where('showtime_id', '==', showKey)
            .get();
          const batch = db.batch();
          const now = Date.now();
          snap.forEach((d) => {
            const data = d.data();
            if (data.session_id === sessionId || Number(data.locked_until || 0) <= now) {
              batch.delete(d.ref);
            }
          });
          await batch.commit();
        },

        async clearDocs(colName, filterField = null, filterVal = null) {
          const snap = filterField
            ? await db.collection(colName).where(filterField, '==', filterVal).get()
            : await db.collection(colName).get();
          for (let i = 0; i < snap.docs.length; i += 400) {
            const batch = db.batch();
            snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
        },

        async runAtomicBookingTx({ showKey, seatList, userEmail, sessionId, bookingId, bookingDoc }) {
          const now = Date.now();
          await db.runTransaction(async (tx) => {
            const seatRefs = seatList.map((s) =>
              db.collection('booked_seats').doc(toFirestoreDocId(`${showKey}__${s.id}`))
            );
            const holdRefs = seatList.map((s) =>
              db.collection('held_seats').doc(toFirestoreDocId(`${showKey}__${s.id}`))
            );
            const snaps = await tx.getAll(...seatRefs);
            const holdSnaps = await tx.getAll(...holdRefs);
            for (let i = 0; i < snaps.length; i++) {
              if (snaps[i].exists) {
                throw new Error(`SEAT_CONFLICT:${seatList[i].id}`);
              }
              if (holdSnaps[i].exists) {
                const hd = holdSnaps[i].data();
                if (
                  sessionId &&
                  hd.session_id !== sessionId &&
                  Number(hd.locked_until || 0) > now
                ) {
                  throw new Error(`SEAT_CONFLICT:${seatList[i].id}`);
                }
              }
            }

            seatList.forEach((s, idx) => {
              tx.set(seatRefs[idx], {
                showtime_id: showKey,
                seat_label: s.id,
                user_email: userEmail,
                booking_code: bookingId,
                created_at: now,
              });
              tx.delete(holdRefs[idx]);
            });

            tx.set(db.collection('bookings').doc(bookingId), bookingDoc);
          });
        },

        async deleteByFieldAndDoc({ queryCol, field, value, docCol, docId }) {
          const snap = await db.collection(queryCol).where(field, '==', value).get();
          const batch = db.batch();
          snap.forEach((d) => batch.delete(d.ref));
          batch.delete(db.collection(docCol).doc(docId));
          await batch.commit();
        },

        subscribeCollection(colName, onDocs) {
          return db.collection(colName).onSnapshot(
            (snap) => onDocs(snap.docs.map((d) => d.data())),
            (err) => console.warn(`Firestore snapshot (${colName}):`, err.message)
          );
        },
      };
    }
  } catch (err) {
    console.warn('Firebase Admin init warning:', err.message);
  }

  // Priority 2: Modular Firebase JS SDK + Firebase Auth backend service identity
  const apiKey = String(process.env.FIREBASE_API_KEY || '').trim();
  const authDomain = String(process.env.FIREBASE_AUTH_DOMAIN || '').trim();
  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const appId = String(process.env.FIREBASE_APP_ID || '').trim();

  if (!apiKey || !projectId || !appId) {
    return null;
  }

  const fbApp = await import('firebase/app');
  const fbAuth = await import('firebase/auth');
  const fbFs = await import('firebase/firestore');

  const existing = fbApp.getApps();
  const app =
    existing.length > 0
      ? existing[0]
      : fbApp.initializeApp({
          apiKey,
          authDomain: authDomain || `${projectId}.firebaseapp.com`,
          projectId,
          storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
          messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
          appId,
        });

  const auth = fbAuth.getAuth(app);
  const email = String(process.env.FIREBASE_BACKEND_EMAIL || 'service-api@cinemyshow.local').trim();
  const password = String(process.env.FIREBASE_BACKEND_PASSWORD || '').trim();

  if (email && password && !auth.currentUser) {
    try {
      await fbAuth.signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      if (err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        try {
          await fbAuth.createUserWithEmailAndPassword(auth, email, password);
        } catch (createErr) {
          console.warn('Firebase Auth backend user creation failed:', createErr.message);
        }
      } else {
        console.warn('Firebase Auth sign-in failed:', err.message);
      }
    }
  }

  const db = fbFs.getFirestore(app);

  return {
    mode: 'modular',
    projectId,

    async getDocData(colName, docId) {
      const snap = await fbFs.getDoc(fbFs.doc(db, colName, toFirestoreDocId(docId)));
      return snap.exists() ? snap.data() : null;
    },

    async setDocData(colName, docId, data) {
      await fbFs.setDoc(fbFs.doc(db, colName, toFirestoreDocId(docId)), data, { merge: true });
    },

    async getAllDocs(colName) {
      const snap = await fbFs.getDocs(fbFs.collection(db, colName));
      return snap.docs.map((d) => d.data());
    },

    async whereEqDocs(colName, field, value) {
      const q = fbFs.query(fbFs.collection(db, colName), fbFs.where(field, '==', value));
      const snap = await fbFs.getDocs(q);
      return snap.docs.map((d) => d.data());
    },

    async upsertBatch(items) {
      for (let i = 0; i < items.length; i += 400) {
        const batch = fbFs.writeBatch(db);
        for (const item of items.slice(i, i + 400)) {
          const ref = fbFs.doc(db, item.col, toFirestoreDocId(item.id));
          batch.set(ref, item.data, { merge: true });
        }
        await batch.commit();
      }
    },

    async syncSeatHoldsTx({ showKey, seatIds, sessionId, userEmail, lockedUntil }) {
      const now = Date.now();
      const q = fbFs.query(
        fbFs.collection(db, 'held_seats'),
        fbFs.where('showtime_id', '==', showKey)
      );
      const existingSnap = await fbFs.getDocs(q);
      await fbFs.runTransaction(db, async (tx) => {
        for (const sid of seatIds) {
          const bSnap = await tx.get(
            fbFs.doc(db, 'booked_seats', toFirestoreDocId(`${showKey}__${sid}`))
          );
          if (bSnap.exists()) {
            throw new Error(`SEAT_CONFLICT:${sid}`);
          }
        }
        const requestedSet = new Set(seatIds);
        existingSnap.forEach((docSnap) => {
          const d = docSnap.data();
          if (
            requestedSet.has(d.seat_label) &&
            d.session_id !== sessionId &&
            Number(d.locked_until || 0) > now
          ) {
            throw new Error(`SEAT_CONFLICT:${d.seat_label}`);
          }
        });

        existingSnap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d.session_id === sessionId || Number(d.locked_until || 0) <= now) {
            tx.delete(docSnap.ref);
          }
        });

        for (const sid of seatIds) {
          tx.set(fbFs.doc(db, 'held_seats', toFirestoreDocId(`${showKey}__${sid}`)), {
            showtime_id: showKey,
            seat_label: sid,
            session_id: sessionId,
            user_email: userEmail,
            locked_until: lockedUntil,
            updated_at: now,
          });
        }
      });
    },

    async releaseSeatHolds({ showKey, sessionId }) {
      const q = fbFs.query(
        fbFs.collection(db, 'held_seats'),
        fbFs.where('showtime_id', '==', showKey)
      );
      const snap = await fbFs.getDocs(q);
      const batch = fbFs.writeBatch(db);
      const now = Date.now();
      snap.forEach((d) => {
        const data = d.data();
        if (data.session_id === sessionId || Number(data.locked_until || 0) <= now) {
          batch.delete(d.ref);
        }
      });
      await batch.commit();
    },

    async clearDocs(colName, filterField = null, filterVal = null) {
      const q = filterField
        ? fbFs.query(fbFs.collection(db, colName), fbFs.where(filterField, '==', filterVal))
        : fbFs.collection(db, colName);
      const snap = await fbFs.getDocs(q);
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = fbFs.writeBatch(db);
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    },

    async runAtomicBookingTx({ showKey, seatList, userEmail, sessionId, bookingId, bookingDoc }) {
      const now = Date.now();
      await fbFs.runTransaction(db, async (tx) => {
        const seatRefs = seatList.map((s) =>
          fbFs.doc(db, 'booked_seats', toFirestoreDocId(`${showKey}__${s.id}`))
        );
        const holdRefs = seatList.map((s) =>
          fbFs.doc(db, 'held_seats', toFirestoreDocId(`${showKey}__${s.id}`))
        );
        const snaps = [];
        for (const ref of seatRefs) {
          snaps.push(await tx.get(ref));
        }
        const holdSnaps = [];
        for (const ref of holdRefs) {
          holdSnaps.push(await tx.get(ref));
        }
        for (let i = 0; i < snaps.length; i++) {
          if (snaps[i].exists()) {
            throw new Error(`SEAT_CONFLICT:${seatList[i].id}`);
          }
          if (holdSnaps[i].exists()) {
            const hd = holdSnaps[i].data();
            if (
              sessionId &&
              hd.session_id !== sessionId &&
              Number(hd.locked_until || 0) > now
            ) {
              throw new Error(`SEAT_CONFLICT:${seatList[i].id}`);
            }
          }
        }

        seatList.forEach((s, idx) => {
          tx.set(seatRefs[idx], {
            showtime_id: showKey,
            seat_label: s.id,
            user_email: userEmail,
            booking_code: bookingId,
            created_at: now,
          });
          tx.delete(holdRefs[idx]);
        });

        tx.set(fbFs.doc(db, 'bookings', bookingId), bookingDoc);
      });
    },

    async deleteByFieldAndDoc({ queryCol, field, value, docCol, docId }) {
      const q = fbFs.query(fbFs.collection(db, queryCol), fbFs.where(field, '==', value));
      const snap = await fbFs.getDocs(q);
      const batch = fbFs.writeBatch(db);
      snap.forEach((d) => batch.delete(d.ref));
      batch.delete(fbFs.doc(db, docCol, docId));
      await batch.commit();
    },

    subscribeCollection(colName, onDocs) {
      return fbFs.onSnapshot(
        fbFs.collection(db, colName),
        (snap) => onDocs(snap.docs.map((d) => d.data())),
        (err) => console.warn(`Firestore snapshot (${colName}):`, err.message)
      );
    },
  };
}
