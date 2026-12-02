const express = require('express');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, metricsMiddleware } = createTelemetry('movie');

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'movie', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.get('/movies', async (_req, res) => {
  try {
    const result = await pool.query('SELECT id, title, genre, language, duration_mins, rating FROM movies ORDER BY id');
    res.json({ movies: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch movies' });
  }
});

app.get('/movies/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, title, genre, language, duration_mins, rating FROM movies WHERE id = $1', [
      req.params.id,
    ]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Movie not found' });
    res.json({ movie: result.rows[0] });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch movie' });
  }
});

app.post('/movies', async (req, res) => {
  const { title, genre, language, duration_mins, rating } = req.body || {};
  if (!title || !genre || !language || !duration_mins) {
    return res.status(400).json({ error: 'title, genre, language, and duration_mins are required' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO movies (title, genre, language, duration_mins, rating) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [title, genre, language, duration_mins, rating || 'UA']
    );
    res.status(201).json({ movie: result.rows[0] });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to create movie' });
  }
});

app.listen(PORT, () => {
  console.log(`movie service listening on port ${PORT}`);
});
