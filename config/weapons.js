// =============================================================
// weapons.js
// 모든 게임 무기의 정의 (Single Source of Truth)
// =============================================================

module.exports = {
  pistol: {
    id: 'pistol',
    name: 'REVOLVER',
    icon: '🔫',
    type: 'projectile',
    speed: 160,
    damage: 30,
    cooldownMs: 300,
    range: 480,
    bulletSpeed: 900,
    bulletRadius: 4,
    bulletColor: '#ffcc55',
    stars: { speed: 3, damage: 2, range: 3 },
    tag: '밸런스형',
  },
  rifle: {
    id: 'rifle',
    name: 'RIFLE',
    icon: '🎯',
    type: 'projectile',
    speed: 115,
    damage: 15,
    cooldownMs: 700,
    range: 780,
    bulletSpeed: 1400,
    bulletRadius: 3,
    bulletColor: '#fff080',
    stars: { speed: 2, damage: 4, range: 5 },
    tag: '연사 (3-burst)',
    burstCount: 3,
    burstIntervalMs: 80,
  },
  katana: {
    id: 'katana',
    name: 'KATANA',
    icon: '⚔️',
    type: 'melee',
    speed: 180,
    damage: 25,
    cooldownMs: 450,
    range: 62,
    arc: Math.PI / 2,
    stars: { speed: 5, damage: 5, range: 1 },
    tag: '근접 돌격형',
  },
};
