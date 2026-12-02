// [BACKEND SERVICE URLs] Override *_URL env vars in docker-compose.yml (local) or helm/cinebook/templates/configmap.yaml (K8s)
const routes = {
  '/api/auth': process.env.AUTH_URL || 'http://auth:3000',
  '/api/users': process.env.USER_URL || 'http://user:3000',
  '/api/movies': process.env.MOVIE_URL || 'http://movie:3000',
  '/api/theatres': process.env.THEATRE_URL || 'http://theatre:3000',
  '/api/shows': process.env.SHOW_URL || 'http://show:3000',
  '/api/seats': process.env.SEAT_LOCK_URL || 'http://seat-lock:3000',
  '/api/bookings': process.env.BOOKING_URL || 'http://booking:3000',
  '/api/payments': process.env.PAYMENT_URL || 'http://payment:3000',
};

const serviceTargets = {
  auth: routes['/api/auth'],
  user: routes['/api/users'],
  movie: routes['/api/movies'],
  theatre: routes['/api/theatres'],
  show: routes['/api/shows'],
  'seat-lock': routes['/api/seats'],
  booking: routes['/api/bookings'],
  payment: routes['/api/payments'],
};

module.exports = {
  serviceName: 'api-gateway',
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  routes,
  serviceTargets,
};
