import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  RefreshCw,
  Trash2,
  Save,
  Lock,
  Database,
} from 'lucide-react';
import {
  apiAdminFetchState,
  apiAdminUpdatePrices,
  apiAdminResetShowtime,
  apiAdminClearBookings,
  hasLiveDatabaseSync,
} from '../utils/api';
import { formatINR } from '../data/theaterData';

export default function AdminModal({
  isOpen,
  onClose,
  currentShowKey,
  tierPrices,
  onApplyLocalPrices,
  onResetLocalState,
}) {
  const [pin, setPin] = useState('2026');
  const [unlocked, setUnlocked] = useState(false);
  const [summary, setSummary] = useState(null);
  const [prices, setPrices] = useState({
    front: tierPrices?.front || 220,
    standard: tierPrices?.standard || 340,
    prime: tierPrices?.prime || 420,
    vip: tierPrices?.vip || 650,
  });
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

  if (!isOpen) return null;

  const handleUnlock = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    if (!hasLiveDatabaseSync()) {
      if (pin.trim() !== '2026') {
        setErrorMsg('Invalid admin PIN.');
        return;
      }
      setUnlocked(true);
      setStatusMsg('Static mode active — pricing & resets apply locally.');
      return;
    }

    setBusy(true);
    try {
      const res = await apiAdminFetchState(pin.trim());
      if (!res?.ok) {
        setErrorMsg(res?.error || 'Invalid admin PIN.');
      } else {
        setSummary(res);
        if (res.tierPrices) {
          setPrices((prev) => ({ ...prev, ...res.tierPrices }));
        }
        setUnlocked(true);
      }
    } catch {
      setErrorMsg('Could not reach admin API.');
    } finally {
      setBusy(false);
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
      setStatusMsg('Tier prices updated & synced live.');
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
      setStatusMsg(
        allShowtimes
          ? 'Seeded default showtimes and cleared active locks.'
          : 'Reset current showtime seats & locks.'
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
      setStatusMsg('All test bookings and seat holds cleared.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Admin Console">
      <div className="payment-modal admin-modal">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close admin">
          <X size={18} />
        </button>

        <div className="payment-head">
          <div>
            <span className="payment-kicker">
              <ShieldCheck size={12} />
              CineMyShow Operations (/admin)
            </span>
            <h2>Theater Admin Console</h2>
          </div>
        </div>

        {!unlocked ? (
          <form onSubmit={handleUnlock} className="admin-unlock-form">
            <p className="tickets-subtitle">
              Enter Admin PIN (default <code>2026</code>) to manage showtimes, seat holds, and dynamic tier pricing.
            </p>
            <div className="input-wrap">
              <Lock size={15} />
              <input
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Admin PIN"
              />
            </div>
            {errorMsg && <div className="promo-msg error">{errorMsg}</div>}
            <button type="submit" className="confirm-pay-btn" disabled={busy}>
              <span>{busy ? 'Verifying…' : 'Unlock Admin Controls'}</span>
            </button>
          </form>
        ) : (
          <div className="admin-panel-body">
            {summary && (
              <div className="admin-stats-row">
                <div className="admin-stat-chip">
                  <Database size={13} />
                  <span>DB: {summary.provider}</span>
                </div>
                <div className="admin-stat-chip">
                  <span>Bookings: {summary.bookingsCount}</span>
                </div>
                <div className="admin-stat-chip">
                  <span>Held Seats: {summary.totalHeldSeats}</span>
                </div>
              </div>
            )}

            <div className="admin-section">
              <h3>Dynamic Tier Pricing (₹)</h3>
              <div className="admin-price-grid">
                {[
                  ['front', 'Silver Front'],
                  ['standard', 'Classic'],
                  ['prime', 'Executive'],
                  ['vip', 'Recliner VIP'],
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
                className="apply-promo-btn admin-save-btn"
                onClick={handleSavePrices}
                disabled={busy}
              >
                <Save size={14} />
                <span>Save &amp; Sync Tier Prices</span>
              </button>
            </div>

            <div className="admin-section">
              <h3>Showtime &amp; Test Booking Controls</h3>
              <div className="admin-action-stack">
                {currentShowKey && (
                  <button
                    type="button"
                    className="admin-action-btn"
                    onClick={() => handleResetShowtime(false)}
                    disabled={busy}
                  >
                    <RefreshCw size={14} />
                    <span>Reset Current Showtime Seats</span>
                  </button>
                )}
                <button
                  type="button"
                  className="admin-action-btn"
                  onClick={() => handleResetShowtime(true)}
                  disabled={busy}
                >
                  <RefreshCw size={14} />
                  <span>Seed &amp; Reset All Showtimes</span>
                </button>
                <button
                  type="button"
                  className="admin-action-btn danger"
                  onClick={handleClearAll}
                  disabled={busy}
                >
                  <Trash2 size={14} />
                  <span>Clear All Test Bookings &amp; Holds</span>
                </button>
              </div>
            </div>

            {errorMsg && <div className="promo-msg error">{errorMsg}</div>}
            {statusMsg && <div className="promo-msg success">{statusMsg}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
