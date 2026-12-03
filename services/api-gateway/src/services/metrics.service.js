function sumMetric(raw, metricName, labelFilter = null) {
  const regex = new RegExp(`^${metricName}(?:\\{([^}]*)\\})?\\s+([0-9eE.+\\-]+)$`, 'gm');
  let total = 0;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    const labelsStr = match[1] || '';
    const value = Number(match[2]);
    if (!Number.isFinite(value)) continue;
    if (labelFilter && !labelFilter(labelsStr)) continue;
    total += value;
  }
  return total;
}

function parsePrometheusMetrics(raw) {
  const totalRequests = sumMetric(raw, 'http_requests_total');
  const errors5xx = sumMetric(raw, 'http_requests_total', (labels) => /status="5\d\d"/.test(labels));
  const durationSum = sumMetric(raw, 'http_request_duration_seconds_sum');
  const durationCount = sumMetric(raw, 'http_request_duration_seconds_count');
  const avgLatencyMs = durationCount > 0 ? Number(((durationSum / durationCount) * 1000).toFixed(2)) : 0;
  const memoryBytes = sumMetric(raw, 'process_resident_memory_bytes');
  const memoryMb = memoryBytes > 0 ? Number((memoryBytes / (1024 * 1024)).toFixed(1)) : 0;

  return {
    totalRequests,
    errors5xx,
    avgLatencyMs,
    memoryMb,
    seatLocks: {
      success: sumMetric(raw, 'cinebook_seat_locks_total', (l) => /outcome="success"/.test(l)),
      conflict: sumMetric(raw, 'cinebook_seat_locks_total', (l) => /outcome="conflict"/.test(l)),
      error: sumMetric(raw, 'cinebook_seat_locks_total', (l) => /outcome="error"/.test(l)),
    },
    bookings: {
      confirmed: sumMetric(raw, 'cinebook_bookings_total', (l) => /outcome="confirmed"/.test(l)),
      failed: sumMetric(raw, 'cinebook_bookings_total', (l) => /outcome="failed"/.test(l)),
    },
    payments: {
      success: sumMetric(raw, 'cinebook_payments_total', (l) => /outcome="success"/.test(l)),
      failed: sumMetric(raw, 'cinebook_payments_total', (l) => /outcome="failed"/.test(l)),
    },
  };
}

async function scrapeAllServiceMetrics(serviceTargets, gatewayRegister) {
  const gatewayRaw = await gatewayRegister.metrics();
  const entries = await Promise.all(
    Object.entries(serviceTargets).map(async ([name, baseUrl]) => {
      try {
        const res = await fetch(`${baseUrl}/metrics`, { signal: AbortSignal.timeout(2500) });
        if (!res.ok) return [name, { status: 'degraded', code: res.status }];
        const text = await res.text();
        return [name, { status: 'ok', ...parsePrometheusMetrics(text) }];
      } catch (err) {
        return [name, { status: 'down', error: err.message }];
      }
    })
  );

  const services = {
    'api-gateway': { status: 'ok', ...parsePrometheusMetrics(gatewayRaw) },
    ...Object.fromEntries(entries),
  };

  return {
    scrapedAt: new Date().toISOString(),
    services,
    businessTotals: {
      seatLocksSuccess: services['seat-lock']?.seatLocks?.success || 0,
      seatLocksConflict: services['seat-lock']?.seatLocks?.conflict || 0,
      bookingsConfirmed: services.booking?.bookings?.confirmed || 0,
      bookingsFailed: services.booking?.bookings?.failed || 0,
      paymentsSuccess: services.payment?.payments?.success || 0,
      paymentsFailed: services.payment?.payments?.failed || 0,
    },
  };
}

module.exports = { scrapeAllServiceMetrics };
