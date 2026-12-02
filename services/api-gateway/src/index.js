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

const SERVICE_TARGETS = {
  auth: ROUTES['/api/auth'],
  user: ROUTES['/api/users'],
  movie: ROUTES['/api/movies'],
  theatre: ROUTES['/api/theatres'],
  show: ROUTES['/api/shows'],
  'seat-lock': ROUTES['/api/seats'],
  booking: ROUTES['/api/bookings'],
  payment: ROUTES['/api/payments'],
};

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'api-gateway', timestamp: new Date().toISOString() });
});

app.get('/api/services/health', async (_req, res) => {
  const entries = await Promise.all(
    Object.entries(SERVICE_TARGETS).map(async ([name, baseUrl]) => {
      try {
        const r = await fetch(`${baseUrl}/health`);
        const body = await r.json();
        return [name, { status: r.ok ? 'ok' : 'degraded', code: r.status, details: body }];
      } catch (err) {
        return [name, { status: 'down', error: err.message }];
      }
    })
  );
  res.json({
    gateway: 'ok',
    services: Object.fromEntries(entries),
    timestamp: new Date().toISOString(),
  });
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
    const contentType = upstreamRes.headers.get('content-type') || 'application/json';
    res.status(upstreamRes.status);
    res.set('Content-Type', contentType);

    if (contentType.includes('text/event-stream') && upstreamRes.body) {
      res.set('Cache-Control', 'no-cache');
      res.set('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      const reader = upstreamRes.body.getReader();
      req.on('close', () => reader.cancel().catch(() => {}));
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(value);
      }
      return res.end();
    }

    const text = await upstreamRes.text();
    res.send(text);
  } catch (err) {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Upstream service unavailable', detail: err.message });
    }
  }
});

app.listen(PORT, () => {
  console.log(`api-gateway listening on port ${PORT}`);
});
