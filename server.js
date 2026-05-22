// =============================================================
// Arena Shooter - Game Server (Phase 2-3 Demo, v3)
// New in v3:
//   - All tunables centralised in config/gameConfig.js
//   - Projectile-based ranged weapons (no more hitscan)
//   - Doors with open/close state (Space to toggle)
//   - GET /api/weapons exposes the config to the client
// =============================================================
const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const CONFIG = require('./config/gameConfig');
const ConfigValidator = require('./server/validateConfigs');
const INGAME_GEAR = require('./config/items').filter(i => i.category === 'ingame_gear');

// ---------- Pull-through constants ----------
const TICK_MS              = 1000 / CONFIG.TICK_RATE;
const TILE_SIZE            = 32;
const PLAYER_RADIUS        = CONFIG.PLAYER_RADIUS;
const PLAYER_HP_MAX        = CONFIG.PLAYER_HP_MAX;
const PLAYER_ARMOR_MAX     = CONFIG.PLAYER_ARMOR_MAX || 100;
const PLAYER_ARMOR_INITIAL = CONFIG.PLAYER_ARMOR_INITIAL || 0;
const ARMOR_ABSORPTION     = CONFIG.ARMOR_ABSORPTION ?? 0.5;
const KILLS_TO_WIN         = CONFIG.KILLS_TO_WIN;
const MATCH_DURATION_MS    = CONFIG.MATCH_DURATION_MS;
const RESPAWN_MS           = CONFIG.RESPAWN_MS;
const POTION_HEAL          = CONFIG.POTION_HEAL;
const POTION_RESPAWN_MS    = CONFIG.POTION_RESPAWN_MS;
const POTION_PICKUP_R      = CONFIG.POTION_PICKUP_R;
const DOOR_INTERACT_R      = CONFIG.DOOR_INTERACT_R;
const WEAPONS              = CONFIG.WEAPONS;
const BOT                  = CONFIG.BOT;
const SKILLS               = CONFIG.SKILLS || {};
const TEAMS                = CONFIG.TEAMS || ['BLUE','RED'];
const PLAYERS_PER_TEAM     = CONFIG.PLAYERS_PER_TEAM || 4;
const FRIENDLY_FIRE        = !!CONFIG.FRIENDLY_FIRE;
const FLAG_PICKUP_R        = CONFIG.FLAG_PICKUP_R || 22;
const FLAG_RETURN_MS       = CONFIG.FLAG_RETURN_MS || 15000;

// ---------- Admin config whitelist ----------
const ADMIN_EDITABLE_PATHS = {
  'WEAPONS.pistol.damage': true, 'WEAPONS.pistol.cooldownMs': true,
  'WEAPONS.pistol.speed': true, 'WEAPONS.pistol.range': true, 'WEAPONS.pistol.bulletSpeed': true,
  'WEAPONS.rifle.damage': true, 'WEAPONS.rifle.cooldownMs': true,
  'WEAPONS.rifle.speed': true, 'WEAPONS.rifle.range': true, 'WEAPONS.rifle.bulletSpeed': true,
  'WEAPONS.rifle.burstCount': true, 'WEAPONS.rifle.burstIntervalMs': true,
  'WEAPONS.katana.damage': true, 'WEAPONS.katana.cooldownMs': true,
  'WEAPONS.katana.speed': true, 'WEAPONS.katana.range': true,
  'BOT.reactionMs': true, 'BOT.aimLerpRanged': true, 'BOT.aimLerpMelee': true,
  'BOT.aimAcquireDeg': true, 'BOT.spreadBaseDeg': true, 'BOT.spreadMaxDeg': true,
  'BOT.spreadDistRef': true, 'BOT.missChance': true,
  'BOT.weaponWeights.pistol': true, 'BOT.weaponWeights.katana': true, 'BOT.weaponWeights.rifle': true,
  'PLAYER_HP_MAX': false, 'PLAYER_RADIUS': false,
  'PLAYER_ARMOR_MAX': false, 'PLAYER_ARMOR_INITIAL': false, 'ARMOR_ABSORPTION': false,
  'KILLS_TO_WIN': false, 'MATCH_DURATION_MS': false, 'RESPAWN_MS': false,
  'POTION_COUNT': true, 'POTION_HEAL': false, 'POTION_RESPAWN_MS': false,
  'POTION_PICKUP_R': false, 'DOOR_INTERACT_R': false,
  'SKILLS.ROLL.cooldownMs': true, 'SKILLS.ROLL.durationMs': true, 'SKILLS.ROLL.speed': true,
  'SKILLS.PISTOL_Q.cooldownMs': true, 'SKILLS.PISTOL_Q.shots': true, 'SKILLS.PISTOL_Q.damageMul': true,
  'SKILLS.PISTOL_E.cooldownMs': true, 'SKILLS.PISTOL_E.range': true, 'SKILLS.PISTOL_E.knockbackImpulse': true, 'SKILLS.PISTOL_E.knockbackMs': true,
  'SKILLS.RIFLE_Q.cooldownMs': true, 'SKILLS.RIFLE_Q.durationMs': true, 'SKILLS.RIFLE_Q.cooldownMul': true, 'SKILLS.RIFLE_Q.spreadDeg': true,
  'SKILLS.RIFLE_E.cooldownMs': true, 'SKILLS.RIFLE_E.hookRange': true, 'SKILLS.RIFLE_E.hookSpeed': true, 'SKILLS.RIFLE_E.dashDelayMs': true, 'SKILLS.RIFLE_E.dashMs': true,
  'SKILLS.SWORD_Q.cooldownMs': true, 'SKILLS.SWORD_Q.durationMs': true, 'SKILLS.SWORD_Q.speed': true, 'SKILLS.SWORD_Q.damageReduction': true,
  'SKILLS.SWORD_E.cooldownMs': true, 'SKILLS.SWORD_E.durationMs': true, 'SKILLS.SWORD_E.arcDeg': true,
};

// 초기값 저장 (리셋용)
const CONFIG_DEFAULTS = JSON.parse(JSON.stringify(CONFIG));

function setNestedPath(obj, dotPath, value) {
  const parts = dotPath.split('.');
  for (const p of parts) {
    if (p === '__proto__' || p === 'constructor' || p === 'prototype')
      throw new Error('Forbidden path: ' + p);
  }
  let cursor = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    cursor = cursor[parts[i]];
    if (!cursor || typeof cursor !== 'object') throw new Error('Invalid path at: ' + parts[i]);
  }
  const key = parts[parts.length - 1];
  const oldVal = cursor[key];
  if (typeof oldVal === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new Error('Expected finite number');
    cursor[key] = n;
  } else {
    cursor[key] = value;
  }
  return cursor[key];
}

const DEFAULT_WEAPON       = 'pistol';
const DEG = Math.PI / 180;

// ---------- Map catalog ----------
const { MAPS, MAP_LIST, DEFAULT_MAP_ID } = require('./config/maps');

// ---------- Character catalog ----------
const { CHARACTERS } = require('./config/characters');

// ---------- Config validation on startup ----------
function validateGameConfig() {
  const errors = [];

  // 1. 모든 캐릭터가 baseWeapon을 가지고 있고, 그 무기가 존재하는지 확인
  for (const [charId, charData] of Object.entries(CHARACTERS)) {
    if (!charData.baseWeapon) {
      errors.push(`캐릭터 '${charId}'에 baseWeapon이 정의되지 않음`);
    } else if (!WEAPONS[charData.baseWeapon]) {
      errors.push(`캐릭터 '${charId}'의 baseWeapon '${charData.baseWeapon}'이 WEAPONS에 없음`);
    }
  }

  // 2. 모든 WEAPONS이 BOT.weaponWeights에 포함되어 있는지 확인
  for (const weaponId of Object.keys(WEAPONS)) {
    if (!(weaponId in BOT.weaponWeights)) {
      errors.push(`무기 '${weaponId}'가 BOT.weaponWeights에 없음`);
    }
  }

  // 3. BOT.weaponWeights에만 있는 무기가 있는지 확인
  for (const weaponId of Object.keys(BOT.weaponWeights)) {
    if (!WEAPONS[weaponId]) {
      errors.push(`BOT.weaponWeights의 '${weaponId}'가 WEAPONS에 없음`);
    }
  }

  if (errors.length > 0) {
    console.error('\n❌ 게임 설정 오류:\n');
    errors.forEach(err => console.error(`   - ${err}`));
    console.error('\n');
    process.exit(1);
  }

  console.log('✅ 게임 설정 검증 완료');
}

validateGameConfig();

// Per-map state cache (lazy compute once, reuse across all rooms of that map)
const _mapStateCache = new Map();
function getMapState(mapId) {
  const cfg = MAPS[mapId] || MAPS[DEFAULT_MAP_ID];
  const key = cfg.id;
  if (_mapStateCache.has(key)) return _mapStateCache.get(key);
  const map = cfg.map;
  const mapW = map[0].length;
  const mapH = map.length;
  const reachable = computeReachableTilesFor(map, mapW, mapH);
  const rooms = computeRoomsFor(map, mapW, mapH, reachable);
  const state = {
    id: cfg.id, name: cfg.name, description: cfg.description, tag: cfg.tag,
    map, mapW, mapH, reachable, rooms,
    doors: cfg.doors || [],
    flagHome: cfg.flagHome,
    teamSpawns: cfg.teamSpawns || {},
    colorTheme: cfg.colorTheme || {},
  };
  _mapStateCache.set(key, state);
  return state;
}

