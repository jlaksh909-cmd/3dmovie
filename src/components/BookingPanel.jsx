import React, { useState } from 'react';
import {
  Eye,
  Ticket,
  Trash2,
  Plus,
  Minus,
  CheckCircle2,
  AlertTriangle,
  Popcorn,
  Clock,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Compass,
  Share2,
  Lock,
  Users,
} from 'lucide-react';
import {
  TIER_META,
  SNACK_COMBOS,
  CONVENIENCE_FEE_PER_SEAT,
  formatINR,
} from '../data/theaterData';

function BookingPanel({
  showtime,
  activeSeat,
  viewMode,
  viewMetrics,
  selectedSeats,
  onFocusSeat,
  onRemoveSeat,
  onQuickPick,
  onShareSeat,
  onOpenSeatMap,
  snackCounts,
  onUpdateSnack,
  onConfirmBooking,
  isSignedIn = true,
  holdSecondsLeft,
  targetSeatCount = 2,
  onChangeTargetSeatCount,
  onStartGroupRoom,
  groupRoomBusy = false,
}) {
  const [snacksExpanded, setSnacksExpanded] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const [partySize, setPartySize] = useState(targetSeatCount);

  React.useEffect(() => {
    setPartySize(targetSeatCount);
  }, [targetSeatCount]);
  const [shareMsg, setShareMsg] = useState('');

  const handleCopySeatLink = async () => {
    if (!onShareSeat || !activeSeat) return;
    const status = await onShareSeat(activeSeat);
    if (status) {
      setShareMsg(status);
      setTimeout(() => setShareMsg(''), 2200);
    }
  };

  const seatSubtotal = selectedSeats.reduce((sum, s) => sum + s.price, 0);
  const snackSubtotal = SNACK_COMBOS.reduce(
    (sum, item) => sum + (snackCounts[item.id] || 0) * item.price,
    0
  );
  const totalSnacks = Object.values(snackCounts).reduce((a, b) => a + b, 0);
  const serviceFee =
    selectedSeats.length > 0 ? selectedSeats.length * CONVENIENCE_FEE_PER_SEAT : 0;
  const total = seatSubtotal + snackSubtotal + serviceFee;

  const holdMins = String(Math.floor((holdSecondsLeft || 0) / 60)).padStart(2, '0');
  const holdSecs = String((holdSecondsLeft || 0) % 60).padStart(2, '0');

  const activeTierLabel = activeSeat
    ? activeSeat.isCouplePod
      ? 'VIP Sofa Pod'
      : TIER_META[activeSeat.tier].label
    : '';

  const angleText = viewMetrics
    ? Math.abs(viewMetrics.horizontalOffsetDeg) <= 6
      ? 'Dead Center'
      : `${Math.abs(viewMetrics.horizontalOffsetDeg)}° ${viewMetrics.offsetDirection}`
    : 'Dead Center';

  return (
    <aside className="booking-panel stitch-sidebar">
      <div className="stitch-cards-stack">
        {/* Card 1: Find Seats + 3x2 Circular Ring Legend */}
        <section className="stitch-card">
          <div className="stitch-card-head">
            <h2>
              Find Seats ({selectedSeats.length}/{targetSeatCount})
            </h2>
            {onChangeTargetSeatCount && (
              <button
                type="button"
                className="stitch-legend-toggle"
                onClick={onChangeTargetSeatCount}
                style={{ display: 'inline-flex' }}
              >
                <span>{targetSeatCount} {targetSeatCount === 1 ? 'Seat' : 'Seats'} • Edit</span>
              </button>
            )}
            <button
              type="button"
              className="stitch-legend-toggle"
              onClick={() => setLegendOpen((v) => !v)}
            >
              <span>Seat Key</span>
              {legendOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>

          <div className="stitch-party-bar">
            <div className="party-stepper">
              <span className="stitch-muted-label">Guests</span>
              <div className="stitch-qty-stepper">
                <button
                  type="button"
                  onClick={() => setPartySize((n) => Math.max(1, n - 1))}
                  aria-label="Decrease guests"
                >
                  <Minus size={12} />
                </button>
                <span>{partySize}</span>
                <button
                  type="button"
                  onClick={() => setPartySize((n) => Math.min(6, n + 1))}
                  aria-label="Increase guests"
                >
                  <Plus size={12} />
                </button>
              </div>
            </div>
            <button
              type="button"
              className="stitch-best-party-btn"
              onClick={() => onQuickPick('party', partySize)}
            >
              Best Seats ({partySize})
            </button>
          </div>

          <div className="stitch-quick-grid">
            <button
              type="button"
              className="stitch-qp-btn emerald"
              onClick={() => onQuickPick('sweetspot')}
            >
              Best View
            </button>
            <button
              type="button"
              className="stitch-qp-btn slate"
              onClick={() => onQuickPick('pair')}
            >
              2 Together
            </button>
            <button
              type="button"
              className="stitch-qp-btn gold"
              onClick={() => onQuickPick('couple')}
            >
              VIP Pod
            </button>
          </div>
          <div className="stitch-group-row">
            <span className="stitch-muted-label">Group:</span>
            <button
              type="button"
              className="stitch-group-chip"
              onClick={() => onQuickPick('group3')}
            >
              3 Together
            </button>
            <button
              type="button"
              className="stitch-group-chip"
              onClick={() => onQuickPick('group4')}
            >
              4 Together
            </button>
            <button
              type="button"
              className="stitch-group-chip"
              onClick={() => onQuickPick('group6')}
            >
              6 Together
            </button>
          </div>

          <div className={`stitch-legend-grid ${legendOpen ? 'mobile-open' : ''}`}>
            <div className="legend-item">
              <span className="stitch-dot picked" />
              <span>Picked</span>
            </div>
            <div className="legend-item">
              <span className="stitch-dot booked" />
              <span>Booked</span>
            </div>
            <div className="legend-item">
              <span className="stitch-dot ring-silver" />
              <span>Silver Front</span>
            </div>
            <div className="legend-item">
              <span className="stitch-dot ring-classic" />
              <span>Standard</span>
            </div>
            <div className="legend-item">
              <span className="stitch-dot ring-exec" />
              <span>Executive</span>
            </div>
            <div className="legend-item">
              <span className="stitch-dot ring-vip" />
              <span>VIP Recliner</span>
            </div>
          </div>
        </section>

        {/* Card 2: Active Seat Sightline Metrics (Distance / Angle / Posture) */}
        {activeSeat && viewMetrics && (
          <section className="stitch-card">
            <div className="stitch-card-head">
              <h2>
                Seat {activeSeat.id} — {activeTierLabel} •{' '}
                {formatINR(activeSeat.price)}
              </h2>
            </div>

            <div className={`stitch-verdict-badge tone-${viewMetrics.verdictTone}`}>
              {viewMetrics.verdictTone === 'warn' ? (
                <AlertTriangle size={14} />
              ) : (
                <CheckCircle2 size={14} />
              )}
              <span>
                {activeSeat.isBest3DZone
                  ? 'Best 3D Viewing Zone (Rows F–I)'
                  : viewMetrics.verdict}
              </span>
            </div>

            <div className="stitch-stat-grid">
              <div className="stitch-stat-box">
                <small>Distance</small>
                <strong>{viewMetrics.distanceMeters}m</strong>
              </div>
              <div className="stitch-stat-box">
                <small>Angle</small>
                <strong className={Math.abs(viewMetrics.horizontalOffsetDeg) <= 6 ? 'emerald-text' : ''}>
                  {angleText}
                </strong>
              </div>
              <div className="stitch-stat-box">
                <small>Posture</small>
                <strong>{viewMetrics.comfortLabel}</strong>
              </div>
            </div>

            <div className="stitch-seat-actions-row">
              {viewMode === 'hall' && !activeSeat.isOccupied && (
                <button
                  type="button"
                  className="stitch-preview-btn"
                  onClick={() => onFocusSeat(activeSeat)}
                >
                  <Eye size={16} />
                  <span>Sit in {activeSeat.id}</span>
                </button>
              )}
              {onShareSeat && (
                <button
                  type="button"
                  className="stitch-share-seat-btn"
                  onClick={handleCopySeatLink}
                  title="Copy shareable link to preview this exact 3D seat"
                >
                  <Share2 size={15} />
                  <span>{shareMsg || 'Share View'}</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* Card 3: Your Tickets */}
        <section className="stitch-card">
          <div className="stitch-card-head">
            <div className="stitch-tickets-title">
              <h2>Your Tickets ({selectedSeats.length})</h2>
              {selectedSeats.length > 0 && holdSecondsLeft > 0 && (
                <span className={`stitch-timer-pill ${holdSecondsLeft < 60 ? 'urgent' : ''}`}>
                  <Clock size={11} />
                  <span>
                    {holdMins}:{holdSecs}
                  </span>
                </span>
              )}
            </div>

            {onOpenSeatMap && (
              <button
                type="button"
                className="stitch-map-link"
                onClick={onOpenSeatMap}
              >
                <Compass size={12} />
                <span>360° Map</span>
              </button>
            )}
          </div>

          {selectedSeats.length === 0 ? (
            <div className="empty-seats-clean">
              Tap any open 3D chair or use Quick Pick above.
            </div>
          ) : (
            <div className="stitch-ticket-list">
              {selectedSeats.map((seat) => {
                const isFocused = activeSeat?.id === seat.id;
                const tierShort = seat.isCouplePod
                  ? 'VIP Pod'
                  : TIER_META[seat.tier].label.split(' ')[0];
                return (
                  <div
                    key={seat.id}
                    className={`stitch-ticket-stub ${isFocused ? 'focused' : ''}`}
                    style={{ '--stub-accent': TIER_META[seat.tier].color }}
                  >
                    <button
                      type="button"
                      className="stitch-stub-focus"
                      onClick={() => onFocusSeat(seat)}
                      title={`Preview from Seat ${seat.id}`}
                    >
                      <span className="stitch-stub-title">
                        <strong>{seat.id}</strong>{' '}
                        <small>• {tierShort}</small>
                      </span>
                      <span className="stitch-stub-price">{formatINR(seat.price)}</span>
                    </button>
                    <button
                      type="button"
                      className="stitch-stub-del"
                      onClick={() => onRemoveSeat(seat)}
                      aria-label={`Remove seat ${seat.id}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Card 4: Cinema Snacks */}
        <section className="stitch-card">
          <div className="stitch-card-head desktop-only-head">
            <h2>Cinema Snacks</h2>
            <span className="emerald-caption">
              {totalSnacks > 0 ? 'Added in 3D cupholder' : 'Optional combos'}
            </span>
          </div>

          <button
            type="button"
            className="stitch-snacks-mobile-toggle"
            onClick={() => setSnacksExpanded((v) => !v)}
          >
            <div className="snack-trigger-left">
              <Popcorn size={17} color="#f0c04d" />
              <div>
                <strong>Cinema Snacks</strong>
                <small>
                  {totalSnacks > 0
                    ? `${totalSnacks} item(s) • ${formatINR(snackSubtotal)}`
                    : 'Butter Popcorn, Pepsi & Nachos'}
                </small>
              </div>
            </div>
            {snacksExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          <div className={`stitch-snack-items ${snacksExpanded ? 'mobile-open' : ''}`}>
            {SNACK_COMBOS.map((snack) => {
              const count = snackCounts[snack.id] || 0;
              return (
                <div key={snack.id} className="stitch-snack-row">
                  <div className="snack-info">
                    <span className="snack-name">{snack.name}</span>
                    <span className="snack-price">{formatINR(snack.price)}</span>
                  </div>

                  {count > 0 ? (
                    <div className="stitch-qty-stepper">
                      <button
                        type="button"
                        onClick={() => onUpdateSnack(snack.id, -1)}
                        aria-label={`Decrease ${snack.name}`}
                      >
                        <Minus size={13} />
                      </button>
                      <span>{count}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateSnack(snack.id, 1)}
                        aria-label={`Increase ${snack.name}`}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="stitch-add-snack-btn"
                      onClick={() => onUpdateSnack(snack.id, 1)}
                    >
                      + Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Card 5: Checkout Footer */}
        <section className="stitch-card stitch-checkout-card">
          <div className="price-lines">
            <div>
              <span>
                Tickets ({selectedSeats.length}) • {showtime}
              </span>
              <span>{formatINR(seatSubtotal)}</span>
            </div>
            {snackSubtotal > 0 && (
              <div>
                <span>Snacks</span>
                <span>{formatINR(snackSubtotal)}</span>
              </div>
            )}
            <div>
              <span>Convenience Fee</span>
              <span>{formatINR(serviceFee)}</span>
            </div>
            <div className="stitch-divider" />
            <div className="price-total">
              <span>Total</span>
              <strong>{formatINR(total)}</strong>
            </div>
          </div>

          <button
            type="button"
            className="stitch-pay-cta"
            disabled={selectedSeats.length === 0}
            onClick={() => onConfirmBooking(total)}
          >
            {selectedSeats.length > 0 && !isSignedIn && <Lock size={15} />}
            <span>
              {selectedSeats.length === 0
                ? 'Select a Seat to Continue'
                : !isSignedIn
                  ? `Sign In to Book • ${formatINR(total)}`
                  : `Proceed to Payment • ${formatINR(total)}`}
            </span>
            {selectedSeats.length > 0 && <ArrowRight size={17} />}
          </button>

          {onStartGroupRoom && (
            <button
              type="button"
              className="stitch-group-room-launch-btn"
              disabled={groupRoomBusy}
              onClick={onStartGroupRoom}
            >
              <Users size={15} />
              <span>
                {groupRoomBusy ? 'Creating Group Room…' : 'Watch With Friends (Split Pay)'}
              </span>
            </button>
          )}
        </section>
      </div>

      {/* Mobile Sticky Bottom Checkout Bar */}
      <div className="mobile-sticky-checkout stitch-mobile-dock">
        <div className="mobile-sticky-summary">
          <strong>
            {selectedSeats.length > 0
              ? selectedSeats.map((s) => s.id).join(', ')
              : 'No seats picked'}
          </strong>
          <small>
            {selectedSeats.length > 0 ? (
              <>
                {formatINR(total)} incl. fee
                {holdSecondsLeft > 0 && (
                  <span className="dock-timer">
                    {' '}
                    • {holdMins}:{holdSecs}
                  </span>
                )}
              </>
            ) : (
              'Tap any chair or Seat Map'
            )}
          </small>
        </div>
        <button
          type="button"
          className="mobile-sticky-btn"
          disabled={selectedSeats.length === 0}
          onClick={() => onConfirmBooking(total)}
        >
          {selectedSeats.length > 0 && !isSignedIn ? <Lock size={14} /> : <Ticket size={15} />}
          <span>
            {selectedSeats.length === 0
              ? 'Pick Seat'
              : !isSignedIn
                ? `Sign In • ${formatINR(total)}`
                : `Pay ${formatINR(total)}`}
          </span>
          {selectedSeats.length > 0 && <ArrowRight size={15} />}
        </button>
      </div>
    </aside>
  );
}

export default React.memo(BookingPanel);
