// =============================================================
// Pixel Art Rendering Engine
// Abstracts sprite-based rendering from game logic.
// Supports: Characters, weapons, effects, UI
// Future: Replace canvas circle rendering with sprite rendering
// =============================================================

class Renderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    this.spriteSheets = {}; // Cache loaded images
    this.animationFrames = {}; // Track current frame per entity
  }

  // ========== Asset Loading ==========
  async loadSpriteSheet(key, path) {
    if (this.spriteSheets[key]) return this.spriteSheets[key];

    return new Promise((resolve, reject) => {
      const img = new Image();
      img.src = path;
      img.onload = () => {
        this.spriteSheets[key] = img;
        console.log(`[Renderer] Loaded sprite sheet: ${key}`);
        resolve(img);
      };
      img.onerror = () => {
        console.error(`[Renderer] Failed to load sprite sheet: ${path}`);
        reject(new Error(`Failed to load ${path}`));
      };
    });
  }

  async preloadCharacterSprites() {
    const characters = this.sprites.characters || {};
    const promises = [];

    for (const [charId, charData] of Object.entries(characters)) {
      promises.push(
        this.loadSpriteSheet(`char_${charId}`, charData.spriteSheet)
          .catch(() => console.warn(`[Renderer] Missing sprite: ${charData.spriteSheet}`))
      );
    }

    await Promise.all(promises);
  }

  async preloadWeaponSprites() {
    const weapons = this.sprites.weapons || {};
    const promises = [];

    for (const [weaponId, weaponData] of Object.entries(weapons)) {
      promises.push(
        this.loadSpriteSheet(`weapon_${weaponId}`, weaponData.spriteSheet)
          .catch(() => console.warn(`[Renderer] Missing weapon sprite: ${weaponData.spriteSheet}`))
      );
    }

    await Promise.all(promises);
  }

  // ========== Character Rendering ==========
  // Renders ONLY the character (body, animations)
  // Weapon is rendered separately via drawWeapon()
  drawCharacter(x, y, character, direction, isMoving, team, playerName, isMe, playerId, angle = 0) {
    const charData = this.sprites.characters[character];
    if (!charData) {
      // Fallback: draw circle
      this._drawCircleFallback(x, y, 12, character, team);
      return;
    }

    const sheetKey = `char_${character}`;
    const img = this.spriteSheets[sheetKey];

    // Pick animation: idle or walk (both are in the single composite spritesheet)
    const anim = isMoving ? charData.walk : charData.idle;
    if (!anim) return;

    // Get current frame for this entity (use playerId for consistent tracking)
    const entityKey = `${playerId || character}`;
    if (!this.animationFrames[entityKey]) {
      this.animationFrames[entityKey] = { frame: 0, lastTick: 0 };
    }
    const animState = this.animationFrames[entityKey];

    // Update frame based on FPS
    const frameDuration = 1000 / anim.fps;
    const now = Date.now();
    if (now - animState.lastTick >= frameDuration) {
      animState.frame = (animState.frame + 1) % anim.frameCount;
      animState.lastTick = now;
    }

    const frameIndex = anim.startFrame + animState.frame;
    // Use 8 columns for character spritesheets (from generate_sprites.js)
    const cols = 8;
    const col = frameIndex % cols;
    const row = Math.floor(frameIndex / cols);
    const sx = col * charData.frameWidth;
    const sy = row * charData.frameHeight;

    // Draw sprite with rotation
    if (img) {
      this.ctx.save();
      this.ctx.translate(x, y);
      this.ctx.rotate(angle);
      this.ctx.drawImage(
        img,
        sx, sy, charData.frameWidth, charData.frameHeight,
        -charData.frameWidth / 2, -charData.frameHeight / 2,
        charData.frameWidth, charData.frameHeight
      );
      this.ctx.restore();
    } else {
      // Fallback while asset is loading
      this._drawCircleFallback(x, y, charData.radius || 12, character, team);
    }

    // Draw team border
    this._drawTeamBorder(x, y, charData.radius || 12, team, isMe);

    // Draw player name
    if (playerName) {
      this._drawPlayerName(x, y, playerName, team, isMe);
    }
  }

  // ========== Weapon Rendering ==========
  drawWeapon(x, y, weapon, angle) {
    const weaponData = this.sprites.weapons[weapon];
    if (!weaponData) return;

    const sheetKey = `weapon_${weapon}`;
    const img = this.spriteSheets[sheetKey];

    // Get sprite for this angle direction
    const directions = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
    const dirIndex = Math.round((angle / (2 * Math.PI)) * 8) % 8;
    const direction = directions[dirIndex];
    const frameIndex = weaponData.frames[direction] || 0;

    if (img) {
      // Simplified: assume each direction is a frame
      const frameWidth = img.width / 8;
      const frameHeight = img.height;

      this.ctx.save();
      this.ctx.translate(x, y);
      this.ctx.rotate(angle);

      this.ctx.drawImage(
        img,
        frameIndex * frameWidth, 0, frameWidth, frameHeight,
        -frameWidth / 2, -frameHeight / 2, frameWidth, frameHeight
      );

      this.ctx.restore();
    }
  }

  // ========== Effect Rendering ==========
  drawEffect(x, y, effectType, progress) {
    const effectData = this.sprites.effects[effectType];
    if (!effectData) return;

    const sheetKey = `effect_${effectType}`;
    const img = this.spriteSheets[sheetKey];

    if (!img) return;

    const frameIndex = Math.floor(progress * effectData.frames.frameCount);
    if (frameIndex >= effectData.frames.frameCount) return; // Animation complete

    const frameWidth = effectData.frameWidth;
    const frameHeight = effectData.frameHeight;
    const sx = frameIndex * frameWidth;

    this.ctx.drawImage(
      img,
      sx, 0, frameWidth, frameHeight,
      x - frameWidth / 2, y - frameHeight / 2, frameWidth, frameHeight
    );
  }

  // ========== UI Rendering ==========
  drawHealthBar(x, y, currentHp, maxHp, width = 30) {
    const barHeight = 4;
    const barY = y - 20;

    // Background (dark red)
    this.ctx.fillStyle = '#331111';
    this.ctx.fillRect(x - width / 2, barY, width, barHeight);

    // Health (green)
    const healthWidth = (currentHp / maxHp) * width;
    this.ctx.fillStyle = currentHp > maxHp * 0.3 ? '#22dd22' : '#dd2222';
    this.ctx.fillRect(x - width / 2, barY, healthWidth, barHeight);

    // Border
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.lineWidth = 1;
    this.ctx.strokeRect(x - width / 2, barY, width, barHeight);
  }

  // ========== Fallback Rendering (for testing without assets) ==========
  _drawCircleFallback(x, y, radius, character, team) {
    const characterData = this.sprites.characters[character];
    const color = characterData ? characterData.metadata.color : '#888888';

    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();

    // Team tint overlay (subtle)
    if (team === 'BLUE') {
      this.ctx.fillStyle = 'rgba(100, 150, 255, 0.15)';
    } else if (team === 'RED') {
      this.ctx.fillStyle = 'rgba(255, 100, 100, 0.15)';
    }
    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.fill();
  }

  _drawTeamBorder(x, y, radius, team, isMe) {
    const borderWidth = 2;
    this.ctx.lineWidth = borderWidth;

    if (isMe) {
      this.ctx.strokeStyle = '#ffffff';
      this.ctx.setLineDash([]);
    } else if (team === 'BLUE') {
      this.ctx.strokeStyle = '#4488ff';
      this.ctx.setLineDash([3, 3]);
    } else if (team === 'RED') {
      this.ctx.strokeStyle = '#ff4444';
      this.ctx.setLineDash([3, 3]);
    }

    this.ctx.beginPath();
    this.ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.ctx.stroke();
    this.ctx.setLineDash([]);
  }

  _drawPlayerName(x, y, name, team, isMe) {
    this.ctx.font = 'bold 12px Arial';
    this.ctx.textAlign = 'center';

    // Name color based on team
    if (isMe) {
      this.ctx.fillStyle = '#ffffff';
    } else if (team === 'BLUE') {
      this.ctx.fillStyle = '#4488ff';
    } else if (team === 'RED') {
      this.ctx.fillStyle = '#ff4444';
    }

    // Shadow for readability
    this.ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    this.ctx.shadowBlur = 3;
    this.ctx.fillText(name, x, y + 22);
    this.ctx.shadowColor = 'transparent';
  }

  // ========== Utility ==========
  clearScreen() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  drawBackground(colorTheme) {
    this.ctx.fillStyle = colorTheme.floor || '#1a1a2e';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  // Clean up old animation frames cache
  cleanupAnimationCache() {
    if (Object.keys(this.animationFrames).length > 100) {
      this.animationFrames = {};
    }
  }
}

// Export for use in client.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Renderer;
}