// ---------- Static helpers (door-agnostic; for spawn/reachability) ----------
function tileSolidStaticFor(m, px, py) {
  const tx = Math.floor(px / TILE_SIZE);
  const ty = Math.floor(py / TILE_SIZE);
  if (tx < 0 || tx >= m.mapW || ty < 0 || ty >= m.mapH) return true;
  return m.map[ty][tx] === '1';
}
function circleHitsWallStaticFor(m, x, y) {
  const r = PLAYER_RADIUS - 1;
  return tileSolidStaticFor(m, x - r, y - r) || tileSolidStaticFor(m, x + r, y - r)
      || tileSolidStaticFor(m, x - r, y + r) || tileSolidStaticFor(m, x + r, y + r);
}

// Largest reachable floor component (doors not traversed → rooms isolated)
function computeReachableTilesFor(map, mapW, mapH) {
  const visited = new Set();
  let bestComp = new Set();
  for (let sty = 1; sty < mapH - 1; sty++) {
    for (let stx = 1; stx < mapW - 1; stx++) {
      const key = `${stx},${sty}`;
      if (map[sty][stx] !== '0' || visited.has(key)) continue;
      const comp = new Set();
      const queue = [[stx, sty]];
      while (queue.length) {
        const [x, y] = queue.shift();
        const k = `${x},${y}`;
        if (comp.has(k)) continue;
        comp.add(k); visited.add(k);
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= mapW || ny < 0 || ny >= mapH) continue;
          if (map[ny][nx] === '0' && !comp.has(`${nx},${ny}`)) queue.push([nx, ny]);
        }
      }
      if (comp.size > bestComp.size) bestComp = comp;
    }
  }
  return bestComp;
}

// Isolated floor pockets (rooms behind doors / decorative) — each is one "room"
function computeRoomsFor(map, mapW, mapH, reachable) {
  const visited = new Set();
  const result = [];
  for (let sty = 1; sty < mapH - 1; sty++) {
    for (let stx = 1; stx < mapW - 1; stx++) {
      const startKey = `${stx},${sty}`;
      if (map[sty][stx] !== '0') continue;
      if (reachable.has(startKey) || visited.has(startKey)) continue;
      const tiles = [];
      const queue = [[stx, sty]];
      while (queue.length) {
        const [x, y] = queue.shift();
        const k = `${x},${y}`;
        if (visited.has(k)) continue;
        visited.add(k);
        tiles.push([x, y]);
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= mapW || ny < 0 || ny >= mapH) continue;
          const nk = `${nx},${ny}`;
          if (map[ny][nx] === '0' && !reachable.has(nk) && !visited.has(nk)) {
            queue.push([nx, ny]);
          }
        }
      }
      if (tiles.length > 0) result.push({ id: result.length, tiles });
    }
  }
  return result;
}

function findSpawnFor(m) {
  for (let i = 0; i < 400; i++) {
    const tx = 1 + Math.floor(Math.random() * (m.mapW - 2));
    const ty = 1 + Math.floor(Math.random() * (m.mapH - 2));
    if (m.map[ty][tx] === '0' && m.reachable.has(`${tx},${ty}`)) {
      const x = tx * TILE_SIZE + TILE_SIZE / 2;
      const y = ty * TILE_SIZE + TILE_SIZE / 2;
      if (!circleHitsWallStaticFor(m, x, y)) return { x, y };
    }
  }
  return { x: 64, y: 64 };
}

function pickPotionSpawnsFor(m, count) {
  const cands = [];
  for (let ty = 2; ty < m.mapH - 2; ty++) {
    for (let tx = 2; tx < m.mapW - 2; tx++) {
      if (m.map[ty][tx] === '0'
          && m.reachable.has(`${tx},${ty}`)
          && !circleHitsWallStaticFor(m, tx * TILE_SIZE + 16, ty * TILE_SIZE + 16)) {
        cands.push({ tx, ty });
      }
    }
  }
  const out = [];
  for (let i = 0; i < count && cands.length; i++) {
    const idx = Math.floor(Math.random() * cands.length);
    const p = cands.splice(idx, 1)[0];
    out.push({ x: p.tx * TILE_SIZE + 16, y: p.ty * TILE_SIZE + 16 });
    for (let j = cands.length - 1; j >= 0; j--) {
      const dx = cands[j].tx - p.tx, dy = cands[j].ty - p.ty;
      if (Math.hypot(dx, dy) < 7) cands.splice(j, 1);
    }
  }
  return out;
}

