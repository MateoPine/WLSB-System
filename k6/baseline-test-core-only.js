/**
 * k6 Baseline Load Test - WLSB (Direct to Core)
 * 
 * Test simplificado que va directo a Core (puerto 3001)
 * Sin Web API, sin OAuth - solo endpoints básicos del Core
 * 
 * Test: 100 usuarios concurrentes durante 2 minutos
 * 
 * Ejecutar:
 *   k6 run baseline-test-core-only.js
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom Metrics
const errorRate = new Rate('errors');
const healthDuration = new Trend('health_duration');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');

// Configuration
export const options = {
  stages: [
    { duration: '30s', target: 50 },   // Ramp-up
    { duration: '30s', target: 100 },  // Ramp-up
    { duration: '2m', target: 100 },   // Hold
    { duration: '30s', target: 0 },    // Ramp-down
  ],

  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    errors: ['rate<0.01'],
    'http_req_failed': ['rate<0.05'],
    checks: ['rate>0.95'],
  },

  tags: {
    test_type: 'baseline-core-only',
    environment: 'local',
  },
};

const CORE_URL = __ENV.CORE_URL || 'http://localhost:3001';

export function setup() {
  console.log('='.repeat(60));
  console.log('🚀 K6 Baseline Load Test - Core Only');
  console.log('='.repeat(60));
  console.log(`Core URL: ${CORE_URL}`);
  console.log('='.repeat(60));

  // Health check
  const healthCheck = http.get(`${CORE_URL}/health`);
  
  if (healthCheck.status !== 200) {
    console.error('❌ Core health check failed!');
    throw new Error('Core is not healthy');
  }

  console.log('✅ Core health check passed');
  console.log('='.repeat(60));

  return { startTime: new Date().toISOString() };
}

export default function (data) {
  // Test simple: Health endpoint
  const healthRes = http.get(`${CORE_URL}/health`, {
    tags: { name: 'HealthCheck' },
  });

  healthDuration.add(healthRes.timings.duration);

  const healthSuccess = check(healthRes, {
    'health status is 200': (r) => r.status === 200,
    'health response time < 500ms': (r) => r.timings.duration < 500,
  });

  if (!healthSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
  } else {
    successfulRequests.add(1);
  }

  // Think time
  sleep(Math.random() * 2 + 1);
}

export function teardown(data) {
  console.log('='.repeat(60));
  console.log('🏁 Test Completed');
  console.log('='.repeat(60));
  console.log(`Started: ${data.startTime}`);
  console.log(`Ended: ${new Date().toISOString()}`);
  console.log('='.repeat(60));
}

export function handleSummary(data) {
  const metrics = data.metrics;

  const summary = {
    test_info: {
      duration: data.state.testRunDuration,
      vus_max: data.metrics.vus_max.values.max,
    },
    http_requests: {
      total: metrics.http_reqs.values.count,
      rate: metrics.http_reqs.values.rate.toFixed(2) + ' req/s',
      failed: (metrics.http_req_failed.values.rate * 100).toFixed(2) + '%',
    },
    response_times: {
      avg: metrics.http_req_duration.values.avg.toFixed(2) + 'ms',
      p95: metrics.http_req_duration.values['p(95)'].toFixed(2) + 'ms',
      p99: metrics.http_req_duration.values['p(99)'].toFixed(2) + 'ms',
    },
    custom_metrics: {
      successful_requests: metrics.successful_requests?.values.count || 0,
      failed_requests: metrics.failed_requests?.values.count || 0,
      error_rate: (metrics.errors?.values.rate * 100 || 0).toFixed(2) + '%',
    },
    checks: {
      passed: metrics.checks.values.passes,
      failed: metrics.checks.values.fails,
      rate: (metrics.checks.values.rate * 100).toFixed(2) + '%',
    },
  };

  return {
    'stdout': JSON.stringify(summary, null, 2),
    'results/baseline-core-only-summary.json': JSON.stringify(data, null, 2),
  };
}
