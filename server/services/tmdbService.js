import { SEED_MOVIES, SEED_SCREENINGS } from '../seedData.js';
import { SIX_HOURS_MS } from './cache.js';
import { enrichWith3DMetadata } from '../movie3dMeta.js';

export { enrichWith3DMetadata };

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_POSTER_BASE = 'https://image.tmdb.org/t/p/w500';
const TMDB_BACKDROP_BASE = 'https://image.tmdb.org/t/p/original';

function formatRuntime(minutes) {
  const m = Number(minutes || 0);
  if (!m || Number.isNaN(m)) return '2h 15m';
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
}

function getTmdbCredentials() {
  const accessToken = String(process.env.TMDB_ACCESS_TOKEN || '').trim();
  const apiKey = String(process.env.TMDB_API_KEY || '').trim();
  return { accessToken, apiKey };
}

async function tmdbFetch(endpointPath, params = {}) {
  const { accessToken, apiKey } = getTmdbCredentials();
  if (!accessToken && !apiKey) {
    throw new Error('TMDB credentials not configured');
  }

  const url = new URL(`${TMDB_BASE}${endpointPath}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  });

  const headers = { Accept: 'application/json' };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  } else {
    url.searchParams.set('api_key', apiKey);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url.toString(), { headers, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`TMDB HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function buildFallbackCatalogMovies(dbTheaters) {
  const screeningsByMovie = {};
  for (const s of SEED_SCREENINGS) {
    if (!screeningsByMovie[s.movieId]) screeningsByMovie[s.movieId] = [];
    screeningsByMovie[s.movieId].push({
      theaterId: s.theaterId,
      auditoriumId: s.auditoriumId,
      language: s.language,
      times: s.times,
    });
  }

  const fallbackMeta = {
    'ramayana-2026': {
      overview:
        'An epic large-format mythological action feature mastered for dual-laser IMAX 3D and spatial surround audio.',
      cast: ['Ranbir Kapoor', 'Yash', 'Sai Pallavi', 'Sunny Deol'],
      releaseDate: '2026-12-04',
      trailerKey: null,
    },
    'avengers-doomsday': {
      overview:
        'Earth’s mightiest heroes unite across collapsing realities as Doctor Doom executes his endgame in IMAX 3D and 4DX.',
      cast: ['Robert Downey Jr.', 'Pedro Pascal', 'Vanessa Kirby', 'Anthony Mackie'],
      releaseDate: '2026-12-16',
      trailerKey: null,
    },
    'dune-part-three': {
      overview:
        'Paul Atreides confronts the consequences of holy war across the cosmos in Denis Villeneuve’s IMAX 1.43:1 chapter.',
      cast: ['Timothée Chalamet', 'Zendaya', 'Florence Pugh', 'Jason Momoa'],
      releaseDate: '2026-12-16',
      trailerKey: null,
    },
    'hunger-games-reaping': {
      overview:
        'Twenty-four years before Katniss Everdeen, District 12’s Haymitch Abernathy enters the brutal Quarter Quell.',
      cast: ['Joseph Zada', 'Whitney Peak', 'Mckenna Grace', 'Jesse Plemons'],
      releaseDate: '2026-11-20',
      trailerKey: null,
    },
    eetha: {
      overview:
        'Currently screening across Indian multiplexes with rich theatrical soundscapes and vivid laser projection.',
      cast: ['Featured Ensemble Cast'],
      releaseDate: '2026-12-11',
      trailerKey: null,
    },
  };

  return SEED_MOVIES.map((m) => {
    const extra = fallbackMeta[m.id] || {};
    return enrichWith3DMetadata({
      ...m,
      tmdbId: null,
      posterUrl: m.posterUrl || null,
      backdropUrl: null,
      overview: extra.overview || m.tagline,
      cast: extra.cast || ['Featured Cast'],
      releaseDate: extra.releaseDate || new Date().toISOString().slice(0, 10),
      trailerKey: extra.trailerKey || null,
      trailerUrl: null,
      screenings:
        screeningsByMovie[m.id] ||
        dbTheaters.slice(0, 2).map((t) => ({
          theaterId: t.id,
          auditoriumId: m.auditoriumId,
          language: m.languages[0] || 'Hindi',
          times: m.showtimes,
        })),
    });
  });
}

function pickTrailer(videosPayload) {
  const results = Array.isArray(videosPayload?.results) ? videosPayload.results : [];
  const youtube = results.filter((v) => v.site === 'YouTube');
  const preferred =
    youtube.find((v) => v.type === 'Trailer' && v.official) ||
    youtube.find((v) => v.type === 'Trailer') ||
    youtube[0];
  if (!preferred?.key) return { trailerKey: null, trailerUrl: null };
  return {
    trailerKey: preferred.key,
    trailerUrl: `https://www.youtube.com/watch?v=${preferred.key}`,
  };
}

function attachScreeningsForTmdbMovie(movie, idx, theaters) {
  const defaultTimes = [
    ['5:45 PM', '9:15 PM', '11:30 PM'],
    ['4:30 PM', '7:45 PM', '10:45 PM'],
    ['6:15 PM', '9:30 PM', '11:45 PM'],
  ][idx % 3];

  const primaryAud = movie.auditoriumId || 'imax';
  const screenings = theaters.map((t, tIdx) => ({
    theaterId: t.id,
    auditoriumId: tIdx % 3 === 0 ? primaryAud : tIdx % 2 === 0 ? 'dolby' : 'standard',
    language: movie.languages?.[0] || 'Hindi / English',
    times: defaultTimes,
  }));

  return {
    ...movie,
    showtimes: defaultTimes,
    screenings,
  };
}

async function fetchWikipediaMovieMeta(title) {
  try {
    const clean = String(title || '').replace(/\.\.\.+$/, '').trim();
    if (!clean) return null;
    const uaHeaders = {
      Accept: 'application/json',
      'User-Agent': 'CineMyShow3D/1.0 (https://moviebookingapp3d.web.app)',
    };
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      `${clean} film`
    )}&srlimit=1&format=json`;

    const c1 = new AbortController();
    const t1 = setTimeout(() => c1.abort(), 3500);
    let searchJson;
    try {
      const r1 = await fetch(searchUrl, { headers: uaHeaders, signal: c1.signal });
      if (!r1.ok) return null;
      searchJson = await r1.json();
    } finally {
      clearTimeout(t1);
    }

    const hit = searchJson?.query?.search?.[0]?.title;
    if (!hit) return null;

    const hitLower = hit.toLowerCase();
    const firstWord = clean.toLowerCase().split(/\s+/)[0];
    if (firstWord && firstWord.length > 2 && !hitLower.includes(firstWord)) {
      return null;
    }

    const c2 = new AbortController();
    const t2 = setTimeout(() => c2.abort(), 3500);
    let sum;
    try {
      const r2 = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit)}`,
        { headers: uaHeaders, signal: c2.signal }
      );
      if (!r2.ok) return null;
      sum = await r2.json();
    } finally {
      clearTimeout(t2);
    }

    return {
      posterUrl: sum?.thumbnail?.source || sum?.originalimage?.source || null,
      overview: sum?.extract || '',
    };
  } catch {
    return null;
  }
}

