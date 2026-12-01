<p align="center">
  <img src="docs/images/banner.svg" alt="Server Lens: real-time monitoring for all your servers" width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/node-server-lens"><img src="https://img.shields.io/npm/v/node-server-lens?color=c2ec44&labelColor=1b1b1e&label=npm" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/node-server-lens"><img src="https://img.shields.io/npm/dm/node-server-lens?color=d37ff6&labelColor=1b1b1e" alt="npm downloads"></a>
  <img src="https://img.shields.io/node/v/node-server-lens?color=4fd16b&labelColor=1b1b1e" alt="node version">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8c8c93?labelColor=1b1b1e" alt="MIT license"></a>
</p>

<p align="center">
  <b><a href="#-quick-start">Quick start</a></b> ·
  <b><a href="#-set-up-with-an-ai-coding-agent">AI agent setup</a></b> ·
  <b><a href="#-connect-your-servers">Connect servers</a></b> ·
  <b><a href="#-host-the-hub">Hosting</a></b> ·
  <b><a href="#-reference">Reference</a></b>
</p>

---

**Server Lens** gives any backend a live monitoring dashboard: server status and IPs, streaming logs, request traffic with week / month / year history, per-endpoint API stats and uptime checks.

Use it two ways:

| | **Embedded** | **Hub** |
| --- | --- | --- |
| What | A dashboard inside your app at `/server-lens` | One dashboard for many servers, hosted anywhere |
| Setup | `app.use(serverLens())` | `npx node-server-lens` + point servers at it |
| History | Since the app started | Up to ~13 months, saved to disk |
| Best for | One app, local dev, quick checks | Teams, production, many services |

No database, no build step, one dependency (`ws`). Works with **Express, Next.js, Fastify, Koa, NestJS, Hapi, plain Node**, and **any other language** over HTTP.

## ⚡ Quick start

**1. Install**

```bash
npm install node-server-lens
```

**2. Add one line before your routes**

```js
const serverLens = require('node-server-lens');

app.use(serverLens());
```

