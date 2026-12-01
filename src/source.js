'use strict';
// A "source" is one monitored server: this process (local), a remote agent, or a URL check.
const os = require('os');
const { Metrics } = require('./metrics');
const { LogStore } = require('./logs');

const OFFLINE_AFTER = 20 * 1000;

function processInfo(httpServer, startedAt) {
  const ips = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const i of list || []) if (!i.internal && !/^fe80:/i.test(i.address)) ips.push({ name, address: i.address, family: String(i.family).replace(/^(4|6)$/, 'IPv$1') });
  }
  ips.sort((a, b) => a.family.localeCompare(b.family)); // IPv4 first
  ips.splice(6);
  const addr = httpServer && httpServer.address && httpServer.address();
  const cpus = os.cpus();
  return {
    hostname: os.hostname(),
    ips,
    port: addr && typeof addr === 'object' ? addr.port : Number(process.env.PORT) || null,
    pid: process.pid,
    runtime: `Node.js ${process.version}`,
    platform: `${os.type()} ${os.release()}`,
    arch: process.arch,
    cpuModel: cpus[0] ? cpus[0].model.trim() : 'unknown',
    cpus: cpus.length,
    totalMem: os.totalmem(),
    env: process.env.NODE_ENV || 'development',
    startedAt,
    uptime: process.uptime(),
    osUptime: os.uptime(),
  };
}

function localSource({ id = 'local', name = os.hostname(), captureConsole = true, maxLogs, maxRoutes, maxRecent } = {}) {
  const metrics = new Metrics({ maxRoutes, maxRecent });
  const logs = new LogStore({ max: maxLogs });
  if (captureConsole) logs.captureConsole();
  const src = {
    id, name, kind: 'agent', metrics, logs, httpServer: null, lastSeen: null,
    info: () => processInfo(src.httpServer, metrics.startedAt),
    health: () => metrics.health(),
    close: () => { metrics.stop(); if (logs.restore) logs.restore(); },
  };
  return src;
}

function remoteSource({ id, name, saved }) {
  const metrics = new Metrics({ sample: false }).load(saved && saved.metrics);
  const logs = new LogStore();
  const src = {
    id, name, kind: 'agent', metrics, logs,
    data: (saved && saved.info) || { hostname: name, ips: [] },
    lastSeen: (saved && saved.lastSeen) || 0,
    info() {
      const age = (Date.now() - src.lastSeen) / 1000;
      return { ...src.data, uptime: src.lastSeen && age * 1000 < OFFLINE_AFTER ? (src.data.uptime || 0) + age : src.data.uptime };
    },
    health: () => (Date.now() - src.lastSeen > OFFLINE_AFTER ? 'offline' : metrics.health()),
    toJSON: () => ({ id, name: src.name, kind: 'agent', info: src.data, lastSeen: src.lastSeen, metrics: metrics.toJSON() }),
    close: () => metrics.stop(),
  };
  return src;
}

function urlSource({ id, name, url, interval = 30000, saved }) {
  const metrics = new Metrics({ sample: false }).load(saved && saved.metrics);
  const logs = new LogStore();
  const u = new URL(url);
  const route = u.pathname || '/';
  let last = (saved && saved.last) || null; // { ok, status, ms, ts, error }
  let checks = (saved && saved.checks) || { ok: 0, total: 0 };

  async function check() {
    const t = Date.now();
    let status = 0, error = null;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'server-lens-monitor' } });
      status = res.status;
      res.body && res.body.cancel().catch(() => {});
    } catch (e) { error = (e && (e.cause && e.cause.code)) || (e && e.name) || 'error'; }
    const ms = Date.now() - t;
    const ok = status > 0 && status < 400;
    if (last && last.ok !== ok) logs.addAt(t, ok ? 'info' : 'error', ok ? `Recovered: ${url} → ${status} in ${ms} ms` : `Down: ${url} → ${error || status}`);
    else if (!last) logs.addAt(t, ok ? 'info' : 'error', `First check: ${url} → ${error || status} in ${ms} ms`);
    else if (!ok) logs.addAt(t, 'warn', `Still down: ${url} → ${error || status}`);
    last = { ok, status, ms, ts: t, error };
    checks = { ok: checks.ok + (ok ? 1 : 0), total: checks.total + 1 };
    metrics.record({ method: 'GET', route, path: url, status: status || 599, ms, ip: 'monitor', now: t });
    metrics.pushSample({ ts: t, responseMs: ms });
  }

  const timer = setInterval(check, interval);
  timer.unref();
  setTimeout(check, 100).unref();

  return {
    id, name, kind: 'url', url, metrics, logs,
    get lastSeen() { return last ? last.ts : 0; },
    info: () => ({
      hostname: u.host, url, ips: [], interval: interval / 1000,
      lastStatus: last ? last.error || last.status : '–', lastMs: last ? last.ms : null,
      uptimePct: checks.total ? (checks.ok / checks.total) * 100 : null, checks: checks.total,
    }),
    health: () => (!last ? 'pending' : !last.ok ? 'down' : last.ms > 2000 ? 'degraded' : 'healthy'),
    toJSON() { return { id, name: this.name, kind: 'url', url, last, checks, metrics: metrics.toJSON() }; },
    close: () => { clearInterval(timer); metrics.stop(); },
  };
}

module.exports = { localSource, remoteSource, urlSource, processInfo, OFFLINE_AFTER };
