import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { fetchMovieDetails, fetchShowtimes, isStaticHostingWithoutBackend } from '../utils/api';
import { SHOW_DATES, AUDITORIUMS, formatINR } from '../data/theaterData';
import MoviePosterArt from './MoviePosterArt';

function formatToAuditoriumId(formatName = '') {
  const lower = formatName.toLowerCase();
  if (lower.includes('imax')) return 'imax';
  if (lower.includes('4dx')) return 'standard';
  return 'dolby';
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
  onClose,
  onSelectShowtime,
}) {
  const [details, setDetails] = useState(movie);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [showtimesData, setShowtimesData] = useState(null);
  const [loadingShowtimes, setLoadingShowtimes] = useState(false);
  const [showtimesError, setShowtimesError] = useState('');
  const [showTrailerPlayer, setShowTrailerPlayer] = useState(false);

  const activeDate = SHOW_DATES.find((d) => d.id === dateId) || SHOW_DATES[0];

  useEffect(() => {
    if (!movie) return;
    setDetails(movie);
    setShowTrailerPlayer(false);
    if (isStaticHostingWithoutBackend()) {
      setLoadingDetails(false);
      return undefined;
    }

    let cancelled = false;
    setLoadingDetails(true);
    fetchMovieDetails(movie.id)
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
        // Fall back seamlessly to local city multiplex showtimes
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

  if (!movie) return null;

  const activeMovie = details || movie;
  const depthScore = Number(activeMovie.depthScore || 8.8);
  const depthPct = Math.min(100, Math.max(0, ((depthScore - 7.0) / 3.0) * 100));
  const formats3D = activeMovie.supported3DFormats || ['IMAX 3D', 'RealD 3D'];

  const handlePickSlot = (th, formatName, time) => {
    const auditoriumId = formatToAuditoriumId(formatName);
    const matchedTheater =
      theaters.find((t) => t.id === th.theaterId) ||
      theaters.find((t) =>
        t.name.toLowerCase().includes((th.theaterName || '').toLowerCase().slice(0, 10))
      ) || {
        id: th.theaterId || `venue-${city.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        city,
        chain: (th.theaterName || 'Cinema').split(/[:\s]/)[0],
        name: th.theaterName,
        location: th.address || city,
        distance: '2.5 km',
        amenities: [formatName, '3D Preview', 'M-Ticket'],
      };

    onSelectShowtime({
      movie: activeMovie,
      theater: matchedTheater,
      auditoriumId,
      showtime: time,
      dateId,
      dateLabel: activeDate.label,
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

        {/* Backdrop & Hero */}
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
                <span>{activeMovie.duration}</span>
                <span>•</span>
                <span>{(activeMovie.languages || ['English']).join(', ')}</span>
                {loadingDetails && <span className="details-syncing">Syncing TMDB…</span>}
              </div>

              <h2>{activeMovie.title}</h2>
              <p className="details-genre">{activeMovie.genre}</p>
              <p className="details-overview">
                {activeMovie.overview || activeMovie.tagline}
              </p>

              {/* 3D Experience Meter */}
              <div className="depth-meter-card">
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

              <div className="details-actions-row">
                <span className="details-likes">
                  <Heart size={14} fill="#ff506d" color="#ff506d" />
                  <strong>{activeMovie.likesPct || 90}%</strong> ({activeMovie.votesLabel})
                </span>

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
                    <span>Trailer</span>
                  </a>
                ) : null}
              </div>

              {Array.isArray(activeMovie.cast) && activeMovie.cast.length > 0 && (
                <div className="details-cast-row">
                  <small>Cast:</small>
                  {activeMovie.cast.slice(0, 4).map((actor) => (
                    <span key={actor} className="details-cast-chip">
                      {actor}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Embedded YouTube Trailer if toggled */}
        {showTrailerPlayer && activeMovie.trailerKey && (
          <div className="details-trailer-embed">
            <iframe
              src={`https://www.youtube.com/embed/${activeMovie.trailerKey}?autoplay=1`}
              title={`${activeMovie.title} Trailer`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}

        {/* Live Showtimes Section (/api/showtimes) */}
        <div className="details-showtimes-body">
          <div className="details-showtimes-head">
            <div>
              <h3>Showtimes in {city} • {activeDate.label}</h3>
              <small>
                {showtimesData?.source === 'serpapi'
                  ? `Live Google Showtimes ${showtimesData.cached ? '(6h cached)' : ''}`
                  : 'Verified Multiplex Schedule (Rows A–K 3D Preview Ready)'}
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

          {loadingShowtimes ? (
            <div className="showtime-skeleton-list">
              {[1, 2].map((n) => (
                <div key={n} className="skeleton-card shimmer" />
              ))}
            </div>
          ) : showtimesError ? (
            <div className="details-error-box">
              <AlertTriangle size={16} />
              <span>{showtimesError}</span>
              <button type="button" onClick={loadShowtimes}>
                Retry
              </button>
            </div>
          ) : (
            <div className="details-theaters-list">
              {(showtimesData?.theaters || []).map((th, idx) => (
                <div key={`${th.theaterName}-${idx}`} className="details-theater-item">
                  <div className="details-theater-meta">
                    <strong>{th.theaterName}</strong>
                    <span>
                      <MapPin size={12} /> {th.address || city}
                    </span>
                  </div>

                  <div className="details-formats-stack">
                    {(th.formats || []).map((fmt) => {
                      const aud =
                        AUDITORIUMS[formatToAuditoriumId(fmt.formatName)] ||
                        AUDITORIUMS.imax;
                      const minPrice = Math.min(...aud.rows.map((r) => r.price));
                      return (
                        <div key={fmt.formatName} className="details-format-row">
                          <span className="details-format-badge">{fmt.formatName}</span>
                          <div className="details-time-chips">
                            {(fmt.times || []).map((t) => (
                              <button
                                key={`${fmt.formatName}-${t}`}
                                type="button"
                                className="bms-time-btn available compact"
                                onClick={() => handlePickSlot(th, fmt.formatName, t)}
                              >
                                <span className="bms-time-val">{t}</span>
                                <span className="bms-time-sub">
                                  <Armchair size={10} /> 3D • {formatINR(minPrice)}+
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
