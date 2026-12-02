const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET environment variable must be set in production');
}
const SIGNING_KEY = JWT_SECRET || 'dev-ephemeral-key';
const ADMIN_INVITE_CODE = process.env.ADMIN_INVITE_CODE || '';
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, metricsMiddleware } = createTelemetry('auth');

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const [salt, expected] = stored.split(':');
  const actual = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
}

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'auth', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.post('/auth/register', async (req, res) => {
  const { name, email, password, role = 'user', adminCode = '' } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email, and password are required' });
  }
  const normalizedRole = role === 'admin' ? 'admin' : 'user';
  if (normalizedRole === 'admin' && ADMIN_INVITE_CODE && adminCode !== ADMIN_INVITE_CODE) {
    return res.status(403).json({ error: 'Invalid admin invite code' });
  }
  try {
    const passwordHash = hashPassword(password);
    const result = await pool.query(
      'INSERT INTO users (name, email, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role, created_at',
      [name, email, normalizedRole, passwordHash]
    );
    const user = result.rows[0];
    const token = jwt.sign(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      SIGNING_KEY,
      { expiresIn: '7d' }
    );
    res.status(201).json({ user, token });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/auth/login', async (req, res) => {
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
    const token = jwt.sign(
      { sub: user.id, email: user.email, name: user.name, role: user.role },
      SIGNING_KEY,
      { expiresIn: '7d' }
    );
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (_err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/auth/verify', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ valid: false });
  try {
    const claims = jwt.verify(token, SIGNING_KEY);
    res.json({ valid: true, claims });
  } catch (_err) {
    res.status(401).json({ valid: false });
  }
});

async function seedBootstrapAccounts() {
  const seeds = [
    {
      name: process.env.BOOTSTRAP_USER_NAME || 'CineBook User',
      email: process.env.BOOTSTRAP_USER_EMAIL,
      password: process.env.BOOTSTRAP_USER_PASSWORD,
      role: 'user',
    },
    {
      name: process.env.BOOTSTRAP_ADMIN_NAME || 'CineBook Admin',
      email: process.env.BOOTSTRAP_ADMIN_EMAIL,
      password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
      role: 'admin',
    },
  ].filter((s) => s.email && s.password && !s.password.startsWith('<'));

  for (const acc of seeds) {
    try {
      const hash = hashPassword(acc.password);
      await pool.query(
        'INSERT INTO users (name, email, role, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING',
        [acc.name, acc.email, acc.role, hash]
      );
    } catch (err) {
      console.error(`Bootstrap seed warning for ${acc.email}:`, err.message);
    }
  }
}

seedBootstrapAccounts().finally(() => {
  app.listen(PORT, () => {
    console.log(`auth service listening on port ${PORT}`);
  });
});
