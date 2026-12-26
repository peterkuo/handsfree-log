'use strict';

// Pure JS motion energy + Laplacian sharpness + state machine + Web Audio blind cues.
// Zero external deps, zero silent audio loops (R020 compliant).
const HandsfreeEngine = (() => {
  const SENSITIVITY_PRESETS = {
    low:  { enter: 10.5, still: 4.0, dupDiff: 5.0 },
    std:  { enter: 6.2,  still: 2.6, dupDiff: 3.4 },
    high: { enter: 3.6,  still: 1.7, dupDiff: 2.1 }
  };

  function rgbaToLuma(rgba, width, height, out) {
    const len = width * height;
    const buf = out && out.length === len ? out : new Float32Array(len);
    for (let i = 0, p = 0; i < len; i++, p += 4) {
      buf[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    }
    return buf;
  }

  // Mean absolute difference inside safe ROI (excludes outer 5% edge jitter).
  function computeMotionEnergy(currLuma, prevLuma, width, height) {
    if (!prevLuma || prevLuma.length !== currLuma.length) return 0;
    const x0 = Math.floor(width * 0.05);
    const x1 = Math.ceil(width * 0.95);
    const y0 = Math.floor(height * 0.05);
    const y1 = Math.ceil(height * 0.95);
    let sum = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
      const row = y * width;
      for (let x = x0; x < x1; x++) {
        sum += Math.abs(currLuma[row + x] - prevLuma[row + x]);
        count++;
      }
    }
    if (!count) return 0;
    // Scale to friendly 0–100 range (avg luma delta / 255 * 160)
    return Math.min(100, (sum / count) * 0.72);
  }

  // Discrete 3x3 Laplacian variance inside center 76% ROI as sharpness score.
  function computeLaplacianSharpness(luma, width, height) {
    const x0 = Math.max(1, Math.floor(width * 0.12));
    const x1 = Math.min(width - 1, Math.ceil(width * 0.88));
    const y0 = Math.max(1, Math.floor(height * 0.12));
    const y1 = Math.min(height - 1, Math.ceil(height * 0.88));
    let sum = 0;
    let sumSq = 0;
    let count = 0;
    for (let y = y0; y < y1; y++) {
      const r = y * width;
      for (let x = x0; x < x1; x++) {
        const i = r + x;
        const lap = luma[i - width] + luma[i + width] + luma[i - 1] + luma[i + 1] - 4 * luma[i];
        sum += lap;
        sumSq += lap * lap;
        count++;
      }
    }
    if (!count) return 0;
    const mean = sum / count;
    const variance = Math.max(0, sumSq / count - mean * mean);
    // Scaled square-root for intuitive linear slider thresholds (4..80 typical)
    return Math.round(Math.sqrt(variance) * 10) / 10;
  }

  // Compact 16x12 average grid signature for duplicate-frame guard.
  function buildSignature(luma, width, height) {
    const gw = 16;
    const gh = 12;
    const sig = new Float32Array(gw * gh);
    const cw = width / gw;
    const ch = height / gh;
    for (let gy = 0; gy < gh; gy++) {
      const y0 = Math.floor(gy * ch);
      const y1 = Math.max(y0 + 1, Math.floor((gy + 1) * ch));
      for (let gx = 0; gx < gw; gx++) {
        const x0 = Math.floor(gx * cw);
        const x1 = Math.max(x0 + 1, Math.floor((gx + 1) * cw));
        let acc = 0;
        let n = 0;
        for (let y = y0; y < y1; y++) {
          const row = y * width;
          for (let x = x0; x < x1; x++) {
            acc += luma[row + x];
            n++;
          }
        }
        sig[gy * gw + gx] = n ? acc / n : 0;
      }
    }
    return sig;
  }

  function signatureDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 100;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
    return sum / a.length;
  }

  // Deterministic state machine controller.
  // States: 'idle' | 'armed' | 'hand' | 'settling' | 'blurHold' | 'cooldown'
  function createStateMachine(initialOpts) {
    const opts = {
      settleMs: 400,
      sensitivity: 'std',
      sharpFloor: 14,
      dupGuard: true,
      cooldownMs: 420,
      ...initialOpts
    };
    let state = 'idle';
    let enterStreak = 0;
    let settleStart = 0;
    let cooldownUntil = 0;
    let lastCapturedSig = null;
    let capturedCount = 0;
    let blurCount = 0;

    function thresholds() {
      return SENSITIVITY_PRESETS[opts.sensitivity] || SENSITIVITY_PRESETS.std;
    }

    function setOptions(next) {
      Object.assign(opts, next);
    }

    function arm(now) {
      state = 'armed';
      enterStreak = 0;
      settleStart = 0;
      cooldownUntil = now || 0;
      blurCount = 0;
    }

    function disarm() {
      state = 'idle';
      enterStreak = 0;
      settleStart = 0;
      blurCount = 0;
    }

    function resetCaptures() {
      lastCapturedSig = null;
      capturedCount = 0;
      blurCount = 0;
    }

    function registerManualCapture(sig) {
      lastCapturedSig = sig || null;
      capturedCount++;
      blurCount = 0;
      if (state === 'blurHold') state = 'armed';
    }

    function step({ now, motion, sharpness, sig }) {
      const th = thresholds();
      if (state === 'idle') {
        return { state, event: null, progress: 0 };
      }
      if (state === 'cooldown') {
        if (now >= cooldownUntil) {
          state = 'armed';
          enterStreak = 0;
          blurCount = 0;
        }
        return { state, event: null, progress: 0 };
      }
      if (state === 'armed') {
        if (motion >= th.enter) {
          enterStreak++;
          if (enterStreak >= 2) {
            state = 'hand';
            enterStreak = 0;
            blurCount = 0;
            return { state, event: 'handIn', progress: 0 };
          }
        } else {
          enterStreak = 0;
        }
        return { state, event: null, progress: 0 };
      }
      if (state === 'blurHold') {
        if (motion >= th.enter) {
          state = 'hand';
          blurCount = 0;
          return { state, event: null, progress: 0 };
        }
        if (sharpness >= opts.sharpFloor && motion <= th.still) {
          state = 'settling';
          settleStart = now;
          blurCount = 0;
          return { state, event: null, progress: 0 };
        }
        return { state, event: null, progress: 0 };
      }
      if (state === 'hand') {
        if (motion <= th.still) {
          state = 'settling';
          settleStart = now;
        }
        return { state, event: null, progress: 0 };
      }
      if (state === 'settling') {
        if (motion >= th.enter) {
          state = 'hand';
          settleStart = 0;
          return { state, event: null, progress: 0 };
        }
        const elapsed = Math.max(0, now - settleStart);
        const progress = Math.min(1, elapsed / opts.settleMs);
        if (elapsed >= opts.settleMs) {
          if (sharpness < opts.sharpFloor) {
            settleStart = 0;
            blurCount++;
            if (blurCount === 1) {
              // First blur: skip and allow one clean retry when focus settles
              state = 'hand';
              return { state, event: 'blurReject', progress: 0 };
            }
            // Persistent blur: hold cleanly instead of looping hand <-> settling forever
            state = 'blurHold';
            return { state, event: 'blurPersist', progress: 0 };
          }
          if (opts.dupGuard && lastCapturedSig && signatureDiff(sig, lastCapturedSig) < th.dupDiff) {
            state = 'armed';
            settleStart = 0;
            blurCount = 0;
            return { state, event: 'duplicateSkip', progress: 0 };
          }
          lastCapturedSig = sig || null;
          capturedCount++;
          state = 'cooldown';
          cooldownUntil = now + opts.cooldownMs;
          settleStart = 0;
          blurCount = 0;
          return { state, event: 'capture', progress: 1, index: capturedCount };
        }
        return { state, event: null, progress };
      }
      return { state, event: null, progress: 0 };
    }

    return {
      getState: () => state,
      getOptions: () => ({ ...opts }),
      getThresholds: thresholds,
      setOptions,
      arm,
      disarm,
      resetCaptures,
      registerManualCapture,
      step
    };
  }

  // Transient Web Audio feedback only — never keeps oscillator running!
  function createAudioCues() {
    let ctx = null;
    let enabled = true;

    function ensureContext() {
      if (!enabled) return null;
      const AudioCtor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AudioCtor) return null;
      if (!ctx) ctx = new AudioCtor();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }

    function tone(freq, startOffset, duration, gainPeak, type) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime + startOffset;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      setEnabled(flag) { enabled = Boolean(flag); },
      isEnabled: () => enabled,
      unlock() { ensureContext(); },
      handIn() {
        tone(250, 0, 0.055, 0.06, 'triangle');
      },
      capture(count) {
        // Subtle rising step every shot (cycles every 12 shots) so blind users feel progress
        const semitone = ((Math.max(1, count || 1) - 1) % 12);
        const root = 523.25 * Math.pow(2, semitone / 12);
        tone(root, 0, 0.075, 0.14, 'sine');
        tone(root * 1.5, 0.065, 0.15, 0.12, 'sine');
      },
      blurReject() {
        tone(220, 0, 0.09, 0.11, 'sawtooth');
        tone(175, 0.11, 0.11, 0.11, 'sawtooth');
      },
      testSequence() {
        this.handIn();
        setTimeout(() => this.capture(1), 220);
        setTimeout(() => this.blurReject(), 640);
      }
    };
  }

  return {
    SENSITIVITY_PRESETS,
    rgbaToLuma,
    computeMotionEnergy,
    computeLaplacianSharpness,
    buildSignature,
    signatureDiff,
    createStateMachine,
    createAudioCues
  };
})();

if (typeof module !== 'undefined') module.exports = HandsfreeEngine;
