export function buildTicketIcsContent(booking) {
  const code = booking.bookingId || booking.confirmationCode || 'CMS-PASS';
  const movieTitle = booking.movie?.title || 'CineMyShow 3D Screening';
  const theaterName = booking.theater?.name || 'CineMyShow Hall';
  const seats = (booking.seats || []).map((s) => s.id).join(', ');
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const start = new Date();
  start.setDate(start.getDate() + (booking.dateId === 'tomorrow' ? 1 : 0));
  const [timeStr, meridiem] = String(booking.showtime || '7:30 PM').split(' ');
  const [hRaw, mRaw] = (timeStr || '7:30').split(':').map(Number);
  let hours = hRaw || 19;
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  start.setHours(hours, mRaw || 0, 0, 0);
  const end = new Date(start.getTime() + 150 * 60 * 1000);
  const fmtLocal = (d) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
      d.getDate()
    ).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(
      d.getMinutes()
    ).padStart(2, '0')}00`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CineMyShow 3D//Spatial M-Ticket//EN',
    'BEGIN:VEVENT',
    `UID:${code}@cinemyshow.app`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${fmtLocal(start)}`,
    `DTEND:${fmtLocal(end)}`,
    `SUMMARY:${movieTitle} (${booking.auditorium?.shortFormat || '3D'})`,
    `LOCATION:${theaterName} • ${booking.auditorium?.name || 'Audi'}`,
    `DESCRIPTION:Booking #${code} | Seats: ${seats} | Total Paid: INR ${booking.total || 0}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function buildTicketEmailHtml(booking) {
  const code = booking.bookingId || booking.confirmationCode || 'CMS-PASS';
  const movieTitle = booking.movie?.title || 'Movie Screening';
  const theaterName = booking.theater?.name || booking.cinema?.name || 'CineMyShow Multiplex';
  const audiName = booking.auditorium?.name || '3D Auditorium';
  const seats = (booking.seats || []).map((s) => s.id).join(', ');
  const total = Number(booking.total || 0).toLocaleString('en-IN');

  return `
  <div style="font-family:Inter,Arial,sans-serif;background:#0b0d12;color:#f8fafc;padding:28px;border-radius:16px;max-width:540px;margin:auto;border:1px solid #2a3142;">
    <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;color:#3ee6f2;text-transform:uppercase;">CineMyShow Spatial M-Ticket</div>
    <h1 style="margin:8px 0 4px;font-size:24px;color:#ffffff;">You're in — #${code}</h1>
    <p style="margin:0 0 18px;color:#94a3b8;font-size:14px;">Present this digital pass at the hall entrance.</p>
    <div style="background:#141823;border:1px solid #2a3142;border-radius:12px;padding:16px;margin-bottom:16px;">
      <div style="font-size:18px;font-weight:700;color:#ffffff;margin-bottom:6px;">${movieTitle}</div>
      <div style="font-size:13px;color:#cbd5e1;margin-bottom:10px;">${theaterName} • ${audiName}</div>
      <div style="font-size:13px;color:#3ee6f2;font-weight:700;">${booking.dateLabel || 'Today'} at ${booking.showtime}</div>
      <div style="margin-top:10px;font-size:14px;color:#f4c25b;font-weight:700;">Seats: ${seats}</div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:13px;color:#94a3b8;border-top:1px dashed #2a3142;padding-top:12px;">
      <span>Payment: ${booking.paymentMethod || 'Confirmed'}</span>
      <strong style="color:#ffffff;">₹${total} Paid</strong>
    </div>
  </div>`;
}

export async function sendTicketConfirmationEmail({ toEmail, booking }) {
  const cleanEmail = String(toEmail || booking?.userEmail || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail === 'guest@cinesight.com') {
    return { ok: false, delivered: false, reason: 'Valid customer email is required for ticket delivery.' };
  }

  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const webhookUrl = String(process.env.TICKET_WEBHOOK_URL || '').trim();
  const fromAddr = String(process.env.EMAIL_FROM || 'CineMyShow 3D <onboarding@resend.dev>').trim();
  const code = booking.bookingId || booking.confirmationCode || 'CMS-PASS';

  if (resendKey) {
    const icsBase64 = Buffer.from(buildTicketIcsContent(booking), 'utf8').toString('base64');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [cleanEmail],
        subject: `Your M-Ticket #${code}: ${booking.movie?.title || 'CineMyShow 3D'}`,
        html: buildTicketEmailHtml(booking),
        attachments: [
          {
            filename: `${code}.ics`,
            content: icsBase64,
          },
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, delivered: false, error: data?.message || `Email provider error (${res.status})` };
    }
    return { ok: true, delivered: true, provider: 'resend', messageId: data.id };
  }

  if (webhookUrl) {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toEmail: cleanEmail,
        subject: `M-Ticket #${code}`,
        booking,
        html: buildTicketEmailHtml(booking),
      }),
    });
    if (!res.ok) {
      return { ok: false, delivered: false, error: `Webhook delivery failed (${res.status})` };
    }
    return { ok: true, delivered: true, provider: 'webhook' };
  }

  return {
    ok: true,
    delivered: false,
    provider: 'none',
    reason: 'RESEND_API_KEY is not configured on the server yet; pass saved locally & downloadable as PNG/.ics.',
  };
}
