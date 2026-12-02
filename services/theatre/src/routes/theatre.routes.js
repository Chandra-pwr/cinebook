const express = require('express');
const { pool } = require('../config/database');

const router = express.Router();

router.get('/', async (_req, res) => {
  try {
    const result = await pool.query('SELECT id, name, city, total_screens FROM theatres ORDER BY id');
    res.json({ theatres: result.rows });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to fetch theatres' });
  }
});

router.get('/:id', async (req, res) => {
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

router.post('/', async (req, res) => {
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

module.exports = router;
