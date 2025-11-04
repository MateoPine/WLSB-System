#!/usr/bin/env node
/*
  Smoke test for the WLSB stack.
  Steps:
  1. Wait for nginx (http://localhost/health)
  2. Run seed inside core container
  3. Read wallet for apostador1@test.com to get userId and balance
  4. List events and pick a live event id
  5. Generate JWT for seeded user by running a node snippet inside web-api container
  6. Place a bet via Web API (/api/bets)
  7. Verify wallet balance decreased

  Usage: node scripts/smoke-test.js
*/

const axios = require('axios');
const { execSync } = require('child_process');

const ROOT = process.cwd();
const NGINX_HEALTH = 'http://localhost/health';
const API_BASE = 'http://localhost'; // Nginx reverse proxy

function exec(cmd) {
  try {
    return execSync(cmd, { stdio: ['pipe', 'pipe', 'pipe'], encoding: 'utf8' }).trim();
  } catch (err) {
    throw new Error(`Command failed: ${cmd}\n${err.stdout || ''}\n${err.stderr || err.message}`);
  }
}

async function waitFor(url, timeoutMs = 120000, intervalMs = 2000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await axios.get(url, { timeout: 2000 });
      if (r.status === 200) return;
    } catch (e) {
      // ignore
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function run() {
  console.log('1) Waiting for Nginx health...');
  await waitFor(NGINX_HEALTH);
  console.log(' -> Nginx healthy');

  console.log('2) Running seed in core container...');
  exec('docker-compose exec -T core npm run seed');
  console.log(' -> Seed completed');

  console.log('3) Reading wallet for apostador1@test.com');
  const walletResp = await axios.get(`${API_BASE}/internal/wallet/apostador1@test.com`, { timeout: 5000 });
  if (!walletResp.data || !walletResp.data.userId) throw new Error('Wallet response malformed');
  const userId = walletResp.data.userId;
  const beforeBalance = Number(walletResp.data.balance);
  console.log(` -> userId=${userId}, balance=${beforeBalance}`);

  console.log('4) Listing events and selecting first live event');
  const eventsResp = await axios.get(`${API_BASE}/internal/events`, { timeout: 5000 });
  if (!eventsResp.data || !Array.isArray(eventsResp.data.events) || eventsResp.data.events.length === 0) throw new Error('No events returned');
  // prefer a live event
  let event = eventsResp.data.events.find((e) => e.status === 'live') || eventsResp.data.events[0];
  const eventId = event.id || event.eventId || event.event_id;
  console.log(` -> picked eventId=${eventId} (${event.homeTeam} vs ${event.awayTeam})`);

  console.log('5) Generating JWT for seeded user inside web-api container');
  // Use docker to sign token with the same secret used by web-api
  const signCmd = `docker-compose exec -T web-api node -e "const jwt=require('jsonwebtoken');console.log(jwt.sign({userId:'${userId}',email:'apostador1@test.com',role:'bettor'}, process.env.JWT_SECRET||'your-super-secret-jwt-key-change-in-production', {issuer:'wlsb-web-api', expiresIn: process.env.JWT_EXPIRES_IN||'24h'}));"`;
  const token = exec(signCmd);
  console.log(' -> token generated');

  console.log('6) Placing a bet via Web API (amount 100)');
  const betBody = { eventId, option: 'home', amount: 100 };
  const betResp = await axios.post(`${API_BASE}/api/bets`, betBody, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 });
  console.log(' -> bet response:', JSON.stringify(betResp.data));

  console.log('7) Verifying wallet balance after bet');
  const walletAfter = await axios.get(`${API_BASE}/internal/wallet/apostador1@test.com`, { timeout: 5000 });
  const afterBalance = Number(walletAfter.data.balance);
  console.log(` -> before=${beforeBalance} after=${afterBalance}`);

  if (afterBalance !== beforeBalance - 100) {
    throw new Error(`Balance mismatch after bet: expected ${beforeBalance - 100} got ${afterBalance}`);
  }

  console.log('\nSMOKE TEST SUCCESS: bet placed and wallet updated correctly');
}

run().catch((err) => {
  console.error('\nSMOKE TEST FAILED:', err.message || err);
  process.exit(2);
});
