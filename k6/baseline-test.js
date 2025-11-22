/**
 * k6 Baseline Load Test - WLSB
 * 
 * Test: 100 usuarios concurrentes durante 2 minutos
 * Endpoints: /api/events, /api/wallet/balance
 * 
 * Métricas capturadas:
 * - p95, p99 (percentiles de latencia)
 * - Throughput (requests/second)
 * - Error rate (%)
 * 
 * Ejecutar:
 *   k6 run baseline-test.js
 * 
 * Con resultados JSON:
 *   k6 run --out json=results/baseline-results.json baseline-test.js
 * 
 * Con HTML report:
 *   k6 run --out json=results/baseline-results.json baseline-test.js
 *   k6-reporter results/baseline-results.json
 */

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

// ============================================================
// Custom Metrics
// ============================================================
const errorRate = new Rate('errors');
const loginDuration = new Trend('login_duration');
const eventsDuration = new Trend('events_duration');
const walletBalanceDuration = new Trend('wallet_balance_duration');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');

// ============================================================
// Configuration
// ============================================================
export const options = {
  // Baseline: 100 usuarios durante 2 minutos
  stages: [
    { duration: '30s', target: 50 },   // Ramp-up: 0 → 50 usuarios
    { duration: '30s', target: 100 },  // Ramp-up: 50 → 100 usuarios
    { duration: '2m', target: 100 },   // Hold: 100 usuarios constantes
    { duration: '30s', target: 0 },    // Ramp-down: 100 → 0 usuarios
  ],

  // Thresholds (límites aceptables)
  thresholds: {
    // 95% de requests deben completarse en < 500ms
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    
    // Error rate debe ser < 1%
    errors: ['rate<0.01'],
    
    // 95% de requests deben ser exitosos
    'http_req_failed': ['rate<0.05'],
    
    // Checks deben pasar > 95% del tiempo
    checks: ['rate>0.95'],
  },

  // Tags para agrupar resultados
  tags: {
    test_type: 'baseline',
    environment: 'local',
  },
};

// ============================================================
// Configuration Variables
// ============================================================
const BASE_URL = __ENV.BASE_URL || 'http://localhost:80';
const API_URL = `${BASE_URL}/api`;

// Usuarios de prueba (deben existir en la BD)
const TEST_USERS = [
  { email: 'user1@test.com', password: 'password123' },
  { email: 'user2@test.com', password: 'password123' },
  { email: 'user3@test.com', password: 'password123' },
  { email: 'user4@test.com', password: 'password123' },
  { email: 'user5@test.com', password: 'password123' },
];

// ============================================================
// Helper Functions
// ============================================================

/**
 * Login y obtener JWT token
 */
function login() {
  // Seleccionar usuario aleatorio
  const user = TEST_USERS[Math.floor(Math.random() * TEST_USERS.length)];

  const loginRes = http.post(
    `${API_URL}/auth/login`,
    JSON.stringify({
      email: user.email,
      password: user.password,
    }),
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'Login' },
    }
  );

  loginDuration.add(loginRes.timings.duration);

  const loginSuccess = check(loginRes, {
    'login status is 200': (r) => r.status === 200,
    'login returns token': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.token !== undefined;
      } catch (e) {
        return false;
      }
    },
  });

  if (!loginSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
    console.error(`Login failed: ${loginRes.status} - ${loginRes.body}`);
    return null;
  }

  successfulRequests.add(1);
  const body = JSON.parse(loginRes.body);
  return body.token;
}

/**
 * Get events list
 */
function getEvents(token) {
  const eventsRes = http.get(`${API_URL}/events`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    tags: { name: 'GetEvents' },
  });

  eventsDuration.add(eventsRes.timings.duration);

  const eventsSuccess = check(eventsRes, {
    'events status is 200': (r) => r.status === 200,
    'events returns array': (r) => {
      try {
        const body = JSON.parse(r.body);
        return Array.isArray(body);
      } catch (e) {
        return false;
      }
    },
    'events response time < 500ms': (r) => r.timings.duration < 500,
  });

  if (!eventsSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
  } else {
    successfulRequests.add(1);
  }

  return eventsSuccess;
}

