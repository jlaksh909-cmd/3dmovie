import { SEED_THEATERS } from '../seedData.js';
import { SIX_HOURS_MS } from './cache.js';

const CITY_TO_SERPAPI_LOCATION = [
  [/delhi|ncr|noida|gurgaon|gurugram|faridabad|ghaziabad/i, 'New Delhi, Delhi, India'],
  [/mumbai|thane|navi\s*mumbai/i, 'Mumbai, Maharashtra, India'],
  [/bengaluru|bangalore/i, 'Bengaluru, Karnataka, India'],
  [/hyderabad|secunderabad/i, 'Hyderabad, Telangana, India'],
  [/chennai|madras/i, 'Chennai, Tamil Nadu, India'],
  [/kolkata|calcutta/i, 'Kolkata, West Bengal, India'],
  [/pune/i, 'Pune, Maharashtra, India'],
  [/ahmedabad|gandhinagar/i, 'Ahmedabad, Gujarat, India'],
  [/jaipur/i, 'Jaipur, Rajasthan, India'],
  [/chandigarh/i, 'Chandigarh, India'],
  [/lucknow/i, 'Lucknow, Uttar Pradesh, India'],
  [/kochi|cochin/i, 'Kochi, Kerala, India'],
];

export function normalizeSerpApiLocation(location = 'Mumbai') {
  const raw = String(location || 'Mumbai').trim();
  for (const [pattern, canonical] of CITY_TO_SERPAPI_LOCATION) {
    if (pattern.test(raw)) return canonical;
  }
  if (/india$/i.test(raw)) return raw;
  return `${raw}, India`;
}

function getIstDateInfo(offsetDays = 0) {
  const now = new Date();
  now.setTime(now.getTime() + offsetDays * 86400000);
  const dayMonth = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(now);
  const weekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(now);
  return {
    dayMonth: dayMonth.toLowerCase(),
    weekday: weekday.toLowerCase(),
  };
}

function buildFallbackShowtimes(movieTitle, location, dateLabel = 'Today') {
  const locLower = String(location || 'Mumbai').toLowerCase();
  const cityTheaters = SEED_THEATERS.filter((t) =>
    t.city.toLowerCase().includes(locLower) || locLower.includes(t.city.toLowerCase())
  );

  const selectedTheaters =
    cityTheaters.length > 0
      ? cityTheaters
      : [
          {
            id: `pvr-${locLower.replace(/[^a-z0-9]+/g, '-')}`,
            name: `PVR ICON: ${location || 'Central'} Mall`,
            location: `${location || 'Mumbai'}`,
          },
          {
            id: `inox-${locLower.replace(/[^a-z0-9]+/g, '-')}`,
            name: `INOX Megaplex: ${location || 'City Center'}`,
            location: `${location || 'Mumbai'}`,
          },
          {
            id: `cinepolis-${locLower.replace(/[^a-z0-9]+/g, '-')}`,
            name: `Cinépolis IMAX: ${location || 'Grand Plaza'}`,
            location: `${location || 'Mumbai'}`,
          },
        ];

  return selectedTheaters.map((t, idx) => ({
    theaterId: t.id,
    theaterName: t.name,
    address: t.location,
    date: dateLabel,
    formats:
      idx % 2 === 0
        ? [
            { formatName: 'IMAX 3D', times: ['1:30 PM', '5:45 PM', '9:15 PM', '11:30 PM'] },
            { formatName: 'RealD 3D', times: ['3:15 PM', '7:30 PM', '10:30 PM'] },
          ]
        : [
            { formatName: 'RealD 3D', times: ['2:00 PM', '6:15 PM', '9:45 PM'] },
            { formatName: '4DX', times: ['4:30 PM', '8:30 PM'] },
          ],
  }));
}

function parseAllSerpApiDays(data) {
  const blocks = Array.isArray(data?.showtimes) ? data.showtimes : [];
  const parsedDays = [];

  for (const dayBlock of blocks) {
    const dayStr = String(dayBlock.day || '').trim();
    const dateStr = String(dayBlock.date || '').trim();
    const theaters = Array.isArray(dayBlock.theaters) ? dayBlock.theaters : [];
    const dayTheaters = [];

    for (const th of theaters) {
      const showing = Array.isArray(th.showing) ? th.showing : [];
      const formats = showing
        .map((fmt) => ({
          formatName: fmt.type || '3D Digital',
          times: Array.from(
            new Set(
              (Array.isArray(fmt.time) ? fmt.time : [])
                .map((t) => String(t || '').trim())
                .filter(Boolean)
            )
          ),
        }))
        .filter((f) => f.times.length > 0);

      if (th.name && formats.length > 0) {
        const nameSlug = String(th.name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 30);
        const addrSlug = String(th.address || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 14);
        const theaterId = addrSlug ? `serp-${nameSlug}-${addrSlug}` : `serp-${nameSlug}`;
        dayTheaters.push({
          theaterId,
          theaterName: th.name,
          address: th.address || '',
          date: dateStr || dayStr || 'Today',
          formats,
        });
      }
    }

    if (dayTheaters.length > 0) {
      parsedDays.push({
        day: dayStr || dateStr || `Day ${parsedDays.length + 1}`,
        date: dateStr || dayStr || '',
        theaters: dayTheaters,
      });
    }
  }

  return parsedDays;
}

