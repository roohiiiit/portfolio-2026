(() => {
  const STORAGE_KEY = 'rfernz:music';

  const CHORDS = [
    // Dmaj9
    { pad: [146.83, 220.0], keys: [146.83, 220.0, 277.18, 329.63, 369.99] },
    // Bm9
    { pad: [123.47, 185.0], keys: [123.47, 185.0, 220.0, 277.18, 293.66] },
    // Gmaj7
    { pad: [98.0, 146.83], keys: [98.0, 146.83, 185.0, 246.94, 293.66] },
    // A6add9
    { pad: [110.0, 164.81], keys: [110.0, 164.81, 185.0, 246.94, 277.18] }
  ];

  const MELODY_POOL = [554.37, 587.33, 659.25, 739.99, 880.0, 987.77];

  let ctx = null;
  let masterGain = null;
  let dryBus = null;
  let wetBus = null;
  let schedulerTimer = null;
  let noiseSource = null;
  let isPlaying = false;
  let chordIndex = 0;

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
        animation: rfernzSoundBar 1.35s ease-in-out infinite;
      }

      .nav-btn.is-playing .sound-bar:nth-child(1) {
        height: 10px;
        animation-delay: 0s;
      }

      .nav-btn.is-playing .sound-bar:nth-child(2) {
        height: 11px;
        animation-delay: 0.28s;
      }

      .nav-btn.is-playing .sound-bar:nth-child(3) {
        height: 9px;
        animation-delay: 0.56s;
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
    `;
    document.head.appendChild(style);
  }

  function createNoiseBuffer(audioCtx) {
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
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.06;
    }
    return buffer;
  }

  function ensureAudioGraph() {
    if (ctx) return ctx;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.setValueAtTime(2100, ctx.currentTime);
    masterFilter.Q.setValueAtTime(0.5, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(3, ctx.currentTime);
    compressor.attack.setValueAtTime(0.04, ctx.currentTime);
    compressor.release.setValueAtTime(0.35, ctx.currentTime);

    dryBus = ctx.createGain();
    dryBus.gain.setValueAtTime(0.85, ctx.currentTime);

    wetBus = ctx.createGain();
    wetBus.gain.setValueAtTime(0.45, ctx.currentTime);

    // Cross-coupled warm room delay
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.setValueAtTime(0.36, ctx.currentTime);
    delayR.delayTime.setValueAtTime(0.52, ctx.currentTime);

    const fbFilterL = ctx.createBiquadFilter();
    const fbFilterR = ctx.createBiquadFilter();
    fbFilterL.type = 'lowpass';
    fbFilterR.type = 'lowpass';
    fbFilterL.frequency.setValueAtTime(1150, ctx.currentTime);
    fbFilterR.frequency.setValueAtTime(1050, ctx.currentTime);

    const fbGainL = ctx.createGain();
    const fbGainR = ctx.createGain();
    fbGainL.gain.setValueAtTime(0.34, ctx.currentTime);
    fbGainR.gain.setValueAtTime(0.32, ctx.currentTime);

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
    masterFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Subtle warm tape/vinyl air
    noiseSource = ctx.createBufferSource();
    noiseSource.buffer = createNoiseBuffer(ctx);
    noiseSource.loop = true;

    const noiseHp = ctx.createBiquadFilter();
    noiseHp.type = 'highpass';
    noiseHp.frequency.setValueAtTime(180, ctx.currentTime);

    const noiseLp = ctx.createBiquadFilter();
    noiseLp.type = 'lowpass';
    noiseLp.frequency.setValueAtTime(580, ctx.currentTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.012, ctx.currentTime);

    noiseSource.connect(noiseHp);
    noiseHp.connect(noiseLp);
    noiseLp.connect(noiseGain);
    noiseGain.connect(masterFilter);
    noiseSource.start();

    return ctx;
  }

  function playFeltNote(freq, startTime, duration, velocity, wetAmount = 0.38) {
    if (!ctx) return;

    const oscMain = ctx.createOscillator();
    const oscWarm = ctx.createOscillator();
    const oscAir = ctx.createOscillator();

    oscMain.type = 'sine';
    oscMain.frequency.setValueAtTime(freq, startTime);

    oscWarm.type = 'sine';
    oscWarm.frequency.setValueAtTime(freq, startTime);
    oscWarm.detune.setValueAtTime(2.6, startTime);

    oscAir.type = 'triangle';
    oscAir.frequency.setValueAtTime(freq * 2, startTime);

    const airGain = ctx.createGain();
    airGain.gain.setValueAtTime(0.12, startTime);

    const warmGain = ctx.createGain();
    warmGain.gain.setValueAtTime(0.55, startTime);

    const voiceFilter = ctx.createBiquadFilter();
    voiceFilter.type = 'lowpass';
    const brightCutoff = Math.min(freq * 3.6, 1450);
    const warmCutoff = Math.max(freq * 1.35, 320);
    voiceFilter.frequency.setValueAtTime(brightCutoff, startTime);
    voiceFilter.frequency.exponentialRampToValueAtTime(warmCutoff, startTime + 1.6);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(velocity, startTime + 0.048);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const sendGain = ctx.createGain();
    sendGain.gain.setValueAtTime(wetAmount, startTime);

    oscMain.connect(voiceFilter);
    oscWarm.connect(warmGain);
    warmGain.connect(voiceFilter);
    oscAir.connect(airGain);
    airGain.connect(voiceFilter);

    voiceFilter.connect(env);
    env.connect(dryBus);
    env.connect(sendGain);
    sendGain.connect(wetBus);

    oscMain.start(startTime);
    oscWarm.start(startTime);
    oscAir.start(startTime);

    const stopAt = startTime + duration + 0.08;
    oscMain.stop(stopAt);
    oscWarm.stop(stopAt);
    oscAir.stop(stopAt);
  }

  function playPadChord(freqs, startTime, duration) {
    if (!ctx) return;

    freqs.forEach((freq) => {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = 'sine';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(freq, startTime);
      oscB.frequency.setValueAtTime(freq, startTime);
      oscB.detune.setValueAtTime(-3.2, startTime);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(0.042, startTime + 1.8);
      env.gain.setValueAtTime(0.042, startTime + Math.max(duration - 2.4, 2.0));
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      oscA.connect(env);
      oscB.connect(env);
      env.connect(dryBus);
      env.connect(wetBus);

      oscA.start(startTime);
      oscB.start(startTime);
      const stopAt = startTime + duration + 0.1;
      oscA.stop(stopAt);
      oscB.stop(stopAt);
    });
  }

  function scheduleCycle() {
    if (!isPlaying || !ctx) return;

    const now = ctx.currentTime + 0.06;
    const chord = CHORDS[chordIndex % CHORDS.length];
    chordIndex += 1;

    playPadChord(chord.pad, now, 5.4);

    chord.keys.forEach((freq, idx) => {
      const strumOffset = idx * 0.062 + Math.random() * 0.025;
      const vel = 0.072 - idx * 0.007 + Math.random() * 0.012;
      playFeltNote(freq, now + strumOffset, 4.4, vel, 0.35);
    });

    // Sparse, delicate high notes
    if (Math.random() < 0.68) {
      const noteA = MELODY_POOL[Math.floor(Math.random() * MELODY_POOL.length)];
      playFeltNote(noteA, now + 1.9 + Math.random() * 0.3, 3.2, 0.036, 0.72);
    }
    if (Math.random() < 0.45) {
      const noteB = MELODY_POOL[Math.floor(Math.random() * MELODY_POOL.length)];
      playFeltNote(noteB, now + 3.45 + Math.random() * 0.35, 2.9, 0.028, 0.78);
    }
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

  function startMusic(savePref = true) {
    const audioCtx = ensureAudioGraph();
    if (!audioCtx) return;

    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    if (isPlaying) {
      updateButtons();
      return;
    }

    isPlaying = true;
    if (savePref) {
      try { localStorage.setItem(STORAGE_KEY, 'on'); } catch {}
    }

    const now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setValueAtTime(Math.max(masterGain.gain.value, 0.0001), now);
    masterGain.gain.exponentialRampToValueAtTime(0.24, now + 1.35);

    scheduleCycle();
    clearInterval(schedulerTimer);
    schedulerTimer = setInterval(scheduleCycle, 5200);
    updateButtons();
  }

  function stopMusic(savePref = true) {
    isPlaying = false;
    if (savePref) {
      try { localStorage.setItem(STORAGE_KEY, 'off'); } catch {}
    }

    clearInterval(schedulerTimer);
    schedulerTimer = null;

    if (ctx && masterGain) {
      const now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(masterGain.gain.value, 0.0001), now);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    }

    updateButtons();
  }

  function init() {
    injectStyles();

    const btn = document.getElementById('sound-toggle');
    if (btn) {
      btn.addEventListener('click', () => {
        if (isPlaying) {
          stopMusic(true);
        } else {
          startMusic(true);
        }
      });
    }

    let saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch {}

    if (saved === 'on') {
      const resumeOnGesture = () => {
        if (!isPlaying) {
          startMusic(false);
        } else if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        window.removeEventListener('pointerdown', resumeOnGesture);
        window.removeEventListener('keydown', resumeOnGesture);
      };

      // Try resuming immediately; if blocked by autoplay policy, resume on first interaction
      startMusic(false);
      if (ctx && ctx.state === 'suspended') {
        window.addEventListener('pointerdown', resumeOnGesture, { once: true, passive: true });
        window.addEventListener('keydown', resumeOnGesture, { once: true });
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