/**
 * Get wallet balance
 */
function getWalletBalance(token) {
  const walletRes = http.get(`${API_URL}/wallet/balance`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    tags: { name: 'GetWalletBalance' },
  });

  walletBalanceDuration.add(walletRes.timings.duration);

  const walletSuccess = check(walletRes, {
    'wallet status is 200': (r) => r.status === 200,
    'wallet returns balance': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.balance !== undefined;
      } catch (e) {
        return false;
      }
    },
    'wallet response time < 500ms': (r) => r.timings.duration < 500,
  });

  if (!walletSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
  } else {
    successfulRequests.add(1);
  }

  return walletSuccess;
}

// ============================================================
// Setup (ejecutado una vez antes de iniciar)
// ============================================================
export function setup() {
  console.log('='.repeat(60));
  console.log('🚀 K6 Baseline Load Test - WLSB');
  console.log('='.repeat(60));
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Test Duration: 2 minutes + ramp up/down`);
  console.log(`Target Users: 100 concurrent`);
  console.log('='.repeat(60));

  // Verificar que el sistema está disponible
  const healthCheck = http.get(`${BASE_URL}/health`);
  
  if (healthCheck.status !== 200) {
    console.error('❌ System health check failed!');
    console.error(`Status: ${healthCheck.status}`);
    console.error(`Body: ${healthCheck.body}`);
    throw new Error('System is not healthy. Aborting test.');
  }

  console.log('✅ System health check passed');
  console.log('='.repeat(60));

  return { startTime: new Date().toISOString() };
}

// ============================================================
// Main Test Scenario (ejecutado por cada VU)
// ============================================================
export default function (data) {
  // Simular comportamiento de usuario real

  group('Authentication Flow', () => {
    // 1. Login
    const token = login();
    
    if (!token) {
      // Si login falla, esperar y reintentar en siguiente iteración
      sleep(1);
      return;
    }

    // Think time (usuario lee la página)
    sleep(Math.random() * 2 + 1); // 1-3 segundos

    // 2. Ver eventos disponibles
    group('Browse Events', () => {
      getEvents(token);
    });

    // Think time
    sleep(Math.random() * 2 + 1);

    // 3. Verificar balance de wallet
    group('Check Wallet', () => {
      getWalletBalance(token);
    });

    // Think time antes de siguiente iteración
    sleep(Math.random() * 3 + 2); // 2-5 segundos
  });
}

// ============================================================
// Teardown (ejecutado una vez al finalizar)
// ============================================================
export function teardown(data) {
  console.log('='.repeat(60));
  console.log('🏁 Test Completed');
  console.log('='.repeat(60));
  console.log(`Started: ${data.startTime}`);
  console.log(`Ended: ${new Date().toISOString()}`);
  console.log('='.repeat(60));
  console.log('📊 Check summary above for detailed metrics');
  console.log('='.repeat(60));
}

// ============================================================
// Custom Summary Handler
// ============================================================
export function handleSummary(data) {
  // Extraer métricas clave
  const metrics = data.metrics;

  const summary = {
    test_info: {
      start_time: data.state.testRunDuration,
      vus_max: data.metrics.vus_max.values.max,
    },
    http_requests: {
      total: metrics.http_reqs.values.count,
      rate: metrics.http_reqs.values.rate.toFixed(2) + ' req/s',
      failed: metrics.http_req_failed.values.rate.toFixed(4),
    },
    response_times: {
      avg: metrics.http_req_duration.values.avg.toFixed(2) + 'ms',
      min: metrics.http_req_duration.values.min.toFixed(2) + 'ms',
      max: metrics.http_req_duration.values.max.toFixed(2) + 'ms',
      p50: metrics.http_req_duration.values['p(50)'].toFixed(2) + 'ms',
      p90: metrics.http_req_duration.values['p(90)'].toFixed(2) + 'ms',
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
    'results/baseline-summary.json': JSON.stringify(data, null, 2),
  };
}
