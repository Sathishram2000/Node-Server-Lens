'use strict';
const os = require('os');
const { monitorEventLoopDelay } = require('perf_hooks');

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const RANGES = ['1h', '24h', '7d', '30d', '1y'];
const offMs = (t) => -new Date(t).getTimezoneOffset() * MIN;
const hourKey = (t) => Math.floor((t + offMs(t)) / HOUR); // local-time hour index (handles +5:30 etc.)

// Collapse ids so /users/42 and /users/43 count as one endpoint.
function normalizePath(p) {
  const out = String(p || '/').split('?')[0].slice(0, 200).split('/').map((s) =>
    /^\d+$/.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) || /^[0-9a-f]{16,}$/i.test(s)
      ? ':id' : s).join('/');
  return out || '/';
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

const add = (map, k, ms, isErr, n = 1) => {
  const b = map.get(k) || { c: 0, e: 0, t: 0 };
  b.c += n; b.t += ms; if (isErr) b.e += n;
  map.set(k, b);
};

class Metrics {
  /** sample=false: no local process sampling (used for remote servers whose samples are pushed in). */
  constructor({ maxRoutes = 500, maxRecent = 100, sampleEvery = 2000, sample = true } = {}) {
    this.maxRoutes = maxRoutes;
    this.maxRecent = maxRecent;
    this.routes = new Map();
    this.minutes = new Map(); // minute index -> { c, e, t }  (last ~25h)
    this.hours = new Map(); //   local hour index -> { c, e, t } (last ~400d)
    this.status = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
    this.recent = [];
    this.total = 0;
    this.errors = 0;
    this.totalMs = 0;
    this.samples = [];
    this.startedAt = Date.now();

    if (sample) {
      this._loop = monitorEventLoopDelay({ resolution: 20 });
      this._loop.enable();
      this._cpu = process.cpuUsage();
      this._cpuAt = process.hrtime.bigint();
      this._sys = sysCpuTimes();
      this.sample();
      this._timer = setInterval(() => this.sample(), sampleEvery);
    } else {
      this._timer = setInterval(() => this.prune(), MIN);
    }
    this._timer.unref();
  }

  record({ method, route, status, ms, ip = '', path = route, now = Date.now() }) {
    let key = `${method} ${route}`;
    if (!this.routes.has(key) && this.routes.size >= this.maxRoutes) key = `${method} *`; // cardinality guard vs. URL scanners
    let r = this.routes.get(key);
    if (!r) {
      r = { method, route: key.slice(method.length + 1), count: 0, errors: 0, totalMs: 0, max: 0, durations: [], lastAt: 0, lastStatus: 0 };
      this.routes.set(key, r);
    }
    const isErr = status >= 500;
    r.count++; r.totalMs += ms; r.max = Math.max(r.max, ms); r.lastAt = Math.max(r.lastAt, now); r.lastStatus = status;
    if (status >= 400) r.errors++;
    r.durations.push(ms);
    if (r.durations.length > 200) r.durations.shift();

    const cls = `${Math.floor(status / 100)}xx`;
    if (cls in this.status) this.status[cls]++;
    this.total++; this.totalMs += ms;
    if (isErr) this.errors++;
    add(this.minutes, Math.floor(now / MIN), ms, isErr);
    add(this.hours, hourKey(now), ms, isErr);

    this.recent.unshift({ ts: now, method, path: String(path).slice(0, 300), route: r.route, status, ms, ip });
    if (this.recent.length > this.maxRecent) this.recent.pop();
  }

  pushSample(s) {
    this.samples.push({ ...s, ts: s.ts || Date.now() });
    if (this.samples.length > 60) this.samples.shift();
  }

  sample() {
    const now = process.hrtime.bigint();
    const elapsedUs = Number(now - this._cpuAt) / 1000;
    const cpu = process.cpuUsage(this._cpu);
    this._cpu = process.cpuUsage(); this._cpuAt = now;
    const sys = sysCpuTimes();
    const idle = sys.idle - this._sys.idle, tot = sys.total - this._sys.total;
    this._sys = sys;
    const mem = process.memoryUsage();
    const lag = this._loop.mean / 1e6;
    this._loop.reset();
    this.pushSample({
      cpu: elapsedUs ? Math.min(100 * os.cpus().length, ((cpu.user + cpu.system) / elapsedUs) * 100) : 0,
      sysCpu: tot ? (1 - idle / tot) * 100 : 0,
      rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal,
      freeMem: os.freemem(),
      lag: Number.isFinite(lag) ? lag : 0,
      load: os.loadavg(),
    });
    this.prune();
  }

