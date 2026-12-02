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

Setup is **one login**. The same username and password sign you in to the hub and let your servers report to it:

**Hub** `.env`:

```bash
SERVER_LENS_USER=admin                        # login, same on hub and servers
SERVER_LENS_PASS=a-strong-password
SERVER_LENS_MONGO_URL=mongodb+srv://...       # optional: keep history in MongoDB
```

**Each server (app)** `.env`:

```bash
SERVER_LENS_USER=admin                        # same as the hub
SERVER_LENS_PASS=a-strong-password            # same as the hub
SERVER_LENS_HUB_URL=https://lens.example.com  # where your hub runs (servers only)
SERVER_LENS_NAME=Shop API                     # optional: the name the hub shows (servers only)
```

A server whose username or password doesn't match the hub's is rejected. Without `SERVER_LENS_NAME`, the name comes from the app's `package.json` `name`, then the machine's hostname. Without `SERVER_LENS_MONGO_URL`, the hub saves history to a local JSON file, which is **lost on restart** on hosts without a persistent disk (see [Where history is stored](#-where-history-is-stored)).

No database required (MongoDB optional), no build step, one dependency (`ws`). Works with **Next.js, Express, Fastify, Koa, NestJS, Hapi, plain Node**, and **any other language** over HTTP.

## ⚡ Quick start

**1. Start the hub** in a folder with a `.env` file containing `SERVER_LENS_USER` and `SERVER_LENS_PASS`. You sign in with them, and it listens on port 4000 (set `PORT` to change it):

```bash
npx node-server-lens
```

For hosting it properly, see [Host the hub](#-host-the-hub).

**2. Connect an app.** Install the package:

```bash
npm install node-server-lens
```

Add the connection code for your framework:

| Framework | Connection code |
| --- | --- |
| **Next.js** | `instrumentation.ts`: `export async function register() { if (process.env.NEXT_RUNTIME === 'nodejs') (await import('node-server-lens')).instrument(); }`<br>and in `next.config`: `serverExternalPackages: ['node-server-lens']` |
| **Express / NestJS** | `app.use(require('node-server-lens')());` before your routes |
| **Fastify, Koa, Hapi, any Node** | `require('node-server-lens').instrument();` at the top of your entry file |
| **Other languages** | [HTTP ingest API](#ingest-schema) |

Put `SERVER_LENS_USER`, `SERVER_LENS_PASS` (same as the hub), `SERVER_LENS_HUB_URL` and optionally `SERVER_LENS_NAME` in the app's `.env` (`.env.local` for Next.js) and restart it.

**3. Open your hub URL and sign in.** The app shows up within a few seconds. Repeat step 2 for every server you want to watch.

> **No hub?** Leave out `SERVER_LENS_HUB_URL` and the app serves its own dashboard at `/server-lens` instead (signed in with `SERVER_LENS_USER` / `SERVER_LENS_PASS`). That's handy for local development.
>
> **Try it without your own project:** `git clone https://github.com/Sathishram2000/Node-Server-Lens.git && cd Node-Server-Lens && npm install && npm run demo`, then open http://localhost:4000.

## 🤖 Set up with an AI coding agent

Using Claude Code, Cursor, Copilot, Windsurf or another coding agent? Copy this prompt into it from your project folder. It detects your framework, installs the package and wires everything up.

```text
Add Server Lens monitoring (npm package "node-server-lens", docs: https://github.com/Sathishram2000/Node-Server-Lens) to this project.

1. Detect the backend framework and language from the project files.
2. If it runs on Node.js, install "node-server-lens" with the package manager that matches the lockfile (npm, pnpm, yarn or bun).
3. Add the connection code. It needs no options: the package reads its settings from environment variables.
   Match the project's module style (ESM import or CommonJS require) and use TypeScript if the project does.
   - Next.js: create instrumentation.ts (in src/ if the project uses src/, otherwise the project root):
       export async function register() {
         if (process.env.NEXT_RUNTIME === 'nodejs') (await import('node-server-lens')).instrument();
       }
     If instrumentation.ts already exists, add that line inside its register() function.
     Then add 'node-server-lens' to serverExternalPackages in next.config
     (Next.js 14: experimental.serverComponentsExternalPackages).
   - Express, Connect, or NestJS on the Express adapter: in the file that creates the app, add
     app.use(require('node-server-lens')()) BEFORE any routes.
   - Fastify, Koa, Hapi, plain http/https, or any other Node server: at the very top of the entry file,
     before the server starts, call require('node-server-lens').instrument().
   - Not Node.js (Python, Go, PHP, Ruby, Java, .NET...): do not install the npm package. Add a small
     middleware that records method, route pattern, path, status, duration in ms, client IP and timestamp
     for each request, batches them, and POSTs them every 5 seconds to `${SERVER_LENS_HUB_URL}/api/ingest`
     with HTTP Basic auth using SERVER_LENS_USER and SERVER_LENS_PASS, and `name` set to SERVER_LENS_NAME
     (fall back to the project name, then the hostname), using the JSON format in the
     "HTTP ingest API" section of the docs. Only run it when both variables are set, and never let a
     failed POST break a request.
4. Add these variables with empty values to .env.example (create it if missing), and tell me to fill
   them in my real env file (.env.local for Next.js, .env otherwise). USER and PASS must match the hub's
   login. Never commit real secrets.
     SERVER_LENS_USER=
     SERVER_LENS_PASS=
     SERVER_LENS_HUB_URL=
   Also add this optional line, explaining it sets the name shown in the hub (if empty, the
   package.json name or hostname is used):
     SERVER_LENS_NAME=
5. Tell me which files you changed, and remind me to restart the app after setting the values.
```

<details>
<summary>What the prompt sets up</summary>

- The app reports to your hub as soon as `SERVER_LENS_HUB_URL` and the login are set. It appears in the hub's server list under `SERVER_LENS_NAME` if set, else its `package.json` name, else the hostname. Change the value and restart the app to rename it in the hub.
- **Other languages** get a small reporter that sends data to your hub.
- Nothing secret is written to the code; values come from environment variables.

Always review the changes before you commit them.
</details>

## 🖥 What you get

| Page | What it shows |
| --- | --- |
| **Server list** *(hub)* | A row of server cards at the top of every page shows each server's status (online, degraded, offline, down), requests in the last hour, latency and error rate. Only real servers are listed: the hub records its own traffic in the background but doesn't show itself, and with no servers yet the page says so. Click a card to switch; you stay on the page you're on. Hover a card to **Disconnect** it (with confirmation): the hub refuses its reports and deletes its history until you click **Reconnect** on its card. |
| **Overview** | Total requests, average response time, 5xx error rate and uptime, each with hour-over-hour change, plus the traffic chart and status codes. |
| **Server Info** | Hostname, IPv4/IPv6 addresses with copy buttons, port, PID, runtime, OS, CPU, memory, environment, uptime and load average. Live charts for CPU, memory, event-loop lag and system memory. |
| **Traffic** | Request volume with **1h · 24h · Week · Month · Year** filters. Hover a bar for its count, average latency and errors. |
| **Status Codes** | Share of successful (2xx/3xx), client error (4xx) and server error (5xx) responses, plus recent requests. |
| **Live Logs** | Everything your app prints with `console.log / info / warn / error / debug`, streamed live. Search with highlighting, level filters, pause, clear and download. **Clear** hides every line up to that moment for that server, even after a reload or reconnect, so only new logs show. |
| **API Endpoints** | Every route with calls, share of traffic, avg / p95 / max latency, errors and last call. Sorted by **most called**; also by slowest, most errors, recently called or name. `/users/42` and `/users/43` are grouped as `/users/:id`. |
| **Requests** | The latest requests with method, path, status, duration and client IP. Search and an "errors only" filter. |

Also included: the server list shows where history is stored (MongoDB, or a local-file warning), a styled sign-in page with 7-day sessions and a sign-out button, a `/health` endpoint for load balancers, uptime checks with down/recovery alerts in the logs, auto-reconnect, and a mobile layout.

## 🧭 How it works

<p align="center">
  <img src="docs/images/architecture.svg" alt="Servers send data to the Server Lens hub; you watch it live in the dashboard" width="100%">
</p>

- The **agent** (this npm package) runs inside your Node app. It times every request, captures console output and samples CPU, memory and event-loop lag. It can show its own dashboard, report to a hub, or both.
- The **hub** is a small standalone server. It receives data from agents and other languages, checks URLs for uptime, saves history to MongoDB (if `SERVER_LENS_MONGO_URL` is set) or a local JSON file, and serves the multi-server dashboard.

## 🔌 Connect your servers

Every app needs the package, one piece of connection code, and the server values (login, `SERVER_LENS_HUB_URL`, optional `SERVER_LENS_NAME`) in its environment (see [Quick start](#-quick-start)). Optional extras are in the [reference](#agent-options).

<details open>
<summary><b>Next.js</b></summary>

Works with `next dev`, `next start` and custom servers (Node.js runtime, App or Pages router).

`instrumentation.ts` in the project root (or `src/`):

```ts
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') (await import('node-server-lens')).instrument();
}
```

`next.config.js` / `next.config.ts`:

```js
module.exports = { serverExternalPackages: ['node-server-lens'] };
// Next.js 14: module.exports = { experimental: { serverComponentsExternalPackages: ['node-server-lens'] } };
```

`.env.local`: the server values. Restart the dev server after changing them.

Pages and API routes are recorded and `/_next/*` assets are skipped. Edge runtime routes aren't captured, because they don't run in Node.
</details>

<details>
<summary><b>Express · Connect · NestJS (Express adapter) · plain Node http</b></summary>

```js
app.use(require('node-server-lens')()); // before your routes
```

Plain Node `http`:

```js
const lens = require('node-server-lens')();
http.createServer((req, res) => lens(req, res, () => res.end('ok'))).listen(3000);
```

ESM: `import serverLens from 'node-server-lens'; app.use(serverLens());`
</details>

<details>
<summary><b>Fastify · Koa · Hapi · any other Node server</b></summary>

`instrument()` hooks into Node's own `http`/`https` servers, so it works with any framework without touching your routes. Put it at the top of your entry file, before the server starts:

```js
require('node-server-lens').instrument();
```
</details>

<details>
<summary><b>Any website or API, no code (uptime checks)</b></summary>

In the hub, click **+ Add server** in the server list, then **Any URL** and enter a name and a health-check URL. The hub requests it every 30 seconds (change with `--check`) and tracks availability %, response time, status codes, and down/recovery events. Works for any stack, static sites and third-party APIs.
</details>

<details>
<summary><b>Python · Go · PHP · Ruby · Java (HTTP ingest API)</b></summary>

Send batches of JSON to the hub, for example every 5 seconds:

```bash
curl -X POST https://lens.example.com/api/ingest \
  -u "$SERVER_LENS_USER:$SERVER_LENS_PASS" \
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
HUB, buf = os.environ["SERVER_LENS_HUB_URL"] + "/api/ingest", []
LOGIN = (os.environ["SERVER_LENS_USER"], os.environ["SERVER_LENS_PASS"])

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
                          auth=LOGIN, timeout=5)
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

The hub is one Node process. Give it a **login**, somewhere to keep history, and put it behind **HTTPS**.

### 💾 Where history is stored

| Setup | Storage | Survives a restart? |
| --- | --- | --- |
| `SERVER_LENS_MONGO_URL` set | **MongoDB** (one document per server, collection `server_lens`) | ✅ Yes, on any platform |
| Not set (default) | Local JSON file (`./server-lens-data.json`) | ⚠️ Only if the disk is persistent. On Docker without a volume, Render, Heroku and most PaaS, **all data is gone after a restart or redeploy**. |

To use MongoDB (Atlas free tier works), install the driver next to the hub and add one value:

```bash
npm install node-server-lens mongodb
```

```bash
SERVER_LENS_MONGO_URL=mongodb+srv://user:pass@cluster0.example.mongodb.net/server_lens
```

Running the hub from a clone of this repo? Use `npm install --no-save mongodb` there instead, so the driver isn't added to the package's own dependencies.

The database name comes from the URL path (`server_lens` if there is none). The Docker image already includes the driver. Existing history in `server-lens-data.json` is not copied into MongoDB; the hub starts with empty history there. The hub prints which storage it uses at startup, and the server list in the dashboard shows it too. If MongoDB can't be reached at startup, the hub exits instead of starting empty, so it never overwrites your saved history.

```bash
npx node-server-lens            # reads ./.env
# or pass the values directly:
npx node-server-lens --port 4000 --user admin --pass 'change-me'
```

Click **+ Add server** in the server list at the top of the dashboard at any time for copy-paste snippets with your hub URL filled in.

<details open>
<summary><b>Docker</b></summary>

```bash
git clone https://github.com/Sathishram2000/Node-Server-Lens.git && cd Node-Server-Lens
docker build -t server-lens .
docker run -d --name server-lens -p 4000:4000 \
  -e SERVER_LENS_USER=admin -e SERVER_LENS_PASS=change-me \
  -e SERVER_LENS_MONGO_URL="mongodb+srv://..." \
  -v server-lens-data:/data \
  --restart unless-stopped server-lens
```

Leave out `SERVER_LENS_MONGO_URL` to store history in the `/data` volume instead. Keep the volume either way if you don't use MongoDB, or history is lost when the container is recreated.

`docker-compose.yml`:

```yaml
services:
  server-lens:
    build: .
    ports: ["4000:4000"]
    environment:
      SERVER_LENS_USER: admin
      SERVER_LENS_PASS: ${SERVER_LENS_PASS}
      SERVER_LENS_MONGO_URL: ${SERVER_LENS_MONGO_URL} # optional; without it history goes to the volume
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
npm install --no-save mongodb   # only if you use MongoDB
npm install -g pm2
# put the values in .env in this folder (the hub reads it), including either
#   SERVER_LENS_MONGO_URL=...                         (MongoDB)
#   SERVER_LENS_DATA=/var/lib/server-lens/data.json   (local file)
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
| Build | `npm ci --omit=dev && npm install --no-save mongodb`, or use the included `Dockerfile` |
| Start | `node bin/server-lens.js` |
| Env vars | `SERVER_LENS_USER`, `SERVER_LENS_PASS`, plus `SERVER_LENS_MONGO_URL` (recommended) |
| Disk / volume | only without MongoDB: mount at `/data` and set `SERVER_LENS_DATA=/data/server-lens-data.json` |
| Instances | exactly 1 |

`PORT` is read from the environment, which these platforms set for you. Without MongoDB or a persistent disk the hub still works, but **all history is gone after every restart or deploy**.

Serverless platforms (Vercel functions, AWS Lambda) aren't a good fit for the **hub**, which needs a long-running process. Apps deployed there can still be watched with an uptime check or the ingest API.
</details>

## 📖 Reference

<a id="agent-options"></a>

<details>
<summary><b>Agent options</b>: <code>serverLens(options)</code> and <code>instrument(options)</code></summary>

| Option | Default | Description |
| --- | --- | --- |
| `path` | `'/server-lens'` | Where the embedded dashboard is served |
| `hub` | from `SERVER_LENS_HUB_URL` + `SERVER_LENS_USER` / `SERVER_LENS_PASS` | `{ url, username, password, id?, name?, interval? }`; `false` turns reporting off |
| `auth` | from `SERVER_LENS_USER` + `SERVER_LENS_PASS` | Login for the in-app dashboard (when no hub is set): `{ username, password }`, or `(req) => boolean` for your own auth |
| `dashboard` | on only when no hub is set | `true` serves `/server-lens` inside the app even when reporting to a hub |
| `name` | `SERVER_LENS_NAME`, else `package.json` name, else hostname | Name shown in the hub |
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
| `--env` | | `./.env` if it exists (loads the `SERVER_LENS_*` values; Node 20.12+) |
| `--port` | `PORT` | `4000` |
| `--host` | `HOST` | `0.0.0.0` |
| `--user` / `--pass` | `SERVER_LENS_USER` / `SERVER_LENS_PASS` | none: anyone can view the dashboard and send data |
| `--mongo` | `SERVER_LENS_MONGO_URL` | none: store in MongoDB (needs `npm install mongodb`) |
| `--data` | `SERVER_LENS_DATA` | `./server-lens-data.json` (used when `--mongo` is not set) |
| `--check` | `SERVER_LENS_CHECK` | `30` seconds between uptime checks |
| `--title` | `SERVER_LENS_TITLE` | `Server Lens` |

From code: `const { createHub } = require('node-server-lens'); createHub({ auth: { username, password }, mongoUrl /* or dataFile */ }).listen(4000);`
</details>

<details>
<summary><b>HTTP API</b></summary>

Paths are relative to the dashboard: `/server-lens` for the agent, `/` for the hub.

| Method & path | Auth | Description |
| --- | --- | --- |
| `GET /health` | none | `{ status, uptime, timestamp }` for load balancers |
| `POST /login` · `POST /logout` | none | Sign in (`{ username, password }` as JSON or a form) and sign out |
| `GET /api/snapshot?server=<id>` | login | Everything the dashboard shows, as JSON |
| `GET /api/servers` | login | Server list with status and last-hour stats |
| `GET /api/logs?server=<id>` | login | Buffered log lines |
| `POST /api/ingest` | login (Basic) | Hub only: push data ([format](#ingest-schema)) |
| `POST /api/monitors` | login | Hub only: `{ name, url }` adds an uptime check |
| `DELETE /api/servers/<id>` | login | Hub only: disconnects a server (deletes its history; agents are refused with `410` until reconnected) |
| `POST /api/servers/<id>/reconnect` | login | Hub only: lets a disconnected server report again |
| `WS /ws?token=…` | page token | The live stream the dashboard uses |
</details>

## 🔒 Security

- **Turn on the login** (`auth`, or `SERVER_LENS_USER` + `SERVER_LENS_PASS` on the hub). Logs and server details can contain sensitive data. Every server holds the same login, so use a strong password and change it if a server is compromised. The agent prints a warning when `NODE_ENV=production` and no login is set.
- **How sign-in works:** a sign-in page (not the browser's pop-up) creates a signed, `HttpOnly`, `SameSite=Strict` session cookie that lasts 7 days (`Secure` on HTTPS). Sessions survive restarts; changing the password signs everyone out. After 10 wrong attempts from one IP, sign-in is paused for 15 minutes. Scripts and `curl` can still use HTTP Basic auth.
- **Use HTTPS** in front of the hub, because the session cookie and the login servers send travel in request headers.
- Logins are checked in constant time. Payloads are size-limited (4 MB), validated and truncated, and the number of tracked routes is capped so URL scanners can't use up memory.
- The live connection needs a random per-process token that only appears in the logged-in page.
- Uptime checks make the hub request URLs that logged-in users enter. Only give dashboard access to people you trust.

- **Upgrading from 0.1.6 or earlier:** `SERVER_LENS_KEY` is no longer needed. Update the package in your apps as well as the hub: older apps sign in with the key, and a newer hub only accepts the key if it is still set on the hub.

## ⚠️ Limitations

- The embedded dashboard keeps data in memory, so it starts fresh when the app restarts. Use the hub for long-term history.
- In Node `cluster` / PM2 cluster mode, each worker reports separately. Give each one its own `hub.id`, or use an uptime check.
- Without MongoDB, the hub stores data in one JSON file: fine for tens of servers, and lost on restart unless the disk is persistent.
- History is saved every 60 s, so a crash can lose up to the last minute (a normal stop saves first).
- **Clear** in Live Logs only hides lines in that browser. They stay on the hub, so other browsers and teammates still see them.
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
src/hub.js           hub: ingest, uptime checks, disconnect/reconnect
src/store.js         where history is saved: JSON file or MongoDB
src/dashboard.js     dashboard page, JSON API and WebSocket
src/metrics.js       counters and minute/hour history
src/source.js        local, remote and URL servers
src/logs.js          console capture and log buffer
public/index.html    the whole dashboard UI (no build step)
public/login.html    sign-in page
example/             demo scripts
```

Issues and pull requests are welcome.

## License

[MIT](LICENSE) © Sathish Ramasamy
