import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  X,
  Calendar,
  Clock,
  MapPin,
  Armchair,
  Share2,
  Download,
  CalendarPlus,
  Mail,
} from 'lucide-react';
import { formatINR } from '../data/theaterData';
import { apiResendTicketEmail, isStaticHostingWithoutBackend } from '../utils/api';

function buildQrGrid(payloadString) {
  const str = String(payloadString || 'CINEMYSHOW-TICKET');
  let seed = 2166136261;
  for (let i = 0; i < str.length; i++) {
    seed ^= str.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const modules = [];
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const inTopLeft = x < 7 && y < 7;
      const inTopRight = x >= 14 && y < 7;
      const inBottomLeft = x < 7 && y >= 14;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      seed = (Math.imul(seed ^ (x + y * 31), 1664525) + 1013904223) >>> 0;
      if ((seed & 1) === 1) {
        modules.push({ x, y });
      }
    }
  }
  return modules;
}

function drawTicketPassPng({ booking, bookingId, qrModules }) {
  const canvas = document.createElement('canvas');
  canvas.width = 860;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');

  // Obsidian background
  const grad = ctx.createLinearGradient(0, 0, 860, 420);
  grad.addColorStop(0, '#11131b');
  grad.addColorStop(1, '#1d1f27');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 860, 420);

  // Subtle coral left stripe & holographic ribbon
  ctx.fillStyle = '#ff506d';
  ctx.fillRect(0, 0, 12, 420);
  ctx.fillStyle = 'rgba(78, 222, 163, 0.16)';
  ctx.fillRect(36, 26, 520, 32);

  ctx.fillStyle = '#4edea3';
  ctx.font = 'bold 14px Inter, sans-serif';
  ctx.fillText(
    `CINEMYSHOW 3D M-TICKET  •  ${booking.auditorium?.shortFormat || '3D'}  •  #${bookingId}`,
    50,
    47
  );

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Space Grotesk", sans-serif';
  ctx.fillText(booking.movie?.title || 'Movie Ticket', 36, 108);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '18px Inter, sans-serif';
  ctx.fillText(
    `${booking.theater?.name || 'Cinema'}  •  ${booking.auditorium?.name || ''}`,
    36,
    144
  );

  const seatStr = (booking.seats || []).map((s) => s.id).join(', ');
  const metaRows = [
    ['DATE', booking.dateLabel || 'Today'],
    ['SHOWTIME', booking.showtime || '9:15 PM'],
    ['SEATS', seatStr],
    ['TOTAL PAID', `${formatINR(booking.total)} (${booking.paymentMethod || 'UPI'})`],
  ];

  metaRows.forEach(([label, val], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 36 + col * 265;
    const y = 205 + row * 78;
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px Inter, sans-serif';
    ctx.fillText(label, x, y);
    ctx.fillStyle = idx === 2 ? '#f0c04d' : '#e1e2ed';
    ctx.font = 'bold 21px Inter, sans-serif';
    ctx.fillText(String(val), x, y + 28);
  });

  // Dashed tear line
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(590, 24);
  ctx.lineTo(590, 396);
  ctx.stroke();
  ctx.setLineDash([]);

  // QR block on right stub
  const qrX = 635;
  const qrY = 76;
  const cell = 8;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX - 12, qrY - 12, 21 * cell + 24, 21 * cell + 24);

  const drawFinder = (fx, fy) => {
    ctx.fillStyle = '#0c0e15';
    ctx.fillRect(qrX + fx * cell, qrY + fy * cell, 5 * cell, 5 * cell);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX + (fx + 1) * cell, qrY + (fy + 1) * cell, 3 * cell, 3 * cell);
    ctx.fillStyle = '#0c0e15';
    ctx.fillRect(qrX + (fx + 2) * cell, qrY + (fy + 2) * cell, cell, cell);
  };
  drawFinder(1, 1);
  drawFinder(15, 1);
  drawFinder(1, 15);

  ctx.fillStyle = '#0c0e15';
  qrModules.forEach((m) => {
    ctx.fillRect(qrX + m.x * cell, qrY + m.y * cell, cell, cell);
  });

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText(`PASS #${bookingId}`, 652, 305);
  ctx.font = '12px Inter, sans-serif';
  ctx.fillText('Scan at Audi Entry', 666, 330);

  return canvas.toDataURL('image/png');
}

