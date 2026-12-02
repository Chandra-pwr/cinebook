const express = require('express');
const { pool } = require('../config/database');

const router = express.Router();

router.get('/', async (_req, res) => {
  try {
    const result = await pool.query('SELECT id, title, genre, language, duration_mins, rating FROM movies ORDER BY id');
    res.json({ movies: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch movies' });
  }
});

router.get('/:id', async (req, res) => {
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

router.post('/', async (req, res) => {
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

module.exports = router;