function matchRequestedDay(days = [], requestedDate = 'Today') {
  if (!Array.isArray(days) || days.length === 0) return null;
  const req = String(requestedDate || 'Today').trim().toLowerCase();
  const todayIst = getIstDateInfo(0);
  const tomorrowIst = getIstDateInfo(1);
  const day2Ist = getIstDateInfo(2);

  if (req === 'today' || req.includes(todayIst.dayMonth)) {
    const todayHit = days.find((d) => {
      const dl = `${d.day} ${d.date}`.toLowerCase();
      return dl.includes('today') || dl.includes(todayIst.dayMonth);
    });
    return todayHit || null;
  }

  if (req === 'tomorrow' || req.includes(tomorrowIst.dayMonth)) {
    const tomHit = days.find((d) => {
      const dl = `${d.day} ${d.date}`.toLowerCase();
      return (
        dl.includes('tomorrow') ||
        dl.includes(tomorrowIst.dayMonth) ||
        dl.includes(tomorrowIst.weekday)
      );
    });
    return tomHit || null;
  }

  const reqTokens = req
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  const askingForDay2 = req.includes(day2Ist.dayMonth) || req.includes(day2Ist.weekday);
  const directHit = days.find((d) => {
    const dl = `${d.day} ${d.date}`.toLowerCase().trim();
    if (!dl) return false;
    if (dl.includes(req)) return true;
    if (askingForDay2 && (dl.includes(day2Ist.dayMonth) || dl.includes(day2Ist.weekday))) return true;
    return reqTokens.length > 0 && reqTokens.every((tok) => dl.includes(tok));
  });
  return directHit || null;
}

async function querySerpShowtimes(query, locationParam, serpKey) {
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google');
  url.searchParams.set('q', query);
  if (locationParam) url.searchParams.set('location', locationParam);
  url.searchParams.set('gl', 'in');
  url.searchParams.set('api_key', serpKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

export async function getShowtimesForMovie({
  cache,
  movieTitle,
  location = 'Mumbai',
  date = 'Today',
}) {
  const cleanTitle = String(movieTitle || 'Pushpa 2').trim();
  const cleanLoc = String(location || 'Mumbai').trim();
  const canonicalLoc = normalizeSerpApiLocation(cleanLoc);
  const cacheKey = `serpapi:showtimes:v2:${cleanTitle.toLowerCase()}:${canonicalLoc.toLowerCase()}`;

  let dayBundle = cache.get(cacheKey);
  if (!dayBundle) {
    const serpKey = String(process.env.SERPAPI_KEY || '').trim();
    if (!serpKey) {
      return {
        ok: true,
        source: 'fallback',
        cached: false,
        movieTitle: cleanTitle,
        location: cleanLoc,
        canonicalLocation: canonicalLoc,
        date,
        availableDates: [],
        theaters: buildFallbackShowtimes(cleanTitle, cleanLoc, date),
      };
    }

    try {
      let data = await querySerpShowtimes(`${cleanTitle} showtimes`, canonicalLoc, serpKey);
      if (data?.error && /unsupported/i.test(String(data.error))) {
        data = await querySerpShowtimes(`${cleanTitle} showtimes ${cleanLoc}`, 'India', serpKey);
      }
      if (data?.error) {
        throw new Error(data.error);
      }

      const days = parseAllSerpApiDays(data);
      if (days.length === 0) {
        throw new Error('SerpApi returned empty showtimes');
      }

      dayBundle = {
        canonicalLocation: canonicalLoc,
        days,
      };
      // Enforce >= 6 hour TTL to protect SerpApi's 250/month free quota
      cache.set(cacheKey, 'serpapi', dayBundle, SIX_HOURS_MS);
    } catch (err) {
      console.warn('SerpApi unavailable, falling back cleanly:', err.message);
      return {
        ok: true,
        source: 'fallback',
        cached: false,
        movieTitle: cleanTitle,
        location: cleanLoc,
        canonicalLocation: canonicalLoc,
        date,
        availableDates: [],
        theaters: buildFallbackShowtimes(cleanTitle, cleanLoc, date),
        warning: err.message,
      };
    }
  }

  const matchedDay = matchRequestedDay(dayBundle.days, date);
  const availableDates = dayBundle.days.map((d) => ({
    day: d.day,
    date: d.date,
    theaterCount: d.theaters.length,
  }));

  return {
    ok: true,
    source: 'serpapi',
    cached: true,
    movieTitle: cleanTitle,
    location: cleanLoc,
    canonicalLocation: dayBundle.canonicalLocation || canonicalLoc,
    date: matchedDay ? matchedDay.date || matchedDay.day : date,
    dateMatched: Boolean(matchedDay),
    availableDates,
    theaters: matchedDay ? matchedDay.theaters : [],
  };
}
