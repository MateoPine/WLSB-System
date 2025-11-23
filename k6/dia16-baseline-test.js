/**
 * ============================================================
 * k6 Load Test - Día 16: Baseline Test
 * ============================================================
 * 
 * Configuración:
 * - 100 usuarios concurrentes
 * - Duración: 2 minutos
 * - Endpoints: /events, /wallet/balance
 * 
 * Métricas capturadas:
 * - p95, p99 (percentiles de latencia)
 * - Throughput (requests/second)
 * - Error rate (%)
 * 
 * Ejecutar:
 *   k6 run dia16-baseline-test.js
 * ============================================================
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// ============================================================
// Custom Metrics
// ============================================================
const errorRate = new Rate('errors');
const eventsDuration = new Trend('events_duration');
const walletBalanceDuration = new Trend('wallet_balance_duration');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');

// ============================================================
// Test Configuration - Día 16: Baseline
// ============================================================
export const options = {
  stages: [
    { duration: '30s', target: 100 },  // Ramp-up: 0 → 100 usuarios en 30s
    { duration: '2m', target: 100 },   // Hold: 100 usuarios durante 2 minutos
    { duration: '30s', target: 0 },    // Ramp-down: 100 → 0 usuarios en 30s
  ],

  thresholds: {
    // 95% de requests < 500ms, 99% < 1000ms
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    
    // Error rate < 1%
    errors: ['rate<0.01'],
    http_req_failed: ['rate<0.01'],
    
    // Checks > 95%
    checks: ['rate>0.95'],
  },

  tags: {
    test_type: 'baseline',
    test_day: 'dia16',
  },
};

const BASE_URL = 'http://localhost';

// ============================================================
// Setup
// ============================================================
export function setup() {
  console.log('='.repeat(60));
  console.log('🚀 Día 16: Baseline Load Test - 100 usuarios × 2 min');
  console.log('='.repeat(60));
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Endpoints: /api/events, /api/wallet/balance`);
  console.log('='.repeat(60));

  // Health check
  const healthRes = http.get(`${BASE_URL}/health`);
  if (healthRes.status !== 200) {
    throw new Error('System health check failed');
  }
  
  console.log('✅ System is healthy');
  console.log('='.repeat(60));

  return { startTime: new Date().toISOString() };
}

// ============================================================
// Main Test Scenario
// ============================================================
export default function () {
  // Test 1: GET /api/events
  const eventsRes = http.get(`${BASE_URL}/api/events`, {
    tags: { name: 'GetEvents' },
  });

  eventsDuration.add(eventsRes.timings.duration);

  const eventsCheck = check(eventsRes, {
    'events: status 200': (r) => r.status === 200,
    'events: response time < 500ms': (r) => r.timings.duration < 500,
    'events: valid JSON': (r) => {
      try {
        JSON.parse(r.body);
        return true;
      } catch {
        return false;
      }
    },
  });

  if (eventsCheck) {
    successfulRequests.add(1);
  } else {
    failedRequests.add(1);
    errorRate.add(1);
  }

  // Think time: 1-3 segundos
  sleep(Math.random() * 2 + 1);

  // Test 2: GET /api/wallet/balance
  const walletRes = http.get(`${BASE_URL}/api/wallet/balance`, {
    tags: { name: 'GetWalletBalance' },
  });

  walletBalanceDuration.add(walletRes.timings.duration);

  const walletCheck = check(walletRes, {
    'wallet: status 200 or 401': (r) => r.status === 200 || r.status === 401,
    'wallet: response time < 500ms': (r) => r.timings.duration < 500,
  });

  if (walletCheck) {
    successfulRequests.add(1);
  } else {
    failedRequests.add(1);
    errorRate.add(1);
  }

  // Think time antes de siguiente iteración
  sleep(Math.random() * 2 + 1);
}

// ============================================================
// Teardown
// ============================================================
export function teardown(data) {
  console.log('='.repeat(60));
  console.log('🏁 Baseline Test Completed');
  console.log('='.repeat(60));
  console.log(`Started: ${data.startTime}`);
  console.log(`Ended: ${new Date().toISOString()}`);
  console.log('='.repeat(60));
  console.log('📊 Review metrics above');
  console.log('='.repeat(60));
}

// ============================================================
// Summary Handler
// ============================================================
export function handleSummary(data) {
  const metrics = data.metrics;

  const summary = {
    test_info: {
      test_type: 'Baseline',
      test_day: 'Día 16',
      duration: '2 minutes',
      users: 100,
      start_time: new Date(data.state.testStartTimestamp).toISOString(),
    },
    http_requests: {
      total: metrics.http_reqs?.values.count || 0,
      rate: `${(metrics.http_reqs?.values.rate || 0).toFixed(2)} req/s`,
      failed_rate: `${((metrics.http_req_failed?.values.rate || 0) * 100).toFixed(2)}%`,
    },
    response_times: {
      avg: `${(metrics.http_req_duration?.values.avg || 0).toFixed(2)}ms`,
      min: `${(metrics.http_req_duration?.values.min || 0).toFixed(2)}ms`,
      max: `${(metrics.http_req_duration?.values.max || 0).toFixed(2)}ms`,
      p50: `${(metrics.http_req_duration?.values['p(50)'] || 0).toFixed(2)}ms`,
      p90: `${(metrics.http_req_duration?.values['p(90)'] || 0).toFixed(2)}ms`,
      p95: `${(metrics.http_req_duration?.values['p(95)'] || 0).toFixed(2)}ms`,
      p99: `${(metrics.http_req_duration?.values['p(99)'] || 0).toFixed(2)}ms`,
    },
    custom_metrics: {
      successful_requests: metrics.successful_requests?.values.count || 0,
      failed_requests: metrics.failed_requests?.values.count || 0,
      error_rate: `${((metrics.errors?.values.rate || 0) * 100).toFixed(2)}%`,
    },
    checks: {
      passed: metrics.checks?.values.passes || 0,
      failed: metrics.checks?.values.fails || 0,
      rate: `${((metrics.checks?.values.rate || 0) * 100).toFixed(2)}%`,
    },
  };

  console.log('\n' + '='.repeat(60));
  console.log('📊 DÍA 16: BASELINE TEST RESULTS');
  console.log('='.repeat(60));
  console.log(JSON.stringify(summary, null, 2));
  console.log('='.repeat(60));

  return {
    'stdout': '',
    'k6/results/dia16-baseline-summary.json': JSON.stringify(summary, null, 2),
    'k6/results/dia16-baseline-full.json': JSON.stringify(data, null, 2),
  };
}
