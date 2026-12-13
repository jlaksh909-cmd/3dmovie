const CITY_ALIASES = [
  { canonical: 'Mumbai', patterns: ['mumbai', 'bombay', 'thane', 'navi mumbai', 'kalyan', 'dombivli', 'panvel', 'vasai', 'virar'] },
  { canonical: 'Hyderabad', patterns: ['hyderabad', 'secunderabad', 'cyberabad', 'madhapur', 'gachibowli', 'kukatpally', 'rangareddy', 'medchal'] },
  { canonical: 'Delhi-NCR', patterns: ['delhi', 'new delhi', 'ncr', 'gurgaon', 'gurugram', 'noida', 'greater noida', 'faridabad', 'ghaziabad'] },
  { canonical: 'Bengaluru', patterns: ['bengaluru', 'bangalore', 'whitefield', 'yelahanka', 'electronic city'] },
  { canonical: 'Pune', patterns: ['pune', 'pimpri', 'chinchwad', 'hinjewadi'] },
  { canonical: 'Chennai', patterns: ['chennai', 'madras', 'tambaram', 'ambattur'] },
  { canonical: 'Kolkata', patterns: ['kolkata', 'calcutta', 'howrah', 'salt lake', 'bidhannagar'] },
  { canonical: 'Ahmedabad', patterns: ['ahmedabad', 'gandhinagar', 'amdavad'] },
];

export function normalizeDetectedCity(rawCity = '', rawRegion = '') {
  const combined = `${rawCity} ${rawRegion}`.toLowerCase();
  for (const entry of CITY_ALIASES) {
    if (entry.patterns.some((p) => combined.includes(p))) {
      return entry.canonical;
    }
  }
  return String(rawCity || '').trim() || 'Mumbai';
}

export async function reverseGeocodeCoords(latitude, longitude) {
  const url = new URL('https://api.bigdatacloud.net/data/reverse-geocode-client');
  url.searchParams.set('latitude', String(latitude));
  url.searchParams.set('longitude', String(longitude));
  url.searchParams.set('localityLanguage', 'en');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) throw new Error(`Reverse geocode HTTP ${res.status}`);
    const data = await res.json();
    const rawCity =
      data.city ||
      data.locality ||
      data.principalSubdivision ||
      '';
    const city = normalizeDetectedCity(rawCity, data.principalSubdivision || '');
    return {
      city,
      rawCity: rawCity || city,
      region: data.principalSubdivision || '',
      method: 'gps',
    };
  } finally {
    clearTimeout(timeout);
  }
}

function getCurrentPositionPromise(options = { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported in this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

export async function requestBrowserGpsCity() {
  const pos = await getCurrentPositionPromise({
    enableHighAccuracy: true,
    timeout: 9000,
    maximumAge: 180000,
  });
  return reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude);
}

async function detectCityByIp() {
  const providers = [
    async () => {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 3500);
      try {
        const res = await fetch('https://ipwho.is/', { signal: c.signal });
        if (!res.ok) return null;
        const d = await res.json();
        if (d?.success === false || !d?.city) return null;
        return { rawCity: d.city, region: d.region || '' };
      } finally {
        clearTimeout(t);
      }
    },
    async () => {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 3500);
      try {
        const res = await fetch('https://get.geojs.io/v1/ip/geo.json', { signal: c.signal });
        if (!res.ok) return null;
        const d = await res.json();
        if (!d?.city) return null;
        return { rawCity: d.city, region: d.region || '' };
      } finally {
        clearTimeout(t);
      }
    },
  ];

  for (const fn of providers) {
    try {
      const hit = await fn();
      if (hit?.rawCity) {
        return {
          city: normalizeDetectedCity(hit.rawCity, hit.region),
          rawCity: hit.rawCity,
          region: hit.region,
          method: 'ip',
        };
      }
    } catch {
      // Try next geolocation endpoint cleanly
    }
  }
  return null;
}

export async function detectUserCityAuto() {
  // 1. If GPS permission is already granted, use precise browser coordinates silently
  try {
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      const perm = await navigator.permissions.query({ name: 'geolocation' });
      if (perm.state === 'granted') {
        const pos = await getCurrentPositionPromise({
          enableHighAccuracy: false,
          timeout: 5000,
          maximumAge: 300000,
        });
        return await reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude);
      }
    }
  } catch {
    // Fall through to silent IP geolocation
  }

  // 2. Otherwise auto-detect city silently via CORS-enabled IP lookup
  return detectCityByIp();
}

export function buildSyntheticCityTheaters(city = 'Mumbai') {
  const cleanCity = String(city || 'Mumbai').trim();
  const slug = cleanCity.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return [
    {
      id: `pvr-${slug}-central`,
      city: cleanCity,
      chain: 'PVR ICON',
      name: `PVR ICON: ${cleanCity} Central`,
      location: `City Centre, ${cleanCity}`,
      distance: '2.4 km',
      amenities: ['IMAX Laser', 'Dolby Atmos', 'M-Ticket', 'F&B'],
    },
    {
      id: `inox-${slug}-megaplex`,
      city: cleanCity,
      chain: 'INOX',
      name: `INOX Megaplex: ${cleanCity}`,
      location: `Main Galleria, ${cleanCity}`,
      distance: '4.1 km',
      amenities: ['Dolby Atmos', 'INSIGNIA Recliner', 'M-Ticket'],
    },
    {
      id: `cinepolis-${slug}-imax`,
      city: cleanCity,
      chain: 'Cinépolis',
      name: `Cinépolis: ${cleanCity} Grand Mall`,
      location: `Downtown, ${cleanCity}`,
      distance: '5.8 km',
      amenities: ['4K Laser', '4DX', 'F&B'],
    },
  ];
}
