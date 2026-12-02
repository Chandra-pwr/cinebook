const { Pool } = require('pg');
const config = require('./app.config');

const pool = new Pool(config.database);

pool.on('error', (err) => {
  console.error(`[${config.serviceName}] Unexpected PostgreSQL pool error:`, err.message);
});

async function checkDatabaseHealth() {
  await pool.query('SELECT 1');
}

async function ensureNotificationsTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(80) NOT NULL,
      booking_ref VARCHAR(80),
      title VARCHAR(180) NOT NULL,
      message TEXT NOT NULL,
      type VARCHAR(40) NOT NULL DEFAULT 'BOOKING_CONFIRMED',
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created
      ON notifications (user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS email_notifications (
      id SERIAL PRIMARY KEY,
      user_id VARCHAR(80) NOT NULL,
      to_email VARCHAR(180) NOT NULL,
      booking_ref VARCHAR(80),
      subject VARCHAR(200) NOT NULL,
      text_body TEXT NOT NULL,
      html_body TEXT NOT NULL,
      delivery_status VARCHAR(30) NOT NULL DEFAULT 'PREVIEW_OUTBOX',
      smtp_message_id VARCHAR(200),
      error_detail TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_email_notifications_user_created
      ON email_notifications (user_id, created_at DESC);
  `);
}

module.exports = { pool, checkDatabaseHealth, ensureNotificationsTable };
