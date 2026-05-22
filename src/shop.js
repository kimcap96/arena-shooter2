// =============================================================
// Phase 4 — Shop / Wallet / Inventory / Ads-for-Reward / IAP
// All routes are server-authoritative: prices come from
// config/items.js, NEVER from the client. Every wallet mutation
// emits a ledger row so we can audit and reconcile.
// =============================================================
const express = require('express');
const ITEMS = require('../config/items');
const db = require('./db');
const { authMiddleware } = require('./auth');
const validators = require('./validation');
const logger = require('./logger');

const router = express.Router();

// ---------- helpers ----------
function getWallet(userId) {
  const wallets = db.read('wallets', {});
  return wallets[userId] || { gold: 0, cash: 0 };
}
function setWallet(userId, wallet) {
  const wallets = db.read('wallets', {});
  wallets[userId] = wallet;
  db.write('wallets', wallets);
}
function getInventory(userId) {
  const inv = db.read('inventories', {});
  return inv[userId] || [];
}
function setInventory(userId, items) {
  const inv = db.read('inventories', {});
  inv[userId] = items;
  db.write('inventories', inv);
}
function appendLedger(entry) {
  const ledger = db.read('ledger', []);
  ledger.push({ ...entry, at: Date.now() });
  db.write('ledger', ledger);
}

// ---------- public catalog ----------
router.get('/', (req, res) => {
  // strip server-only fields if any
  res.json({ items: ITEMS });
});

// ---------- per-user state ----------
router.get('/wallet', authMiddleware, (req, res) => {
  res.json(getWallet(req.user.id));
});
router.get('/inventory', authMiddleware, (req, res) => {
  res.json(getInventory(req.user.id));
});

