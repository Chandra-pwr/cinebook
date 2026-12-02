module.exports = {
  serviceName: 'seat-lock',
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  // [REDIS URL] Set/paste REDIS_URL in .env / docker-compose.yml (local) or helm/cinebook/values.yaml (K8s)
  redisUrl: process.env.REDIS_URL || 'redis://redis:6379',
  lockTtlSeconds: Number(process.env.LOCK_TTL_SECONDS || 300),
};
