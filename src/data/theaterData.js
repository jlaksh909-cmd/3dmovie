import { SEED_CITIES, SEED_THEATERS, SEED_MOVIES, SEED_SCREENINGS } from '../../server/seedData';
import { AUDITORIUMS, buildAuditoriumSeats } from '../../server/seatLayout';
import { enrichWith3DMetadata } from '../../server/movie3dMeta';

export { AUDITORIUMS, buildAuditoriumSeats, enrichWith3DMetadata };

export const CINEMA_INFO = {
  name: 'CineSight × BookMyShow 3D',
  location: 'India Multiplexes • Live 3D Seat Preview',
};

export const CITIES = SEED_CITIES;

function buildDynamicShowDates() {
  const fmt = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const weekdayFmt = new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  });
  const dayOffset = (n) => new Date(Date.now() + n * 86400000);
  const d0 = dayOffset(0);
  const d1 = dayOffset(1);
  const d2 = dayOffset(2);
  return [
    { id: 'today', label: 'Today', sub: fmt.format(d0) },
    { id: 'tomorrow', label: 'Tomorrow', sub: fmt.format(d1) },
    { id: 'weekend', label: `${weekdayFmt.format(d2)}, ${fmt.format(d2)}`, sub: weekdayFmt.format(d2) },
  ];
}

export const SHOW_DATES = buildDynamicShowDates();

export const CONVENIENCE_FEE_PER_SEAT = 30;

export function formatINR(amount) {
  const num = Number(amount || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(num) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

const screeningsMap = {};
SEED_SCREENINGS.forEach((s) => {
  if (!screeningsMap[s.movieId]) screeningsMap[s.movieId] = [];
  screeningsMap[s.movieId].push({
    theaterId: s.theaterId,
    auditoriumId: s.auditoriumId,
    language: s.language,
    times: s.times,
  });
});

export const THEATERS = SEED_THEATERS;
export const MOVIES = SEED_MOVIES.map((m) =>
  enrichWith3DMetadata({
    ...m,
    screenings: screeningsMap[m.id] || [],
  })
);

export const TIER_META = {
  front: {
    label: 'Silver Front',
    color: '#94a3b8',
    swatch: '#55617d',
    badgeBg: 'rgba(85, 97, 125, 0.22)',
    description: 'Close-up screen view',
  },
  standard: {
    label: 'Standard',
    color: '#94a3b8',
    swatch: '#55617d',
    badgeBg: 'rgba(85, 97, 125, 0.22)',
    description: 'Great value & clear sound',
  },
  prime: {
    label: 'Executive',
    color: '#f4c25b',
    swatch: '#c98e2b',
    badgeBg: 'rgba(201, 142, 43, 0.2)',
    description: 'Director-recommended sweet spot',
  },
  vip: {
    label: 'VIP Recliner',
    color: '#b79eff',
    swatch: '#9b7bea',
    badgeBg: 'rgba(155, 123, 234, 0.2)',
    description: 'Plush leather lounger & footrest',
  },
};

export const SNACK_COMBOS = [
  { id: 'popcorn-duo', name: 'Salted / Butter Popcorn Tub + Pepsi', price: 390 },
  { id: 'nachos', name: 'Loaded Peri-Peri Nachos & Cheese Dip', price: 260 },
  { id: 'espresso', name: 'Cold Coffee & Caramel Popcorn Combo', price: 320 },
];

export const PROMO_CODES = {
  IMAX20: { code: 'IMAX20', label: '20% off tickets', type: 'percent_tickets', value: 0.2 },
  BMS100: { code: 'BMS100', label: '₹100 flat off', type: 'flat', value: 100 },
  WELCOME10: { code: 'WELCOME10', label: '10% off order', type: 'percent_total', value: 0.1 },
};