**3. Open** `http://localhost:3000/server-lens` (use your app's port).

That's it. Using Next.js, Fastify or Koa instead? See [Connect your servers](#-connect-your-servers).

> **Try it without your own project:** `git clone https://github.com/Sathishram2000/Node-Server-Lens.git && cd Node-Server-Lens && npm install && npm run demo`, then open http://localhost:4000. The demo runs a hub, two sample APIs and an uptime check, with a year of sample history.

## 🤖 Set up with an AI coding agent

Using Claude Code, Cursor, Copilot, Windsurf or another coding agent? Copy this prompt into it from your project folder. It detects your framework, installs the package and wires everything up.

```text
Add Server Lens monitoring (npm package "node-server-lens", docs: https://github.com/Sathishram2000/Node-Server-Lens) to this project.

1. Detect the backend framework and language from the project files.
2. If it runs on Node.js, install "node-server-lens" with the package manager that matches the lockfile (npm, pnpm, yarn or bun).
3. Wire it up, matching the project's module style (ESM import or CommonJS require) and TypeScript if used:
   - Express, Connect, or NestJS on the Express adapter: in the file that creates the app, add
     app.use(serverLens({ ...options })) BEFORE any routes.
   - Next.js: create instrumentation.ts (in src/ if the project uses src/, otherwise the project root) with
     export async function register() {
       if (process.env.NEXT_RUNTIME === 'nodejs') {
         const { instrument } = await import('node-server-lens');
         instrument({ ...options });
       }
     }
     Then add 'node-server-lens' to serverExternalPackages in next.config
     (Next.js 14: experimental.serverComponentsExternalPackages).
   - Fastify, Koa, Hapi, plain http/https, or any other Node server: at the very top of the entry file,
     before the server starts, call require('node-server-lens').instrument({ ...options })
     (or the ESM import equivalent).
   - Not Node.js (Python, Go, PHP, Ruby, Java, .NET...): do not install the npm package. Add a small
     middleware that records method, route pattern, path, status, duration in ms, client IP and timestamp
     for each request, batches them, and POSTs them every 5 seconds to `${SERVER_LENS_HUB_URL}/api/ingest`
     with the header "Authorization: Bearer ${SERVER_LENS_KEY}", using the JSON format in the
     "HTTP ingest API" section of the docs. Only run it when both variables are set, and never let a
     failed POST break a request.
4. Options to pass (Node.js):
   - name: this project's name
   - auth: { username: process.env.SERVER_LENS_USER, password: process.env.SERVER_LENS_PASS },
     only when both variables are set (otherwise leave auth out)
   - hub: { url: process.env.SERVER_LENS_HUB_URL, key: process.env.SERVER_LENS_KEY },
     only when SERVER_LENS_HUB_URL is set
5. Add SERVER_LENS_USER, SERVER_LENS_PASS, SERVER_LENS_HUB_URL and SERVER_LENS_KEY with empty values to
   .env.example (create it if missing). Never commit real secrets.
6. Start the app, request /server-lens, and confirm it returns HTTP 200. Tell me the dashboard URL and
   which files you changed.
```

<details>
<summary>What the prompt sets up</summary>

- **Node.js apps** get the embedded dashboard at `/server-lens`, plus hub reporting once you set `SERVER_LENS_HUB_URL` and `SERVER_LENS_KEY`.
- **Other languages** get a small reporter that sends data to your hub.
- Login is enabled as soon as you set `SERVER_LENS_USER` and `SERVER_LENS_PASS`.
- Nothing secret is written to the code; values come from environment variables.

Always review the changes before you commit them.
</details>

## 🖥 What you get

| Page | What it shows |
| --- | --- |
| **Server switcher** *(hub)* | Click the server name at the top right to see every connected server with its status (online, degraded, offline, down), requests in the last hour, latency and error rate. Pick one to switch; you stay on the page you're on. Add or remove servers from the same menu. |
| **Overview** | Total requests, average response time, 5xx error rate and uptime, each with hour-over-hour change, plus the traffic chart and status codes. |
| **Server Info** | Hostname, IPv4/IPv6 addresses with copy buttons, port, PID, runtime, OS, CPU, memory, environment, uptime and load average. Live charts for CPU, memory, event-loop lag and system memory. |
| **Traffic** | Request volume with **1h · 24h · Week · Month · Year** filters. Hover a bar for its count, average latency and errors. |
| **Status Codes** | Share of successful (2xx/3xx), client error (4xx) and server error (5xx) responses, plus recent requests. |
| **Live Logs** | Everything your app prints with `console.log / info / warn / error / debug`, streamed live. Search with highlighting, level filters, pause, clear and download. |
| **API Endpoints** | Every route with calls, share of traffic, avg / p95 / max latency, errors and last call. Sorted by **most called**; also by slowest, most errors, recently called or name. `/users/42` and `/users/43` are grouped as `/users/:id`. |
| **Requests** | The latest requests with method, path, status, duration and client IP. Search and an "errors only" filter. |

Also included: a styled sign-in page with 7-day sessions and a sign-out button, a `/health` endpoint for load balancers, uptime checks with down/recovery alerts in the logs, auto-reconnect, and a mobile layout.

## 🧭 How it works

<p align="center">
  <img src="docs/images/architecture.svg" alt="Servers send data to the Server Lens hub; you watch it live in the dashboard" width="100%">
</p>

- The **agent** (this npm package) runs inside your Node app. It times every request, captures console output and samples CPU, memory and event-loop lag. It can show its own dashboard, report to a hub, or both.
- The **hub** is a small standalone server. It receives data from agents and other languages, checks URLs for uptime, saves history to a JSON file and serves the multi-server dashboard.

## 🔌 Connect your servers

Keep keys and passwords in environment variables, never in code. Every option is listed in the [reference](#agent-options).

<details open>
<summary><b>Express · Connect · NestJS (Express adapter) · plain Node http</b></summary>

```js
const serverLens = require('node-server-lens');

app.use(serverLens({
  name: 'orders-api',
  auth: { username: 'admin', password: process.env.SERVER_LENS_PASS },          // protect /server-lens
  hub: { url: 'https://lens.example.com', key: process.env.SERVER_LENS_KEY },  // optional: report to a hub
}));
```

Plain Node `http`:

```js
const http = require('http');
const lens = require('node-server-lens')();

http.createServer((req, res) => lens(req, res, () => {
  res.end('ok'); // your handler
})).listen(3000);
```

ESM works too: `import serverLens from 'node-server-lens'`.
</details>

<details>
<summary><b>Next.js</b></summary>

Works with `next start` and `next dev` (Node.js runtime, App or Pages router).

1. `npm install node-server-lens`
2. Create `instrumentation.ts` in the project root (or in `src/` if you use it):

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { instrument } = await import('node-server-lens');
    instrument({
      name: 'web',
      auth: { username: 'admin', password: process.env.SERVER_LENS_PASS! },
      hub: { url: 'https://lens.example.com', key: process.env.SERVER_LENS_KEY! }, // optional
    });
  }
}
```

3. Keep the package out of the bundle in `next.config.js`:

```js
module.exports = { serverExternalPackages: ['node-server-lens'] };
// Next.js 14: module.exports = { experimental: { serverComponentsExternalPackages: ['node-server-lens'] } };
```

Pages and API routes are recorded and `/_next/*` assets are skipped. The dashboard is served at `/server-lens` on your Next.js app. Routes on the Edge runtime aren't captured, because they don't run in Node.
</details>

<details>
<summary><b>Fastify · Koa · Hapi · any other Node server</b></summary>

`instrument()` hooks into Node's own `http`/`https` servers, so it works with any framework without touching your routes. Call it once, before the server starts:

```js
require('node-server-lens').instrument({
  name: 'billing',
  hub: { url: 'https://lens.example.com', key: process.env.SERVER_LENS_KEY },
});

// ...then start Fastify / Koa / Hapi as usual
```
</details>

<details>
<summary><b>Any website or API, no code (uptime checks)</b></summary>

In the hub, click the server name at the top right, then **+ Add server → Any URL** and enter a name and a health-check URL. The hub requests it every 30 seconds (change with `--check`) and tracks availability %, response time, status codes, and down/recovery events. Works for any stack, static sites and third-party APIs.
</details>

<details>
<summary><b>Python · Go · PHP · Ruby · Java (HTTP ingest API)</b></summary>

Send batches of JSON to the hub, for example every 5 seconds:

```bash
curl -X POST https://lens.example.com/api/ingest \
  -H "Authorization: Bearer $SERVER_LENS_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "billing-go-1",
    "name": "Billing (Go)",
    "info": { "hostname": "billing-1", "runtime": "Go 1.23", "port": 8080 },
    "sample": { "cpu": 12.5, "rss": 73400320, "lag": 0 },
    "requests": [{ "ts": 1764590000000, "method": "GET", "route": "/invoices/:id", "path": "/invoices/91", "status": 200, "ms": 18, "ip": "10.0.0.4" }],
    "logs": [{ "ts": 1764590000000, "level": "info", "msg": "invoice sent" }]
  }'
```

Python (Flask) example:

```python
import os, time, threading, requests
from flask import Flask, request, g

app = Flask(__name__)
HUB, KEY, buf = os.environ["SERVER_LENS_HUB_URL"] + "/api/ingest", os.environ["SERVER_LENS_KEY"], []

@app.before_request
def start(): g.t = time.time()

@app.after_request
def record(resp):
    buf.append({"ts": int(time.time() * 1000), "method": request.method,
                "route": request.url_rule.rule if request.url_rule else request.path,
                "path": request.path, "status": resp.status_code,
                "ms": (time.time() - g.t) * 1000, "ip": request.remote_addr})
    return resp

def flush():
    while True:
        time.sleep(5)
        batch = buf[:]; del buf[:len(batch)]
        try:
            requests.post(HUB, json={"id": "flask-api", "name": "Flask API", "requests": batch},
                          headers={"Authorization": f"Bearer {KEY}"}, timeout=5)
        except Exception:
            buf[:0] = batch  # retry next round

threading.Thread(target=flush, daemon=True).start()
```

<a id="ingest-schema"></a>

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string, required | `[A-Za-z0-9_.-]{1,64}`, the same on every report |
| `name` | string | display name |
| `info` | object | `hostname`, `runtime`, `platform`, `arch`, `cpuModel`, `env`, `port`, `pid`, `cpus`, `totalMem`, `startedAt`, `uptime`, `osUptime`, `ips[]` |
| `sample` | object | latest stats: `cpu` (%), `sysCpu` (%), `rss`, `heapUsed`, `freeMem` (bytes), `lag` (ms), `load` ([1, 5, 15]) |
| `requests` | array, ≤ 10,000 | `ts` (ms epoch), `method`, `route`, `path`, `status`, `ms`, `ip` |
| `logs` | array, ≤ 2,000 | `ts`, `level` (`debug` / `info` / `warn` / `error`), `msg` |

A server shows as **offline** when it hasn't reported for 20 seconds.
</details>

<details>
<summary><b>Other loggers (pino, winston…)</b></summary>

`console.*` is captured automatically. To forward another logger, call `lens.log(level, ...args)`:

```js
const lens = serverLens();
app.use(lens);
lens.log('warn', 'disk usage at', 91, '%');
```
</details>

## 🚀 Host the hub

The hub is one Node process that saves history to one JSON file. Give it a **persistent disk**, an **ingest key** and a **login**, and put it behind **HTTPS**.

```bash
npx node-server-lens --port 4000 --key "$(openssl rand -hex 24)" --user admin --pass 'change-me'
```

Click the server name at the top right, then **+ Add server**, at any time for copy-paste snippets with your hub URL filled in.

<details open>
<summary><b>Docker</b></summary>

```bash
git clone https://github.com/Sathishram2000/Node-Server-Lens.git && cd Node-Server-Lens
docker build -t server-lens .
docker run -d --name server-lens -p 4000:4000 \
  -e SERVER_LENS_KEY=your-long-random-key \
  -e SERVER_LENS_USER=admin -e SERVER_LENS_PASS=change-me \
  -v server-lens-data:/data \
  --restart unless-stopped server-lens
```

`docker-compose.yml`:

```yaml
services:
  server-lens:
    build: .
    ports: ["4000:4000"]
    environment:
      SERVER_LENS_KEY: ${SERVER_LENS_KEY}
      SERVER_LENS_USER: admin
      SERVER_LENS_PASS: ${SERVER_LENS_PASS}
    volumes: ["lens-data:/data"]
    restart: unless-stopped
volumes:
  lens-data:
```
</details>

<details>
<summary><b>VPS with PM2 + Nginx (HTTPS)</b></summary>

```bash
git clone https://github.com/Sathishram2000/Node-Server-Lens.git && cd Node-Server-Lens
npm ci --omit=dev
npm install -g pm2
SERVER_LENS_KEY=... SERVER_LENS_USER=admin SERVER_LENS_PASS=... \
  SERVER_LENS_DATA=/var/lib/server-lens/data.json \
  pm2 start bin/server-lens.js --name server-lens
pm2 save && pm2 startup
```

Nginx needs the WebSocket upgrade headers for live updates:

```nginx
server {
  server_name lens.example.com;
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 1h;
  }
}
```

Then run `sudo certbot --nginx -d lens.example.com` for a free TLS certificate. Run only **one** hub process (not PM2 cluster mode), because history lives in that process.
</details>

<details>
<summary><b>Render · Railway · Fly.io · any container platform</b></summary>

Any platform that runs a Docker image or a Node process and supports WebSockets works:

| Setting | Value |
| --- | --- |
| Build | `npm ci --omit=dev`, or use the included `Dockerfile` |
| Start | `node bin/server-lens.js` |
| Env vars | `SERVER_LENS_KEY`, `SERVER_LENS_USER`, `SERVER_LENS_PASS`, `SERVER_LENS_DATA=/data/server-lens-data.json` |
| Disk / volume | mount at `/data` so history survives deploys |
| Instances | exactly 1 |

`PORT` is read from the environment, which these platforms set for you. Without a persistent disk the hub still works, but history resets on each deploy.

Serverless platforms (Vercel functions, AWS Lambda) aren't a good fit for the **hub**, which needs a long-running process and a disk. Apps deployed there can still be watched with an uptime check or the ingest API.
</details>

## 📖 Reference

<a id="agent-options"></a>

<details>
<summary><b>Agent options</b>: <code>serverLens(options)</code> and <code>instrument(options)</code></summary>

| Option | Default | Description |
| --- | --- | --- |
| `path` | `'/server-lens'` | Where the embedded dashboard is served |
| `auth` | none | `{ username, password }` shows the sign-in page; or `(req) => boolean` to plug in your own auth |
| `dashboard` | `true` | `false` turns off the embedded dashboard (hub reporting only) |
| `hub` | none | `{ url, key, id?, name?, interval? }` to report to a hub (sends every 2 s by default) |
| `name` | hostname | Display name |
| `title` | `'Server Lens'` | Dashboard title |
| `captureConsole` | `true` | Capture `console.*` into live logs |
| `ignore` | `[]` | Path prefixes or RegExps not to record (`instrument` also skips `/_next/` and `/favicon.ico`) |
| `interval` | `2000` | Live update interval in ms |
| `maxLogs` | `1000` | Log lines kept in memory |
| `maxRoutes` | `500` | Distinct endpoints tracked; extras are grouped as `METHOD *` |
| `maxRecent` | `100` | Recent requests kept |

The returned middleware also has `attach(server)`, `log(level, ...args)`, `snapshot()` and `close()`. TypeScript types are included.
</details>

<details>
<summary><b>Hub options</b>: <code>npx node-server-lens</code></summary>

| Flag | Environment variable | Default |
| --- | --- | --- |
| `--port` | `PORT` | `4000` |
| `--host` | `HOST` | `0.0.0.0` |
| `--key` | `SERVER_LENS_KEY` | random for each run (printed at start) |
| `--user` / `--pass` | `SERVER_LENS_USER` / `SERVER_LENS_PASS` | none (open) |
| `--data` | `SERVER_LENS_DATA` | `./server-lens-data.json` |
| `--check` | `SERVER_LENS_CHECK` | `30` seconds between uptime checks |
| `--title` | `SERVER_LENS_TITLE` | `Server Lens` |

From code: `const { createHub } = require('node-server-lens'); createHub({ key, auth, dataFile }).listen(4000);`
</details>

<details>
<summary><b>HTTP API</b></summary>

Paths are relative to the dashboard: `/server-lens` for the agent, `/` for the hub.

| Method & path | Auth | Description |
| --- | --- | --- |
| `GET /health` | none | `{ status, uptime, timestamp }` for load balancers |
| `GET /api/snapshot?server=<id>` | login | Everything the dashboard shows, as JSON |
| `GET /api/servers` | login | Server list with status and last-hour stats |
| `GET /api/logs?server=<id>` | login | Buffered log lines |
| `POST /api/ingest` | `Bearer <key>` | Hub only: push data ([format](#ingest-schema)) |
| `POST /api/monitors` | login | Hub only: `{ name, url }` adds an uptime check |
| `DELETE /api/servers/<id>` | login | Hub only: removes a server and its history |
| `WS /ws?token=…` | page token | The live stream the dashboard uses |
</details>

## 🔒 Security

- **Turn on the login** (`auth`, or `SERVER_LENS_USER` + `SERVER_LENS_PASS` on the hub). Logs and server details can contain sensitive data. The agent prints a warning when `NODE_ENV=production` and no login is set.
- **How sign-in works:** a sign-in page (not the browser's pop-up) creates a signed, `HttpOnly`, `SameSite=Strict` session cookie that lasts 7 days (`Secure` on HTTPS). Sessions survive restarts; changing the password signs everyone out. After 10 wrong attempts from one IP, sign-in is paused for 15 minutes. Scripts and `curl` can still use HTTP Basic auth.
- **Use HTTPS** in front of the hub, because the session cookie and the ingest key travel in request headers.
- The ingest key is checked in constant time. Payloads are size-limited (4 MB), validated and truncated, and the number of tracked routes is capped so URL scanners can't use up memory.
- The live connection needs a random per-process token that only appears in the logged-in page.
- Uptime checks make the hub request URLs that logged-in users enter. Only give dashboard access to people you trust.

## ⚠️ Limitations

- The embedded dashboard keeps data in memory, so it starts fresh when the app restarts. Use the hub for long-term history.
- In Node `cluster` / PM2 cluster mode, each worker reports separately. Give each one its own `hub.id`, or use an uptime check.
- The hub stores data in one JSON file: fine for tens of servers, not built for thousands.
- p95 latency is calculated from the last 200 requests of each endpoint.

## 🛠 Development

```bash
npm install
npm run demo   # hub + 2 sample APIs + uptime check at http://localhost:4000
npm test
```

```
bin/server-lens.js   hub command line
src/index.js         agent: middleware, instrument(), hub reporter
src/hub.js           hub: ingest, uptime checks, saving history
src/dashboard.js     dashboard page, JSON API and WebSocket
src/metrics.js       counters and minute/hour history
src/source.js        local, remote and URL servers
src/logs.js          console capture and log buffer
public/index.html    the whole dashboard UI (no build step)
example/             demo scripts
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE) © Sathish Ramasamy
