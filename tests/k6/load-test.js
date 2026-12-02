import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

// Configure via env vars:
//   k6 run -e BASE_URL=http://localhost:3000 -e LOCK_PATH=/api/seats/lock tests/k6/load-test.js
// Or directly against seat-lock service:
//   k6 run -e BASE_URL=http://localhost:3006 -e LOCK_PATH=/seats/lock tests/k6/load-test.js
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const LOCK_PATH = __ENV.LOCK_PATH || '/api/seats/lock';

const doubleBookLockedSuccess = new Counter('double_book_locked_success');
const doubleBookConflict = new Counter('double_book_conflict');

export function setup() {
  return { runId: __ENV.RUN_ID || String(Date.now()) };
}

export const options = {
  scenarios: {
    // 1) 1000 VUs spike test on /seats/lock (unique seats to measure throughput & p95 latency)
    spike_1000_vus: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '15s', target: 250 },
        { duration: '20s', target: 1000 },
        { duration: '30s', target: 1000 },
        { duration: '15s', target: 0 },
      ],
      exec: 'spikeLock',
      startTime: '0s',
    },

    // 2) 100 concurrent users trying to lock the exact same seat (double-booking test)
    double_booking_100_users: {
      executor: 'per-vu-iterations',
      vus: 100,
      iterations: 1,
      exec: 'contendSameSeat',
      startTime: '90s',
    },
  },
  thresholds: {
    'http_req_duration{scenario:spike_1000_vus}': ['p(95)<500'],
    double_book_locked_success: ['count==1'],
    double_book_conflict: ['count==99'],
  },
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function spikeLock(data) {
  const payload = JSON.stringify({
    showId: `spike-${data.runId}`,
    seatId: `S-${__VU}-${__ITER}`,
    userId: `user-${__VU}`,
  });

  const res = http.post(`${BASE_URL}${LOCK_PATH}`, payload, { headers: JSON_HEADERS });
  check(res, {
    'spike lock returns 201': (r) => r.status === 201,
  });
}

export function contendSameSeat(data) {
  const payload = JSON.stringify({
    showId: `contention-${data.runId}`,
    seatId: 'VIP-A1',
    userId: `contender-${__VU}`,
  });

  const res = http.post(`${BASE_URL}${LOCK_PATH}`, payload, { headers: JSON_HEADERS });

  if (res.status === 201) {
    doubleBookLockedSuccess.add(1);
  } else if (res.status === 409) {
    doubleBookConflict.add(1);
  }

  check(res, {
    'contention status is 201 or 409': (r) => r.status === 201 || r.status === 409,
  });
}
