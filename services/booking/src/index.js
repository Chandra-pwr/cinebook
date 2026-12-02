const crypto = require('crypto');
const amqp = require('amqplib');
const express = require('express');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const SEAT_LOCK_URL = process.env.SEAT_LOCK_URL || 'http://seat-lock:3000';
const PAYMENT_URL = process.env.PAYMENT_URL || 'http://payment:3000';
const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, bookingsTotal, metricsMiddleware } = createTelemetry('booking');

let rabbitChannel = null;

async function getRabbitChannel() {
  if (rabbitChannel) return rabbitChannel;
  const conn = await amqp.connect(RABBITMQ_URL);
  conn.on('close', () => {
    rabbitChannel = null;
  });
  const ch = await conn.createChannel();
  await ch.assertExchange('cinebook.events', 'topic', { durable: true });
  await ch.assertQueue('booking.confirmed', { durable: true });
  await ch.bindQueue('booking.confirmed', 'cinebook.events', 'booking.confirmed');
  rabbitChannel = ch;
  return rabbitChannel;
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
  const { showId, seatId, userId, amount, method = 'UPI', simulatePaymentFailure = false } = req.body || {};
  if (!showId || !seatId || !userId || !amount) {
    bookingsTotal.inc({ outcome: 'failed' });
    return res.status(400).json({ error: 'showId, seatId, userId, and amount are required' });
  }

  try {
    // 1. Verify seat lock ownership in seat-lock (Redis TTL lock)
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

    // 4. Emit booking.confirmed event to RabbitMQ
    const eventPublished = await publishBookingConfirmed({
      event: 'booking.confirmed',
      bookingRef: booking.booking_ref,
      showId: booking.show_id,
      seatId: booking.seat_id,
      userId: booking.user_id,
      amount: booking.amount,
      timestamp: new Date().toISOString(),
    });

    bookingsTotal.inc({ outcome: 'confirmed' });
    res.status(201).json({ booking, eventPublished });
  } catch (_err) {
    bookingsTotal.inc({ outcome: 'failed' });
    res.status(500).json({ error: 'Booking failed' });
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

app.listen(PORT, () => {
  console.log(`booking service listening on port ${PORT}`);
});
