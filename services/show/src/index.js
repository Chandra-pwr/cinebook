const express = require('express');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const SEAT_LOCK_URL = process.env.SEAT_LOCK_URL || 'http://seat-lock:3000';
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, metricsMiddleware } = createTelemetry('show');

const SEAT_LAYOUT = [
  ...['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'].map((seatId) => ({ seatId, row: 'A', tier: 'RECLINER', offset: 150 })),
  ...['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10'].map((seatId) => ({ seatId, row: 'B', tier: 'EXECUTIVE', offset: 0 })),
  ...['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10'].map((seatId) => ({ seatId, row: 'C', tier: 'CLASSIC', offset: -80 })),
];

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'show', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.get('/shows', async (req, res) => {
  try {
    const { movieId } = req.query;
    const baseQuery = `
      SELECT s.id, s.movie_id, m.title AS movie_title, m.genre, m.language, m.duration_mins, m.rating,
             s.theatre_id, t.name AS theatre_name, t.city, s.screen_name, s.show_time, s.price
      FROM shows s
      JOIN movies m ON m.id = s.movie_id
      JOIN theatres t ON t.id = s.theatre_id
    `;
    const result = movieId
      ? await pool.query(`${baseQuery} WHERE s.movie_id = $1 ORDER BY s.show_time`, [movieId])
      : await pool.query(`${baseQuery} ORDER BY s.show_time`);
    res.json({ shows: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch shows' });
  }
});

app.post('/shows', async (req, res) => {
  const { movie_id, theatre_id, screen_name, show_time, price } = req.body || {};
  if (!movie_id || !theatre_id || !screen_name || !show_time || !price) {
    return res.status(400).json({ error: 'movie_id, theatre_id, screen_name, show_time, and price are required' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO shows (movie_id, theatre_id, screen_name, show_time, price) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [movie_id, theatre_id, screen_name, show_time, price]
    );
    res.status(201).json({ show: result.rows[0] });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to create show' });
  }
});

app.get('/shows/:id/seats', async (req, res) => {
  try {
    const [showRes, bookedRes] = await Promise.all([
      pool.query('SELECT price FROM shows WHERE id = $1', [req.params.id]),
      pool.query("SELECT seat_id FROM bookings WHERE show_id = $1 AND status = 'CONFIRMED'", [req.params.id]),
    ]);
    if (!showRes.rows[0]) return res.status(404).json({ error: 'Show not found' });

    const basePrice = Number(showRes.rows[0].price);
    const bookedSet = new Set(bookedRes.rows.map((r) => r.seat_id));

    let lockedSeats = {};
    try {
      const lockRes = await fetch(`${SEAT_LOCK_URL}/seats/show/${encodeURIComponent(req.params.id)}`, {
        signal: AbortSignal.timeout(1200),
      });
      if (lockRes.ok) {
        const lockData = await lockRes.json();
        lockedSeats = lockData.lockedSeats || {};
      }
    } catch (_err) {
      // Fall back to Postgres-only availability if seat-lock is temporarily unreachable
    }

    const seats = SEAT_LAYOUT.map((seat) => {
      const isBooked = bookedSet.has(seat.seatId);
      const lockedBy = lockedSeats[seat.seatId] || null;
      const status = isBooked ? 'BOOKED' : lockedBy ? 'LOCKED' : 'AVAILABLE';
      return {
        seatId: seat.seatId,
        row: seat.row,
        tier: seat.tier,
        price: Math.max(150, basePrice + seat.offset),
        status,
        lockedBy,
      };
    });

    res.json({ showId: Number(req.params.id), basePrice, seats });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch show seats' });
  }
});

app.listen(PORT, () => {
  console.log(`show service listening on port ${PORT}`);
});
