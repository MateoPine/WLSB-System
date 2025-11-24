/**
 * k6 Load Test - Día 17: Peak Test (Simplified)
 * 100 → 1000 usuarios × 5 minutos
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const errorRate = new Rate('errors');
const healthDuration = new Trend('health_duration');

export const options = {
  stages: [
    { duration: '1m', target: 100 },
    { duration: '1m', target: 500 },
    { duration: '1m', target: 1000 },
    { duration: '5m', target: 1000 },
    { duration: '2m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    errors: ['rate<0.05'],
    http_req_failed: ['rate<0.05'],
    checks: ['rate>0.90'],
  },
};

const BASE_URL = 'http://localhost';

export function setup() {
  console.log('🚀 Peak Test: 100→1000 users (10x) × 5 min');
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
    'response time < 1000ms': (r) => r.timings.duration < 1000,
  }) || errorRate.add(1);
  
  sleep(Math.random() * 2 + 1);
}

export function teardown(data) {
  const duration = (Date.now() - data.start) / 1000;
  console.log(`✅ Test completed in ${duration.toFixed(1)}s`);
}