function buildCalendarIcs({ booking, bookingId }) {
  const now = new Date();
  const baseDate = new Date(now);
  if (String(booking.dateId).toLowerCase() === 'tomorrow') {
    baseDate.setDate(baseDate.getDate() + 1);
  }
  const match = String(booking.showtime || '9:15 PM').match(/(\d+):(\d+)\s*(AM|PM)/i);
  let hrs = match ? Number(match[1]) : 21;
  const mins = match ? Number(match[2]) : 15;
  const ampm = match ? match[3].toUpperCase() : 'PM';
  if (ampm === 'PM' && hrs < 12) hrs += 12;
  if (ampm === 'AM' && hrs === 12) hrs = 0;

  baseDate.setHours(hrs, mins, 0, 0);
  const endDate = new Date(baseDate.getTime() + 150 * 60000);
  const toIcsDate = (d) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

  const seatsStr = (booking.seats || []).map((s) => s.id).join(', ');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CineMyShow 3D//M-Ticket//EN',
    'BEGIN:VEVENT',
    `UID:${bookingId}@cinemyshow3d`,
    `DTSTAMP:${toIcsDate(now)}`,
    `DTSTART:${toIcsDate(baseDate)}`,
    `DTEND:${toIcsDate(endDate)}`,
    `SUMMARY:${booking.movie?.title || 'Movie'} (${booking.auditorium?.shortFormat || '3D'})`,
    `LOCATION:${booking.theater?.name || 'Cinema'} - ${booking.auditorium?.name || ''}`,
    `DESCRIPTION:Booking ID #${bookingId} | Seats: ${seatsStr} | Paid ${formatINR(booking.total)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export default function TicketModal({ booking, onClose }) {
  const [sharedMsg, setSharedMsg] = useState('');

  const qrPayload = useMemo(() => {
    if (!booking) return '';
    return (
      booking.qrPayload ||
      JSON.stringify({
        v: 1,
        bookingId: booking.bookingId || booking.confirmationCode,
        movie: booking.movie?.title,
        theater: booking.theater?.name,
        showtime: booking.showtime,
        date: booking.dateLabel || 'Today',
        seats: (booking.seats || []).map((s) => s.id),
      })
    );
  }, [booking]);

  const qrModules = useMemo(() => buildQrGrid(qrPayload), [qrPayload]);

  if (!booking) return null;

  const bookingId = booking.bookingId || booking.confirmationCode;

  const handleShare = async () => {
    const text = `M-Ticket Confirmed (#${bookingId}) — ${booking.movie.title} at ${
      booking.theater?.name || 'Cinema'
    }, ${booking.dateLabel || 'Today'} ${booking.showtime}. Seats: ${booking.seats
      .map((s) => s.id)
      .join(', ')}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${booking.movie.title} M-Ticket`, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setSharedMsg('Copied M-Ticket & QR pass!');
        setTimeout(() => setSharedMsg(''), 2000);
      }
    } catch {
      // user canceled share
    }
  };

  const handleDownloadPng = () => {
    const dataUrl = drawTicketPassPng({ booking, bookingId, qrModules });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `CineMyShow-${bookingId}.png`;
    a.click();
    setSharedMsg('Downloaded M-Ticket PNG pass!');
    setTimeout(() => setSharedMsg(''), 2000);
  };

  const handleDownloadCalendar = () => {
    const ics = buildCalendarIcs({ booking, bookingId });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `CineMyShow-${bookingId}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    setSharedMsg('Calendar reminder (.ics) saved!');
    setTimeout(() => setSharedMsg(''), 2000);
  };

  const handleEmailPass = async () => {
    if (isStaticHostingWithoutBackend()) {
      setSharedMsg('Ticket saved to account — add VITE_API_BASE_URL + RESEND_API_KEY to email passes.');
      setTimeout(() => setSharedMsg(''), 3200);
      return;
    }
    try {
      const res = await apiResendTicketEmail(bookingId, booking.userEmail);
      if (res?.delivered) {
        setSharedMsg(`E-Ticket sent to ${booking.userEmail}!`);
      } else {
        setSharedMsg(res?.reason || res?.error || 'Pass synced — save PNG or Calendar above.');
      }
      setTimeout(() => setSharedMsg(''), 3200);
    } catch {
      setSharedMsg('Could not reach email service — save PNG or Calendar above.');
      setTimeout(() => setSharedMsg(''), 2800);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="ticket-modal">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close ticket confirmation"
        >
          <X size={18} />
        </button>

        <div className="ticket-header">
          <div className="ticket-success-icon">
            <CheckCircle2 size={28} />
          </div>
          <h2>You’re in.</h2>
          <p>
            Seats {booking.seats.map((s) => s.id).join(' & ')} at{' '}
            {booking.theater?.name || booking.cinema?.name || 'CineMyShow Hall'} are confirmed.
          </p>
        </div>

        <div className="ticket-pass">
          <div className="ticket-spatial-preview" aria-hidden="true">
            <svg viewBox="0 0 360 118" fill="none">
              <defs>
                <linearGradient id="tktScrGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#0E2A4A" />
                  <stop offset="55%" stopColor="#2A3F8F" />
                  <stop offset="100%" stopColor="#C9733A" />
                </linearGradient>
              </defs>
              <path
                d="M36 14 Q180 34 324 14 L324 76 Q180 58 36 76 Z"
                fill="url(#tktScrGrad)"
              />
              <circle cx="238" cy="48" r="15" fill="#101522" opacity="0.65" />
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <rect
                  key={i}
                  x={18 + i * 48}
                  y="86"
                  width="38"
                  height="36"
                  rx="12"
                  fill="#141823"
                  stroke="#2A3142"
                  strokeWidth="1.2"
                />
              ))}
            </svg>
            <span className="format-badge ticket-spatial-chip">
              Your view from {booking.seats[0]?.id || 'Seat'}
            </span>
          </div>

          <div className="ticket-pass-top">
            <span className="format-badge">
              {booking.auditorium.shortFormat || booking.movie.format}
            </span>
            <span className="booking-ref">ID #{bookingId}</span>
          </div>

          <h3>{booking.movie.title}</h3>
          <p className="ticket-sub">
            {booking.theater?.name ? `${booking.theater.name} • ` : ''}
            {booking.auditorium.name}
          </p>

          <div className="ticket-meta-grid">
            <div>
              <Calendar size={14} />
              <span>{booking.dateLabel || 'Today'}</span>
            </div>
            <div>
              <Clock size={14} />
              <span>{booking.showtime}</span>
            </div>
            <div>
              <MapPin size={14} />
              <span>Hall {booking.auditorium.id.toUpperCase()}</span>
            </div>
            <div>
              <Armchair size={14} />
              <span>{booking.seats.map((s) => s.id).join(', ')}</span>
            </div>
          </div>

          {booking.hasSnacks && (
            <div className="snack-pickup-note">
              Popcorn &amp; drinks ready at Express Counter 15 mins before showtime.
            </div>
          )}

          <div className="ticket-perforation" />

          <div className="ticket-qr-row">
            <svg
              width="78"
              height="78"
              viewBox="0 0 21 21"
              className="ticket-qr"
              aria-label="Digital Ticket QR Code"
            >
              <rect width="21" height="21" fill="#ffffff" rx="2" />
              <rect x="1" y="1" width="5" height="5" fill="#0c0e15" />
              <rect x="2" y="2" width="3" height="3" fill="#ffffff" />
              <rect x="3" y="3" width="1" height="1" fill="#0c0e15" />
              <rect x="15" y="1" width="5" height="5" fill="#0c0e15" />
              <rect x="16" y="2" width="3" height="3" fill="#ffffff" />
              <rect x="17" y="3" width="1" height="1" fill="#0c0e15" />
              <rect x="1" y="15" width="5" height="5" fill="#0c0e15" />
              <rect x="2" y="16" width="3" height="3" fill="#ffffff" />
              <rect x="3" y="17" width="1" height="1" fill="#0c0e15" />
              {qrModules.map((m) => (
                <rect
                  key={`${m.x}-${m.y}`}
                  x={m.x}
                  y={m.y}
                  width="0.95"
                  height="0.95"
                  fill="#0c0e15"
                />
              ))}
            </svg>
            <div className="ticket-total-box">
              <span>Entry Gate • Hall {booking.auditorium.id.toUpperCase()}</span>
              <strong>{formatINR(booking.total)} Paid</strong>
              <small>
                Show this QR at Level 2 Gate •{' '}
                {booking.paymentMethod ? `${booking.paymentMethod} • ` : ''}
                {booking.promoCode ? `Promo ${booking.promoCode}` : 'Verified Digital Pass'}
              </small>
            </div>
          </div>

          <div className="ticket-qr-payload" title={qrPayload}>
            QR Token: <code>{bookingId}</code> • {booking.seats.map((s) => s.id).join(',')}
          </div>
        </div>

        {sharedMsg && (
          <div className="promo-msg success" style={{ marginBottom: 10 }}>
            {sharedMsg}
          </div>
        )}

        <div className="ticket-export-grid four-col">
          <button type="button" className="quick-auth-btn" onClick={handleDownloadPng}>
            <Download size={14} />
            <span>Save PNG</span>
          </button>
          <button type="button" className="quick-auth-btn" onClick={handleDownloadCalendar}>
            <CalendarPlus size={14} />
            <span>Calendar</span>
          </button>
          <button type="button" className="quick-auth-btn" onClick={handleEmailPass}>
            <Mail size={14} />
            <span>Email</span>
          </button>
          <button type="button" className="quick-auth-btn" onClick={handleShare}>
            <Share2 size={14} />
            <span>Share</span>
          </button>
        </div>

        <button
          type="button"
          className="done-btn"
          style={{ width: '100%', marginTop: 8 }}
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>
  );
}
