import React, { useMemo, useState, useEffect } from 'react';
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
  Armchair,
  QrCode,
  X,
  LocateFixed,
} from 'lucide-react';
import { SHOW_DATES } from '../data/theaterData';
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
  const [selectedDateId] = useState(SHOW_DATES[0].id);
  const [selected3DFilter, setSelected3DFilter] = useState('all');
  const [detailMovie, setDetailMovie] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [customCityInput, setCustomCityInput] = useState('');
  const [activeSlide, setActiveSlide] = useState(0);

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
        cta: idx === 0 ? 'Explore Movie' : idx === 1 ? 'View 3D Format' : 'Select Movie',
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
    setCustomCityInput('');
    setCityPickerOpen(false);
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
                setSelected3DFilter('all');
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
                placeholder="Search movies, genres, 3D..."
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
              onClick={() => setSelected3DFilter('all')}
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
            <div className="bms-section-head-left" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2>
                Now Showing in {selectedCity} ({visibleMovies.length})
              </h2>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background:
                    moviesSource === 'serpapi' || moviesSource === 'tmdb'
                      ? 'rgba(34, 197, 94, 0.14)'
                      : 'rgba(245, 158, 11, 0.14)',
                  border:
                    moviesSource === 'serpapi' || moviesSource === 'tmdb'
                      ? '1px solid rgba(34, 197, 94, 0.35)'
                      : '1px solid rgba(245, 158, 11, 0.35)',
                  color:
                    moviesSource === 'serpapi' || moviesSource === 'tmdb'
                      ? '#16a34a'
                      : '#b45309',
                }}
              >
                {moviesSource === 'serpapi'
                  ? '● Live Cinema Feed'
                  : moviesSource === 'tmdb'
                    ? '● Live TMDB Feed'
                    : 'Cached Schedule'}
              </span>
            </div>

            {selected3DFilter !== 'all' && (
              <button
                type="button"
                className="bms-see-all"
                onClick={() => setSelected3DFilter('all')}
              >
                Show All Movies ›
              </button>
            )}
          </div>

          {moviesLoading && visibleMovies.length === 0 ? (
            <div className="bms-poster-grid">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="poster-skeleton shimmer" />
              ))}
            </div>
          ) : visibleMovies.length === 0 ? (
            <div className="bms-empty-box">
              No movies match your search or format filter in {selectedCity}.
            </div>
          ) : (
            <div className="bms-poster-grid">
              {visibleMovies.map((m, idx) => (
                <article
                  key={m.id}
                  className="bms-poster-card"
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
              ))}
            </div>
          )}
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
            CineMyShow 3D — Live 3D Seat Preview powered by Three.js &amp; Cloud Firestore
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
          bookedSeatIdsByShow={bookedSeatIdsByShow}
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
