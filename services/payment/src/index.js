const express = require('express');
const config = require('./config/app.config');
const { pool, checkDatabaseHealth } = require('./config/database');
const { createTelemetry } = require('./telemetry');

const { register, paymentsTotal, metricsMiddleware } = createTelemetry(config.serviceName);
const app = express();

app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', async (_req, res) => {
  try {
    await checkDatabaseHealth();
    res.json({ status: 'ok', service: config.serviceName, database: 'up', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ status: 'degraded', service: config.serviceName, database: 'down', error: err.message });
  }
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
});

app.post('/payments/process', async (req, res) => {
  const { bookingRef, userId, amount, method = 'UPI', simulateFailure = false } = req.body || {};
  if (!bookingRef || !userId || !amount || Number(amount) <= 0) {
    paymentsTotal.inc({ outcome: 'failed' });
    return res.status(400).json({ status: 'FAILED', error: 'bookingRef, userId, and positive amount are required' });
  }

  const status = simulateFailure ? 'FAILED' : 'SUCCESS';
  try {
    const result = await pool.query(
      'INSERT INTO payments (booking_ref, user_id, amount, method, status) VALUES ($1, $2, $3, $4, $5) RETURNING id, booking_ref, amount, method, status, created_at',
      [bookingRef, String(userId), amount, method, status]
    );

    if (simulateFailure) {
      paymentsTotal.inc({ outcome: 'failed' });
      return res.status(402).json({ payment: result.rows[0], status: 'FAILED' });
    }

    paymentsTotal.inc({ outcome: 'success' });
    res.status(201).json({ payment: result.rows[0], status: 'SUCCESS' });
  } catch (_err) {
    paymentsTotal.inc({ outcome: 'failed' });
    res.status(500).json({ status: 'FAILED', error: 'Payment processing error' });
  }
});

const server = app.listen(config.port, () => {
  console.log(`${config.serviceName} service listening on port ${config.port}`);
});

function shutdown(signal) {
  console.log(`${config.serviceName} received ${signal}, closing gracefully`);
  server.close(() => pool.end().finally(() => process.exit(0)));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
