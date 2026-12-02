const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const { Metrics, normalizePath, hourKey, HOUR } = require('../src/metrics');
const { createHub } = require('../src/hub');
const serverLens = require('..');

test('normalizePath collapses ids', () => {
  assert.strictEqual(normalizePath('/users/42/orders/550e8400-e29b-41d4-a716-446655440000?x=1'), '/users/:id/orders/:id');
  assert.strictEqual(normalizePath(''), '/');
});

test('metrics: routes, status, traffic ranges, persistence', () => {
  const m = new Metrics({ sample: false });
  const now = Date.now();
  m.record({ method: 'GET', route: '/a', status: 200, ms: 10, now });
  m.record({ method: 'GET', route: '/a', status: 500, ms: 30, now });
  m.record({ method: 'POST', route: '/b', status: 404, ms: 5, now: now - 40 * 24 * HOUR });
  const s = m.snapshot();
  assert.strictEqual(s.totals.requests, 3);
  assert.deepStrictEqual(s.status, { '2xx': 1, '3xx': 0, '4xx': 1, '5xx': 1 });
  const a = s.routes.find((r) => r.route === '/a');
  assert.strictEqual(a.count, 2); assert.strictEqual(a.errors, 1); assert.strictEqual(a.avgMs, 20);
  for (const [range, bars] of [['1h', 12], ['24h', 24], ['7d', 7], ['30d', 30], ['1y', 12]]) assert.strictEqual(s.traffic[range].length, bars, range);
  assert.strictEqual(s.traffic['24h'].reduce((x, b) => x + b.count, 0), 2);
  assert.strictEqual(s.traffic['30d'].reduce((x, b) => x + b.count, 0), 2); // 40-day-old request excluded
  assert.strictEqual(s.traffic['1y'].reduce((x, b) => x + b.count, 0), 3);
  const copy = new Metrics({ sample: false }).load(JSON.parse(JSON.stringify(m.toJSON())));
  assert.strictEqual(copy.snapshot().traffic['1y'].reduce((x, b) => x + b.count, 0), 3);
  assert.ok(copy.hours.has(hourKey(now)));
  m.stop(); copy.stop();
});

test('metrics: route cardinality is capped', () => {
  const m = new Metrics({ sample: false, maxRoutes: 3 });
  for (let i = 0; i < 10; i++) m.record({ method: 'GET', route: `/r${i}`, status: 200, ms: 1 });
  assert.strictEqual(m.routes.size, 4); // 3 + "GET *"
  m.stop();
});

test('hub ingest validates input and records remote data', () => {
  const hub = createHub({ key: 'k', dataFile: false, handleSignals: false, captureConsole: false });
  assert.strictEqual(hub.ingest({ id: '../bad' })[0], 400);
  assert.strictEqual(hub.ingest({ id: 'hub' })[0], 409);
  const [code] = hub.ingest({ id: 'api-1', name: 'API', info: { hostname: 'h', evil: 'x' }, requests: [{ method: 'get', path: '/u/7', status: 201, ms: 12 }, { route: '/x', status: 'nope', ms: -5 }], logs: [{ level: 'warn', msg: 'hi' }] });
  assert.strictEqual(code, 200);
  const src = hub.sources.get('api-1');
  assert.strictEqual(src.metrics.total, 2);
  assert.ok(src.metrics.routes.has('GET /u/:id'));
  assert.strictEqual(src.data.evil, undefined);
  assert.strictEqual(src.logs.entries[0].level, 'warn');
  assert.strictEqual(src.health(), 'healthy');
  hub.close();
});

