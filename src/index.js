'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const { normalizePath } = require('./metrics');
const { localSource } = require('./source');
const { createDashboard, normBase } = require('./dashboard');
const { createHub } = require('./hub');

/**
 * Options not passed in code come from the environment:
 *   SERVER_LENS_HUB_URL                    → report to that hub (and no dashboard inside the app)
 *   SERVER_LENS_USER + SERVER_LENS_PASS    → the hub login, used to sign reports (and for the in-app dashboard, when it is on)
 *   SERVER_LENS_NAME                       → display name (default: package.json name, then hostname)
 */
function resolveOptions(opts) {
  const env = process.env;
  const hub = opts.hub !== undefined ? opts.hub || null
    : env.SERVER_LENS_HUB_URL ? { url: env.SERVER_LENS_HUB_URL, username: env.SERVER_LENS_USER, password: env.SERVER_LENS_PASS, key: env.SERVER_LENS_KEY } : null;
  const auth = opts.auth !== undefined ? opts.auth
    : env.SERVER_LENS_USER && env.SERVER_LENS_PASS ? { username: env.SERVER_LENS_USER, password: env.SERVER_LENS_PASS } : undefined;
  return {
    ...opts, hub, auth,
    name: opts.name || env.SERVER_LENS_NAME || packageName() || os.hostname(),
    dashboard: opts.dashboard !== undefined ? opts.dashboard : !hub, // with a hub, watch it there
  };
}

function packageName() {
  try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).name || ''; } catch { return ''; }
}

/**
 * Create a Server Lens agent. It is an Express/Connect-style middleware:
 *   app.use(serverLens())
 * plain node http:
 *   http.createServer((req, res) => lens(req, res, () => handler(req, res)))
 * or, for any Node server (Next.js, Fastify, Koa, NestJS…), use serverLens.instrument().
 */
function serverLens(options = {}) {
  const opts = resolveOptions(options);
  if (opts.hub && !opts.hub.key && !(opts.hub.username && opts.hub.password)) process.emitWarning('server-lens: SERVER_LENS_USER / SERVER_LENS_PASS are not set; a hub with a login will reject this server.');
  const base = normBase(opts.path);
  const ignore = opts.ignore || [];
  const src = localSource({ name: opts.name, captureConsole: opts.captureConsole !== false, maxLogs: opts.maxLogs, maxRoutes: opts.maxRoutes, maxRecent: opts.maxRecent });
  const metrics = src.metrics;

  const dash = opts.dashboard === false ? null : createDashboard({
    base, title: opts.title || 'Server Lens', auth: opts.auth, interval: opts.interval,
    sources: { list: () => [src], get: () => src },
  });
  if (dash) dash.watch(src);
  if (dash && !opts.auth && process.env.NODE_ENV === 'production') {
    process.emitWarning(`server-lens: dashboard at ${base || '/'} has no auth. Pass { auth: { username, password } } in production.`);
  }

  const reporter = opts.hub ? createReporter(opts.hub, src) : null;
  let attached = false;

  function bind(server) { if (!src.httpServer && server) src.httpServer = server; }

  function attach(server) {
    bind(server);
    if (attached || !dash || !server || typeof server.on !== 'function') return lens;
    attached = true;
    server.on('upgrade', (req, socket, head) => { if (dash.isWs(req)) dash.handleUpgrade(req, socket, head); });
    return lens;
  }

  function record(req, res, pathname) {
    const start = process.hrtime.bigint();
    res.once('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const route = req.route && typeof req.route.path === 'string' ? (req.baseUrl || '') + req.route.path : normalizePath(pathname);
      const r = { method: req.method, route, status: res.statusCode, ms, path: pathname, ip: clientIp(req), now: Date.now() };
      metrics.record(r);
      if (reporter) reporter.request(r);
    });
  }

  function lens(req, res, next) {
    if (!attached && req.socket && req.socket.server) attach(req.socket.server);
    const pathname = (req.originalUrl || req.url || '/').split('?')[0];
    if (dash && (pathname === base || pathname.startsWith(`${base}/`))) {
      if (dash.handle(req, res, pathname) !== false) return;
    }
    if (!ignore.some((p) => (p instanceof RegExp ? p.test(pathname) : pathname.startsWith(p)))) record(req, res, pathname);
    if (next) next();
  }

  lens.attach = attach;
  lens.bind = bind;
  lens.isWs = (req) => !!dash && dash.isWs(req);
  lens.handleUpgrade = (req, socket, head) => dash.handleUpgrade(req, socket, head);
  lens.snapshot = () => dash && dash.snapshot(src);
  lens.metrics = metrics;
  lens.logs = src.logs;
  /** Push a line from any logger (pino, winston, …) into the live log stream. */
  lens.log = (level, ...args) => src.logs.add(level, ...args);
  lens.close = () => { if (dash) dash.close(); if (reporter) reporter.stop(); src.close(); };
  return lens;
}

