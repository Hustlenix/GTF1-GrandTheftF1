import type { CarState } from './types';

export interface AudioEngine {
  unlock: () => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  setPaused: (paused: boolean) => void;
  updateCarTelemetry: (car: CarState) => void;
  playImpact: (strength: number) => void;
  playRingCollect: () => void;
  playPickup: () => void;
  playBoostIgnite: () => void;
  dispose: () => void;
}

export function createAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let engineOsc1: OscillatorNode | null = null;
  let engineOsc2: OscillatorNode | null = null;
  let engineFilter: BiquadFilterNode | null = null;
  let engineGain: GainNode | null = null;

  let boostGain: GainNode | null = null;
  let boostFilter: BiquadFilterNode | null = null;

  let screechGain: GainNode | null = null;

  let muted = false;
  let paused = false;
  let initialized = false;

  function makeNoiseBuffer(audioCtx: AudioContext, seconds = 2): AudioBuffer {
    const length = Math.floor(audioCtx.sampleRate * seconds);
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function initGraph() {
    if (initialized || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.35;
    masterGain.connect(ctx.destination);

    // Engine dual-oscillator synth
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 260;
    engineFilter.Q.value = 3.2;

    engineGain = ctx.createGain();
    engineGain.gain.value = 0.08;

    engineOsc1 = ctx.createOscillator();
    engineOsc1.type = 'sawtooth';
    engineOsc1.frequency.value = 55;

    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'triangle';
    engineOsc2.frequency.value = 110;

    engineOsc1.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(masterGain);

    engineOsc1.start();
    engineOsc2.start();

    // Shared noise buffer for rocket afterburner & tire drift screech
    const noiseBuf = makeNoiseBuffer(ctx, 2);

    const boostNoise = ctx.createBufferSource();
    boostNoise.buffer = noiseBuf;
    boostNoise.loop = true;
    boostFilter = ctx.createBiquadFilter();
    boostFilter.type = 'bandpass';
    boostFilter.frequency.value = 520;
    boostFilter.Q.value = 0.8;
    boostGain = ctx.createGain();
    boostGain.gain.value = 0;
    boostNoise.connect(boostFilter);
    boostFilter.connect(boostGain);
    boostGain.connect(masterGain);
    boostNoise.start();

    const screechNoise = ctx.createBufferSource();
    screechNoise.buffer = noiseBuf;
    screechNoise.loop = true;
    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 1450;
    screechFilter.Q.value = 6.5;
    screechGain = ctx.createGain();
    screechGain.gain.value = 0;
    screechNoise.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(masterGain);
    screechNoise.start();

    initialized = true;
  }

  function unlock() {
    if (!initialized) initGraph();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function applyMasterGain() {
    if (!ctx || !masterGain) return;
    const target = muted || paused ? 0 : 0.35;
    masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.04);
  }

  return {
    unlock,
    setMuted: (nextMuted: boolean) => {
      muted = nextMuted;
      applyMasterGain();
    },
    isMuted: () => muted,
    setPaused: (nextPaused: boolean) => {
      paused = nextPaused;
      applyMasterGain();
    },
    updateCarTelemetry: (car: CarState) => {
      if (!ctx || !initialized || paused || muted) return;
      const t = ctx.currentTime;
      const baseHz = 95 + car.rpmRatio * 290 + (car.isBoosting ? 55 : 0);
      engineOsc1?.frequency.setTargetAtTime(baseHz, t, 0.04);
      engineOsc2?.frequency.setTargetAtTime(baseHz * 1.5, t, 0.04);
      engineFilter?.frequency.setTargetAtTime(420 + car.rpmRatio * 1850, t, 0.05);
      engineGain?.gain.setTargetAtTime(0.075 + car.rpmRatio * 0.095, t, 0.05);

      // Rocket nitro roar
      boostGain?.gain.setTargetAtTime(car.isBoosting ? 0.32 : 0.0, t, 0.04);
      boostFilter?.frequency.setTargetAtTime(car.isBoosting ? 640 + car.speedKmh * 2.2 : 380, t, 0.06);

      // Tire drift screech
      const screechLevel = car.grounded && car.driftIntensity > 0.2 ? car.driftIntensity * 0.14 : 0;
      screechGain?.gain.setTargetAtTime(screechLevel, t, 0.04);
    },
    playBoostIgnite: () => {
      if (!ctx || !masterGain || muted || paused) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.18);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    },
    playImpact: (strength: number) => {
      if (!ctx || !masterGain || muted || paused || strength < 0.08) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(95 + strength * 35, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.18);
      gain.gain.setValueAtTime(Math.min(0.4, strength * 0.36), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    },
    playRingCollect: () => {
      if (!ctx || !masterGain || muted || paused) return;
      const t = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        if (!ctx || !masterGain) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + idx * 0.045);
        gain.gain.setValueAtTime(0.14, t + idx * 0.045);
        gain.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.045 + 0.28);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t + idx * 0.045);
        osc.stop(t + idx * 0.045 + 0.3);
      });
    },
    playPickup: () => {
      if (!ctx || !masterGain || muted || paused) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, t);
      osc.frequency.exponentialRampToValueAtTime(1174.66, t + 0.14);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.19);
    },
    dispose: () => {
      if (ctx) {
        ctx.close().catch(() => {});
        ctx = null;
      }
      initialized = false;
    },
  };
}
