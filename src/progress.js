// =============================================================
// Player Progression — Level + XP
// Linear-ish curve: XP needed to reach level N = N * 100
//   lvl 1→2 = 100  lvl 2→3 = 200  lvl 5→6 = 500  lvl 10→11 = 1000
// XP rewards (server grants on match-end):
//   kill          25 xp
//   death          5 xp   (small consolation so a defeat isn't 0)
//   match played  50 xp   (participation)
//   flag held     1 xp / second held (this player only)
//   match win    200 xp   (added to all winning-team members)
//   match loss    50 xp
// =============================================================
const express = require('express');
const db = require('./db');
const { authMiddleware } = require('./auth');
const validators = require('./validation');
const logger = require('./logger');

const XP = {
  PER_KILL: 25,
  PER_DEATH: 5,
  PER_MATCH: 50,
  PER_SECOND_HELD: 1,
  WIN_BONUS: 200,
  LOSS_BONUS: 50,
};

function xpForNextLevel(level) { return level * 100; }

function loadProgress(userId) {
  const all = db.read('progress', {});
  return all[userId] || {
    level: 1,
    xp: 0,
    matchesPlayed: 0,
    totalKills: 0,
    totalDeaths: 0,
    ap: 0,              // Available AP points
    stats: {
      hp: 0,            // 0-30 points invested
      damage: 0,
      attackSpeed: 0,
      moveSpeed: 0,
    },
    character: 'commando',
    equipment: {
      characterSkin: 'commando',
      weaponSkin: null,
    },
  };
}
function saveProgress(userId, prog) {
  const all = db.read('progress', {});
  all[userId] = prog;
  db.write('progress', all);
}

function levelUp(prog) {
  const events = [];
  let need = xpForNextLevel(prog.level);
  while (prog.xp >= need) {
    prog.xp -= need;
    prog.level += 1;
    prog.ap = (prog.ap || 0) + 1;  // Grant 1 AP per level
    events.push({ type: 'level_up', level: prog.level, apGained: 1 });
    need = xpForNextLevel(prog.level);
  }
  return events;
}

// Called from server.js when a match ends with per-player stats.
function grantMatchXp(userId, stats) {
  if (!userId) return null;     // anonymous play — no progress
  const prog = loadProgress(userId);
  const earned =
    (stats.kills  || 0) * XP.PER_KILL +
    (stats.deaths || 0) * XP.PER_DEATH +
    Math.floor((stats.flagHoldMs || 0) / 1000) * XP.PER_SECOND_HELD +
    XP.PER_MATCH +
    (stats.won  ? XP.WIN_BONUS  : XP.LOSS_BONUS);
  prog.xp += earned;
  prog.matchesPlayed = (prog.matchesPlayed || 0) + 1;
  prog.totalKills    = (prog.totalKills    || 0) + (stats.kills  || 0);
  prog.totalDeaths   = (prog.totalDeaths   || 0) + (stats.deaths || 0);
  const lvls = levelUp(prog);
  saveProgress(userId, prog);
  return { earned, progress: prog, levelUps: lvls.length };
}

// HTTP routes
const router = express.Router();
router.get('/me', authMiddleware, (req, res) => {
  const prog = loadProgress(req.user.id);
  res.json({
    progress: prog,
    xpForNextLevel: xpForNextLevel(prog.level),
    formula: XP,
  });
});
router.get('/formula', (req, res) => {
  res.json({ formula: XP, curve: 'xpForNextLevel(level) = level * 100' });
});

