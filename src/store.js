'use strict';
// Where the hub keeps history: a local JSON file (default) or MongoDB (opt-in).
const fs = require('fs');

function fileStore(file) {
  return {
    kind: 'file',
    async load() { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; },
    async save(data) {
      const tmp = `${file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file);
    },
    async close() {},
  };
}

// One document per server (stored as a JSON string, so route names never clash with Mongo key rules)
// plus one 'meta' document. `db` can be injected for tests.
function mongoStore({ url, db, collection = 'server_lens' }) {
  let client, col;
  async function coll() {
    if (col) return col;
    if (!db) {
      let MongoClient;
      try { ({ MongoClient } = require('mongodb')); }
      catch { throw new Error('MongoDB storage needs the driver: run `npm install mongodb` next to node-server-lens'); }
      client = new MongoClient(url);
      await client.connect();
      let name; try { name = decodeURIComponent(new URL(url).pathname.slice(1)); } catch { /* unparsable: driver default */ }
      db = client.db(name || 'server_lens');
    }
    col = db.collection(collection);
    return col;
  }
  return {
    kind: 'mongodb',
    async load() {
      const docs = await (await coll()).find({}).toArray();
      if (!docs.length) return null;
      const meta = docs.find((d) => d._id === 'meta');
      const parsed = meta ? JSON.parse(meta.json) : {};
      parsed.servers = docs.filter((d) => d._id !== 'meta').map((d) => JSON.parse(d.json));
      return parsed;
    },
    async save({ servers, ...meta }) {
      const c = await coll();
      const ops = [{ _id: 'meta', json: JSON.stringify(meta) }, ...servers.map((s) => ({ _id: 's:' + s.id, json: JSON.stringify(s) }))]
        .map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } }));
      await c.bulkWrite(ops, { ordered: false });
      await c.deleteMany({ _id: { $nin: ops.map((o) => o.replaceOne.filter._id) } }); // disconnected servers
    },
    async close() { if (client) await client.close(); },
  };
}

module.exports = { fileStore, mongoStore };
