// =============================================================
// siegeConfig.js
// Siege 게임 모드 파라미터 (Single Source of Truth)
// =============================================================

module.exports = {
  // ---------- 매치 규칙 ----------
  SIEGE_MATCH_MS: 300_000,  // 5분

  // ---------- 포탑 시스템 ----------
  TOWER_HP: {
    outer: 600,
    inner: 400,
    guard: 1200,
  },
  TOWER_RANGE: {
    outer: 200,  // px
    inner: 160,
    guard: 220,
  },
  TOWER_DAMAGE: {
    outer: 15,
    inner: 12,
    guard: 30,
  },
  TOWER_FIRE_RATE_MS: {
    outer: 1200,
    inner: 1000,
    guard: 900,
  },

  // ---------- 넥서스 시스템 ----------
  NEXUS_HP: 1000,
  NEXUS_POSITIONS: {
    RED:  { tx: 28, ty: 5  },
    BLUE: { tx: 28, ty: 45 },
  },

  // ---------- 자동 회복 시스템 ----------
  HP_REGEN_DELAY_MS: 4000,     // 4초 비전투 후 회복 시작
  HP_REGEN_PER_SEC: 3,         // 초당 3 HP

  // ---------- 탄창 시스템 ----------
  AMMO: {
    pistol: 999,  // Unlimited (very high value)
    rifle: 999,   // Unlimited (very high value)
    katana: 999,  // Unlimited (very high value)
  },
  AMMO_RELOAD_MS: 2500,        // 탄창 소진 후 재충전 시간

  // ---------- 기믹 ----------
  RIVER_SPEED_MUL: 0.6,        // 강 위 이동속도 배율
  BUSH_REVEAL_MS: 1500,        // 피격 시 공격자 노출 시간
  BUSH_BURN_MS: 15_000,        // 수풀 소각 지속 시간

  // ---------- 포탑 배치 ----------
  TOWERS: [
    // RED 팀 외곽 포탑 (기지 수비)
    { id: 't_r_left',  team: 'RED',  tx: 6,  ty: 7,  tier: 'outer' },
    { id: 't_r_right', team: 'RED',  tx: 53, ty: 7,  tier: 'outer' },
    // RED 팀 내부 포탑 (라인 미드 진입 수비)
    { id: 't_r_mid_l', team: 'RED',  tx: 15, ty: 14, tier: 'inner' },
    { id: 't_r_mid_r', team: 'RED',  tx: 44, ty: 14, tier: 'inner' },
    // BLUE 팀 내부 포탑
    { id: 't_b_mid_l', team: 'BLUE', tx: 15, ty: 45, tier: 'inner' },
    { id: 't_b_mid_r', team: 'BLUE', tx: 44, ty: 45, tier: 'inner' },
    // BLUE 팀 외곽 포탑
    { id: 't_b_left',  team: 'BLUE', tx: 6,  ty: 52, tier: 'outer' },
    { id: 't_b_right', team: 'BLUE', tx: 53, ty: 52, tier: 'outer' },
    // RED 팀 최후의 포탑 (넥서스 방어)
    { id: 't_r_guard_l', team: 'RED',  tx: 24, ty: 8,  tier: 'guard' },
    { id: 't_r_guard_r', team: 'RED',  tx: 32, ty: 8,  tier: 'guard' },
    // BLUE 팀 최후의 포탑 (넥서스 방어)
    { id: 't_b_guard_l', team: 'BLUE', tx: 24, ty: 42, tier: 'guard' },
    { id: 't_b_guard_r', team: 'BLUE', tx: 32, ty: 42, tier: 'guard' },
  ],
};
