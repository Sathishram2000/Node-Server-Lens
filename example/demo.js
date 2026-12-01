// One command demo: a hub on :4000, two agent servers, one URL monitor, and fake history.
const path = require('path');
const { fork } = require('child_process');
const { createHub } = require('..');

const KEY = 'demo-key';
const hub = createHub({ key: KEY, dataFile: false, title: 'Server Lens' });

// Fake 13 months of history so Week / Month / Year charts have something to show.
const { hourKey, HOUR } = require('../src/metrics');
function seed(id, name, scale) {
  hub.ingest({ id, name, requests: [] });
  const m = hub.sources.get(id).metrics;
  const now = Date.now();
  for (let t = now - 395 * 24 * HOUR; t < now - HOUR; t += HOUR) {
    const h = new Date(t).getHours(), day = new Date(t).getDay();
    const growth = 0.4 + 0.6 * (1 - (now - t) / (395 * 24 * HOUR));
    const c = Math.round(scale * growth * (h > 8 && h < 23 ? 1 : 0.25) * (day === 0 || day === 6 ? 0.55 : 1) * (0.7 + Math.random() * 0.6));
    m.hours.set(hourKey(t), { c, e: Math.round(c * 0.012 * Math.random()), t: c * (35 + Math.random() * 30) });
    m.total += c; m.totalMs += c * 50; m.errors += Math.round(c * 0.004); m.status['2xx'] += Math.round(c * 0.9); m.status['4xx'] += Math.round(c * 0.08); m.status['5xx'] += Math.round(c * 0.02);
  }
  for (let t = now - 25 * HOUR; t < now; t += 60000) {
    const c = Math.round(scale / 60 * (0.6 + Math.random() * 0.8));
    m.minutes.set(Math.floor(t / 60000), { c, e: Math.random() < 0.1 ? 1 : 0, t: c * 45 });
  }
}
seed('orders-api', 'Orders API', 900);
seed('auth-service', 'Auth Service', 400);

hub.listen(4000, () => {
  console.log('Hub:  http://localhost:4000');
  const agent = (name, id, port, rate) => fork(path.join(__dirname, 'agent.js'), [], { env: { ...process.env, NAME: name, PORT: port, RATE: rate, SERVER_LENS_KEY: KEY, HUB_ID: id } });
  agent('Orders API', 'orders-api', 3001, 180);
  agent('Auth Service', 'auth-service', 3002, 450);
  // A URL monitor pointing at agent #1's health route (works for any stack)
  fetch('http://localhost:4000/api/monitors', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Orders /health', url: 'http://localhost:3001/health' }) }).catch(() => {});
});
