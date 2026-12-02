const express = require('express');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const { register, metricsMiddleware } = createTelemetry('api-gateway');

const ROUTES = {
  '/api/auth': process.env.AUTH_URL || 'http://auth:3000',
  '/api/users': process.env.USER_URL || 'http://user:3000',
  '/api/movies': process.env.MOVIE_URL || 'http://movie:3000',
  '/api/theatres': process.env.THEATRE_URL || 'http://theatre:3000',
  '/api/shows': process.env.SHOW_URL || 'http://show:3000',
  '/api/seats': process.env.SEAT_LOCK_URL || 'http://seat-lock:3000',
  '/api/bookings': process.env.BOOKING_URL || 'http://booking:3000',
  '/api/payments': process.env.PAYMENT_URL || 'http://payment:3000',
};

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.use('/api', async (req, res) => {
  const fullPath = `/api${req.url}`;
  const entry = Object.entries(ROUTES).find(([prefix]) => fullPath === prefix || fullPath.startsWith(`${prefix}/`) || fullPath.startsWith(`${prefix}?`));
  if (!entry) {
    return res.status(404).json({ error: 'Unknown API route' });
  }

  const targetBase = entry[1];
  const upstreamPath = fullPath.replace(/^\/api/, '');
  const headers = { 'Content-Type': 'application/json' };
  if (req.headers.authorization) {
    headers.Authorization = req.headers.authorization;
  }

  try {
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const upstreamRes = await fetch(`${targetBase}${upstreamPath}`, {
      method: req.method,
      headers,
      body: hasBody ? JSON.stringify(req.body || {}) : undefined,
    });
    const text = await upstreamRes.text();
    res.status(upstreamRes.status);
    res.set('Content-Type', upstreamRes.headers.get('content-type') || 'application/json');
    res.send(text);
  } catch (err) {
    res.status(502).json({ error: 'Upstream service unavailable', detail: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`api-gateway listening on port ${PORT}`);
});
