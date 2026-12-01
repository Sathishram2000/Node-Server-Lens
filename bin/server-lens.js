#!/usr/bin/env node
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { createHub } = require('../src/hub');

const argv = process.argv.slice(2);
if (argv.includes('-h') || argv.includes('--help')) {
  console.log(`Server Lens hub: one dashboard for all your servers.

Usage: server-lens [hub] [options]

  --env <file>      Load settings from this file (default: ./.env if present)
  --port <n>        Port to listen on            (env PORT, else the port in SERVER_LENS_HUB_URL, else 4000)
  --host <addr>     Interface to bind            (env HOST, default 0.0.0.0)
  --key <secret>    Ingest key agents must send  (env SERVER_LENS_KEY, generated if empty)
  --user <name>     Dashboard login username     (env SERVER_LENS_USER)
  --pass <pass>     Dashboard login password     (env SERVER_LENS_PASS)
  --mongo <url>     Store history in MongoDB     (env SERVER_LENS_MONGO_URL; needs: npm install mongodb)
  --data <file>     Without --mongo, history goes to this JSON file (env SERVER_LENS_DATA, default ./server-lens-data.json)
  --check <sec>     URL monitor interval         (env SERVER_LENS_CHECK, default 30)
  --title <text>    Dashboard title`);
  process.exit(0);
}
// Load the same SERVER_LENS_* values the apps use, from --env <file> or ./.env
const envIdx = argv.indexOf('--env');
const envFile = envIdx >= 0 ? argv[envIdx + 1] : fs.existsSync('.env') ? '.env' : null;
if (envFile) {
  try {
    if (!process.loadEnvFile) throw new Error('needs Node.js 20.12 or newer (or pass the values as env vars / flags)');
    process.loadEnvFile(envFile); console.log(`Loaded settings from ${envFile}`);
  }
  catch (e) { console.error(`Could not load ${envFile}: ${e.message}`); if (envIdx >= 0) process.exit(1); }
}

const arg = (name, env, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : process.env[env] || def;
};

let key = arg('key', 'SERVER_LENS_KEY');
if (!key) {
  key = crypto.randomBytes(18).toString('base64url');
  console.log(`No ingest key set; generated one for this run: ${key}\nSet SERVER_LENS_KEY to keep it stable across restarts.`);
}
const user = arg('user', 'SERVER_LENS_USER'), pass = arg('pass', 'SERVER_LENS_PASS');
if (!user) console.warn('Warning: the dashboard has no login. Set SERVER_LENS_USER and SERVER_LENS_PASS before exposing it publicly.');

let urlPort;
try { urlPort = new URL(process.env.SERVER_LENS_HUB_URL).port; } catch { /* not set */ }
const port = Number(arg('port', 'PORT', urlPort || 4000));
const host = arg('host', 'HOST', '0.0.0.0');
const hub = createHub({
  key,
  auth: user ? { username: user, password: pass || '' } : undefined,
  mongoUrl: arg('mongo', 'SERVER_LENS_MONGO_URL'),
  dataFile: arg('data', 'SERVER_LENS_DATA'),
  checkInterval: Number(arg('check', 'SERVER_LENS_CHECK', 30)),
  title: arg('title', 'SERVER_LENS_TITLE', 'Server Lens'),
});
if (hub.storage === 'mongodb') console.log('History will be stored in MongoDB');
else console.warn('No database configured: history is kept in a local file and is lost on restart if the disk is not persistent\n(Docker without a volume, Render, Heroku, most PaaS). Set SERVER_LENS_MONGO_URL to keep it in MongoDB.');
hub.listen(port, host, () => console.log(`Server Lens hub running at http://localhost:${port}`));
