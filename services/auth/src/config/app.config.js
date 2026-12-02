const NODE_ENV = process.env.NODE_ENV || 'development';
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET && NODE_ENV === 'production') {
  throw new Error('JWT_SECRET environment variable must be set in production');
}

module.exports = {
  serviceName: 'auth',
  port: Number(process.env.PORT || 3000),
  nodeEnv: NODE_ENV,
  database: {
    // [DATABASE URL] Paste/set DATABASE_URL in .env / docker-compose.yml (local) or helm/cinebook/values.yaml / cinebook-prod-secrets (K8s)
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },
  jwt: {
    secret: JWT_SECRET || 'dev-ephemeral-key',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },
  adminInviteCode: process.env.ADMIN_INVITE_CODE || '',
  bootstrapAccounts: [
    {
      name: process.env.BOOTSTRAP_USER_NAME || 'CineBook User',
      email: process.env.BOOTSTRAP_USER_EMAIL,
      password: process.env.BOOTSTRAP_USER_PASSWORD,
      role: 'user',
    },
    {
      name: process.env.BOOTSTRAP_ADMIN_NAME || 'CineBook Admin',
      email: process.env.BOOTSTRAP_ADMIN_EMAIL,
      password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
      role: 'admin',
    },
  ].filter((acc) => acc.email && acc.password && !acc.password.startsWith('<')),
};
