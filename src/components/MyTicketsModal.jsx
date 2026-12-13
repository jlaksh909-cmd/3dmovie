import React, { useState } from 'react';
import {
  X,
  Ticket,
  Calendar,
  Clock,
  MapPin,
  Armchair,
  QrCode,
  Trash2,
  Upload,
  Eye,
  Plus,
  Sparkles,
} from 'lucide-react';
import { formatINR } from '../data/theaterData';

const SAMPLE_BMS_TEXT = `BookMyShow Confirmation
Booking ID: BMS8924K
Movie: Ramayana: Rise Of A Legend (IMAX 3D)
Cinema: PVR ICON: Phoenix Palladium, Lower Parel
Date: Today
Time: 7:10 PM
Seats: EXECUTIVE - E7, E8
Total Paid: Rs. 920`;

export default function MyTicketsModal({
  isOpen,
  onClose,
  tickets,
  onViewPass,
  onCancelTicket,
  onImportBooking,
  onPreview3DSeat,
}) {
  const [importOpen, setImportOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [movieTitle, setMovieTitle] = useState('');
  const [theaterName, setTheaterName] = useState('');
  const [seatLabels, setSeatLabels] = useState('');
  const [showtime, setShowtime] = useState('');
  const [bookingCode, setBookingCode] = useState('');
  const [icsContent, setIcsContent] = useState('');
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);

  if (!isOpen) return null;

  const resetImportForm = () => {
    setRawText('');
    setMovieTitle('');
    setTheaterName('');
    setSeatLabels('');
    setShowtime('');
    setBookingCode('');
    setIcsContent('');
    setImportError('');
  };

  const handleIcsUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setIcsContent(text);
      if (!rawText.trim()) setRawText(text);
      setImportError('');
    } catch {
      setImportError('Could not read selected .ics file.');
    }
  };

  const handleSubmitImport = async (e) => {
    e.preventDefault();
    if (!onImportBooking || importing) return;
    setImportError('');
    setImporting(true);
    try {
      const res = await onImportBooking({
        rawText,
        icsContent,
        movieTitle,
        theaterName,
        seatLabels,
        showtime,
        bookingCode,
      });
      if (!res?.ok) {
        setImportError(res?.error || 'Could not parse BookMyShow ticket details.');
        if (res?.partial) {
          if (res.partial.movieTitle && !movieTitle) setMovieTitle(res.partial.movieTitle);
          if (res.partial.theaterName && !theaterName) setTheaterName(res.partial.theaterName);
          if (res.partial.seatLabels?.length && !seatLabels) {
            setSeatLabels(res.partial.seatLabels.join(', '));
          }
          if (res.partial.showtime && !showtime) setShowtime(res.partial.showtime);
          if (res.partial.bookingCode && !bookingCode) setBookingCode(res.partial.bookingCode);
        }
        return;
      }
      resetImportForm();
      setImportOpen(false);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="My Tickets">
      <div className="my-tickets-modal">
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Close my tickets"
        >
          <X size={18} />
        </button>

        <div className="my-tickets-head">
          <div className="my-tickets-icon">
            <Ticket size={20} />
          </div>
          <div className="my-tickets-head-copy">
            <h2>My Tickets &amp; Booking History</h2>
            <p>
              {tickets.length === 0
                ? 'You have no saved reservations yet.'
                : `${tickets.length} ${tickets.length === 1 ? 'pass' : 'passes'} saved to your account`}
            </p>
          </div>
          {onImportBooking && (
            <button
              type="button"
              className={`bms-import-toggle ${importOpen ? 'active' : ''}`}
              onClick={() => {
                setImportOpen((prev) => !prev);
                setImportError('');
              }}
            >
              <Plus size={14} />
              <span>{importOpen ? 'Close Importer' : 'Import BMS Ticket'}</span>
            </button>
          )}
        </div>

        {importOpen && (
          <form className="bms-import-panel" onSubmit={handleSubmitImport}>
            <div className="bms-import-panel-head">
              <div>
                <strong>Import BookMyShow Confirmation</strong>
                <small>Paste confirmation SMS / email text, upload `.ics` invite, or type details below.</small>
              </div>
              <div className="bms-import-tools">
                <button
                  type="button"
                  className="bms-tool-pill"
                  onClick={() => {
                    setRawText(SAMPLE_BMS_TEXT);
                    setImportError('');
                  }}
                >
                  <Sparkles size={12} />
                  <span>Try Sample</span>
                </button>
                <label className="bms-tool-pill" style={{ cursor: 'pointer' }}>
                  <Upload size={12} />
                  <span>Upload .ics</span>
                  <input
                    type="file"
                    accept=".ics,text/calendar"
                    onChange={handleIcsUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
            </div>

            <textarea
              className="bms-import-textarea"
              rows={4}
              placeholder="Paste BookMyShow confirmation email, SMS, or WhatsApp ticket text (e.g. Movie, Cinema, Seats E7, E8, 7:10 PM, Booking ID)..."
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
            />

            <div className="bms-import-grid">
              <input
                type="text"
                className="bms-import-input"
                placeholder="Movie title (optional if pasted)"
                value={movieTitle}
                onChange={(e) => setMovieTitle(e.target.value)}
              />
              <input
                type="text"
                className="bms-import-input"
                placeholder="Theater / Cinema (optional)"
                value={theaterName}
                onChange={(e) => setTheaterName(e.target.value)}
              />
              <input
                type="text"
                className="bms-import-input"
                placeholder="Seats e.g. E7, E8"
                value={seatLabels}
                onChange={(e) => setSeatLabels(e.target.value)}
              />
              <input
                type="text"
                className="bms-import-input"
                placeholder="Showtime (e.g. 7:10 PM)"
                value={showtime}
                onChange={(e) => setShowtime(e.target.value)}
              />
              <input
                type="text"
                className="bms-import-input"
                placeholder="Booking ID (optional)"
                value={bookingCode}
                onChange={(e) => setBookingCode(e.target.value)}
              />
            </div>

            {importError && <div className="bms-import-error">{importError}</div>}

            <div className="bms-import-actions">
              <button
                type="button"
                className="cancel-ticket-btn"
                onClick={resetImportForm}
              >
                Clear
              </button>
              <button
                type="submit"
                className="bms-import-submit"
                disabled={importing}
              >
                {importing ? 'Importing Pass...' : 'Save to M-Tickets'}
              </button>
            </div>
          </form>
        )}

        <div className="my-tickets-list">
          {tickets.length === 0 ? (
            <div className="empty-seats">
              Book a seat in any 3D auditorium — or click <b>Import BMS Ticket</b> above — to keep your digital QR passes here.
            </div>
          ) : (
            tickets.map((t) => (
              <div key={t.confirmationCode} className="saved-ticket-card holo-pass-card">
                <div className="holo-pass-ribbon">
                  <span>
                    {t.source === 'bookmyshow-import' || String(t.confirmationCode || '').startsWith('BMS-')
                      ? 'BOOKMYSHOW IMPORT'
                      : 'HOLOGRAPHIC 3D PASS'}
                  </span>
                  <span>
                    {t.showtimeMeta?.format3D ||
                      t.auditorium?.shortFormat ||
                      '3D LASER'}
                  </span>
                </div>
                <div className="saved-ticket-top">
                  <div className="saved-ticket-movie">
                    <div
                      className="movie-poster-thumb"
                      style={{ background: t.movie?.posterGradient }}
                    >
                      <span>{t.movie?.title?.[0] || 'C'}</span>
                    </div>
                    <div>
                      <div className="saved-ticket-title-row">
                        <strong>{t.movie?.title}</strong>
                        <span className="booking-ref">#{t.bookingId || t.confirmationCode}</span>
                      </div>
                      <small>
                        <MapPin size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                        {t.theater?.name || t.cinema?.name} • {t.auditorium?.name}
                      </small>
                    </div>
                  </div>
                  <div className="saved-ticket-price">
                    <strong>{formatINR(t.total)}</strong>
                    {t.promoCode && <small>Saved with {t.promoCode}</small>}
                  </div>
                </div>

                <div className="saved-ticket-meta">
                  <span>
                    <Calendar size={12} />
                    {t.dateLabel || 'Today'}
                  </span>
                  <span>
                    <Clock size={12} />
                    {t.showtime}
                  </span>
                  <span>
                    <Armchair size={12} />
                    Seats: {t.seats.map((s) => s.id).join(', ')}
                  </span>
                </div>

                <div className="saved-ticket-actions">
                  <button
                    type="button"
                    className="view-qr-btn"
                    onClick={() => onViewPass(t)}
                  >
                    <QrCode size={14} />
                    <span>Show QR Pass</span>
                  </button>
                  {onPreview3DSeat && (
                    <button
                      type="button"
                      className="preview-3d-btn"
                      onClick={() => onPreview3DSeat(t)}
                    >
                      <Eye size={14} />
                      <span>3D Seat View</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="cancel-ticket-btn"
                    onClick={() => onCancelTicket(t)}
                  >
                    <Trash2 size={13} />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