test('login: styled page, cookie session, basic auth, logout, throttling', async () => {
  const lens = serverLens({ captureConsole: false, auth: { username: 'a', password: 'b' } });
  const server = http.createServer((req, res) => lens(req, res, () => res.end('app')));
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/server-lens`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  // signed out: our login page, never the browser's basic-auth prompt
  const page = await fetch(base + '/');
  assert.strictEqual(page.status, 401);
  assert.strictEqual(page.headers.get('www-authenticate'), null);
  assert.match(await page.text(), /Welcome back/);
  assert.strictEqual((await fetch(base + '/api/snapshot')).status, 401);

  // wrong password, then right one
  assert.strictEqual((await post('/login', { username: 'a', password: 'x' })).status, 401);
  const ok = await post('/login', { username: 'a', password: 'b' });
  assert.strictEqual(ok.status, 200);
  const setCookie = ok.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Strict/);
  const cookie = setCookie.split(';')[0];
  assert.strictEqual((await fetch(base + '/api/snapshot', { headers: { cookie } })).status, 200);
  assert.match(await (await fetch(base + '/', { headers: { cookie } })).text(), /"signOut":true/);

  // tampered cookie is rejected; basic auth still works for scripts
  assert.strictEqual((await fetch(base + '/api/snapshot', { headers: { cookie: cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) } })).status, 401);
  assert.strictEqual((await fetch(base + '/api/snapshot', { headers: { authorization: 'Basic ' + Buffer.from('a:b').toString('base64') } })).status, 200);

  // plain HTML form post (no JS) redirects into the dashboard
  const form = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=a&password=b' });
  assert.strictEqual(form.status, 303);

  // logout clears the cookie
  const out = await fetch(base + '/logout', { method: 'POST', redirect: 'manual', headers: { cookie } });
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);

  // throttling after repeated failures
  for (let i = 0; i < 10; i++) await post('/login', { username: 'a', password: 'nope' });
  assert.strictEqual((await post('/login', { username: 'a', password: 'b' })).status, 429);

  server.close(); server.closeAllConnections(); lens.close();
});

test('reporter keeps one stable server id even when it starts before the port is known', async () => {
  const hub = createHub({ key: 'k', dataFile: false, handleSignals: false, captureConsole: false });
  await new Promise((r) => hub.listen(0, r));
  const lens = serverLens({ captureConsole: false, dashboard: false, hub: { url: `http://127.0.0.1:${hub.server.address().port}`, key: 'k', interval: 100 } });
  await new Promise((r) => setTimeout(r, 700)); // several report ticks with no HTTP server yet
  const app = http.createServer((req, res) => lens(req, res, () => res.end('ok')));
  await new Promise((r) => app.listen(0, r));
  await fetch(`http://127.0.0.1:${app.address().port}/x`);
  await new Promise((r) => setTimeout(r, 700));
  const agents = [...hub.sources.keys()].filter((id) => id !== 'hub');
  assert.strictEqual(agents.length, 1, `expected one server, got ${agents}`);
  assert.ok(agents[0].endsWith(`-${app.address().port}`));
  assert.strictEqual(hub.sources.get(agents[0]).metrics.total, 1);
  app.close(); app.closeAllConnections(); lens.close(); hub.close();
});

test('env-only setup: USER/PASS + HUB_URL connect the app to the hub, no key, no dashboard inside the app', async () => {
  const hub = createHub({ auth: { username: 'admin', password: 'p' }, dataFile: false, handleSignals: false, captureConsole: false });
  await new Promise((r) => hub.listen(0, r));
  Object.assign(process.env, { SERVER_LENS_USER: 'admin', SERVER_LENS_PASS: 'p', SERVER_LENS_HUB_URL: `http://127.0.0.1:${hub.server.address().port}`, SERVER_LENS_NAME: 'env-app' });
  try {
    const lens = serverLens({ captureConsole: false, hub: { url: process.env.SERVER_LENS_HUB_URL, username: 'admin', password: 'p', interval: 100 } });
    const plain = serverLens({ captureConsole: false }); // nothing passed in code at all
    const app = http.createServer((req, res) => lens(req, res, () => res.end('from app')));
    await new Promise((r) => app.listen(0, r));
    const base = `http://127.0.0.1:${app.address().port}`;
    assert.strictEqual(await (await fetch(`${base}/server-lens`)).text(), 'from app'); // no in-app dashboard
    await fetch(`${base}/orders/1`);
    await new Promise((r) => setTimeout(r, 600));
    const agents = [...hub.sources.values()].filter((s) => s.id !== 'hub');
    assert.strictEqual(agents.length, 1);
    assert.strictEqual(agents[0].name, 'env-app');
    assert.ok(agents[0].metrics.routes.has('GET /orders/:id'));
    assert.strictEqual(plain.snapshot(), null); // env hub config also turns the dashboard off when no options are passed
    const listed = await (await fetch(`${process.env.SERVER_LENS_HUB_URL}/api/servers`, { headers: { authorization: 'Basic ' + Buffer.from('admin:p').toString('base64') } })).json();
    assert.deepStrictEqual(listed.map((x) => x.name), ['env-app']); // the hub's own entry is hidden once a server is connected
    const ingest = (auth) => fetch(`${process.env.SERVER_LENS_HUB_URL}/api/ingest`, { method: 'POST', headers: auth ? { authorization: auth } : {}, body: '{"id":"x"}' }).then((r) => r.status);
    assert.strictEqual(await ingest('Basic ' + Buffer.from('admin:wrong').toString('base64')), 401);
    assert.strictEqual(await ingest(), 401);
    assert.strictEqual(await ingest('Bearer anything'), 401); // no key configured, so no Bearer bypass
    app.close(); app.closeAllConnections(); lens.close(); plain.close();
  } finally {
    for (const k of ['SERVER_LENS_USER', 'SERVER_LENS_PASS', 'SERVER_LENS_HUB_URL', 'SERVER_LENS_NAME']) delete process.env[k];
    hub.close();
  }
});

