import { AUDITORIUMS, buildAuditoriumSeats } from '../seatLayout.js';

export async function buildShowtimeSeatsLayout({
  repo,
  db,
  showtimeId,
  auditoriumId = 'imax',
  movieId = 'ramayana-2026',
  showtime = '7:10 PM',
  theaterId = 'pvr-palladium-mum',
  dateId = 'today',
}) {
  const showKey = showtimeId || `${theaterId}-${dateId}-${movieId}-${showtime}`;
  const auditorium = AUDITORIUMS[auditoriumId] || AUDITORIUMS.imax;
  const baseSeats = buildAuditoriumSeats(
    auditorium.id,
    movieId,
    showtime,
    theaterId,
    dateId
  );

  let dbBookedSet;
  let heldList = [];
  let tierPrices = null;
  if (repo) {
    dbBookedSet = await repo.getBookedSeatLabelsForShowtime(showKey);
    const heldMap = await repo.getHeldSeatsMap();
    heldList = heldMap[showKey] || [];
    tierPrices = await repo.getTierPrices();
  } else {
    const bookedRows = db
      .prepare('SELECT seat_id FROM booked_seats WHERE show_key = ?')
      .all(showKey);
    dbBookedSet = new Set(bookedRows.map((r) => r.seat_id));
  }

  const heldMapById = new Map(heldList.map((h) => [h.seatId, h]));

  const seats = baseSeats.map((s) => {
    const booked = s.isOccupied || dbBookedSet.has(s.id);
    const holdInfo = !booked ? heldMapById.get(s.id) || null : null;
    const overridePrice = tierPrices?.[s.tier];
    const price = overridePrice ? (s.isCouplePod ? overridePrice + 60 : overridePrice) : s.price;
    return {
      ...s,
      price,
      isOccupied: booked,
      holdSessionId: holdInfo?.sessionId || null,
      lockedUntil: holdInfo?.lockedUntil || null,
      status: booked ? 'booked' : holdInfo ? 'held' : 'available',
    };
  });

  // Group into structured rows (Rows A..K) for 2D/3D API consumers
  const rowsMap = new Map();
  for (const seat of seats) {
    if (!rowsMap.has(seat.row)) {
      rowsMap.set(seat.row, {
        label: seat.row,
        tier: seat.tier,
        seatType: seat.seatType,
        price: seat.price,
        seats: [],
      });
    }
    rowsMap.get(seat.row).seats.push(seat);
  }

  const availableCount = seats.filter((s) => s.status === 'available').length;
  const best3DCount = seats.filter((s) => s.isBest3DZone && s.status === 'available').length;

  return {
    ok: true,
    showtimeId: showKey,
    showKey,
    auditorium,
    rows: Array.from(rowsMap.values()),
    seats,
    stats: {
      total: seats.length,
      available: availableCount,
      booked: seats.length - availableCount,
      best3DZoneAvailable: best3DCount,
    },
  };
}

export function findContiguousBestSeats(seats = [], desiredCount = 2) {
  const n = Math.max(1, Math.min(8, Number(desiredCount || 2)));
  const byRow = new Map();
  for (const s of seats) {
    if (!byRow.has(s.rowIndex)) byRow.set(s.rowIndex, []);
    byRow.get(s.rowIndex).push(s);
  }

  const candidates = [];
  for (const rowSeats of byRow.values()) {
    const sorted = [...rowSeats].sort((a, b) => a.col - b.col);
    for (let i = 0; i <= sorted.length - n; i++) {
      const slice = sorted.slice(i, i + n);
      const valid = slice.every((s, idx) => {
        if (s.status !== 'available' && s.isOccupied !== false) return false;
        if (s.status === 'booked' || s.status === 'held' || s.isOccupied || s.isHeld) return false;
        if (idx === 0) return true;
        return s.col - slice[idx - 1].col === 1 && !s.hasAisleLeft;
      });
      if (!valid) continue;

      const avgX = slice.reduce((sum, s) => sum + Math.abs(s.position?.x || 0), 0) / n;
      const zoneBonus = slice.every((s) => s.isBest3DZone) ? -6 : 0;
      const tierPenalty = slice[0].tier === 'prime' ? 0 : slice[0].tier === 'standard' ? 1.5 : 3;
      candidates.push({ slice, score: avgX + zoneBonus + tierPenalty });
    }
  }

  candidates.sort((a, b) => a.score - b.score);
  if (candidates.length > 0) return candidates[0].slice;
  return seats.filter((s) => s.status === 'available' && !s.isOccupied && !s.isHeld).slice(0, n);
}

export async function recommendSeatsForShowtime({
  repo,
  db,
  showtimeId,
  auditoriumId = 'imax',
  movieId = 'ramayana-2026',
  showtime = '7:10 PM',
  theaterId = 'pvr-palladium-mum',
  dateId = 'today',
  count = 2,
}) {
  const layout = await buildShowtimeSeatsLayout({
    repo,
    db,
    showtimeId,
    auditoriumId,
    movieId,
    showtime,
    theaterId,
    dateId,
  });
  const desired = Math.max(1, Math.min(8, Number(count || 2)));
  const recommendedSeats = findContiguousBestSeats(layout.seats, desired);
  return {
    ok: true,
    showKey: layout.showKey,
    requestedCount: desired,
    recommendedSeats,
    stats: layout.stats,
  };
}
