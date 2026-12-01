'use strict';
// Standalone hub: one dashboard for many servers (agents push in, URLs are polled).
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { localSource, remoteSource, urlSource } = require('./source');
const { createDashboard, normBase, json, safeEqual } = require('./dashboard');
const { normalizePath } = require('./metrics');
const { fileStore, mongoStore } = require('./store');

const MAX_SERVERS = 200;
const ID_RE = /^[\w.-]{1,64}$/;
const str = (v, max) => String(v == null ? '' : v).slice(0, max);
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

function createHub(opts = {}) {
  const base = normBase(opts.path == null ? '' : opts.path);
  const key = opts.key;
  const dataFile = opts.dataFile === false ? null : path.resolve(opts.dataFile || path.join(process.cwd(), 'server-lens-data.json'));
  const checkInterval = (opts.checkInterval || 30) * 1000;

  const self = localSource({ id: 'hub', name: opts.name || 'Server Lens Hub', captureConsole: opts.captureConsole !== false });
  const sources = new Map([[self.id, self]]);
  const blocked = new Map(); // disconnected agent id -> { id, name, at }: their reports are refused until reconnected
  const rank = (s) => (s.health() === 'offline' || s.health() === 'down' ? 1 : 0);
  const connected = () => [...sources.values()].filter((s) => s !== self);
  // Live servers first. The hub's own entry only shows until a first server connects, so the page is never empty.
  const list = () => { const c = connected().sort((a, b) => rank(a) - rank(b)); return c.length ? c : [self]; };
  const get = (id) => (id === self.id && connected().length ? undefined : sources.get(id));
  const dash = createDashboard({ base, title: opts.title || 'Server Lens', auth: opts.auth, interval: opts.interval, hub: true, storage: () => storage, sources: { list, get, disconnected: () => [...blocked.values()] } });
  dash.watch(self);

  function addSource(src) { sources.set(src.id, src); dash.watch(src); return src; }

  // ---- persistence: MongoDB if configured, else a local JSON file (dataFile: false = memory only) ----
  const store = opts.mongoUrl || opts.mongoDb ? mongoStore({ url: opts.mongoUrl, db: opts.mongoDb })
    : dataFile ? fileStore(dataFile) : null;
  const storage = store ? store.kind : 'memory';
  function apply(saved) {
    if (!saved) return;
    if (saved.hub) self.metrics.load(saved.hub);
    for (const b of saved.blocked || []) if (ID_RE.test(b.id)) blocked.set(b.id, b);
    for (const s of saved.servers || []) {
      if (s.kind === 'url') addSource(urlSource({ id: s.id, name: s.name, url: s.url, interval: checkInterval, saved: s }));
      else addSource(remoteSource({ id: s.id, name: s.name, saved: s }));
    }
  }
  const where = storage === 'mongodb' ? 'MongoDB' : dataFile;
  let loaded = false; // never save before history loaded, or an empty state would replace it
  const ready = store ? store.load().then((d) => { apply(d); loaded = true; }, (e) => {
    if (storage === 'mongodb') throw new Error(`could not connect to MongoDB: ${e.message}`);
    console.error(`server-lens: could not read ${where}: ${e.message}`);
    loaded = true; // unreadable file: start fresh, as before
  }) : Promise.resolve();
  let saving = Promise.resolve();
  function save() { // serialized so two saves never race
    if (!store || !loaded) return saving;
    const data = { v: 1, savedAt: Date.now(), hub: self.metrics.toJSON(), servers: connected().map((s) => s.toJSON()), blocked: [...blocked.values()] };
    saving = saving.then(() => store.save(data)).catch((e) => console.error(`server-lens: save to ${where} failed: ${e.message}`));
    return saving;
  }
  const saver = setInterval(save, 60 * 1000);
  saver.unref();

  // ---- ingest (agents & any language over HTTP) ----
  function ingest(body) {
    if (!body || !ID_RE.test(body.id || '')) return [400, { error: 'id must match ' + ID_RE }];
    if (blocked.has(body.id)) return [410, { error: 'disconnected from this hub' }];
    let src = sources.get(body.id);
    if (src && src.kind !== 'agent') return [409, { error: 'id belongs to a URL monitor' }];
    if (src === self) return [409, { error: 'reserved id' }];
    if (!src) {
      if (sources.size >= MAX_SERVERS) return [429, { error: 'server limit reached' }];
      src = addSource(remoteSource({ id: body.id, name: str(body.name || body.id, 60) }));
      console.log(`New server connected: ${src.name} (${src.id})`);
    }
    const now = Date.now();
    src.lastSeen = now;
    if (body.name) src.name = str(body.name, 60);
    if (body.info && typeof body.info === 'object') src.data = sanitizeInfo(body.info, src.name);
    if (body.sample && typeof body.sample === 'object') {
      const s = body.sample;
      src.metrics.pushSample({ ts: now, cpu: num(s.cpu), sysCpu: num(s.sysCpu), rss: num(s.rss), heapUsed: num(s.heapUsed), freeMem: num(s.freeMem), lag: num(s.lag), load: Array.isArray(s.load) ? s.load.slice(0, 3).map((x) => num(x)) : [] });
    }
    for (const r of (Array.isArray(body.requests) ? body.requests : []).slice(0, 10000)) {
      const ts = num(r.ts, now);
      const route = str(r.route || normalizePath(r.path), 200);
      src.metrics.record({
        method: str(r.method || 'GET', 10).toUpperCase(), route, path: str(r.path || route, 300),
        status: Math.trunc(num(r.status, 200)), ms: Math.max(0, num(r.ms)), ip: str(r.ip, 64),
        now: ts > now + 60000 || ts < now - 400 * 864e5 ? now : ts,
      });
    }
    for (const l of (Array.isArray(body.logs) ? body.logs : []).slice(0, 2000)) src.logs.addAt(num(l.ts, now), str(l.level, 10), str(l.msg, 5000));
    return [200, { ok: true }];
  }

  function readBody(req, limit = 4 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
      req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { reject(Object.assign(new Error('invalid JSON'), { code: 400 })); } });
      req.on('error', reject);
    });
  }

  // Agents sign reports with the hub login (SERVER_LENS_USER/PASS, HTTP Basic). A legacy key, if set, is still accepted.
  function canIngest(req) {
    const h = req.headers.authorization || '';
    if (key && /^Bearer\s/i.test(h) && safeEqual(h.replace(/^Bearer\s+/i, ''), key)) return true;
    if (opts.auth) return dash.authorized(req);
    return !key; // no login and no key: the hub is open (the CLI warns about this)
  }

  async function handler(req, res) {
    const pathname = (req.url || '/').split('?')[0];
    const sub = pathname.startsWith(base) ? pathname.slice(base.length) || '/' : null;
    const start = Date.now();
    res.once('finish', () => { if (sub && sub.startsWith('/api/ingest')) self.metrics.record({ method: req.method, route: '/api/ingest', status: res.statusCode, ms: Date.now() - start, ip: req.socket.remoteAddress }); });
    try {
      if (sub === '/api/ingest' && req.method === 'POST') {
        if (!canIngest(req)) return json(res, 401, { error: 'wrong username or password' });
        const [code, out] = ingest(await readBody(req));
        return json(res, code, out);
      }
      if (sub && sub.startsWith('/api/') && req.method !== 'GET') {
        if (!dash.authorized(req)) return json(res, 401, { error: 'auth required' });
        if (sub === '/api/monitors' && req.method === 'POST') {
          const b = await readBody(req, 16 * 1024);
          let u; try { u = new URL(String(b.url)); } catch { return json(res, 400, { error: 'invalid url' }); }
          if (!/^https?:$/.test(u.protocol)) return json(res, 400, { error: 'url must be http(s)' });
          if (sources.size >= MAX_SERVERS) return json(res, 429, { error: 'server limit reached' });
          const src = addSource(urlSource({ id: 'url-' + crypto.randomBytes(4).toString('hex'), name: str(b.name || u.host, 60), url: u.href, interval: checkInterval }));
          save();
          return json(res, 201, { id: src.id });
        }
        const m = sub.match(/^\/api\/servers\/([\w.-]+)(\/reconnect)?$/);
        if (m && !m[2] && req.method === 'DELETE') { // disconnect: drop history; agents are refused until reconnected
          const src = sources.get(m[1]);
          if (!src || src === self) return json(res, 404, { error: 'not found' });
          src.close(); sources.delete(src.id);
          if (src.kind === 'agent') blocked.set(src.id, { id: src.id, name: src.name, at: Date.now() });
          console.log(`Server disconnected: ${src.name} (${src.id})`);
          save();
          return json(res, 200, { ok: true });
        }
        if (m && m[2] && req.method === 'POST') {
          if (!blocked.delete(m[1])) return json(res, 404, { error: 'not disconnected' });
          console.log(`Server allowed to reconnect: ${m[1]}`);
          save();
          return json(res, 200, { ok: true });
        }
        return json(res, 404, { error: 'not found' });
      }
      if (sub && dash.handle(req, res, pathname) !== false) return;
      res.writeHead(sub === null ? 302 : 404, sub === null ? { Location: base + '/' } : { 'Content-Type': 'text/plain' });
      res.end(sub === null ? '' : 'Not found');
    } catch (e) {
      if (!res.headersSent) json(res, e.code === 413 || e.code === 400 ? e.code : 500, { error: e.message });
    }
  }

  const server = http.createServer(handler);
  self.httpServer = server;
  server.on('upgrade', (req, socket, head) => (dash.isWs(req) ? dash.handleUpgrade(req, socket, head) : socket.destroy()));

  const shutdown = () => { Promise.race([save().then(() => store && store.close()), new Promise((r) => setTimeout(r, 5000))]).finally(() => process.exit(0)); };
  if (opts.handleSignals !== false) { process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown); }

  return {
    server, handler, ingest, save, sources, blocked, ready, storage,
    // Waits for saved history to load first, so no report lands before it.
    listen(...args) { ready.then(() => server.listen(...args), (e) => { console.error(`server-lens: ${e.message}`); process.exitCode = 1; this.close(); }); return server; },
    close() { clearInterval(saver); const done = save().then(() => store && store.close()); dash.close(); for (const s of sources.values()) s.close(); server.close(); return done; },
  };
}

function sanitizeInfo(i, name) {
  const out = { hostname: str(i.hostname || name, 120), ips: [] };
  for (const k of ['runtime', 'platform', 'arch', 'cpuModel', 'env']) if (i[k] != null) out[k] = str(i[k], 120);
  for (const k of ['port', 'pid', 'cpus', 'totalMem', 'startedAt', 'uptime', 'osUptime']) if (i[k] != null) out[k] = num(i[k]);
  if (Array.isArray(i.ips)) out.ips = i.ips.slice(0, 16).map((x) => ({ name: str(x && x.name, 32), address: str(x && x.address, 64), family: str(x && x.family, 8) }));
  return out;
}

module.exports = { createHub };
