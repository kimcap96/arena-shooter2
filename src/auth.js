// =============================================================
// Phase 1 — Account & Auth
// Routes:
//   POST /api/auth/register  { username, password }
//   POST /api/auth/login     { username, password }
//   GET  /api/auth/me        (Bearer token)
// JWT-based. On register, the account is seeded with 500 gold +
// level 1 + empty inventory. Production must move users/wallets/
// ledger to PostgreSQL and verify password complexity rules.
// =============================================================
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');
const logger = require('./logger');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-rotate-in-prod';
const TOKEN_TTL = '7d';

function loadUsers() { return db.read('users', { nextId: 1, users: [] }); }
function saveUsers(u) { db.write('users', u); }

function authMiddleware(req, res, next) {
  const h = req.headers.authorization;
  if (!h || !h.startsWith('Bearer ')) return res.status(401).json({ error: 'no_token' });
  try {
    req.user = jwt.verify(h.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'invalid_token' });
  }
}

router.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'bad_request' });
    }
    if (username.length < 3 || username.length > 16) return res.status(400).json({ error: 'username_length' });
    if (password.length < 4) return res.status(400).json({ error: 'password_too_short' });
    if (!/^[a-zA-Z0-9_]+$/.test(username)) return res.status(400).json({ error: 'username_chars' });

    const data = loadUsers();
    if (data.users.find(u => u.username.toLowerCase() === username.toLowerCase())) {
      return res.status(409).json({ error: 'username_taken' });
    }
    const passwordHash = await bcrypt.hash(password, 10);
  const id = data.nextId++;
  data.users.push({ id, username, passwordHash, createdAt: Date.now() });
  saveUsers(data);

  // Seed wallet (500 gold signup bonus)
  const wallets = db.read('wallets', {});
  wallets[id] = { gold: 500, cash: 0 };
  db.write('wallets', wallets);

  // Seed progress
  const progress = db.read('progress', {});
  progress[id] = { level: 1, xp: 0, matchesPlayed: 0, totalKills: 0, totalDeaths: 0 };
  db.write('progress', progress);

  // Seed empty inventory
  const inv = db.read('inventories', {});
  inv[id] = [];
  db.write('inventories', inv);

  // Ledger entry (audit trail)
  const ledger = db.read('ledger', []);
  ledger.push({
    accountId: id, currency: 'GOLD', amount: 500, balanceAfter: 500,
    reason: 'SIGNUP_BONUS', at: Date.now(),
  });
  db.write('ledger', ledger);

    const token = jwt.sign({ id, username }, JWT_SECRET, { expiresIn: TOKEN_TTL });
    logger.success('Auth', `register: new user "${username}" (id: ${id})`);
    res.json({ token, user: { id, username } });
  } catch (e) {
    logger.error('Auth', 'register error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'bad_request' });
    }
    const data = loadUsers();
    const user = data.users.find(u => u.username.toLowerCase() === username.toLowerCase());
    if (!user) {
      logger.warn('Auth', `login: user not found "${username}"`);
      return res.status(401).json({ error: 'invalid_credentials', detail: 'username or password incorrect' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      logger.warn('Auth', `login: password mismatch for "${username}"`);
      return res.status(401).json({ error: 'invalid_credentials', detail: 'username or password incorrect' });
    }
    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: TOKEN_TTL });
    logger.success('Auth', `login: user "${username}" (id: ${user.id})`);
    res.json({ token, user: { id: user.id, username: user.username } });
  } catch (e) {
    logger.error('Auth', 'login error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

router.get('/me', authMiddleware, (req, res) => {
  res.json({ user: req.user });
});

module.exports = { router, authMiddleware, JWT_SECRET };
