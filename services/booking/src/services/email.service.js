const nodemailer = require('nodemailer');
const config = require('../config/app.config');
const { pool } = require('../config/database');

const mailTransporter =
  config.smtp.host && config.smtp.user && config.smtp.pass
    ? nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        auth: { user: config.smtp.user, pass: config.smtp.pass },
      })
    : null;

function isSmtpConfigured() {
  return Boolean(mailTransporter);
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function dispatchTicketEmail(eventData) {
  const userId = String(eventData.userId || '').trim();
  if (!userId) return null;

  let toEmail = (eventData.userEmail || '').trim();
  let passengerName = 'Guest';

  try {
    const userRes = await pool.query(
      'SELECT name, email FROM users WHERE id::text = $1 OR email = $1 LIMIT 1',
      [userId]
    );
    if (userRes.rows.length > 0) {
      passengerName = userRes.rows[0].name || passengerName;
      toEmail = userRes.rows[0].email || toEmail;
    }
  } catch (_err) {
    // users lookup fallback
  }

  if (!toEmail || !toEmail.includes('@')) {
    toEmail = `${userId.replace(/[^a-zA-Z0-9._-]/g, '_')}@cinebook.local`;
  }

  const movieLabel = eventData.movieTitle || `Show #${eventData.showId}`;
  const venueLabel = eventData.theatreName || 'CineBook Cinema';
  const showTimeLabel = eventData.showTime ? new Date(eventData.showTime).toLocaleString() : 'Upcoming Showtime';
  const subject = `🎟️ CineBook × Cloudblitz E-Ticket Confirmed — ${movieLabel} (${eventData.bookingRef})`;

  const textBody = [
    `Hi ${passengerName},`,
    '',
    'Your ticket booking is confirmed!',
    `Booking Ref: ${eventData.bookingRef}`,
    `Movie: ${movieLabel}`,
    `Cinema: ${venueLabel}${eventData.screenName ? ` (${eventData.screenName})` : ''}`,
    `Showtime: ${showTimeLabel}`,
    `Seat: ${eventData.seatId}`,
    `Amount Paid: INR ${eventData.amount}`,
    '',
    'Present this booking reference at entry.',
    '— CineBook × Cloudblitz Institute',
  ].join('\n');

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:linear-gradient(135deg,#0f172a,#1e293b);color:#ffffff;padding:20px 24px;">
        <div style="font-size:11px;letter-spacing:1.4px;color:#fda4af;font-weight:700;">CINEBOOK × CLOUDBLITZ</div>
        <h2 style="margin:6px 0 0;font-size:20px;">🎟️ Your E-Ticket Is Confirmed!</h2>
      </div>
      <div style="padding:20px 24px;color:#0f172a;background:#ffffff;">
        <p style="margin:0 0 14px;">Hi <strong>${escapeHtml(passengerName)}</strong>,</p>
        <p style="margin:0 0 16px;color:#475569;">Your cinema reservation has been confirmed. Details are below:</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr><td style="padding:7px 0;color:#64748b;">Booking Ref</td><td style="padding:7px 0;font-weight:700;">${escapeHtml(eventData.bookingRef)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Movie</td><td style="padding:7px 0;font-weight:700;">${escapeHtml(movieLabel)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Cinema</td><td style="padding:7px 0;">${escapeHtml(venueLabel)}${eventData.screenName ? ` (${escapeHtml(eventData.screenName)})` : ''}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Showtime</td><td style="padding:7px 0;">${escapeHtml(showTimeLabel)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Seat</td><td style="padding:7px 0;font-weight:700;color:#e11d48;">${escapeHtml(eventData.seatId)}</td></tr>
          <tr><td style="padding:7px 0;color:#64748b;">Amount Paid</td><td style="padding:7px 0;font-weight:700;">INR ${escapeHtml(eventData.amount)}</td></tr>
        </table>
      </div>
      <div style="background:#f8fafc;padding:12px 24px;font-size:12px;color:#64748b;">
        Powered by CineBook × Cloudblitz Institute • Show booking reference at entry.
      </div>
    </div>`;

  let deliveryStatus = 'PREVIEW_OUTBOX';
  let smtpMessageId = null;
  let errorDetail = null;

  if (mailTransporter) {
    try {
      const info = await mailTransporter.sendMail({
        from: config.smtp.from,
        to: toEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });
      deliveryStatus = 'SENT';
      smtpMessageId = info.messageId || null;
      console.log(`Ticket email SENT to ${toEmail} (${smtpMessageId})`);
    } catch (err) {
      deliveryStatus = 'FAILED';
      errorDetail = err.message;
      console.error(`SMTP email delivery failed for ${toEmail}:`, err.message);
    }
  } else {
    console.log(`Ticket email stored in PREVIEW_OUTBOX for ${toEmail} (configure SMTP_HOST/SMTP_USER/SMTP_PASS for live inbox delivery)`);
  }

  const saved = await pool.query(
    `INSERT INTO email_notifications
       (user_id, to_email, booking_ref, subject, text_body, html_body, delivery_status, smtp_message_id, error_detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, user_id, to_email, booking_ref, subject, delivery_status, smtp_message_id, error_detail, created_at`,
    [userId, toEmail, eventData.bookingRef || null, subject, textBody, htmlBody, deliveryStatus, smtpMessageId, errorDetail]
  );

  return saved.rows[0];
}

module.exports = { dispatchTicketEmail, isSmtpConfigured };
