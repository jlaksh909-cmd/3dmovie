import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Play,
  Heart,
  Sparkles,
  MapPin,
  Clock,
  Armchair,
  RefreshCw,
  AlertTriangle,
  ExternalLink,
  Layers,
  Calendar,
  Users,
  ArrowRight,
  Film,
} from 'lucide-react';
import { fetchMovieDetails, fetchShowtimes, isStaticHostingWithoutBackend } from '../utils/api';
import {
  SHOW_DATES,
  AUDITORIUMS,
  buildAuditoriumSeats,
  formatINR,
} from '../data/theaterData';
import MoviePosterArt from './MoviePosterArt';

function formatToAuditoriumId(formatName = '') {
  const lower = formatName.toLowerCase();
  if (lower.includes('imax')) return 'imax';
  if (lower.includes('4dx')) return 'standard';
  return 'dolby';
}

function normalizeShowtimeLabel(t = '') {
  const m = String(t).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return String(t).trim();
  const hh = Number(m[1]);
  const mm = m[2];
  const ap = (m[3] || '').toUpperCase();
  return ap ? `${hh}:${mm} ${ap}` : `${hh}:${mm}`;
}

function parseTimeMinutes(t = '') {
  const m = String(t).trim().match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return 9999;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && hh !== 12) hh += 12;
  if (ap === 'AM' && hh === 12) hh = 0;
  // Post-midnight cinema screenings (12:00 AM - 3:59 AM) belong to the night of the selected schedule day
  if (ap === 'AM' && hh < 4) hh += 24;
  return hh * 60 + mm;
}

function getNowIstMinutes() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).formatToParts(new Date());
    const hh = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const mm = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    return hh < 4 ? (hh + 24) * 60 + mm : hh * 60 + mm;
  } catch {
    return 0;
  }
}

const TIME_WINDOWS = [
  { id: 'all', label: 'All Shows' },
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'night', label: 'Night' },
];

function getTimeWindowId(mins) {
  if (mins >= 9999) return 'evening';
  if (mins < 720) return 'morning';
  if (mins < 960) return 'afternoon';
  if (mins < 1200) return 'evening';
  return 'night';
}

function buildFallbackCityShowtimes(movie, theaters = [], city = 'Mumbai', dateLabel = 'Today') {
  const cityTheaters = theaters.filter(
    (t) => String(t.city || '').toLowerCase() === String(city || '').toLowerCase()
  );
  const chosenTheaters = cityTheaters.length > 0 ? cityTheaters : theaters.slice(0, 6);
  const screenings = Array.isArray(movie?.screenings) ? movie.screenings : [];
  const defaultTimes = movie?.showtimes || ['4:30 PM', '7:30 PM', '10:30 PM'];

  return {
    ok: true,
    source: 'catalog',
    cached: false,
    date: dateLabel,
    theaters: chosenTheaters.map((t, idx) => {
      const scr = screenings.find((s) => s.theaterId === t.id);
      const times = scr?.times?.length ? scr.times : defaultTimes;
      const primaryFormat =
        scr?.auditoriumId === 'imax'
          ? 'IMAX 3D'
          : scr?.auditoriumId === 'dolby'
            ? 'RealD 3D'
            : movie?.format || (idx % 2 === 0 ? 'IMAX 3D' : 'RealD 3D');

      return {
        theaterId: t.id,
        theaterName: t.name,
        address: t.location || city,
        date: dateLabel,
        formats: [
          { formatName: primaryFormat, times },
          ...(primaryFormat !== 'RealD 3D'
            ? [{ formatName: 'RealD 3D', times: ['2:15 PM', '6:45 PM', '10:00 PM'] }]
            : [{ formatName: '4DX', times: ['5:00 PM', '8:45 PM'] }]),
        ],
      };
    }),
  };
}

