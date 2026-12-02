const amqp = require('amqplib');
const config = require('../config/app.config');
const { recordBookingNotification } = require('./notification.service');

let rabbitConnection = null;
let rabbitChannel = null;
const recentEvents = [];

async function getRabbitChannel() {
  if (rabbitChannel) return rabbitChannel;
  const conn = await amqp.connect(config.rabbitmqUrl);
  rabbitConnection = conn;
  conn.on('close', () => {
    rabbitChannel = null;
    rabbitConnection = null;
    setTimeout(startConsumer, 5000);
  });
  conn.on('error', () => {
    rabbitChannel = null;
  });
  const ch = await conn.createChannel();
  await ch.assertExchange('cinebook.events', 'topic', { durable: true });
  await ch.assertQueue('booking.confirmed', { durable: true });
  await ch.bindQueue('booking.confirmed', 'cinebook.events', 'booking.confirmed');
  rabbitChannel = ch;
  return rabbitChannel;
}

async function startConsumer() {
  try {
    const ch = await getRabbitChannel();
    await ch.consume('booking.confirmed', async (msg) => {
      if (!msg) return;
      try {
        const parsed = JSON.parse(msg.content.toString());
        recentEvents.unshift({ ...parsed, consumedAt: new Date().toISOString() });
        if (recentEvents.length > 30) recentEvents.length = 30;
        await recordBookingNotification(parsed);
        console.log(`Consumed booking.confirmed event for ${parsed.bookingRef}`);
      } catch (_e) {
        // ignore malformed payload
      }
      ch.ack(msg);
    });
  } catch (err) {
    console.warn('RabbitMQ consumer waiting for broker:', err.message);
    setTimeout(startConsumer, 5000);
  }
}

async function publishBookingConfirmed(payload) {
  try {
    const ch = await getRabbitChannel();
    ch.publish('cinebook.events', 'booking.confirmed', Buffer.from(JSON.stringify(payload)), {
      persistent: true,
      contentType: 'application/json',
    });
    return true;
  } catch (err) {
    console.error('RabbitMQ publish error:', err.message);
    return false;
  }
}

function getRecentEvents() {
  return recentEvents;
}

async function closeRabbitMq() {
  await Promise.allSettled([rabbitChannel?.close(), rabbitConnection?.close()]);
}

module.exports = { publishBookingConfirmed, startConsumer, getRecentEvents, closeRabbitMq };