// ---------- purchase with gold or cash ----------
router.post('/purchase', authMiddleware, (req, res) => {
  try {
    const { itemId } = req.body || {};

    // Validation: itemId
    if (!itemId) {
      logger.warn('Shop', 'purchase: missing itemId');
      return res.status(400).json({ error: 'invalid_request', detail: 'itemId required' });
    }
    const itemIdVal = validators.itemId(itemId);
    if (!itemIdVal.ok) {
      logger.warn('Shop', `purchase: invalid itemId "${itemId}"`);
      return res.status(400).json({ error: itemIdVal.error, detail: 'itemId must be a non-empty string' });
    }

    const item = ITEMS.find(i => i.id === itemId);
    if (!item) {
      logger.warn('Shop', `purchase: item_not_found "${itemId}"`);
      return res.status(404).json({ error: 'item_not_found', detail: `item "${itemId}" does not exist` });
    }

    if (item.category === 'iap_currency') {
      logger.warn('Shop', `purchase: iap item "${itemId}" via purchase endpoint`);
      return res.status(400).json({ error: 'use_iap_purchase_endpoint', detail: 'IAP items must be purchased via /iap/purchase' });
    }

    const currency = item.priceGold ? 'GOLD' : (item.priceCash ? 'CASH' : null);
    if (!currency) {
      logger.warn('Shop', `purchase: not_purchasable "${itemId}"`);
      return res.status(400).json({ error: 'not_purchasable', detail: `item "${itemId}" cannot be purchased` });
    }

    const cost = currency === 'GOLD' ? item.priceGold : item.priceCash;

    const wallet = getWallet(req.user.id);
    const balance = currency === 'GOLD' ? wallet.gold : wallet.cash;
    if (balance < cost) {
      logger.warn('Shop', `purchase: insufficient_balance (${currency}: ${balance} < ${cost})`);
      return res.status(400).json({ error: 'insufficient_balance', detail: `you have ${balance} ${currency}, need ${cost}` });
    }

    // Uniqueness check
    const inv = getInventory(req.user.id);
    if (item.unique && inv.some(e => e.itemId === itemId)) {
      logger.warn('Shop', `purchase: already_owned unique item "${itemId}"`);
      return res.status(409).json({ error: 'already_owned', detail: `you already own this unique item` });
    }

    // Deduct
    if (currency === 'GOLD') wallet.gold -= cost; else wallet.cash -= cost;
    setWallet(req.user.id, wallet);

    // Grant — stack consumables, single-entry uniques
    if (item.unique || item.category === 'skin' || item.category === 'weapon_skin') {
      inv.push({ itemId, acquiredAt: Date.now() });
    } else {
      const existing = inv.find(e => e.itemId === itemId);
      if (existing) existing.qty = (existing.qty || 1) + 1;
      else inv.push({ itemId, qty: 1, acquiredAt: Date.now() });
    }
    setInventory(req.user.id, inv);

    // Ledger
    appendLedger({
      accountId: req.user.id,
      currency, amount: -cost,
      balanceAfter: currency === 'GOLD' ? wallet.gold : wallet.cash,
      reason: 'SHOP_PURCHASE', refId: itemId,
    });

    logger.success('Shop', `purchase: ${itemId} for ${cost} ${currency}`, { walletGold: wallet.gold, walletCash: wallet.cash });
    res.json({ ok: true, wallet, inventory: inv });
  } catch (e) {
    logger.error('Shop', 'purchase error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

// ---------- Ads-for-reward (Rewarded Video stub) ----------
// In production:
//   1. Client triggers the AdMob rewarded ad.
//   2. On video complete, AdMob calls AdMob Server-Side Verification webhook.
//   3. THAT webhook (not this endpoint directly) credits the user.
// For demo, this endpoint trusts the client and grants a fixed reward.
const AD_REWARD_GOLD = 100;
const AD_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour between rewards
const _adCooldown = {};                 // userId -> next-eligible ts

router.post('/ads/reward', authMiddleware, (req, res) => {
  try {
    const now = Date.now();
    const next = _adCooldown[req.user.id] || 0;
    if (now < next) {
      const retryInMs = next - now;
      logger.warn('Shop', `ads/reward: cooldown active (${Math.floor(retryInMs / 1000)}s remaining)`);
      return res.status(429).json({ error: 'cooldown', retryInMs, detail: `you can claim ads again in ${Math.floor(retryInMs / 1000)} seconds` });
    }

    _adCooldown[req.user.id] = now + AD_COOLDOWN_MS;
    const wallet = getWallet(req.user.id);
    wallet.gold += AD_REWARD_GOLD;
    setWallet(req.user.id, wallet);

    appendLedger({
      accountId: req.user.id,
      currency: 'GOLD', amount: AD_REWARD_GOLD, balanceAfter: wallet.gold,
      reason: 'AD_REWARD',
    });

    logger.success('Shop', `ads/reward: granted ${AD_REWARD_GOLD} gold`, { walletGold: wallet.gold });
    res.json({ ok: true, reward: AD_REWARD_GOLD, wallet, nextEligibleMs: AD_COOLDOWN_MS });
  } catch (e) {
    logger.error('Shop', 'ads/reward error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

// ---------- IAP (Play Billing stub) ----------
// In production:
//   1. Client purchases on device via Google Play Billing.
//   2. Client sends Play's purchaseToken + sku to this endpoint.
//   3. Server calls Google Play Developer API
//        purchases.products.get(packageName, sku, purchaseToken)
//      to verify the purchase. ONLY THEN credit the user.
//   4. Server calls purchases.products.consume to consume consumable purchases.
// For demo we trust the request — DO NOT DO THIS IN PRODUCTION.
router.post('/iap/purchase', authMiddleware, (req, res) => {
  try {
    const { sku, purchaseToken } = req.body || {};

    // Validation: sku
    if (!sku) {
      logger.warn('Shop', 'iap/purchase: missing sku');
      return res.status(400).json({ error: 'invalid_request', detail: 'sku required' });
    }
    const skuVal = validators.sku(sku);
    if (!skuVal.ok) {
      logger.warn('Shop', `iap/purchase: invalid sku "${sku}"`);
      return res.status(400).json({ error: skuVal.error, detail: 'sku must be a non-empty string' });
    }

    // Validation: purchaseToken (optional)
    if (purchaseToken !== undefined && purchaseToken !== null) {
      const tokenVal = validators.purchaseToken(purchaseToken);
      if (!tokenVal.ok) {
        logger.warn('Shop', `iap/purchase: invalid purchaseToken`);
        return res.status(400).json({ error: tokenVal.error, detail: 'purchaseToken must be null or valid string' });
      }
    }

    const item = ITEMS.find(i => i.iapSku === sku);
    if (!item) {
      logger.warn('Shop', `iap/purchase: unknown_sku "${sku}"`);
      return res.status(404).json({ error: 'unknown_sku', detail: `SKU "${sku}" not found` });
    }

    // TODO production: verify purchaseToken with Google Play Developer API here
    if (!purchaseToken) {
      logger.warn('Shop', '[iap/purchase] no purchaseToken provided — accepting for demo only');
    }

    const wallet = getWallet(req.user.id);
    const grantCash = item.grantsCash || 0;
    wallet.cash += grantCash;
    setWallet(req.user.id, wallet);

    appendLedger({
      accountId: req.user.id,
      currency: 'CASH', amount: grantCash, balanceAfter: wallet.cash,
      reason: 'IAP_PURCHASE', refId: sku,
      purchaseToken: purchaseToken || null,
    });

    logger.success('Shop', `iap/purchase: granted ${grantCash} cash for sku "${sku}"`, { walletCash: wallet.cash });
    res.json({ ok: true, granted: grantCash, wallet });
  } catch (e) {
    logger.error('Shop', 'iap/purchase error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

module.exports = { router };
