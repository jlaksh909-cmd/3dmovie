import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Ticket,
  LogOut,
  User,
  Database,
  Sparkles,
  Smartphone,
  Utensils,
  Armchair,
  QrCode,
  X,
  LocateFixed,
} from 'lucide-react';
import {
  AUDITORIUMS,
  SHOW_DATES,
  buildAuditoriumSeats,
  formatINR,
} from '../data/theaterData';
import MoviePosterArt from './MoviePosterArt';
import MovieDetailsModal from './MovieDetailsModal';
import InstallAppBanner from './InstallAppBanner';

export default function MoviesPage({
  user,
  onOpenLogin,
  onLogout,
  cities,
  selectedCity,
  onSelectCity,
  locationStatus = { detecting: false, method: null, error: '' },
  onDetectLocation,
  movies,
  moviesLoading = false,
  moviesError = '',
  moviesSource = 'fallback',
  onRetryMovies,
  theaters,
  dbConnected,
  bookedSeatIdsByShow,
  onSelectScreening,
  ticketCount = 0,
  onOpenMyTickets,
  onOpenVerify,
  onOpenAdmin,
}) {
  const [selectedDateId, setSelectedDateId] = useState(SHOW_DATES[0].id);
  const [selectedMovieFilter, setSelectedMovieFilter] = useState('all');
  const [selectedTheaterId, setSelectedTheaterId] = useState('all');
  const [selectedFormat, setSelectedFormat] = useState('all');
  const [selected3DFilter, setSelected3DFilter] = useState('all');
  const [detailMovie, setDetailMovie] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [customCityInput, setCustomCityInput] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);
  const showtimesRef = useRef(null);

  const heroSlides = useMemo(() => {
    const gradients = [
      'linear-gradient(120deg, #1b2838 0%, #0f172a 52%, #0b0d12 100%)',
      'linear-gradient(120deg, #0b2447 0%, #19376d 52%, #071327 100%)',
      'linear-gradient(120deg, #3b1c32 0%, #1d1128 52%, #0b0d12 100%)',
    ];
    const topMovies = (movies || []).slice(0, 3);
    if (topMovies.length > 0) {
      return topMovies.map((m, idx) => ({
        id: m.id,
        kicker: `NOW SHOWING • ${m.format || 'IMAX 3D'} • 360° SEAT POV`,
        title: m.title,
        subtitle: m.tagline || `Preview your exact viewing angle in ${selectedCity} before booking`,
        cta: idx === 0 ? 'Preview 3D Seats' : idx === 1 ? 'Explore IMAX Hall' : 'Book Showtime',
        gradient: m.posterGradient || gradients[idx % gradients.length],
        movieId: m.id,
      }));
    }
    return [
      {
        id: 'ramayana-2026',
        kicker: 'NOW SHOWING • IMAX 3D PREVIEW',
        title: 'Ramayana: Rise Of A Legend',
        subtitle: `Experience every frame in 3D before you book in ${selectedCity}`,
        cta: 'Preview 3D Seats',
        gradient: gradients[0],
        movieId: 'ramayana-2026',
      },
    ];
  }, [movies, selectedCity]);

  useEffect(() => {
    const id = setInterval(() => {
      setActiveSlide((s) => (s + 1) % heroSlides.length);
    }, 5500);
    return () => clearInterval(id);
  }, [heroSlides.length]);

  const cityTheaters = useMemo(
    () =>
      theaters.filter(
        (t) => String(t.city || '').toLowerCase() === String(selectedCity || '').toLowerCase()
      ),
    [theaters, selectedCity]
  );
  const cityTheaterIds = useMemo(
    () => new Set(cityTheaters.map((t) => t.id)),
    [cityTheaters]
  );

  const handleChangeCity = (city) => {
    const clean = String(city || '').trim();
    if (!clean) return;
    onSelectCity(clean);
    setSelectedTheaterId('all');
    setCustomCityInput('');
    setCityPickerOpen(false);
  };

  const getShowAvailability = (theaterId, auditoriumId, movieId, time) => {
    const base = buildAuditoriumSeats(
      auditoriumId,
      movieId,
      time,
      theaterId,
      selectedDateId
    );
    const showKey = `${theaterId}-${selectedDateId}-${movieId}-${time}`;
    const extraBooked = bookedSeatIdsByShow[showKey] || new Set();
    const availableCount = base.filter(
      (s) => !s.isOccupied && !extraBooked.has(s.id)
    ).length;
    const minPrice = Math.min(...base.map((s) => s.price));
    return { availableCount, minPrice };
  };

  const query = searchQuery.trim().toLowerCase();

  // Filtered Recommended Movies for top poster grid (supports 3D Format Filter Pills)
  const visibleMovies = useMemo(() => {
    const hasMappedScreening = movies.some((m) =>
      (m.screenings || []).some((s) => cityTheaterIds.has(s.theaterId))
    );
    return movies.filter((m) => {
      const playsInCity =
        !hasMappedScreening ||
        (m.screenings || []).length === 0 ||
        (m.screenings || []).some((s) => cityTheaterIds.has(s.theaterId));
      if (!playsInCity) return false;
      if (
        selected3DFilter !== 'all' &&
        !(m.supported3DFormats || []).includes(selected3DFilter)
      ) {
        return false;
      }
      if (query) {
        return (
          m.title.toLowerCase().includes(query) ||
          m.genre.toLowerCase().includes(query) ||
          (m.languages || []).some((l) => l.toLowerCase().includes(query))
        );
      }
      return true;
    });
  }, [movies, cityTheaterIds, selected3DFilter, query]);

  // Filtered Showtimes by Theater (BookMyShow theater rows — includes ALL city theaters)
  const theaterScheduleList = useMemo(() => {
    return cityTheaters
      .filter((t) => selectedTheaterId === 'all' || t.id === selectedTheaterId)
      .map((theater, tIdx) => {
        const items = [];
        const hasExplicitImax = (theater.amenities || []).some((a) => /imax|pcx/i.test(a));
        const hasExplicit4dx = (theater.amenities || []).some((a) => /4dx/i.test(a));
        const defaultAudiForTheater = hasExplicitImax ? 'imax' : hasExplicit4dx ? 'standard' : 'dolby';

        movies.forEach((movie) => {
          if (selectedMovieFilter !== 'all' && movie.id !== selectedMovieFilter) {
            return;
          }
          if (
            selected3DFilter !== 'all' &&
            !(movie.supported3DFormats || []).includes(selected3DFilter)
          ) {
            return;
          }

          const matchingScreenings = (movie.screenings || []).filter(
            (scr) => scr.theaterId === theater.id
          );
          const effectiveScreenings =
            matchingScreenings.length > 0
              ? matchingScreenings
              : [
                  {
                    theaterId: theater.id,
                    auditoriumId:
                      tIdx % 2 === 0 ? movie.auditoriumId || defaultAudiForTheater : defaultAudiForTheater,
                    language: movie.languages?.[0] || 'Hindi / English',
                    times: movie.showtimes || ['4:30 PM', '7:30 PM', '10:30 PM'],
                  },
                ];

          effectiveScreenings.forEach((scr) => {
            const auditorium = AUDITORIUMS[scr.auditoriumId] || AUDITORIUMS.imax;
            if (
              selectedFormat !== 'all' &&
              auditorium.shortFormat !== selectedFormat
            ) {
              return;
            }
            if (query) {
              const matchesMovie =
                movie.title.toLowerCase().includes(query) ||
                movie.genre.toLowerCase().includes(query);
              const matchesTheater =
                theater.name.toLowerCase().includes(query) ||
                theater.location.toLowerCase().includes(query);
              if (!matchesMovie && !matchesTheater) return;
            }
            items.push({
              movie,
              auditorium,
              language: scr.language,
              times: scr.times,
            });
          });
        });
        return { theater, items };
      })
      .filter((entry) => entry.items.length > 0);
  }, [
    movies,
    cityTheaters,
    selectedTheaterId,
    selectedMovieFilter,
    selectedFormat,
    selected3DFilter,
    query,
  ]);

  const activeDate =
    SHOW_DATES.find((d) => d.id === selectedDateId) || SHOW_DATES[0];
  const focusedMovieObj =
    selectedMovieFilter !== 'all'
      ? movies.find((m) => m.id === selectedMovieFilter)
      : null;

  const handleOpenMovieDetails = (movieId) => {
    const found = movies.find((m) => m.id === movieId);
    if (found) setDetailMovie(found);
  };

  const handleSelectPoster = (movieId) => {
    handleOpenMovieDetails(movieId);
  };

  const currentSlide = heroSlides[activeSlide];
  const prevSlide =
    heroSlides[(activeSlide - 1 + heroSlides.length) % heroSlides.length];
  const nextSlide =
    heroSlides[(activeSlide + 1) % heroSlides.length];

  const formats = ['all', 'IMAX 3D', 'RealD 3D', '4DX'];
  const threeDFilters = ['all', 'IMAX 3D', 'RealD 3D', '4DX'];

  return (
    <div className="bms-page">
      {/* BookMyShow-Style White Top Header */}
      <header className="bms-header">
        <div className="bms-header-inner">
          <div className="bms-header-left">
            <button
              type="button"
              className="bms-logo"
              onClick={() => {
                setSelectedMovieFilter('all');
                setSelectedTheaterId('all');
                setSearchQuery('');
              }}
            >
              <span className="bms-logo-text">cine</span>
              <span className="bms-logo-badge">my</span>
              <span className="bms-logo-text">show</span>
            </button>

            <div className="bms-search-bar">
              <Search size={16} />
              <input
                type="text"
                placeholder="Search movies, cinemas, 3D..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="bms-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="bms-header-right">
            <div className="bms-city-wrap">
              <button
                type="button"
                className="bms-city-btn"
                onClick={() => setCityPickerOpen((v) => !v)}
                title={
                  locationStatus?.method === 'gps'
                    ? 'Location detected via GPS'
                    : locationStatus?.method === 'ip'
                      ? 'Location auto-detected'
                      : 'Select your city'
                }
              >
                {locationStatus?.method === 'gps' ? (
                  <LocateFixed size={14} className="bms-city-pin" />
                ) : (
                  <MapPin size={14} className="bms-city-pin" />
                )}
                <span>{locationStatus?.detecting ? 'Locating…' : selectedCity}</span>
                <ChevronDown size={14} />
              </button>

              {cityPickerOpen && (
                <>
                  <div
                    className="bms-city-backdrop"
                    onClick={() => setCityPickerOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="bms-city-dropdown" role="dialog" aria-label="Select Your City">
                    <div className="bms-city-head-row">
                      <span className="bms-city-head">Select Your City</span>
                      <div className="bms-city-head-actions">
                        {onDetectLocation && (
                          <button
                            type="button"
                            className="bms-detect-loc-btn"
                            disabled={locationStatus?.detecting}
                            onClick={async () => {
                              const res = await onDetectLocation();
                              if (res?.ok) {
                                setSelectedTheaterId('all');
                                setCityPickerOpen(false);
                              }
                            }}
                          >
                            <LocateFixed size={13} />
                            <span>
                              {locationStatus?.detecting ? 'Detecting...' : 'Use GPS'}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="bms-city-close-btn"
                          onClick={() => setCityPickerOpen(false)}
                          aria-label="Close city picker"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  {locationStatus?.error && (
                    <div className="bms-city-loc-err">{locationStatus.error}</div>
                  )}
                  <form
                    className="bms-city-search-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (customCityInput.trim()) {
                        handleChangeCity(customCityInput);
                      }
                    }}
                  >
                    <input
                      type="text"
                      className="bms-city-search-input"
                      placeholder="Type any city (e.g. Jaipur, Kochi)..."
                      value={customCityInput}
                      onChange={(e) => setCustomCityInput(e.target.value)}
                    />
                    <button type="submit" className="bms-city-search-btn">
                      Find
                    </button>
                  </form>
                  <div className="bms-city-grid">
                    {cities.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={selectedCity === c ? 'active' : ''}
                        onClick={() => handleChangeCity(c)}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  </div>
                </>
              )}
            </div>

            <InstallAppBanner />

            <button
              type="button"
              className="bms-tickets-btn bms-verify-btn"
              onClick={onOpenVerify}
              title="Verify QR Ticket Pass"
            >
              <QrCode size={14} />
              <span>Verify</span>
            </button>

            <button
              type="button"
              className="bms-tickets-btn bms-header-tickets-btn"
              onClick={onOpenMyTickets}
            >
              <Ticket size={14} />
              <span className="bms-tickets-desktop-label">M-Tickets ({ticketCount})</span>
              <span className="bms-tickets-mobile-label">{ticketCount}</span>
            </button>

            {user ? (
              <>
                <div className="bms-user-chip">
                  <User size={13} />
                  <span>{user.name?.split(' ')[0] || 'Member'}</span>
                </div>
                <button
                  type="button"
                  className="bms-signin-btn outline"
                  onClick={onLogout}
                  title="Sign Out"
                >
                  <LogOut size={13} />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className="bms-signin-btn"
                onClick={onOpenLogin}
              >
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Secondary Sub-Navigation Strip */}
      <nav className="bms-subnav">
        <div className="bms-subnav-inner">
          <div className="bms-subnav-links">
            <button
              type="button"
              className={selected3DFilter === 'all' ? 'active' : ''}
              onClick={() => {
                setSelected3DFilter('all');
                setSelectedFormat('all');
                setSelectedMovieFilter('all');
              }}
            >
              All 3D Movies
            </button>
            <button
              type="button"
              className={selected3DFilter === 'IMAX 3D' ? 'active' : ''}
              onClick={() => setSelected3DFilter('IMAX 3D')}
            >
              IMAX 3D
            </button>
            <button
              type="button"
              className={selected3DFilter === 'RealD 3D' ? 'active' : ''}
              onClick={() => setSelected3DFilter('RealD 3D')}
            >
              RealD 3D
            </button>
            <button
              type="button"
              className={selected3DFilter === '4DX' ? 'active' : ''}
              onClick={() => setSelected3DFilter('4DX')}
            >
              4DX
            </button>
            <button
              type="button"
              onClick={() =>
                showtimesRef.current?.scrollIntoView({ behavior: 'smooth' })
              }
            >
              Showtimes
            </button>
            <button
              type="button"
              className="bms-subnav-verify"
              onClick={onOpenVerify}
            >
              Verify QR Pass
            </button>
          </div>

          <div className="bms-subnav-meta">
            <span className="bms-offer-note">
              <Sparkles size={12} />
              {moviesSource === 'tmdb'
                ? 'TMDB Live Metadata'
                : moviesSource === 'serpapi'
                  ? 'Live Theater Feed'
                  : 'Current Lineup'}{' '}
              • <b>IMAX20</b>
            </span>
            <span className={`bms-db-pill ${dbConnected ? 'online' : ''}`}>
              <Database size={11} />
              <span>{dbConnected ? 'Firestore DB Live' : 'Curated 3D Mode'}</span>
            </span>
            {onOpenAdmin && (
              <button
                type="button"
                className="bms-admin-pill"
                onClick={onOpenAdmin}
                title="Open Admin Controls (/admin)"
              >
                Admin
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Hero Carousel Banner (with side peeks like BookMyShow) */}
      <section className="bms-carousel-band">
        <div className="bms-carousel-track">
          <div
            className="bms-carousel-peek left"
            style={{ background: prevSlide.gradient }}
            onClick={() =>
              setActiveSlide((s) => (s - 1 + heroSlides.length) % heroSlides.length)
            }
          >
            <span>{prevSlide.title}</span>
          </div>

          <div
            className="bms-carousel-main"
            style={{ background: currentSlide.gradient }}
          >
            <div className="bms-carousel-content">
              <span className="bms-slide-kicker">{currentSlide.kicker}</span>
              <h2>{currentSlide.title}</h2>
              <p>{currentSlide.subtitle}</p>
              <button
                type="button"
                className="bms-slide-cta"
                onClick={() => handleSelectPoster(currentSlide.movieId)}
              >
                <Armchair size={15} />
                <span>{currentSlide.cta}</span>
              </button>
            </div>

            <div className="bms-carousel-poster-mini">
              <MoviePosterArt
                movie={movies.find((m) => m.id === currentSlide.movieId)}
              />
            </div>

            <button
              type="button"
              className="bms-arrow prev"
              onClick={() =>
                setActiveSlide((s) => (s - 1 + heroSlides.length) % heroSlides.length)
              }
              aria-label="Previous banner"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="bms-arrow next"
              onClick={() => setActiveSlide((s) => (s + 1) % heroSlides.length)}
              aria-label="Next banner"
            >
              <ChevronRight size={20} />
            </button>

            <div className="bms-dots">
              {heroSlides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  className={idx === activeSlide ? 'active' : ''}
                  onClick={() => setActiveSlide(idx)}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          </div>

          <div
            className="bms-carousel-peek right"
            style={{ background: nextSlide.gradient }}
            onClick={() => setActiveSlide((s) => (s + 1) % heroSlides.length)}
          >
            <span>{nextSlide.title}</span>
          </div>
        </div>
      </section>

      {/* Recommended Movies Poster Row */}
      <main className="bms-container">
        {moviesError && (
          <div className="bms-error-banner">
            <span>{moviesError}</span>
            {onRetryMovies && (
              <button type="button" onClick={onRetryMovies}>
                Retry
              </button>
            )}
          </div>
        )}

        <section className="bms-section">
          <div className="spatial-greeting-row">
            <div>
              <span className="spatial-kicker">Spatial Seat Selection</span>
              <h1 className="spatial-headline">What are we watching?</h1>
            </div>
            <div className="bms-3d-filter-pills">
              {threeDFilters.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  className={`bms-chip ${selected3DFilter === fmt ? 'active' : ''}`}
                  onClick={() => setSelected3DFilter(fmt)}
                >
                  {fmt === 'all' ? 'All 3D Formats' : fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="bms-section-head">
            <div className="bms-section-head-left">
              <h2>
                Now Showing in {selectedCity} ({visibleMovies.length})
              </h2>
            </div>

            {selectedMovieFilter !== 'all' ? (
              <button
                type="button"
                className="bms-see-all"
                onClick={() => setSelectedMovieFilter('all')}
              >
                Show All Movies ›
              </button>
            ) : (
              <button
                type="button"
                className="bms-see-all"
                onClick={() =>
                  showtimesRef.current?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                See Showtimes ›
              </button>
            )}
          </div>

          {moviesLoading && visibleMovies.length === 0 ? (
            <div className="bms-poster-grid">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="poster-skeleton shimmer" />
              ))}
            </div>
          ) : (
            <div className="bms-poster-grid">
              {visibleMovies.map((m, idx) => {
                const isSelected = selectedMovieFilter === m.id;
                return (
                  <article
                    key={m.id}
                    className={`bms-poster-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleSelectPoster(m.id)}
                  >
                    <div className="bms-poster-frame">
                      <MoviePosterArt movie={m} />
                      {idx < 2 && <span className="bms-promoted-tag">PROMOTED</span>}
                      <span className="bms-3d-badge">
                        3D {Number(m.depthScore || 8.8).toFixed(1)}
                      </span>
                      <div className="bms-poster-stats">
                        <span>
                          <Heart size={12} fill="#f84464" color="#f84464" />
                          <b>{m.likesPct || 92}%</b>
                        </span>
                        <small>{(m.supported3DFormats || ['IMAX 3D'])[0]}</small>
                      </div>
                    </div>

                    <div className="bms-poster-meta">
                      <h3>{m.title}</h3>
                      <p>{m.genre}</p>
                      <small>
                        {m.rating} • {(m.supported3DFormats || ['3D']).join(' · ')}
                      </small>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* BookMyShow Showtimes Matrix by Cinema */}
        <section ref={showtimesRef} className="bms-section bms-showtimes-section">
          <div className="bms-showtimes-header">
            <div>
              <h2>
                {focusedMovieObj
                  ? `${focusedMovieObj.title} — Showtimes in ${selectedCity} (${theaterScheduleList.length})`
                  : `Cinemas & Showtimes in ${selectedCity} (${theaterScheduleList.length})`}
              </h2>
              <p>
                Tap any green showtime to enter the 3D auditorium and try any chair before booking.
              </p>
            </div>

            {focusedMovieObj && (
              <button
                type="button"
                className="bms-clear-filter"
                onClick={() => setSelectedMovieFilter('all')}
              >
                Showing: {focusedMovieObj.title} <X size={13} />
              </button>
            )}
          </div>

          {/* Quick Movie Filter Pills */}
          <div className="bms-movie-pills-bar">
            <button
              type="button"
              className={`bms-movie-pill ${selectedMovieFilter === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedMovieFilter('all')}
            >
              All Movies
            </button>
            {visibleMovies.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`bms-movie-pill ${selectedMovieFilter === m.id ? 'active' : ''}`}
                onClick={() => setSelectedMovieFilter(m.id)}
              >
                {m.title}
              </button>
            ))}
          </div>

          {/* Date + Cinema + Format Strip */}
          <div className="bms-filter-strip">
            <div className="bms-date-strip">
              {SHOW_DATES.map((d) => {
                const parts = d.sub.split(' ');
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`bms-date-tile ${selectedDateId === d.id ? 'active' : ''}`}
                    onClick={() => setSelectedDateId(d.id)}
                  >
                    <small>{d.label.split(',')[0]}</small>
                    <strong>{parts[0] || d.sub}</strong>
                    <span>{parts[1] || ''}</span>
                  </button>
                );
              })}
            </div>

            <div className="bms-filter-right">
              <div className="bms-chip-scroll">
                <button
                  type="button"
                  className={`bms-chip ${selectedTheaterId === 'all' ? 'active' : ''}`}
                  onClick={() => setSelectedTheaterId('all')}
                >
                  All Cinemas
                </button>
                {cityTheaters.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`bms-chip ${selectedTheaterId === t.id ? 'active' : ''}`}
                    onClick={() => setSelectedTheaterId(t.id)}
                  >
                    {t.name.length > 26 ? `${t.chain}: ${t.location.split(',')[0]}` : t.name}
                  </button>
                ))}
              </div>

              <div className="bms-chip-scroll">
                {formats.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    className={`bms-chip subtle ${selectedFormat === fmt ? 'active' : ''}`}
                    onClick={() => setSelectedFormat(fmt)}
                  >
                    {fmt === 'all' ? 'All Formats' : fmt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Theater Rows */}
          <div className="bms-theater-list">
            {theaterScheduleList.length === 0 ? (
              <div className="bms-empty-box">
                No showtimes match your filters in {selectedCity}. Try clearing format or cinema filters.
              </div>
            ) : (
              theaterScheduleList.map(({ theater, items }) => (
                <article key={theater.id} className="bms-theater-card">
                  <div className="bms-theater-top">
                    <div className="bms-theater-title">
                      <Heart size={15} className="bms-theater-heart" />
                      <div>
                        <h3>{theater.name}</h3>
                        <span className="bms-theater-loc">
                          <MapPin size={12} /> {theater.location} • {theater.distance}
                        </span>
                      </div>
                    </div>

                    <div className="bms-theater-perks">
                      <span className="bms-perk mticket">
                        <Smartphone size={12} />
                        M-Ticket
                      </span>
                      <span className="bms-perk fnb">
                        <Utensils size={12} />
                        Food &amp; Beverage
                      </span>
                    </div>
                  </div>

                  <div className="bms-theater-shows">
                    {items.map(({ movie, auditorium, language, times }) => (
                      <div
                        key={`${theater.id}-${movie.id}-${auditorium.id}`}
                        className="bms-show-row"
                      >
                        <div className="bms-show-movie">
                          <div className="bms-mini-poster">
                            <MoviePosterArt movie={movie} />
                          </div>
                          <div>
                            <strong>{movie.title}</strong>
                            <small>
                              {movie.rating} • {language || 'Hindi'} • {auditorium.name}
                            </small>
                          </div>
                        </div>

                        <div className="bms-time-grid">
                          {times.map((time) => {
                            const { availableCount, minPrice } = getShowAvailability(
                              theater.id,
                              auditorium.id,
                              movie.id,
                              time
                            );
                            const fillingFast = availableCount < 55;
                            return (
                              <button
                                key={time}
                                type="button"
                                className={`bms-time-btn ${fillingFast ? 'fast' : 'available'}`}
                                onClick={() =>
                                  onSelectScreening({
                                    movie,
                                    theater,
                                    auditoriumId: auditorium.id,
                                    showtime: time,
                                    dateId: selectedDateId,
                                    dateLabel: activeDate.label,
                                  })
                                }
                              >
                                <span className="bms-time-val">{time}</span>
                                <span className="bms-time-sub">
                                  {auditorium.shortFormat} • {formatINR(minPrice)}+
                                </span>
                                <span className="bms-time-avail">
                                  {availableCount} seats
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              ))
            )}
          </div>
        </section>
      </main>

      <footer className="bms-footer">
        <div className="bms-footer-inner">
          <div className="bms-logo dark">
            <span className="bms-logo-text">cine</span>
            <span className="bms-logo-badge">my</span>
            <span className="bms-logo-text">show</span>
          </div>
          <p>
            PVR ICON • INOX Megaplex • Cinépolis • AMB Cinemas — Live 3D Seat Preview powered by Three.js &amp; Firestore
          </p>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (matches 0b Now showing.png) */}
      <nav className="spatial-mobile-tabbar" aria-label="Main">
        <button
          type="button"
          className="active"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <Sparkles size={18} />
          <span>Home</span>
        </button>
        <button type="button" onClick={onOpenMyTickets}>
          <Ticket size={18} />
          <span>Tickets {ticketCount > 0 ? `(${ticketCount})` : ''}</span>
        </button>
        <button type="button" onClick={user ? onLogout : onOpenLogin}>
          <User size={18} />
          <span>{user ? user.name?.split(' ')[0] || 'Account' : 'Profile'}</span>
        </button>
      </nav>

      {detailMovie && (
        <MovieDetailsModal
          movie={detailMovie}
          city={selectedCity}
          dateId={selectedDateId}
          theaters={theaters}
          onClose={() => setDetailMovie(null)}
          onSelectShowtime={(selection) => {
            setDetailMovie(null);
            onSelectScreening(selection);
          }}
        />
      )}
    </div>
  );
}
