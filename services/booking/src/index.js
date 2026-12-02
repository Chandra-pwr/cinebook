const express = require('express');
const config = require('./config/app.config');
const { pool, checkDatabaseHealth, ensureNotificationsTable } = require('./config/database');
const { createBookingRouter } = require('./routes/booking.routes');
const { startConsumer, closeRabbitMq } = require('./services/rabbitmq.service');
const { createTelemetry } = require('./telemetry');

const { register, bookingsTotal, metricsMiddleware } = createTelemetry(config.serviceName);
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

app.use('/bookings', createBookingRouter(bookingsTotal));

let server;
ensureNotificationsTable()
  .catch((err) => console.error('Failed to ensure notifications table:', err.message))
  .finally(() => {
    server = app.listen(config.port, () => {
      console.log(`${config.serviceName} service listening on port ${config.port}`);
      startConsumer();
    });
  });

function shutdown(signal) {
  console.log(`${config.serviceName} received ${signal}, closing gracefully`);
  const cleanup = () => Promise.allSettled([closeRabbitMq(), pool.end()]).finally(() => process.exit(0));
  if (!server) return cleanup();
  server.close(cleanup);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
