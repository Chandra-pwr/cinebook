const { Pool } = require('pg');
const config = require('./app.config');

const pool = new Pool(config.database);

pool.on('error', (err) => {
  console.error(`[${config.serviceName}] Unexpected PostgreSQL pool error:`, err.message);
});

async function checkDatabaseHealth() {
  await pool.query('SELECT 1');
}

module.exports = { pool, checkDatabaseHealth };
