import crypto from 'node:crypto';
import { buildShowtimeSeatsLayout } from './seatsService.js';

export const NEON_AVATARS = [
  { id: 'cyan', label: 'Cyan', hex: '#06b6d4', glow: 'rgba(6, 182, 212, 0.35)' },
  { id: 'magenta', label: 'Magenta', hex: '#ec4899', glow: 'rgba(236, 72, 153, 0.35)' },
  { id: 'lime', label: 'Lime', hex: '#84cc16', glow: 'rgba(132, 204, 22, 0.35)' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b', glow: 'rgba(245, 158, 11, 0.35)' },
];

export const ROOM_ADDON_PRICES = {
  glasses3d: 50,
  'popcorn-duo': 390,
  nachos: 260,
  espresso: 320,
};

export const GROUP_LOCK_DURATION_MS = 7 * 60 * 1000; // 7 minutes

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateRoomCode() {
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  }
  return code;
}

export function computeParticipantDue(selectedSeats = [], addons = {}) {
  const seatSubtotal = (selectedSeats || []).reduce(
    (sum, s) => sum + Math.max(0, Number(s?.price || 0)),
    0
  );
  const glassesCount = Math.max(0, Math.min(10, Number(addons?.glasses3d || 0)));
  const glassesTotal = glassesCount * ROOM_ADDON_PRICES.glasses3d;
  const snacks = addons?.snacks && typeof addons.snacks === 'object' ? addons.snacks : {};
  const snacksTotal = Object.entries(snacks).reduce((sum, [id, qty]) => {
    const unit = ROOM_ADDON_PRICES[id] || 0;
    return sum + unit * Math.max(0, Math.min(10, Number(qty || 0)));
  }, 0);
  // Explicit ₹0 convenience fee for group split pay
  return Math.round((seatSubtotal + glassesTotal + snacksTotal) * 100) / 100;
}