function angleDiff(a, b) {
  let d = b - a;
  while (d >  Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
function lerpAngle(a, b, t) { return a + angleDiff(a, b) * t; }

function pickBotWeapon() {
  const r = Math.random();
  let acc = 0;
  for (const [wid, w] of Object.entries(BOT.weaponWeights)) {
    acc += w;
    if (r < acc) return wid;
  }
  return DEFAULT_WEAPON;
}

// ---------- Player ----------
class Player {
  constructor(id, name, weapon, isBot = false, team = null, characterId = 'commando', stats = {}) {
    this.id = id;
    this.name = name;
    this.isBot = isBot;
    this.team = team;                 // 'BLUE' | 'RED' | null (assigned at construction)
    this.flagHoldMs = 0;              // cumulative ms this player has held the flag
    this.weapon = WEAPONS[weapon] ? weapon : DEFAULT_WEAPON;
    this.nextWeapon = null;
    this.characterId = characterId;
    this.apStats = stats;             // { hp: 0-30, damage: 0-30, attackSpeed: 0-30, moveSpeed: 0-30 }
    this.input = { up:false, down:false, left:false, right:false };
    this.angle = 0;
    this.lastInputSeq = 0;
    this.lastShotAt = 0;
    this.kills = 0;
    this.deaths = 0;
    this.botMemory = {};
    this.botAcquiredAt = 0;
    this.botLastFresh = 0;
    this.botAimAngle = 0;
    this.botRetargetAt = 0;
    // ---- Skill state ----
    this.skillCD = { Q: 0, E: 0, ROLL: 0 }; // timestamp at which the slot becomes ready
    this.rollUntil = 0;     this.rollVx = 0; this.rollVy = 0;
    this.pistolQShots = 0;                                              // pistol Q ammo buff counter
    this.rifleQUntil  = 0;                                              // rifle Q faster-firing window
    this.swordDashUntil = 0; this.swordDashVx = 0; this.swordDashVy = 0;// katana Q dash
    this.deflectUntil = 0;   this.deflectAngle = 0;                     // katana E deflect window
    this.knockbackUntil = 0; this.knockbackVx = 0; this.knockbackVy = 0;// being kicked
    this.hookDashUntil = 0;  this.hookDashVx = 0; this.hookDashVy = 0;  // rifle E hook pull
    this.burstRemaining = 0; this.burstNextAt = 0;                      // multi-shot burst queue
    // ---- Gold & Items ----
    this.gold = CONFIG.GOLD_START || 0;
    this.itemStats = { damage:0, moveSpeed:0, armor:0, hp:0, weaponDamage:0 };
    this.equippedItems = { ring:null, boots:null, armor:null, helm:null, weapon_upgrade:null };
    this.respawn(true);
  }
  weaponData() { return WEAPONS[this.weapon] || WEAPONS[DEFAULT_WEAPON]; }
  respawn(firstTime = false) {
    if (this.nextWeapon && WEAPONS[this.nextWeapon]) {
      this.weapon = this.nextWeapon;
      this.nextWeapon = null;
    }

    // Team-specific fixed spawn positions from map
    let s = { x: 64, y: 64 };  // fallback default

    if (this.room && this.room.m && this.room.m.teamSpawns && this.team) {
      s = this.room.m.teamSpawns[this.team] || { x: 64, y: 64 };
    }

    this.x = s.x;
    this.y = s.y;
    // Apply AP stat multipliers (1% per point) + item multipliers
    const apHpMult  = 1 + (this.apStats.hp || 0) * 0.01;
    const itmHpMult = 1 + (this.itemStats?.hp || 0);
    this.hpMax = Math.floor(PLAYER_HP_MAX * apHpMult * itmHpMult);
    this.hp = this.hpMax;
    this.armor = Math.min(PLAYER_ARMOR_INITIAL + (this.itemStats?.armor || 0), PLAYER_ARMOR_MAX);
    this.alive = true;
    this.respawnAt = 0;
    // Reset skill state on respawn — fresh life, fresh cooldowns
    this.skillCD = { Q: 0, E: 0, ROLL: 0 };
    this.rollUntil = 0;
    this.pistolQShots = 0;
    this.rifleQUntil = 0;
    this.swordDashUntil = 0;
    this.deflectUntil = 0;
    this.knockbackUntil = 0;
    this.hookDashUntil = 0;
    this.burstRemaining = 0;
    this.burstNextAt = 0;
    if (this.isBot && !firstTime) this.weapon = pickBotWeapon();
  }
}

// ---------- Projectile ----------
class Projectile {
  constructor({ id, ownerId, x, y, angle, weapon }) {
    this.id = id;
    this.ownerId = ownerId;
    this.weapon = weapon;
    this.x = x; this.y = y;
    const w = WEAPONS[weapon];
    this.vx = Math.cos(angle) * w.bulletSpeed;
    this.vy = Math.sin(angle) * w.bulletSpeed;
    this.speed = w.bulletSpeed;
    this.damage = w.damage;
    this.range = w.range;
    this.radius = w.bulletRadius || 4;
    this.traveled = 0;
    this.dead = false;
  }
}

// ---------- Gold & Item Helpers ----------
function applyItemStat(p, item) {
  const oldVal = p.itemStats[item.stat.type] || 0;
  p.itemStats[item.stat.type] = oldVal + item.stat.value;
  console.log(`[ITEM] ${p.name} 능력치 추가: ${item.stat.type} ${oldVal} → ${p.itemStats[item.stat.type]} (${item.stat.value > 0 ? '+' : ''}${item.stat.value})`);
  if (item.stat.type === 'hp') {
    console.log(`[ITEM] HP 재계산: ${p.hp}/${p.hpMax} (이전)`);
    recalcHpMax(p);
    console.log(`[ITEM] HP 재계산: ${p.hp}/${p.hpMax} (이후)`);
  }
  if (item.stat.type === 'armor') {
    const oldAr = p.armor;
    p.armor = Math.min(p.armor + item.stat.value, PLAYER_ARMOR_MAX);
    console.log(`[ITEM] 아머 업데이트: ${oldAr} → ${p.armor}`);
  }
}

function removeItemStat(p, item) {
  p.itemStats[item.stat.type] = Math.max(0, (p.itemStats[item.stat.type] || 0) - item.stat.value);
  if (item.stat.type === 'hp') recalcHpMax(p);
  if (item.stat.type === 'armor') p.armor = Math.max(0, p.armor - item.stat.value);
}

function recalcHpMax(p) {
  if (!p.hpMax) p.hpMax = PLAYER_HP_MAX;
  const ratio = p.hp / p.hpMax;
  const apMult  = 1 + (p.apStats?.hp || 0) * 0.01;
  const itmMult = 1 + (p.itemStats?.hp || 0);
  p.hpMax = Math.floor(PLAYER_HP_MAX * apMult * itmMult);
  p.hp = Math.min(Math.floor(p.hpMax * ratio), p.hpMax);
}

// ---------- Room ----------
class Room {
  constructor(code, mapId) {
    this.code = code;
    this.m = getMapState(mapId || DEFAULT_MAP_ID);   // map-bound state (map array, reachable, rooms, flagHome, doors)
    this.mapId = this.m.id;
    this.players = new Map();
    this.sockets = new Map();
    this.events = [];
    this.projectiles = [];
    this.projectileSeq = 0;
    this.hooks = [];           // {id, ownerId, x, y, vx, vy, traveled, range, attachedAt, dashAt, attachX, attachY}
    this.hookSeq = 0;
    this.doors = new Map();
    for (const d of this.m.doors) {
      this.doors.set(`${d.tx},${d.ty}`, { tx: d.tx, ty: d.ty, open: false });
    }
    this.startedAt = Date.now();
    this.lastTickAt = Date.now();
    this.state = 'waiting';           // 'waiting' → countdown → 'playing'
    this.countdownStartAt = Date.now() + 2000;  // start countdown after 2s
    this.winner = null;
    this.potions = pickPotionSpawnsFor(this.m, CONFIG.POTION_COUNT)
      .map(p => ({ x: p.x, y: p.y, active: true, respawnAt: 0 }));
    // CTF state — flag spawns at this map's home tile
    const fh = this.m.flagHome || { tx: 20, ty: 15 };
    this.flagHomeX = fh.tx * TILE_SIZE + TILE_SIZE / 2;
    this.flagHomeY = fh.ty * TILE_SIZE + TILE_SIZE / 2;
    this.flag = {
      x: this.flagHomeX, y: this.flagHomeY,
      carrierId: null,
      droppedAt: 0,                   // 0 = at home / carried, else timestamp when dropped
    };
    this.teamHoldMs = {};
    for (const t of TEAMS) this.teamHoldMs[t] = 0;
    // Gold & Items
    this.damageLog   = new Map();  // victimId → Map<attackerId, timestamp>
    this.goldAccumMs = 0;
  }

  findSpawn() { return findSpawnFor(this.m); }

  // ---- Tile checks (door-aware) ----
  tileSolid(px, py) {
    const tx = Math.floor(px / TILE_SIZE);
    const ty = Math.floor(py / TILE_SIZE);
    if (tx < 0 || tx >= this.m.mapW || ty < 0 || ty >= this.m.mapH) return true;
    const d = this.doors.get(`${tx},${ty}`);
    if (d) return !d.open;
    return this.m.map[ty][tx] === '1';
  }
  circleHitsWall(x, y) {
    const r = PLAYER_RADIUS - 1;
    return this.tileSolid(x - r, y - r) || this.tileSolid(x + r, y - r)
        || this.tileSolid(x - r, y + r) || this.tileSolid(x + r, y + r);
  }
  lineOfSight(x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.ceil(dist / 6);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.tileSolid(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)) return false;
    }
    return true;
  }

  addPlayer(player, ws) {
    player.room = this;                       // back-ref so player.respawn() can find a spawn point
    this.players.set(player.id, player);
    if (ws) this.sockets.set(player.id, ws);

    // Use team-specific fixed spawn from map
    let s = { x: 64, y: 64 };  // fallback default
    if (this.m.teamSpawns && player.team) {
      s = this.m.teamSpawns[player.team] || { x: 64, y: 64 };
    }

    player.x = s.x;
    player.y = s.y;
  }
  removePlayer(id) {
    this.players.delete(id);
    this.sockets.delete(id);
  }
  broadcast(obj) {
    const data = JSON.stringify(obj);
    for (const ws of this.sockets.values()) {
      if (ws.readyState === 1) ws.send(data);
    }
  }

  // ---- Main tick ----
  tick(dt) {
    const tickNow = Date.now();

    // Waiting → Countdown → Playing transition
    if (this.state === 'waiting') {
      if (tickNow >= this.countdownStartAt) {
        this.state = 'countdown';
        this.countdownStartAt = tickNow;  // reuse as countdown start time
      }
      return;
    }

    if (this.state === 'countdown') {
      const elapsed = tickNow - this.countdownStartAt;
      if (elapsed >= 3000) {
        this.state = 'playing';
        this.startedAt = tickNow;
      } else {
        // Broadcast countdown every 100ms
        if (Math.floor(elapsed / 100) !== Math.floor((elapsed - dt * 1000) / 100)) {
          const remaining = Math.ceil((3000 - elapsed) / 1000);
          this.broadcast({ type: 'countdown', remaining });
        }
      }
      return;
    }

    if (this.state !== 'playing') return;

    // Gold auto-accumulation
    this.goldAccumMs += dt * 1000;
    while (this.goldAccumMs >= CONFIG.GOLD_TICK_INTERVAL_MS) {
      this.goldAccumMs -= CONFIG.GOLD_TICK_INTERVAL_MS;
      for (const p of this.players.values()) {
        p.gold = (p.gold || 0) + CONFIG.GOLD_PER_TICK;
      }
    }

    // 1) Players
    for (const p of this.players.values()) {
      if (!p.alive) {
        if (tickNow >= p.respawnAt) p.respawn();
        continue;
      }
      if (p.isBot) this.tickBot(p);
      this.movePlayer(p, dt);
      // Burst-fire scheduled shots (rifle's 3-round burst)
      if (p.burstRemaining > 0 && tickNow >= p.burstNextAt) {
        const wd = p.weaponData();
        this.spawnProjectile(p, p.angle, wd);
        p.burstRemaining--;
        p.burstNextAt = tickNow + (wd.burstIntervalMs || 80);
      }
      // Katana E: deflect direction follows the current mouse aim while active
      if (p.deflectUntil > tickNow) p.deflectAngle = p.angle;
    }

    // 2) Projectiles + hooks
    this.tickProjectiles(dt);
    this.tickHooks(dt);

    // 2.5) Flag carrier follow + team hold accumulation + drop auto-return
    const dtMs = dt * 1000;
    if (this.flag.carrierId) {
      const carrier = this.players.get(this.flag.carrierId);
      if (carrier && carrier.alive) {
        this.flag.x = carrier.x;
        this.flag.y = carrier.y;
        if (carrier.team) this.teamHoldMs[carrier.team] = (this.teamHoldMs[carrier.team] || 0) + dtMs;
        carrier.flagHoldMs += dtMs;
      } else {
        // Carrier vanished — drop at last known position
        this.flag.carrierId = null;
        this.flag.droppedAt = tickNow;
        this.events.push({ type:'flagDrop', x:this.flag.x, y:this.flag.y });
      }
    } else {
      // Dropped: auto-return after FLAG_RETURN_MS without pickup
      if (this.flag.droppedAt && tickNow - this.flag.droppedAt > FLAG_RETURN_MS) {
        this.flag.x = this.flagHomeX; this.flag.y = this.flagHomeY;
        this.flag.droppedAt = 0;
        this.events.push({ type:'flagReturn', x:this.flag.x, y:this.flag.y });
      }
      // Pickup detection — first alive player to touch it grabs it
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        if (Math.hypot(p.x - this.flag.x, p.y - this.flag.y) < FLAG_PICKUP_R + PLAYER_RADIUS) {
          this.flag.carrierId = p.id;
          this.flag.droppedAt = 0;
          this.events.push({ type:'flagPickup', who:p.id });
          break;
        }
      }
    }

    // 3) Potion pickup
    const now = Date.now();
    for (const pot of this.potions) {
      if (!pot.active) {
        if (now >= pot.respawnAt) pot.active = true;
        continue;
      }
      for (const p of this.players.values()) {
        if (!p.alive || p.hp >= PLAYER_HP_MAX) continue;
        if (Math.hypot(p.x - pot.x, p.y - pot.y) < POTION_PICKUP_R + PLAYER_RADIUS) {
          p.hp = Math.min(PLAYER_HP_MAX, p.hp + POTION_HEAL);
          pot.active = false;
          pot.respawnAt = now + POTION_RESPAWN_MS;
          this.events.push({ type:'pickup', who:p.id, x:pot.x, y:pot.y });
          break;
        }
      }
    }

    // 4) Match end — team with longer flag hold wins when timer expires
    if (this.state === 'playing' && Date.now() - this.startedAt >= MATCH_DURATION_MS) {
      this.state = 'ended';
      let bestTeam = null, bestMs = -1;
      for (const t of TEAMS) {
        if ((this.teamHoldMs[t] || 0) > bestMs) {
          bestMs = this.teamHoldMs[t];
          bestTeam = t;
        }
      }
      // Tie-break: equal hold times → tie
      const tied = TEAMS.filter(t => (this.teamHoldMs[t] || 0) === bestMs).length > 1;
      this.winner = tied ? 'TIE' : bestTeam;

      // Grant XP for logged-in players (anonymous play skipped)
      this.xpResults = {};
      try {
        const { grantMatchXp } = require('./src/progress');
        for (const p of this.players.values()) {
          if (!p.accountId) continue;
          const result = grantMatchXp(p.accountId, {
            kills: p.kills, deaths: p.deaths,
            flagHoldMs: p.flagHoldMs,
            won: p.team === this.winner,
          });
          if (result) this.xpResults[p.id] = result;
        }
      } catch (e) { console.warn('[xp] grant failed:', e.message); }
    }

    // 5) Broadcast
    this.broadcast({
      type:'state',
      t: Date.now(),
      roomState: this.state,
      players: [...this.players.values()].map(p => ({
        id:p.id, name:p.name, isBot:p.isBot, weapon:p.weapon, team:p.team, characterId:p.characterId,
        x:p.x, y:p.y, angle:p.angle,
        hp:p.hp, armor:p.armor,
        kills:p.kills, deaths:p.deaths, alive:p.alive,
        flagHoldMs: Math.round(p.flagHoldMs),
        lastSeq:p.lastInputSeq,
        respawnIn: p.alive ? 0 : Math.max(0, p.respawnAt - Date.now()),
        skillCD: p.skillCD,
        pistolQShots: p.pistolQShots,
        rifleQUntil: p.rifleQUntil,
        swordDashUntil: p.swordDashUntil,
        deflectUntil: p.deflectUntil,
        deflectAngle: p.deflectAngle,
        gold: p.gold || 0,
        equippedItems: p.equippedItems || {},
      })),
      flag: { x:this.flag.x, y:this.flag.y, carrierId:this.flag.carrierId, dropped: this.flag.carrierId == null && this.flag.droppedAt > 0 },
      teamHoldMs: this.teamHoldMs,
      hooks: this.hooks.map(h => ({
        id:h.id, ownerId:h.ownerId, x:h.x, y:h.y,
        attached: h.attachedAt > 0,
      })),
      potions: this.potions.map(p => ({ x:p.x, y:p.y, active:p.active })),
      doors: [...this.doors.values()].map(d => ({ tx:d.tx, ty:d.ty, open:d.open })),
      projectiles: this.projectiles.map(pr => ({
        id:pr.id, x:pr.x, y:pr.y, weapon:pr.weapon, ownerId:pr.ownerId,
      })),
      events: this.events,
      remainingMs: Math.max(0, MATCH_DURATION_MS - (Date.now() - this.startedAt)),
      matchEnd: this.state === 'ended' ? { winner: this.winner, xpResults: this.xpResults || {} } : null,
    });
    this.events = [];
  }

  // ---- Player movement (sub-stepped wall slide) ----
  movePlayer(p, dt) {
    const now = Date.now();
    // Forced velocity overrides (skill movement)
    let vx = null, vy = null;
    if (p.hookDashUntil > now)       { vx = p.hookDashVx;  vy = p.hookDashVy;  }
    else if (p.rollUntil > now)      { vx = p.rollVx;      vy = p.rollVy;      }
    else if (p.swordDashUntil > now) { vx = p.swordDashVx; vy = p.swordDashVy; }

    // Knockback velocity stacks on top of whatever the player is doing
    let kbx = 0, kby = 0;
    if (p.knockbackUntil > now) { kbx = p.knockbackVx; kby = p.knockbackVy; }

    let dx, dy, speed;
    if (vx != null) {
      const m = Math.hypot(vx, vy) || 1;
      dx = vx / m; dy = vy / m;
      speed = m;
    } else {
      dx = 0; dy = 0;
      if (p.input.up)    dy -= 1;
      if (p.input.down)  dy += 1;
      if (p.input.left)  dx -= 1;
      if (p.input.right) dx += 1;
      if (dx === 0 && dy === 0 && kbx === 0 && kby === 0) return;
      if (dx !== 0 || dy !== 0) {
        const m = Math.hypot(dx, dy);
        dx /= m; dy /= m;
      }
      speed = p.weaponData().speed;
      // Apply AP movement speed multiplier (1% per point)
      if (p.apStats?.moveSpeed) {
        speed = speed * (1 + p.apStats.moveSpeed * 0.01);
      }
      // Apply item movement speed multiplier
      if (p.itemStats?.moveSpeed) {
        speed = speed * (1 + p.itemStats.moveSpeed);
      }
    }

    const step = speed * dt;
    const SUB = 3;
    const total = step + Math.hypot(kbx, kby) * dt;
    const subs = Math.max(1, Math.ceil(total / SUB));
    const sub = step / subs;
    const kbSubX = (kbx * dt) / subs;
    const kbSubY = (kby * dt) / subs;
    for (let i = 0; i < subs; i++) {
      const nx = p.x + dx * sub + kbSubX;
      if (!this.circleHitsWall(nx, p.y)) p.x = nx;
      const ny = p.y + dy * sub + kbSubY;
      if (!this.circleHitsWall(p.x, ny)) p.y = ny;
    }
  }

  // ============== Skill handling ==============
  doSkill(p, slot, angle) {
    if (!p.alive) return;
    const now = Date.now();
    if ((p.skillCD[slot] || 0) > now) return;

    if (slot === 'ROLL') {
      const cfg = SKILLS.ROLL;
      console.log(`[skill] ${p.name} activated ROLL, config:`, JSON.stringify(cfg));
      // direction: WASD if any pressed, else toward mouse (angle).
      let dx = 0, dy = 0;
      if (p.input.up) dy -= 1;
      if (p.input.down) dy += 1;
      if (p.input.left) dx -= 1;
      if (p.input.right) dx += 1;
      if (dx === 0 && dy === 0) { dx = Math.cos(angle); dy = Math.sin(angle); }
      else { const m = Math.hypot(dx, dy); dx /= m; dy /= m; }
      p.rollUntil = now + cfg.durationMs;
      p.rollVx = dx * cfg.speed;
      p.rollVy = dy * cfg.speed;
      p.skillCD.ROLL = now + cfg.cooldownMs;
      this.events.push({ type:'skill', who:p.id, kind:'roll', x:p.x, y:p.y, angle: Math.atan2(dy, dx) });
      return;
    }

    if (p.weapon === 'pistol') {
      if (slot === 'Q') {
        const cfg = SKILLS.PISTOL_Q;
        console.log(`[skill] ${p.name} activated PISTOL_Q, config:`, JSON.stringify(cfg));
        p.pistolQShots = (cfg.shots || 5);
        p.skillCD.Q = now + cfg.cooldownMs;
        this.events.push({ type:'skill', who:p.id, kind:'pistol-q', x:p.x, y:p.y, angle });
      } else if (slot === 'E') {
        const cfg = SKILLS.PISTOL_E;
        console.log(`[skill] ${p.name} activated PISTOL_E, config:`, JSON.stringify(cfg));
        // Hit the closest enemy within range and a 60° front cone
        let best = null, bestD = Infinity;
        for (const o of this.players.values()) {
          if (o.id === p.id || !o.alive) continue;
          const dx = o.x - p.x, dy = o.y - p.y;
          const d = Math.hypot(dx, dy);
          if (d > cfg.range + PLAYER_RADIUS) continue;
          if (!this.lineOfSight(p.x, p.y, o.x, o.y)) continue;
          if (Math.abs(angleDiff(angle, Math.atan2(dy, dx))) > Math.PI / 3) continue;
          if (d < bestD) { bestD = d; best = o; }
        }
        if (best) {
          this.dealDamage(p, best, WEAPONS.pistol.damage);
          // Knockback
          const kx = Math.cos(angle) * cfg.knockbackImpulse;
          const ky = Math.sin(angle) * cfg.knockbackImpulse;
          best.knockbackUntil = now + cfg.knockbackMs;
          best.knockbackVx = kx;
          best.knockbackVy = ky;
        }
        p.skillCD.E = now + cfg.cooldownMs;
        this.events.push({ type:'skill', who:p.id, kind:'pistol-e', x:p.x, y:p.y, angle, hit: best ? best.id : null });
      }
      return;
    }

    if (p.weapon === 'rifle') {
      if (slot === 'Q') {
        const cfg = SKILLS.RIFLE_Q;
        console.log(`[skill] ${p.name} activated RIFLE_Q, config:`, JSON.stringify(cfg));
        p.rifleQUntil = now + cfg.durationMs;
        p.skillCD.Q = now + cfg.cooldownMs;
        this.events.push({ type:'skill', who:p.id, kind:'rifle-q', x:p.x, y:p.y, angle });
      } else if (slot === 'E') {
        const cfg = SKILLS.RIFLE_E;
        console.log(`[skill] ${p.name} activated RIFLE_E, config:`, JSON.stringify(cfg));
        // Spawn a hook flying forward
        const off = PLAYER_RADIUS + 4;
        const sx = p.x + Math.cos(angle) * off;
        const sy = p.y + Math.sin(angle) * off;
        this.hooks.push({
          id: ++this.hookSeq, ownerId: p.id,
          x: sx, y: sy,
          vx: Math.cos(angle) * cfg.hookSpeed,
          vy: Math.sin(angle) * cfg.hookSpeed,
          traveled: 0, range: cfg.hookRange,
          attachedAt: 0, dashAt: 0, attachX: 0, attachY: 0,
          dead: false,
        });
        p.skillCD.E = now + cfg.cooldownMs;
        this.events.push({ type:'skill', who:p.id, kind:'rifle-e', x:sx, y:sy, angle });
      }
      return;
    }

    if (p.weapon === 'katana') {
      if (slot === 'Q') {
        const cfg = SKILLS.SWORD_Q;
        console.log(`[skill] ${p.name} activated SWORD_Q, config:`, JSON.stringify(cfg));
        p.swordDashUntil = now + cfg.durationMs;
        p.swordDashVx = Math.cos(angle) * cfg.speed;
        p.swordDashVy = Math.sin(angle) * cfg.speed;
        p.skillCD.Q = now + cfg.cooldownMs;
        this.events.push({ type:'skill', who:p.id, kind:'sword-q', x:p.x, y:p.y, angle });
      } else if (slot === 'E') {
        const cfg = SKILLS.SWORD_E;
        console.log(`[skill] ${p.name} activated SWORD_E, config:`, JSON.stringify(cfg));
        p.deflectUntil = now + cfg.durationMs;
        p.deflectAngle = angle;
        p.skillCD.E = now + cfg.cooldownMs;
        this.events.push({ type:'skill', who:p.id, kind:'sword-e', x:p.x, y:p.y, angle });
      }
      return;
    }
  }

  // ---- Hook tick — flies forward, attaches to wall, schedules dash ----
  tickHooks(dt) {
    const now = Date.now();
    const cfg = SKILLS.RIFLE_E || {};
    for (const h of this.hooks) {
      if (h.dead) continue;
      // Dash phase: owner is moving toward attach point; remove hook when done
      if (h.attachedAt > 0 && now >= h.dashAt) {
        const owner = this.players.get(h.ownerId);
        if (owner && owner.alive) {
          const dx = h.attachX - owner.x, dy = h.attachY - owner.y;
          const dist = Math.hypot(dx, dy) || 1;
          const dashMs = cfg.dashMs || 220;
          owner.hookDashUntil = now + dashMs;
          owner.hookDashVx = dx / (dashMs / 1000);
          owner.hookDashVy = dy / (dashMs / 1000);
        }
        h.dead = true;
        continue;
      }
      if (h.attachedAt > 0) continue;
      // Travel phase
      const totalDist = Math.hypot(h.vx, h.vy) * dt;
      const SUB = 10;
      const subs = Math.max(1, Math.ceil(totalDist / SUB));
      const subDt = dt / subs;
      for (let i = 0; i < subs; i++) {
        h.x += h.vx * subDt;
        h.y += h.vy * subDt;
        h.traveled += Math.hypot(h.vx, h.vy) * subDt;
        if (h.traveled >= h.range) { h.dead = true; break; }       // miss → no effect
        if (this.tileSolid(h.x, h.y)) {
          h.attachedAt = now;
          h.dashAt = now + (cfg.dashDelayMs || 500);
          h.attachX = h.x; h.attachY = h.y;
          break;
        }
      }
    }
    this.hooks = this.hooks.filter(h => !h.dead);
  }

  // ---- Projectile tick (sub-stepped travel + collisions) ----
  tickProjectiles(dt) {
    for (const pr of this.projectiles) {
      if (pr.dead) continue;
      const totalDist = pr.speed * dt;
      const SUB = 8;
      const subs = Math.max(1, Math.ceil(totalDist / SUB));
      const subDt = dt / subs;
      const subDist = pr.speed * subDt;
      for (let i = 0; i < subs; i++) {
        pr.x += pr.vx * subDt;
        pr.y += pr.vy * subDt;
        pr.traveled += subDist;
        if (pr.traveled >= pr.range) {
          pr.dead = true;
          this.events.push({ type:'wallHit', x:pr.x, y:pr.y, weapon:pr.weapon });
          break;
        }
        if (this.tileSolid(pr.x, pr.y)) {
          pr.dead = true;
          this.events.push({ type:'wallHit', x:pr.x, y:pr.y, weapon:pr.weapon });
          break;
        }
        let hitVictim = null;
        const owner = this.players.get(pr.ownerId);
        for (const o of this.players.values()) {
          if (o.id === pr.ownerId || !o.alive) continue;
          // 아군인 경우 관통 (skip하고 계속 진행)
          if (!FRIENDLY_FIRE && owner && o.team && owner.team === o.team) continue;
          if (Math.hypot(o.x - pr.x, o.y - pr.y) <= PLAYER_RADIUS + pr.radius) {
            hitVictim = o; break;
          }
        }
        if (hitVictim) {
          // Katana E — deflect: if the victim is in a deflect window AND the
          // projectile is coming from roughly the deflect angle, bounce it
          // back. The deflecting player becomes the new owner.
          const sword = SKILLS.SWORD_E || {};
          if (hitVictim.deflectUntil > Date.now()) {
            const incoming = Math.atan2(-pr.vy, -pr.vx); // direction projectile came from
            const arc = ((sword.arcDeg || 100) * Math.PI / 180) / 2;
            if (Math.abs(angleDiff(incoming, hitVictim.deflectAngle)) <= arc) {
              // Reverse and reassign
              pr.vx = -pr.vx; pr.vy = -pr.vy;
              pr.ownerId = hitVictim.id;
              pr.traveled = 0;
              this.events.push({ type:'deflect', who: hitVictim.id, x: pr.x, y: pr.y });
              continue; // keep flying
            }
          }
          const owner = this.players.get(pr.ownerId);
          if (owner) this.dealDamage(owner, hitVictim, pr.damage);
          pr.dead = true;
          break;
        }
      }
    }
    this.projectiles = this.projectiles.filter(pr => !pr.dead);
  }

  // ---- Bot AI (CTF-aware; configurable via BOT) ----
  tickBot(bot) {
    const now = Date.now();
    const w = bot.weaponData();
    const isMelee = w.type === 'melee';

    // Update memory only when LOS is clear AND the other player is on a different team
    for (const o of this.players.values()) {
      if (o.id === bot.id || !o.alive || o.team === bot.team) continue;
      if (this.lineOfSight(bot.x, bot.y, o.x, o.y)) {
        bot.botMemory[o.id] = { lastSeen: now, x: o.x, y: o.y };
      }
    }
    let target = null, bestD = Infinity;
    for (const [id, mem] of Object.entries(bot.botMemory)) {
      const age = now - mem.lastSeen;
      if (age > 2000) { delete bot.botMemory[id]; continue; }
      const p = this.players.get(id);
      if (!p || !p.alive) continue;
      const fresh = age < 120;
      const useX = fresh ? p.x : mem.x;
      const useY = fresh ? p.y : mem.y;
      const d = Math.hypot(useX - bot.x, useY - bot.y);
      if (d < bestD) { bestD = d; target = { p, x:useX, y:useY, fresh }; }
    }

    // ---- CTF movement priority (overrides combat-based movement) ----
    const flag = this.flag;
    let flagMove = null;       // {x, y}
    if (flag.carrierId === bot.id) {
      // I'm the carrier — flee from nearest visible enemy
      if (target) {
        flagMove = { x: bot.x + (bot.x - target.x), y: bot.y + (bot.y - target.y) };
      }
    } else if (flag.carrierId) {
      const carrier = this.players.get(flag.carrierId);
      if (carrier && carrier.team !== bot.team) {
        flagMove = { x: carrier.x, y: carrier.y };       // chase enemy carrier
      }
    } else {
      flagMove = { x: flag.x, y: flag.y };               // grab uncarried flag
    }

    // ---- Movement input ----
    if (flagMove) {
      const dx = flagMove.x - bot.x, dy = flagMove.y - bot.y;
      bot.input.right = dx > 8;
      bot.input.left  = dx < -8;
      bot.input.down  = dy > 8;
      bot.input.up    = dy < -8;
    } else if (target) {
      // No flag-driven goal: combat-distance movement around enemy
      const DESIRED = isMelee ? 30 : (w.range * 0.55);
      const dx = target.x - bot.x, dy = target.y - bot.y;
      const want = bestD > DESIRED + 40 ? 1 : (bestD < DESIRED - 40 ? -1 : 0);
      bot.input.right = want * dx > 6;
      bot.input.left  = want * dx < -6;
      bot.input.down  = want * dy > 6;
      bot.input.up    = want * dy < -6;
    } else {
      // Wander
      if (now > bot.botRetargetAt) {
        const dirs = [[0,0],[0,-1],[0,1],[-1,0],[1,0],[1,1],[1,-1],[-1,1],[-1,-1]];
        const d = dirs[Math.floor(Math.random() * dirs.length)];
        bot.input.up = d[1] < 0; bot.input.down = d[1] > 0;
        bot.input.left = d[0] < 0; bot.input.right = d[0] > 0;
        bot.botRetargetAt = now + 800 + Math.random() * 1200;
      }
    }
    if (Math.random() < 0.02 && (bot.input.left || bot.input.right)) {
      bot.input.left = !bot.input.left;
      bot.input.right = !bot.input.right;
    }

    // ---- Aim & attack (only if we have a visible enemy) ----
    if (!target) return;

    const desired = Math.atan2(target.y - bot.y, target.x - bot.x);
    bot.botAimAngle = lerpAngle(bot.botAimAngle, desired, isMelee ? BOT.aimLerpMelee : BOT.aimLerpRanged);
    bot.angle = bot.botAimAngle;

    if (!target.fresh) return;
    if (isMelee) {
      if (bestD <= w.range + PLAYER_RADIUS) this.tryAttack(bot, bot.botAimAngle);
      return;
    }

    // Ranged: reaction time + close aim + miss chance + distance-scaled spread
    if (now - bot.botLastFresh > 250) bot.botAcquiredAt = now;
    bot.botLastFresh = now;
    if (now - bot.botAcquiredAt < BOT.reactionMs) return;
    if (Math.abs(angleDiff(bot.botAimAngle, desired)) > BOT.aimAcquireDeg * DEG) return;
    if (Math.random() < BOT.missChance) return;

    const distFactor = Math.min(1, bestD / BOT.spreadDistRef);
    const spread = (BOT.spreadBaseDeg + (BOT.spreadMaxDeg - BOT.spreadBaseDeg) * distFactor) * DEG;
    const err = (Math.random() - 0.5) * spread * 2;
    this.tryAttack(bot, bot.botAimAngle + err);
  }

  // ---- Attack dispatch ----
  tryAttack(p, angle) {
    if (!p.alive) return;
    const w = p.weaponData();
    const now = Date.now();
    // Rifle Q: halve cooldown while the buff window is active
    let effCd = w.cooldownMs;
    if (p.weapon === 'rifle' && p.rifleQUntil > now) {
      effCd *= (SKILLS.RIFLE_Q && SKILLS.RIFLE_Q.cooldownMul) || 0.5;
    }
    // Apply AP attack speed multiplier (1% per point, reduces cooldown)
    if (p.apStats?.attackSpeed) {
      effCd = effCd / (1 + p.apStats.attackSpeed * 0.01);
    }
    if (now - p.lastShotAt < effCd) return;
    p.lastShotAt = now;
    p.angle = angle;
    // Multi-shot burst: queue N shots, fire them out in the tick loop.
    if (w.type === 'projectile' && (w.burstCount || 1) > 1) {
      p.burstRemaining = w.burstCount;
      p.burstNextAt = now;
      return;
    }
    if (w.type === 'projectile') this.spawnProjectile(p, angle, w);
    else if (w.type === 'melee') this.fireMelee(p, angle, w);
  }

  spawnProjectile(p, angle, w) {
    const now = Date.now();
    // Rifle Q: add aim spread while the buff window is active
    if (p.weapon === 'rifle' && p.rifleQUntil > now) {
      const spread = ((SKILLS.RIFLE_Q && SKILLS.RIFLE_Q.spreadDeg) || 0) * Math.PI / 180;
      angle += (Math.random() - 0.5) * 2 * spread;
    }
    // Start slightly in front of the player so we don't self-hit.
    const off = PLAYER_RADIUS + 4;
    const sx = p.x + Math.cos(angle) * off;
    const sy = p.y + Math.sin(angle) * off;
    if (this.tileSolid(sx, sy)) {
      this.events.push({ type:'wallHit', x:sx, y:sy, weapon:p.weapon });
      this.events.push({ type:'fire', from:p.id, weapon:p.weapon, x:p.x, y:p.y, angle });
      return;
    }
    const pr = new Projectile({
      id: ++this.projectileSeq,
      ownerId: p.id,
      x: sx, y: sy, angle,
      weapon: p.weapon,
    });
    // Pistol Q: +20% damage on next N shots, while shots remain
    if (p.weapon === 'pistol' && p.pistolQShots > 0) {
      pr.damage = pr.damage * ((SKILLS.PISTOL_Q && SKILLS.PISTOL_Q.damageMul) || 1.2);
      pr.buffed = true;
      p.pistolQShots--;
    }
    // Apply weapon damage item multiplier
    if (p.itemStats?.weaponDamage) {
      pr.damage = pr.damage * (1 + p.itemStats.weaponDamage);
    }
    this.projectiles.push(pr);
    this.events.push({ type:'fire', from:p.id, weapon:p.weapon, x:p.x, y:p.y, angle, buffed: !!pr.buffed });
  }

  fireMelee(p, angle, w) {
    this.events.push({ type:'swing', from:p.id, x:p.x, y:p.y, angle, range:w.range, arc:w.arc });
    const halfArc = w.arc / 2;
    // Apply weapon damage item multiplier
    const actualDmg = w.damage * (1 + (p.itemStats?.weaponDamage || 0));
    for (const o of this.players.values()) {
      if (o.id === p.id || !o.alive) continue;
      const dx = o.x - p.x, dy = o.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > w.range + PLAYER_RADIUS) continue;
      if (!this.lineOfSight(p.x, p.y, o.x, o.y)) continue;
      const ta = Math.atan2(dy, dx);
      if (Math.abs(angleDiff(angle, ta)) > halfArc) continue;
      this.dealDamage(p, o, actualDmg);
    }
  }

  dealDamage(attacker, victim, dmg) {
    // Friendly fire — skip damage when on the same team
    if (!FRIENDLY_FIRE && attacker && victim.team && attacker.team === victim.team) return;
    // Apply AP damage multiplier (1% per point)
    if (attacker && attacker.apStats?.damage) {
      dmg = dmg * (1 + attacker.apStats.damage * 0.01);
    }
    // Apply item damage multiplier
    if (attacker && attacker.itemStats?.damage) {
      dmg = dmg * (1 + attacker.itemStats.damage);
    }
    // Katana Q — damage resistance while dashing
    if (victim.swordDashUntil > Date.now()) {
      const r = (SKILLS.SWORD_Q && SKILLS.SWORD_Q.damageReduction) || 0;
      dmg = dmg * (1 - r);
    }
    // Record damage for assist tracking (before killing the victim)
    if (attacker && victim.alive) {
      if (!this.damageLog.has(victim.id)) this.damageLog.set(victim.id, new Map());
      this.damageLog.get(victim.id).set(attacker.id, Date.now());
    }
    // Armor formula: while armor remains, ARMOR_ABSORPTION fraction of the
    // damage goes to armor, the rest bleeds to HP. Once armor hits 0, the
    // overflow plus all further damage hits HP directly.
    let toArmor = 0, toHp = dmg;
    if (victim.armor > 0) {
      toArmor = Math.min(victim.armor, dmg * ARMOR_ABSORPTION);
      toHp = dmg - toArmor;
      victim.armor -= toArmor;
    }
    victim.hp -= toHp;
    this.events.push({ type:'hit', target:victim.id, damage:dmg, hpDmg:toHp, armorDmg:toArmor });
    if (victim.hp <= 0) {
      victim.alive = false;
      victim.hp = 0;
      victim.deaths++;
      victim.respawnAt = Date.now() + RESPAWN_MS;
      if (attacker) attacker.kills++;
      this.events.push({
        type:'kill', killer:attacker.id, victim:victim.id,
        killerName:attacker.name, victimName:victim.name,
        weapon: attacker.weapon,
      });
      // Gold for killer
      if (attacker) {
        attacker.gold = (attacker.gold || 0) + CONFIG.GOLD_PER_KILL;
        this.events.push({ type:'goldKill', who:attacker.id, amount:CONFIG.GOLD_PER_KILL });
      }
      // Gold for assists
      const log = this.damageLog.get(victim.id);
      if (log) {
        const cutoff = Date.now() - CONFIG.GOLD_ASSIST_WINDOW_MS;
        for (const [aid, ts] of log.entries()) {
          if (attacker && aid === attacker.id) continue;  // killer is not assist
          if (ts < cutoff) continue;  // outside assist window
          const ap = this.players.get(aid);
          if (ap) {
            ap.gold = (ap.gold || 0) + CONFIG.GOLD_PER_ASSIST;
            this.events.push({ type:'goldAssist', who:aid, amount:CONFIG.GOLD_PER_ASSIST });
          }
        }
      }
      this.damageLog.delete(victim.id);
      // CTF — drop flag if the victim was carrying it
      if (this.flag.carrierId === victim.id) {
        this.flag.carrierId = null;
        this.flag.x = victim.x;
        this.flag.y = victim.y;
        this.flag.droppedAt = Date.now();
        this.events.push({ type:'flagDrop', x:victim.x, y:victim.y });
      }
    }
  }

  // ---- Door toggle ----
  toggleDoorNear(p) {
    if (!p.alive) return;
    let best = null, bestD = Infinity;
    for (const door of this.doors.values()) {
      const cx = door.tx * TILE_SIZE + TILE_SIZE / 2;
      const cy = door.ty * TILE_SIZE + TILE_SIZE / 2;
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < DOOR_INTERACT_R && d < bestD) { bestD = d; best = door; }
    }
    if (!best) return;
    // If closing, ensure no one is on the door tile
    if (best.open) {
      const cx = best.tx * TILE_SIZE + TILE_SIZE / 2;
      const cy = best.ty * TILE_SIZE + TILE_SIZE / 2;
      for (const o of this.players.values()) {
        if (!o.alive) continue;
        if (Math.hypot(o.x - cx, o.y - cy) < PLAYER_RADIUS + TILE_SIZE / 2 - 2) return;
      }
    }
    best.open = !best.open;
    this.events.push({ type:'door', tx:best.tx, ty:best.ty, open:best.open, by:p.id });
  }
}

