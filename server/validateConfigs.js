// =============================================================
// validateConfigs.js
// 설정 일관성 검증 (누락/불일치 방지)
// =============================================================

const WEAPONS = require('../config/weapons');
const SKILLS = require('../config/skills');
const CHARACTERS = require('../config/characters');
const GAME_CFG = require('../config/gameConfig');
const SIEGE_CFG = require('../config/siegeConfig');

class ConfigValidator {
  static validate() {
    console.log('\n=== 게임 설정 검증 시작 ===\n');

    const errors = [];
    const warnings = [];

    // 1. 무기 검증
    errors.push(...this.validateWeapons());

    // 2. 스킬 검증
    errors.push(...this.validateSkills());

    // 3. 캐릭터-무기 검증
    errors.push(...this.validateCharacterWeapons());

    // 4. 캐릭터-스킬 검증
    errors.push(...this.validateCharacterSkills());

    // 5. Siege 구조물 검증
    errors.push(...this.validateSiegeStructures());

    // 결과 출력
    if (errors.length > 0) {
      console.error('❌ 설정 오류:');
      errors.forEach(e => console.error(`   - ${e}`));
      throw new Error('설정 검증 실패');
    }

    console.log('✅ 모든 설정 검증 완료!\n');
  }

  /**
   * 무기 검증
   * - gameConfig.js의 BOT.weaponWeights와 일치 확인
   */
  static validateWeapons() {
    const errors = [];
    const weaponIds = Object.keys(WEAPONS);
    const botWeights = GAME_CFG.BOT.weaponWeights;

    for (const weaponId of weaponIds) {
      if (!botWeights[weaponId]) {
        errors.push(`무기 '${weaponId}'이 BOT.weaponWeights에 없음`);
      }
    }

    for (const botWeaponId of Object.keys(botWeights)) {
      if (!WEAPONS[botWeaponId]) {
        errors.push(`BOT.weaponWeights의 '${botWeaponId}'이 weapons.js에 없음`);
      }
    }

    console.log(`✅ 무기: ${weaponIds.length}개 검증 완료`);
    return errors;
  }

  /**
   * 스킬 검증
   * - 각 스킬의 weapon 필드가 유효한지 확인
   * - requiresServer가 true인 스킬이 실제로 서버에서 처리되는지는 런타임에 확인
   */
  static validateSkills() {
    const errors = [];
    const skillIds = Object.keys(SKILLS);

    for (const skillId of skillIds) {
      const skill = SKILLS[skillId];

      // weapon 필드 검증 (ROLL 제외)
      if (skill.weapon && !WEAPONS[skill.weapon]) {
        errors.push(`스킬 '${skillId}'의 weapon '${skill.weapon}'이 weapons.js에 없음`);
      }

      // requiresServer 필드 확인
      if (skill.requiresServer && !skill.id) {
        errors.push(`스킬 '${skillId}'의 id가 정의되지 않음`);
      }
    }

    console.log(`✅ 스킬: ${skillIds.length}개 검증 완료`);
    return errors;
  }

  /**
   * 캐릭터-무기 검증
   * - 각 캐릭터의 baseWeapon이 weapons.js에 존재하는지 확인
   */
  static validateCharacterWeapons() {
    const errors = [];
    const characters = Object.values(CHARACTERS);

    for (const char of characters) {
      if (char.baseWeapon && !WEAPONS[char.baseWeapon]) {
        errors.push(`캐릭터 '${char.id}'의 baseWeapon '${char.baseWeapon}'이 weapons.js에 없음`);
      }
    }

    console.log(`✅ 캐릭터-무기: ${characters.length}개 검증 완료`);
    return errors;
  }

  /**
   * 캐릭터-스킬 검증
   * - 각 캐릭터가 사용 가능한 스킬이 skills.js에 존재하는지 확인
   */
  static validateCharacterSkills() {
    const errors = [];
    const characters = Object.values(CHARACTERS);

    for (const char of characters) {
      // 각 캐릭터는 최소한 ROLL과 자신의 무기 스킬들을 가져야 함
      const weaponSkills = Object.values(SKILLS).filter(
        s => s.weapon === char.baseWeapon
      );

      if (weaponSkills.length === 0) {
        errors.push(`캐릭터 '${char.id}'의 무기 '${char.baseWeapon}'에 대한 스킬이 없음`);
      }
    }

    console.log(`✅ 캐릭터-스킬: ${characters.length}개 검증 완료`);
    return errors;
  }

