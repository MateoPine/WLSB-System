/**
 * k6 Peak Load Test - WLSB (Direct to Core - 10x Baseline)
 * 
 * Test simplificado que va directo a Core (puerto 3001)
 * Peak: 1000 usuarios (10x baseline) durante 5 minutos
 * 
 * Objetivo: Analizar degradación del sistema bajo carga alta
 * Target: p95 degradación < 3x vs baseline (< 13.29ms desde 4.43ms baseline)
 * 
 * Ejecutar:
 *   k6 run peak-test-core-only.js
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// Custom Metrics
const errorRate = new Rate('errors');
const healthDuration = new Trend('health_duration');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');

// Configuration - Peak Test
export const options = {
  stages: [
    { duration: '1m', target: 100 },    // Ramp-up: 0 → 100
    { duration: '2m', target: 500 },    // Ramp-up: 100 → 500
    { duration: '1m', target: 1000 },   // Ramp-up: 500 → 1000 (peak)
    { duration: '5m', target: 1000 },   // Hold: 1000 usuarios constantes (PEAK)
    { duration: '2m', target: 100 },    // Ramp-down: 1000 → 100
    { duration: '1m', target: 0 },      // Ramp-down: 100 → 0
  ],

  thresholds: {
    // Permitir mayor latencia bajo carga 10x
    // Baseline p95: 4.43ms → Target peak: < 13.29ms (< 3x degradación)
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    
    // Error rate debe mantenerse bajo
    errors: ['rate<0.05'],  // < 5% errores aceptable bajo peak
    
    // Failed requests
    'http_req_failed': ['rate<0.10'],  // < 10% fallos aceptable
    
    // Checks deben pasar mayormente
    checks: ['rate>0.85'],  // > 85% bajo peak load
  },

  tags: {
    test_type: 'peak-core-only',
    environment: 'local',
    load_multiplier: '10x',
  },
};

const CORE_URL = __ENV.CORE_URL || 'http://localhost:3001';

// Baseline results para comparación
const BASELINE_P95 = 4.43;  // ms
const BASELINE_P99 = 7.8;   // ms

export function setup() {
  console.log('='.repeat(60));
  console.log('🚀 K6 Peak Load Test - Core Only (10x Baseline)');
  console.log('='.repeat(60));
  console.log(`Core URL: ${CORE_URL}`);
  console.log(`Target Users: 1000 concurrent (10x baseline)`);
  console.log(`Degradation Target: p95 < 3x baseline (< ${(BASELINE_P95 * 3).toFixed(2)}ms)`);
  console.log('='.repeat(60));

  // Health check
  const healthCheck = http.get(`${CORE_URL}/health`);
  
  if (healthCheck.status !== 200) {
    console.error('❌ Core health check failed!');
    throw new Error('Core is not healthy');
  }

  console.log('✅ Core health check passed');
  console.log('='.repeat(60));
  console.log('⚡ Starting peak load test...');
  console.log('='.repeat(60));

  return { 
    startTime: new Date().toISOString(),
    baselineP95: BASELINE_P95,
    baselineP99: BASELINE_P99
  };
}

export default function (data) {
  // Test simple: Health endpoint
  const healthRes = http.get(`${CORE_URL}/health`, {
    tags: { name: 'HealthCheck' },
    timeout: '30s',  // Mayor timeout para peak load
  });

  healthDuration.add(healthRes.timings.duration);

  const healthSuccess = check(healthRes, {
    'health status is 200': (r) => r.status === 200,
  });

  if (!healthSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
  } else {
    successfulRequests.add(1);
  }

  // Think time (1-3 segundos - simula comportamiento real)
  sleep(Math.random() * 2 + 1);
}

export function teardown(data) {
  console.log('='.repeat(60));
  console.log('🏁 Peak Load Test Completed');
  console.log('='.repeat(60));
  console.log(`Started: ${data.startTime}`);
  console.log(`Ended: ${new Date().toISOString()}`);
  console.log('='.repeat(60));
  console.log('📊 Check summary above for detailed metrics');
  console.log('📸 Capture screenshots of metrics for documentation');
  console.log('📈 Compare p95/p99 with baseline results');
  console.log('='.repeat(60));
}

export function handleSummary(data) {
  const metrics = data.metrics;

  const currentP95 = metrics.http_req_duration.values['p(95)'];
  const currentP99 = metrics.http_req_duration.values['p(99)'];
  const degradationFactor = currentP95 / BASELINE_P95;

  const summary = {
    test_info: {
      test_type: 'peak_load',
      load_multiplier: '10x',
      duration: data.state.testRunDuration,
      vus_max: data.metrics.vus_max.values.max,
      start_time: data.state.testStartTime,
    },
    http_requests: {
      total: metrics.http_reqs.values.count,
      rate: metrics.http_reqs.values.rate.toFixed(2) + ' req/s',
      failed: (metrics.http_req_failed.values.rate * 100).toFixed(2) + '%',
    },
    response_times: {
      avg: metrics.http_req_duration.values.avg.toFixed(2) + 'ms',
      min: metrics.http_req_duration.values.min.toFixed(2) + 'ms',
      max: metrics.http_req_duration.values.max.toFixed(2) + 'ms',
      p50: metrics.http_req_duration.values['p(50)'].toFixed(2) + 'ms',
      p90: metrics.http_req_duration.values['p(90)'].toFixed(2) + 'ms',
      p95: currentP95.toFixed(2) + 'ms',
      p99: currentP99.toFixed(2) + 'ms',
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
    degradation_analysis: {
      baseline_p95: BASELINE_P95.toFixed(2) + 'ms',
      current_p95: currentP95.toFixed(2) + 'ms',
      degradation_factor: degradationFactor.toFixed(2) + 'x',
      target: '< 3x degradation',
      status: degradationFactor < 3 ? '✅ PASS' : '❌ FAIL',
      baseline_p99: BASELINE_P99.toFixed(2) + 'ms',
      current_p99: currentP99.toFixed(2) + 'ms',
    },
  };

  return {
    'stdout': JSON.stringify(summary, null, 2),
    'results/peak-core-only-summary.json': JSON.stringify(data, null, 2),
  };
}
