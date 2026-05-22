#!/usr/bin/env node
// =============================================================
// Config Validation Script
// 모든 characters, weapons, sprites 설정이 일관되는지 확인
// 실행: npm run validate
// =============================================================

const { CHARACTERS } = require('../config/characters');
const gameConfig = require('../config/gameConfig');
const { SPRITES } = require('../config/sprites');

let hasError = false;

console.log('\n🔍 게임 설정 검증 시작...\n');

// ========== 1. 캐릭터 검증 ==========
console.log('📋 [1/4] 캐릭터 일관성 확인...');
for (const [charId, charData] of Object.entries(CHARACTERS)) {
  // 1-1. sprites.js에 정의되어 있는지
  if (!SPRITES.characters[charId]) {
    console.error(`  ❌ 캐릭터 '${charId}'가 config/sprites.js에 정의되지 않음`);
    hasError = true;
  }

  // 1-2. baseWeapon이 WEAPONS에 존재하는지
  if (!gameConfig.WEAPONS[charData.baseWeapon]) {
    console.error(`  ❌ 캐릭터 '${charId}'의 baseWeapon '${charData.baseWeapon}'이 WEAPONS에 없음`);
    hasError = true;
  }
}

if (!hasError) {
  console.log(`  ✅ 모든 ${Object.keys(CHARACTERS).length}개 캐릭터가 유효함`);
}

// ========== 2. 스프라이트 검증 ==========
console.log('\n📋 [2/4] 스프라이트 설정 확인...');
for (const [charId, spriteData] of Object.entries(SPRITES.characters)) {
  if (!CHARACTERS[charId]) {
    console.error(`  ❌ sprites.js의 '${charId}'가 characters.js에 정의되지 않음`);
    hasError = true;
  }
}

for (const [weaponId, weaponData] of Object.entries(SPRITES.weapons)) {
  if (!gameConfig.WEAPONS[weaponId]) {
    console.error(`  ❌ sprites.js의 무기 '${weaponId}'가 gameConfig.js에 정의되지 않음`);
    hasError = true;
  }
}

if (!hasError) {
  console.log(`  ✅ 모든 스프라이트 설정이 유효함`);
}

// ========== 3. 무기 검증 ==========
console.log('\n📋 [3/4] 무기 설정 확인...');
for (const [weaponId, weaponData] of Object.entries(gameConfig.WEAPONS)) {
  // 3-1. sprites.js에 정의되어 있는지
  if (!SPRITES.weapons[weaponId]) {
    console.error(`  ❌ 무기 '${weaponId}'가 config/sprites.js에 정의되지 않음`);
    hasError = true;
  }

  // 3-2. BOT.weaponWeights에 포함되어 있는지
  if (!(weaponId in gameConfig.BOT.weaponWeights)) {
    console.error(`  ❌ 무기 '${weaponId}'가 BOT.weaponWeights에 없음`);
    hasError = true;
  }
}

// 3-3. weaponWeights의 합계가 약 1.0인지
const weightSum = Object.values(gameConfig.BOT.weaponWeights).reduce((a, b) => a + b, 0);
if (Math.abs(weightSum - 1.0) > 0.01) {
  console.warn(`  ⚠️  BOT.weaponWeights 합계가 ${weightSum.toFixed(2)}입니다 (약 1.0이어야 함)`);
}

// 3-4. BOT.weaponWeights에 여분의 무기가 있는지
for (const weaponId of Object.keys(gameConfig.BOT.weaponWeights)) {
  if (!gameConfig.WEAPONS[weaponId]) {
    console.error(`  ❌ BOT.weaponWeights의 '${weaponId}'가 WEAPONS에 없음`);
    hasError = true;
  }
}

if (!hasError) {
  console.log(`  ✅ 모든 ${Object.keys(gameConfig.WEAPONS).length}개 무기가 유효함`);
}

// ========== 4. 캐릭터-무기 매칭 검증 ==========
console.log('\n📋 [4/4] 캐릭터-무기 매칭 확인...');
for (const [charId, charData] of Object.entries(CHARACTERS)) {
  const baseWeapon = charData.baseWeapon;
  if (!gameConfig.WEAPONS[baseWeapon]) {
    console.error(`  ❌ 캐릭터 '${charId}'의 baseWeapon '${baseWeapon}'이 WEAPONS에 없음`);
    hasError = true;
  } else {
    console.log(`  ✅ ${charId} → ${baseWeapon}`);
  }
}

// ========== 최종 결과 ==========
console.log('\n' + '='.repeat(50));
if (hasError) {
  console.error('\n❌ 검증 실패! 위의 오류를 수정하세요.\n');
  process.exit(1);
} else {
  console.log('\n✅ 모든 검증을 통과했습니다!\n');
  process.exit(0);
}
