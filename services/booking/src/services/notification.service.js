const { pool } = require('../config/database');
const { dispatchTicketEmail } = require('./email.service');

const notificationStreams = new Map();

function pushNotificationToUser(userId, notification) {
  const clients = notificationStreams.get(String(userId));
  if (!clients || clients.size === 0) return;
  const frame = `event: notification\ndata: ${JSON.stringify(notification)}\n\n`;
  for (const res of clients) {
    res.write(frame);
  }
}

function registerNotificationStream(req, res) {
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

module.exports = { recordBookingNotification, registerNotificationStream };
