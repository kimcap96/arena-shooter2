// =============================================================
// SiegeRoom.js
// Siege 게임 모드 (탑다운 공성 슈팅)
// Room 클래스를 상속하여 CTF 전용 로직을 제거하고 Siege 로직 추가
// =============================================================

const { Room } = require('../server');
const SIEGE_CFG = require('../config/siegeConfig');
const TILE_SIZE = 32;

class SiegeRoom extends Room {
  constructor(code, mapId) {
    super(code, mapId);
    this.mode = 'siege';

    // 포탑 초기화 (깊은 복사)
    this.towers = SIEGE_CFG.TOWERS.map(t => ({
      id: t.id,
      team: t.team,
      tx: t.tx, ty: t.ty,
      x: t.tx * TILE_SIZE + TILE_SIZE / 2,
      y: t.ty * TILE_SIZE + TILE_SIZE / 2,
      tier: t.tier,
      hp: SIEGE_CFG.TOWER_HP[t.tier],
      maxHp: SIEGE_CFG.TOWER_HP[t.tier],
      range: SIEGE_CFG.TOWER_RANGE[t.tier],
      damage: SIEGE_CFG.TOWER_DAMAGE[t.tier],
      fireRateMs: SIEGE_CFG.TOWER_FIRE_RATE_MS[t.tier],
      lastShotAt: 0,
      angle: 0,
      alive: true,
    }));

    // 넥서스
    this.nexus = {};
    for (const [team, pos] of Object.entries(SIEGE_CFG.NEXUS_POSITIONS)) {
      this.nexus[team] = {
        team,
        tx: pos.tx, ty: pos.ty,
        x: pos.tx * TILE_SIZE + TILE_SIZE / 2,
        y: pos.ty * TILE_SIZE + TILE_SIZE / 2,
        hp: SIEGE_CFG.NEXUS_HP,
        maxHp: SIEGE_CFG.NEXUS_HP,
        alive: true,
      };
    }

    this.lastCombatAt = new Map();   // playerId → timestamp
    this.ammo = new Map();            // playerId → { current, max, reloadAt }
    this.burnedBushes = new Map();    // "tx,ty" → restoreAt
    this.goldAccumMs = 0;             // Gold tick accumulator
  }