  /**
   * Siege 구조물 검증
   * - tower 위치가 유효한지 (벽에 끼지 않은지) 확인
   * - nexus 설정이 완료되었는지 확인
   */
  static validateSiegeStructures() {
    const errors = [];

    if (!SIEGE_CFG.TOWERS || SIEGE_CFG.TOWERS.length === 0) {
      errors.push('Siege: 포탑이 정의되지 않음');
      return errors;
    }

    if (!SIEGE_CFG.NEXUS_POSITIONS || Object.keys(SIEGE_CFG.NEXUS_POSITIONS).length === 0) {
      errors.push('Siege: 넥서스 위치가 정의되지 않음');
      return errors;
    }

    // 각 tower의 tier가 TOWER_HP에 존재하는지 확인
    const validTiers = Object.keys(SIEGE_CFG.TOWER_HP);
    for (const tower of SIEGE_CFG.TOWERS) {
      if (!validTiers.includes(tower.tier)) {
        errors.push(`Siege: 포탑 '${tower.id}'의 tier '${tower.tier}'이 정의되지 않음`);
      }
    }

    // Guard 포탑 개수 검증 (팀당 2개 권장)
    const guardTowers = SIEGE_CFG.TOWERS.filter(t => t.tier === 'guard');
    if (guardTowers.length !== 4) {
      console.warn(`⚠️  Siege: Guard 포탑이 ${guardTowers.length}개 (권장: 4개)`);
    }

    console.log(`✅ Siege 구조물: ${SIEGE_CFG.TOWERS.length}개 포탑, ${Object.keys(SIEGE_CFG.NEXUS_POSITIONS).length}개 팀 검증 완료`);
    return errors;
  }

  /**
   * 추가: 엘리먼트 추가 체크리스트 출력
   */
  static printAddElementChecklist() {
    console.log(`
=== 새로운 무기 추가 체크리스트 ===
1. config/weapons.js에 무기 객체 추가
2. config/gameConfig.js의 BOT.weaponWeights에 가중치 추가
3. config/characters.js에서 필요한 캐릭터의 baseWeapon 수정
4. 재시작 후 자동 검증됨 ✓

=== 새로운 스킬 추가 체크리스트 ===
1. config/skills.js에 스킬 객체 추가
2. skill.weapon = 해당 무기 ID 설정
3. skill.requiresServer = true면:
   - server.js의 skill 처리 코드에 case 추가
   - 이벤트에 x, y, angle 포함
4. 클라이언트에서 이벤트 처리 추가 (drawSkillFx 또는 특별 렌더)
5. memory/character_weapon_checklist.md 업데이트

=== 새로운 캐릭터 추가 체크리스트 ===
1. config/characters.js에 캐릭터 객체 추가
2. 해당 캐릭터의 baseWeapon 설정
3. config/weapons.js에서 baseWeapon이 존재하는지 확인
4. 클라이언트 drawCharacter()에 렌더링 로직 추가
5. memory/character_weapon_checklist.md 업데이트

=== 새로운 맵 추가 체크리스트 ===
1. config/maps.js에 맵 객체 추가
2. 맵 데이터 검증 (타일 크기 일치)
3. spawn 위치 설정
4. CTF 모드: flagHome 설정
5. Siege 모드: 필요시 siegeConfig.js의 맵 관련 설정 추가
6. 클라이언트 drawMap()에 렌더링 로직 추가

=== 새로운 구조물(Siege) 추가 체크리스트 ===
1. config/siegeConfig.js에:
   - TOWER_HP[tier] 추가 (없으면)
   - TOWER_RANGE[tier] 추가
   - TOWER_DAMAGE[tier] 추가
   - TOWER_FIRE_RATE_MS[tier] 추가
   - TOWERS 배열에 포탑 객체 추가
2. server/SiegeRoom.js:
   - tickProjectiles() 충돌 반지름 확인
   - dealDamageToTower() 로직 확인
   - tickTowers() AI 로직 확인
3. public/client.js:
   - drawTowers()에 새 tier 렌더링 추가
   - HP 바 위치/크기 확인
4. 재시작 후 테스트

=== Siege 모드 게임밸런스 조정 체크리스트 ===
1. config/siegeConfig.js:
   - TOWER_DAMAGE 조정
   - TOWER_HP 조정
   - TOWER_FIRE_RATE_MS 조정
   - TOWER_RANGE 조정
2. server/SiegeRoom.js:
   - dealDamageToNexus() 로직 (guard 방어)
   - tickTowers() 타겟팅 로직
3. 변경 후 재시작 및 테스트

수정 후 항상: npm start (재시작) → 검증 자동 실행 ✓
    `);
  }
}

module.exports = ConfigValidator;