// AP 투자 엔드포인트
router.post('/invest-ap', authMiddleware, (req, res) => {
  try {
    const { stat, points } = req.body || {};

    // Validation: stat
    if (!stat) {
      logger.warn('Progress', 'invest-ap: missing stat field');
      return res.status(400).json({ error: 'invalid_request', detail: 'stat field required' });
    }
    const statVal = validators.stat(stat);
    if (!statVal.ok) {
      logger.warn('Progress', `invest-ap: invalid stat "${stat}"`);
      return res.status(400).json({ error: statVal.error, detail: `valid stats: hp, damage, attackSpeed, moveSpeed` });
    }

    // Validation: points
    if (typeof points !== 'number') {
      logger.warn('Progress', 'invest-ap: points not a number');
      return res.status(400).json({ error: 'invalid_request', detail: 'points must be a number' });
    }
    const pointsVal = validators.apPoints(points);
    if (!pointsVal.ok) {
      logger.warn('Progress', `invest-ap: invalid points ${points}`);
      return res.status(400).json({ error: pointsVal.error, detail: 'points must be between -30 and +30' });
    }

    const prog = loadProgress(req.user.id);
    if (!prog.stats) prog.stats = { hp: 0, damage: 0, attackSpeed: 0, moveSpeed: 0 };

    const currentPoints = prog.stats[stat] || 0;
    const newPoints = currentPoints + points;

    // Range check: 0~30
    if (newPoints < 0 || newPoints > 30) {
      logger.warn('Progress', `invest-ap: out of range (${currentPoints} + ${points} = ${newPoints})`);
      return res.status(400).json({ error: 'points_out_of_range', detail: `would result in ${newPoints} points (max 30)` });
    }

    // AP sufficiency check (only for positive investment)
    if (points > 0 && prog.ap < points) {
      logger.warn('Progress', `invest-ap: insufficient AP (have ${prog.ap}, need ${points})`);
      return res.status(400).json({ error: 'insufficient_ap', detail: `you have ${prog.ap} AP, need ${points}` });
    }

    prog.stats[stat] = newPoints;
    prog.ap -= points;
    saveProgress(req.user.id, prog);

    logger.success('Progress', `invest-ap: ${stat} ${currentPoints}→${newPoints}, AP ${prog.ap + points}→${prog.ap}`);
    res.json({ ok: true, progress: prog });
  } catch (e) {
    logger.error('Progress', 'invest-ap error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

// 캐릭터 / 장비 변경
router.post('/set-equipment', authMiddleware, (req, res) => {
  try {
    const { character, weapon, characterSkin, weaponSkin } = req.body || {};

    // Validation: character
    if (character) {
      const charVal = validators.character(character);
      if (!charVal.ok) {
        logger.warn('Progress', `set-equipment: invalid character "${character}"`);
        return res.status(400).json({ error: charVal.error, detail: 'valid characters: cowboy, commando, samurai' });
      }
    }

    // Validation: weapon
    if (weapon) {
      const weapVal = validators.weapon(weapon);
      if (!weapVal.ok) {
        logger.warn('Progress', `set-equipment: invalid weapon "${weapon}"`);
        return res.status(400).json({ error: weapVal.error, detail: 'valid weapons: pistol, rifle, shotgun, sniper' });
      }
    }

    // Validation: skins (optional, must be null or valid string)
    if (characterSkin !== undefined && characterSkin !== null) {
      const charSkinVal = validators.skin(characterSkin);
      if (!charSkinVal.ok) {
        logger.warn('Progress', `set-equipment: invalid characterSkin "${characterSkin}"`);
        return res.status(400).json({ error: charSkinVal.error, detail: 'characterSkin must be null or valid skin ID' });
      }
    }

    if (weaponSkin !== undefined && weaponSkin !== null) {
      const weapSkinVal = validators.skin(weaponSkin);
      if (!weapSkinVal.ok) {
        logger.warn('Progress', `set-equipment: invalid weaponSkin "${weaponSkin}"`);
        return res.status(400).json({ error: weapSkinVal.error, detail: 'weaponSkin must be null or valid skin ID' });
      }
    }

    const prog = loadProgress(req.user.id);
    if (!prog.equipment) prog.equipment = {};
    const equipment = prog.equipment;

    if (character) equipment.character = character;
    if (weapon) equipment.weapon = weapon;
    if (characterSkin !== undefined) equipment.characterSkin = characterSkin;
    if (weaponSkin !== undefined) equipment.weaponSkin = weaponSkin;

    prog.equipment = equipment;
    saveProgress(req.user.id, prog);

    logger.success('Progress', `set-equipment: updated for user ${req.user.id}`, equipment);
    res.json({ ok: true, equipment });
  } catch (e) {
    logger.error('Progress', 'set-equipment error', e);
    res.status(500).json({ error: 'server_error', detail: e.message });
  }
});

module.exports = { router, grantMatchXp, loadProgress, xpForNextLevel, XP };