// ---------- Game Mode Factory ----------
function createRoom(mode, mapId, code) {
  if (mode === 'siege') {
    const { SiegeRoom } = require('./server/SiegeRoom');
    return new SiegeRoom(code, mapId || 'siege_valley');
  }
  const room = new Room(code, mapId || 'arena');
  room.mode = 'ctf';
  return room;
}

// ---------- HTTP + WebSocket ----------
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
// Config endpoints — used by the client before WS connection (weapon select / map select).
app.get('/api/weapons', (req, res) => res.json(WEAPONS));
app.get('/api/ingame-items', (req, res) => res.json(INGAME_GEAR));
app.get('/api/characters', (req, res) => {
  const { CHARACTERS } = require('./config/characters');
  res.json(CHARACTERS);
});
app.get('/api/sprites', (req, res) => {
  const { SPRITES } = require('./config/sprites');
  res.json(SPRITES);
});
app.get('/api/maps', (req, res) => res.json(
  MAP_LIST.map(m => ({ id: m.id, name: m.name, description: m.description, tag: m.tag }))
));
app.get('/api/config', (req, res) => res.json({
  PLAYER_HP_MAX, PLAYER_RADIUS, TILE_SIZE,
  KILLS_TO_WIN, MATCH_DURATION_MS, RESPAWN_MS,
  POTION_HEAL, DOOR_INTERACT_R,
}));