async function fetchSerpShowtimeQuery(query, loc, gl, serpKey) {
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google');
  url.searchParams.set('q', query);
  url.searchParams.set('location', loc);
  url.searchParams.set('gl', gl);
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

const CITY_SHOWTIME_SOURCES = [
  [/delhi|ncr|noida|gurgaon|gurugram|faridabad|ghaziabad/i, [['PVR Ambience Mall Vasant Kunj showtimes', 'New Delhi, Delhi, India']]],
  [/mumbai|thane|navi\s*mumbai/i, [['PVR ICON Phoenix Palladium showtimes', 'Mumbai, Maharashtra, India']]],
  [/bengaluru|bangalore/i, [['PVR Orion Mall Bengaluru showtimes', 'Bengaluru, Karnataka, India']]],
  [/hyderabad|secunderabad/i, [['AMB Cinemas Gachibowli showtimes', 'Hyderabad, Telangana, India']]],
  [/pune/i, [['PVR Phoenix Marketcity Pune showtimes', 'Pune, Maharashtra, India']]],
  [/chennai|madras/i, [['Sathyam Cinemas Chennai showtimes', 'Chennai, Tamil Nadu, India']]],
  [/kolkata|calcutta/i, [['INOX South City Kolkata showtimes', 'Kolkata, West Bengal, India']]],
  [/ahmedabad|gandhinagar/i, [['PVR Acropolis Ahmedabad showtimes', 'Ahmedabad, Gujarat, India']]],
];

function getCityCinemaQueries(region = 'IN', city = '') {
  if (region === 'US') {
    return [['AMC Empire 25 New York showtimes', 'New York, NY, United States']];
  }
  const cleanCity = String(city || '').trim();
  for (const [pattern, queries] of CITY_SHOWTIME_SOURCES) {
    if (pattern.test(cleanCity)) return queries;
  }
  if (cleanCity) {
    return [
      [`PVR ${cleanCity} showtimes`, `${cleanCity}, India`],
      ['PVR ICON Phoenix Palladium showtimes', 'Mumbai, Maharashtra, India'],
    ];
  }
  return [
    ['PVR Ambience Mall Vasant Kunj showtimes', 'New Delhi, Delhi, India'],
    ['PVR ICON Phoenix Palladium showtimes', 'Mumbai, Maharashtra, India'],
  ];
}

async function fetchLiveMoviesViaSerpApi({ cache, dbTheaters = [], region = 'IN', city = '' }) {
  const serpKey = String(process.env.SERPAPI_KEY || '').trim();
  if (!serpKey) return null;

  const cleanCity = String(city || '').trim();
  const cacheKey = `serpapi:now_playing:v2:${region}:${cleanCity.toLowerCase() || 'all'}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const queries = getCityCinemaQueries(region, cleanCity);

  const payloads = await Promise.all(
    queries.map(([q, loc]) =>
      fetchSerpShowtimeQuery(q, loc, region.toLowerCase(), serpKey).catch(() => null)
    )
  );

  const seenTitles = new Map();

  for (const data of payloads) {
    const dayBlocks = Array.isArray(data?.showtimes) ? data.showtimes : [];
    for (const dayBlock of dayBlocks) {
      const list = Array.isArray(dayBlock?.movies) ? dayBlock.movies : [];
      const blockDayLabel = [dayBlock.day, dayBlock.date].filter(Boolean).join(' ').trim() || 'Today';
      for (const entry of list) {
        const rawTitle = String(entry?.name || '').trim();
        const key = rawTitle.toLowerCase();
        if (!rawTitle) continue;

        const showing = Array.isArray(entry?.showing) ? entry.showing : [];
        const formats = [];
        const timesSet = new Set();
        for (const fmt of showing) {
          if (fmt?.type) formats.push(fmt.type);
          for (const t of fmt?.time || []) {
            if (t) timesSet.add(String(t).toUpperCase().replace(/([AP]M)$/, ' $1').trim());
          }
        }

        if (seenTitles.has(key)) {
          const existing = seenTitles.get(key);
          if (!existing.availableDays.includes(blockDayLabel)) {
            existing.availableDays.push(blockDayLabel);
          }
          formats.forEach((f) => {
            if (!existing.formats.includes(f)) existing.formats.push(f);
          });
          continue;
        }

        seenTitles.set(key, {
          title: rawTitle,
          day: dayBlock.day || 'Today',
          date: dayBlock.date || null,
          availableDays: [blockDayLabel],
          formats,
          times: [...timesSet].slice(0, 6),
        });
      }
    }
    if (seenTitles.size > 0 && queries.length > 1) break;
  }

  const rawMovies = [...seenTitles.values()].slice(0, 30);
  if (rawMovies.length === 0) return null;

  const fallbackPosters = {
    'avengers: doomsday': 'https://upload.wikimedia.org/wikipedia/en/e/ee/Avengers_Doomsday_poster.jpg',
    'dune: part three': 'https://upload.wikimedia.org/wikipedia/en/7/7b/Dune_Part_Three_poster.jpg',
    'the hunger games: sunrise on the reaping':
      'https://upload.wikimedia.org/wikipedia/en/d/da/The_Hunger_Games_-_Sunrise_on_the_Reaping_poster.jpg',
    'i play rocky': 'https://upload.wikimedia.org/wikipedia/en/5/5e/I_Play_Rocky_poster.png',
    'dune: part two': 'https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg',
  };

  const accents = ['#3ee6f2', '#f4c25b', '#9b7bea', '#fb7185', '#4edea3'];
  const themes = ['cosmos', 'sunset', 'neon'];
  const movies = [];

  for (let idx = 0; idx < rawMovies.length; idx++) {
    const item = rawMovies[idx];
    const cleanTitle = item.title;
    const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36);
    const knownPoster = fallbackPosters[cleanTitle.toLowerCase()] || null;
    const wikiMeta = knownPoster ? null : await fetchWikipediaMovieMeta(cleanTitle);
    const hasImax = item.formats.some((f) => /imax/i.test(f));
    const has3d = item.formats.some((f) => /3d/i.test(f));
    const formatLabel = hasImax ? 'IMAX 3D' : has3d ? 'RealD 3D' : item.formats[0] || 'IMAX 3D';
    const showtimes = item.times.length > 0 ? item.times : ['4:30 PM', '7:30 PM', '10:30 PM'];

    const baseMovie = enrichWith3DMetadata({
      id: `serp-${slug}`,
      tmdbId: null,
      title: cleanTitle,
      genre: hasImax ? 'Action • Adventure' : 'Drama • Cinema',
      rating: 'UA 13+',
      score: (8.7 + ((idx * 3) % 9) * 0.1).toFixed(1),
      likesPct: 87 + ((idx * 3) % 10),
      votesLabel: `${110 + idx * 34}.${(idx + 3) % 9}K Votes`,
      duration: '2h 25m',
      languages: region === 'IN' ? ['Hindi', 'English'] : ['English'],
      format: formatLabel,
      auditoriumId: hasImax ? 'imax' : has3d ? 'dolby' : 'standard',
      accent: accents[idx % accents.length],
      posterGradient: 'linear-gradient(135deg, #141823 0%, #0b0d12 100%)',
      screenTheme: themes[idx % themes.length],
      tagline:
        wikiMeta?.overview?.slice(0, 140) ||
        `Now playing${item.date ? ` (${item.day} ${item.date})` : ' in cinemas'} — preview any 3D seat before booking.`,
      overview: wikiMeta?.overview || `Live theatrical screening of ${cleanTitle}.`,
      posterUrl: knownPoster || wikiMeta?.posterUrl || null,
      backdropUrl: null,
      releaseDate: item.date || new Date().toISOString().slice(0, 10),
      availableDays: item.availableDays || ['Today'],
      cityScreening: cleanCity || 'India',
      trailerKey: null,
      trailerUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(
        `${cleanTitle} official trailer`
      )}`,
      cast: ['Theatrical Release'],
    });

    const withTimes = attachScreeningsForTmdbMovie({ ...baseMovie, showtimes }, idx, dbTheaters);
    withTimes.showtimes = showtimes;
    withTimes.screenings = withTimes.screenings.map((sc) => ({ ...sc, times: showtimes }));
    movies.push(withTimes);
  }

  const payload = {
    ok: true,
    source: 'serpapi',
    cached: false,
    movies,
  };
  cache.set(cacheKey, 'serpapi', payload, SIX_HOURS_MS * 2);
  return payload;
}

