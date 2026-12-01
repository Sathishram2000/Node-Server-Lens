'use strict';
// Serves the UI, the JSON API and the live WebSocket for a set of sources.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

function normBase(p) {
  const s = String(p == null ? '/server-lens' : p).replace(/^\/+|\/+$/g, '');
  return s ? '/' + s : '';
}

/**
 * @param {object} o
 * @param {string} o.base       mount path ('' for root)
 * @param {object} o.sources    { list(): Source[], get(id): Source|undefined }
 * @param {boolean} [o.hub]     multi-server mode
 */
function createDashboard({ base, title = 'Server Lens', auth, interval = 2000, hub = false, sources }) {
  const token = crypto.randomBytes(24).toString('hex'); // per-process key for the dashboard socket
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const clients = new Set();
  const watched = new WeakSet();

  const send = (ws, msg) => { try { ws.send(JSON.stringify(msg)); } catch { /* socket gone */ } };

  function authorized(req) {
    if (!auth) return true;
    if (typeof auth === 'function') return !!auth(req);
    const h = req.headers.authorization || '';
    if (!h.startsWith('Basic ')) return false;
    return safeEqual(Buffer.from(h.slice(6), 'base64').toString(), `${auth.username}:${auth.password}`);
  }

  function summary(src) {
    const nowMin = Math.floor(Date.now() / 60000);
    const lh = src.metrics.window(nowMin - 59, nowMin + 1);
    const info = src.info();
    return { id: src.id, name: src.name, kind: src.kind, health: src.health(), lastSeen: src.lastSeen, host: info.hostname, url: src.url, count: lh.count, errors: lh.errors, avgMs: lh.avgMs, total: src.metrics.total };
  }

  function snapshot(src) {
    const s = src.metrics.snapshot();
    s.id = src.id; s.name = src.name; s.kind = src.kind;
    s.server = src.info();
    s.health = src.health();
    s.servers = hub ? sources.list().map(summary) : null;
    s.clients = clients.size;
    return s;
  }

  function watch(src) {
    if (watched.has(src.logs)) return;
    watched.add(src.logs);
    src.logs.on('log', (entry) => {
      for (const ws of clients) if (ws.srcId === src.id) send(ws, { type: 'log', data: entry });
    });
  }

  function subscribe(ws, id) {
    const src = sources.get(id) || sources.list()[0];
    if (!src) return;
    ws.srcId = src.id;
    send(ws, { type: 'init', data: { snapshot: snapshot(src), logs: src.logs.entries } });
  }

  const ticker = setInterval(() => {
    if (!clients.size) return;
    const cache = new Map();
    for (const ws of clients) {
      const src = sources.get(ws.srcId);
      if (!src) { subscribe(ws); continue; } // server was removed
      if (!cache.has(src.id)) cache.set(src.id, snapshot(src));
      send(ws, { type: 'snapshot', data: cache.get(src.id) });
    }
  }, interval);
  ticker.unref();

  const isWs = (req) => (req.url || '').split('?')[0] === `${base}/ws`;

  function handleUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://localhost');
    if (!safeEqual(url.searchParams.get('token') || '', token)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      clients.add(ws);
      ws.on('close', () => clients.delete(ws));
      ws.on('error', () => clients.delete(ws));
      ws.on('message', (raw) => {
        let m; try { m = JSON.parse(raw); } catch { return; }
        if (m && m.type === 'subscribe' && typeof m.id === 'string') subscribe(ws, m.id);
      });
      subscribe(ws, url.searchParams.get('server') || undefined);
    });
  }

  /** Returns true if the request was handled. */
  function handle(req, res, pathname) {
    const sub = pathname.slice(base.length) || '/';
    const q = new URL(req.url, 'http://localhost').searchParams;
    if (sub === '/health') { // public & minimal, for load balancers / uptime checks
      const src = sources.list()[0];
      return json(res, 200, { status: src ? src.health() : 'unknown', uptime: process.uptime(), timestamp: Date.now() });
    }
    if (!authorized(req)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Server Lens"', 'Content-Type': 'text/plain' });
      return res.end('Authentication required');
    }
    if (sub === '/' && req.method === 'GET') {
      const cfg = JSON.stringify({ base, ws: `${base}/ws`, token, title, interval, hub }).replace(/</g, '\\u003c');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' });
      return res.end(HTML.replace('__SL_CONFIG__', cfg));
    }
    if (sub === '/api/snapshot') {
      const src = sources.get(q.get('server')) || sources.list()[0];
      return src ? json(res, 200, snapshot(src)) : json(res, 404, { error: 'no servers' });
    }
    if (sub === '/api/servers' && req.method === 'GET') return json(res, 200, sources.list().map(summary));
    if (sub === '/api/logs') {
      const src = sources.get(q.get('server')) || sources.list()[0];
      return json(res, 200, src ? src.logs.entries : []);
    }
    return false;
  }

  function close() {
    clearInterval(ticker);
    for (const ws of clients) ws.terminate();
  }

  return { handle, handleUpgrade, isWs, authorized, watch, snapshot, close, base };
}

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
  return true;
}

module.exports = { createDashboard, normBase, json, safeEqual };
