const express = require('express');
const config = require('./config/app.config');
const { pool, checkDatabaseHealth } = require('./config/database');
const { hashPassword } = require('./services/password.service');
const authRoutes = require('./routes/auth.routes');
const { createTelemetry } = require('./telemetry');

const { register, metricsMiddleware } = createTelemetry(config.serviceName);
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

app.use('/auth', authRoutes);

async function seedBootstrapAccounts() {
  for (const acc of config.bootstrapAccounts) {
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

let server;
seedBootstrapAccounts().finally(() => {
  server = app.listen(config.port, () => {
    console.log(`${config.serviceName} service listening on port ${config.port}`);
  });
});

function shutdown(signal) {
  console.log(`${config.serviceName} received ${signal}, closing gracefully`);
  if (!server) return pool.end().finally(() => process.exit(0));
  server.close(() => pool.end().finally(() => process.exit(0)));
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
