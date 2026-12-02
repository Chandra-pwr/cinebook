const crypto = require('crypto');
const amqp = require('amqplib');
const express = require('express');
const nodemailer = require('nodemailer');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const SEAT_LOCK_URL = process.env.SEAT_LOCK_URL || 'http://seat-lock:3000';
const PAYMENT_URL = process.env.PAYMENT_URL || 'http://payment:3000';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672';

const SMTP_HOST = (process.env.SMTP_HOST || '').trim();
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = process.env.SMTP_SECURE === 'true' || SMTP_PORT === 465;
const SMTP_USER = (process.env.SMTP_USER || '').trim();
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = (process.env.SMTP_FROM || SMTP_USER || 'no-reply@cinebook.local').trim();

const mailTransporter =
  SMTP_HOST && SMTP_USER && SMTP_PASS
    ? nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_SECURE,
        auth: { user: SMTP_USER, pass: SMTP_PASS },
      })
    : null;

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, bookingsTotal, metricsMiddleware } = createTelemetry('booking');

let rabbitChannel = null;
const recentEvents = [];
const notificationStreams = new Map();

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function ensureNotificationsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(80) NOT NULL,
      booking_ref VARCHAR(80),
      title VARCHAR(180) NOT NULL,
      message TEXT NOT NULL,
      type VARCHAR(40) NOT NULL DEFAULT 'BOOKING_CONFIRMED',
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created
      ON notifications (user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS email_notifications (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(80) NOT NULL,
      to_email VARCHAR(180) NOT NULL,
      booking_ref VARCHAR(80),
      subject VARCHAR(200) NOT NULL,
      text_body TEXT NOT NULL,
      html_body TEXT NOT NULL,
      delivery_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_OUTBOX',
      smtp_message_id VARCHAR(200),
      error_detail TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_email_notifications_user_created
      ON email_notifications (user_id, created_at DESC);
  `);
}

function pushNotificationToUser(userId, notification) {
  const clients = notificationStreams.get(String(userId));
  if (!clients || clients.size === 0) return;
  const frame = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
  for (const res of clients) {
    res.write(frame);
  }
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
    `Your ticket booking is confirmed!`,
    `Booking Ref: ${eventData.bookingRef}`,
    `Movie: ${movieLabel}`,
    `Cinema: ${venueLabel}${eventData.screenName ? ` (${eventData.screenName})` : ''}`,
    `Showtime: ${showTimeLabel}`,
    `Seat: ${eventData.seatId}`,
    `Amount Paid: INR ${eventData.amount}`,
    '',
    `Present this booking reference at entry.`,
    `— CineBook × Cloudblitz Institute`,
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
        from: SMTP_FROM,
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

async function recordBookingNotification(eventData) {
  const userId = String(eventData.userId || '').trim();
  if (!userId) return null;

  const emailRecord = await dispatchTicketEmail(eventData).catch((err) => {
    console.error('Email dispatch error:', err.message);
    return null;
  });

  const title = `Ticket Confirmed • ${eventData.movieTitle || `Show #${eventData.showId}`}`;
  const venue = eventData.theatreName ? ` at ${eventData.theatreName}` : '';
  const emailHint =
    emailRecord?.delivery_status === 'SENT'
      ? ` E-ticket emailed to ${emailRecord.to_email}.`
      : emailRecord?.to_email
        ? ` E-ticket queued for ${emailRecord.to_email}.`
        : '';
  const message = `Booking ${eventData.bookingRef} confirmed for seat ${eventData.seatId}${venue} (₹${eventData.amount}).${emailHint}`;

  const res = await pool.query(
    `INSERT INTO notifications (user_id, booking_ref, title, message, type)
     VALUES ($1, $2, $3, $4, 'BOOKING_CONFIRMED')
     RETURNING id, user_id, booking_ref, title, message, type, is_read, created_at`,
    [userId, eventData.bookingRef || null, title, message]
  );
  const notification = res.rows[0];
  pushNotificationToUser(userId, notification);
  return notification;
}

async function getRabbitChannel() {
  if (rabbitChannel) return rabbitChannel;
  const conn = await amqp.connect(RABBITMQ_URL);
  conn.on('close', () => {
    rabbitChannel = null;
    setTimeout(startConsumer, 5000);
  });
  conn.on('error', () => {
    rabbitChannel = null;
  });
  const ch = await conn.createChannel();
  await ch.assertExchange('cinebook.events', 'topic', { durable: true });
  await ch.assertQueue('booking.confirmed', { durable: true });
  await ch.bindQueue('booking.confirmed', 'cinebook.events', 'booking.confirmed');
  rabbitChannel = ch;
  return rabbitChannel;
}

async function startConsumer() {
  try {
    const ch = await getRabbitChannel();
    await ch.consume('booking.confirmed', async (msg) => {
      if (!msg) return;
      try {
        const parsed = JSON.parse(msg.content.toString());
        recentEvents.unshift({ ...parsed, consumedAt: new Date().toISOString() });
        if (recentEvents.length > 30) recentEvents.length = 30;
        await recordBookingNotification(parsed);
        console.log(`Consumed booking.confirmed event for ${parsed.bookingRef}`);
      } catch (_e) {
        // ignore malformed payload
      }
      ch.ack(msg);
    });
  } catch (err) {
    console.warn('RabbitMQ consumer waiting for broker:', err.message);
    setTimeout(startConsumer, 5000);
  }
}

async function publishBookingConfirmed(payload) {
  try {
    const ch = await getRabbitChannel();
    ch.publish('cinebook.events', 'booking.confirmed', Buffer.from(JSON.stringify(payload)), {
      persistent: true,
      contentType: 'application/json',
    });
    return true;
  } catch (err) {
    console.error('RabbitMQ publish error:', err.message);
    return false;
  }
}

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'booking', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.post('/bookings', async (req, res) => {
  const { showId, seatId, userId, userEmail = '', amount, method = 'UPI', simulatePaymentFailure = false } = req.body || {};
  if (!showId || !seatId || !userId || !amount) {
    bookingsTotal.inc({ outcome: 'failed' });
    return res.status(400).json({ error: 'showId, seatId, userId, and amount are required' });
  }

  try {
    // 1. Fail fast before payment if seat is already confirmed in PostgreSQL
    const existing = await pool.query(
      "SELECT 1 FROM bookings WHERE show_id = $1 AND seat_id = $2 AND status = 'CONFIRMED' LIMIT 1",
      [showId, seatId]
    );
    if (existing.rows.length > 0) {
      bookingsTotal.inc({ outcome: 'failed' });
      return res.status(409).json({ error: 'Seat already booked for this show' });
    }

    // 2. Verify seat lock ownership in seat-lock (Redis TTL lock)
    const lockRes = await fetch(`${SEAT_LOCK_URL}/seats/lock/${encodeURIComponent(showId)}/${encodeURIComponent(seatId)}`);
    const lockData = await lockRes.json();
    if (!lockRes.ok || !lockData.locked || lockData.holder !== String(userId)) {
      bookingsTotal.inc({ outcome: 'failed' });
      return res.status(409).json({ error: 'Seat is not locked by this user' });
    }

    const bookingRef = `CB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    // 2. Process payment via payment service
    const payRes = await fetch(`${PAYMENT_URL}/payments/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingRef, userId, amount, method, simulateFailure: simulatePaymentFailure }),
    });
    const payData = await payRes.json();
    if (!payRes.ok || payData.status !== 'SUCCESS') {
      bookingsTotal.inc({ outcome: 'failed' });
      return res.status(402).json({ error: 'Payment failed', details: payData });
    }

    // 3. Persist confirmed booking
    const result = await pool.query(
      `INSERT INTO bookings (booking_ref, show_id, seat_id, user_id, payment_id, amount, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'CONFIRMED')
       RETURNING id, booking_ref, show_id, seat_id, user_id, payment_id, amount, status, created_at`,
      [bookingRef, showId, seatId, String(userId), payData.payment.id, amount]
    );
    const booking = result.rows[0];

    // 4. Broadcast confirmed seat over real-time Redis Pub/Sub stream
    await fetch(`${SEAT_LOCK_URL}/seats/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ showId, seatId, userId }),
    }).catch(() => {});

    // Lookup movie & cinema labels for rich booking confirmation notifications
    const showMetaRes = await pool
      .query(
        `SELECT m.title AS movie_title, t.name AS theatre_name, s.screen_name, s.show_time
         FROM shows s
         LEFT JOIN movies m ON m.id = s.movie_id
         LEFT JOIN theatres t ON t.id = s.theatre_id
         WHERE s.id = $1 LIMIT 1`,
        [showId]
      )
      .catch(() => ({ rows: [] }));
    const showMeta = showMetaRes.rows[0] || {};

    const eventPayload = {
      event: 'booking.confirmed',
      bookingRef: booking.booking_ref,
      showId: booking.show_id,
      seatId: booking.seat_id,
      userId: booking.user_id,
      userEmail: userEmail || null,
      amount: booking.amount,
      movieTitle: showMeta.movie_title || null,
      theatreName: showMeta.theatre_name || null,
      screenName: showMeta.screen_name || null,
      showTime: showMeta.show_time || null,
      timestamp: new Date().toISOString(),
    };

    // 5. Emit booking.confirmed event to RabbitMQ (fallback to direct notification if broker unavailable)
    const eventPublished = await publishBookingConfirmed(eventPayload);
    if (!eventPublished) {
      await recordBookingNotification(eventPayload).catch(() => {});
    }

    bookingsTotal.inc({ outcome: 'confirmed' });
    res.status(201).json({ booking, eventPublished });
  } catch (err) {
    bookingsTotal.inc({ outcome: 'failed' });
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Seat already booked for this show' });
    }
    res.status(500).json({ error: 'Booking failed' });
  }
});

