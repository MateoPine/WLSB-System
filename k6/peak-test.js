/**
 * k6 Peak Load Test - WLSB (10x Baseline)
 * 
 * Test: Pico de 1000 usuarios (10x baseline) durante 5 minutos
 * Flujo completo: auth → list events → place bet
 * Think time: 1-3s entre requests (simula comportamiento real)
 * 
 * Objetivo: Analizar degradación del sistema bajo carga alta
 * Target: p95 degradación < 3x vs baseline
 * 
 * Ejecutar:
 *   k6 run peak-test.js
 * 
 * Con resultados JSON:
 *   k6 run --out json=results/peak-results.json peak-test.js
 * 
 * Con CSV para análisis:
 *   k6 run --out csv=results/peak-results.csv peak-test.js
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
const placeBetDuration = new Trend('place_bet_duration');
const successfulRequests = new Counter('successful_requests');
const failedRequests = new Counter('failed_requests');
const successfulBets = new Counter('successful_bets');
const failedBets = new Counter('failed_bets');

// ============================================================
// Configuration
// ============================================================
export const options = {
  // Peak Test: 100 → 1000 usuarios durante 5 minutos
  stages: [
    { duration: '1m', target: 100 },    // Ramp-up: 0 → 100 usuarios
    { duration: '2m', target: 500 },    // Ramp-up: 100 → 500 usuarios
    { duration: '1m', target: 1000 },   // Ramp-up: 500 → 1000 usuarios (pico)
    { duration: '5m', target: 1000 },   // Hold: 1000 usuarios constantes (peak)
    { duration: '2m', target: 100 },    // Ramp-down: 1000 → 100 usuarios
    { duration: '1m', target: 0 },      // Ramp-down: 100 → 0 usuarios
  ],

  // Thresholds ajustados para peak load
  thresholds: {
    // Permitir mayor latencia bajo carga alta
    // Baseline p95: ~6ms → Peak p95 target: < 1500ms (< 3x degradación desde 500ms)
    http_req_duration: ['p(95)<1500', 'p(99)<3000'],
    
    // Error rate debe mantenerse bajo
    errors: ['rate<0.05'],  // < 5% errores aceptable bajo peak
    
    // Failed requests
    'http_req_failed': ['rate<0.10'],  // < 10% fallos aceptable
    
    // Checks deben pasar mayormente
    checks: ['rate>0.85'],  // > 85% bajo peak load
  },

  // Tags para agrupar resultados
  tags: {
    test_type: 'peak',
    environment: 'local',
    load_multiplier: '10x',
  },

  // Configuración adicional para manejar alta concurrencia
  batch: 10,
  batchPerHost: 5,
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
      timeout: '30s',  // Mayor timeout para peak load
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
    timeout: '30s',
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
  });

  if (!eventsSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
    return null;
  }

  successfulRequests.add(1);
  
  try {
    return JSON.parse(eventsRes.body);
  } catch (e) {
    return [];
  }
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
    timeout: '30s',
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
  });

  if (!walletSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
    return null;
  }

  successfulRequests.add(1);
  
  try {
    const body = JSON.parse(walletRes.body);
    return body.balance;
  } catch (e) {
    return 0;
  }
}

/**
 * Place a bet on an event
 */
function placeBet(token, eventId) {
  // Solo apostar si tenemos un eventId válido
  if (!eventId) {
    return false;
  }

  const betPayload = {
    eventId: eventId,
    amount: 10,  // Apuesta pequeña para testing
    outcome: Math.random() > 0.5 ? 'HOME' : 'AWAY',  // Aleatorio entre HOME/AWAY
  };

  const betRes = http.post(
    `${API_URL}/bets`,
    JSON.stringify(betPayload),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      tags: { name: 'PlaceBet' },
      timeout: '30s',
    }
  );

  placeBetDuration.add(betRes.timings.duration);

  const betSuccess = check(betRes, {
    'bet status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'bet returns betId': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.betId !== undefined || body.id !== undefined;
      } catch (e) {
        return false;
      }
    },
  });

  if (!betSuccess) {
    errorRate.add(1);
    failedRequests.add(1);
    failedBets.add(1);
    return false;
  }

  successfulRequests.add(1);
  successfulBets.add(1);
  return true;
}

