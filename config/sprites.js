// =============================================================
// Sprite Data Structure for Pixel Art Rendering
// Updated with actual asset data from SVG conversion
// Characters: cowboy, agent, samurai
// Weapons: pistol, rifle, katana
// =============================================================

const DIRECTIONS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

const SPRITES = {
  // ========== CHARACTERS ==========
  // Structure: idle (4 frames) + walk (6 frames) = 10 frames total per character
  // Spritesheet layout: 8 columns × 2 rows (10 frames arranged in grid)
  characters: {
    cowboy: {
      spriteSheet: '/sprites/characters/cowboy.png',
      frameWidth: 32,
      frameHeight: 32,
      totalFrames: 10,

      // Idle animation: frames 0-3
      idle: {
        startFrame: 0,
        frameCount: 4,
        fps: 10,
      },

      // Walk animation: frames 4-9
      walk: {
        startFrame: 4,
        frameCount: 6,
        fps: 10,
      },

      metadata: {
        displayName: '🤠 카우보이',
        color: '#c49a6c',
        radius: 10,
        shadowSize: 0.8,
      },
    },

    commando: {
      spriteSheet: '/sprites/characters/agent.png',
      frameWidth: 32,
      frameHeight: 32,
      totalFrames: 10,

      idle: {
        startFrame: 0,
        frameCount: 4,
        fps: 10,
      },

      walk: {
        startFrame: 4,
        frameCount: 6,
        fps: 10,
      },

      metadata: {
        displayName: '🎖️ 특수부대 요원',
        color: '#2d5016',
        radius: 12,
        shadowSize: 0.9,
      },
    },

    samurai: {
      spriteSheet: '/sprites/characters/samurai.png',
      frameWidth: 32,
      frameHeight: 32,
      totalFrames: 10,

      idle: {
        startFrame: 0,
        frameCount: 4,
        fps: 10,
      },

      walk: {
        startFrame: 4,
        frameCount: 6,
        fps: 10,
      },

      metadata: {
        displayName: '⚔️ 사무라이',
        color: '#111111',
        radius: 14,
        shadowSize: 1.0,
      },
    },
  },

  // ========== WEAPONS ==========
  // Each weapon has 8 action frames for animation sequences
  // Pistol: idle→fire→recoil recovery (8 frames)
  // Rifle: idle→fire→recoil recovery (8 frames)
  // Katana: idle→backswing→slash→followthrough (8 frames)
  weapons: {
    pistol: {
      spriteSheet: '/sprites/weapons/pistol.png',
      frameWidth: 24,
      frameHeight: 24,
      totalFrames: 8,

      // Action sequence
      actions: {
        idle: { startFrame: 0, frameCount: 1, fps: 1 },
        fire: { startFrame: 1, frameCount: 1, fps: 1 },
        recoil: { startFrame: 2, frameCount: 6, fps: 15 },
      },

      metadata: {
        displayName: '🔫 피스톨',
        scale: 0.8,
        type: 'projectile',
      },
    },

    rifle: {
      spriteSheet: '/sprites/weapons/rifle.png',
      frameWidth: 24,
      frameHeight: 24,
      totalFrames: 8,

      actions: {
        idle: { startFrame: 0, frameCount: 1, fps: 1 },
        fire: { startFrame: 1, frameCount: 1, fps: 1 },
        recoil: { startFrame: 2, frameCount: 6, fps: 12 },
      },

      metadata: {
        displayName: '💂 돌격소총',
        scale: 1.0,
        type: 'projectile',
      },
    },

    katana: {
      spriteSheet: '/sprites/weapons/katana.png',
      frameWidth: 24,
      frameHeight: 24,
      totalFrames: 8,

      actions: {
        idle: { startFrame: 0, frameCount: 1, fps: 1 },
        backswing: { startFrame: 1, frameCount: 1, fps: 1 },
        slash: { startFrame: 2, frameCount: 3, fps: 15 },
        followthrough: { startFrame: 5, frameCount: 3, fps: 12 },
      },

      metadata: {
        displayName: '⚔️ 카타나',
        scale: 1.1,
        type: 'melee',
      },
    },
  },

  // ========== EFFECTS ==========
  effects: {
    muzzleFlash: {
      spriteSheet: '/sprites/effects/muzzle_flash.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: { startFrame: 0, frameCount: 3, fps: 20 },
    },

    bloodSplat: {
      spriteSheet: '/sprites/effects/blood_splat.png',
      frameWidth: 32,
      frameHeight: 32,
      frames: { startFrame: 0, frameCount: 5, fps: 12 },
    },

    explosion: {
      spriteSheet: '/sprites/effects/explosion.png',
      frameWidth: 48,
      frameHeight: 48,
      frames: { startFrame: 0, frameCount: 8, fps: 15 },
    },
  },

  // ========== SKINS ==========
  skins: {
    // Character skins (future)
    skin_cowboy_red: {
      spriteSheet: '/sprites/skins/cowboy_red.png',
      baseCharacter: 'cowboy',
    },

    skin_agent_tactical: {
      spriteSheet: '/sprites/skins/agent_tactical.png',
      baseCharacter: 'agent',
    },

    skin_samurai_demon: {
      spriteSheet: '/sprites/skins/samurai_demon.png',
      baseCharacter: 'samurai',
    },

    // Weapon skins (future)
    skin_rifle_gold: {
      spriteSheet: '/sprites/skins/rifle_gold.png',
      baseWeapon: 'rifle',
    },

    skin_katana_sacred: {
      spriteSheet: '/sprites/skins/katana_sacred.png',
      baseWeapon: 'katana',
    },
  },
};

module.exports = { SPRITES, DIRECTIONS };
