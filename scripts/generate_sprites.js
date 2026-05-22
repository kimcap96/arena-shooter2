#!/usr/bin/env node
// =============================================================
// Sprite Generator (Node.js version)
// Converts SVG files to PNG spritesheets using sharp
// =============================================================

const path = require('path');
const fs = require('fs');
const sharp = require('sharp');

const SVG_INPUT_DIR = path.join(__dirname, '..', 'assets', 'svg');
const PNG_OUTPUT_DIR = path.join(__dirname, '..', 'public', 'sprites');

const CHARACTERS = ['cowboy', 'agent', 'samurai'];
const WEAPONS = ['pistol', 'rifle', 'katana'];

const CHAR_SIZE = 32;
const WEAPON_SIZE = 24;

async function svgToPng(inputPath, outputPath, width = 32, height = 32) {
  try {
    await sharp(inputPath, { density: 300 })
      .resize(width, height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(outputPath);
    return true;
  } catch (err) {
    console.error(`  ❌ ${path.basename(inputPath)}: ${err.message}`);
    return false;
  }
}

async function generateCharacterSpritesheet(charName) {
  const charDir = path.join(SVG_INPUT_DIR, 'characters', charName);
  if (!fs.existsSync(charDir)) {
    console.log(`⚠️  ${charName}: directory not found`);
    return false;
  }

  process.stdout.write(`🎨 ${charName}: `);
  const outputDir = path.join(PNG_OUTPUT_DIR, 'characters');
  fs.mkdirSync(outputDir, { recursive: true });

  const allFrames = [];
  const animations = [
    ['idle', 4],
    ['walk', 6],
  ];

  for (const [animName, frameCount] of animations) {
    const animDir = path.join(charDir, animName);
    if (!fs.existsSync(animDir)) {
      console.log(`\n  ⚠️  ${animName} not found`);
      continue;
    }

    for (let frameNum = 1; frameNum <= frameCount; frameNum++) {
      const svgFile = path.join(animDir, `${frameNum.toString().padStart(2, '0')}.svg`);
      const tempPngPath = path.join(outputDir, `_temp_${charName}_${animName}_${frameNum}.png`);

      if (!fs.existsSync(svgFile)) {
        // Create blank frame
        await sharp({
          create: { width: CHAR_SIZE, height: CHAR_SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
        }).png().toFile(tempPngPath);
      } else {
        await svgToPng(svgFile, tempPngPath, CHAR_SIZE, CHAR_SIZE);
      }

      const img = sharp(tempPngPath);
      const meta = await img.metadata();
      allFrames.push({ path: tempPngPath, width: meta.width, height: meta.height });
      process.stdout.write('.');
    }
  }

  if (allFrames.length === 0) {
    console.log('❌ No frames');
    return false;
  }

  // Create spritesheet: 8 columns
  const cols = 8;
  const rows = Math.ceil(allFrames.length / cols);
  const spriteWidth = cols * CHAR_SIZE;
  const spriteHeight = rows * CHAR_SIZE;

  // Create composite
  const composite = await sharp({
    create: { width: spriteWidth, height: spriteHeight, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
  });

  const compositeData = [];
  for (let idx = 0; idx < allFrames.length; idx++) {
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    compositeData.push({
      input: allFrames[idx].path,
      left: col * CHAR_SIZE,
      top: row * CHAR_SIZE,
    });
  }

  const spritesheet = composite.composite(compositeData);
  const outputPath = path.join(outputDir, `${charName}.png`);
  await spritesheet.png().toFile(outputPath);

  console.log(` ✓ (${allFrames.length} frames)`);

  // Cleanup temp files
  for (const frame of allFrames) {
    fs.unlinkSync(frame.path);
  }

  return true;
}

async function generateWeaponSpritesheet(weaponName) {
  const weaponDir = path.join(SVG_INPUT_DIR, 'weapons', weaponName);
  if (!fs.existsSync(weaponDir)) {
    console.log(`⚠️  ${weaponName}: directory not found`);
    return false;
  }

  process.stdout.write(`⚔️  ${weaponName}: `);
  const outputDir = path.join(PNG_OUTPUT_DIR, 'weapons');
  fs.mkdirSync(outputDir, { recursive: true });

  const frames = [];

  // Load 8 action frames
  for (let frameNum = 1; frameNum <= 8; frameNum++) {
    const svgFile = path.join(weaponDir, `${frameNum.toString().padStart(2, '0')}.svg`);
    const tempPngPath = path.join(outputDir, `_temp_${weaponName}_${frameNum}.png`);

    if (!fs.existsSync(svgFile)) {
      // Create blank frame
      await sharp({
        create: { width: WEAPON_SIZE, height: WEAPON_SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
      }).png().toFile(tempPngPath);
    } else {
      await svgToPng(svgFile, tempPngPath, WEAPON_SIZE, WEAPON_SIZE);
    }

    const img = sharp(tempPngPath);
    const meta = await img.metadata();
    frames.push({ path: tempPngPath, width: meta.width, height: meta.height });
    process.stdout.write(`${frameNum} `);
  }

  if (frames.length === 0) {
    console.log('❌');
    return false;
  }

  // Create horizontal spritesheet
  const spriteWidth = WEAPON_SIZE * 8;
  const spriteHeight = WEAPON_SIZE;

  const composite = await sharp({
    create: { width: spriteWidth, height: spriteHeight, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
  });

  const compositeData = frames.map((frame, idx) => ({
    input: frame.path,
    left: idx * WEAPON_SIZE,
    top: 0,
  }));

  const spritesheet = composite.composite(compositeData);
  const outputPath = path.join(outputDir, `${weaponName}.png`);
  await spritesheet.png().toFile(outputPath);

  console.log('✓');

  // Cleanup
  for (const frame of frames) {
    fs.unlinkSync(frame.path);
  }

  return true;
}

async function main() {
  console.log('🚀 Sprite Generator v2.0 (Node.js)');
  console.log(`Input:  ${SVG_INPUT_DIR}`);
  console.log(`Output: ${PNG_OUTPUT_DIR}\n`);

  if (!fs.existsSync(SVG_INPUT_DIR)) {
    console.log(`❌ SVG directory not found: ${SVG_INPUT_DIR}`);
    return 1;
  }

  // Generate characters
  console.log('📦 CHARACTERS');
  for (const char of CHARACTERS) {
    await generateCharacterSpritesheet(char);
  }

  // Generate weapons
  console.log('\n📦 WEAPONS');
  for (const weapon of WEAPONS) {
    await generateWeaponSpritesheet(weapon);
  }

  console.log('\n✅ Sprite generation complete!');
  console.log(`📁 Output: ${PNG_OUTPUT_DIR}`);
  return 0;
}

main().then(code => process.exit(code)).catch(err => {
  console.error('❌ Error:', err.message);
  process.exit(1);
});
