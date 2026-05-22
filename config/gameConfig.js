// =============================================================
// gameConfig.js
// 모든 게임 파라미터의 단일 진실 원천(Single Source of Truth).
// 값을 바꾼 뒤 서버를 재시작(npm start)하면 즉시 반영됩니다.
//
// 단위 규칙
//   - 거리: 픽셀(px)
//   - 속도: 픽셀/초(px/s)
//   - 시간: 밀리초(ms)
//   - 각도: 라디안(rad), 단 BOT 항목은 도(°)
// =============================================================

const WEAPONS = require('./weapons');
const SKILLS = require('./skills');

module.exports = {
  // ---------- 플레이어 ----------
  PLAYER_HP_MAX: 100,        // 최대 체력
  PLAYER_RADIUS: 12,         // 충돌 반지름

  // ---------- Armor ----------
  // 데미지 분배 공식:
  //   armor > 0 일 때: 데미지의 ARMOR_ABSORPTION 만큼 armor가 흡수, 나머지는 HP
  //   armor 가 0 이 되면 모든 데미지가 HP 로 들어감
  //   예) HP100/AR50, 흡수율 0.5 일 때 30 데미지 → AR -15, HP -15
  PLAYER_ARMOR_MAX: 100,
  PLAYER_ARMOR_INITIAL: 50,
  ARMOR_ABSORPTION: 0.5,

  // ---------- 매치 룰 ----------
  KILLS_TO_WIN: 5,           // 매치 종료 킬 수
  MATCH_DURATION_MS: 180_000,// 매치 제한 시간 (3분)
  RESPAWN_MS: 3000,          // 리스폰 대기 시간

  // ---------- HP 물약 ----------
  POTION_COUNT: 6,           // 맵당 동시 존재 물약 수
  POTION_HEAL: 50,           // 회복량
  POTION_RESPAWN_MS: 15_000, // 먹힌 후 재등장 시간
  POTION_PICKUP_R: 18,       // 줍기 판정 반지름

  // ---------- 서버 틱 ----------
  TICK_RATE: 30,             // 초당 시뮬레이션 횟수

  // ---------- 무기 ----------
  // ⚠️  config/weapons.js로 분리됨
  // 새 무기 추가: config/weapons.js + BOT.weaponWeights 수정
  WEAPONS,

  // ---------- 봇 AI 난이도 ----------
  // 값을 크게 = 약해짐, 작게 = 강해짐 (missChance만 반대)
  BOT: {
    reactionMs: 800,         // 시야 확보 후 첫 발사까지 지연
    aimLerpRanged: 0.045,    // 원거리 무기 조준 회전 속도 (0~1)
    aimLerpMelee:  0.13,     // 근접 무기 조준 회전 속도
    aimAcquireDeg: 10,       // 이 각도(°) 이내 조준되어야 발사
    spreadBaseDeg: 7,        // 기본 조준 오차 (근거리)
    spreadMaxDeg:  33,       // 최대 조준 오차 (원거리)
    spreadDistRef: 280,      // 이 거리(px) 이상이면 spreadMaxDeg 적용
    missChance:    0.25,     // 발사 스킵 확률 (0~1)
    // 봇 무기 가중치 (합계 1.0 권장)
    weaponWeights: { pistol: 0.60, katana: 0.25, rifle: 0.15 },
  },

  // ---------- 스킬 ----------
  // ⚠️  config/skills.js로 분리됨
  // 새 스킬 추가: config/skills.js 수정 후 서버 로직 추가 필요
  SKILLS,

  // ---------- 팀 / CTF ----------
  TEAMS: ['BLUE', 'RED'],
  PLAYERS_PER_TEAM: 4,         // 한 팀 최대 인원 (싱글모드는 봇으로 자동 채움)
  FRIENDLY_FIRE: false,        // 같은 팀끼리 데미지 안 입힘
  FLAG_PICKUP_R: 22,           // 깃발 줍기 반경 (플레이어 반지름 + 22)
  FLAG_HOME_TX: 20,            // 깃발 초기 위치 (타일 좌표)
  FLAG_HOME_TY: 15,
  FLAG_RETURN_MS: 15000,       // 떨어진 깃발을 누구도 안 주우면 이 시간 후 홈으로 복귀

  // ---------- 문 (Door) ----------
  // 타일 좌표로 지정. 해당 위치는 맵상 벽('1')이어야 합니다.
  // 처음엔 모두 닫힌 상태로 시작하고, Space 키로 토글됩니다.
  DOORS: [
    { tx: 7,  ty: 2  },   // NW 방 북쪽 입구
    { tx: 20, ty: 3  },   // 중앙-북 방 북쪽 입구
    { tx: 33, ty: 2  },   // NE 방 북쪽 입구
    { tx: 21, ty: 19 },   // 중앙-남 방 북쪽 입구
  ],
  DOOR_INTERACT_R: 48,     // 이 거리 안에서 Space 입력 시 문 토글

  // ---------- 인게임 골드 ----------
  GOLD_TICK_INTERVAL_MS: 2000,  // 2초마다 자동 +1
  GOLD_PER_TICK: 1,
  GOLD_PER_KILL: 30,
  GOLD_PER_ASSIST: 15,
  GOLD_ASSIST_WINDOW_MS: 3000,  // 어시스트 인정 시간(ms)
  GOLD_START: 0,                // 매치 시작 시 초기 골드
  SHOP_SPAWN_RADIUS: 0,         // 0 = 어디서나 구매 가능
};
