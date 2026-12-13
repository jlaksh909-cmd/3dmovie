import { SEED_MOVIES, SEED_THEATERS } from '../seedData.js';
import { AUDITORIUMS, buildAuditoriumSeats } from '../seatLayout.js';
import { enrichWith3DMetadata } from '../movie3dMeta.js';

function cleanSeatToken(token) {
  const m = String(token || '')
    .toUpperCase()
    .trim()
    .match(/^([A-K])\s*-?\s*0?(\d{1,2})$/);
  if (!m) return null;
  const num = Number(m[2]);
  if (num < 1 || num > 24) return null;
  return `${m[1]}${num}`;
}

export function extractSeatLabels(text) {
  const raw = String(text || '');
  const found = new Set();

  // First check explicit seat lines like "Seats: E7, E8" or "GOLD - F5, F6"
  const explicitMatches = raw.match(
    /(?:seats?|tickets?|executive|standard|classic|silver|recliner|vip|gold|platinum)\s*[:\-]\s*([A-K]\s*-?\s*\d{1,2}(?:[\s,;/&]+[A-K]?\s*-?\s*\d{1,2})*)/gi
  );
  if (explicitMatches) {
    let lastRow = 'E';
    for (const block of explicitMatches) {
      const parts = block.replace(/^[^:\-]+[:\-]\s*/i, '').split(/[\s,;/&]+/);
      for (const part of parts) {
        const cleaned = cleanSeatToken(part);
        if (cleaned) {
          lastRow = cleaned[0];
          found.add(cleaned);
        } else if (/^\d{1,2}$/.test(part.trim()) && lastRow) {
          const num = Number(part.trim());
          if (num >= 1 && num <= 24) found.add(`${lastRow}${num}`);
        }
      }
    }
  }

  // Fallback scan for standalone seat tokens like E7, F10, J-4
  if (found.size === 0) {
    const tokens = raw.match(/\b([A-K]-?\d{1,2})\b/gi) || [];
    for (const tok of tokens) {
      const cleaned = cleanSeatToken(tok);
      if (cleaned) found.add(cleaned);
    }
  }

  return [...found].slice(0, 12);
}

export function parseIcsEvent(icsText) {
  const text = String(icsText || '').replace(/\r\n[ \t]/g, '');
  if (!/BEGIN:VCALENDAR|BEGIN:VEVENT/i.test(text)) return null;

  const getField = (name) => {
    const re = new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'im');
    const m = text.match(re);
    return m ? m[1].replace(/\\n/gi, '\n').replace(/\\,/g, ',').trim() : '';
  };

  const summary = getField('SUMMARY');
  const location = getField('LOCATION');
  const description = getField('DESCRIPTION');
  const dtStart = getField('DTSTART');

  let showtime = '';
  let dateLabel = '';
  const dtMatch = dtStart.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
  if (dtMatch) {
    const d = new Date(
      Number(dtMatch[1]),
      Number(dtMatch[2]) - 1,
      Number(dtMatch[3]),
      Number(dtMatch[4]),
      Number(dtMatch[5])
    );
    if (!Number.isNaN(d.getTime())) {
      showtime = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      dateLabel = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    }
  }

  return {
    movieTitle: summary.replace(/\s*\([^)]*booked[^)]*\)/i, '').trim(),
    theaterName: location,
    description,
    showtime,
    dateLabel,
  };
}

