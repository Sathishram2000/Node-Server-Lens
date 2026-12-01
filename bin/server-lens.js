#!/usr/bin/env node
'use strict';
const crypto = require('crypto');
const { createHub } = require('../src/hub');

const argv = process.argv.slice(2);
if (argv.includes('-h') || argv.includes('--help')) {
  console.log(`Server Lens hub: one dashboard for all your servers.

Usage: server-lens [hub] [options]

  --port <n>        Port to listen on            (env PORT, default 4000)
  --host <addr>     Interface to bind            (env HOST, default 0.0.0.0)
  --key <secret>    Ingest key agents must send  (env SERVER_LENS_KEY, generated if empty)
  --user <name>     Dashboard basic-auth user    (env SERVER_LENS_USER)
  --pass <pass>     Dashboard basic-auth pass    (env SERVER_LENS_PASS)
  --data <file>     Where history is stored      (env SERVER_LENS_DATA, default ./server-lens-data.json)
  --check <sec>     URL monitor interval         (env SERVER_LENS_CHECK, default 30)
  --title <text>    Dashboard title`);
  process.exit(0);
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

const port = Number(arg('port', 'PORT', 4000));
const host = arg('host', 'HOST', '0.0.0.0');
const hub = createHub({
  key,
  auth: user ? { username: user, password: pass || '' } : undefined,
  dataFile: arg('data', 'SERVER_LENS_DATA'),
  checkInterval: Number(arg('check', 'SERVER_LENS_CHECK', 30)),
  title: arg('title', 'SERVER_LENS_TITLE', 'Server Lens'),
});
hub.listen(port, host, () => console.log(`Server Lens hub running at http://localhost:${port}`));
