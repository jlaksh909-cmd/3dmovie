import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  Lock,
  Database,
  RefreshCw,
  Trash2,
  Save,
  Ticket,
  Film,
  MapPin,
  Clock,
  IndianRupee,
  Armchair,
  Search,
  LogOut,
  CheckCircle2,
  QrCode,
} from 'lucide-react';
import {
  apiAdminFetchState,
  apiAdminUpdatePrices,
  apiAdminResetShowtime,
  apiAdminClearBookings,
  apiAdminDeleteBooking,
  apiVerifyBooking,
  hasLiveDatabaseSync,
} from '../utils/api';
import { formatINR } from '../data/theaterData';

export default function AdminPage({
  onBack,
  currentShowKey,
  tierPrices,
  movies = [],
  theaters = [],
  localTickets = [],
  bookedSeatIdsByShow = {},
  heldSeatsByShow = {},
  onApplyLocalPrices,
  onResetLocalState,
  onCancelLocalBooking,
}) {
  const [pin, setPin] = useState('2026');
  const [unlocked, setUnlocked] = useState(false);
  const [activeTab, setActiveTab] = useState('bookings'); // 'bookings' | 'pricing' | 'catalog' | 'verify'
  const [summary, setSummary] = useState(null);
  const [prices, setPrices] = useState({
    front: tierPrices?.front || 220,
    standard: tierPrices?.standard || 320,
    prime: tierPrices?.prime || 460,
    vip: tierPrices?.vip || 680,
  });
  const [bookingSearch, setBookingSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const [verifyError, setVerifyError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (tierPrices) {
      setPrices((prev) => ({
        front: tierPrices.front || prev.front,
        standard: tierPrices.standard || prev.standard,
        prime: tierPrices.prime || prev.prime,
        vip: tierPrices.vip || prev.vip,
      }));
    }
  }, [tierPrices]);

  const loadAdminState = async (activePin = pin) => {
    setErrorMsg('');
    if (!hasLiveDatabaseSync()) {
      const localRevenue = localTickets.reduce((sum, t) => sum + Number(t.total || 0), 0);
      const localBooked = Object.values(bookedSeatIdsByShow).reduce(
        (s, setOrArr) => s + (setOrArr?.size ?? setOrArr?.length ?? 0),
        0
      );
      setSummary({
        provider: 'local-browser',
        bookingsCount: localTickets.length,
        totalRevenue: localRevenue,
        totalBookedSeats: localBooked,
        totalHeldSeats: Object.values(heldSeatsByShow).reduce((s, arr) => s + (arr?.length || 0), 0),
        recentBookings: localTickets,
        activeHolds: [],
        tierPrices: prices,
      });
      return true;
    }

    setBusy(true);
    try {
      const res = await apiAdminFetchState(activePin.trim());
      if (!res?.ok) {
        setErrorMsg(res?.error || 'Invalid admin PIN.');
        return false;
      }
      setSummary(res);
      if (res.tierPrices) {
        setPrices((prev) => ({ ...prev, ...res.tierPrices }));
      }
      return true;
    } catch {
      setErrorMsg('Could not reach admin API.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!hasLiveDatabaseSync() && pin.trim() !== '2026') {
      setErrorMsg('Invalid admin PIN (default: 2026).');
      return;
    }
    const ok = await loadAdminState(pin);
    if (ok) {
      setUnlocked(true);
    }
  };

  const handleSavePrices = async () => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (hasLiveDatabaseSync()) {
        const res = await apiAdminUpdatePrices(pin.trim(), prices);
        if (!res?.ok) {
          setErrorMsg(res?.error || 'Failed to save prices.');
          return;
        }
      }
      onApplyLocalPrices?.(prices);
      await loadAdminState();
      setStatusMsg('Tier prices updated & synced across all 3D auditoriums.');
    } catch {
      setErrorMsg('Failed to save tier prices.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetShowtime = async (allShowtimes = false) => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (hasLiveDatabaseSync()) {
        const res = await apiAdminResetShowtime(
          pin.trim(),
          allShowtimes ? null : currentShowKey
        );
        if (!res?.ok) {
          setErrorMsg(res?.error || 'Reset failed.');
          return;
        }
        onResetLocalState?.(res.bookedSeatsByShow, res.heldSeatsByShow);
      } else {
        onResetLocalState?.({}, {});
      }
      await loadAdminState();
      setStatusMsg(
        allShowtimes
          ? 'Seeded default showtimes and cleared all active holds.'
          : 'Reset seats & holds for current showtime.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleClearAll = async () => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (hasLiveDatabaseSync()) {
        const res = await apiAdminClearBookings(pin.trim());
        if (!res?.ok) {
          setErrorMsg(res?.error || 'Clear failed.');
          return;
        }
        onResetLocalState?.(res.bookedSeatsByShow, res.heldSeatsByShow);
      } else {
        onResetLocalState?.({}, {});
      }
      await loadAdminState();
      setStatusMsg('All bookings and seat holds cleared.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBooking = async (booking) => {
    setBusy(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      if (!hasLiveDatabaseSync()) {
        await onCancelLocalBooking?.(booking);
        setStatusMsg(`Cancelled booking #${booking.confirmationCode || booking.bookingId}.`);
        await loadAdminState();
        return;
      }
      const res = await apiAdminDeleteBooking(
        pin.trim(),
        booking.confirmationCode || booking.bookingId,
        booking.userEmail
      );
      if (!res?.ok) {
        setErrorMsg(res?.error || 'Could not cancel booking.');
        return;
      }
      setSummary((prev) => ({ ...(prev || {}), ...res }));
      if (res.bookedSeatsByShow) {
        onResetLocalState?.(res.bookedSeatsByShow, res.heldSeatsByShow || {});
      }
      setStatusMsg(`Cancelled booking #${booking.confirmationCode || booking.bookingId}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    const clean = verifyCode.trim().replace(/^#/, '').toUpperCase();
    if (!clean) return;
    setVerifyError('');
    setVerifyResult(null);

    if (!hasLiveDatabaseSync()) {
      const hit = localTickets.find(
        (t) => String(t.confirmationCode || t.bookingId || '').toUpperCase() === clean
      );
      if (hit) setVerifyResult({ valid: true, provider: 'local', ticket: hit });
      else setVerifyError(`Pass #${clean} not found locally.`);
      return;
    }

    const res = await apiVerifyBooking(clean);
    if (res?.ok && res.ticket) setVerifyResult(res);
    else setVerifyError(res?.error || `Pass #${clean} not found.`);
  };

  const recentBookings = summary?.recentBookings || [];
  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    if (!q) return recentBookings;
    return recentBookings.filter(
      (b) =>
        String(b.confirmationCode || b.bookingId || '').toLowerCase().includes(q) ||
        String(b.userEmail || '').toLowerCase().includes(q) ||
        String(b.movie?.title || '').toLowerCase().includes(q) ||
        String(b.theater?.name || '').toLowerCase().includes(q)
    );
  }, [recentBookings, bookingSearch]);

  const theaterCities = useMemo(
    () => ['all', ...Array.from(new Set(theaters.map((t) => t.city).filter(Boolean)))],
    [theaters]
  );

  const filteredTheaters = useMemo(
    () =>
      cityFilter === 'all'
        ? theaters
        : theaters.filter((t) => t.city === cityFilter),
    [theaters, cityFilter]
  );

  return (
    <div className="admin-page-shell">
      <header className="admin-page-topbar">
        <div className="admin-page-brand">
          <button type="button" className="admin-back-btn" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>Back to Movies</span>
          </button>
          <div className="admin-brand-title">
            <span className="admin-brand-kicker">OPERATIONS CONSOLE • /admin</span>
            <h1>CineMyShow Admin Dashboard</h1>
          </div>
        </div>

        <div className="admin-topbar-actions">
          <span className={`bms-db-pill ${summary?.provider && summary.provider !== 'local-browser' ? 'online' : ''}`}>
            <Database size={12} />
            <span>
              {summary?.provider
                ? `${summary.provider}${summary.firebaseProjectId ? `: ${summary.firebaseProjectId}` : ''}`
                : !hasLiveDatabaseSync()
                  ? 'Local Mode'
                  : 'Firestore Live'}
            </span>
          </span>
          {unlocked && (
            <>
              <button
                type="button"
                className="admin-top-pill"
                onClick={() => loadAdminState()}
                disabled={busy}
              >
                <RefreshCw size={13} className={busy ? 'spin' : ''} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                className="admin-top-pill"
                onClick={() => {
                  setUnlocked(false);
                  setStatusMsg('');
                }}
              >
                <LogOut size={13} />
                <span>Lock</span>
              </button>
            </>
          )}
        </div>
      </header>

      <main className="admin-page-main">
        {!unlocked ? (
          <section className="admin-lock-card">
            <div className="admin-lock-badge">
              <ShieldCheck size={22} />
            </div>
            <h2>Unlock Theater Operations</h2>
            <p>
              Enter your Admin PIN (default <code>2026</code>) to inspect live bookings, manage dynamic 3D seat pricing, and reset auditorium holds.
            </p>

            <form onSubmit={handleUnlock} className="admin-lock-form">
              <div className="input-wrap">
                <Lock size={16} />
                <input
                  type="password"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter Admin PIN"
                  autoFocus
                />
              </div>
              {errorMsg && <div className="promo-msg error">{errorMsg}</div>}
              <button type="submit" className="seat-count-confirm-btn" style={{ width: '100%' }} disabled={busy}>
                <span>{busy ? 'Verifying...' : 'Open Admin Dashboard'}</span>
              </button>
            </form>
          </section>
        ) : (
          <>
            {/* KPI Summary Row */}
            <section className="admin-kpi-grid">
              <article className="admin-kpi-card">
                <span className="admin-kpi-icon cyan">
                  <Ticket size={18} />
                </span>
                <div>
                  <small>Total Bookings</small>
                  <strong>{summary?.bookingsCount ?? 0}</strong>
                </div>
              </article>
              <article className="admin-kpi-card">
                <span className="admin-kpi-icon gold">
                  <IndianRupee size={18} />
                </span>
                <div>
                  <small>Gross Revenue</small>
                  <strong>{formatINR(summary?.totalRevenue || 0)}</strong>
                </div>
              </article>
              <article className="admin-kpi-card">
                <span className="admin-kpi-icon emerald">
                  <Armchair size={18} />
                </span>
                <div>
                  <small>Booked Seats</small>
                  <strong>{summary?.totalBookedSeats ?? 0}</strong>
                </div>
              </article>
              <article className="admin-kpi-card">
                <span className="admin-kpi-icon purple">
                  <Clock size={18} />
                </span>
                <div>
                  <small>Active 5-Min Holds</small>
                  <strong>{summary?.totalHeldSeats ?? 0}</strong>
                </div>
              </article>
            </section>

            {/* Feedback Banner */}
            {(errorMsg || statusMsg) && (
              <div className={`admin-banner ${errorMsg ? 'error' : 'success'}`}>
                {errorMsg || statusMsg}
              </div>
            )}

            {/* Navigation Tabs */}
            <nav className="admin-tabs-bar" aria-label="Admin sections">
              {[
                ['bookings', 'Bookings & Holds'],
                ['pricing', 'Tier Pricing & Resets'],
                ['catalog', `Catalog (${movies.length} Movies / ${theaters.length} Cinemas)`],
                ['verify', 'Gate QR Verifier'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`admin-tab-btn ${activeTab === id ? 'active' : ''}`}
                  onClick={() => setActiveTab(id)}
                >
                  {label}
                </button>
              ))}
            </nav>

            {/* Tab 1: Bookings & Active Holds */}
            {activeTab === 'bookings' && (
              <section className="admin-panel-grid">
                <div className="admin-card wide">
                  <div className="admin-card-head">
                    <div>
                      <h2>Recent Bookings ({filteredBookings.length})</h2>
                      <small>Live reservations synced from {summary?.provider || 'storage'}</small>
                    </div>
                    <div className="admin-search-box">
                      <Search size={14} />
                      <input
                        type="text"
                        placeholder="Filter by code, email, movie..."
                        value={bookingSearch}
                        onChange={(e) => setBookingSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  {filteredBookings.length === 0 ? (
                    <div className="admin-empty-state">No bookings match your search yet.</div>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Code</th>
                            <th>Customer</th>
                            <th>Movie &amp; Cinema</th>
                            <th>Show</th>
                            <th>Seats</th>
                            <th>Total</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredBookings.map((b) => {
                            const code = b.confirmationCode || b.bookingId;
                            return (
                              <tr key={code}>
                                <td>
                                  <span className="booking-ref">#{code}</span>
                                </td>
                                <td>{b.userEmail || 'guest'}</td>
                                <td>
                                  <strong>{b.movie?.title || 'Movie'}</strong>
                                  <small>{b.theater?.name || 'Cinema'}</small>
                                </td>
                                <td>
                                  {b.dateLabel || 'Today'} • {b.showtime}
                                </td>
                                <td>{(b.seats || []).map((s) => s.id).join(', ')}</td>
                                <td>
                                  <strong>{formatINR(b.total || 0)}</strong>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="cancel-ticket-btn"
                                    onClick={() => handleDeleteBooking(b)}
                                    disabled={busy}
                                  >
                                    <Trash2 size={12} />
                                    <span>Cancel</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="admin-card">
                  <div className="admin-card-head">
                    <div>
                      <h2>Active 5-Min Holds ({(summary?.activeHolds || []).length})</h2>
                      <small>Seats currently locked by viewers in 3D checkout</small>
                    </div>
                  </div>
                  {(summary?.activeHolds || []).length === 0 ? (
                    <div className="admin-empty-state">No active seat holds right now.</div>
                  ) : (
                    <div className="admin-holds-list">
                      {(summary?.activeHolds || []).map((h, i) => (
                        <div key={`${h.showKey}-${h.seatId}-${i}`} className="admin-hold-item">
                          <div>
                            <strong>Seat {h.seatId}</strong>
                            <small>{h.userEmail}</small>
                          </div>
                          <span>{h.showKey}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Tab 2: Pricing & Showtime Operations */}
            {activeTab === 'pricing' && (
              <section className="admin-panel-grid two-col">
                <div className="admin-card">
                  <div className="admin-card-head">
                    <div>
                      <h2>Dynamic 3D Tier Pricing (₹)</h2>
                      <small>Updates seat prices in real time across the auditorium</small>
                    </div>
                  </div>
                  <div className="admin-price-grid">
                    {[
                      ['front', 'Silver Front'],
                      ['standard', 'Standard'],
                      ['prime', 'Executive'],
                      ['vip', 'VIP Recliner'],
                    ].map(([key, label]) => (
                      <label key={key} className="admin-price-field">
                        <span>
                          {label} ({formatINR(prices[key])})
                        </span>
                        <input
                          type="number"
                          min={100}
                          max={2500}
                          step={10}
                          value={prices[key]}
                          onChange={(e) =>
                            setPrices((prev) => ({
                              ...prev,
                              [key]: Number(e.target.value) || 0,
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="seat-count-confirm-btn"
                    style={{ marginTop: 14, width: '100%' }}
                    onClick={handleSavePrices}
                    disabled={busy}
                  >
                    <Save size={15} />
                    <span>Save &amp; Sync Tier Prices</span>
                  </button>
                </div>

                <div className="admin-card">
                  <div className="admin-card-head">
                    <div>
                      <h2>Auditorium &amp; Database Maintenance</h2>
                      <small>Reset seat locks or reseed sample availability cleanly</small>
                    </div>
                  </div>
                  <div className="admin-action-stack">
                    {currentShowKey && (
                      <button
                        type="button"
                        className="admin-action-btn"
                        onClick={() => handleResetShowtime(false)}
                        disabled={busy}
                      >
                        <RefreshCw size={14} />
                        <span>Reset Current Showtime ({currentShowKey})</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="admin-action-btn"
                      onClick={() => handleResetShowtime(true)}
                      disabled={busy}
                    >
                      <RefreshCw size={14} />
                      <span>Reseed Default Showtimes &amp; Clear Holds</span>
                    </button>
                    <button
                      type="button"
                      className="admin-action-btn danger"
                      onClick={handleClearAll}
                      disabled={busy}
                    >
                      <Trash2 size={14} />
                      <span>Clear All Bookings &amp; Seat Locks</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Tab 3: Movies & Theaters Catalog */}
            {activeTab === 'catalog' && (
              <section className="admin-panel-grid two-col">
                <div className="admin-card">
                  <div className="admin-card-head">
                    <div>
                      <h2>Active Movies ({movies.length})</h2>
                      <small>Current lineup available for 3D seat selection</small>
                    </div>
                  </div>
                  <div className="admin-catalog-list">
                    {movies.map((m) => (
                      <div key={m.id} className="admin-catalog-row">
                        <div>
                          <strong>
                            <Film size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                            {m.title}
                          </strong>
                          <small>
                            {m.genre} • {(m.languages || []).join(', ')}
                          </small>
                        </div>
                        <span className="booking-ref">{m.format || 'IMAX 3D'}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="admin-card">
                  <div className="admin-card-head">
                    <div>
                      <h2>Registered Cinemas ({filteredTheaters.length})</h2>
                      <small>Filter by city</small>
                    </div>
                    <select
                      className="topbar-select"
                      value={cityFilter}
                      onChange={(e) => setCityFilter(e.target.value)}
                    >
                      {theaterCities.map((c) => (
                        <option key={c} value={c}>
                          {c === 'all' ? 'All Cities' : c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="admin-catalog-list">
                    {filteredTheaters.map((t) => (
                      <div key={t.id} className="admin-catalog-row">
                        <div>
                          <strong>
                            <MapPin size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                            {t.name}
                          </strong>
                          <small>
                            {t.city} • {t.location}
                          </small>
                        </div>
                        <span className="booking-ref">{t.chain}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Tab 4: Gate QR Pass Verifier */}
            {activeTab === 'verify' && (
              <section className="admin-card" style={{ maxWidth: 560 }}>
                <div className="admin-card-head">
                  <div>
                    <h2>
                      <QrCode size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />
                      Gate Entry QR Pass Check
                    </h2>
                    <small>Look up any CMS-XXXXXX or BMS-XXXXXX booking code</small>
                  </div>
                </div>
                <form onSubmit={handleVerifySubmit} className="verify-form">
                  <div className="input-wrap">
                    <Search size={15} />
                    <input
                      type="text"
                      placeholder="Enter Booking ID (e.g. CMS-8RYJVG)"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="seat-count-confirm-btn" style={{ width: 'auto', padding: '0 18px' }}>
                    Check Pass
                  </button>
                </form>

                {verifyError && <div className="promo-msg error" style={{ marginTop: 12 }}>{verifyError}</div>}

                {verifyResult?.ticket && (
                  <div className="admin-verify-valid">
                    <div className="verify-status-pill">
                      <CheckCircle2 size={15} />
                      <span>VALID ENTRY • {String(verifyResult.provider || 'cloud').toUpperCase()}</span>
                    </div>
                    <h3>{verifyResult.ticket.movie?.title}</h3>
                    <p>
                      {verifyResult.ticket.theater?.name} • {verifyResult.ticket.dateLabel || 'Today'} • {verifyResult.ticket.showtime}
                    </p>
                    <p>
                      Seats: <strong>{(verifyResult.ticket.seats || []).map((s) => s.id).join(', ')}</strong> • Paid{' '}
                      <strong>{formatINR(verifyResult.ticket.total || 0)}</strong>
                    </p>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