  // 수풀도 시야 차단 (burned bush는 개방)
  siegeLineOfSight(x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.ceil(dist / 6);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const checkX = x1 + (x2 - x1) * t;
      const checkY = y1 + (y2 - y1) * t;
      const tx = Math.floor(checkX / TILE_SIZE);
      const ty = Math.floor(checkY / TILE_SIZE);

      if (tx < 0 || tx >= this.m.mapW || ty < 0 || ty >= this.m.mapH) return false;

      const tile = this.m.map[ty][tx];
      if (tile === '1') return false;  // 벽
      if (tile === '2' && !this.burnedBushes.has(`${tx},${ty}`)) return false;  // 수풀 (불타지 않은)
    }
    return true;
  }

  // addPlayer 오버라이드: 탄창 초기화
  addPlayer(player, ws) {
    super.addPlayer(player, ws);
    const max = SIEGE_CFG.AMMO[player.weapon] || 8;
    this.ammo.set(player.id, { current: max, max, reloadAt: 0 });
  }

  // dealDamage 오버라이드: 전투 타이머 리셋 + revealPos
  dealDamage(attacker, victim, dmg) {
    // attacker가 null일 수 있음 (tower 공격 등)
    if (attacker) {
      super.dealDamage(attacker, victim, dmg);
    } else if (victim) {
      // attacker가 없으면 victim에만 데미지 입히기
      const ARMOR_ABSORPTION = 0.5;  // config에서 가져와야 하지만 기본값 사용
      let toArmor = 0, toHp = dmg;
      if (victim.armor > 0) {
        toArmor = Math.min(victim.armor, dmg * ARMOR_ABSORPTION);
        toHp = dmg - toArmor;
        victim.armor -= toArmor;
      }
      victim.hp -= toHp;
      // hit 이벤트 생성 (tower 공격 피드백용)
      this.events.push({ type:'hit', target:victim.id, damage:dmg, hpDmg:toHp, armorDmg:toArmor });

      if (victim.hp <= 0) {
        victim.alive = false;
        victim.hp = 0;
        victim.deaths++;
        victim.respawnAt = Date.now() + 3000;  // RESPAWN_MS
      }
    }

    const now = Date.now();
    if (victim) this.lastCombatAt.set(victim.id, now);
    if (attacker) this.lastCombatAt.set(attacker.id, now);

    // 피격 시 공격자 위치 노출
    if (attacker && victim) {
      this.events.push({
        type: 'revealPos',
        targetId: attacker.id,
        x: attacker.x,
        y: attacker.y,
        expireTs: now + SIEGE_CFG.BUSH_REVEAL_MS,
      });
    }
  }

  // tryAttack 오버라이드: 탄창 소모
  tryAttack(p, angle) {
    const a = this.ammo.get(p.id);
    if (a && a.current <= 0) return;
    if (a) a.current--;

    super.tryAttack(p, angle);

    if (a && a.current <= 0) {
      a.reloadAt = Date.now() + SIEGE_CFG.AMMO_RELOAD_MS;
    }
  }

  // tickProjectiles 오버라이드: tower/nexus 충돌 처리
  tickProjectiles(dt) {
    super.tickProjectiles(dt);

    // Projectile과 tower/nexus 충돌 확인
    for (const pr of this.projectiles) {
      if (pr.dead) continue;

      // 발사자의 팀 확인
      const owner = this.players.get(pr.ownerId);
      const ownerTeam = owner ? owner.team : null;

      // Tower 충돌 확인
      let hitStructure = false;
      for (const t of this.towers) {
        if (!t.alive) continue;
        // 아군 구조물 보호
        if (ownerTeam === t.team) continue;
        const dist = Math.hypot(pr.x - t.x, pr.y - t.y);
        if (dist < pr.radius + 22) {  // 포탑은 충돌 반경 22 (40×40 렌더링)
          this.dealDamageToTower(t.id, pr.damage);
          pr.dead = true;
          hitStructure = true;
          break;
        }
      }

      // Nexus 충돌 확인
      if (!hitStructure) {
        for (const [team, nx] of Object.entries(this.nexus)) {
          if (!nx.alive) continue;
          // 아군 구조물 보호
          if (ownerTeam === team) continue;
          const dist = Math.hypot(pr.x - nx.x, pr.y - nx.y);
          if (dist < pr.radius + 30) {  // 넥서스는 충돌 반경 30
            this.dealDamageToNexus(team, pr.damage);
            pr.dead = true;
            hitStructure = true;
            break;
          }
        }
      }
    }

    // Dead 투사체 제거
    this.projectiles = this.projectiles.filter(pr => !pr.dead);
  }

  // Tower에 데미지 입히기
  dealDamageToTower(towerId, dmg) {
    const tower = this.towers.find(t => t.id === towerId);
    if (!tower || !tower.alive) return;

    tower.hp = Math.max(0, tower.hp - dmg);
    if (tower.hp <= 0) {
      tower.alive = false;
      this.events.push({ type: 'towerDead', towerId });
    } else {
      this.events.push({ type: 'towerHit', towerId, hp: tower.hp });
    }
  }

  // Nexus에 데미지 입히기
  dealDamageToNexus(team, dmg) {
    const nx = this.nexus[team];
    if (!nx || !nx.alive) return;

    // guard 포탑이 하나라도 살아있으면 완전 무적
    const guardAlive = this.towers.some(
      t => t.team === team && t.tier === 'guard' && t.alive
    );
    if (guardAlive) {
      console.log(`[Nexus] ${team} nexus SHIELDED by guard towers!`);
      this.events.push({ type: 'nexusShielded', team });
      return;
    }

    const oldHp = nx.hp;
    nx.hp = Math.max(0, nx.hp - dmg);
    console.log(`[Nexus] ${team} nexus hit! Damage: ${dmg}, HP: ${oldHp} -> ${nx.hp}`);
    this.events.push({ type: 'nexusHit', team, hp: nx.hp });

    // Check if nexus is destroyed
    if (nx.hp <= 0) {
      console.log(`[Nexus] ${team} nexus DESTROYED!`);
    }
  }

  // fireMelee 오버라이드: 플레이어 + 터렛 + 넥서스 처리
  fireMelee(p, angle, w) {
    super.fireMelee(p, angle, w);  // 먼저 플레이어들에게 데미지

    // 터렛 처리
    const halfArc = w.arc / 2;
    for (const t of this.towers) {
      if (!t.alive) continue;
      // 아군 구조물 보호
      if (p.team === t.team) continue;
      const dx = t.x - p.x, dy = t.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > w.range + 22) continue;  // 포탑은 22px 반지름
      const ta = Math.atan2(dy, dx);
      if (Math.abs(this.angleDiff(angle, ta)) > halfArc) continue;
      this.dealDamageToTower(t.id, w.damage);
    }

    // 넥서스 처리
    for (const [team, nx] of Object.entries(this.nexus)) {
      if (!nx.alive) continue;
      // 아군 구조물 보호
      if (p.team === team) continue;
      const dx = nx.x - p.x, dy = nx.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > w.range + 30) continue;  // 넥서스는 30px 반지름
      const ta = Math.atan2(dy, dx);
      if (Math.abs(this.angleDiff(angle, ta)) > halfArc) continue;
      this.dealDamageToNexus(team, w.damage);
    }
  }

  // angleDiff 헬퍼 함수 (server.js와 동일)
  angleDiff(a1, a2) {
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }

  // Siege 메인 tick 함수
  tick(dt) {
    const tickNow = Date.now();

    // Waiting → Countdown → Playing transition
    if (this.state === 'waiting') {
      if (tickNow >= this.countdownStartAt) {
        this.state = 'countdown';
        this.countdownStartAt = tickNow;
      }
      return;
    }

    if (this.state === 'countdown') {
      const elapsed = tickNow - this.countdownStartAt;
      if (elapsed >= 3000) {
        this.state = 'playing';
        this.startedAt = tickNow;
      } else {
        if (Math.floor(elapsed / 100) !== Math.floor((elapsed - dt * 1000) / 100)) {
          const remaining = Math.ceil((3000 - elapsed) / 1000);
          this.broadcast({ type: 'countdown', remaining });
        }
      }
      return;
    }

    if (this.state !== 'playing') return;

    // Gold auto-accumulation (same as Room)
    const CONFIG = require('../config/gameConfig');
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
      // Burst-fire scheduled shots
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

    // 3) Siege-specific ticks
    this.tickTowers(dt);
    this.tickSiegeRegen(dt);
    this.tickBushRestore();
    this.tickRiverWave();

    // 4) Check win condition
    this.checkSiegeWin();

    // 5) Broadcast Siege state
    const now = Date.now();
    this.broadcast({
      type: 'state',
      mode: 'siege',
      t: now,
      roomState: this.state,
      players: [...this.players.values()].map(p => ({
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        weapon: p.weapon,
        team: p.team,
        characterId: p.characterId,
        x: p.x,
        y: p.y,
        angle: p.angle,
        hp: p.hp,
        armor: p.armor,
        kills: p.kills,
        deaths: p.deaths,
        alive: p.alive,
        lastSeq: p.lastInputSeq,
        respawnIn: p.alive ? 0 : Math.max(0, p.respawnAt - now),
        skillCD: p.skillCD,
        deflectUntil: p.deflectUntil,
        swordDashUntil: p.swordDashUntil,
        hookDashUntil: p.hookDashUntil,
        ammo: (() => {
          const a = this.ammo.get(p.id);
          return a ? { current: a.current, max: a.max } : null;
        })(),
        gold: p.gold || 0,
        equippedItems: p.equippedItems || {},
      })),
      projectiles: this.projectiles.map(pr => ({
        id: pr.id,
        x: pr.x,
        y: pr.y,
        weapon: pr.weapon,
        color: pr.color,
        radius: pr.radius,
      })),
      hooks: this.hooks.map(h => ({
        id: h.id,
        ownerId: h.ownerId,
        x: h.x,
        y: h.y,
        attachedAt: h.attachedAt,
      })),
      doors: [...this.doors.values()].map(d => ({
        tx: d.tx,
        ty: d.ty,
        open: d.open,
      })),
      towers: this.towers.map(t => ({
        id: t.id,
        team: t.team,
        x: t.x,
        y: t.y,
        angle: t.angle,
        hp: t.hp,
        maxHp: t.maxHp,
        alive: t.alive,
      })),
      nexus: {
        BLUE: { x: this.nexus.BLUE.x, y: this.nexus.BLUE.y, hp: this.nexus.BLUE.hp, maxHp: this.nexus.BLUE.maxHp, alive: this.nexus.BLUE.alive },
        RED: { x: this.nexus.RED.x, y: this.nexus.RED.y, hp: this.nexus.RED.hp, maxHp: this.nexus.RED.maxHp, alive: this.nexus.RED.alive },
      },
      events: this.events,
      remainingMs: Math.max(0, SIEGE_CFG.SIEGE_MATCH_MS - (now - this.startedAt)),
    });
    this.events = [];
  }

  // 포탑 AI: 범위 내 적 감지 후 발사
  tickTowers(dt) {
    const now = Date.now();
    for (const t of this.towers) {
      if (!t.alive) continue;

      let target = null, bestD = Infinity;
      let checkedCount = 0;
      let rangeFailCount = 0;
      let losFailCount = 0;

      for (const p of this.players.values()) {
        if (!p.alive || p.team === t.team) continue;
        checkedCount++;

        const d = Math.hypot(p.x - t.x, p.y - t.y);
        if (d > t.range) {
          rangeFailCount++;
          continue;
        }
        if (!this.siegeLineOfSight(t.x, t.y, p.x, p.y)) {
          losFailCount++;
          continue;
        }
        if (d < bestD) { bestD = d; target = p; }
      }

      if (target) {
        const angle = Math.atan2(target.y - t.y, target.x - t.x);
        t.angle = angle;

        if (now - t.lastShotAt >= t.fireRateMs) {
          this.dealDamage(null, target, t.damage);
          t.lastShotAt = now;
          this.events.push({
            type: 'towerShot',
            towerId: t.id,
            x: t.x,
            y: t.y,
            angle,
          });
        }
      } else {
        // Debug: Tower couldn't find target
        if (checkedCount > 0) {
          console.log(`[Tower ${t.id}] No target found. Checked: ${checkedCount}, Range fail: ${rangeFailCount}, LOS fail: ${losFailCount}`);
        }
      }
    }
  }

  // 자동 회복 + 탄창 충전
  tickSiegeRegen(dt) {
    const now = Date.now();
    for (const p of this.players.values()) {
      if (!p.alive) continue;

      // HP 자동 회복
      const lastCombat = this.lastCombatAt.get(p.id) || 0;
      if (now - lastCombat >= SIEGE_CFG.HP_REGEN_DELAY_MS) {
        p.hp = Math.min(p.hpMax, p.hp + SIEGE_CFG.HP_REGEN_PER_SEC * dt);
      }

      // 탄창 자동 충전
      const a = this.ammo.get(p.id);
      if (a && a.current < a.max && now >= a.reloadAt && a.reloadAt > 0) {
        a.current = a.max;
        a.reloadAt = 0;
        this.events.push({ type: 'ammoReload', playerId: p.id });
      }
    }
  }

  // 수풀 복원
  tickBushRestore() {
    const now = Date.now();
    const toDelete = [];
    for (const [key, restoreAt] of this.burnedBushes) {
      if (now >= restoreAt) {
        toDelete.push(key);
        const [tx, ty] = key.split(',').map(Number);
        this.events.push({ type: 'bushRestore', tx, ty });
      }
    }
    toDelete.forEach(k => this.burnedBushes.delete(k));
  }

  // 강 위 물파문
  tickRiverWave() {
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const tx = Math.floor(p.x / TILE_SIZE);
      const ty = Math.floor(p.y / TILE_SIZE);
      if (this.m.map[ty]?.[tx] === '3') {
        this.events.push({ type: 'riverWave', x: p.x, y: p.y, playerId: p.id });
      }
    }
  }

  // 승리 조건 확인
  checkSiegeWin() {
    const now = Date.now();

    // 넥서스 파괴 → 게임 종료
    for (const [team, nx] of Object.entries(this.nexus)) {
      if (nx.hp <= 0 && nx.alive) {
        nx.alive = false;
        const winner = team === 'BLUE' ? 'RED' : 'BLUE';
        this.state = 'ended';
        this.winner = winner;
        this.events.push({ type: 'siegeEnd', winner });
        return;
      }
    }

    // 시간 초과 → 넥서스 HP로 승패 판정
    if (this.state === 'playing' &&
        now - this.startedAt >= SIEGE_CFG.SIEGE_MATCH_MS) {
      const bHp = this.nexus.BLUE.hp;
      const rHp = this.nexus.RED.hp;
      this.winner = bHp > rHp ? 'BLUE' : rHp > bHp ? 'RED' : 'TIE';
      this.state = 'ended';
      this.events.push({ type: 'siegeEnd', winner: this.winner });
    }
  }
}

module.exports = { SiegeRoom };
