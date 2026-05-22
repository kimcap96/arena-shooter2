// Animation Controller
// Manages animation states for entities (characters, effects)

class AnimationController {
  constructor() {
    this.animations = new Map();
  }

  initAnimation(entityId, totalFrames, fps = 10) {
    if (!this.animations.has(entityId)) {
      this.animations.set(entityId, {
        frame: 0,
        lastTick: Date.now(),
        totalFrames,
        fps,
        isPlaying: true,
        playedCount: 0,
      });
    }
  }

  updateFrame(entityId) {
    if (!this.animations.has(entityId)) return 0;
    const anim = this.animations.get(entityId);
    if (!anim.isPlaying) return anim.frame;

    const now = Date.now();
    const frameDuration = 1000 / anim.fps;
    if (now - anim.lastTick >= frameDuration) {
      anim.frame = (anim.frame + 1) % anim.totalFrames;
      if (anim.frame === 0) anim.playedCount += 1;
      anim.lastTick = now;
    }
    return anim.frame;
  }

  getFrame(entityId) {
    const anim = this.animations.get(entityId);
    return anim ? anim.frame : 0;
  }

  getProgress(entityId) {
    const anim = this.animations.get(entityId);
    if (!anim) return 0;
    return anim.frame / anim.totalFrames;
  }

  setSpeed(entityId, speed) {
    const anim = this.animations.get(entityId);
    if (anim) anim.fps *= speed;
  }

  pause(entityId) {
    const anim = this.animations.get(entityId);
    if (anim) anim.isPlaying = false;
  }

  resume(entityId) {
    const anim = this.animations.get(entityId);
    if (anim) anim.isPlaying = true;
  }

  isComplete(entityId) {
    const anim = this.animations.get(entityId);
    if (!anim) return true;
    return anim.playedCount > 0 && anim.frame === 0;
  }

  remove(entityId) {
    this.animations.delete(entityId);
  }

  clear() {
    this.animations.clear();
  }

  getStats() {
    return { activeAnimations: this.animations.size };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AnimationController;
}
