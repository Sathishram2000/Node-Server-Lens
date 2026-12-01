// A fake API server with the Server Lens agent. Started by example/demo.js.
const http = require('http');
const serverLens = require('..');

const PORT = Number(process.env.PORT || 3001);
const lens = serverLens({
  name: process.env.NAME || `demo-api-${PORT}`,
  hub: { id: process.env.HUB_ID, url: process.env.HUB_URL || 'http://localhost:4000', key: process.env.SERVER_LENS_KEY || 'demo-key', interval: 2000 },
});

const routes = [
  ['GET', /^\/api\/users$/, 25, 0.01], ['GET', /^\/api\/users\/\d+$/, 15, 0.03], ['POST', /^\/api\/orders$/, 120, 0.04],
  ['GET', /^\/api\/products$/, 40, 0.01], ['PUT', /^\/api\/cart\/\d+$/, 60, 0.02], ['DELETE', /^\/api\/sessions\/\d+$/, 10, 0],
  ['GET', /^\/api\/search$/, 300, 0.05], ['GET', /^\/health$/, 2, 0],
];
const server = http.createServer((req, res) => lens(req, res, () => {
  const path = req.url.split('?')[0];
  const r = routes.find(([m, re]) => m === req.method && re.test(path));
  if (!r) { res.writeHead(404); return res.end('not found'); }
  const [, , base, failRate] = r;
  setTimeout(() => {
    const fail = Math.random() < failRate;
    const status = fail ? (Math.random() < 0.6 ? 500 : 502) : Math.random() < 0.06 ? 404 : 200;
    if (status >= 500) console.error(`${req.method} ${path} failed: upstream timeout after ${base * 3}ms`);
    else if (Math.random() < 0.08) console.warn(`${req.method} ${path} slow query (${Math.round(base * 2.5)}ms) on table orders`);
    else if (Math.random() < 0.3) console.log(`${req.method} ${path} -> ${status} user=${Math.floor(Math.random() * 9000 + 1000)}`);
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: status < 400 }));
  }, base * (0.3 + Math.random() * 1.4));
}));
server.listen(PORT, () => console.info(`${process.env.NAME} listening on :${PORT}, dashboard http://localhost:${PORT}/server-lens`));

// self traffic
const paths = [['GET', '/api/users'], ['GET', '/api/users/42'], ['POST', '/api/orders'], ['GET', '/api/products'], ['PUT', '/api/cart/7'], ['DELETE', '/api/sessions/9'], ['GET', '/api/search?q=shoes'], ['GET', '/health'], ['GET', '/api/missing']];
const weights = [30, 20, 8, 25, 6, 3, 10, 12, 2];
const pick = () => { let n = Math.random() * weights.reduce((a, b) => a + b); for (let i = 0; i < paths.length; i++) if ((n -= weights[i]) < 0) return paths[i]; return paths[0]; };
setInterval(() => {
  const [method, path] = pick();
  http.request({ port: PORT, path, method }, (r) => r.resume()).on('error', () => {}).end();
}, Number(process.env.RATE || 250));
setInterval(() => console.debug(`cache hit ratio ${(0.8 + Math.random() * 0.19).toFixed(2)}`), 7000);