export default function MovieDetailsModal({
  movie,
  city,
  dateId,
  theaters,
  bookedSeatIdsByShow = {},
  onClose,
  onSelectShowtime,
}) {
  const [details, setDetails] = useState(movie);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [showtimesData, setShowtimesData] = useState(null);
  const [loadingShowtimes, setLoadingShowtimes] = useState(false);
  const [showtimesError, setShowtimesError] = useState('');
  const [showTrailerPlayer, setShowTrailerPlayer] = useState(false);

  const [selectedDateId, setSelectedDateId] = useState(dateId || SHOW_DATES[0].id);
  const [selectedTime, setSelectedTime] = useState(null);
  const [selectedTheaterKey, setSelectedTheaterKey] = useState(null);
  const [selectedWindow, setSelectedWindow] = useState(null);
  const [timeFilterWindow, setTimeFilterWindow] = useState('all');
  const [cardTimeOverrides, setCardTimeOverrides] = useState({});
  const [seatCount, setSeatCount] = useState(2);

  const revealedContentRef = useRef(null);

  const activeDate = SHOW_DATES.find((d) => d.id === selectedDateId) || SHOW_DATES[0];

  useEffect(() => {
    if (!movie) return;
    setDetails(movie);
    setShowTrailerPlayer(false);
    setSelectedDateId(dateId || SHOW_DATES[0].id);
    setSelectedTime(null);
    setSelectedTheaterKey(null);
    setSelectedWindow(null);
    setTimeFilterWindow('all');
    setCardTimeOverrides({});
    setSeatCount(2);

    if (isStaticHostingWithoutBackend()) {
      setLoadingDetails(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingDetails(true);
    fetchMovieDetails(movie.id, city)
      .then((res) => {
        if (!cancelled && res?.ok && res.movie) {
          setDetails(res.movie);
        }
      })
      .catch(() => {
        // Keep base movie object smoothly
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });

    return () => {
      cancelled = true;
    };
  }, [movie?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadShowtimes = React.useCallback(() => {
    if (!movie) return;
    if (isStaticHostingWithoutBackend()) {
      setShowtimesError('');
      setLoadingShowtimes(false);
      setShowtimesData(
        buildFallbackCityShowtimes(movie, theaters, city, activeDate.label)
      );
      return;
    }

    setLoadingShowtimes(true);
    setShowtimesError('');
    fetchShowtimes({
      movieTitle: movie.title,
      location: city,
      date: activeDate.label,
    })
      .then((res) => {
        if (!res?.ok) throw new Error(res?.error || 'Failed to fetch showtimes');
        setShowtimesData(res);
      })
      .catch(() => {
        setShowtimesData(
          buildFallbackCityShowtimes(movie, theaters, city, activeDate.label)
        );
      })
      .finally(() => {
        setLoadingShowtimes(false);
      });
  }, [movie, theaters, city, activeDate.label]);

  useEffect(() => {
    loadShowtimes();
  }, [loadShowtimes]);

  const theaterList = showtimesData?.theaters || [];
  const isTodaySelected = selectedDateId === 'today';
  const nowIstMins = isTodaySelected ? getNowIstMinutes() : -1;
  const isUpcomingSlot = React.useCallback(
    (timeStr) => !isTodaySelected || parseTimeMinutes(timeStr) >= nowIstMins - 10,
    [isTodaySelected, nowIstMins]
  );

  // Unique chronological upcoming showtimes available across city theaters
  const { availableTimes, totalTimesCount } = useMemo(() => {
    const allMap = new Map();
    const upcomingMap = new Map();
    theaterList.forEach((th) => {
      (th.formats || []).forEach((fmt) => {
        (fmt.times || []).forEach((t) => {
          const norm = normalizeShowtimeLabel(t);
          if (!norm) return;
          allMap.set(norm, norm);
          if (isUpcomingSlot(norm)) {
            upcomingMap.set(norm, norm);
          }
        });
      });
    });
    const sortedUpcoming = Array.from(upcomingMap.values()).sort(
      (a, b) => parseTimeMinutes(a) - parseTimeMinutes(b)
    );
    return {
      availableTimes: sortedUpcoming,
      totalTimesCount: allMap.size,
    };
  }, [theaterList, isUpcomingSlot]);

  const availableWindowIds = useMemo(() => {
    const winSet = new Set(['all']);
    availableTimes.forEach((t) => {
      winSet.add(getTimeWindowId(parseTimeMinutes(t)));
    });
    return TIME_WINDOWS.filter((w) => winSet.has(w.id));
  }, [availableTimes]);

  // Theater-grouped upcoming showtime rows so users always see WHICH theater has WHICH times
  const theaterScheduleRows = useMemo(() => {
    const rows = [];
    theaterList.forEach((th, idx) => {
      const cleanName = (th.theaterName || '').trim().toLowerCase();
      const matchedTheater =
        theaters.find((t) => t.id === th.theaterId) ||
        theaters.find((t) => cleanName && t.name.trim().toLowerCase() === cleanName) || {
          id: th.theaterId || `venue-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          city,
          chain: (th.theaterName || 'Cinema').split(/[:\s]/)[0],
          name: th.theaterName,
          location: th.address || city,
          distance: '2.5 km',
          amenities: ['3D Preview', 'M-Ticket'],
        };

      (th.formats || []).forEach((fmt, fmtIdx) => {
        const allUpcoming = Array.from(
          new Set((fmt.times || []).map((t) => normalizeShowtimeLabel(t)).filter(Boolean))
        )
          .filter((t) => isUpcomingSlot(t))
          .sort((a, b) => parseTimeMinutes(a) - parseTimeMinutes(b));

        const filteredTimes =
          timeFilterWindow === 'all'
            ? allUpcoming
            : allUpcoming.filter((t) => getTimeWindowId(parseTimeMinutes(t)) === timeFilterWindow);

        if (filteredTimes.length === 0) return;

        rows.push({
          key: `${matchedTheater.id}-${fmt.formatName}-${idx}-${fmtIdx}`,
          theater: matchedTheater,
          theaterName: th.theaterName || matchedTheater.name,
          address: th.address || matchedTheater.location || city,
          formatName: fmt.formatName || '3D Digital',
          times: filteredTimes,
        });
      });
    });
    return rows;
  }, [theaterList, theaters, city, isUpcomingSlot, timeFilterWindow]);

  const selectedTheaterRow = useMemo(
    () => theaterScheduleRows.find((r) => r.key === selectedTheaterKey) || null,
    [theaterScheduleRows, selectedTheaterKey]
  );

  const hasPickedSchedule = Boolean(selectedTime || selectedWindow);

  // Available theater + format slots matching the selected date, upcoming time/window, and requested seatCount
  const matchingTheatersForSlot = useMemo(() => {
    if (!hasPickedSchedule || !movie) return [];
    const results = [];
    const targetMins = selectedTime ? parseTimeMinutes(selectedTime) : null;
    const targetWin = selectedWindow || (targetMins !== null ? getTimeWindowId(targetMins) : 'all');

    theaterList.forEach((th, idx) => {
      const cleanName = (th.theaterName || '').trim().toLowerCase();
      const matchedTheater =
        theaters.find((t) => t.id === th.theaterId) ||
        theaters.find((t) => cleanName && t.name.trim().toLowerCase() === cleanName) || {
          id: th.theaterId || `venue-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          city,
          chain: (th.theaterName || 'Cinema').split(/[:\s]/)[0],
          name: th.theaterName,
          location: th.address || city,
          distance: '2.5 km',
          amenities: ['3D Preview', 'M-Ticket'],
        };

      (th.formats || []).forEach((fmt, fmtIdx) => {
        const fmtTimes = Array.from(
          new Set((fmt.times || []).map((t) => normalizeShowtimeLabel(t)).filter(Boolean))
        )
          .filter((t) => isUpcomingSlot(t))
          .sort((a, b) => parseTimeMinutes(a) - parseTimeMinutes(b));
        if (fmtTimes.length === 0) return;

        const cardKey = `${matchedTheater.id}-${fmt.formatName}-${idx}-${fmtIdx}`;
        let slotTimes = fmtTimes;
        let isExactMatch = false;
        let matchRank = 0;
        let defaultTime = fmtTimes[0];

        if (selectedWindow && selectedWindow !== 'all') {
          const inWin = fmtTimes.filter((t) => getTimeWindowId(parseTimeMinutes(t)) === selectedWindow);
          if (inWin.length === 0) return;
          slotTimes = inWin;
          defaultTime = inWin[0];
          isExactMatch = true;
        } else if (selectedTime && targetMins !== null) {
          const exactTime = fmtTimes.find((t) => parseTimeMinutes(t) === targetMins);
          const sortedByCloseness = [...fmtTimes].sort(
            (a, b) => Math.abs(parseTimeMinutes(a) - targetMins) - Math.abs(parseTimeMinutes(b) - targetMins)
          );
          const nearestTime = sortedByCloseness[0];
          const minDiff = Math.abs(parseTimeMinutes(nearestTime) - targetMins);
          const sameWindowTimes = fmtTimes.filter(
            (t) => getTimeWindowId(parseTimeMinutes(t)) === targetWin
          );

          if (exactTime) {
            isExactMatch = true;
            matchRank = cardKey === selectedTheaterKey ? -1 : 0;
            defaultTime = exactTime;
            slotTimes = [exactTime, ...fmtTimes.filter((t) => t !== exactTime)].slice(0, 4);
          } else if (minDiff <= 180 || sameWindowTimes.length > 0) {
            matchRank = 1 + Math.round(minDiff / 30);
            defaultTime = nearestTime;
            slotTimes = sortedByCloseness.slice(0, 4).sort(
              (a, b) => parseTimeMinutes(a) - parseTimeMinutes(b)
            );
          } else {
            matchRank = 20 + Math.round(minDiff / 60);
            defaultTime = nearestTime;
            slotTimes = sortedByCloseness.slice(0, 3).sort(
              (a, b) => parseTimeMinutes(a) - parseTimeMinutes(b)
            );
          }
        } else {
          slotTimes = fmtTimes.slice(0, 4);
        }

        const chosenTime =
          cardTimeOverrides[cardKey] && slotTimes.includes(cardTimeOverrides[cardKey])
            ? cardTimeOverrides[cardKey]
            : defaultTime;

        const auditoriumId = formatToAuditoriumId(fmt.formatName);
        const auditorium = AUDITORIUMS[auditoriumId] || AUDITORIUMS.imax;
        const baseSeats = buildAuditoriumSeats(
          auditorium.id,
          movie.id,
          chosenTime,
          matchedTheater.id,
          selectedDateId
        );
        const showKey = `${matchedTheater.id}-${selectedDateId}-${movie.id}-${chosenTime}`;
        const bookedSet = bookedSeatIdsByShow[showKey] || new Set();
        const availableSeatsCount = baseSeats.filter(
          (s) => !s.isOccupied && !bookedSet.has(s.id)
        ).length;
        const minPrice = Math.min(...auditorium.rows.map((r) => r.price));

        if (availableSeatsCount >= seatCount) {
          results.push({
            key: cardKey,
            isUserSelectedTheater: cardKey === selectedTheaterKey,
            theater: matchedTheater,
            theaterName: th.theaterName || matchedTheater.name,
            address: th.address || matchedTheater.location || city,
            formatName: fmt.formatName,
            auditoriumId,
            auditoriumName: auditorium.name,
            availableSeatsCount,
            minPrice,
            slotTimes,
            chosenTime,
            isExactMatch,
            matchRank,
          });
        }
      });
    });

    return results.sort((a, b) => a.matchRank - b.matchRank);
  }, [
    hasPickedSchedule,
    selectedTime,
    selectedTheaterKey,
    selectedWindow,
    movie,
    theaterList,
    theaters,
    city,
    selectedDateId,
    bookedSeatIdsByShow,
    seatCount,
    cardTimeOverrides,
    isUpcomingSlot,
  ]);

  if (!movie) return null;

  const activeMovie = details || movie;
  const depthScore = Number(activeMovie.depthScore || 8.8);
  const depthPct = Math.min(100, Math.max(0, ((depthScore - 7.0) / 3.0) * 100));
  const formats3D = activeMovie.supported3DFormats || ['IMAX 3D', 'RealD 3D'];

  const handlePickTheaterSlot = (row, time) => {
    setSelectedTheaterKey(row.key);
    setSelectedTime(time);
    setSelectedWindow(null);
    setCardTimeOverrides({ [row.key]: time });
    window.setTimeout(() => {
      revealedContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleFilterWindow = (winId) => {
    setTimeFilterWindow(winId);
    setSelectedWindow(winId);
    setSelectedTime(null);
    setSelectedTheaterKey(null);
    setCardTimeOverrides({});
  };

  const handleSelectTheater = (item, timeOverride = null) => {
    onSelectShowtime({
      movie: activeMovie,
      theater: item.theater,
      auditoriumId: item.auditoriumId,
      showtime: timeOverride || item.chosenTime || selectedTime || '7:00 PM',
      dateId: selectedDateId,
      dateLabel: activeDate.label,
      seatCount,
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        className="movie-details-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="modal-close details-close"
          onClick={onClose}
          aria-label="Close movie details"
        >
          <X size={18} />
        </button>

        {/* Compact Movie Header + Theaters Where Available */}
        <div
          className="details-hero"
          style={{
            backgroundImage: activeMovie.backdropUrl
              ? `linear-gradient(180deg, rgba(12,14,21,0.35) 0%, #11131b 100%), url(${activeMovie.backdropUrl})`
              : activeMovie.posterGradient,
          }}
        >
          <div className="details-hero-inner">
            <div className="details-poster-box">
              <MoviePosterArt movie={activeMovie} />
            </div>

            <div className="details-hero-copy">
              <div className="details-badge-row">
                <span className="details-cert">{activeMovie.rating}</span>
                <span>{formats3D.join(' • ')}</span>
                {loadingDetails && <span className="details-syncing">Syncing TMDB…</span>}
              </div>

              <h2>{activeMovie.title}</h2>
              <p className="details-genre">{activeMovie.genre}</p>

              {/* Show which theaters in the city are playing this movie right away */}
              <div className="details-theaters-preview">
                <span className="details-preview-label">
                  <MapPin size={12} /> Available at theaters in {city}:
                </span>
                {loadingShowtimes ? (
                  <small className="details-syncing">Checking cinemas…</small>
                ) : (
                  <div className="details-theater-chips">
                    {theaterScheduleRows.slice(0, 8).map((row) => (
                      <span key={row.key} className="details-theater-chip">
                        {row.theaterName} · {row.times.slice(0, 2).join(', ')}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Step 1: Date & Time Selection */}
        <div className="details-showtimes-body">
          <div className="details-step-section">
            <div className="details-showtimes-head">
              <div>
                <h3>
                  <Calendar size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
                  Select Date &amp; Showtime
                </h3>
                <small>
                  {showtimesData?.source === 'serpapi'
                    ? `Live Google Showtimes • ${showtimesData.canonicalLocation || city}${isTodaySelected ? ` (${availableTimes.length} upcoming today)` : ''}`
                    : `Estimated schedule in ${city}`}
                </small>
              </div>

              <button
                type="button"
                className="details-refresh-btn"
                onClick={loadShowtimes}
                disabled={loadingShowtimes}
              >
                <RefreshCw size={13} className={loadingShowtimes ? 'spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            <div className="bms-date-strip details-date-strip">
              {SHOW_DATES.map((d) => {
                const parts = d.sub.split(' ');
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`bms-date-tile ${selectedDateId === d.id ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedDateId(d.id);
                      setSelectedTime(null);
                      setSelectedTheaterKey(null);
                      setSelectedWindow(null);
                      setTimeFilterWindow('all');
                      setCardTimeOverrides({});
                    }}
                  >
                    <small>{d.label.split(',')[0]}</small>
                    <strong>{parts[0] || d.sub}</strong>
                    <span>{parts[1] || ''}</span>
                  </button>
                );
              })}
            </div>

            {loadingShowtimes ? (
              <div className="showtime-skeleton-list">
                <div className="skeleton-card shimmer" />
              </div>
            ) : showtimesError ? (
              <div className="details-error-box">
                <AlertTriangle size={16} />
                <span>{showtimesError}</span>
                <button type="button" onClick={loadShowtimes}>
                  Retry
                </button>
              </div>
            ) : availableTimes.length === 0 ? (
              <div className="details-locked-prompt" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <span>
                  {totalTimesCount > 0 && isTodaySelected
                    ? `All today’s shows in ${city} have already started. Check Tomorrow (${SHOW_DATES[1]?.sub}) for upcoming live slots.`
                    : `No live showtimes found in ${city} for ${activeDate.label}.`}
                  {showtimesData?.availableDates?.length > 0 && (
                    <> Next live dates: {showtimesData.availableDates.map((d) => `${d.day}${d.date ? ` (${d.date})` : ''}`).join(', ')}.</>
                  )}
                </span>
                <button
                  type="button"
                  className="details-window-pill active"
                  onClick={() => {
                    const nextId = selectedDateId === 'today' ? 'tomorrow' : 'weekend';
                    setSelectedDateId(nextId);
                    setSelectedTime(null);
                    setSelectedWindow(null);
                  }}
                >
                  View {selectedDateId === 'today' ? `Tomorrow (${SHOW_DATES[1]?.sub})` : SHOW_DATES[2]?.label} Shows →
                </button>
              </div>
            ) : (
              <>
                <div className="details-window-pills">
                  {availableWindowIds.map((win) => (
                    <button
                      key={win.id}
                      type="button"
                      className={`details-window-pill ${timeFilterWindow === win.id ? 'active' : ''}`}
                      onClick={() => handleFilterWindow(win.id)}
                    >
                      {win.label}
                    </button>
                  ))}
                </div>
                <div className="details-schedule-theaters">
                  {theaterScheduleRows.map((row) => (
                    <div
                      key={row.key}
                      className={`details-schedule-theater-row ${selectedTheaterKey === row.key ? 'active' : ''}`}
                    >
                      <div className="details-schedule-theater-info">
                        <div className="details-theater-title-row">
                          <strong>{row.theaterName}</strong>
                          <span className="details-format-badge">{row.formatName}</span>
                        </div>
                        <small>
                          <MapPin size={11} /> {row.address}
                        </small>
                      </div>
                      <div className="details-schedule-times">
                        {row.times.map((time) => (
                          <button
                            key={time}
                            type="button"
                            className={`details-time-chip ${
                              selectedTheaterKey === row.key && selectedTime === time ? 'active' : ''
                            }`}
                            onClick={() => handlePickTheaterSlot(row, time)}
                          >
                            <Clock size={12} />
                            <span>{time}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {!hasPickedSchedule ? (
            <div className="details-locked-prompt">
              <Film size={16} />
              <span>
                Click any theater’s <b>showtime</b> above to reveal cast members, movie details, seat count, and confirm your cinema.
              </span>
            </div>
          ) : (
            <div ref={revealedContentRef} className="details-revealed-flow">
              {/* Step 2: Cast Members & All Movie Info */}
              <section className="details-step-section details-info-card">
                <div className="details-info-meta-bar">
                  <span className="details-likes">
                    <Heart size={14} fill="#ff506d" color="#ff506d" />
                    <strong>{activeMovie.likesPct || 90}%</strong> ({activeMovie.votesLabel})
                  </span>
                  <span>•</span>
                  <span>{activeMovie.duration}</span>
                  <span>•</span>
                  <span>{(activeMovie.languages || ['English']).join(', ')}</span>
                </div>

                <p className="details-overview">
                  {activeMovie.overview || activeMovie.tagline}
                </p>

                {Array.isArray(activeMovie.cast) && activeMovie.cast.length > 0 && (
                  <div className="details-cast-row">
                    <small>Cast Members:</small>
                    {activeMovie.cast.map((actor) => (
                      <span key={actor} className="details-cast-chip">
                        {actor}
                      </span>
                    ))}
                  </div>
                )}

                <div className="depth-meter-card" style={{ marginTop: 12 }}>
                  <div className="depth-meter-head">
                    <span className="depth-meter-label">
                      <Sparkles size={14} className="gold-text" />
                      <span>3D Experience Meter</span>
                    </span>
                    <strong className="depth-score-val">{depthScore.toFixed(1)} / 10</strong>
                  </div>
                  <div className="depth-meter-bar-track">
                    <div
                      className="depth-meter-bar-fill"
                      style={{ width: `${depthPct}%` }}
                    />
                  </div>
                  <div className="depth-formats-row">
                    {formats3D.map((fmt) => (
                      <span key={fmt} className="depth-format-chip">
                        <Layers size={11} />
                        {fmt}
                      </span>
                    ))}
                    <span className="depth-hint">
                      Best 3D Zone: Rows F–I Center
                    </span>
                  </div>
                </div>

                <div className="details-actions-row" style={{ marginTop: 12, marginBottom: 0 }}>
                  {activeMovie.trailerKey ? (
                    <button
                      type="button"
                      className="details-trailer-btn"
                      onClick={() => setShowTrailerPlayer((v) => !v)}
                    >
                      <Play size={14} />
                      <span>{showTrailerPlayer ? 'Hide Trailer' : 'Watch Official Trailer'}</span>
                    </button>
                  ) : activeMovie.trailerUrl ? (
                    <a
                      href={activeMovie.trailerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="details-trailer-btn"
                    >
                      <ExternalLink size={14} />
                      <span>Watch Trailer</span>
                    </a>
                  ) : null}
                </div>

                {showTrailerPlayer && activeMovie.trailerKey && (
                  <div className="details-trailer-embed" style={{ marginTop: 12 }}>
                    <iframe
                      src={`https://www.youtube.com/embed/${activeMovie.trailerKey}?autoplay=1`}
                      title={`${activeMovie.title} Trailer`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                )}
              </section>

              {/* Step 3: How Many Seats? */}
              <section className="details-step-section details-seat-count-card">
                <div className="details-seat-count-head">
                  <div>
                    <h3>
                      <Users size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
                      How Many Seats?
                    </h3>
                    <small>
                      Pick number of tickets for {activeDate.label}
                      {selectedTime ? ` at ${selectedTime}` : ''}
                      {selectedTheaterRow ? ` • ${selectedTheaterRow.theaterName}` : ''}
                    </small>
                  </div>
                  <span className="details-seat-count-badge">{seatCount} {seatCount === 1 ? 'Seat' : 'Seats'}</span>
                </div>

                <div className="details-seat-count-row">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`details-seat-pill ${seatCount === n ? 'active' : ''}`}
                      onClick={() => setSeatCount(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </section>

              {/* Step 4: Available Theaters */}
              <section className="details-step-section">
                <div className="details-showtimes-head">
                  <div>
                    <h3>
                      Available Theaters ({matchingTheatersForSlot.length})
                    </h3>
                    <small>
                      Showing cinemas in {city} for {activeDate.label} •{' '}
                      {selectedTime
                        ? `around ${selectedTime}`
                        : TIME_WINDOWS.find((w) => w.id === selectedWindow)?.label || 'All Shows'}{' '}
                      with {seatCount}+ seats
                    </small>
                  </div>
                </div>

                {matchingTheatersForSlot.length === 0 ? (
                  <div className="details-locked-prompt">
                    No theaters have {seatCount} seats available for this slot. Try choosing All Shows or fewer seats.
                  </div>
                ) : (
                  <div className="details-theaters-list">
                    {matchingTheatersForSlot.map((item) => (
                      <div key={item.key} className="details-theater-cta-card">
                        <div className="details-theater-meta">
                          <div className="details-theater-title-row">
                            <strong>{item.theaterName}</strong>
                            <span className="details-format-badge">{item.formatName}</span>
                            {item.isUserSelectedTheater ? (
                              <span className="details-match-badge exact">Selected Theater</span>
                            ) : selectedTime ? (
                              <span
                                className={`details-match-badge ${item.isExactMatch ? 'exact' : 'nearby'}`}
                              >
                                {item.isExactMatch ? 'Exact Time' : 'Nearby Slot'}
                              </span>
                            ) : null}
                          </div>
                          <span>
                            <MapPin size={12} /> {item.address}
                          </span>
                          <div className="details-theater-times-row">
                            {item.slotTimes.map((t) => (
                              <button
                                key={t}
                                type="button"
                                className={`details-card-time-btn ${item.chosenTime === t ? 'active' : ''}`}
                                onClick={() =>
                                  setCardTimeOverrides((prev) => ({
                                    ...prev,
                                    [item.key]: t,
                                  }))
                                }
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                          <small className="details-avail-meta">
                            <Armchair size={12} /> {item.availableSeatsCount} seats left • from {formatINR(item.minPrice)}
                          </small>
                        </div>

                        <button
                          type="button"
                          className="details-select-theater-btn"
                          onClick={() => handleSelectTheater(item)}
                        >
                          <span>
                            Select {seatCount} {seatCount === 1 ? 'Seat' : 'Seats'} • {item.chosenTime}
                          </span>
                          <ArrowRight size={15} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
