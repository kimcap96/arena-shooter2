// =============================================================
// skills.js
// 모든 게임 스킬의 정의 (Single Source of Truth)
// =============================================================

module.exports = {
  // 공통 스킬
  ROLL: {
    id: 'roll',
    name: 'Roll',
    key: 'Space',
    cooldownMs: 3000,
    durationMs: 245,
    speed: 280,
    appliesTo: ['all'], // 모든 캐릭터
  },

  // 권총 스킬
  PISTOL_Q: {
    id: 'pistol-q',
    name: 'Burst Shot',
    key: 'Q',
    weapon: 'pistol',
    cooldownMs: 10000,
    shots: 5,
    damageMul: 1.2,
    requiresServer: true, // 서버에서 x, y, angle 전송 필수
  },
  PISTOL_E: {
    id: 'pistol-e',
    name: 'Kick',
    key: 'E',
    weapon: 'pistol',
    cooldownMs: 10000,
    range: 56,
    knockbackImpulse: 520,
    knockbackMs: 250,
    requiresServer: true,
  },

  // 라이플 스킬
  RIFLE_Q: {
    id: 'rifle-q',
    name: 'Rapid Fire',
    key: 'Q',
    weapon: 'rifle',
    cooldownMs: 10000,
    durationMs: 3000,
    cooldownMul: 0.5,
    spreadDeg: 6,
    requiresServer: true,
  },
  RIFLE_E: {
    id: 'rifle-e',
    name: 'Grapple',
    key: 'E',
    weapon: 'rifle',
    cooldownMs: 15000,
    hookRange: 420,
    hookSpeed: 800,
    dashDelayMs: 500,
    dashMs: 440,
    requiresServer: true,
  },

  // 카타나 스킬
  SWORD_Q: {
    id: 'sword-q',
    name: 'Dash',
    key: 'Q',
    weapon: 'katana',
    cooldownMs: 7000,
    durationMs: 800,
    speed: 800,
    damageReduction: 0.4,
    requiresServer: true,
  },
  SWORD_E: {
    id: 'sword-e',
    name: 'Deflect',
    key: 'E',
    weapon: 'katana',
    cooldownMs: 12000,
    durationMs: 2000,
    arcDeg: 100,
    renderType: 'deflect-aura', // 클라이언트 렌더링 타입
    requiresServer: true,
  },
};
