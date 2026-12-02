const express = require('express');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, metricsMiddleware } = createTelemetry('show');

const DEFAULT_SEATS = ['A1', 'A2', 'A3', 'A4', 'A5', 'B1', 'B2', 'B3', 'B4', 'B5'];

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
      SELECT s.id, s.movie_id, m.title AS movie_title, s.theatre_id, t.name AS theatre_name,
             s.screen_name, s.show_time, s.price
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

app.get('/shows/:id/seats', async (req, res) => {
  try {
    const booked = await pool.query(
      "SELECT seat_id FROM bookings WHERE show_id = $1 AND status = 'CONFIRMED'",
      [req.params.id]
    );
    const bookedSet = new Set(booked.rows.map((r) => r.seat_id));
    const seats = DEFAULT_SEATS.map((seatId) => ({
      seatId,
      status: bookedSet.has(seatId) ? 'BOOKED' : 'AVAILABLE',
    }));
    res.json({ showId: Number(req.params.id), seats });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch show seats' });
  }
});

app.listen(PORT, () => {
  console.log(`show service listening on port ${PORT}`);
});
