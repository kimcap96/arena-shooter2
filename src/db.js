// =============================================================
// File-based JSON DB. Each "table" is one JSON file under ./data/
// Good enough for a demo/local dev — production should migrate to
// PostgreSQL (see docs/PHASE_5_DEPLOY.md for the migration path).
// =============================================================
const fs = require('fs');
const path = require('path');
const DATA_DIR = path.join(__dirname, '..', 'data');

function ensureDir() { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {} }

function read(name, defaultVal) {
  ensureDir();
  const f = path.join(DATA_DIR, name + '.json');
  if (!fs.existsSync(f)) return defaultVal;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { console.error(`[db] failed to parse ${name}.json:`, e.message); return defaultVal; }
}

// Atomic write via rename — prevents partial-write corruption
function write(name, data) {
  ensureDir();
  const f = path.join(DATA_DIR, name + '.json');
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, f);
}

module.exports = { read, write, DATA_DIR };