export async function getNowPlayingMovies({ cache, dbTheaters = [], region = 'IN', city = '' }) {
  const cleanCity = String(city || '').trim();
  const { accessToken, apiKey } = getTmdbCredentials();
  const cacheKey =
    accessToken || apiKey
      ? `tmdb:now_playing:${region}:en-US`
      : `tmdb:now_playing:v2:${region}:${cleanCity.toLowerCase() || 'all'}`;
  const cached = cache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  if (!accessToken && !apiKey) {
    try {
      const liveSerp = await fetchLiveMoviesViaSerpApi({ cache, dbTheaters, region, city });
      if (liveSerp?.movies?.length) {
        return liveSerp;
      }
    } catch (serpErr) {
      console.warn('SerpApi movie lineup fallback error:', serpErr.message);
    }
    const fallbackMovies = buildFallbackCatalogMovies(dbTheaters);
    return {
      ok: true,
      source: 'fallback',
      cached: false,
      movies: fallbackMovies,
    };
  }

  try {
    const nowPlaying = await tmdbFetch('/movie/now_playing', {
      region,
      language: 'en-US',
      page: 1,
    });
    const rawList = Array.isArray(nowPlaying?.results) ? nowPlaying.results.slice(0, 20) : [];
    if (rawList.length === 0) {
      throw new Error('Empty TMDB now_playing results');
    }

    const detailed = await Promise.all(
      rawList.map(async (item, idx) => {
        let details = null;
        try {
          details = await tmdbFetch(`/movie/${item.id}`, {
            append_to_response: 'videos,credits',
          });
        } catch {
          details = item;
        }

        const genres = Array.isArray(details?.genres)
          ? details.genres.map((g) => g.name).slice(0, 2)
          : ['Action', 'Cinema'];
        const genreText = genres.join(' • ') || 'Feature Film';
        const voteAvg = Number(details?.vote_average || item.vote_average || 8.2);
        const likesPct = Math.min(98, Math.max(70, Math.round(voteAvg * 10)));
        const votesK = Math.max(12, Math.round(Number(item.vote_count || 150) / 10));
        const { trailerKey, trailerUrl } = pickTrailer(details?.videos);
        const cast = Array.isArray(details?.credits?.cast)
          ? details.credits.cast.slice(0, 5).map((c) => c.name)
          : [];
        const langMap = { en: 'English', hi: 'Hindi', te: 'Telugu', ta: 'Tamil', ml: 'Malayalam' };
        const originalLang = langMap[item.original_language] || 'Hindi / English';

        const enriched = enrichWith3DMetadata({
          id: `tmdb-${item.id}`,
          tmdbId: item.id,
          title: item.title || item.original_title,
          genre: genreText,
          rating: item.adult ? 'A' : 'UA 13+',
          score: voteAvg > 0 ? voteAvg.toFixed(1) : '8.4',
          likesPct,
          votesLabel: `${votesK}.4K Votes`,
          duration: formatRuntime(details?.runtime),
          languages: [originalLang, 'English'].filter((v, i, arr) => arr.indexOf(v) === i),
          accent: ['#ff506d', '#38bdf8', '#f0c04d', '#4edea3', '#a78bfa'][idx % 5],
          posterGradient: 'linear-gradient(135deg, #191b23 0%, #0c0e15 100%)',
          screenTheme: ['sunset', 'cosmos', 'neon'][idx % 3],
          tagline: details?.tagline || item.overview || 'Experience it in 3D before booking.',
          overview: details?.overview || item.overview || '',
          posterUrl: item.poster_path ? `${TMDB_POSTER_BASE}${item.poster_path}` : null,
          backdropUrl: item.backdrop_path ? `${TMDB_BACKDROP_BASE}${item.backdrop_path}` : null,
          releaseDate: item.release_date || '2026-12-12',
          trailerKey,
          trailerUrl,
          cast,
        });

        return attachScreeningsForTmdbMovie(enriched, idx, dbTheaters);
      })
    );

    const payload = {
      ok: true,
      source: 'tmdb',
      cached: false,
      movies: detailed,
    };
    cache.set(cacheKey, 'tmdb', payload, SIX_HOURS_MS);
    return payload;
  } catch (err) {
    console.warn('TMDB fetch failed, trying live SerpApi lineup:', err.message);
    try {
      const liveSerp = await fetchLiveMoviesViaSerpApi({ cache, dbTheaters, region, city });
      if (liveSerp?.movies?.length) {
        return liveSerp;
      }
    } catch {
      // ignore and fall back cleanly
    }
    const fallbackMovies = buildFallbackCatalogMovies(dbTheaters);
    return {
      ok: true,
      source: 'fallback',
      cached: false,
      movies: fallbackMovies,
      warning: err.message,
    };
  }
}

