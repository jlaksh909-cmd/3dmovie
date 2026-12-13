import React, { useState } from 'react';
import {
  X,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  Search,
  Calendar,
  Clock,
  MapPin,
  Armchair,
} from 'lucide-react';
import { apiVerifyBooking, hasLiveDatabaseSync } from '../utils/api';
import { formatINR } from '../data/theaterData';

function extractCodeFromInput(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed.bookingId) return String(parsed.bookingId).trim();
    } catch {
      // fall through
    }
  }
  return trimmed.replace(/^#/, '').toUpperCase();
}

export default function TicketVerifyModal({ isOpen, onClose, localTickets = [] }) {
  const [inputCode, setInputCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleVerify = async (e) => {
    e.preventDefault();
    const code = extractCodeFromInput(inputCode);
    if (!code) {
      setErrorMsg('Enter a Booking ID (e.g. CMS-XXXXXX) or paste a QR token JSON.');
      setResult(null);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setResult(null);

    if (!hasLiveDatabaseSync()) {
      const localMatch = localTickets.find(
        (t) =>
          String(t.bookingId || t.confirmationCode || '').toUpperCase() === code
      );
      if (localMatch) {
        setResult({ valid: true, provider: 'local', ticket: localMatch });
      } else {
        setErrorMsg(`No pass #${code} found in your saved passes on this device.`);
      }
      setLoading(false);
      return;
    }

    try {
      const res = await apiVerifyBooking(code);
      if (res?.ok && res.valid && res.ticket) {
        setResult(res);
      } else {
        setErrorMsg(res?.error || `No reservation found for #${code}.`);
      }
    } catch {
      const localMatch = localTickets.find(
        (t) =>
          String(t.bookingId || t.confirmationCode || '').toUpperCase() === code
      );
      if (localMatch) {
        setResult({ valid: true, provider: 'local', ticket: localMatch });
      } else {
        setErrorMsg(`Unable to reach server and #${code} was not in local passes.`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Verify M-Ticket QR">
      <div className="my-tickets-modal verify-modal">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close verifier"
        >
          <X size={18} />
        </button>

        <div className="my-tickets-head">
          <div className="my-tickets-icon">
            <QrCode size={20} />
          </div>
          <div>
            <h2>Verify M-Ticket &amp; QR Pass</h2>
            <p>Check ticket authenticity directly against Cloud Firestore.</p>
          </div>
        </div>

        <form className="verify-form" onSubmit={handleVerify}>
          <div className="input-wrap">
            <Search size={15} />
            <input
              type="text"
              placeholder="Enter Booking ID (e.g. CMS-8RYJVG) or QR JSON"
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
            />
          </div>
          <button type="submit" className="login-submit-btn verify-submit" disabled={loading}>
            <span>{loading ? 'Checking...' : 'Verify'}</span>
          </button>
        </form>

        {localTickets.length > 0 && (
          <div className="verify-quick-row">
            <small>Quick check your pass:</small>
            {localTickets.slice(0, 3).map((t) => {
              const code = t.bookingId || t.confirmationCode;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setInputCode(code)}
                >
                  #{code}
                </button>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div className="verify-result error">
            <AlertTriangle size={18} />
            <span>{errorMsg}</span>
          </div>
        )}

        {result?.ticket && (
          <div className="verify-result valid">
            <div className="verify-status-pill">
              <ShieldCheck size={16} />
              <span>VALID ENTRY PASS • {String(result.provider || 'cloud').toUpperCase()}</span>
            </div>
            <h3>{result.ticket.movie?.title}</h3>
            <p className="verify-sub">
              {result.ticket.theater?.name} • {result.ticket.auditorium?.name}
            </p>
            <div className="ticket-meta-grid">
              <div>
                <Calendar size={14} />
                <span>{result.ticket.dateLabel || 'Today'}</span>
              </div>
              <div>
                <Clock size={14} />
                <span>{result.ticket.showtime}</span>
              </div>
              <div>
                <MapPin size={14} />
                <span>Pass #{result.ticket.bookingId || result.ticket.confirmationCode}</span>
              </div>
              <div>
                <Armchair size={14} />
                <span>{(result.ticket.seats || []).map((s) => s.id).join(', ')}</span>
              </div>
            </div>
            <div className="verify-paid-line">
              Paid {formatINR(result.ticket.total)} via {result.ticket.paymentMethod || 'UPI'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