app.get('/bookings', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT b.id, b.booking_ref, b.show_id, b.seat_id, b.user_id, b.amount, b.status, b.created_at,
              m.title AS movie_title, t.name AS theatre_name
       FROM bookings b
       LEFT JOIN shows s ON s.id = b.show_id
       LEFT JOIN movies m ON m.id = s.movie_id
       LEFT JOIN theatres t ON t.id = s.theatre_id
       ORDER BY b.created_at DESC
       LIMIT 100`
    );
    res.json({ bookings: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch all bookings' });
  }
});

app.get('/bookings/events', (_req, res) => {
  res.json({ events: recentEvents });
});

app.get('/bookings/emails', async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, user_id, to_email, booking_ref, subject, text_body, html_body,
              delivery_status, smtp_message_id, error_detail, created_at
       FROM email_notifications
       ORDER BY created_at DESC
       LIMIT 30`
    );
    res.json({ emails: result.rows, smtpConfigured: Boolean(mailTransporter) });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch email notifications' });
  }
});

app.get('/bookings/emails/:userId', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, user_id, to_email, booking_ref, subject, text_body, html_body,
              delivery_status, smtp_message_id, error_detail, created_at
       FROM email_notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [String(req.params.userId)]
    );
    res.json({ emails: result.rows, smtpConfigured: Boolean(mailTransporter) });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch user email notifications' });
  }
});