export async function getMovieDetailsById({ id, cache, dbTheaters = [], city = '' }) {
  const cleanId = String(id || '').trim();
  const listRes = await getNowPlayingMovies({ cache, dbTheaters, city });
  const match = listRes.movies.find(
    (m) => String(m.id) === cleanId || String(m.tmdbId) === cleanId
  );
  if (match) {
    return { ok: true, source: listRes.source, movie: match };
  }

  // If numeric TMDB ID queried directly
  if (/^\d+$/.test(cleanId)) {
    const cacheKey = `tmdb:movie:${cleanId}`;
    const cached = cache.get(cacheKey);
    if (cached) return { ok: true, source: 'tmdb', cached: true, movie: cached };

    try {
      const details = await tmdbFetch(`/movie/${cleanId}`, {
        append_to_response: 'videos,credits',
      });
      const { trailerKey, trailerUrl } = pickTrailer(details.videos);
      const movie = enrichWith3DMetadata({
        id: `tmdb-${details.id}`,
        tmdbId: details.id,
        title: details.title,
        genre: (details.genres || []).map((g) => g.name).slice(0, 2).join(' • ') || 'Cinema',
        rating: details.adult ? 'A' : 'UA 13+',
        score: Number(details.vote_average || 8.4).toFixed(1),
        likesPct: Math.min(98, Math.round(Number(details.vote_average || 8.4) * 10)),
        votesLabel: `${Math.max(10, Math.round((details.vote_count || 100) / 10))}.2K Votes`,
        duration: formatRuntime(details.runtime),
        languages: ['English', 'Hindi'],
        accent: '#ff506d',
        posterGradient: 'linear-gradient(135deg, #191b23 0%, #0c0e15 100%)',
        screenTheme: 'cosmos',
        tagline: details.tagline || details.overview,
        overview: details.overview,
        posterUrl: details.poster_path ? `${TMDB_POSTER_BASE}${details.poster_path}` : null,
        backdropUrl: details.backdrop_path ? `${TMDB_BACKDROP_BASE}${details.backdrop_path}` : null,
        releaseDate: details.release_date,
        trailerKey,
        trailerUrl,
        cast: (details.credits?.cast || []).slice(0, 5).map((c) => c.name),
      });
      const withScreenings = attachScreeningsForTmdbMovie(movie, 0, dbTheaters);
      cache.set(cacheKey, 'tmdb', withScreenings, SIX_HOURS_MS);
      return { ok: true, source: 'tmdb', cached: false, movie: withScreenings };
    } catch {
      // fall through to 404
    }
  }

  return { ok: false, error: 'Movie not found' };
}
