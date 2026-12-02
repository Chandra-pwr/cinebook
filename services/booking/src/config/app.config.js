const smtpUser = (process.env.SMTP_USER || '').trim();
const smtpPort = Number(process.env.SMTP_PORT || 587);

module.exports = {
  serviceName: 'booking',
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  seatLockUrl: process.env.SEAT_LOCK_URL || 'http://seat-lock:3000',
  paymentUrl: process.env.PAYMENT_URL || 'http://payment:3000',
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://rabbitmq:5672',
  database: {
    // [DATABASE URL] Paste/set DATABASE_URL in .env / docker-compose.yml (local) or helm/cinebook/values.yaml / cinebook-prod-secrets (K8s)
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },
  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: smtpPort,
    secure: process.env.SMTP_SECURE === 'true' || smtpPort === 465,
    user: smtpUser,
    pass: process.env.SMTP_PASS || '',
    from: (process.env.SMTP_FROM || smtpUser || 'no-reply@cinebook.local').trim(),
  },
};
