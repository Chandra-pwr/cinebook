const Redis = require('ioredis');
const config = require('./app.config');

const redis = new Redis(config.redisUrl);
const redisSub = new Redis(config.redisUrl);

redis.on('error', (err) => console.error(`[${config.serviceName}] Redis error:`, err.message));
redisSub.on('error', (err) => console.error(`[${config.serviceName}] Redis subscriber error:`, err.message));

async function checkRedisHealth() {
  const pong = await redis.ping();
  if (pong !== 'PONG') throw new Error(`Unexpected Redis ping: ${pong}`);
}

async function closeRedis() {
  await Promise.allSettled([redis.quit(), redisSub.quit()]);
}

module.exports = { redis, redisSub, checkRedisHealth, closeRedis };
