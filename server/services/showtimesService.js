import { SEED_THEATERS } from '../seedData.js';
import { SIX_HOURS_MS } from './cache.js';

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

function parseSerpApiShowtimes(data, fallbackDate = 'Today') {
  const blocks = Array.isArray(data?.showtimes) ? data.showtimes : [];
  const parsed = [];

  for (const dayBlock of blocks) {
    const dateStr = dayBlock.date || dayBlock.day || fallbackDate;
    const theaters = Array.isArray(dayBlock.theaters) ? dayBlock.theaters : [];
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
        const nameSlug = String(th.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
        const addrSlug = String(th.address || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 14);
        const theaterId = addrSlug ? `serp-${nameSlug}-${addrSlug}` : `serp-${nameSlug}`;
        parsed.push({
          theaterId,
          theaterName: th.name,
          address: th.address || '',
          date: dateStr,
          formats,
        });
      }
    }
    if (parsed.length > 0) break; // Primary day block parsed cleanly
  }

  return parsed;
}

export async function getShowtimesForMovie({
  cache,
  movieTitle,
  location = 'Mumbai',
  date = 'Today',
}) {
  const cleanTitle = String(movieTitle || 'Pushpa 2').trim();
  const cleanLoc = String(location || 'Mumbai').trim();
  const cacheKey = `serpapi:showtimes:${cleanTitle.toLowerCase()}:${cleanLoc.toLowerCase()}:${date.toLowerCase()}`;

  const cached = cache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const serpKey = String(process.env.SERPAPI_KEY || '').trim();
  if (!serpKey) {
    return {
      ok: true,
      source: 'fallback',
      cached: false,
      movieTitle: cleanTitle,
      location: cleanLoc,
      date,
      theaters: buildFallbackShowtimes(cleanTitle, cleanLoc, date),
    };
  }

  try {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google');
    url.searchParams.set('q', `${cleanTitle} showtimes`);
    url.searchParams.set('location', cleanLoc);
    url.searchParams.set('api_key', serpKey);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    let data;
    try {
      const res = await fetch(url.toString(), { signal: controller.signal });
      if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);
      data = await res.json();
    } finally {
      clearTimeout(timeout);
    }

    if (data?.error) {
      throw new Error(data.error);
    }

    const parsedTheaters = parseSerpApiShowtimes(data, date);
    if (parsedTheaters.length === 0) {
      throw new Error('SerpApi returned empty showtimes');
    }

    const payload = {
      ok: true,
      source: 'serpapi',
      cached: false,
      movieTitle: cleanTitle,
      location: cleanLoc,
      date: parsedTheaters[0]?.date || date,
      theaters: parsedTheaters,
    };

    // Enforce >= 6 hour TTL to protect SerpApi's 250/month free quota
    cache.set(cacheKey, 'serpapi', payload, SIX_HOURS_MS);
    return payload;
  } catch (err) {
    console.warn('SerpApi unavailable, falling back cleanly:', err.message);
    return {
      ok: true,
      source: 'fallback',
      cached: false,
      movieTitle: cleanTitle,
      location: cleanLoc,
      date,
      warning: err.message,
      theaters: buildFallbackShowtimes(cleanTitle, cleanLoc, date),
    };
  }
}
