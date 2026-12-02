const express = require('express');
const { Pool } = require('pg');
const { createTelemetry } = require('./telemetry');

const PORT = Number(process.env.PORT || 3000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const { register, paymentsTotal, metricsMiddleware } = createTelemetry('payment');

const app = express();
app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'payment', timestamp: new Date().toISOString() });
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

app.listen(PORT, () => {
  console.log(`payment service listening on port ${PORT}`);
});
