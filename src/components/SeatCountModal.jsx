import React, { useState, useEffect } from 'react';
import { Armchair, Sparkles, X, ArrowRight } from 'lucide-react';
import { TIER_META, formatINR } from '../data/theaterData';

export default function SeatCountModal({
  isOpen,
  initialCount = 2,
  movie,
  theater,
  auditorium,
  showtime,
  availableCount = 0,
  tierPrices = null,
  onConfirmCount,
  onAutoPickBest,
  onClose,
}) {
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    if (isOpen) {
      setCount(Math.max(1, Math.min(8, Number(initialCount || 2))));
    }
  }, [isOpen, initialCount]);

  if (!isOpen) return null;

  const frontPrice = tierPrices?.front || 220;
  const stdPrice = tierPrices?.standard || 320;
  const execPrice = tierPrices?.prime || 460;
  const vipPrice = tierPrices?.vip || 680;

  return (
    <div
      className="modal-backdrop seat-count-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="How many seats"
    >
      <div className="seat-count-modal">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close seat count prompt"
        >
          <X size={18} />
        </button>

        <div className="seat-count-head">
          <span className="seat-count-kicker">SPATIAL SEAT SELECTION</span>
          <h2>How many seats?</h2>
          <p>
            {movie?.title} • {theater?.name} • {showtime}
          </p>
        </div>

        <div className="seat-count-visual" aria-hidden="true">
          <div className="seat-count-icons">
            {Array.from({ length: count }).map((_, idx) => (
              <span key={idx} className="seat-count-chair">
                <Armchair size={18} />
              </span>
            ))}
          </div>
          <small>
            {availableCount > 0 ? `${availableCount} seats available in ${auditorium?.name}` : auditorium?.name}
          </small>
        </div>

        <div className="seat-count-grid" role="radiogroup" aria-label="Number of seats">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={count === n}
              className={`seat-count-num ${count === n ? 'active' : ''}`}
              onClick={() => setCount(n)}
            >
              {n}
            </button>
          ))}
        </div>

        <div className="seat-count-tiers">
          <div>
            <small>{TIER_META.front.label}</small>
            <strong>{formatINR(frontPrice)}</strong>
            <span>Available</span>
          </div>
          <div>
            <small>{TIER_META.standard.label}</small>
            <strong>{formatINR(stdPrice)}</strong>
            <span>Available</span>
          </div>
          <div>
            <small>{TIER_META.prime.label}</small>
            <strong>{formatINR(execPrice)}</strong>
            <span>Best 3D</span>
          </div>
          <div>
            <small>{TIER_META.vip.label}</small>
            <strong>{formatINR(vipPrice)}</strong>
            <span>Recliner</span>
          </div>
        </div>

        <div className="seat-count-actions">
          {onAutoPickBest && (
            <button
              type="button"
              className="seat-count-auto-btn"
              onClick={() => onAutoPickBest(count)}
            >
              <Sparkles size={14} />
              <span>Auto-Pick Best {count}</span>
            </button>
          )}
          <button
            type="button"
            className="seat-count-confirm-btn"
            onClick={() => onConfirmCount(count)}
          >
            <span>Select {count} {count === 1 ? 'Seat' : 'Seats'}</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
