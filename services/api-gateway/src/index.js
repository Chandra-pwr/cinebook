const express = require('express');
const config = require('./config/app.config');
const { scrapeAllServiceMetrics } = require('./services/metrics.service');
const { createTelemetry } = require('./telemetry');

const { register, metricsMiddleware } = createTelemetry(config.serviceName);
const app = express();

app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: config.serviceName, timestamp: new Date().toISOString() });
});

app.get('/api/services/health', async (_req, res) => {
  const entries = await Promise.all(
    Object.entries(config.serviceTargets).map(async ([name, baseUrl]) => {
      try {
        const r = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2500) });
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

app.get('/api/services/metrics', async (_req, res) => {
  try {
    const summary = await scrapeAllServiceMetrics(config.serviceTargets, register);
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: 'Failed to scrape Prometheus metrics', detail: err.message });
  }
});

app.use('/api', async (req, res) => {
  const fullPath = `/api${req.url}`;
  const entry = Object.entries(config.routes).find(
    ([prefix]) => fullPath === prefix || fullPath.startsWith(`${prefix}/`) || fullPath.startsWith(`${prefix}?`)
  );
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

const server = app.listen(config.port, () => {
  console.log(`${config.serviceName} listening on port ${config.port}`);
});

function shutdown(signal) {
  console.log(`${config.serviceName} received ${signal}, closing gracefully`);
  server.close(() => process.exit(0));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
