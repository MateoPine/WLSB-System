/**
 * k6 Load Test - DÍA 16: Baseline Test
 * 100 usuarios × 2 minutos
 * 
 * Endpoints testeados:
 * - /events (GET) - Listar eventos disponibles
 * - /wallet/balance (GET) - Consultar balance de wallet
 * - /auth/fiscal/login (POST) - Login fiscal
 * 
 * Métricas capturadas:
 * - p95, p99 response time
 * - Throughput (requests/s)
 * - Error rate
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';
import { randomItem } from 'https://jslib.k6.io/k6-utils/1.2.0/index.js';

// Custom metrics
const errorRate = new Rate('errors');
const loginDuration = new Trend('login_duration');
const eventsDuration = new Trend('events_duration');
const balanceDuration = new Trend('balance_duration');
const throughput = new Counter('total_requests');
const successfulRequests = new Counter('successful_requests');

export const options = {
  stages: [
    { duration: '30s', target: 100 },  // Ramp-up to 100 users
    { duration: '2m', target: 100 },   // Sustained 100 users × 2 min
    { duration: '30s', target: 0 },    // Ramp-down
  ],
  thresholds: {
    http_req_duration: ['p(95)<2000', 'p(99)<3000'],
    errors: ['rate<0.05'],
    http_req_failed: ['rate<0.05'],
    checks: ['rate>0.90'],
    login_duration: ['p(95)<1500'],
    events_duration: ['p(95)<1000'],
    balance_duration: ['p(95)<500'],
  },
};

const BASE_URL = 'http://localhost';

// Multiple fiscal users for distributed load testing
const FISCAL_USERS = [
  { email: 'fiscal@wlsb.com', password: 'fiscal123' },
  { email: 'fiscal1@wlsb.com', password: 'fiscal123' },
  { email: 'fiscal2@wlsb.com', password: 'fiscal123' },
  { email: 'fiscal3@wlsb.com', password: 'fiscal123' },
];

// Sample emails for testing
const TEST_EMAILS = [
  'test1@example.com',
  'test2@example.com',
  'test3@example.com',
  'fiscal@wlsb.com',
];

export function setup() {
  console.log('🚀 DÍA 16: Baseline Test - 100 usuarios × 2 min');
  console.log('📋 Endpoints: /events, /wallet/balance, /auth/fiscal/login');
  
  // Health check
  const res = http.get(`${BASE_URL}/health`);
  if (res.status !== 200) {
    console.error('❌ Health check failed:', res.status, res.body);
    throw new Error('System not healthy');
  }
  
  console.log('✅ System healthy');
  console.log('📊 Métricas: p95, p99, throughput, error rate');
  
  return { start: Date.now() };
}

export default function () {
  throughput.add(1);
  
  const scenario = Math.random();
  
  if (scenario < 0.4) {
    // 40% - Test /events endpoint
    testEvents();
  } else if (scenario < 0.7) {
    // 30% - Test /wallet/balance endpoint
    testBalance();
  } else {
    // 30% - Test fiscal login + operations
    testFiscalLogin();
  }
  
  sleep(1 + Math.random() * 2); // 1-3 seconds think time
}

function testEvents() {
  const eventsRes = http.get(
    `${BASE_URL}/events`,
    { tags: { name: 'GetEvents' } }
  );
  
  eventsDuration.add(eventsRes.timings.duration);
  
  const success = check(eventsRes, {
    'GET /events - has data': (r) => {
      if (r.status !== 200) return false;
      try {
        const data = JSON.parse(r.body);
        return Array.isArray(data) || (data && typeof data === 'object');
      } catch {
        return false;
      }
    },
    'GET /events - response time < 2s': (r) => r.timings.duration < 2000,
  });
  
  if (success) {
    successfulRequests.add(1);
  } else {
    errorRate.add(1);
  }
}

function testBalance() {
  const email = randomItem(TEST_EMAILS);
  
  const balanceRes = http.get(
    `${BASE_URL}/wallet/balance/${email}`,
    { tags: { name: 'GetBalance' } }
  );
  
  balanceDuration.add(balanceRes.timings.duration);
  
  const success = check(balanceRes, {
    'GET /wallet/balance - status ok': (r) => r.status >= 200 && r.status < 500,
    'GET /wallet/balance - response time < 1s': (r) => r.timings.duration < 1000,
  });
  
  if (balanceRes.status === 200) {
    successfulRequests.add(1);
  } else if (balanceRes.status >= 500) {
    errorRate.add(1);
  }
}

function testFiscalLogin() {
  // Distribute load across multiple fiscal users
  const fiscalUser = FISCAL_USERS[Math.floor(Math.random() * FISCAL_USERS.length)];
  
  const loginPayload = JSON.stringify({
    email: fiscalUser.email,
    password: fiscalUser.password,
  });
  
  const loginRes = http.post(
    `${BASE_URL}/auth/fiscal/login`,
    loginPayload,
    {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'FiscalLogin' },
    }
  );
  
  loginDuration.add(loginRes.timings.duration);
  
  const success = check(loginRes, {
    'POST /auth/fiscal/login - status 200': (r) => r.status === 200,
    'POST /auth/fiscal/login - has token': (r) => {
      try {
        const body = JSON.parse(r.body);
        return body.token !== undefined;
      } catch {
        return false;
      }
    },
    'POST /auth/fiscal/login - response time < 2s': (r) => r.timings.duration < 2000,
  });
  
  if (!success) {
    errorRate.add(1);
    return;
  }
  
  successfulRequests.add(1);
  
  // After successful login, test events with auth
  try {
    const token = JSON.parse(loginRes.body).token;
    
    const eventsRes = http.get(
      `${BASE_URL}/events?status=pending`,
      {
        headers: { 'Authorization': `Bearer ${token}` },
        tags: { name: 'GetEventsAuth' },
      }
    );
    
    eventsDuration.add(eventsRes.timings.duration);
    
    if (check(eventsRes, {
      'GET /events (auth) - status 200': (r) => r.status === 200,
    })) {
      successfulRequests.add(1);
    } else {
      errorRate.add(1);
    }
  } catch (e) {
    errorRate.add(1);
  }
}

export function teardown(data) {
  const duration = (Date.now() - data.start) / 1000;
  console.log(`\n✅ DÍA 16 - Baseline Test completed in ${duration.toFixed(1)}s`);
  console.log('📊 Métricas capturadas:');
  console.log('   - p95 y p99 de http_req_duration');
  console.log('   - Throughput (total_requests)');
  console.log('   - Error rate (errors)');
  console.log('   - Login, Events y Balance duration');
  console.log('\n💡 Revisar thresholds arriba para validar cumplimiento');
}
