import { SEED_THEATERS } from '../seedData.js';
import { SIX_HOURS_MS } from './cache.js';

function inferChain(title = '') {
  const t = String(title || '');
  if (/amb\b/i.test(t)) return 'AMB Cinemas';
  if (/prasad/i.test(t)) return 'Prasads';
  if (/aaa\b/i.test(t)) return 'AAA Cinemas';
  if (/pvr\s*icon/i.test(t)) return 'PVR ICON';
  if (/pvr/i.test(t)) return 'PVR';
  if (/inox/i.test(t)) return 'INOX';
  if (/cin[eé]polis/i.test(t)) return 'Cinépolis';
  if (/miraj/i.test(t)) return 'Miraj';
  if (/imax/i.test(t)) return 'IMAX';
  return t.split(/[:\-–,]/)[0].trim().slice(0, 18) || 'Multiplex';
}

function inferAmenities(title = '', rating = null) {
  const list = [];
  if (/imax/i.test(title)) list.push('IMAX Laser');
  if (/superplex|icon|director|luxe|gold|amb|inox|cin[eé]polis/i.test(title)) {
    list.push('Dolby Atmos');
  } else {
    list.push('4K Laser');
  }
  list.push('M-Ticket', 'F&B');
  if (rating) list.push(`${rating}★ Google`);
  return list.slice(0, 4);
}

function shortenAddress(address = '', city = '') {
  const parts = String(address || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && !/^\d{6}$/.test(s) && !/^india$/i.test(s));
  if (parts.length >= 3) {
    return `${parts.slice(-3, -1).join(', ') || parts[0]}, ${city}`;
  }
  if (parts.length > 0) return parts.slice(0, 2).join(', ');
  return city;
}

export async function getTheatersForCity({ cache, city = 'Mumbai' }) {
  const cleanCity = String(city || 'Mumbai').trim();
  const baseTheaters = SEED_THEATERS.filter(
    (t) => t.city.toLowerCase() === cleanCity.toLowerCase()
  );

  const cacheKey = `serpapi:theaters:v1:${cleanCity.toLowerCase()}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const serpKey = String(process.env.SERPAPI_KEY || '').trim();
  if (!serpKey) {
    return {
      ok: true,
      source: 'catalog',
      cached: false,
      city: cleanCity,
      count: baseTheaters.length,
      theaters: baseTheaters,
    };
  }

  try {
    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_maps');
    url.searchParams.set('q', `movie theaters in ${cleanCity}, India`);
    url.searchParams.set('type', 'search');
    url.searchParams.set('api_key', serpKey);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    let data;
    try {
      const res = await fetch(url.toString(), { signal: controller.signal });
      if (!res.ok) throw new Error(`SerpApi Maps HTTP ${res.status}`);
      data = await res.json();
    } finally {
      clearTimeout(timeout);
    }

    const places = Array.isArray(data?.local_results) ? data.local_results : [];
    const seenKeys = new Set(
      baseTheaters.map((t) => t.name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16))
    );

    const liveTheaters = [];
    places.forEach((p, idx) => {
      const title = String(p?.title || '').trim();
      if (!title) return;
      const normKey = title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
      if (!normKey || seenKeys.has(normKey)) return;
      seenKeys.add(normKey);

      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 28);
      const citySlug = cleanCity.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 12);

      liveTheaters.push({
        id: `live-${slug}-${citySlug}-${idx}`,
        city: cleanCity,
        chain: inferChain(title),
        name: title,
        location: shortenAddress(p.address, cleanCity),
        distance: `${(1.8 + idx * 0.7).toFixed(1)} km`,
        amenities: inferAmenities(title, p.rating),
        liveRating: p.rating || null,
      });
    });

    const combined = [...baseTheaters, ...liveTheaters].slice(0, 24);
    if (combined.length === 0) {
      throw new Error('Empty theater results');
    }

    const payload = {
      ok: true,
      source: liveTheaters.length > 0 ? 'serpapi' : 'catalog',
      cached: false,
      city: cleanCity,
      count: combined.length,
      theaters: combined,
    };

    // 24-hour TTL keeps SerpApi usage ultra-low while delivering complete city theater lists
    cache.set(cacheKey, 'serpapi', payload, SIX_HOURS_MS * 4);
    return payload;
  } catch (err) {
    console.warn(`Theater lookup fallback for ${cleanCity}:`, err.message);
    return {
      ok: true,
      source: 'catalog',
      cached: false,
      city: cleanCity,
      count: baseTheaters.length,
      theaters: baseTheaters,
    };
  }
}
