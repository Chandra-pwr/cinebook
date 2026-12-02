module.exports = {
  serviceName: 'show',
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  seatLockUrl: process.env.SEAT_LOCK_URL || 'http://seat-lock:3000',
  database: {
    // [DATABASE URL] Paste/set DATABASE_URL in .env / docker-compose.yml (local) or helm/cinebook/values.yaml / cinebook-prod-secrets (K8s)
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },
};
