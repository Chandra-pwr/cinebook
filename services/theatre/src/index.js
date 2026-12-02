const express = require('express');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, metricsMiddleware } = createTelemetry('theatre');

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'theatre', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.get('/theatres', async (_req, res) => {
  try {
    const result = await pool.query('SELECT id, name, city, total_screens FROM theatres ORDER BY id');
    res.json({ theatres: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch theatres' });
  }
});

app.get('/theatres/:id', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, name, city, total_screens FROM theatres WHERE id = $1', [
      req.params.id,
    ]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Theatre not found' });
    res.json({ theatre: result.rows[0] });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch theatre' });
  }
});

app.post('/theatres', async (req, res) => {
  const { name, city, total_screens } = req.body || {};
  if (!name || !city) return res.status(400).json({ error: 'name and city are required' });
  try {
    const result = await pool.query(
      'INSERT INTO theatres (name, city, total_screens) VALUES ($1, $2, $3) RETURNING *',
      [name, city, total_screens || 4]
    );
    res.status(201).json({ theatre: result.rows[0] });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to create theatre' });
  }
});

app.listen(PORT, () => {
  console.log(`theatre service listening on port ${PORT}`);
});
