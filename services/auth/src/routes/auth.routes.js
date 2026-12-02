const express = require('express');
const jwt = require('jsonwebtoken');
const config = require('../config/app.config');
const { pool } = require('../config/database');
const { hashPassword, verifyPassword } = require('../services/password.service');

const router = express.Router();

function issueToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

router.post('/register', async (req, res) => {
  const { name, email, password, role = 'user', adminCode = '' } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email, and password are required' });
  }
  const normalizedRole = role === 'admin' ? 'admin' : 'user';
  if (normalizedRole === 'admin' && config.adminInviteCode && adminCode !== config.adminInviteCode) {
    return res.status(403).json({ error: 'Invalid admin invite code' });
  }
  try {
    const passwordHash = hashPassword(password);
    const result = await pool.query(
      'INSERT INTO users (name, email, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role, created_at',
      [name, email, normalizedRole, passwordHash]
    );
    const user = result.rows[0];
    res.status(201).json({ user, token: issueToken(user) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    res.status(500).json({ error: 'Registration failed' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }
  try {
    const result = await pool.query(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
      [email]
    );
    const user = result.rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    res.json({
      token: issueToken(user),
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (_err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/verify', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ valid: false });
  try {
    const claims = jwt.verify(token, config.jwt.secret);
    res.json({ valid: true, claims });
  } catch (_err) {
    res.status(401).json({ valid: false });
  }
});

module.exports = router;
