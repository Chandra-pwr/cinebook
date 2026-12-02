const crypto = require('crypto');
const express = require('express');
const config = require('../config/app.config');
const { pool } = require('../config/database');
const { isSmtpConfigured } = require('../services/email.service');
const { recordBookingNotification, registerNotificationStream } = require('../services/notification.service');
const { publishBookingConfirmed, getRecentEvents } = require('../services/rabbitmq.service');

function createBookingRouter(bookingsTotal) {
  const router = express.Router();

  router.post('/', async (req, res) => {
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
      const lockRes = await fetch(`${config.seatLockUrl}/seats/lock/${encodeURIComponent(showId)}/${encodeURIComponent(seatId)}`);
      const lockData = await lockRes.json();
      if (!lockRes.ok || !lockData.locked || lockData.holder !== String(userId)) {
        bookingsTotal.inc({ outcome: 'failed' });
        return res.status(409).json({ error: 'Seat is not locked by this user' });
      }

      const bookingRef = `CB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      // 3. Process payment via payment service
      const payRes = await fetch(`${config.paymentUrl}/payments/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingRef, userId, amount, method, simulateFailure: simulatePaymentFailure }),
      });
      const payData = await payRes.json();
      if (!payRes.ok || payData.status !== 'SUCCESS') {
        bookingsTotal.inc({ outcome: 'failed' });
        return res.status(402).json({ error: 'Payment failed', details: payData });
      }

      // 4. Persist confirmed booking
      const result = await pool.query(
        `INSERT INTO bookings (booking_ref, show_id, seat_id, user_id, payment_id, amount, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'CONFIRMED')
         RETURNING id, booking_ref, show_id, seat_id, user_id, payment_id, amount, status, created_at`,
        [bookingRef, showId, seatId, String(userId), payData.payment.id, amount]
      );
      const booking = result.rows[0];

      // 5. Broadcast confirmed seat over real-time Redis Pub/Sub stream
      await fetch(`${config.seatLockUrl}/seats/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ showId, seatId, userId }),
      }).catch(() => {});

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

      // 6. Emit booking.confirmed event to RabbitMQ (fallback to direct notification if broker unavailable)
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

  router.get('/', async (_req, res) => {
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

  router.get('/events', (_req, res) => {
    res.json({ events: getRecentEvents() });
  });

  router.get('/emails', async (_req, res) => {
    try {
      const result = await pool.query(
        `SELECT id, user_id, to_email, booking_ref, subject, text_body, html_body,
                delivery_status, smtp_message_id, error_detail, created_at
         FROM email_notifications
         ORDER BY created_at DESC
         LIMIT 30`
      );
      res.json({ emails: result.rows, smtpConfigured: isSmtpConfigured() });
    } catch (_err) {
      res.status(500).json({ error: 'Failed to fetch email notifications' });
    }
  });

  router.get('/emails/:userId', async (req, res) => {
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
      res.json({ emails: result.rows, smtpConfigured: isSmtpConfigured() });
    } catch (_err) {
      res.status(500).json({ error: 'Failed to fetch user email notifications' });
    }
  });

  router.get('/notifications/stream/:userId', registerNotificationStream);

  router.get('/notifications/:userId', async (req, res) => {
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

  router.patch('/notifications/:userId/read', async (req, res) => {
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

  router.get('/:userId', async (req, res) => {
    try {
      const result = await pool.query('SELECT * FROM bookings WHERE user_id = $1 ORDER BY created_at DESC', [
        req.params.userId,
      ]);
      res.json({ bookings: result.rows });
    } catch (_err) {
      res.status(500).json({ error: 'Failed to fetch bookings' });
    }
  });

  return router;
}

module.exports = { createBookingRouter };
