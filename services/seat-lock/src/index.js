const express = require('express');
const Redis = require('ioredis');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const LOCK_TTL_SECONDS = 300;
const redis = new Redis(process.env.REDIS_URL || 'redis://redis:6379');
const { register, seatLocksTotal, metricsMiddleware } = createTelemetry('seat-lock');

const RELEASE_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'seat-lock', redisStatus: redis.status, timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.post('/seats/lock', async (req, res) => {
  const { showId, seatId, userId } = req.body || {};
  if (!showId || !seatId || !userId) {
    return res.status(400).json({ error: 'showId, seatId, and userId are required' });
  }

  const key = `seat:${showId}:${seatId}`;
  try {
    // Atomic distributed lock with 5-minute TTL to prevent double booking
    const result = await redis.set(key, String(userId), 'NX', 'EX', LOCK_TTL_SECONDS);
    if (result === 'OK') {
      seatLocksTotal.inc({ outcome: 'success' });
      return res.status(201).json({
        locked: true,
        key,
        showId,
        seatId,
        userId: String(userId),
        ttlSeconds: LOCK_TTL_SECONDS,
      });
    }

    seatLocksTotal.inc({ outcome: 'conflict' });
    const ttlSeconds = await redis.ttl(key);
    return res.status(409).json({
      locked: false,
      error: 'Seat already locked by another session',
      showId,
      seatId,
      ttlSeconds,
    });
  } catch (_err) {
    seatLocksTotal.inc({ outcome: 'error' });
    res.status(500).json({ error: 'Seat lock failure' });
  }
});

app.get('/seats/lock/:showId/:seatId', async (req, res) => {
  const key = `seat:${req.params.showId}:${req.params.seatId}`;
  try {
    const [holder, ttlSeconds] = await Promise.all([redis.get(key), redis.ttl(key)]);
    res.json({ locked: Boolean(holder), holder, ttlSeconds });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to inspect seat lock' });
  }
});

app.delete('/seats/lock', async (req, res) => {
  const { showId, seatId, userId } = req.body || {};
  if (!showId || !seatId || !userId) {
    return res.status(400).json({ error: 'showId, seatId, and userId are required' });
  }
  const key = `seat:${showId}:${seatId}`;
  try {
    const deleted = await redis.eval(RELEASE_LUA, 1, key, String(userId));
    if (deleted === 0) {
      return res.status(409).json({ released: false, error: 'Lock not owned or already expired' });
    }
    res.json({ released: true, key });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to release seat lock' });
  }
});

app.listen(PORT, () => {
  console.log(`seat-lock service listening on port ${PORT}`);
});
