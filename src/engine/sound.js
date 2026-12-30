// Studio Hybrid Audio Engine (Real MP3 SFX + Web Audio procedural fallback) for Ragdoll Soccer
import { assetPath } from './assetPath';

const SFX_FILES = {
  kick_heavy: '/sfx/kick_heavy.mp3',
  kick_quick: '/sfx/kick_quick.mp3',
  kick_hit: '/sfx/kick_hit.mp3',
  bounce: '/sfx/bounce.mp3',
  crowd_ambient: '/sfx/crowd_ambient.mp3',
  crowd_stadium: '/sfx/crowd_stadium.mp3',
  crowd_cheer: '/sfx/crowd_cheer.mp3',
  crowd_goal: '/sfx/crowd_goal.mp3',
  whistle_short: '/sfx/whistle_short.mp3',
  whistle_long: '/sfx/whistle_long.mp3',
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
    this.crowdGain = null;
    this.crowdSource = null;
    this.crowdIsSample = false;
    this.chargeOsc = null;
    this.chargeGain = null;
    this.initialized = false;
    this.lastStepTime = 0;
    this.buffers = new Map();
    this.loadingBuffers = false;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.loadingBuffers) this.preloadSamples();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.78;
      this.masterGain.connect(this.ctx.destination);
      this.initialized = true;
      this.startCrowdAmbience();
      this.preloadSamples();
    } catch {
      // Audio unavailable
    }
  }

  async preloadSamples() {
    if (!this.ctx || this.loadingBuffers) return;
    this.loadingBuffers = true;
    const entries = Object.entries(SFX_FILES);
    await Promise.all(
      entries.map(async ([key, path]) => {
        try {
          const res = await fetch(assetPath(path));
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const buf = await this.ctx.decodeAudioData(arr);
          this.buffers.set(key, buf);
          if (key === 'crowd_stadium' || key === 'crowd_ambient') {
            this.upgradeCrowdLoop();
          }
        } catch {
          // Graceful procedural fallback stays active
        }
      })
    );
  }

  upgradeCrowdLoop() {
    if (!this.ctx || this.crowdIsSample) return;
    const buf = this.buffers.get('crowd_ambient') || this.buffers.get('crowd_stadium');
    if (!buf) return;
    try {
      this.crowdSource?.stop?.();
    } catch {
      // ignore
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1850;
    if (!this.crowdGain) {
      this.crowdGain = this.ctx.createGain();
      this.crowdGain.gain.value = 0.14;
      this.crowdGain.connect(this.masterGain);
    }
    src.connect(lp);
    lp.connect(this.crowdGain);
    src.start(0);
    this.crowdSource = src;
    this.crowdIsSample = true;
  }

  playBuffer(name, { gain = 0.7, rate = 1.0, rateJitter = 0.06, startOffset = 0, duration = 0 } = {}) {
    if (!this.ctx || this.muted) return false;
    const buf = this.buffers.get(name);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.5, rate + (Math.random() * 2 - 1) * rateJitter);
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    g.gain.setValueAtTime(gain, now);
    if (duration > 0) {
      g.gain.setValueAtTime(gain, now + Math.max(0.02, duration - 0.15));
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    }
    src.connect(g);
    g.connect(this.masterGain);
    src.start(now, startOffset);
    if (duration > 0) src.stop(now + duration + 0.04);
    return true;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, this.ctx.currentTime, 0.05);
    }
  }

  createNoiseBuffer(seconds = 2, type = 'pink') {
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * seconds;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    if (type === 'white') {
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.07;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  startCrowdAmbience() {
    if (!this.ctx || this.crowdSource) return;
    const buffer = this.createNoiseBuffer(4, 'pink');
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.09;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    this.crowdSource = src;
    this.crowdGain = gain;
  }

  swellCrowd(intensity = 0.5, duration = 2.0) {
    if (!this.crowdGain || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const base = this.crowdIsSample ? 0.14 : 0.09;
    const peak = Math.min(0.55, base + intensity * 0.38);
    this.crowdGain.gain.cancelScheduledValues(now);
    this.crowdGain.gain.setTargetAtTime(peak, now, 0.1);
    this.crowdGain.gain.setTargetAtTime(base, now + duration, 0.75);
    if (intensity >= 0.75) {
      this.playBuffer('crowd_cheer', { gain: 0.35 * intensity, rate: 1.0, rateJitter: 0.04, duration: Math.min(3.5, duration + 1.2) });
    }
  }

  playKick(power = 0.5, sweetSpot = false, isLob = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const sampleKey = power > 0.72 ? 'kick_heavy' : isLob ? 'kick_hit' : 'kick_quick';
    const played = this.playBuffer(sampleKey, {
      gain: Math.min(1.0, 0.42 + power * 0.52),
      rate: isLob ? 1.08 : 0.94 + power * 0.16,
      rateJitter: 0.05,
    });

    if (!played) {
      // Procedural fallback punchy leather thump
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const startFreq = isLob ? 210 : 155 + power * 65 + (sweetSpot ? 40 : 0);
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.13);
      gain.gain.setValueAtTime(0.28 + power * 0.36, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.18);
    }

    // Sweet spot harmonic chime overlay!
    if (sweetSpot) {
      const ring = this.ctx.createOscillator();
      const rGain = this.ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(520, now);
      ring.frequency.exponentialRampToValueAtTime(1040, now + 0.09);
      rGain.gain.setValueAtTime(0.12, now);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      ring.connect(rGain);
      rGain.connect(this.masterGain);
      ring.start(now);
      ring.stop(now + 0.22);
    }
  }

  playPowerShotBoom() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    this.playBuffer('kick_heavy', { gain: 0.98, rate: 0.84, rateJitter: 0.03 });
    // Deep stadium cannon sub-bass punch
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(165, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.26);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(150, now + 0.26);
    sGain.gain.setValueAtTime(0.38, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    sub.connect(lp);
    lp.connect(sGain);
    sGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.32);
    this.swellCrowd(0.8, 2.0);
  }

  playBounce(intensity = 0.4) {
    if (!this.ctx || this.muted) return;
    const v = Math.min(1, Math.max(0.08, intensity));
    if (this.playBuffer('bounce', { gain: 0.2 + v * 0.55, rate: 0.96 + v * 0.14, rateJitter: 0.05 })) {
      return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115 + v * 45, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.08);
    gain.gain.setValueAtTime(v * 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playPostClang(intensity = 0.8) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [342, 684, 1088, 1520];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * (0.98 + Math.random() * 0.04), now);
      gain.gain.setValueAtTime((0.24 / (idx + 1)) * Math.min(1, intensity), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.58 - idx * 0.07);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.62);
    });
    this.swellCrowd(0.65, 1.5);
  }

  playRagdollBonk(intensity = 0.7) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const base = 180 + Math.random() * 90;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.18);
    gain.gain.setValueAtTime(0.2 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playSlide() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.45, 'pink');
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.4);
    filter.Q.value = 0.85;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.34, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.46);
  }

  playWhistle(pattern = 'short') {
    if (!this.ctx || this.muted) return;
    if (pattern === 'fulltime') {
      const ok = this.playBuffer('whistle_long', { gain: 0.46, rate: 1.0, rateJitter: 0.02, duration: 1.4 });
      if (ok) return;
    } else if (pattern === 'goal') {
      const ok = this.playBuffer('whistle_long', { gain: 0.48, rate: 1.04, rateJitter: 0.02, duration: 0.9 });
      if (ok) return;
    } else {
      const ok = this.playBuffer('whistle_short', { gain: 0.42, rate: 1.0, rateJitter: 0.02, duration: 0.48 });
      if (ok) return;
    }

    const now = this.ctx.currentTime;
    const blasts = pattern === 'fulltime' ? [[0, 0.22], [0.28, 0.22], [0.56, 0.55]] : pattern === 'goal' ? [[0, 0.55]] : [[0, 0.28]];
    blasts.forEach(([offset, dur]) => {
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2680, t);
      lfo.type = 'sine';
      lfo.frequency.value = 34;
      lfoGain.gain.value = 85;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
      gain.gain.setValueAtTime(0.15, t + dur - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + dur + 0.02);
      lfo.stop(t + dur + 0.02);
    });
  }

  playGoalHorn() {
    if (!this.ctx || this.muted) return;
    this.playBuffer('crowd_goal', { gain: 0.65, rate: 1.0, rateJitter: 0.02, duration: 4.5 });
    const now = this.ctx.currentTime;
    const chord = [196, 246.94, 293.66, 392];
    chord.forEach((f) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.06);
      gain.gain.setValueAtTime(0.055, now + 0.85);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.45);
    });
    this.swellCrowd(1.0, 3.2);
  }

  playPackTunnel() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(62, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.9);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(1800, now + 0.9);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.72);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.08);
  }

  playPackReveal(rarity = 'gold') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const chord =
      rarity === 'legendary' ? [261.63, 329.63, 392.0, 523.25, 659.25]
      : rarity === 'epic' ? [220, 277.18, 329.63, 440, 554.37]
      : rarity === 'rare' ? [246.94, 293.66, 369.99, 493.88]
      : [196, 246.94, 293.66];
    chord.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      gain.gain.setValueAtTime(0.001, now + idx * 0.045);
      gain.gain.linearRampToValueAtTime(rarity === 'legendary' ? 0.14 : 0.095, now + idx * 0.045 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.045);
      osc.stop(now + 1.5);
    });
    if (rarity === 'legendary' || rarity === 'epic') this.swellCrowd(0.85, 2.2);
  }

  playPassCall() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playSkillMove() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.16);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playFootstep(sprinting = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastStepTime < (sprinting ? 0.17 : 0.25)) return;
    this.lastStepTime = now;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(0.05, 'pink');
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprinting ? 620 : 420;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(sprinting ? 0.07 : 0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.055);
  }

  updateChargeTone(active, power = 0, inSweetSpot = false) {
    if (!this.ctx || this.muted || !active) {
      if (this.chargeGain && this.ctx) {
        this.chargeGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      }
      return;
    }
    if (!this.chargeOsc) {
      this.chargeOsc = this.ctx.createOscillator();
      this.chargeGain = this.ctx.createGain();
      this.chargeOsc.type = 'sine';
      this.chargeGain.gain.value = 0;
      this.chargeOsc.connect(this.chargeGain);
      this.chargeGain.connect(this.masterGain);
      this.chargeOsc.start();
    }
    const now = this.ctx.currentTime;
    const freq = 220 + power * 360 + (inSweetSpot ? 95 : 0);
    this.chargeOsc.frequency.setTargetAtTime(freq, now, 0.03);
    this.chargeGain.gain.setTargetAtTime(0.035 + power * 0.035, now, 0.04);
  }

  dispose() {
    try {
      this.crowdSource?.stop();
      this.chargeOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
  }
}

export const sound = new SoundEngine();