test('disconnect blocks a server until it is reconnected', async () => {
  const hub = createHub({ key: 'k', dataFile: false, handleSignals: false, captureConsole: false });
  await new Promise((r) => hub.listen(0, r));
  const url = `http://127.0.0.1:${hub.server.address().port}`;
  assert.strictEqual(hub.ingest({ id: 'shop', name: 'Shop' })[0], 200);
  hub.ingest({ id: 'blog', name: 'Blog' }); // the snapshot needs one connected server (the hub never lists itself)
  assert.strictEqual((await fetch(`${url}/api/servers/shop`, { method: 'DELETE' })).status, 200);
  assert.strictEqual(hub.sources.has('shop'), false);
  assert.strictEqual(hub.ingest({ id: 'shop', name: 'Shop' })[0], 410); // refused, not re-created
  assert.strictEqual(hub.sources.has('shop'), false);
  const snap = await (await fetch(`${url}/api/snapshot`)).json();
  assert.deepStrictEqual(snap.disconnected.map((d) => d.name), ['Shop']);
  assert.strictEqual((await fetch(`${url}/api/servers/shop/reconnect`, { method: 'POST' })).status, 200);
  assert.strictEqual(hub.ingest({ id: 'shop', name: 'Shop' })[0], 200);
  assert.strictEqual(hub.sources.has('shop'), true);
  await hub.close();
});

test('mongodb storage keeps history across hub restarts', async () => {
  const docs = new Map(); // tiny stand-in for a Mongo collection
  const db = { collection: () => ({
    find: () => ({ toArray: async () => [...docs.values()] }),
    bulkWrite: async (ops) => ops.forEach(({ replaceOne: r }) => docs.set(r.filter._id, r.replacement)),
    deleteMany: async ({ _id: { $nin } }) => [...docs.keys()].filter((k) => !$nin.includes(k)).forEach((k) => docs.delete(k)),
  }) };
  const opts = { key: 'k', mongoDb: db, handleSignals: false, captureConsole: false };
  const a = createHub(opts);
  await a.ready;
  assert.strictEqual(a.storage, 'mongodb');
  a.ingest({ id: 'api', name: 'API', requests: [{ method: 'GET', path: '/users/7', status: 200, ms: 12 }] });
  a.ingest({ id: 'old', name: 'Old' });
  await a.close();
  assert.ok(docs.has('meta') && docs.has('s:api'));

  const b = createHub(opts);
  await b.ready;
  assert.strictEqual(b.sources.get('api').metrics.total, 1);
  b.sources.get('old').close(); b.sources.delete('old');
  await b.close();
  assert.ok(!docs.has('s:old')); // removed servers are deleted from the db
});

// last: instrument() patches http.Server for the whole process
test('instrument() captures requests on a plain http server and serves the dashboard', async () => {
  const lens = serverLens.instrument({ captureConsole: false });
  const server = http.createServer((req, res) => { res.writeHead(req.url === '/boom' ? 500 : 200); res.end('ok'); });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await fetch(`${base}/items/12`); await fetch(`${base}/boom`); await fetch(`${base}/_next/static/x.js`);
  const dash = await fetch(`${base}/server-lens`);
  assert.strictEqual(dash.status, 200);
  assert.match(await dash.text(), /Server Lens/);
  const snap = await (await fetch(`${base}/server-lens/api/snapshot`)).json();
  assert.strictEqual(snap.totals.requests, 2, JSON.stringify(snap.recent.map((r) => r.method + ' ' + r.path + ' ' + r.status)));
  assert.ok(snap.routes.some((r) => r.route === '/items/:id'));
  server.close(); server.closeAllConnections(); lens.close();
});