app.get('/api/config/all', (req, res) => {
  try {
    console.log('[admin] GET /api/config/all');
    const data = {
      weapons: CONFIG.WEAPONS,
      bot: CONFIG.BOT,
      skills: CONFIG.SKILLS,
      rules: {
        PLAYER_HP_MAX: CONFIG.PLAYER_HP_MAX, PLAYER_RADIUS: CONFIG.PLAYER_RADIUS,
        PLAYER_ARMOR_MAX: CONFIG.PLAYER_ARMOR_MAX, PLAYER_ARMOR_INITIAL: CONFIG.PLAYER_ARMOR_INITIAL,
        ARMOR_ABSORPTION: CONFIG.ARMOR_ABSORPTION, KILLS_TO_WIN: CONFIG.KILLS_TO_WIN,
        MATCH_DURATION_MS: CONFIG.MATCH_DURATION_MS, RESPAWN_MS: CONFIG.RESPAWN_MS,
        POTION_COUNT: CONFIG.POTION_COUNT, POTION_HEAL: CONFIG.POTION_HEAL,
        POTION_RESPAWN_MS: CONFIG.POTION_RESPAWN_MS, POTION_PICKUP_R: CONFIG.POTION_PICKUP_R,
        DOOR_INTERACT_R: CONFIG.DOOR_INTERACT_R,
      },
      editablePaths: ADMIN_EDITABLE_PATHS,
    };
    console.log('[admin] Response ready, sending...');
    res.json(data);
  } catch (err) {
    console.error('[admin] Error in /api/config/all:', err);
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/config', (req, res) => {
  const { path: dotPath, value } = req.body;
  if (typeof dotPath !== 'string') return res.status(400).json({ error: 'path must be a string' });
  if (!(dotPath in ADMIN_EDITABLE_PATHS)) return res.status(403).json({ error: 'Not in whitelist: ' + dotPath });
  try {
    const newValue = setNestedPath(CONFIG, dotPath, value);
    const isLive = ADMIN_EDITABLE_PATHS[dotPath];
    console.log(`[admin] CONFIG.${dotPath} = ${newValue} (${isLive ? 'live' : 'restart required'})`);

    // 검증: 업데이트 직후 현재 값 읽기
    const parts = dotPath.split('.');
    let verify = CONFIG;
    for (const p of parts) verify = verify[p];
    console.log(`[admin] Verification: current value at ${dotPath} is ${verify}`);

    res.json({ ok: true, path: dotPath, value: newValue, live: isLive, verified: verify });
  } catch (err) {
    console.error(`[admin] Error updating ${dotPath}:`, err.message);
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/config/reset', (req, res) => {
  try {
    console.log('[admin] Resetting all config to defaults...');
    // 초기값에서 모든 필드를 다시 복사
    for (const key of Object.keys(CONFIG)) {
      CONFIG[key] = JSON.parse(JSON.stringify(CONFIG_DEFAULTS[key]));
    }
    console.log('[admin] Config reset complete');
    res.json({ ok: true, message: '모든 설정이 초기값으로 리셋되었습니다' });
  } catch (err) {
    console.error('[admin] Reset error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 디버그 엔드포인트: 현재 SKILLS 상태 확인
app.get('/api/debug/skills', (req, res) => {
  console.log('[debug] Current SKILLS state:');
  console.log(JSON.stringify(CONFIG.SKILLS, null, 2));
  res.json({ SKILLS: CONFIG.SKILLS, SKILLSRef: SKILLS });
});

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

// Mount Phase-1 (auth) and Phase-4 (shop/inventory/wallet/progress) routes
try {
  const { router: authRouter } = require('./src/auth');
  app.use('/api/auth', authRouter);
  const { router: shopRouter } = require('./src/shop');
  app.use('/api/shop', shopRouter);
  const { router: progressRouter } = require('./src/progress');
  app.use('/api/progress', progressRouter);
} catch (e) {
  console.warn('[server] auth/shop/progress routes not loaded:', e.message);
  console.warn('[server] run `npm install` to enable Phase 1 + Phase 4 features');
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const rooms = new Map();
let idSeq = 1;

function getRoom(code, mapId, mode = 'ctf') {
  let r = rooms.get(code);
  if (!r) {
    r = createRoom(mode, mapId, code);
    rooms.set(code, r);
  }
  return r;
}

// Quick-match: find an existing open room first; if none, create a new one
// with a random map. Returns the matched room.
function findOpenRoomForQuickMatch() {
  for (const r of rooms.values()) {
    if (r.state !== 'playing') continue;
    const humans = [...r.players.values()].filter(p => !p.isBot).length;
    const total = r.players.size;
    if (humans < PLAYERS_PER_TEAM * 2 && total < PLAYERS_PER_TEAM * 2) return r;
  }
  return null;
}
function pickRandomMapId() {
  const ids = MAP_LIST.map(m => m.id);
  return ids[Math.floor(Math.random() * ids.length)];
}

wss.on('connection', (ws) => {
  let myId = null, myRoom = null;

  ws.on('message', (raw) => {
    try {
      let msg; try { msg = JSON.parse(raw); } catch { return; }

      if (msg.type === 'join') {
      const nickname = String(msg.nickname || 'Player').slice(0, 12);
      const character = msg.character || 'commando';
      // 무기와 캐릭터 일치 검증: 캐릭터의 baseWeapon만 허용
      let weapon = DEFAULT_WEAPON;
      if (WEAPONS[msg.weapon]) {
        const charData = CHARACTERS[character];
        if (charData && charData.baseWeapon === msg.weapon) {
          weapon = msg.weapon;
        } else if (charData) {
          // 일치하지 않으면 캐릭터의 baseWeapon 사용
          weapon = charData.baseWeapon;
        }
      }
      // Optional JWT — anonymous play allowed
      let authedUser = null;
      let playerProgress = null;
      if (msg.token) {
        try {
          const { JWT_SECRET } = require('./src/auth');
          const jwt = require('jsonwebtoken');
          authedUser = jwt.verify(msg.token, JWT_SECRET);
          // Load character and stats from progress
          const { loadProgress } = require('./src/progress');
          playerProgress = loadProgress(authedUser.id);
        } catch {}
      }
      // Resolve room — single gets own SOLO room; multi supports quickMatch or roomCode
      const gameMode = msg.mode || 'ctf';  // Siege or CTF
      let code, chosenMapId;
      if (msg.isSingle) {
        code = `SOLO_${++idSeq}`;
        if (gameMode === 'siege') {
          chosenMapId = 'siege_valley';  // Siege는 siege_valley 맵 고정
        } else {
          chosenMapId = MAPS[msg.mapId] ? msg.mapId : DEFAULT_MAP_ID;
        }
        myRoom = getRoom(code, chosenMapId, gameMode);
      } else if (msg.quickMatch) {
        const open = findOpenRoomForQuickMatch();
        if (open) myRoom = open;
        else {
          code = `QM_${++idSeq}`;
          chosenMapId = pickRandomMapId();   // multi rooms get a RANDOM map
          myRoom = getRoom(code, chosenMapId, gameMode);
        }
      } else {
        code = String(msg.roomCode || 'LOBBY').toUpperCase().slice(0, 8) || 'LOBBY';
        // First player into a private room picks the map (random); subsequent join the same map.
        myRoom = getRoom(code, pickRandomMapId(), gameMode);
      }
      // Team assignment — singles always BLUE; multi balances by team size
      let myTeam = TEAMS[0];
      if (!msg.isSingle) {
        const counts = {};
        for (const t of TEAMS) counts[t] = 0;
        for (const p of myRoom.players.values()) if (p.team) counts[p.team]++;
        myTeam = counts[TEAMS[0]] <= counts[TEAMS[1]] ? TEAMS[0] : TEAMS[1];
      }
      myId = `p_${++idSeq}`;
      // 클라이언트에서 선택한 character 우선 사용, 없으면 progress에서, 없으면 기본값
      const charId = character || (playerProgress && playerProgress.equipment?.characterSkin) || 'commando';
      const stats = playerProgress?.stats || { hp: 0, damage: 0, attackSpeed: 0, moveSpeed: 0 };
      const newPlayer = new Player(myId, nickname, weapon, false, myTeam, charId, stats);
      if (authedUser) newPlayer.accountId = authedUser.id;
      myRoom.addPlayer(newPlayer, ws);

      // Single mode → fill both teams with bots (4v4 total)
      if (msg.isSingle && ![...myRoom.players.values()].some(p => p.isBot)) {
        const botCharacters = ['cowboy', 'commando', 'samurai'];
        for (let i = 1; i <= PLAYERS_PER_TEAM - 1; i++) {
          const botChar = botCharacters[i % 3];
          myRoom.addPlayer(new Player(`bot_b${i}_${++idSeq}`, `BOT-B${i}`, pickBotWeapon(), true, TEAMS[0], botChar), null);
        }
        for (let i = 1; i <= PLAYERS_PER_TEAM; i++) {
          const botChar = botCharacters[i % 3];
          myRoom.addPlayer(new Player(`bot_r${i}_${++idSeq}`, `BOT-R${i}`, pickBotWeapon(), true, TEAMS[1], botChar), null);
        }
      }

      const joinedMsg = {
        type:'joined',
        playerId: myId,
        roomCode: myRoom.code,
        mapId: myRoom.mapId,
        mapName: myRoom.m.name,
        mode: myRoom.mode || 'ctf',
        myTeam,
        teams: TEAMS,
        map: myRoom.m.map,
        weapons: WEAPONS,
        skills: SKILLS,
        rooms: myRoom.m.rooms,
        characters: CHARACTERS,
        colorTheme: myRoom.m.colorTheme || {},
        progress: playerProgress || {},
        config: {
          TILE_SIZE, PLAYER_RADIUS, PLAYER_HP_MAX,
          PLAYER_ARMOR_MAX, PLAYER_ARMOR_INITIAL, ARMOR_ABSORPTION,
          KILLS_TO_WIN, MATCH_DURATION_MS, RESPAWN_MS,
          MAP_W: myRoom.m.mapW, MAP_H: myRoom.m.mapH, DOOR_INTERACT_R,
        },
      };
      // Siege mode specific data
      if (myRoom.mode === 'siege') {
        joinedMsg.towers = myRoom.towers || [];
        joinedMsg.nexus = myRoom.nexus || {};
      }
      ws.send(JSON.stringify(joinedMsg));
      return;
    }

    if (!myRoom || !myId) return;
    const p = myRoom.players.get(myId);
    if (!p) return;

    if (msg.type === 'input') {
      if (typeof msg.seq !== 'number' || msg.seq <= p.lastInputSeq) return;
      p.lastInputSeq = msg.seq;
      p.input.up    = !!msg.up;
      p.input.down  = !!msg.down;
      p.input.left  = !!msg.left;
      p.input.right = !!msg.right;
      if (typeof msg.angle === 'number') p.angle = msg.angle;
    } else if (msg.type === 'shoot') {
      myRoom.tryAttack(p, Number(msg.angle) || 0);
    } else if (msg.type === 'weapon') {
      // 무기 변경 시 캐릭터의 기본 무기와 일치하는지 확인
      if (WEAPONS[msg.weapon] && !p.alive) {
        const charData = CHARACTERS[p.characterId];
        if (charData && charData.baseWeapon === msg.weapon) {
          p.nextWeapon = msg.weapon;
        }
      }
    } else if (msg.type === 'door') {
      myRoom.toggleDoorNear(p);
    } else if (msg.type === 'skill') {
      const slot = msg.slot;
      if (slot === 'Q' || slot === 'E' || slot === 'ROLL') {
        myRoom.doSkill(p, slot, Number(msg.angle) || 0);
      }
    } else if (msg.type === 'shop_buy') {
      console.log(`[SHOP] ${p.id} 구매 시도: ${msg.itemId}, 보유 골드: ${p.gold}`);
      const item = INGAME_GEAR.find(i => i.id === msg.itemId);
      if (!item) {
        console.log(`[SHOP] ❌ 아이템 없음: ${msg.itemId}`);
        ws.send(JSON.stringify({ type:'shop_error', reason:'unknown_item' }));
        return;
      }
      console.log(`[SHOP] ✓ 아이템 발견: ${item.id} (가격: ${item.priceGold})`);
      if (p.gold < item.priceGold) {
        console.log(`[SHOP] ❌ 골드 부족: 필요 ${item.priceGold}, 보유 ${p.gold}`);
        ws.send(JSON.stringify({ type:'shop_error', reason:'not_enough_gold' }));
        return;
      }
      const prevId = p.equippedItems[item.slot];
      if (prevId) { const prev = INGAME_GEAR.find(i => i.id === prevId); if (prev) removeItemStat(p, prev); }
      p.gold -= item.priceGold;
      p.equippedItems[item.slot] = item.id;
      applyItemStat(p, item);
      console.log(`[SHOP] ✅ 구매 완료: ${item.id}, 남은 골드: ${p.gold}`);
      myRoom.events.push({ type:'shop_buy', who:p.id, itemId:item.id });
      ws.send(JSON.stringify({ type:'shop_result', ok:true, itemId:item.id, gold:p.gold, equippedItems:p.equippedItems }));
    }
  } catch (e) {
    console.error('[WebSocket] 메시지 처리 에러:', e.message);
  }
  });

  ws.on('close', () => {
    if (myRoom && myId) {
      // Drop any in-flight projectiles owned by the leaver
      for (const pr of myRoom.projectiles) if (pr.ownerId === myId) pr.dead = true;
      // Drop flag if the leaver was carrying it
      const leaver = myRoom.players.get(myId);
      if (leaver && myRoom.flag.carrierId === myId) {
        myRoom.flag.carrierId = null;
        myRoom.flag.x = leaver.x;
        myRoom.flag.y = leaver.y;
        myRoom.flag.droppedAt = Date.now();
      }
      myRoom.removePlayer(myId);
      const humans = [...myRoom.players.values()].filter(p => !p.isBot);
      if (humans.length === 0) rooms.delete(myRoom.code);
    }
  });

  ws.on('error', (err) => {
    console.error('[WebSocket] 연결 에러:', err.message);
  });
});

setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    const dt = (now - r.lastTickAt) / 1000;
    r.lastTickAt = now;
    r.tick(dt);
  }
}, TICK_MS);

const PORT = process.env.PORT || 3000;

// 게임 설정 자동 검증
ConfigValidator.validate();

server.listen(PORT, () => {
  console.log(`\n  ✅ 게임 설정 검증 완료`);
  console.log(`\n  Arena Shooter Demo v3`);
  console.log(`  -> http://localhost:${PORT}\n`);
  console.log(`  Tune game parameters: config/gameConfig.js\n`);
  ConfigValidator.printAddElementChecklist();
});

module.exports = { Room };