function normalizeRoomCode(code = '') {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

function parseJsonSafe(raw, fallback) {
  if (raw && typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export function createGroupRoomService({ db, repo, onRoomChanged, onSeatsChanged }) {
  const fb = repo.fbClient;
  const supabase = repo.supabaseClient;

  function formatSqliteRoom(r) {
    if (!r) return null;
    return {
      id: r.id,
      room_code: r.room_code,
      showtime_id: r.showtime_id,
      host_name: r.host_name,
      status: r.status,
      movie: parseJsonSafe(r.movie_json, {}),
      theater: parseJsonSafe(r.theater_json, {}),
      auditorium: parseJsonSafe(r.auditorium_json, {}),
      showtime: r.showtime,
      date_id: r.date_id,
      date_label: r.date_label,
      expires_at: r.expires_at ? Number(r.expires_at) : null,
      created_at: Number(r.created_at),
    };
  }

  function formatParticipant(p) {
    if (!p) return null;
    const selectedSeats = Array.isArray(p.selected_seats)
      ? p.selected_seats
      : parseJsonSafe(p.selected_seats_json, []);
    const addons = p.addons
      ? p.addons
      : parseJsonSafe(p.addons_json, { glasses3d: 0, snacks: {} });
    return {
      id: p.id,
      room_id: p.room_id,
      room_code: p.room_code,
      participant_name: p.participant_name,
      user_email: p.user_email || null,
      avatar_color: p.avatar_color || 'cyan',
      selected_seats: selectedSeats,
      addons: {
        glasses3d: Number(addons?.glasses3d || 0),
        snacks: addons?.snacks || {},
      },
      amount_due: Number(p.amount_due || 0),
      payment_status: p.payment_status || 'pending',
      booking_code: p.booking_code || null,
      qr_payload: p.qr_payload || null,
      created_at: Number(p.created_at || 0),
    };
  }

  async function saveRoom(room) {
    if (fb) {
      await fb.setDocData('group_rooms', room.room_code, room);
      return;
    }
    if (supabase) {
      await supabase.from('group_rooms').upsert({
        id: room.id,
        room_code: room.room_code,
        showtime_id: room.showtime_id,
        host_name: room.host_name,
        status: room.status,
        movie_json: room.movie || {},
        theater_json: room.theater || {},
        auditorium_json: room.auditorium || {},
        showtime: room.showtime || '',
        date_id: room.date_id || 'today',
        date_label: room.date_label || 'Today',
        expires_at: room.expires_at ? new Date(room.expires_at).toISOString() : null,
        created_at: new Date(room.created_at || Date.now()).toISOString(),
      });
      return;
    }
    db.prepare(`
      INSERT OR REPLACE INTO group_rooms
      (id, room_code, showtime_id, host_name, status, movie_json, theater_json, auditorium_json, showtime, date_id, date_label, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      room.id,
      room.room_code,
      room.showtime_id,
      room.host_name,
      room.status,
      JSON.stringify(room.movie || {}),
      JSON.stringify(room.theater || {}),
      JSON.stringify(room.auditorium || {}),
      room.showtime || '',
      room.date_id || 'today',
      room.date_label || 'Today',
      room.expires_at || null,
      room.created_at || Date.now()
    );
  }

  async function saveParticipant(participant) {
    if (fb) {
      await fb.setDocData('group_participants', participant.id, participant);
      return;
    }
    if (supabase) {
      await supabase.from('group_participants').upsert({
        id: participant.id,
        room_id: participant.room_id,
        participant_name: participant.participant_name,
        avatar_color: participant.avatar_color,
        selected_seats: participant.selected_seats || [],
        addons: participant.addons || { glasses3d: 0, snacks: {} },
        amount_due: Number(participant.amount_due || 0),
        payment_status: participant.payment_status || 'pending',
        booking_code: participant.booking_code || null,
        qr_payload: participant.qr_payload || null,
        created_at: new Date(participant.created_at || Date.now()).toISOString(),
      });
      return;
    }
    db.prepare(`
      INSERT OR REPLACE INTO group_participants
      (id, room_id, room_code, participant_name, user_email, avatar_color, selected_seats_json, addons_json, amount_due, payment_status, booking_code, qr_payload, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      participant.id,
      participant.room_id,
      participant.room_code,
      participant.participant_name,
      participant.user_email || null,
      participant.avatar_color || 'cyan',
      JSON.stringify(participant.selected_seats || []),
      JSON.stringify(participant.addons || { glasses3d: 0, snacks: {} }),
      Number(participant.amount_due || 0),
      participant.payment_status || 'pending',
      participant.booking_code || null,
      participant.qr_payload || null,
      participant.created_at || Date.now()
    );
  }

  async function loadRoomAndParticipants(rawCode) {
    const code = normalizeRoomCode(rawCode);
    if (!code) return null;

    let room = null;
    let participants = [];

    if (fb) {
      room = await fb.getDocData('group_rooms', code);
      if (!room) return null;
      const docs = await fb.whereEqDocs('group_participants', 'room_code', code);
      participants = docs.map(formatParticipant).sort((a, b) => a.created_at - b.created_at);
    } else if (supabase) {
      const { data: rData } = await supabase
        .from('group_rooms')
        .select('*')
        .eq('room_code', code)
        .limit(1);
      if (!rData?.[0]) return null;
      const r = rData[0];
      room = {
        id: r.id,
        room_code: r.room_code,
        showtime_id: r.showtime_id,
        host_name: r.host_name,
        status: r.status,
        movie: r.movie_json || {},
        theater: r.theater_json || {},
        auditorium: r.auditorium_json || {},
        showtime: r.showtime,
        date_id: r.date_id,
        date_label: r.date_label,
        expires_at: r.expires_at ? new Date(r.expires_at).getTime() : null,
        created_at: new Date(r.created_at).getTime(),
      };
      const { data: pData } = await supabase
        .from('group_participants')
        .select('*')
        .eq('room_id', room.id)
        .order('created_at', { ascending: true });
      participants = (pData || []).map((p) =>
        formatParticipant({ ...p, room_code: code })
      );
    } else {
      const row = db.prepare('SELECT * FROM group_rooms WHERE room_code = ?').get(code);
      if (!row) return null;
      room = formatSqliteRoom(row);
      const pRows = db
        .prepare('SELECT * FROM group_participants WHERE room_code = ? ORDER BY created_at ASC')
        .all(code);
      participants = pRows.map(formatParticipant);
    }

    // Auto-expire locked room if 7-minute timer has elapsed
    if (
      room.status === 'locked_for_payment' &&
      room.expires_at &&
      Number(room.expires_at) <= Date.now()
    ) {
      room.status = 'expired';
      await saveRoom(room);
      await repo.releaseSeatHolds({
        showKey: room.showtime_id,
        sessionId: `room:${room.room_code}`,
      });
      onSeatsChanged?.();
      onRoomChanged?.(room.room_code);
    }

    return { room, participants };
  }

  async function buildSuggestionsForConflicts(room, participants, conflictedIds) {
    const layout = await buildShowtimeSeatsLayout({
      repo,
      db,
      showtimeId: room.showtime_id,
      auditoriumId: room.auditorium?.id || 'imax',
      movieId: room.movie?.id || 'ramayana-2026',
      showtime: room.showtime || '9:15 PM',
      theaterId: room.theater?.id || 'pvr-palladium-mum',
      dateId: room.date_id || 'today',
    });
    const claimedSet = new Set();
    participants.forEach((p) =>
      (p.selected_seats || []).forEach((s) => claimedSet.add(s.id))
    );

    const openBest3D = (layout.seats || []).filter(
      (s) =>
        !s.isOccupied &&
        !s.isHeld &&
        !claimedSet.has(s.id) &&
        s.isBest3DZone
    );
    const fallbackOpen = (layout.seats || []).filter(
      (s) => !s.isOccupied && !s.isHeld && !claimedSet.has(s.id)
    );
    const pool = openBest3D.length >= conflictedIds.length ? openBest3D : fallbackOpen;

    const usedSuggestions = new Set();
    const suggestions = [];
    for (const oldId of conflictedIds) {
      const oldSeat = (layout.seats || []).find((s) => s.id === oldId);
      const candidate = [...pool]
        .filter((s) => !usedSuggestions.has(s.id))
        .sort((a, b) => {
          const da = oldSeat
            ? Math.hypot(a.rowIndex - oldSeat.rowIndex, a.col - oldSeat.col)
            : Math.abs(a.col - 6);
          const dbDist = oldSeat
            ? Math.hypot(b.rowIndex - oldSeat.rowIndex, b.col - oldSeat.col)
            : Math.abs(b.col - 6);
          return da - dbDist;
        })[0];

      if (candidate) {
        usedSuggestions.add(candidate.id);
        suggestions.push({
          oldSeatId: oldId,
          suggestedSeat: {
            id: candidate.id,
            row: candidate.row,
            number: candidate.number,
            tier: candidate.tier,
            price: candidate.price,
            isBest3DZone: Boolean(candidate.isBest3DZone),
          },
        });
      }
    }
    return suggestions;
  }

  return {
    async createRoom({
      showtimeId,
      hostName = 'Host',
      userEmail = null,
      movie = {},
      theater = {},
      auditorium = {},
      showtime = '9:15 PM',
      dateId = 'today',
      dateLabel = 'Today',
      initialSeats = [],
    }) {
      const cleanHost = String(hostName || 'Host').trim().slice(0, 60) || 'Host';
      let roomCode = generateRoomCode();
      for (let i = 0; i < 6; i++) {
        const existing = await loadRoomAndParticipants(roomCode);
        if (!existing) break;
        roomCode = generateRoomCode();
      }
      const now = Date.now();
      const roomId = `room_${roomCode}_${now}`;

      const compactMovie = movie
        ? {
            id: movie.id || '',
            title: movie.title || '',
            genre: movie.genre || '',
            rating: movie.rating || 'UA 13+',
            duration: movie.duration || '',
            format: movie.format || '3D',
            posterUrl: movie.posterUrl || null,
            posterGradient: movie.posterGradient || '',
            screenTheme: movie.screenTheme || 'cosmos',
            accent: movie.accent || '#3ee6f2',
          }
        : {};
      const compactTheater = theater
        ? {
            id: theater.id || '',
            name: theater.name || '',
            location: theater.location || '',
            city: theater.city || '',
          }
        : {};
      const compactAuditorium = auditorium
        ? {
            id: auditorium.id || 'imax',
            name: auditorium.name || 'IMAX 3D',
            shortFormat: auditorium.shortFormat || 'IMAX 3D',
          }
        : {};

      const room = {
        id: roomId,
        room_code: roomCode,
        showtime_id: showtimeId,
        host_name: cleanHost,
        status: 'selecting',
        movie: compactMovie,
        theater: compactTheater,
        auditorium: compactAuditorium,
        showtime,
        date_id: dateId,
        date_label: dateLabel,
        expires_at: null,
        created_at: now,
      };

      const sanitizedSeats = Array.isArray(initialSeats)
        ? initialSeats.map((s) => ({
            id: s.id,
            row: s.row,
            number: s.number,
            tier: s.tier,
            price: Number(s.price || 0),
            isBest3DZone: Boolean(s.isBest3DZone),
          }))
        : [];

      const hostParticipant = {
        id: `part_${roomCode}_${crypto.randomBytes(4).toString('hex')}`,
        room_id: roomId,
        room_code: roomCode,
        participant_name: cleanHost,
        user_email: userEmail ? String(userEmail).trim().toLowerCase() : null,
        avatar_color: 'cyan',
        selected_seats: sanitizedSeats,
        addons: { glasses3d: 0, snacks: {} },
        amount_due: computeParticipantDue(sanitizedSeats, {}),
        payment_status: 'pending',
        booking_code: null,
        qr_payload: null,
        created_at: now,
      };

      await saveRoom(room);
      await saveParticipant(hostParticipant);
      onRoomChanged?.(roomCode);

      return {
        ok: true,
        room,
        participants: [hostParticipant],
        participant: hostParticipant,
      };
    },

    async getRoom(rawCode) {
      const bundle = await loadRoomAndParticipants(rawCode);
      if (!bundle) {
        return { ok: false, status: 404, error: `Group room "${rawCode}" was not found.` };
      }
      return { ok: true, ...bundle };
    },

    async joinRoom({ roomCode, participantName, userEmail = null, participantId = null }) {
      const bundle = await loadRoomAndParticipants(roomCode);
      if (!bundle) {
        return { ok: false, status: 404, error: `Group room "${roomCode}" was not found.` };
      }
      const { room, participants } = bundle;
      const cleanName = String(participantName || '').trim().slice(0, 60);
      if (!cleanName) {
        return { ok: false, status: 400, error: 'Please enter your name or nickname to join.' };
      }

      const existing =
        (participantId && participants.find((p) => p.id === participantId)) ||
        participants.find(
          (p) => p.participant_name.toLowerCase() === cleanName.toLowerCase()
        );
      if (existing) {
        return { ok: true, room, participants, participant: existing };
      }

      if (room.status === 'expired' || room.status === 'completed') {
        return {
          ok: true,
          room,
          participants,
          participant: null,
          readOnly: true,
        };
      }

      const usedColors = new Set(participants.map((p) => p.avatar_color));
      const freeColor = NEON_AVATARS.find((c) => !usedColors.has(c.id));
      const assignedColor = freeColor
        ? freeColor.id
        : NEON_AVATARS[participants.length % NEON_AVATARS.length].id;

      const joined = {
        id: `part_${room.room_code}_${crypto.randomBytes(4).toString('hex')}`,
        room_id: room.id,
        room_code: room.room_code,
        participant_name: cleanName,
        user_email: userEmail ? String(userEmail).trim().toLowerCase() : null,
        avatar_color: assignedColor,
        selected_seats: [],
        addons: { glasses3d: 0, snacks: {} },
        amount_due: 0,
        payment_status: 'pending',
        booking_code: null,
        qr_payload: null,
        created_at: Date.now(),
      };

      await saveParticipant(joined);
      const updated = [...participants, joined];
      onRoomChanged?.(room.room_code);
      return { ok: true, room, participants: updated, participant: joined };
    },

    async toggleSeat({ roomCode, participantId, seat }) {
      const bundle = await loadRoomAndParticipants(roomCode);
      if (!bundle) {
        return { ok: false, status: 404, error: 'Group room not found.' };
      }
      const { room, participants } = bundle;
      if (room.status !== 'selecting') {
        return {
          ok: false,
          status: 409,
          error:
            room.status === 'locked_for_payment'
              ? 'Seats are already locked for split payment.'
              : `Room is ${room.status}.`,
        };
      }

      const actor = participants.find((p) => p.id === participantId);
      if (!actor) {
        return { ok: false, status: 404, error: 'Participant not found in this room.' };
      }
      if (!seat?.id) {
        return { ok: false, status: 400, error: 'Missing seat info.' };
      }

      const alreadyMine = (actor.selected_seats || []).some((s) => s.id === seat.id);
      if (!alreadyMine) {
        // Prevent two friends in the same room from claiming the same seat
        const owner = participants.find(
          (p) => p.id !== actor.id && (p.selected_seats || []).some((s) => s.id === seat.id)
        );
        if (owner) {
          return {
            ok: false,
            status: 409,
            error: `Seat ${seat.id} is already claimed by ${owner.participant_name}.`,
          };
        }

        // Check outside bookings & holds
        const [bookedSet, heldMap] = await Promise.all([
          repo.getBookedSeatLabelsForShowtime(room.showtime_id),
          repo.getHeldSeatsMap(),
        ]);
        const now = Date.now();
        const outsideHold = (heldMap[room.showtime_id] || []).find(
          (h) =>
            h.seatId === seat.id &&
            h.sessionId !== `room:${room.room_code}` &&
            Number(h.lockedUntil || 0) > now
        );
        if (bookedSet.has(seat.id) || outsideHold) {
          return {
            ok: false,
            status: 409,
            error: `Seat ${seat.id} was just taken outside your group room.`,
          };
        }
      }

      const nextSeats = alreadyMine
        ? actor.selected_seats.filter((s) => s.id !== seat.id)
        : [
            ...(actor.selected_seats || []),
            {
              id: seat.id,
              row: seat.row,
              number: seat.number,
              tier: seat.tier,
              price: Number(seat.price || 0),
              isBest3DZone: Boolean(seat.isBest3DZone),
            },
          ];

      const updatedActor = {
        ...actor,
        selected_seats: nextSeats,
        amount_due: computeParticipantDue(nextSeats, actor.addons),
      };
      await saveParticipant(updatedActor);
      const nextParticipants = participants.map((p) =>
        p.id === updatedActor.id ? updatedActor : p
      );
      onRoomChanged?.(room.room_code);
      return { ok: true, room, participants: nextParticipants, participant: updatedActor };
    },

    async swapSeat({ roomCode, participantId, oldSeatId, newSeat }) {
      const bundle = await loadRoomAndParticipants(roomCode);
      if (!bundle) return { ok: false, status: 404, error: 'Room not found.' };
      const { room, participants } = bundle;
      const owner =
        participants.find((p) => (p.selected_seats || []).some((s) => s.id === oldSeatId)) ||
        participants.find((p) => p.id === participantId);
      if (!owner) return { ok: false, status: 404, error: 'Seat owner not found.' };

      const takenInRoom = participants.some((p) =>
        (p.selected_seats || []).some((s) => s.id === newSeat.id)
      );
      if (takenInRoom) {
        return { ok: false, status: 409, error: `Seat ${newSeat.id} is already claimed in room.` };
      }

      const nextSeats = (owner.selected_seats || [])
        .filter((s) => s.id !== oldSeatId)
        .concat({
          id: newSeat.id,
          row: newSeat.row,
          number: newSeat.number,
          tier: newSeat.tier,
          price: Number(newSeat.price || 0),
          isBest3DZone: Boolean(newSeat.isBest3DZone),
        });

      const updated = {
        ...owner,
        selected_seats: nextSeats,
        amount_due: computeParticipantDue(nextSeats, owner.addons),
      };
      await saveParticipant(updated);
      onRoomChanged?.(room.room_code);
      return {
        ok: true,
        room,
        participants: participants.map((p) => (p.id === updated.id ? updated : p)),
      };
    },

    async updateAddons({ roomCode, participantId, addons }) {
      const bundle = await loadRoomAndParticipants(roomCode);
      if (!bundle) return { ok: false, status: 404, error: 'Room not found.' };
      const { room, participants } = bundle;
      const actor = participants.find((p) => p.id === participantId);
      if (!actor) return { ok: false, status: 404, error: 'Participant not found.' };
      if (actor.payment_status === 'paid' || room.status === 'completed' || room.status === 'expired') {
        return { ok: false, status: 409, error: 'Cannot change add-ons after payment completion.' };
      }

      const cleanAddons = {
        glasses3d: Math.max(0, Math.min(10, Number(addons?.glasses3d || 0))),
        snacks: addons?.snacks && typeof addons.snacks === 'object' ? addons.snacks : {},
      };
      const updated = {
        ...actor,
        addons: cleanAddons,
        amount_due: computeParticipantDue(actor.selected_seats, cleanAddons),
      };
      await saveParticipant(updated);
      onRoomChanged?.(room.room_code);
      return {
        ok: true,
        room,
        participants: participants.map((p) => (p.id === updated.id ? updated : p)),
        participant: updated,
      };
    },

    async lockForPayment({ roomCode, participantId }) {
      const bundle = await loadRoomAndParticipants(roomCode);
      if (!bundle) return { ok: false, status: 404, error: 'Room not found.' };
      const { room, participants } = bundle;
      if (room.status === 'locked_for_payment') {
        return { ok: true, room, participants };
      }
      if (room.status !== 'selecting') {
        return { ok: false, status: 409, error: `Room cannot be locked in "${room.status}" state.` };
      }

      const claimedSeats = participants.flatMap((p) => p.selected_seats || []);
      if (claimedSeats.length === 0) {
        return { ok: false, status: 400, error: 'Select at least one seat before locking for payment.' };
      }

      const host = participants[0];
      if (participantId && host && host.id !== participantId) {
        const caller = participants.find((p) => p.id === participantId);
        if (caller && caller.participant_name.toLowerCase() !== room.host_name.toLowerCase()) {
          return {
            ok: false,
            status: 403,
            error: `Only the host (${room.host_name}) can lock seats and split the bill.`,
          };
        }
      }

      const allSeatIds = claimedSeats.map((s) => s.id);
      const [bookedSet, heldMap] = await Promise.all([
        repo.getBookedSeatLabelsForShowtime(room.showtime_id),
        repo.getHeldSeatsMap(),
      ]);
      const now = Date.now();
      const outsideHeldSet = new Set(
        (heldMap[room.showtime_id] || [])
          .filter(
            (h) =>
              h.sessionId !== `room:${room.room_code}` &&
              Number(h.lockedUntil || 0) > now
          )
          .map((h) => h.seatId)
      );

      const conflictedIds = allSeatIds.filter(
        (id) => bookedSet.has(id) || outsideHeldSet.has(id)
      );

      if (conflictedIds.length > 0) {
        const suggestions = await buildSuggestionsForConflicts(
          room,
          participants,
          conflictedIds
        );
        return {
          ok: false,
          status: 409,
          conflict: true,
          conflictedSeats: conflictedIds,
          suggestions,
          error: `Seat(s) ${conflictedIds.join(', ')} were just booked outside your room. Swap to suggested Best 3D Viewing Zone seats below.`,
        };
      }

      const holdRes = await repo.syncSeatHolds({
        showKey: room.showtime_id,
        seatIds: allSeatIds,
        sessionId: `room:${room.room_code}`,
        userEmail: `group-${room.room_code.toLowerCase()}@cinesight.local`,
        durationMs: GROUP_LOCK_DURATION_MS,
      });

      if (holdRes.conflict) {
        const conflictSeat = allSeatIds[0];
        const suggestions = await buildSuggestionsForConflicts(
          room,
          participants,
          [conflictSeat]
        );
        return {
          ok: false,
          status: 409,
          conflict: true,
          conflictedSeats: [conflictSeat],
          suggestions,
          error: holdRes.error || 'A seat hold conflict occurred.',
        };
      }

      const updatedRoom = {
        ...room,
        status: 'locked_for_payment',
        expires_at: holdRes.lockedUntil || Date.now() + GROUP_LOCK_DURATION_MS,
      };
      await saveRoom(updatedRoom);

      // Recompute authoritative amounts due (₹0 hidden convenience fee)
      const nextParticipants = [];
      for (const p of participants) {
        const due = computeParticipantDue(p.selected_seats, p.addons);
        const updatedP = { ...p, amount_due: due };
        await saveParticipant(updatedP);
        nextParticipants.push(updatedP);
      }

      onSeatsChanged?.();
      onRoomChanged?.(room.room_code);
      return { ok: true, room: updatedRoom, participants: nextParticipants };
    },

    async payShare({ roomCode, participantId, simulateAll = false, paymentMethod = 'UPI' }) {
      const bundle = await loadRoomAndParticipants(roomCode);
      if (!bundle) return { ok: false, status: 404, error: 'Room not found.' };
      const { room, participants } = bundle;

      if (room.status === 'expired') {
        return {
          ok: false,
          status: 410,
          error: 'The 7-minute payment window expired and unpaid seat holds were released.',
        };
      }
      if (room.status === 'selecting') {
        return {
          ok: false,
          status: 409,
          error: 'Host must click "Lock Seats & Split Bill" before paying.',
        };
      }
      if (room.status === 'completed') {
        return { ok: true, room, participants, alreadyCompleted: true };
      }

      const now = Date.now();
      const updatedParticipants = [];
      for (const p of participants) {
        if (simulateAll || p.id === participantId) {
          const updatedP = {
            ...p,
            amount_due: computeParticipantDue(p.selected_seats, p.addons),
            payment_status: 'paid',
          };
          await saveParticipant(updatedP);
          updatedParticipants.push(updatedP);
        } else {
          updatedParticipants.push(p);
        }
      }

      const payingParticipants = updatedParticipants.filter(
        (p) => (p.selected_seats || []).length > 0
      );
      const allPaid =
        payingParticipants.length > 0 &&
        payingParticipants.every((p) => p.payment_status === 'paid');

      if (!allPaid) {
        onRoomChanged?.(room.room_code);
        return { ok: true, room, participants: updatedParticipants, completed: false };
      }

      // All participants have paid -> atomically convert holds to confirmed individual bookings + holographic QR tickets!
      const finalizedParticipants = [];
      for (const p of updatedParticipants) {
        if ((p.selected_seats || []).length === 0) {
          finalizedParticipants.push(p);
          continue;
        }
        const confirmationCode = `CMS-${room.room_code.slice(0, 3)}${crypto
          .randomBytes(2)
          .toString('hex')
          .toUpperCase()}`;
        const qrPayload = JSON.stringify({
          v: 1,
          bookingId: confirmationCode,
          roomCode: room.room_code,
          holder: p.participant_name,
          movie: room.movie?.title || room.movie?.id,
          theater: room.theater?.name || room.theater?.id,
          showtime: room.showtime,
          date: room.date_label || 'Today',
          seats: p.selected_seats.map((s) => s.id),
        });
        const holderEmail =
          p.user_email ||
          `${p.participant_name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'friend'}.${room.room_code.toLowerCase()}@group.cinesight.local`;
        const hasSnacks =
          Number(p.addons?.glasses3d || 0) > 0 ||
          Object.values(p.addons?.snacks || {}).some((n) => Number(n) > 0);

        const bookingResult = await repo.createAtomicBooking({
          confirmationCode,
          qrPayload,
          userEmail: holderEmail,
          sessionId: `room:${room.room_code}`,
          theater: room.theater || {},
          auditorium: room.auditorium || {},
          movie: room.movie || {},
          showtime: room.showtime,
          dateId: room.date_id || 'today',
          dateLabel: room.date_label || 'Today',
          showKey: room.showtime_id,
          seats: p.selected_seats,
          total: computeParticipantDue(p.selected_seats, p.addons),
          discount: 0,
          promoCode: `SPLIT-${room.room_code}`,
          paymentMethod: `${paymentMethod} (Group Split)`,
          hasSnacks,
          createdAt: now,
        });

        if (bookingResult.conflict) {
          return {
            ok: false,
            status: 409,
            conflict: true,
            error: bookingResult.error || 'One or more seats conflicted while finalizing.',
          };
        }

        const withTicket = {
          ...p,
          booking_code: confirmationCode,
          qr_payload: qrPayload,
        };
        await saveParticipant(withTicket);
        finalizedParticipants.push(withTicket);
      }

      const completedRoom = {
        ...room,
        status: 'completed',
      };
      await saveRoom(completedRoom);
      await repo.releaseSeatHolds({
        showKey: room.showtime_id,
        sessionId: `room:${room.room_code}`,
      });

      onSeatsChanged?.();
      onRoomChanged?.(room.room_code);
      return {
        ok: true,
        room: completedRoom,
        participants: finalizedParticipants,
        completed: true,
      };
    },

    async sweepExpiredRooms() {
      const now = Date.now();
      let expiredCodes = [];
      if (fb) {
        const docs = await fb.whereEqDocs('group_rooms', 'status', 'locked_for_payment');
        for (const r of docs) {
          if (r.expires_at && Number(r.expires_at) <= now) {
            await saveRoom({ ...r, status: 'expired' });
            await repo.releaseSeatHolds({
              showKey: r.showtime_id,
              sessionId: `room:${r.room_code}`,
            });
            expiredCodes.push(r.room_code);
          }
        }
      } else if (supabase) {
        const { data } = await supabase
          .from('group_rooms')
          .select('*')
          .eq('status', 'locked_for_payment');
        for (const r of data || []) {
          if (r.expires_at && new Date(r.expires_at).getTime() <= now) {
            await supabase
              .from('group_rooms')
              .update({ status: 'expired' })
              .eq('room_code', r.room_code);
            await repo.releaseSeatHolds({
              showKey: r.showtime_id,
              sessionId: `room:${r.room_code}`,
            });
            expiredCodes.push(r.room_code);
          }
        }
      } else {
        const rows = db
          .prepare(
            "SELECT * FROM group_rooms WHERE status = 'locked_for_payment' AND expires_at IS NOT NULL AND expires_at <= ?"
          )
          .all(now);
        for (const r of rows) {
          db.prepare("UPDATE group_rooms SET status = 'expired' WHERE room_code = ?").run(
            r.room_code
          );
          await repo.releaseSeatHolds({
            showKey: r.showtime_id,
            sessionId: `room:${r.room_code}`,
          });
          expiredCodes.push(r.room_code);
        }
      }

      if (expiredCodes.length > 0) {
        onSeatsChanged?.();
        expiredCodes.forEach((c) => onRoomChanged?.(c));
      }
      return expiredCodes;
    },
  };
}