export function parseBookMyShowInput(input = {}) {
  const rawText = String(input.rawText || '').trim();
  const icsParsed = input.icsContent ? parseIcsEvent(input.icsContent) : parseIcsEvent(rawText);
  const combinedText = [rawText, icsParsed?.description || ''].filter(Boolean).join('\n');

  const pickLine = (regex) => {
    const m = combinedText.match(regex);
    return m ? m[1].trim() : '';
  };

  const movieTitle =
    String(input.movieTitle || '').trim() ||
    icsParsed?.movieTitle ||
    pickLine(/(?:movie|film|show|title)\s*[:\-]\s*([^\n\r]+)/i) ||
    (combinedText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(
        (l) =>
          l.length >= 2 &&
          l.length <= 70 &&
          !/^(?:booking|ticket|pvr|inox|cin[eé]polis|amb|seat|date|time|total|rs|inr|₹|audi|screen|dear|hi|your)/i.test(
            l
          )
      ) || '');

  const theaterName =
    String(input.theaterName || '').trim() ||
    icsParsed?.theaterName ||
    pickLine(/(?:cinema|theater|theatre|venue|multiplex)\s*[:\-]\s*([^\n\r]+)/i) ||
    pickLine(/((?:PVR|INOX|Cin[eé]polis|AMB|Miraj|Wave|Carnival)[^\n\r,]{3,65})/i) ||
    'BookMyShow Partner Multiplex';

  const timeMatch = combinedText.match(/\b(1[0-2]|0?[1-9]):([0-5]\d)\s*(AM|PM)\b/i);
  const showtime =
    String(input.showtime || '').trim() ||
    icsParsed?.showtime ||
    (timeMatch ? `${Number(timeMatch[1])}:${timeMatch[2]} ${timeMatch[3].toUpperCase()}` : '7:30 PM');

  const dateMatch = combinedText.match(
    /(?:date\s*[:\-]\s*([^\n\r]+)|(\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[,\s]+\d{1,2}\s+[A-Za-z]{3,9}\b|\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b|\bToday\b|\bTomorrow\b))/i
  );
  const dateLabel =
    String(input.dateLabel || '').trim() ||
    icsParsed?.dateLabel ||
    (dateMatch ? (dateMatch[1] || dateMatch[2] || '').trim() : 'Today');

  const explicitCode =
    String(input.bookingCode || '').trim().toUpperCase().replace(/^#/, '') ||
    pickLine(/(?:booking\s*(?:id|ref|code)|confirmation\s*(?:id|code))\s*[:\-#]*\s*([A-Z0-9]{5,16})/i).toUpperCase();

  const confirmationCode = explicitCode
    ? explicitCode.startsWith('BMS-') || explicitCode.startsWith('CMS-')
      ? explicitCode
      : `BMS-${explicitCode}`
    : `BMS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const seatInputText = Array.isArray(input.seatLabels)
    ? input.seatLabels.join(', ')
    : String(input.seatLabels || '').trim();
  const seatLabels = seatInputText ? extractSeatLabels(`Seats: ${seatInputText}`) : extractSeatLabels(combinedText);

  const amountMatch = combinedText.match(/(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)/i);
  const parsedAmount = Number(input.total || (amountMatch ? amountMatch[1].replace(/,/g, '') : 0)) || 0;

  if (!movieTitle || seatLabels.length === 0) {
    return {
      ok: false,
      error: !movieTitle
        ? 'Could not detect movie title. Please enter the movie name or paste a fuller confirmation snippet.'
        : 'Could not detect seat numbers (e.g., E7, E8). Please include seat labels.',
      partial: {
        movieTitle,
        theaterName,
        showtime,
        dateLabel,
        seatLabels,
        bookingCode: explicitCode,
        total: parsedAmount,
      },
    };
  }

  // Match against known catalog & theater entries for rich 3D metadata and POV navigation
  const matchedMovie =
    SEED_MOVIES.find((m) => m.title.toLowerCase().includes(movieTitle.toLowerCase())) ||
    SEED_MOVIES.find((m) => movieTitle.toLowerCase().includes(m.title.toLowerCase())) ||
    null;

  const matchedTheater =
    SEED_THEATERS.find((t) => theaterName.toLowerCase().includes(t.chain.toLowerCase())) ||
    SEED_THEATERS[0];

  const isImax = /imax/i.test(`${combinedText} ${theaterName}`);
  const isDolby = /dolby|atmos|3d|reald/i.test(`${combinedText} ${theaterName}`);
  const auditoriumId = isImax ? 'imax' : isDolby ? 'dolby' : matchedMovie?.auditoriumId || 'imax';
  const auditorium = AUDITORIUMS[auditoriumId] || AUDITORIUMS.imax;

  const movieObj = enrichWith3DMetadata(
    matchedMovie || {
      id: `bms-${movieTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
      title: movieTitle,
      genre: isImax ? 'Action • IMAX' : 'Feature Film',
      rating: 'UA 13+',
      score: '9.0',
      likesPct: 90,
      votesLabel: 'BookMyShow Import',
      duration: '2h 25m',
      languages: ['Hindi', 'English'],
      format: auditorium.shortFormat || 'IMAX 3D',
      auditoriumId,
      accent: '#3ee6f2',
      posterGradient: 'linear-gradient(135deg, #141823 0%, #1b263b 58%, #0b0d12 100%)',
      screenTheme: 'cosmos',
      tagline: `Imported BookMyShow pass for ${theaterName}`,
      showtimes: [showtime],
    }
  );

  const theaterObj = {
    id: matchedTheater.id,
    name: theaterName,
    location: matchedTheater.location,
    city: matchedTheater.city,
    chain: matchedTheater.chain,
  };

  const fullSeatGrid = buildAuditoriumSeats(auditorium.id, movieObj.id, showtime, theaterObj.id, 'today');
  const seatLookup = new Map(fullSeatGrid.map((s) => [s.id, s]));

  const seats = seatLabels.map((label) => {
    const found = seatLookup.get(label);
    if (found) return { ...found, tierLabel: found.tierLabel || found.tier || 'Standard' };
    return {
      id: label,
      row: label[0],
      col: Number(label.slice(1)),
      tier: 'standard',
      tierLabel: 'Imported Seat',
      price: parsedAmount > 0 ? Math.round(parsedAmount / seatLabels.length) : 320,
    };
  });

  const computedTotal =
    parsedAmount > 0 ? parsedAmount : seats.reduce((sum, s) => sum + Number(s.price || 320), 0);

  const dateId = dateLabel.toLowerCase().includes('tomorrow') ? 'tomorrow' : 'today';
  const showKey = `bms-import-${confirmationCode}`;

  const qrPayload = JSON.stringify({
    v: 1,
    source: 'bookmyshow-import',
    bookingId: confirmationCode,
    movie: movieObj.title,
    theater: theaterObj.name,
    showtime,
    date: dateLabel,
    seats: seats.map((s) => s.id),
  });

  return {
    ok: true,
    booking: {
      bookingId: confirmationCode,
      confirmationCode,
      qrPayload,
      source: 'bookmyshow-import',
      theater: theaterObj,
      auditorium,
      movie: movieObj,
      showtime,
      dateId,
      dateLabel,
      showKey,
      seats,
      total: computedTotal,
      discount: 0,
      promoCode: null,
      paymentMethod: 'BookMyShow Import',
      hasSnacks: false,
      createdAt: Date.now(),
    },
  };
}