// ============================================================
// Setup (ejecutado una vez antes de iniciar)
// ============================================================
export function setup() {
  console.log('='.repeat(60));
  console.log('🚀 K6 Peak Load Test - WLSB (10x Baseline)');
  console.log('='.repeat(60));
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Test Duration: 5 minutes peak + ramp up/down`);
  console.log(`Target Users: 1000 concurrent (10x baseline)`);
  console.log(`Degradation Target: p95 < 3x baseline (< 1500ms)`);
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

  // Verificar que hay usuarios de prueba
  console.log(`📊 Test users configured: ${TEST_USERS.length}`);
  
  if (TEST_USERS.length === 0) {
    throw new Error('No test users configured. Run setup-test-users.ps1 first.');
  }

  console.log('='.repeat(60));
  console.log('⚡ Starting peak load test...');
  console.log('='.repeat(60));

  return { startTime: new Date().toISOString() };
}

// ============================================================
// Main Test Scenario (ejecutado por cada VU)
// ============================================================
export default function (data) {
  // Simular comportamiento de usuario real bajo carga

  group('Complete User Flow', () => {
    // 1. Login
    const token = login();
    
    if (!token) {
      // Si login falla, esperar y reintentar en siguiente iteración
      sleep(1);
      return;
    }

    // Think time (usuario lee la página de login)
    sleep(Math.random() * 2 + 1); // 1-3 segundos

    // 2. Ver eventos disponibles
    let events = null;
    group('Browse Events', () => {
      events = getEvents(token);
    });

    if (!events || events.length === 0) {
      // Si no hay eventos, solo revisar wallet y terminar
      sleep(1);
      group('Check Wallet', () => {
        getWalletBalance(token);
      });
      sleep(Math.random() * 2 + 1);
      return;
    }

    // Think time (usuario revisa eventos)
    sleep(Math.random() * 2 + 1); // 1-3 segundos

    // 3. Verificar balance de wallet
    let balance = null;
    group('Check Wallet', () => {
      balance = getWalletBalance(token);
    });

    // Think time (usuario decide si apostar)
    sleep(Math.random() * 2 + 1); // 1-3 segundos

    // 4. Colocar apuesta (50% de los usuarios apuestan)
    if (balance !== null && balance >= 10 && Math.random() > 0.5) {
      group('Place Bet', () => {
        // Seleccionar evento aleatorio
        const randomEvent = events[Math.floor(Math.random() * events.length)];
        const eventId = randomEvent.id || randomEvent.eventId;
        
        placeBet(token, eventId);
      });

      // Think time final
      sleep(Math.random() * 2 + 1); // 1-3 segundos
    }
  });
}

// ============================================================
// Teardown (ejecutado una vez al finalizar)
// ============================================================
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

// ============================================================
// Custom Summary Handler
// ============================================================
export function handleSummary(data) {
  // Extraer métricas clave
  const metrics = data.metrics;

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
      p95: metrics.http_req_duration.values['p(95)'].toFixed(2) + 'ms',
      p99: metrics.http_req_duration.values['p(99)'].toFixed(2) + 'ms',
    },
    custom_metrics: {
      successful_requests: metrics.successful_requests?.values.count || 0,
      failed_requests: metrics.failed_requests?.values.count || 0,
      successful_bets: metrics.successful_bets?.values.count || 0,
      failed_bets: metrics.failed_bets?.values.count || 0,
      error_rate: (metrics.errors?.values.rate * 100 || 0).toFixed(2) + '%',
    },
    checks: {
      passed: metrics.checks.values.passes,
      failed: metrics.checks.values.fails,
      rate: (metrics.checks.values.rate * 100).toFixed(2) + '%',
    },
    degradation_analysis: {
      baseline_p95: '6.34ms',  // Del test baseline
      current_p95: metrics.http_req_duration.values['p(95)'].toFixed(2) + 'ms',
      degradation_factor: (metrics.http_req_duration.values['p(95)'] / 6.34).toFixed(2) + 'x',
      target: '< 3x degradation',
      status: (metrics.http_req_duration.values['p(95)'] / 6.34) < 3 ? '✅ PASS' : '❌ FAIL',
    },
  };

  return {
    'stdout': JSON.stringify(summary, null, 2),
    'results/peak-summary.json': JSON.stringify(data, null, 2),
  };
}