  prune(now = Date.now()) {
    const m = Math.floor(now / MIN) - 1500, h = hourKey(now) - 24 * 400;
    for (const k of this.minutes.keys()) if (k < m) this.minutes.delete(k);
    for (const k of this.hours.keys()) if (k < h) this.hours.delete(k);
  }

  window(fromMin, toMin) { return sum(this.minutes, fromMin, toMin); }

  traffic(range, now = Date.now()) {
    const out = [];
    if (range === '1h' || range === '24h') {
      const [bars, minutes] = range === '1h' ? [12, 5] : [24, 60];
      const nowMin = Math.floor(now / MIN), off = offMs(now) / MIN;
      const endMin = Math.ceil((nowMin + 1 + off) / minutes) * minutes - off; // align to clean local boundaries
      for (let i = bars; i > 0; i--) {
        const to = endMin - (i - 1) * minutes, from = to - minutes;
        out.push({ start: from * MIN, ...sum(this.minutes, from, to) });
      }
    } else if (range === '7d' || range === '30d') {
      const days = range === '7d' ? 7 : 30, today = Math.floor(hourKey(now) / 24);
      for (let d = today - days + 1; d <= today; d++) {
        out.push({ start: d * 24 * HOUR - offMs(now), ...sum(this.hours, d * 24, d * 24 + 24) });
      }
    } else if (range === '1y') {
      const d = new Date(now);
      for (let i = 11; i >= 0; i--) {
        const s = new Date(d.getFullYear(), d.getMonth() - i, 1).getTime();
        const e = new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime();
        out.push({ start: s, ...sum(this.hours, hourKey(s), hourKey(e)) });
      }
    }
    return out;
  }

  health() {
    const s = this.samples[this.samples.length - 1];
    const nowMin = Math.floor(Date.now() / MIN);
    const w = this.window(nowMin - 4, nowMin + 1);
    return (w.count && w.errors / w.count > 0.05) || (s && s.lag > 100) ? 'degraded' : 'healthy';
  }

  snapshot() {
    const nowMin = Math.floor(Date.now() / MIN);
    const routes = [...this.routes.values()].map((r) => ({
      method: r.method, route: r.route, count: r.count, errors: r.errors,
      avgMs: r.totalMs / r.count, p95: r.durations.length ? percentile(r.durations, 95) : r.totalMs / r.count, max: r.max,
      lastAt: r.lastAt, lastStatus: r.lastStatus,
    }));
    return {
      totals: { requests: this.total, errors: this.errors, avgMs: this.total ? this.totalMs / this.total : 0 },
      lastHour: this.window(nowMin - 59, nowMin + 1),
      prevHour: this.window(nowMin - 119, nowMin - 59),
      status: this.status,
      traffic: Object.fromEntries(RANGES.map((k) => [k, this.traffic(k)])),
      routes,
      recent: this.recent,
      samples: this.samples,
    };
  }

  toJSON() {
    return {
      v: 1, startedAt: this.startedAt, total: this.total, errors: this.errors, totalMs: this.totalMs, status: this.status,
      minutes: [...this.minutes], hours: [...this.hours], recent: this.recent,
      routes: [...this.routes].map(([k, { durations, ...r }]) => [k, r]),
    };
  }

  load(o) {
    if (!o || o.v !== 1) return this;
    Object.assign(this, { total: o.total, errors: o.errors, totalMs: o.totalMs, status: { ...this.status, ...o.status }, recent: o.recent || [] });
    this.minutes = new Map(o.minutes);
    this.hours = new Map(o.hours);
    this.routes = new Map(o.routes.map(([k, r]) => [k, { ...r, durations: [] }]));
    this.prune();
    return this;
  }

  stop() { clearInterval(this._timer); if (this._loop) this._loop.disable(); }
}

function sum(map, from, to) {
  let c = 0, e = 0, t = 0;
  for (let k = from; k < to; k++) {
    const b = map.get(k);
    if (b) { c += b.c; e += b.e; t += b.t; }
  }
  return { count: c, errors: e, avgMs: c ? t / c : 0 };
}

function sysCpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    for (const v of Object.values(c.times)) total += v;
    idle += c.times.idle;
  }
  return { idle, total };
}

module.exports = { Metrics, normalizePath, percentile, hourKey, RANGES, MIN, HOUR };
