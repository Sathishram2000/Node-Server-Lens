'use strict';
const util = require('util');
const { EventEmitter } = require('events');

const LEVELS = ['debug', 'info', 'warn', 'error'];

class LogStore extends EventEmitter {
  constructor({ max = 1000 } = {}) {
    super();
    this.max = max;
    this.entries = [];
    this.seq = 0;
    this.restore = null;
  }

  add(level, ...args) { return this.addAt(Date.now(), level, util.format(...args)); }

  addAt(ts, level, msg) {
    const entry = {
      id: ++this.seq,
      ts,
      level: LEVELS.includes(level) ? level : 'info',
      msg: String(msg).slice(0, 5000),
    };
    this.entries.push(entry);
    if (this.entries.length > this.max) this.entries.shift();
    this.emit('log', entry);
    return entry;
  }

  captureConsole() {
    if (this.restore) return;
    const map = { log: 'info', info: 'info', warn: 'warn', error: 'error', debug: 'debug' };
    const originals = {};
    for (const [method, level] of Object.entries(map)) {
      originals[method] = console[method];
      console[method] = (...args) => {
        originals[method].apply(console, args);
        try { this.add(level, ...args); } catch { /* never break the host app's logging */ }
      };
    }
    this.restore = () => { Object.assign(console, originals); this.restore = null; };
  }
}

module.exports = { LogStore, LEVELS };