app.get('/bookings/notifications/stream/:userId', (req, res) => {
  const userId = String(req.params.userId || '').trim();
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', userId })}\n\n`);

  if (!notificationStreams.has(userId)) {
    notificationStreams.set(userId, new Set());
  }
  notificationStreams.get(userId).add(res);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = notificationStreams.get(userId);
    if (set) {
      set.delete(res);
      if (set.size === 0) notificationStreams.delete(userId);
    }
  });
});

app.get('/bookings/notifications/:userId', async (req, res) => {
  try {
    const userId = String(req.params.userId);
    const listRes = await pool.query(
      `SELECT id, user_id, booking_ref, title, message, type, is_read, created_at
       FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [userId]
    );
    const unreadCount = listRes.rows.filter((n) => !n.is_read).length;
    res.json({ notifications: listRes.rows, unreadCount });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
});

app.patch('/bookings/notifications/:userId/read', async (req, res) => {
  try {
    const userId = String(req.params.userId);
    const { notificationId } = req.body || {};
    if (notificationId) {
      await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND id = $2',
        [userId, notificationId]
      );
    } else {
      await pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE', [userId]);
    }
    const unreadRes = await pool.query(
      'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
      [userId]
    );
    res.json({ unreadCount: unreadRes.rows[0]?.count || 0 });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to mark notifications read' });
  }
});

app.get('/bookings/:userId', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM bookings WHERE user_id = $1 ORDER BY created_at DESC', [
      req.params.userId,
    ]);
    res.json({ bookings: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch bookings' });
  }
});

ensureNotificationsTable()
  .catch((err) => console.error('Failed to ensure notifications table:', err.message))
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`booking service listening on port ${PORT}`);
      startConsumer();
    });
  });
