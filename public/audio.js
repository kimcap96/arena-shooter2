// =============================================================
// Web Audio SFX — no external files required.
// Exposes window.GameAudio with:
//   .fire / .hit / .potion / .doorOpen / .doorClose / .skill(kind)
//   .startBGM / .stopBGM / .setMuted / .resume
//
// Call GameAudio.resume() on the first user gesture so browsers
// actually let the audio context play.
// =============================================================
(function () {
  let ctx = null;
  let master = null;
  let bgmGain = null;
  let bgmNodes = [];
  let bgmInterval = null;
  let bgmStep = 0;
  let muted = false;

  function init() {
    if (ctx) return ctx;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
    } catch (e) {
      console.warn('Web Audio unavailable:', e);
    }
    return ctx;
  }

  function tone(freq, dur, type = 'sine', vol = 0.2, freqEnd = null, dest = null) {
    if (muted) return;
    const c = init(); if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (freqEnd != null) o.frequency.exponentialRampToValueAtTime(freqEnd, c.currentTime + dur);
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g).connect(dest || master);
    o.start();
    o.stop(c.currentTime + dur);
  }

  function noise(dur, filterFreq = 2000, vol = 0.3, dest = null, hp = false) {
    if (muted) return;
    const c = init(); if (!c) return;
    const size = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, size, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < size; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / size);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = hp ? 'highpass' : 'lowpass';
    filt.frequency.value = filterFreq;
    const g = c.createGain();
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    src.connect(filt).connect(g).connect(dest || master);
    src.start();
  }

  // ---------- BGM — rhythmic arpeggio with bass + hi-hat ----------
  function startBGM() {
    if (muted) return;
    const c = init(); if (!c) return;
    stopBGM();
    bgmGain = c.createGain();
    bgmGain.gain.value = 0.07;
    bgmGain.connect(master);

    // Low pad backdrop (single soft sine, very quiet)
    const pad = c.createOscillator();
    pad.type = 'sine'; pad.frequency.value = 82.4; // E2
    const padG = c.createGain();
    padG.gain.value = 0.08;
    pad.connect(padG).connect(bgmGain);
    pad.start();
    bgmNodes = [pad];

    // 16-step sequencer pattern (E minor pentatonic-ish), 16ths at ~110 BPM
    // step duration 170ms => bar = 2.72s
    const STEP_MS = 170;
    // arpeggio over E minor: E A B D E G D B (up-down feel)
    const arp = [330, 392, 494, 587, 659, 587, 494, 392,
                 330, 392, 494, 659, 784, 659, 494, 392];
    // accents: bass on 0,4,8,12; snare-like on 4,12; hat on every odd
    bgmStep = 0;
    bgmInterval = setInterval(() => {
      if (muted) return;
      const step = bgmStep++ % 16;
      const t0 = c.currentTime;

      // Bass kick on each beat
      if (step % 4 === 0) {
        const k = c.createOscillator();
        k.type = 'sine';
        k.frequency.setValueAtTime(140, t0);
        k.frequency.exponentialRampToValueAtTime(50, t0 + 0.18);
        const kg = c.createGain();
        kg.gain.value = 0.32;
        kg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
        k.connect(kg).connect(bgmGain);
        k.start(); k.stop(t0 + 0.22);
      }

      // Snare-ish on 4 and 12
      if (step === 4 || step === 12) {
        const sn = c.createBufferSource();
        const dur = 0.13;
        const sz = Math.floor(c.sampleRate * dur);
        const buf = c.createBuffer(1, sz, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < sz; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / sz);
        sn.buffer = buf;
        const hp = c.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 1800;
        const sg = c.createGain();
        sg.gain.value = 0.14;
        sg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        sn.connect(hp).connect(sg).connect(bgmGain);
        sn.start();
      }

      // Hi-hat on every odd 16th
      if (step % 2 === 1) {
        const hh = c.createBufferSource();
        const dur = 0.04;
        const sz = Math.floor(c.sampleRate * dur);
        const buf = c.createBuffer(1, sz, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < sz; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / sz);
        hh.buffer = buf;
        const hp = c.createBiquadFilter();
        hp.type = 'highpass'; hp.frequency.value = 7000;
        const hg = c.createGain();
        hg.gain.value = 0.07;
        hg.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        hh.connect(hp).connect(hg).connect(bgmGain);
        hh.start();
      }

      // Arpeggio lead
      const lead = c.createOscillator();
      lead.type = 'square';
      lead.frequency.value = arp[step];
      const lg = c.createGain();
      lg.gain.value = 0.05;
      lg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
      // Slight low-pass for warmth
      const lpf = c.createBiquadFilter();
      lpf.type = 'lowpass'; lpf.frequency.value = 1800;
      lead.connect(lpf).connect(lg).connect(bgmGain);
      lead.start(); lead.stop(t0 + 0.18);
    }, STEP_MS);
  }

  function stopBGM() {
    if (bgmInterval) { clearInterval(bgmInterval); bgmInterval = null; }
    for (const n of bgmNodes) { try { n.stop(); } catch {} }
    bgmNodes = [];
  }

  // ---------- Skill SFX ----------
  function skill(kind) {
    if (muted) return;
    switch (kind) {
      case 'roll':
        // quick whoosh
        noise(0.18, 1800, 0.28);
        tone(220, 0.12, 'triangle', 0.10, 110);
        break;
      case 'pistol-q': // power-up ladder
        tone(440, 0.06, 'square', 0.16);
        setTimeout(() => tone(660, 0.07, 'square', 0.18), 55);
        setTimeout(() => tone(880, 0.10, 'square', 0.20), 120);
        break;
      case 'pistol-e': // heavy kick thud
        tone(80, 0.20, 'sine', 0.38, 40);
        noise(0.16, 700, 0.42);
        break;
      case 'rifle-q': // bolt-cock / charge
        tone(900, 0.04, 'square', 0.16);
        setTimeout(() => tone(700, 0.05, 'square', 0.16), 45);
        setTimeout(() => tone(420, 0.10, 'square', 0.20, 180), 110);
        break;
      case 'rifle-e': // chain throw / metallic
        tone(320, 0.35, 'sawtooth', 0.18, 110);
        noise(0.25, 1600, 0.20, null, true);
        break;
      case 'sword-q': // dash whoosh
        noise(0.20, 2400, 0.32);
        tone(800, 0.13, 'sawtooth', 0.20, 1600);
        break;
      case 'sword-e': // shield activation (electric chord)
        tone(220, 0.32, 'square', 0.16);
        tone(440, 0.32, 'square', 0.10);
        tone(660, 0.32, 'square', 0.07);
        break;
      case 'deflect': // metallic ping
        tone(1320, 0.10, 'square', 0.20, 2640);
        tone(660, 0.10, 'square', 0.13, 1320);
        break;
    }
  }

  window.GameAudio = {
    resume() {
      const c = init();
      if (c && c.state === 'suspended') c.resume();
    },
    setMuted(m) { muted = m; if (m) stopBGM(); },
    startBGM, stopBGM,
    skill,

    fire(weapon) {
      if (weapon === 'rifle') { noise(0.10, 6000, 0.36); tone(260, 0.06, 'square', 0.12, 80); }
      else if (weapon === 'sword') { tone(900, 0.12, 'sawtooth', 0.18, 1400); noise(0.05, 5000, 0.16); }
      else                         { noise(0.07, 4000, 0.30); tone(380, 0.05, 'square', 0.10, 100); }
    },
    hit() { tone(140, 0.08, 'square', 0.25, 60); noise(0.08, 1200, 0.22); },
    potion() {
      tone(523, 0.07, 'sine', 0.22);
      setTimeout(() => tone(659, 0.07, 'sine', 0.22), 60);
      setTimeout(() => tone(784, 0.12, 'sine', 0.22), 120);
    },
    doorOpen() {
      tone(220, 0.18, 'sawtooth', 0.13, 360);
      noise(0.18, 2500, 0.18);
    },
    doorClose() {
      tone(180, 0.10, 'triangle', 0.20, 90);
      noise(0.05, 800, 0.22);
    },
  };
})();
