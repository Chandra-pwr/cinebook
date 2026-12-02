const express = require('express');
const config = require('./config/app.config');
const { redis, redisSub, checkRedisHealth, closeRedis } = require('./config/redis');
const { createTelemetry } = require('./telemetry');

const { register, seatLocksTotal, metricsMiddleware } = createTelemetry(config.serviceName);
const sseClients = new Map(); // showId -> Set<res>

redisSub.psubscribe('seat-events:*', (err) => {
  if (err) console.error('Redis psubscribe error:', err.message);
});

redisSub.on('pmessage', (_pattern, channel, message) => {
  const showId = channel.replace('seat-events:', '');
  const clients = sseClients.get(showId);
  if (!clients || clients.size === 0) return;
  for (const clientRes of clients) {
    clientRes.write(`data: ${message}\n\n`);
  }
});

function publishSeatEvent(showId, event) {
  const payload = JSON.stringify({ ...event, showId: String(showId), timestamp: new Date().toISOString() });
  redis.publish(`seat-events:${showId}`, payload).catch(() => {});
}

const RELEASE_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

const DEFAULT_SEAT_IDS = [
  'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8',
  'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10',
  'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10',
];

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', async (_req, res) => {
  try {
    await checkRedisHealth();
    res.json({ status: 'ok', service: config.serviceName, redisStatus: redis.status, timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'degraded', service: config.serviceName, redisStatus: redis.status, error: err.message });
  }
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

// Real-time Server-Sent Events stream for live seat map updates
app.get('/seats/stream/:showId', (req, res) => {
  const showId = String(req.params.showId);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', showId })}\n\n`);

  if (!sseClients.has(showId)) sseClients.set(showId, new Set());
  sseClients.get(showId).add(res);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.get(showId)?.delete(res);
  });
});

app.post('/seats/lock', async (req, res) => {
  const { showId, seatId, userId } = req.body || {};
  if (!showId || !seatId || !userId) {
    return res.status(400).json({ error: 'showId, seatId, and userId are required' });
  }

  const key = `seat:${showId}:${seatId}`;
  try {
    // Atomic distributed lock with 5-minute TTL to prevent double booking
    const result = await redis.set(key, String(userId), 'NX', 'EX', config.lockTtlSeconds);
    if (result === 'OK') {
      seatLocksTotal.inc({ outcome: 'success' });
      publishSeatEvent(showId, { type: 'LOCKED', seatId, userId: String(userId) });
      return res.status(201).json({
        locked: true,
        key,
        showId,
        seatId,
        userId: String(userId),
        ttlSeconds: config.lockTtlSeconds,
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

app.post('/seats/confirm', async (req, res) => {
  const { showId, seatId, userId } = req.body || {};
  if (!showId || !seatId) return res.status(400).json({ error: 'showId and seatId are required' });
  await redis.del(`seat:${showId}:${seatId}`).catch(() => {});
  publishSeatEvent(showId, { type: 'BOOKED', seatId, userId: String(userId || '') });
  res.json({ confirmed: true, showId, seatId });
});

app.get('/seats/show/:showId', async (req, res) => {
  const seatList = req.query.seats
    ? String(req.query.seats).split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_SEAT_IDS;
  if (seatList.length === 0) return res.json({ showId: req.params.showId, lockedSeats: {} });
  const keys = seatList.map((seatId) => `seat:${req.params.showId}:${seatId}`);
  try {
    const values = await redis.mget(keys);
    const lockedSeats = {};
    seatList.forEach((seatId, idx) => {
      if (values[idx]) lockedSeats[seatId] = values[idx];
    });
    res.json({ showId: req.params.showId, lockedSeats });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to inspect show locks' });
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
    publishSeatEvent(showId, { type: 'RELEASED', seatId, userId: String(userId) });
    res.json({ released: true, key });
  } catch (_err) {
    res.status(500).json({ error: 'Failed to release seat lock' });
  }
});

const server = app.listen(config.port, () => {
  console.log(`${config.serviceName} service listening on port ${config.port}`);
});

function shutdown(signal) {
  console.log(`${config.serviceName} received ${signal}, closing gracefully`);
  server.close(() => closeRedis().finally(() => process.exit(0)));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
