export const AUDITORIUMS = {
  imax: {
    id: 'imax',
    name: 'Audi 1 — IMAX 3D Laser',
    shortFormat: 'IMAX 3D',
    screenWidth: 21.4,
    screenHeight: 11.8,
    screenBottomY: 1.6,
    screenCurveDepth: 1.35,
    screenZ: -13.2,
    rowSpacing: 1.24,
    stepHeight: 0.36,
    firstRowZ: -8.0,
    seatWidth: 0.72,
    seatSpacing: 0.82,
    rows: [
      { label: 'A', count: 12, tier: 'front', seatType: 'standard', price: 220 },
      { label: 'B', count: 14, tier: 'front', seatType: 'standard', price: 220 },
      { label: 'C', count: 14, tier: 'standard', seatType: 'standard', price: 320 },
      { label: 'D', count: 14, tier: 'standard', seatType: 'standard', price: 320 },
      { label: 'E', count: 14, tier: 'standard', seatType: 'standard', price: 360 },
      { label: 'F', count: 14, tier: 'prime', seatType: 'standard', price: 420 },
      { label: 'G', count: 14, tier: 'prime', seatType: 'standard', price: 420 },
      { label: 'H', count: 14, tier: 'prime', seatType: 'standard', price: 420 },
      { label: 'I', count: 14, tier: 'prime', seatType: 'standard', price: 440 },
      { label: 'J', count: 12, tier: 'vip', seatType: 'recliner', price: 650 },
      { label: 'K', count: 12, tier: 'vip', seatType: 'recliner', price: 680 },
    ],
  },
  dolby: {
    id: 'dolby',
    name: 'Audi 2 — RealD 3D Atmos',
    shortFormat: 'RealD 3D',
    screenWidth: 18.4,
    screenHeight: 8.8,
    screenBottomY: 2.0,
    screenCurveDepth: 0.9,
    screenZ: -12.6,
    rowSpacing: 1.22,
    stepHeight: 0.34,
    firstRowZ: -7.6,
    seatWidth: 0.72,
    seatSpacing: 0.82,
    rows: [
      { label: 'A', count: 12, tier: 'front', seatType: 'standard', price: 190 },
      { label: 'B', count: 12, tier: 'front', seatType: 'standard', price: 190 },
      { label: 'C', count: 14, tier: 'standard', seatType: 'standard', price: 280 },
      { label: 'D', count: 14, tier: 'standard', seatType: 'standard', price: 280 },
      { label: 'E', count: 14, tier: 'standard', seatType: 'standard', price: 320 },
      { label: 'F', count: 14, tier: 'prime', seatType: 'standard', price: 360 },
      { label: 'G', count: 14, tier: 'prime', seatType: 'standard', price: 360 },
      { label: 'H', count: 14, tier: 'prime', seatType: 'standard', price: 380 },
      { label: 'I', count: 14, tier: 'prime', seatType: 'standard', price: 380 },
      { label: 'J', count: 12, tier: 'vip', seatType: 'recliner', price: 580 },
      { label: 'K', count: 12, tier: 'vip', seatType: 'recliner', price: 590 },
    ],
  },
  standard: {
    id: 'standard',
    name: 'Audi 3 — 4DX 3D Motion',
    shortFormat: '4DX',
    screenWidth: 16.0,
    screenHeight: 7.4,
    screenBottomY: 2.1,
    screenCurveDepth: 0.5,
    screenZ: -12.2,
    rowSpacing: 1.2,
    stepHeight: 0.32,
    firstRowZ: -7.4,
    seatWidth: 0.7,
    seatSpacing: 0.8,
    rows: [
      { label: 'A', count: 12, tier: 'front', seatType: 'standard', price: 180 },
      { label: 'B', count: 12, tier: 'front', seatType: 'standard', price: 180 },
      { label: 'C', count: 14, tier: 'standard', seatType: 'standard', price: 250 },
      { label: 'D', count: 14, tier: 'standard', seatType: 'standard', price: 250 },
      { label: 'E', count: 14, tier: 'standard', seatType: 'standard', price: 290 },
      { label: 'F', count: 14, tier: 'prime', seatType: 'standard', price: 330 },
      { label: 'G', count: 14, tier: 'prime', seatType: 'standard', price: 330 },
      { label: 'H', count: 14, tier: 'prime', seatType: 'standard', price: 350 },
      { label: 'I', count: 14, tier: 'prime', seatType: 'standard', price: 350 },
      { label: 'J', count: 12, tier: 'vip', seatType: 'recliner', price: 520 },
      { label: 'K', count: 12, tier: 'vip', seatType: 'recliner', price: 540 },
    ],
  },
};

const BEST_3D_ROWS = new Set(['F', 'G', 'H', 'I']);

export function buildAuditoriumSeats(
  auditoriumId = 'imax',
  movieId = 'pushpa-2',
  showtime = '9:15 PM',
  theaterId = 'pvr-palladium-mum',
  dateId = 'today'
) {
  const auditorium = AUDITORIUMS[auditoriumId] || AUDITORIUMS.imax;
  const seats = [];

  const aisleWidth = 1.05;

  auditorium.rows.forEach((row, rowIndex) => {
    const z = auditorium.firstRowZ + rowIndex * auditorium.rowSpacing;
    const floorY = rowIndex * auditorium.stepHeight;
    const eyeY = floorY + 1.16;

    const count = row.count;
    const leftBlockEnd = Math.max(2, Math.floor(count * 0.23));
    const rightBlockStart = count - leftBlockEnd;

    const totalWidth = (count - 1) * auditorium.seatSpacing + 2 * aisleWidth;
    const startX = -totalWidth / 2;

    for (let col = 0; col < count; col++) {
      let extraAisle = 0;
      if (col >= leftBlockEnd) extraAisle += aisleWidth;
      if (col >= rightBlockStart) extraAisle += aisleWidth;

      const x = startX + col * auditorium.seatSpacing + extraAisle;
      const seatNum = col + 1;
      const id = `${row.label}${seatNum}`;

      // All seats start available; only real confirmed bookings mark seats occupied
      const isOccupied = false;
      const isAccessible = row.label === 'D' && (col === 0 || col === count - 1);

      const isCenterBlock = col >= leftBlockEnd && col < rightBlockStart;
      const isBest3DZone = BEST_3D_ROWS.has(row.label) && isCenterBlock;

      const centerOffset = col - leftBlockEnd;
      const isCouplePod = row.tier === 'vip' && isCenterBlock;
      const coupleSide = isCouplePod
        ? centerOffset % 2 === 0
          ? 'left'
          : 'right'
        : null;

      seats.push({
        id,
        row: row.label,
        rowIndex,
        number: seatNum,
        col,
        tier: row.tier,
        seatType: row.seatType || (row.tier === 'vip' ? 'recliner' : 'standard'),
        isBest3DZone,
        price: isCouplePod ? row.price + 60 : row.price,
        isOccupied: false,
        status: 'available',
        isAccessible,
        isCouplePod,
        coupleSide,
        hasAisleLeft: col === leftBlockEnd || col === rightBlockStart,
        hasAisleRight: col === leftBlockEnd - 1 || col === rightBlockStart - 1,
        position: {
          x,
          floorY,
          eyeY,
          z,
        },
      });
    }
  });

  return seats;
}
