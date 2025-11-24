/**
 * k6 Load Test - Día 16: Baseline Test (Simplified)
 * 100 usuarios × 2 minutos
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const healthDuration = new Trend('health_duration');

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '2m', target: 100 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    errors: ['rate<0.01'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.95'],
  },
};

const BASE_URL = 'http://localhost';

export function setup() {
  console.log('🚀 Baseline Test: 100 users × 2 min');
  const res = http.get(`${BASE_URL}/health`);
  if (res.status !== 200) throw new Error('Health check failed');
  console.log('✅ System healthy');
  return { start: Date.now() };
}

export default function () {
  const res = http.get(`${BASE_URL}/health`);
  
  healthDuration.add(res.timings.duration);
  
  check(res, {
    'status is 200': (r) => r.status === 200,
    'response time < 500ms': (r) => r.timings.duration < 500,
  }) || errorRate.add(1);
  
  sleep(Math.random() * 2 + 1);
}

export function teardown(data) {
  const duration = (Date.now() - data.start) / 1000;
  console.log(`✅ Test completed in ${duration.toFixed(1)}s`);
}
