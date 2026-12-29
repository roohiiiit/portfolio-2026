(() => {
  if (window.__rfernzAudioLoaded) return;
  window.__rfernzAudioLoaded = true;

  const STORAGE_KEY = 'rfernz:music';
  const STATE_KEY = 'rfernz:music-state';

  // Nocturnal lo-fi Rhodes & felt-piano 4-bar progression (74 BPM, 16th-note grid = 202.7ms)
  const STEP_SEC = 60 / 74 / 4;
  const STEPS_PER_BAR = 16;
  const TOTAL_STEPS = STEPS_PER_BAR * 4;

  // 4-bar chord & bass progression: Dmaj9 -> Bm9 -> Gmaj7 -> A13sus4
  const BARS = [
    {
      // Bar 1: Dmaj9
      bass: 73.42, // D2
      chord: [146.83, 220.0, 277.18, 329.63, 369.99],
      melody: {
        0: 554.37,  // C#5
        3: 587.33,  // D5
        6: 659.25,  // E5
        10: 739.99, // F#5
        13: 659.25  // E5
      }
    },
    {
      // Bar 2: Bm9
      bass: 61.74, // B1
      chord: [123.47, 185.0, 220.0, 277.18, 293.66],
      melody: {
        0: 587.33,  // D5
        4: 554.37,  // C#5
        8: 440.0,   // A4
        12: 493.88  // B4
      }
    },
    {
      // Bar 3: Gmaj7
      bass: 98.0, // G2
      chord: [146.83, 185.0, 246.94, 293.66, 369.99],
      melody: {
        0: 493.88,  // B4
        3: 554.37,  // C#5
        6: 587.33,  // D5
        10: 659.25, // E5
        14: 587.33  // D5
      }
    },
    {
      // Bar 4: A13sus4 -> A9
      bass: 110.0, // A2
      chord: [110.0, 164.81, 196.0, 246.94, 277.18],
      melody: {
        0: 554.37,  // C#5
        4: 493.88,  // B4
        7: 440.0,   // A4
        11: 493.88, // B4
        14: 554.37  // C#5
      }
    }
  ];

  // D major pentatonic scale for Journey checkpoints & hero text entrance
  const JOURNEY_NOTES = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1479.98];

  let ctx = null;
  let musicGain = null;
  let sfxGain = null;
  let dryBus = null;
  let wetBus = null;
  let noiseBuffer = null;
  let sfxNoiseBuffer = null;
  let noiseSource = null;
  let schedulerTimer = null;
  let nextStepTime = 0;
  let currentStep = 0;
  let isPlaying = false;
  let resumeListener = null;

  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lastSfxAt = {
    click: 0,
    hover: 0,
    text: 0,
    journey: 0,
    pop: 0,
    card: 0,
    whoosh: 0,
    storyPhoto: 0
  };

  function canTriggerSfx(key, cooldownMs) {
    const nowMs = performance.now();
    if (nowMs - (lastSfxAt[key] || 0) < cooldownMs) return false;
    lastSfxAt[key] = nowMs;
    return true;
  }

  function injectStyles() {
    if (document.getElementById('ambient-audio-styles')) return;
    const style = document.createElement('style');
    style.id = 'ambient-audio-styles';
    style.textContent = `
      .sound-bars {
        width: 14px;
        height: 14px;
        display: inline-flex;
        align-items: flex-end;
        justify-content: space-between;
        padding: 2px 1px;
        flex-shrink: 0;
      }

      .sound-bar {
        width: 2px;
        height: 4px;
        border-radius: 1px;
        background: currentColor;
        transform-origin: bottom center;
        transition: height 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease;
        opacity: 0.78;
      }

      .sound-bar:nth-child(2) {
        height: 8px;
      }

      .sound-bar:nth-child(3) {
        height: 5px;
      }

      .nav-btn.is-playing .sound-bar {
        opacity: 1;
        animation: rfernzSoundBar 1.15s ease-in-out infinite;
      }

      .nav-btn.is-playing .sound-bar:nth-child(1) {
        height: 10px;
        animation-delay: 0s;
      }

      .nav-btn.is-playing .sound-bar:nth-child(2) {
        height: 11px;
        animation-delay: 0.24s;
      }

      .nav-btn.is-playing .sound-bar:nth-child(3) {
        height: 9px;
        animation-delay: 0.48s;
      }

      @keyframes rfernzSoundBar {
        0%, 100% {
          transform: scaleY(0.38);
        }
        50% {
          transform: scaleY(1);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .nav-btn.is-playing .sound-bar {
          animation: none;
          transform: none;
        }
      }

      /* Shared curtain transitions across soft-navigated pages */
      #page-curtain.is-entering {
        display: grid;
      }

      #page-curtain.is-leaving {
        transition:
          transform 0.72s cubic-bezier(0.77, 0, 0.175, 1),
          border-bottom-left-radius 0.72s cubic-bezier(0.77, 0, 0.175, 1),
          border-bottom-right-radius 0.72s cubic-bezier(0.77, 0, 0.175, 1);
        transform: translate3d(0, -108%, 0);
        border-bottom-left-radius: 50% 18vh;
        border-bottom-right-radius: 50% 18vh;
      }

      #page-curtain .page-curtain__word {
        transition: opacity 0.32s ease, transform 0.38s ease;
      }

      #page-curtain.is-leaving .page-curtain__word {
        opacity: 0;
        transform: translateY(-18px);
      }

      #page-curtain.is-exiting {
        display: grid;
        transform: translate3d(0, 108%, 0);
        border-top-left-radius: 50% 18vh;
        border-top-right-radius: 50% 18vh;
        border-bottom-left-radius: 0;
        border-bottom-right-radius: 0;
      }

      #page-curtain.is-exiting .page-curtain__word {
        opacity: 0;
        transform: translateY(14px);
        transition: opacity 0.28s ease 0.18s, transform 0.32s ease 0.18s;
      }

      #page-curtain.is-exiting.is-covering {
        transition:
          transform 0.54s cubic-bezier(0.77, 0, 0.175, 1),
          border-top-left-radius 0.54s cubic-bezier(0.77, 0, 0.175, 1),
          border-top-right-radius 0.54s cubic-bezier(0.77, 0, 0.175, 1);
        transform: translate3d(0, 0, 0);
        border-top-left-radius: 0;
        border-top-right-radius: 0;
      }

      #page-curtain.is-exiting.is-covering .page-curtain__word {
        opacity: 1;
        transform: translateY(0);
      }
    `;
    document.head.appendChild(style);
  }

  function buildNoiseBuffer(audioCtx) {
    const length = audioCtx.sampleRate * 3;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const crackle = Math.random() < 0.0007 ? (Math.random() - 0.5) * 0.35 : 0;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.065 + crackle;
    }
    return buffer;
  }

  // Full-level white/pink transient buffer for crisp clicks and paper brushes
  function buildSfxNoiseBuffer(audioCtx) {
    const length = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let prev = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      prev = prev * 0.35 + white * 0.65;
      data[i] = prev;
    }
    return buffer;
  }

  function ensureAudioGraph() {
    if (ctx) return ctx;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    ctx = new AudioCtx();
    noiseBuffer = buildNoiseBuffer(ctx);
    sfxNoiseBuffer = buildSfxNoiseBuffer(ctx);

    // Background music bus (kept warm & clear at 0.52)
    musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    // Tactile UI & motion SFX bus (sits cleanly above music without clipping)
    sfxGain = ctx.createGain();
    sfxGain.gain.setValueAtTime(0.88, ctx.currentTime);

    const sfxCompressor = ctx.createDynamicsCompressor();
    sfxCompressor.threshold.setValueAtTime(-10, ctx.currentTime);
    sfxCompressor.knee.setValueAtTime(10, ctx.currentTime);
    sfxCompressor.ratio.setValueAtTime(4, ctx.currentTime);
    sfxGain.connect(sfxCompressor);
    sfxCompressor.connect(ctx.destination);

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.setValueAtTime(3400, ctx.currentTime);
    masterFilter.Q.setValueAtTime(0.45, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.knee.setValueAtTime(16, ctx.currentTime);
    compressor.ratio.setValueAtTime(3, ctx.currentTime);
    compressor.attack.setValueAtTime(0.025, ctx.currentTime);
    compressor.release.setValueAtTime(0.28, ctx.currentTime);

    dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.9, ctx.currentTime);

    wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.42, ctx.currentTime);

    // Stereo tape echo
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.setValueAtTime(STEP_SEC * 1.5, ctx.currentTime);
    delayR.delayTime.setValueAtTime(STEP_SEC * 2.5, ctx.currentTime);

    const fbFilterL = ctx.createBiquadFilter();
    const fbFilterR = ctx.createBiquadFilter();
    fbFilterL.type = 'lowpass';
    fbFilterR.type = 'lowpass';
    fbFilterL.frequency.setValueAtTime(1550, ctx.currentTime);
    fbFilterR.frequency.setValueAtTime(1350, ctx.currentTime);

    const fbGainL = ctx.createGain();
    const fbGainR = ctx.createGain();
    fbGainL.gain.setValueAtTime(0.32, ctx.currentTime);
    fbGainR.gain.setValueAtTime(0.28, ctx.currentTime);

    const merger = ctx.createChannelMerger(2);

    wetBus.connect(delayL);
    wetBus.connect(delayR);

    delayL.connect(fbFilterL);
    fbFilterL.connect(fbGainL);
    fbGainL.connect(delayR);

    delayR.connect(fbFilterR);
    fbFilterR.connect(fbGainR);
    fbGainR.connect(delayL);

    delayL.connect(merger, 0, 0);
    delayR.connect(merger, 0, 1);

    dryBus.connect(compressor);
    merger.connect(compressor);
    compressor.connect(masterFilter);
    masterFilter.connect(musicGain);
    musicGain.connect(ctx.destination);

    // Subtle warm vinyl / tape room texture
    noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const noiseHp = ctx.createBiquadFilter();
    noiseHp.type = 'highpass';
    noiseHp.frequency.setValueAtTime(220, ctx.currentTime);

    const noiseLp = ctx.createBiquadFilter();
    noiseLp.type = 'lowpass';
    noiseLp.frequency.setValueAtTime(1250, ctx.currentTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.018, ctx.currentTime);

    noiseSource.connect(noiseHp);
    noiseHp.connect(noiseLp);
    noiseLp.connect(noiseGain);
    noiseGain.connect(masterFilter);
    noiseSource.start();

    return ctx;
  }

  function unlockForSfx() {
    const audioCtx = ensureAudioGraph();
    if (!audioCtx) return null;
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  // ── Tactile UI & Motion SFX Synthesizers ─────────────────────────────────

  // Crisp mechanical keycap / tactile switch click
  function playClickSfx(variant = 'default') {
    if (!canTriggerSfx('click', 45)) return;
    const audioCtx = unlockForSfx();
    if (!audioCtx) return;

    const t = audioCtx.currentTime;
    const isPrimary = variant === 'primary';
    const isToggle = variant === 'toggle';

    // 1. Woody mechanical switch body thud
    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = isToggle ? 'triangle' : 'sine';
    const fStart = isPrimary ? 260 : isToggle ? 480 : 340;
    const fEnd = isPrimary ? 95 : isToggle ? 200 : 125;
    osc.frequency.setValueAtTime(fStart, t);
    osc.frequency.exponentialRampToValueAtTime(fEnd, t + 0.036);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(isPrimary ? 0.58 : isToggle ? 0.48 : 0.44, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.044);

    osc.connect(env);
    env.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.05);

    // 2. Crisp mechanical snap transient (full-level noise burst)
    if (sfxNoiseBuffer) {
      const snap = audioCtx.createBufferSource();
      snap.buffer = sfxNoiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isPrimary ? 1900 : 2400, t);
      bp.Q.setValueAtTime(1.5, t);

      const snapEnv = audioCtx.createGain();
      snapEnv.gain.setValueAtTime(0.0001, t);
      snapEnv.gain.linearRampToValueAtTime(isPrimary ? 0.62 : 0.5, t + 0.0015);
      snapEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);

      snap.connect(bp);
      bp.connect(snapEnv);
      snapEnv.connect(sfxGain);
      snap.start(t, Math.random() * 1.2, 0.028);
    }
  }

  // Soft audible hover micro-tick for buttons, tags, and project rows
  function playHoverTick() {
    if (reducedMotion || !ctx || ctx.state !== 'running') return;
    if (!canTriggerSfx('hover', 65)) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(460, t + 0.022);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.19, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.028);

    osc.connect(env);
    env.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.034);
  }

  // Two-tone flip switch for Dark/Light theme toggle
  function playThemeSwitchSfx(goingDark) {
    const audioCtx = unlockForSfx();
    if (!audioCtx) return;

    const t = audioCtx.currentTime;
    const notes = goingDark ? [659.25, 440.0] : [493.88, 739.99];
    notes.forEach((freq, idx) => {
      const start = t + idx * 0.048;
      const osc = audioCtx.createOscillator();
      const env = audioCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.32, start + 0.006);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);

      osc.connect(env);
      env.connect(sfxGain);
      osc.start(start);
      osc.stop(start + 0.12);
    });
  }

  // Crisp felt typewriter tick when Story wave text animates
  function playTextTick(dir = 1) {
    if (reducedMotion || !ctx || ctx.state !== 'running') return;
    if (!canTriggerSfx('text', 65)) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    const base = (dir >= 0 ? 980 : 820) + Math.random() * 200;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.65, t + 0.028);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.28, t + 0.0025);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);

    osc.connect(env);
    env.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.042);

    if (sfxNoiseBuffer) {
      const clickNoise = ctx.createBufferSource();
      clickNoise.buffer = sfxNoiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2200, t);
      hp.Q.setValueAtTime(1.6, t);
      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, t);
      nEnv.gain.linearRampToValueAtTime(0.2, t + 0.0015);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
      clickNoise.connect(hp);
      hp.connect(nEnv);
      nEnv.connect(sfxGain);
      clickNoise.start(t, Math.random() * 1.1, 0.022);
    }
  }

  // Soft rising chime when Hero letters enter (signature:done)
  function playHeroRevealSfx() {
    if (reducedMotion || !ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1108.73]; // D5, F#5, A5, C#6
    notes.forEach((freq, idx) => {
      const start = t + idx * 0.055;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.22, start + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);

      osc.connect(env);
      env.connect(sfxGain);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }

  // Wooden kalimba plink ascending the scale as Journey checkpoints pop in
  function playJourneyPlink(stepIdx) {
    if (reducedMotion || !ctx || ctx.state !== 'running') return;
    if (!canTriggerSfx('journey', 75)) return;

    const t = ctx.currentTime;
    const freq = JOURNEY_NOTES[Math.min(Math.max(stepIdx, 0), JOURNEY_NOTES.length - 1)];
    const osc = ctx.createOscillator();
    const oscHarm = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    oscHarm.type = 'triangle';
    oscHarm.frequency.setValueAtTime(freq * 2, t);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.24, t);
    harmGain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.32, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    osc.connect(env);
    oscHarm.connect(harmGain);
    harmGain.connect(env);
    env.connect(sfxGain);

    osc.start(t);
    oscHarm.start(t);
    osc.stop(t + 0.3);
    oscHarm.stop(t + 0.3);
  }

  // Subtle upward cork pop when section jokes / Say hi. animate in
  function playPopSfx() {
    if (reducedMotion || !ctx || ctx.state !== 'running') return;
    if (!canTriggerSfx('pop', 220)) return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(640, t + 0.055);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.24, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);

    osc.connect(env);
    env.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  // Audible paper slide brush for Polaroid cards & liquid curtain page transitions
  function playPaperBrushSfx(longSweep = false) {
    if (reducedMotion) return;
    const audioCtx = longSweep ? unlockForSfx() : ctx;
    if (!audioCtx || audioCtx.state !== 'running' || !sfxNoiseBuffer) return;
    if (!canTriggerSfx('card', 90)) return;

    const t = audioCtx.currentTime;
    const dur = longSweep ? 0.28 : 0.13;
    const src = audioCtx.createBufferSource();
    src.buffer = sfxNoiseBuffer;

    const bp = audioCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(longSweep ? 480 : 950, t);
    bp.frequency.exponentialRampToValueAtTime(longSweep ? 1600 : 2100, t + dur);
    bp.Q.setValueAtTime(1.1, t);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(longSweep ? 0.36 : 0.28, t + dur * 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(sfxGain);
    src.start(t, Math.random() * 1.0, dur + 0.02);
  }

  // Soft airy whoosh when sweeping cursor creates Hero or Footer motion blur
  function playBlurWhooshSfx(intensity = 0.5, area = 'hero') {
    if (reducedMotion || !ctx || ctx.state !== 'running' || !sfxNoiseBuffer) return;
    if (!canTriggerSfx('whoosh', 240)) return;

    const clampI = Math.min(Math.max(intensity, 0.15), 1);
    const t = ctx.currentTime;
    const dur = 0.15 + clampI * 0.09;
    const src = ctx.createBufferSource();
    src.buffer = sfxNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const startFreq = area === 'footer' ? 380 : 300;
    const peakFreq = (area === 'footer' ? 980 : 780) + clampI * 440;
    bp.frequency.setValueAtTime(startFreq, t);
    bp.frequency.exponentialRampToValueAtTime(peakFreq, t + dur * 0.42);
    bp.frequency.exponentialRampToValueAtTime(startFreq * 0.85, t + dur);
    bp.Q.setValueAtTime(0.82, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.16 + clampI * 0.16, t + dur * 0.28);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(sfxGain);
    src.start(t, Math.random() * 0.9, dur + 0.03);
  }

  // Warm snapshot chime + matte touch rustle for Story childhood photos
  function playStoryPhotoSfx(isSecond = false) {
    if (!canTriggerSfx('storyPhoto', 240)) return;
    const audioCtx = ctx && ctx.state === 'running' ? ctx : null;
    if (!audioCtx) return;

    const t = audioCtx.currentTime;
    const notes = isSecond ? [739.99, 1108.73] : [587.33, 880.0];
    notes.forEach((freq, idx) => {
      const start = t + idx * 0.042;
      const osc = audioCtx.createOscillator();
      const env = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.24 - idx * 0.05, start + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
      osc.connect(env);
      env.connect(sfxGain);
      osc.start(start);
      osc.stop(start + 0.28);
    });

    if (sfxNoiseBuffer) {
      const brush = audioCtx.createBufferSource();
      brush.buffer = sfxNoiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1450, t);
      bp.Q.setValueAtTime(1.2, t);
      const bEnv = audioCtx.createGain();
      bEnv.gain.setValueAtTime(0.0001, t);
      bEnv.gain.linearRampToValueAtTime(0.22, t + 0.018);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
      brush.connect(bp);
      bp.connect(bEnv);
      bEnv.connect(sfxGain);
      brush.start(t, Math.random() * 1.0, 0.11);
    }
  }

  // Tactile Polaroid card drag, threshold slip, snap-back, toss, and pull SFX (about.html)
  function playDeckGrabSfx() {
    const audioCtx = unlockForSfx();
    if (!audioCtx || audioCtx.state !== 'running') return;
    const t = audioCtx.currentTime;

    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, t);
    osc.frequency.exponentialRampToValueAtTime(135, t + 0.042);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.38, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.052);
    osc.connect(env);
    env.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.058);

    if (sfxNoiseBuffer) {
      const rustle = audioCtx.createBufferSource();
      rustle.buffer = sfxNoiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, t);
      bp.Q.setValueAtTime(1.3, t);
      const rEnv = audioCtx.createGain();
      rEnv.gain.setValueAtTime(0.0001, t);
      rEnv.gain.linearRampToValueAtTime(0.24, t + 0.006);
      rEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      rustle.connect(bp);
      bp.connect(rEnv);
      rEnv.connect(sfxGain);
      rustle.start(t, Math.random() * 1.1, 0.052);
    }
  }

  function playDeckStrainSfx() {
    if (!ctx || ctx.state !== 'running' || !sfxNoiseBuffer) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = sfxNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, t);
    bp.frequency.exponentialRampToValueAtTime(1850, t + 0.065);
    bp.Q.setValueAtTime(1.4, t);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.2, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);
    src.connect(bp);
    bp.connect(env);
    env.connect(sfxGain);
    src.start(t, Math.random() * 1.0, 0.08);
  }

  function playDeckSnapBackSfx() {
    const audioCtx = unlockForSfx();
    if (!audioCtx || audioCtx.state !== 'running') return;
    const t = audioCtx.currentTime;

    const osc = audioCtx.createOscillator();
    const env = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(215, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.075);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.42, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);
    osc.connect(env);
    env.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.105);

    if (sfxNoiseBuffer) {
      const brush = audioCtx.createBufferSource();
      brush.buffer = sfxNoiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, t);
      bp.frequency.exponentialRampToValueAtTime(680, t + 0.085);
      bp.Q.setValueAtTime(1.1, t);
      const bEnv = audioCtx.createGain();
      bEnv.gain.setValueAtTime(0.0001, t);
      bEnv.gain.linearRampToValueAtTime(0.24, t + 0.01);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      brush.connect(bp);
      bp.connect(bEnv);
      bEnv.connect(sfxGain);
      brush.start(t, Math.random() * 1.0, 0.1);
    }
  }

  function playDeckCycleSfx(isPullForward = false) {
    const audioCtx = unlockForSfx();
    if (!audioCtx || audioCtx.state !== 'running') return;
    const t = audioCtx.currentTime;

    // 1. Slide / pull brush
    if (sfxNoiseBuffer) {
      const src = audioCtx.createBufferSource();
      src.buffer = sfxNoiseBuffer;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isPullForward ? 620 : 1250, t);
      bp.frequency.exponentialRampToValueAtTime(isPullForward ? 1950 : 720, t + 0.16);
      bp.Q.setValueAtTime(1.05, t);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.32, t + 0.045);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
      src.connect(bp);
      bp.connect(env);
      env.connect(sfxGain);
      src.start(t, Math.random() * 1.0, 0.19);
    }

    // 2. Soft card settle knock when landing on deck at ~190ms
    const settleAt = t + 0.19;
    const thud = audioCtx.createOscillator();
    const thudEnv = audioCtx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(isPullForward ? 210 : 175, settleAt);
    thud.frequency.exponentialRampToValueAtTime(98, settleAt + 0.06);
    thudEnv.gain.setValueAtTime(0.0001, settleAt);
    thudEnv.gain.linearRampToValueAtTime(0.36, settleAt + 0.004);
    thudEnv.gain.exponentialRampToValueAtTime(0.0001, settleAt + 0.075);
    thud.connect(thudEnv);
    thudEnv.connect(sfxGain);
    thud.start(settleAt);
    thud.stop(settleAt + 0.085);
  }

  // ── Background Music Voices & Sequencer ──────────────────────────────────

  function playRhodesKey(freq, startTime, duration, velocity, wetAmount = 0.36) {
    if (!ctx) return;

    const oscBody = ctx.createOscillator();
    const oscWarm = ctx.createOscillator();
    const oscTine = ctx.createOscillator();

    oscBody.type = 'triangle';
    oscBody.frequency.setValueAtTime(freq, startTime);

    oscWarm.type = 'sine';
    oscWarm.frequency.setValueAtTime(freq, startTime);
    oscWarm.detune.setValueAtTime(3.0, startTime);

    oscTine.type = 'sine';
    oscTine.frequency.setValueAtTime(freq * 3, startTime);

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.58, startTime);

    const warmGain = ctx.createGain();
    warmGain.gain.setValueAtTime(0.75, startTime);

    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.22, startTime);
    tineGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.16);

    const voiceFilter = ctx.createBiquadFilter();
    voiceFilter.type = 'lowpass';
    const brightCutoff = Math.min(freq * 5.2, 2400);
    const warmCutoff = Math.max(freq * 1.9, 440);
    voiceFilter.frequency.setValueAtTime(brightCutoff, startTime);
    voiceFilter.frequency.exponentialRampToValueAtTime(warmCutoff, startTime + 1.15);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.018);
    env.gain.exponentialRampToValueAtTime(velocity * 0.42, startTime + 0.38);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const sendGain = ctx.createGain();
    sendGain.gain.setValueAtTime(wetAmount, startTime);

    oscBody.connect(bodyGain);
    bodyGain.connect(voiceFilter);
    oscWarm.connect(warmGain);
    warmGain.connect(voiceFilter);
    oscTine.connect(tineGain);
    tineGain.connect(voiceFilter);

    voiceFilter.connect(env);
    env.connect(dryBus);
    env.connect(sendGain);
    sendGain.connect(wetBus);

    oscBody.start(startTime);
    oscWarm.start(startTime);
    oscTine.start(startTime);

    const stopAt = startTime + duration + 0.08;
    oscBody.stop(stopAt);
    oscWarm.stop(stopAt);
    oscTine.stop(stopAt);
  }

  function playBassNote(freq, startTime, duration, velocity = 0.22) {
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const oscOct = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    oscOct.type = 'triangle';
    oscOct.frequency.setValueAtTime(freq * 2, startTime);

    const octGain = ctx.createGain();
    octGain.gain.setValueAtTime(0.26, startTime);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(290, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(lp);
    oscOct.connect(octGain);
    octGain.connect(lp);
    lp.connect(env);
    env.connect(dryBus);

    osc.start(startTime);
    oscOct.start(startTime);
    const stopAt = startTime + duration + 0.08;
    osc.stop(stopAt);
    oscOct.stop(stopAt);
  }

  function savePlaybackState() {
    try {
      sessionStorage.setItem(
        STATE_KEY,
        JSON.stringify({ step: currentStep, ts: Date.now() })
      );
    } catch {}
  }

  function restorePlaybackStep() {
    try {
      const raw = sessionStorage.getItem(STATE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed.step === 'number' && typeof parsed.ts === 'number') {
        const elapsedSec = Math.max(0, (Date.now() - parsed.ts) / 1000);
        if (elapsedSec < 300) {
          const stepsAdvanced = Math.round(elapsedSec / STEP_SEC);
          currentStep = (parsed.step + stepsAdvanced) % TOTAL_STEPS;
        }
      }
    } catch {}
  }

  function playBarPadAt(barIdx, time, durScale = 1) {
    const bar = BARS[barIdx % BARS.length];
    playBassNote(bar.bass, time, STEP_SEC * 9.5 * durScale, 0.23);
    bar.chord.forEach((freq, idx) => {
      const strum = idx * 0.036;
      playRhodesKey(freq, time + strum, STEP_SEC * 13.5 * durScale, 0.14 - idx * 0.012, 0.34);
    });
  }

  function scheduleStep(stepIndex, time) {
    const barIdx = Math.floor(stepIndex / STEPS_PER_BAR) % BARS.length;
    const stepInBar = stepIndex % STEPS_PER_BAR;
    const bar = BARS[barIdx];

    if (stepInBar === 0) {
      playBarPadAt(barIdx, time, 1);
    }

    if (stepInBar === 10) {
      playBassNote(bar.bass * 1.5, time, STEP_SEC * 4.2, 0.14);
      bar.chord.slice(1, 4).forEach((freq, idx) => {
        playRhodesKey(freq, time + idx * 0.022, STEP_SEC * 5.2, 0.075, 0.44);
      });
    }

    const melodyFreq = bar.melody[stepInBar];
    if (melodyFreq) {
      const swing = stepInBar % 2 === 1 ? 0.014 : 0;
      playRhodesKey(melodyFreq, time + swing, STEP_SEC * 6.5, 0.135, 0.62);
    }
  }

  function runScheduler() {
    if (!isPlaying || !ctx) return;

    const lookAhead = 0.22;
    if (nextStepTime < ctx.currentTime - 0.5) {
      nextStepTime = ctx.currentTime + 0.04;
    }

    while (nextStepTime < ctx.currentTime + lookAhead) {
      scheduleStep(currentStep, nextStepTime);
      nextStepTime += STEP_SEC;
      currentStep = (currentStep + 1) % TOTAL_STEPS;
    }
    savePlaybackState();
  }

  function updateButtons() {
    const buttons = document.querySelectorAll('#sound-toggle');
    buttons.forEach((btn) => {
      btn.classList.toggle('is-playing', isPlaying);
      btn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        isPlaying ? 'Mute calm ambient music' : 'Play calm ambient music'
      );
      const label = btn.querySelector('#sound-toggle-label');
      if (label) {
        label.textContent = isPlaying ? 'Mute' : 'Sound';
      }
    });
  }

  function clearResumeListener() {
    if (!resumeListener) return;
    window.removeEventListener('pointerdown', resumeListener);
    window.removeEventListener('touchend', resumeListener);
    window.removeEventListener('keydown', resumeListener);
    resumeListener = null;
  }

  async function startMusic(savePref = true) {
    const audioCtx = ensureAudioGraph();
    if (!audioCtx) return false;

    if (audioCtx.state === 'suspended') {
      try {
        await audioCtx.resume();
      } catch {}
    }

    if (audioCtx.state !== 'running') {
      isPlaying = false;
      updateButtons();
      return false;
    }

    clearResumeListener();

    if (isPlaying) {
      updateButtons();
      return true;
    }

    isPlaying = true;
    if (savePref) {
      try { localStorage.setItem(STORAGE_KEY, 'on'); } catch {}
    }

    const now = audioCtx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), now);
    musicGain.gain.exponentialRampToValueAtTime(0.52, now + 0.45);

    // If resuming mid-bar, trigger the current bar's warm chord right away so sound is instant
    if (currentStep % STEPS_PER_BAR !== 0) {
      const curBar = Math.floor(currentStep / STEPS_PER_BAR) % BARS.length;
      playBarPadAt(curBar, now + 0.02, 0.65);
    }

    nextStepTime = now + 0.04;
    runScheduler();
    clearInterval(schedulerTimer);
    schedulerTimer = setInterval(runScheduler, 80);
    updateButtons();
    return true;
  }

  function stopMusic(savePref = true) {
    clearResumeListener();
    isPlaying = false;
    if (savePref) {
      try { localStorage.setItem(STORAGE_KEY, 'off'); } catch {}
    }

    clearInterval(schedulerTimer);
    schedulerTimer = null;

    if (ctx && musicGain) {
      const now = ctx.currentTime;
      musicGain.gain.cancelScheduledValues(now);
      musicGain.gain.setValueAtTime(Math.max(musicGain.gain.value, 0.0001), now);
      musicGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
    }

    updateButtons();
  }

  // ── Wire Global Interactive Clicks, Hovers & Text/Motion SFX ─────────────

  let pageSfxObservers = [];
  let isSoftNavigating = false;
  let gsapLoadPromise = null;
  let lastCommittedPath = normalizePagePath(window.location.pathname) || '/';

  function disconnectPageSfxObservers() {
    while (pageSfxObservers.length) {
      try { pageSfxObservers.pop().disconnect(); } catch {}
    }
  }

  function observePageSfx() {
    disconnectPageSfxObservers();
    if (reducedMotion || typeof MutationObserver === 'undefined') return;

    // Journey roadmap checkpoint plinks (#journey-steps)
    const journeySteps = Array.from(document.querySelectorAll('#journey-steps .journey-step'));
    if (journeySteps.length) {
      const jObs = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'attributes' && m.attributeName === 'class' && m.target.classList.contains('is-reached')) {
            const idx = journeySteps.indexOf(m.target);
            if (idx >= 0) playJourneyPlink(idx);
            break;
          }
        }
      });
      journeySteps.forEach((step) => {
        jObs.observe(step, { attributes: true, attributeFilter: ['class'] });
      });
      pageSfxObservers.push(jObs);
    }

    // Section title-joke & Say hi. footer entrance pops
    const popSections = [
      document.getElementById('about'),
      document.getElementById('works'),
      document.getElementById('skills'),
      document.getElementById('contact')
    ].filter(Boolean);
    if (popSections.length) {
      const popObs = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'attributes' && m.attributeName === 'class' && m.target.classList.contains('is-reached')) {
            playPopSfx();
            break;
          }
        }
      });
      popSections.forEach((sec) => popObs.observe(sec, { attributes: true, attributeFilter: ['class'] }));
      pageSfxObservers.push(popObs);
    }
  }

  function normalizePagePath(pathname) {
    if (!pathname || pathname === '/' || pathname === '/index.html') return '/';
    if (pathname === '/about.html') return '/about.html';
    if (pathname === '/blog/polaris.html') return '/blog/polaris.html';
    return null;
  }

  function getCurtainLabel(normPath, hash) {
    if (normPath === '/about.html') return 'About';
    if (normPath === '/blog/polaris.html') return 'POLARIS';
    if (hash && hash.toLowerCase() === '#works') return 'Works';
    return 'Home';
  }

  function ensureGsap() {
    if (typeof window.gsap !== 'undefined') return Promise.resolve();
    if (gsapLoadPromise) return gsapLoadPromise;
    gsapLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = (err) => {
        gsapLoadPromise = null;
        reject(err);
      };
      document.head.appendChild(script);
    });
    return gsapLoadPromise;
  }

  function scrollToTarget(hash) {
    if (hash && hash.length > 1) {
      const targetEl = document.getElementById(hash.slice(1));
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }

  async function softNavigate(rawHref, options = {}) {
    const push = options.push !== false;
    let targetUrl;
    try {
      targetUrl = new URL(rawHref, window.location.href);
    } catch {
      window.location.href = rawHref;
      return;
    }

    const targetNorm = normalizePagePath(targetUrl.pathname);
    if (!targetNorm || isSoftNavigating) {
      console.error('[rfernz-router-dbg] abort targetNorm/busy', { targetNorm, isSoftNavigating, rawHref });
      if (!targetNorm) window.location.href = targetUrl.href;
      return;
    }

    const currentStyles = document.getElementById('page-styles');
    const currentRoot = document.getElementById('page-root');
    if (!currentStyles || !currentRoot) {
      console.error('[rfernz-router-dbg] missing #page-styles or #page-root', {
        hasStyles: Boolean(currentStyles),
        hasRoot: Boolean(currentRoot)
      });
      window.location.href = targetUrl.href;
      return;
    }

    // Same-page hash navigation: scroll cleanly without wiping page state
    if (targetNorm === lastCommittedPath) {
      if (push && targetUrl.pathname + targetUrl.search + targetUrl.hash !== window.location.pathname + window.location.search + window.location.hash) {
        history.pushState({ softNav: true }, '', targetUrl.pathname + targetUrl.search + targetUrl.hash);
      }
      if (targetUrl.hash === '#hero' || !targetUrl.hash) {
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      } else {
        const targetEl = document.getElementById(targetUrl.hash.slice(1));
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
        }
      }
      return;
    }

    isSoftNavigating = true;
    const curtain = document.getElementById('page-curtain');
    const curtainWord = document.getElementById('page-curtain-word');
    const label = getCurtainLabel(targetNorm, targetUrl.hash);

    const coverWait = new Promise((resolve) => {
      if (reducedMotion || !curtain) {
        resolve();
        return;
      }
      curtain.style.display = '';
      curtain.style.transform = '';
      curtain.style.borderBottomLeftRadius = '';
      curtain.style.borderBottomRightRadius = '';
      curtain.style.pointerEvents = 'auto';
      curtain.classList.remove('is-entering', 'is-leaving', 'is-exiting', 'is-covering');
      if (curtainWord) {
        curtainWord.style.opacity = '';
        curtainWord.style.transform = '';
        curtainWord.innerHTML = `${label}<em>.</em>`;
      }
      curtain.classList.add('is-exiting');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          curtain.classList.add('is-covering');
        });
      });
      setTimeout(resolve, 560);
    });

    const fetchPromise = fetch(targetUrl.pathname, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.text();
    });
    const gsapPromise = targetNorm === '/' ? ensureGsap() : Promise.resolve();

    try {
      const [htmlText] = await Promise.all([fetchPromise, gsapPromise, coverWait]);
      const parser = new DOMParser();
      const nextDoc = parser.parseFromString(htmlText, 'text/html');
      const nextStyles = nextDoc.getElementById('page-styles');
      const nextRoot = nextDoc.getElementById('page-root');
      const nextScript = nextDoc.querySelector('script[data-page-script]');

      if (!nextStyles || !nextRoot || !nextScript) {
        console.error('[rfernz-router-dbg] target missing soft-nav markers', {
          url: targetUrl.href,
          hasStyles: Boolean(nextStyles),
          hasRoot: Boolean(nextRoot),
          hasScript: Boolean(nextScript)
        });
        window.location.href = targetUrl.href;
        return;
      }

      if (window.__rfernzPageAbort) {
        window.__rfernzPageAbort.abort();
      }
      disconnectPageSfxObservers();

      document.documentElement.classList.remove('is-loading', 'has-tc', 'is-theme-switching');

      const controller = new AbortController();
      window.__rfernzPageAbort = controller;

      if (push) {
        history.pushState({ softNav: true }, '', targetUrl.pathname + targetUrl.search + targetUrl.hash);
      }
      lastCommittedPath = targetNorm;

      if (targetNorm === '/') {
        window.__rfernzHomeEnter = label;
        window.__rfernzSoftEntering = true;
      } else {
        delete window.__rfernzHomeEnter;
        delete window.__rfernzSoftEntering;
      }

      document.title = nextDoc.title || document.title;
      currentStyles.textContent = nextStyles.textContent;
      currentRoot.innerHTML = nextRoot.innerHTML;
      scrollToTarget(targetUrl.hash);

      window.__rfernzManualMount = true;
      const execScript = document.createElement('script');
      execScript.textContent = nextScript.textContent;
      document.body.appendChild(execScript);
      execScript.remove();
      window.__rfernzManualMount = false;

      if (typeof window.__rfernzMountPage === 'function') {
        window.__rfernzMountPage(controller.signal);
      }

      observePageSfx();
      updateButtons();
      scrollToTarget(targetUrl.hash);

      if (!reducedMotion && curtain) {
        requestAnimationFrame(() => {
          curtain.classList.remove('is-exiting', 'is-covering');
          curtain.classList.add('is-entering');
          requestAnimationFrame(() => {
            curtain.classList.add('is-leaving');
          });
        });
        setTimeout(() => {
          curtain.classList.remove('is-entering', 'is-leaving');
          curtain.style.pointerEvents = 'none';
          isSoftNavigating = false;
          if (normalizePagePath(window.location.pathname) !== lastCommittedPath) {
            softNavigate(window.location.href, { push: false });
          }
        }, 760);
      } else {
        if (curtain) {
          curtain.classList.remove('is-entering', 'is-leaving', 'is-exiting', 'is-covering');
          curtain.style.pointerEvents = 'none';
        }
        isSoftNavigating = false;
      }
    } catch (err) {
      console.error('[rfernz-router] softNavigate error:', err);
      isSoftNavigating = false;
      window.location.href = targetUrl.href;
    }
  }

  function bindRouter() {
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const targetEl = e.target && e.target.closest ? e.target : (e.target && e.target.parentElement);
      const link = targetEl ? targetEl.closest('a[href]') : null;
      if (!link) return;
      if (link.hasAttribute('download')) return;
      const targetAttr = link.getAttribute('target');
      if (targetAttr && targetAttr !== '_self') return;

      const rawHref = link.getAttribute('href');
      if (!rawHref || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:') || rawHref.startsWith('javascript:')) {
        return;
      }

      let parsed;
      try {
        parsed = new URL(rawHref, window.location.href);
      } catch {
        return;
      }
      if (parsed.origin !== window.location.origin) return;
      if (!normalizePagePath(parsed.pathname)) return;

      e.preventDefault();
      softNavigate(parsed.href, { push: true });
    }, true);

    window.addEventListener('popstate', () => {
      const nextNorm = normalizePagePath(window.location.pathname);
      if (!nextNorm) {
        window.location.reload();
        return;
      }
      if (nextNorm === lastCommittedPath) {
        scrollToTarget(window.location.hash);
        return;
      }
      softNavigate(window.location.href, { push: false });
    });
  }

  function bindGlobalSfx() {
    // Sound toggle click via delegation so swapped page headers always work seamlessly
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('#sound-toggle');
      if (!btn) return;
      if (isPlaying) {
        stopMusic(true);
      } else {
        startMusic(true);
      }
    });

    // 1. Clicky sounds on every button, link, skill tag, or Story photo touch
    document.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const target = e.target.closest('button, a, .work-row--multi, .skill-tag, .about-photo');
      if (!target) return;

      if (target.classList.contains('about-photo')) {
        playStoryPhotoSfx(target.classList.contains('about-photo--two'));
        return;
      }

      if (target.id === 'theme-toggle') {
        const goingDark = document.documentElement.getAttribute('data-theme') !== 'dark';
        playThemeSwitchSfx(goingDark);
        return;
      }

      if (target.id === 'sound-toggle') {
        playClickSfx('toggle');
        return;
      }

      if (target.classList.contains('hero-btn--primary') || target.classList.contains('post-btn--primary')) {
        playClickSfx('primary');
        return;
      }

      const href = target.getAttribute && target.getAttribute('href');
      if (href && (href.includes('about.html') || href.includes('polaris.html') || href.includes('index.html'))) {
        playClickSfx('primary');
        playPaperBrushSfx(true);
        return;
      }

      playClickSfx('default');
    }, { passive: true });

    // Keyboard activation clicks (Enter / Space)
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const target = e.target.closest('button, a, .deck-card');
      if (!target) return;
      if (target.id === 'theme-toggle') {
        playThemeSwitchSfx(document.documentElement.getAttribute('data-theme') !== 'dark');
      } else if (target.id === 'sound-toggle') {
        playClickSfx('toggle');
      } else {
        playClickSfx('default');
      }
    });

    // Subtle audible hover micro-ticks & Story photo hover chime
    document.addEventListener('pointerover', (e) => {
      const storyPhoto = e.target.closest('.about-photo');
      if (storyPhoto && !(e.relatedTarget && storyPhoto.contains(e.relatedTarget))) {
        playStoryPhotoSfx(storyPhoto.classList.contains('about-photo--two'));
        return;
      }
      const target = e.target.closest('.nav-btn, .hero-btn, .post-btn, .skill-tag, .work-row, .cta-text-link');
      if (!target || (e.relatedTarget && target.contains(e.relatedTarget))) return;
      playHoverTick();
    }, { passive: true });

    if (reducedMotion) return;

    // 2. Hero signature done & name rise chime
    document.addEventListener('signature:done', () => {
      playHeroRevealSfx();
    });

    // 3. Soft airy whoosh on Hero & Footer horizontal blur sweeps
    document.addEventListener('rfernz:blur-whoosh', (e) => {
      const detail = e && e.detail ? e.detail : {};
      playBlurWhooshSfx(detail.intensity, detail.area);
    });

    // 4. Story wave scrolling character ticks
    document.addEventListener('rfernz:story-wave', (e) => {
      const dir = e && e.detail && typeof e.detail.dir === 'number' ? e.detail.dir : 1;
      playTextTick(dir);
    });

    // 5. About page Polaroid drag, strain, snap-back, toss & pull SFX
    document.addEventListener('rfernz:deck-grab', () => {
      playDeckGrabSfx();
    });
    document.addEventListener('rfernz:deck-strain', () => {
      playDeckStrainSfx();
    });
    document.addEventListener('rfernz:deck-snapback', () => {
      playDeckSnapBackSfx();
    });
    document.addEventListener('rfernz:deck-toss', () => {
      playDeckCycleSfx(false);
    });
    document.addEventListener('rfernz:deck-pull', () => {
      playDeckCycleSfx(true);
    });
  }

  window.addEventListener('pagehide', () => {
    if (isPlaying) savePlaybackState();
  });

  window.__rfernzAudioStatus = () => ({
    isPlaying,
    currentStep,
    state: ctx ? ctx.state : 'uninitialized',
    musicGain: musicGain ? Number(musicGain.gain.value.toFixed(4)) : 0,
    sfxGain: sfxGain ? Number(sfxGain.gain.value.toFixed(4)) : 0
  });

  function init() {
    injectStyles();
    restorePlaybackStep();
    bindGlobalSfx();
    observePageSfx();
    bindRouter();

    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch {}

    if (saved === 'on') {
      const audioCtx = ensureAudioGraph();
      if (audioCtx && audioCtx.state === 'running') {
        startMusic(false);
      } else {
        // Keep listening on real activation events until music unlocks and starts
        resumeListener = (e) => {
          if (e && e.target && e.target.closest && e.target.closest('#sound-toggle')) return;
          startMusic(false);
        };
        window.addEventListener('pointerdown', resumeListener, { passive: true });
        window.addEventListener('touchend', resumeListener, { passive: true });
        window.addEventListener('keydown', resumeListener);

        if (audioCtx && audioCtx.state === 'suspended') {
          audioCtx.resume().then(() => {
            if (audioCtx.state === 'running' && !isPlaying) {
              startMusic(false);
            }
          }).catch(() => {});
        }
        updateButtons();
      }
    } else {
      updateButtons();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
