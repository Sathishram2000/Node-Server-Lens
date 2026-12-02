'use strict';
// Serves the UI, the JSON API and the live WebSocket for a set of sources.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const LOGIN = fs.readFileSync(path.join(__dirname, '..', 'public', 'login.html'), 'utf8');
const SESSION_DAYS = 7;
const MAX_FAILS = 10, FAIL_WINDOW = 15 * 60 * 1000;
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
function createDashboard({ base, title = 'Server Lens', auth, interval = 2000, hub = false, sources, storage }) {
  const token = crypto.randomBytes(24).toString('hex'); // per-process key for the dashboard socket
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const clients = new Set();
  const watched = new WeakSet();

  const send = (ws, msg) => { try { ws.send(JSON.stringify(msg)); } catch { /* socket gone */ } };

  // Sessions: a signed "expiry.signature" cookie. The key comes from the credentials, so sessions
  // survive restarts and changing the password signs everyone out.
  const login = auth && typeof auth === 'object';
  const key = login ? hash(`server-lens-session:${base}:${auth.username}:${auth.password}`) : null;
  const sign = (v) => crypto.createHmac('sha256', key).update(String(v)).digest('base64url');
  const cookieName = login ? 'sl_' + sign('cookie-name').slice(0, 10) : '';
  const fails = new Map(); // ip -> { n, first }

  function validSession(req) {
    const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${cookieName}=([^;]+)`));
    if (!m) return false;
    const [exp, sig] = decodeURIComponent(m[1]).split('.');
    return Number(exp) > Date.now() && !!sig && safeEqual(sig, sign(exp));
  }

  function authorized(req) {
    if (!auth) return true;
    if (typeof auth === 'function') return !!auth(req);
    if (validSession(req)) return true;
    const h = req.headers.authorization || ''; // Basic auth still works for curl / scripts
    return h.startsWith('Basic ') && safeEqual(Buffer.from(h.slice(6), 'base64').toString(), `${auth.username}:${auth.password}`);
  }

  function cookie(req, value, maxAge) {
    const secure = req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
    return `${cookieName}=${value}; Path=${base || '/'}; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
  }

  function loginPage(res, code, error) {
    const cfg = JSON.stringify({ title, login: `${base}/login`, next: `${base}/`, error: error || '' }).replace(/</g, '\\u003c');
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff' });
    res.end(LOGIN.replace('__SL_CONFIG__', cfg).replace('__SL_LOGIN__', `${base}/login`));
    return true;
  }

  async function handleLogin(req, res) {
    const ip = req.socket.remoteAddress || '';
    const now = Date.now();
    const f = fails.get(ip);
    if (f && now - f.first > FAIL_WINDOW) fails.delete(ip);
    const wantsHtml = !String(req.headers['content-type'] || '').includes('json');
    const reply = (code, error) => (wantsHtml ? loginPage(res, code, error) : json(res, code, { error }));
    if ((fails.get(ip) || {}).n >= MAX_FAILS) {
      res.setHeader('Retry-After', String(Math.ceil(FAIL_WINDOW / 1000)));
      return reply(429, 'Too many attempts. Try again in 15 minutes.');
    }
    let body;
    try { body = await readForm(req); } catch { return reply(400, 'Invalid request.'); }
    const ok = safeEqual(String(body.username || ''), auth.username) & safeEqual(String(body.password || ''), auth.password); // no short-circuit
    if (!ok) {
      const e = fails.get(ip) || { n: 0, first: now };
      e.n++; fails.set(ip, e);
      if (fails.size > 10000) fails.clear(); // memory guard
      return reply(401, 'Wrong username or password.');
    }
    fails.delete(ip);
    const exp = now + SESSION_DAYS * 864e5;
    res.setHeader('Set-Cookie', cookie(req, `${exp}.${sign(exp)}`, SESSION_DAYS * 86400));
    if (wantsHtml) { res.writeHead(303, { Location: `${base}/` }); res.end(); return true; }
    return json(res, 200, { ok: true });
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
    s.disconnected = hub && sources.disconnected ? sources.disconnected() : null;
    s.storage = storage ? storage() : null;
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
    if (!src) { // hub with no servers yet: send the empty list so the page can say so
      ws.srcId = undefined;
      if (hub) send(ws, { type: 'empty', data: { servers: [], disconnected: sources.disconnected ? sources.disconnected() : [], storage: storage ? storage() : null } });
      return;
    }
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
    if (login && sub === '/login' && req.method === 'POST') { handleLogin(req, res); return true; }
    if (login && sub === '/logout' && req.method === 'POST') {
      res.writeHead(303, { 'Set-Cookie': cookie(req, '', 0), Location: `${base}/` });
      res.end();
      return true;
    }
    if (!authorized(req)) {
      if (login && req.method === 'GET' && (sub === '/' || sub === '/login')) return loginPage(res, 401);
      return json(res, 401, { error: 'Sign in required' });
    }
    if (sub === '/login' && req.method === 'GET') { res.writeHead(303, { Location: `${base}/` }); res.end(); return true; }
    if (sub === '/' && req.method === 'GET') {
      const cfg = JSON.stringify({ base, ws: `${base}/ws`, token, title, interval, hub, signOut: !!login && validSession(req) }).replace(/</g, '\\u003c');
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

/** Reads a small JSON or urlencoded body (or uses one a body parser already read). */
function readForm(req, limit = 8 * 1024) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { req.destroy(); reject(new Error('too large')); } else chunks.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString();
      try {
        resolve(String(req.headers['content-type'] || '').includes('json') ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw)));
      } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
  return true;
}

module.exports = { createDashboard, normBase, json, safeEqual };
