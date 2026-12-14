import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Copy,
  Check,
  MessageCircle,
  Lock,
  Clock,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  CreditCard,
  Ticket,
  Glasses,
  Popcorn,
  Plus,
  Minus,
  Zap,
  ArrowLeft,
} from 'lucide-react';
import { SNACK_COMBOS, formatINR } from '../data/theaterData';

export const NEON_BADGES = {
  cyan: { label: 'Cyan', hex: '#06b6d4', bg: 'rgba(6, 182, 212, 0.16)', border: 'rgba(6, 182, 212, 0.55)' },
  magenta: { label: 'Magenta', hex: '#ec4899', bg: 'rgba(236, 72, 153, 0.16)', border: 'rgba(236, 72, 153, 0.55)' },
  lime: { label: 'Lime', hex: '#84cc16', bg: 'rgba(132, 204, 22, 0.16)', border: 'rgba(132, 204, 22, 0.55)' },
  amber: { label: 'Amber', hex: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)', border: 'rgba(245, 158, 11, 0.55)' },
};

const GLASSES_PRICE = 50;

export default function GroupRoomPanel({
  room,
  participants = [],
  currentParticipant,
  seatError = '',
  conflictData = null,
  busyAction = '',
  liveSyncActive = false,
  onJoinRoom,
  onLockRoom,
  onSwapConflictedSeat,
  onUpdateAddons,
  onPayShare,
  onSimulateAllPaid,
  onViewTicketPass,
  onExitRoom,
  onStartNewRoom,
}) {
  const [nicknameInput, setNicknameInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [addonsOpen, setAddonsOpen] = useState(false);
  const [simulateToggle, setSimulateToggle] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const roomCode = room?.room_code || '';
  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined' || !roomCode) return '';
    return `${window.location.origin}/room/${roomCode}`;
  }, [roomCode]);

  const secondsLeft = useMemo(() => {
    if (room?.status !== 'locked_for_payment' || !room?.expires_at) return 0;
    return Math.max(0, Math.floor((Number(room.expires_at) - nowMs) / 1000));
  }, [room?.status, room?.expires_at, nowMs]);

  const countdownText = useMemo(() => {
    const m = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const s = String(secondsLeft % 60).padStart(2, '0');
    return `${m}:${s}`;
  }, [secondsLeft]);

  const handleCopyInvite = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const whatsappUrl = useMemo(() => {
    if (!shareUrl) return '#';
    const text = `Join my live 3D seat room for ${room?.movie?.title || 'our movie'} (${room?.showtime || ''}) and pick your own seat & pay your split share (₹0 hidden fee): ${shareUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [shareUrl, room?.movie?.title, room?.showtime]);

  const isHost = Boolean(
    currentParticipant &&
      (participants[0]?.id === currentParticipant.id ||
        currentParticipant.participant_name?.toLowerCase() === room?.host_name?.toLowerCase())
  );

  const totalClaimedSeats = participants.reduce(
    (sum, p) => sum + (p.selected_seats?.length || 0),
    0
  );
  const totalGroupDue = participants.reduce((sum, p) => sum + Number(p.amount_due || 0), 0);

  if (!room) {
    return (
      <aside className="booking-panel stitch-sidebar group-room-sidebar">
        <div className="stitch-cards-stack">
          <section className="stitch-card">
            <div className="empty-seats-clean">Loading live group room…</div>
          </section>
        </div>
      </aside>
    );
  }

  return (
    <aside className="booking-panel stitch-sidebar group-room-sidebar">
      <div className="stitch-cards-stack">
        {/* Room Header + 6-char Share Code */}
        <section className="stitch-card group-room-header-card">
          <div className="stitch-card-head">
            <div className="group-room-title-cluster">
              <span className="group-room-badge">
                <Users size={13} />
                <span>GROUP ROOM</span>
              </span>
              <strong className="group-room-code">{roomCode}</strong>
            </div>

            <span className={`group-sync-pill ${liveSyncActive ? 'live' : ''}`}>
              <span className="db-live-dot" />
              <span>{liveSyncActive ? 'Live Room' : 'Syncing'}</span>
            </span>
          </div>

          <p className="group-room-subtext">
            {room.movie?.title} • {room.theater?.name} • {room.date_label} {room.showtime}
          </p>

          <div className="group-share-row">
            <button
              type="button"
              className="group-share-btn copy"
              onClick={handleCopyInvite}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Link Copied!' : `Copy /room/${roomCode}`}</span>
            </button>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="group-share-btn whatsapp"
            >
              <MessageCircle size={14} />
              <span>WhatsApp</span>
            </a>
          </div>

          {onExitRoom && (
            <button
              type="button"
              className="group-exit-link"
              onClick={onExitRoom}
            >
              <ArrowLeft size={12} />
              <span>Leave Group Room &amp; Book Solo</span>
            </button>
          )}
        </section>

        {/* Join Prompt if friend arrived cleanly via /room/XYZ123 */}
        {!currentParticipant && room.status !== 'expired' && room.status !== 'completed' && (
          <section className="stitch-card group-join-card">
            <div className="stitch-card-head">
              <h2>Enter Nickname to Pick Seats</h2>
            </div>
            <p className="group-room-subtext">
              Join <strong>{room.host_name}</strong>’s group to get a neon badge and claim your own 3D seat.
            </p>
            <form
              className="group-join-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (nicknameInput.trim()) onJoinRoom(nicknameInput.trim());
              }}
            >
              <input
                type="text"
                placeholder="Your name or nickname (e.g. Rahul)"
                value={nicknameInput}
                onChange={(e) => setNicknameInput(e.target.value)}
                maxLength={32}
                required
              />
              <button
                type="submit"
                className="stitch-pay-cta"
                disabled={busyAction === 'join' || !nicknameInput.trim()}
              >
                <span>{busyAction === 'join' ? 'Joining…' : 'Join & Pick Seats'}</span>
              </button>
            </form>
          </section>
        )}

        {/* Countdown Timer Banner when locked_for_payment */}
        {room.status === 'locked_for_payment' && (
          <section className={`stitch-card group-timer-banner ${secondsLeft < 60 ? 'urgent' : ''}`}>
            <div className="group-timer-row">
              <div className="group-timer-left">
                <Clock size={16} />
                <div>
                  <strong>Seats Locked for Split Payment</strong>
                  <small>Pay all shares before timer expires to confirm QR passes</small>
                </div>
              </div>
              <span className="group-timer-clock">{countdownText}</span>
            </div>
          </section>
        )}

        {room.status === 'expired' && (
          <section className="stitch-card group-expired-banner">
            <AlertTriangle size={18} color="#f59e0b" />
            <div>
              <strong>7-Minute Payment Lock Expired</strong>
              <p>Unpaid seat holds were automatically released back to open availability.</p>
            </div>
            {onStartNewRoom && (
              <button type="button" className="stitch-pay-cta" onClick={onStartNewRoom}>
                Create Fresh Room
              </button>
            )}
          </section>
        )}

        {/* Outside Conflict + Best 3D Viewing Zone Suggestion */}
        {conflictData?.suggestions?.length > 0 && (
          <section className="stitch-card group-conflict-card">
            <div className="group-conflict-head">
              <AlertTriangle size={16} color="#fb7185" />
              <strong>Seat Conflict Detected</strong>
            </div>
            <p className="group-room-subtext">{conflictData.error}</p>
            <div className="group-suggestions-list">
              {conflictData.suggestions.map((sug) => (
                <button
                  key={sug.oldSeatId}
                  type="button"
                  className="group-suggestion-btn"
                  disabled={busyAction === 'swap'}
                  onClick={() => onSwapConflictedSeat(sug.oldSeatId, sug.suggestedSeat)}
                >
                  <Sparkles size={14} color="#4edea3" />
                  <span>
                    Swap <s>{sug.oldSeatId}</s> →{' '}
                    <b>{sug.suggestedSeat.id}</b>{' '}
                    {sug.suggestedSeat.isBest3DZone ? '(Best 3D Viewing Zone)' : ''} •{' '}
                    {formatINR(sug.suggestedSeat.price)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {seatError && !conflictData?.suggestions?.length && (
          <div className="group-inline-alert">{seatError}</div>
        )}

        {/* Live Participants Roster + Split Payment Dashboard */}
        <section className="stitch-card">
          <div className="stitch-card-head">
            <h2>
              Friends &amp; Split Bill ({participants.length})
            </h2>
            <span className="group-zero-fee-pill">₹0 Hidden Fee</span>
          </div>

          {room.status === 'selecting' && currentParticipant && (
            <p className="group-hint-line">
              Tap seats on the 3D hall or Quick Map — your picks show in{' '}
              <b style={{ color: NEON_BADGES[currentParticipant.avatar_color]?.hex }}>
                {NEON_BADGES[currentParticipant.avatar_color]?.label}
              </b>
              .
            </p>
          )}

          <div className="group-participants-list">
            {participants.map((p, idx) => {
              const badge = NEON_BADGES[p.avatar_color] || NEON_BADGES.cyan;
              const isMe = currentParticipant?.id === p.id;
              const isPaid = p.payment_status === 'paid';
              const seatIds = (p.selected_seats || []).map((s) => s.id);
              const glassesQty = Number(p.addons?.glasses3d || 0);
              const snackEntries = Object.entries(p.addons?.snacks || {}).filter(
                ([, q]) => Number(q) > 0
              );

              return (
                <div
                  key={p.id}
                  className={`group-participant-card ${isMe ? 'me' : ''}`}
                  style={{ '--neon-color': badge.hex, '--neon-bg': badge.bg, '--neon-border': badge.border }}
                >
                  <div className="group-part-top">
                    <div className="group-part-identity">
                      <span
                        className="group-neon-avatar"
                        style={{ backgroundColor: badge.hex }}
                      >
                        {p.participant_name.slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <strong>
                          {p.participant_name}
                          {idx === 0 && <em className="group-host-tag">Host</em>}
                          {isMe && <em className="group-you-tag">You</em>}
                        </strong>
                        <div className="group-part-seats">
                          {seatIds.length > 0 ? (
                            seatIds.map((sid) => (
                              <span key={sid} className="group-seat-pill">
                                {sid}
                              </span>
                            ))
                          ) : (
                            <small className="group-no-seat">No seats selected yet</small>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="group-part-right">
                      <strong className="group-part-amount">{formatINR(p.amount_due)}</strong>
                      {room.status === 'locked_for_payment' || room.status === 'completed' ? (
                        <span className={`group-pay-status ${isPaid ? 'paid' : 'waiting'}`}>
                          {isPaid ? 'Paid ✓' : 'Waiting to Pay'}
                        </span>
                      ) : (
                        <span className="group-pay-status picking">Selecting</span>
                      )}
                    </div>
                  </div>

                  {(glassesQty > 0 || snackEntries.length > 0) && (
                    <div className="group-part-addons-summary">
                      {glassesQty > 0 && <span>{glassesQty}× 3D Glasses</span>}
                      {snackEntries.map(([sid, q]) => {
                        const combo = SNACK_COMBOS.find((c) => c.id === sid);
                        return (
                          <span key={sid}>
                            {q}× {combo?.name?.split(' ')[0] || sid}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Per-friend Share Payment CTA */}
                  {room.status === 'locked_for_payment' && !isPaid && seatIds.length > 0 && isMe && (
                    <button
                      type="button"
                      className="stitch-pay-cta group-pay-share-btn"
                      disabled={busyAction === 'pay'}
                      onClick={() => onPayShare(p.id)}
                    >
                      <CreditCard size={15} />
                      <span>
                        {busyAction === 'pay'
                          ? 'Processing UPI…'
                          : `Pay My Share (UPI / Mock Pay) • ${formatINR(p.amount_due)}`}
                      </span>
                    </button>
                  )}

                  {/* Completed Holographic QR Ticket Button per participant */}
                  {room.status === 'completed' && p.booking_code && (
                    <div className="group-ticket-unlocked-row">
                      <span className="group-ticket-code">
                        <CheckCircle2 size={13} /> Pass #{p.booking_code}
                      </span>
                      <button
                        type="button"
                        className="group-view-qr-btn"
                        onClick={() => onViewTicketPass(p)}
                      >
                        <Ticket size={13} />
                        <span>View QR Pass</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Optional 3D Glasses & Snack Add-ons for Current Participant */}
        {currentParticipant &&
          currentParticipant.payment_status !== 'paid' &&
          (room.status === 'selecting' || room.status === 'locked_for_payment') && (
            <section className="stitch-card">
              <button
                type="button"
                className="stitch-snacks-mobile-toggle"
                style={{ display: 'flex' }}
                onClick={() => setAddonsOpen((v) => !v)}
              >
                <div className="snack-trigger-left">
                  <Glasses size={17} color="#3ee6f2" />
                  <div>
                    <strong>My 3D Glasses &amp; Snacks</strong>
                    <small>
                      Added only to {currentParticipant.participant_name}’s share (₹0 extra fee)
                    </small>
                  </div>
                </div>
                <span style={{ fontSize: '0.75rem', color: '#38bdf8', fontWeight: 700 }}>
                  {addonsOpen ? 'Hide' : 'Edit'}
                </span>
              </button>

              {addonsOpen && (
                <div className="group-addons-box">
                  <div className="stitch-snack-row">
                    <div className="snack-info">
                      <span className="snack-name">RealD / IMAX 3D Polarized Glasses</span>
                      <span className="snack-price">{formatINR(GLASSES_PRICE)}</span>
                    </div>
                    <div className="stitch-qty-stepper">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAddons({
                            ...currentParticipant.addons,
                            glasses3d: Math.max(0, Number(currentParticipant.addons?.glasses3d || 0) - 1),
                          })
                        }
                      >
                        <Minus size={12} />
                      </button>
                      <span>{currentParticipant.addons?.glasses3d || 0}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateAddons({
                            ...currentParticipant.addons,
                            glasses3d: Math.min(8, Number(currentParticipant.addons?.glasses3d || 0) + 1),
                          })
                        }
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  {SNACK_COMBOS.map((snack) => {
                    const qty = Number(currentParticipant.addons?.snacks?.[snack.id] || 0);
                    return (
                      <div key={snack.id} className="stitch-snack-row">
                        <div className="snack-info">
                          <span className="snack-name">
                            <Popcorn size={12} style={{ display: 'inline', marginRight: 5 }} />
                            {snack.name}
                          </span>
                          <span className="snack-price">{formatINR(snack.price)}</span>
                        </div>
                        <div className="stitch-qty-stepper">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAddons({
                                ...currentParticipant.addons,
                                snacks: {
                                  ...(currentParticipant.addons?.snacks || {}),
                                  [snack.id]: Math.max(0, qty - 1),
                                },
                              })
                            }
                          >
                            <Minus size={12} />
                          </button>
                          <span>{qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateAddons({
                                ...currentParticipant.addons,
                                snacks: {
                                  ...(currentParticipant.addons?.snacks || {}),
                                  [snack.id]: Math.min(8, qty + 1),
                                },
                              })
                            }
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

        {/* Group Checkout / Lock Controls */}
        <section className="stitch-card stitch-checkout-card">
          <div className="price-lines">
            <div>
              <span>Claimed Group Seats ({totalClaimedSeats})</span>
              <span>{formatINR(totalGroupDue)}</span>
            </div>
            <div>
              <span>Hidden Convenience Fee</span>
              <span style={{ color: '#4edea3', fontWeight: 700 }}>₹0</span>
            </div>
            <div className="stitch-divider" />
            <div className="price-total">
              <span>Group Total</span>
              <strong>{formatINR(totalGroupDue)}</strong>
            </div>
          </div>

          {room.status === 'selecting' && (
            <>
              {isHost ? (
                <button
                  type="button"
                  className="stitch-pay-cta"
                  disabled={totalClaimedSeats === 0 || busyAction === 'lock'}
                  onClick={onLockRoom}
                >
                  <Lock size={15} />
                  <span>
                    {busyAction === 'lock'
                      ? 'Locking Seats…'
                      : `Lock Seats & Split Bill (${totalClaimedSeats} Seats)`}
                  </span>
                </button>
              ) : (
                <div className="group-waiting-host">
                  Waiting for host <b>{room.host_name}</b> to click{' '}
                  <b>Lock Seats &amp; Split Bill</b>…
                </div>
              )}
            </>
          )}

          {room.status === 'locked_for_payment' && (
            <div className="group-demo-sim-box">
              <label className="group-sim-toggle">
                <input
                  type="checkbox"
                  checked={simulateToggle}
                  onChange={(e) => setSimulateToggle(e.target.checked)}
                />
                <span>Demo mode: Simulate all friends paid</span>
              </label>
              {simulateToggle && (
                <button
                  type="button"
                  className="stitch-pay-cta"
                  disabled={busyAction === 'pay'}
                  onClick={onSimulateAllPaid}
                >
                  <Zap size={15} />
                  <span>Simulate All Friends Paid → Unlock Tickets</span>
                </button>
              )}
            </div>
          )}

          {room.status === 'completed' && (
            <div className="group-completed-banner">
              <CheckCircle2 size={18} color="#4edea3" />
              <span>
                All group shares paid! Holographic QR tickets generated for every participant.
              </span>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
