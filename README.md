# Server Lens

**Self-hosted, real-time monitoring for all your servers, with a dark, grain-textured dashboard.**

Add one line to your backend and get a live dashboard with server status and IPs, streaming logs, request traffic with week / month / year history, per-endpoint API stats and uptime checks. Run the **hub** anywhere (VPS, Docker, Render, Railway, Fly.io…) to watch many servers from one place: Express, Next.js, Fastify, NestJS, any Node server, or any other language over HTTP.

- No database. No build step. One dependency (`ws`).
- MIT licensed.

---

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Quick start (try the demo)](#quick-start-try-the-demo)
- [Option A: embedded dashboard (one server)](#option-a-embedded-dashboard-one-server)
- [Option B: the hub (many servers)](#option-b-the-hub-many-servers)
- [Connecting servers](#connecting-servers)
  - [Express / Connect / plain `http`](#express--connect--plain-http)
  - [Next.js](#nextjs)
  - [Fastify, Koa, NestJS, Hapi (any Node server)](#fastify-koa-nestjs-hapi-any-node-server)
  - [Any URL, no code (uptime checks)](#any-url-no-code-uptime-checks)
  - [Python, Go, PHP, Java, Ruby… (HTTP ingest API)](#python-go-php-java-ruby-http-ingest-api)
  - [Custom loggers (pino, winston)](#custom-loggers-pino-winston)
- [Hosting the hub](#hosting-the-hub)
  - [Docker](#docker)
  - [VPS with PM2 + Nginx (HTTPS)](#vps-with-pm2--nginx-https)
  - [Render / Railway / Fly.io](#render--railway--flyio)
- [Configuration reference](#configuration-reference)
- [HTTP API](#http-api)
- [Security](#security)
- [Limitations](#limitations)
- [Development](#development)
- [License](#license)

---

## Features

| Page | What you get |
| --- | --- |
| **Servers** (hub) | Every connected server in one grid: status (online / degraded / offline / down), requests in the last hour, average latency, error rate. Add or remove servers from the UI. |
| **Overview** | KPI cards (total requests, average response, 5xx error rate, uptime) with hour-over-hour change, the traffic chart and the status-code breakdown. |
| **Server Info** | Hostname, IPv4/IPv6 addresses (one-click copy), port, PID, runtime, OS, CPU, memory, environment, process and system uptime, load average. Live sparklines for process CPU, RSS memory, event-loop lag and system memory. |
| **Traffic** | Request volume chart with **1h · 24h · Week · Month · Year** filters. Hover any bar for count, average latency and errors. History is persisted by the hub. |
| **Status Codes** | Share of 2xx/3xx vs 4xx vs 5xx responses, plus recent requests. |
| **Live Logs** | Everything your app writes with `console.log/info/warn/error/debug`, streamed over WebSocket. Search with highlighting, level filters with counts, pause/resume, clear and download. |
| **API Endpoints** | Every route with calls, share of traffic, avg / p95 / max latency, errors and last call. Sorted by **most called** by default; also slowest (avg or p95), most errors, recently called, A–Z. IDs are grouped (`/users/42` → `/users/:id`). |
| **Requests** | The latest requests with method, path, status, duration and client IP. Search and "errors only" filter. |

Also: health endpoint for load balancers, optional basic auth, URL uptime monitors with down/recovery log lines, auto-reconnect, mobile layout.

## How it works

```
 ┌──────────────┐   POST /api/ingest (every 5s)   ┌──────────────────────┐
 │ Express app  │ ───────────────────────────────▶│                      │
 │ + agent      │                                 │   Server Lens hub    │◀── you (browser, WebSocket)
 ├──────────────┤                                 │   stores history in  │
 │ Next.js app  │ ───────────────────────────────▶│   a JSON file        │
 │ + instrument │                                 │                      │
 ├──────────────┤                                 │                      │
 │ Go / Python  │ ── same JSON over HTTP ────────▶│                      │
 └──────────────┘                                 └──────────┬───────────┘
                                                             │ GET every 30s
                                                   ┌─────────▼─────────┐
                                                   │ any URL (uptime)  │
                                                   └───────────────────┘
```

- **Agent**: the npm package inside your Node app. It times every request, captures console output and samples CPU / memory / event-loop lag. It can serve its own dashboard at `/server-lens`, report to a hub, or both.
- **Hub**: a small standalone server that receives data from many agents, polls URLs, keeps up to ~13 months of hourly history on disk and serves the multi-server dashboard.

## Quick start (try the demo)

```bash
git clone https://github.com/Sathishram2000/Server-Lens.git
cd Server-Lens
npm install
npm run demo
```

Open http://localhost:4000. The demo starts a hub, two fake API servers that report to it, and a URL monitor, with a year of generated history so every chart has data. Each demo API also has its own embedded dashboard at http://localhost:3001/server-lens and http://localhost:3002/server-lens.

## Option A: embedded dashboard (one server)

```bash
npm install node-server-lens
```

```js
const express = require('express');
const serverLens = require('node-server-lens');

const app = express();
app.use(serverLens()); // add before your routes

app.get('/api/users', (req, res) => res.json([]));
app.listen(3000);
```

Open http://localhost:3000/server-lens. That's it: the WebSocket attaches itself to your HTTP server on the first request.

> In production, always protect it: `serverLens({ auth: { username: 'admin', password: process.env.LENS_PASSWORD } })`.

## Option B: the hub (many servers)

Start a hub (needs Node 18+):

```bash
npx node-server-lens --port 4000 --key "$(openssl rand -hex 24)" --user admin --pass 'change-me'
```

or from a clone:

```bash
SERVER_LENS_KEY=your-secret SERVER_LENS_USER=admin SERVER_LENS_PASS=change-me npm run hub
```

Then point your servers at it (next section). Click **+ Add server** in the dashboard at any time to see copy-paste snippets with your hub URL filled in.

## Connecting servers

All agent options are listed in the [configuration reference](#configuration-reference). Keep the key in an environment variable (`SERVER_LENS_KEY`), never in code.

### Express / Connect / plain `http`

```js
const serverLens = require('node-server-lens');

app.use(serverLens({
  name: 'orders-api',                       // shown in the hub
  hub: { url: 'https://lens.example.com', key: process.env.SERVER_LENS_KEY },
  // dashboard: false,                      // report to the hub only
}));
```

Plain Node `http`:

```js
const http = require('http');
const lens = require('node-server-lens')();

http.createServer((req, res) => lens(req, res, () => {
  // your handler
  res.end('ok');
})).listen(3000);
```

With Express, routes are grouped by their pattern (`/users/:id`). Elsewhere, numeric, UUID and long hex path segments are replaced with `:id`.

### Next.js

Works with `next start` and `next dev` (Node runtime, App or Pages router).

1. `npm install node-server-lens`
2. Create `instrumentation.ts` (or `.js`) at the project root (or in `src/`):

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { instrument } = await import('node-server-lens');
    instrument({
      name: 'web',
      hub: { url: 'https://lens.example.com', key: process.env.SERVER_LENS_KEY! },
      auth: { username: 'admin', password: process.env.LENS_PASSWORD! }, // for the embedded /server-lens page
    });
  }
}
```

3. Keep the package out of the bundle in `next.config.js`:

```js
module.exports = { serverExternalPackages: ['node-server-lens'] };
// Next.js 14: module.exports = { experimental: { serverComponentsExternalPackages: ['node-server-lens'] } };
```

Pages and API routes are recorded; `/_next/*` assets are ignored. The embedded dashboard is also served at `/server-lens` on your Next.js app. Edge runtime routes are not captured (they don't run in Node).

### Fastify, Koa, NestJS, Hapi (any Node server)

`instrument()` hooks into Node's `http`/`https` servers, so it works with any framework without touching your routes. Call it once, before your server starts:

```js
require('node-server-lens').instrument({
  name: 'billing',
  hub: { url: 'https://lens.example.com', key: process.env.SERVER_LENS_KEY },
});

// ...then start Fastify / Koa / Nest as usual
```

NestJS on the Express adapter can also use `app.use(serverLens())` in `main.ts`.

### Any URL, no code (uptime checks)

In the hub, open **Servers → + Add server → Any URL**, give it a name and a health-check URL. The hub requests it every 30 seconds (configurable with `--check`) and tracks availability %, response time, status codes and down/recovery events. Works for any stack, static sites and third-party APIs.

### Python, Go, PHP, Java, Ruby… (HTTP ingest API)

Send JSON to the hub from any language. Batch it (for example every 5 seconds):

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
HUB, KEY, buf = "https://lens.example.com/api/ingest", os.environ["SERVER_LENS_KEY"], []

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

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string, required | `[A-Za-z0-9_.-]{1,64}`, stable per server |
| `name` | string | display name |
| `info` | object | `hostname`, `runtime`, `platform`, `arch`, `cpuModel`, `env`, `port`, `pid`, `cpus`, `totalMem`, `startedAt`, `uptime`, `osUptime`, `ips[]` |
| `sample` | object | latest stats: `cpu` (%), `sysCpu` (%), `rss`, `heapUsed`, `freeMem` (bytes), `lag` (ms), `load` ([1, 5, 15]) |
| `requests` | array (≤10,000) | `ts` (ms epoch), `method`, `route`, `path`, `status`, `ms`, `ip` |
| `logs` | array (≤2,000) | `ts`, `level` (`debug`/`info`/`warn`/`error`), `msg` |

A server shows as **offline** if it hasn't reported for 20 seconds.

### Custom loggers (pino, winston)

`console.*` is captured automatically. To forward another logger:

```js
const lens = serverLens();
app.use(lens);
lens.log('warn', 'disk usage at', 91, '%');

// pino: a tiny destination
const logger = require('pino')({}, { write: (line) => { const o = JSON.parse(line); lens.log(o.level >= 50 ? 'error' : o.level >= 40 ? 'warn' : 'info', o.msg); process.stdout.write(line); } });
```

## Hosting the hub

The hub is a single Node process that stores history in one JSON file. Give it a persistent disk, a key and a login, and put it behind HTTPS.

### Docker

```bash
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

### VPS with PM2 + Nginx (HTTPS)

```bash
git clone https://github.com/Sathishram2000/Server-Lens.git && cd Server-Lens
npm ci --omit=dev
npm install -g pm2
SERVER_LENS_KEY=... SERVER_LENS_USER=admin SERVER_LENS_PASS=... \
  SERVER_LENS_DATA=/var/lib/server-lens/data.json \
  pm2 start bin/server-lens.js --name server-lens
pm2 save && pm2 startup
```

Nginx (WebSocket upgrade headers are required for live updates):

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

Then `sudo certbot --nginx -d lens.example.com` for a free TLS certificate. Run only **one** hub process (no PM2 cluster mode): history lives in that process.

### Render / Railway / Fly.io

Any platform that runs a Docker image or a Node process and supports WebSockets works:

| Setting | Value |
| --- | --- |
| Build | `npm ci --omit=dev` (or use the included `Dockerfile`) |
| Start | `node bin/server-lens.js` |
| Env vars | `SERVER_LENS_KEY`, `SERVER_LENS_USER`, `SERVER_LENS_PASS`, `SERVER_LENS_DATA=/data/server-lens-data.json` |
| Disk / volume | mount at `/data` so history survives deploys |
| Instances | exactly 1 |

`PORT` is read from the environment, which these platforms set for you. Without a persistent disk the hub still works, but history resets on each deploy.

Serverless platforms (Vercel functions, AWS Lambda) are not a good fit for the **hub**, which needs a long-running process and a disk. Apps deployed there can still be watched with a URL monitor or the ingest API.

## Configuration reference

### Agent: `serverLens(options)` / `instrument(options)`

| Option | Default | Description |
| --- | --- | --- |
| `path` | `'/server-lens'` | Where the embedded dashboard is served |
| `auth` | none | `{ username, password }` for basic auth, or `(req) => boolean` |
| `dashboard` | `true` | `false` to disable the embedded dashboard (hub reporting only) |
| `hub` | none | `{ url, key, id?, name?, interval? }`, report to a hub |
| `name` | hostname | Display name |
| `title` | `'Server Lens'` | Dashboard title |
| `captureConsole` | `true` | Capture `console.*` into live logs |
| `ignore` | `[]` | Path prefixes or RegExps not to record (`instrument` also ignores `/_next/`, `/favicon.ico`) |
| `interval` | `2000` | Live update interval (ms) |
| `maxLogs` | `1000` | Log lines kept in memory |
| `maxRoutes` | `500` | Distinct endpoints tracked (extra ones are grouped as `METHOD *`) |
| `maxRecent` | `100` | Recent requests kept |

Returned middleware also has: `attach(server)`, `log(level, ...args)`, `snapshot()`, `close()`.

### Hub: `server-lens` CLI

| Flag | Env | Default |
| --- | --- | --- |
| `--port` | `PORT` | `4000` |
| `--host` | `HOST` | `0.0.0.0` |
| `--key` | `SERVER_LENS_KEY` | random per run (printed) |
| `--user` / `--pass` | `SERVER_LENS_USER` / `SERVER_LENS_PASS` | none (open) |
| `--data` | `SERVER_LENS_DATA` | `./server-lens-data.json` |
| `--check` | `SERVER_LENS_CHECK` | `30` (seconds between URL checks) |
| `--title` | `SERVER_LENS_TITLE` | `Server Lens` |

Programmatic: `const { createHub } = require('node-server-lens'); createHub({ key, auth, dataFile }).listen(4000);`

## HTTP API

Paths are relative to the dashboard (`/server-lens` for the agent, `/` for the hub).

| Method & path | Auth | Description |
| --- | --- | --- |
| `GET /health` | none | `{ status, uptime, timestamp }` for load balancers |
| `GET /api/snapshot?server=<id>` | dashboard | Everything the dashboard shows, as JSON |
| `GET /api/servers` | dashboard | Server list with status and last-hour stats |
| `GET /api/logs?server=<id>` | dashboard | Buffered log lines |
| `POST /api/ingest` | `Bearer <key>` | Hub only: push data ([schema](#python-go-php-java-ruby-http-ingest-api)) |
| `POST /api/monitors` | dashboard | Hub only: `{ name, url }` adds a URL monitor |
| `DELETE /api/servers/<id>` | dashboard | Hub only: remove a server and its history |
| `WS /ws?token=…` | page token | Live stream used by the UI |

## Security

- **Set a login** (`auth` / `SERVER_LENS_USER` + `SERVER_LENS_PASS`). Logs and server details can contain sensitive data. The agent prints a warning when `NODE_ENV=production` and no auth is set.
- **Use HTTPS** in front of the hub; basic auth and the ingest key travel in headers.
- The ingest key is compared in constant time; payloads are size-limited (4 MB), validated and truncated; route cardinality is capped so URL scanners can't exhaust memory.
- The live socket needs a random per-process token that is only embedded in the authenticated page.
- URL monitors make the hub send requests to URLs that logged-in users enter. Only give dashboard access to people you trust, and keep the hub off networks with sensitive internal services if that matters to you.

## Limitations

- Agent data lives in memory; restart the app and its embedded dashboard starts fresh. Use the hub for long-term history.
- Under Node `cluster` / PM2 cluster mode, each worker is reported separately (give each a distinct `hub.id`, or run a URL monitor).
- The hub stores data in a JSON file: great for tens of servers, not built for thousands.
- p95 latency is computed from the last 200 requests per endpoint.

## Development

```bash
npm install
npm run demo   # hub + 2 agents + URL monitor on http://localhost:4000
npm test       # node:test suite
```

Project layout:

```
bin/server-lens.js   hub CLI
src/index.js         agent: middleware, instrument(), hub reporter
src/hub.js           hub: ingest, URL monitors, persistence
src/dashboard.js     UI + JSON API + WebSocket for one or many servers
src/metrics.js       counters, minute/hour buckets, ranges
src/source.js        local / remote / URL server sources
src/logs.js          console capture and log buffer
public/index.html    the whole dashboard UI (no build step)
example/             demo scripts
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE)
