// =============================================================
// characters.js
// 캐릭터 정의: 비주얼, 크기, 기본 무기, 기본 스탯
// =============================================================

module.exports = {
  CHARACTERS: {
    cowboy: {
      id: 'cowboy',
      name: '서부 카우보이',
      icon: '🤠',
      baseWeapon: 'pistol',
      radius: 10,           // 원래 12에서 감소 (작은 캐릭터)
      color: '#d4a574',     // 갈색 톤
      baseStats: {
        hpMax: 85,          // 기본 가장 낮음
        damage: 1.0,
        attackSpeed: 1.0,
        moveSpeed: 1.0,
      },
      description: '민첩함이 강점. 낮은 체력.',
    },
    commando: {
      id: 'commando',
      name: '특수부대 요원',
      icon: '🎖️',
      baseWeapon: 'rifle',
      radius: 12,           // 기본 사이즈
      color: '#2d5016',     // 군 초록색
      baseStats: {
        hpMax: 100,         // 기본 스탯
        damage: 1.0,
        attackSpeed: 1.0,
        moveSpeed: 1.0,
      },
      description: '균형잡힌 올라운더.',
    },
    samurai: {
      id: 'samurai',
      name: '사무라이',
      icon: '⚔️',
      baseWeapon: 'katana',
      radius: 14,           // 원래 12에서 증가 (큰 캐릭터)
      color: '#8b0000',     // 진한 빨강
      baseStats: {
        hpMax: 120,         // 기본 높음
        damage: 1.0,
        attackSpeed: 1.0,
        moveSpeed: 1.0,
      },
      description: '높은 체력. 느린 이동.',
    },
  },

  // 기본 선택 캐릭터
  DEFAULT_CHARACTER: 'commando',

  // 애니메이션 프레임 수 (각 방향당)
  ANIMATION_FRAMES: 6,
  ANIMATION_FPS: 10,  // 초당 10 프레임 = 각 프레임 100ms

  // 방향 (8 directions + idle)
  DIRECTIONS: {
    idle:  { dx:  0, dy:  0, angle: 0 },
    up:    { dx:  0, dy: -1, angle: -Math.PI / 2 },
    down:  { dx:  0, dy:  1, angle: Math.PI / 2 },
    left:  { dx: -1, dy:  0, angle: Math.PI },
    right: { dx:  1, dy:  0, angle: 0 },
    upLeft:    { dx: -1, dy: -1, angle: -3 * Math.PI / 4 },
    upRight:   { dx:  1, dy: -1, angle: -Math.PI / 4 },
    downLeft:  { dx: -1, dy:  1, angle: 3 * Math.PI / 4 },
    downRight: { dx:  1, dy:  1, angle: Math.PI / 4 },
  },

  // 애니메이션 상태 (idle 또는 moving)
  ANIMATION_STATES: ['idle', 'moving'],
};