/**
 * Monitor every HTTP server in this Node process without touching your routes.
 * Works with Next.js (instrumentation.ts), Fastify, Koa, NestJS, Hapi, raw http/https.
 */
function instrument(opts = {}) {
  if (instrument.lens) return instrument.lens;
  const lens = serverLens({ ...opts, ignore: ['/_next/', '/__nextjs', '/favicon.ico', ...(opts.ignore || [])] });
  for (const S of [http.Server, https.Server]) {
    const orig = S.prototype.emit;
    S.prototype.emit = function (ev, a, b, c) {
      if (ev === 'request') { lens.bind(this); lens(a, b, () => orig.call(this, ev, a, b)); return true; }
      if (ev === 'upgrade' && lens.isWs(a)) { lens.bind(this); lens.handleUpgrade(a, b, c); return true; }
      if (ev === 'listening') lens.bind(this); // know the port before the first request arrives
      return orig.apply(this, arguments);
    };
  }
  instrument.lens = lens;
  return lens;
}

/** Batches requests, logs and system samples and pushes them to a Server Lens hub. */
function createReporter({ url, key, username, password, id, name, interval = 2000 }, src) {
  if (!url) throw new Error('server-lens: hub.url is required');
  const endpoint = `${String(url).replace(/\/+$/, '')}/api/ingest`;
  const authorization = key ? `Bearer ${key}` : username ? 'Basic ' + Buffer.from(`${username}:${password || ''}`).toString('base64') : undefined;
  let requests = [], logs = [], warned = false, busy = false, serverId = id, pausedUntil = 0;
  const started = Date.now();
  src.logs.on('log', (e) => { if (pausedUntil) return; logs.push({ ts: e.ts, level: e.level, msg: e.msg }); if (logs.length > 1000) logs.shift(); });

  async function flush() {
    if (busy || Date.now() < pausedUntil) return;
    const info = src.info();
    // The id must not change once chosen, or the hub shows the server twice. Wait (up to 60s) for the
    // HTTP server to start listening so the id can include the port.
    if (!serverId) {
      if (!info.port && Date.now() - started < 60000) return;
      serverId = `${info.hostname}-${info.port || 'app'}`.toLowerCase().replace(/[^\w.-]+/g, '-');
    }
    busy = true;
    const body = {
      id: serverId,
      name: name || src.name, info,
      sample: src.metrics.samples[src.metrics.samples.length - 1],
      requests: requests.slice(0, 5000), logs: logs.slice(0, 1000),
    };
    try {
      const res = await fetch(endpoint, {
        method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/json', ...(authorization && { authorization }) },
      });
      if (res.status === 410) { // disconnected in the hub: send nothing, check again in a minute
        requests = []; logs = [];
        if (!pausedUntil) process.stderr.write('server-lens: this server was disconnected in the hub; checking again every minute\n');
        pausedUntil = Date.now() + 60000;
        return;
      }
      if (res.status === 401) throw new Error('hub rejected the login: SERVER_LENS_USER / SERVER_LENS_PASS must match the hub');
      if (!res.ok) throw new Error(`hub responded ${res.status}`);
      if (pausedUntil) { pausedUntil = 0; process.stderr.write('server-lens: reconnected to the hub\n'); }
      requests.splice(0, body.requests.length);
      logs.splice(0, body.logs.length);
      warned = false;
    } catch (e) {
      if (!warned) { warned = true; process.stderr.write(`server-lens: cannot reach hub ${endpoint} (${e.message}); will retry\n`); }
    } finally { busy = false; }
  }
  const timer = setInterval(flush, interval);
  timer.unref();
  setTimeout(flush, 500).unref();
  return {
    request(r) { if (pausedUntil) return; requests.push({ ts: r.now, method: r.method, route: r.route, path: r.path, status: r.status, ms: r.ms, ip: r.ip }); if (requests.length > 20000) requests.shift(); },
    stop: () => clearInterval(timer),
  };
}

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0].trim() : (req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
}

module.exports = serverLens;
module.exports.default = serverLens;
module.exports.serverLens = serverLens;
module.exports.instrument = instrument;
module.exports.createHub = createHub;
