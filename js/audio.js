/**
 * Procedural Web Audio Engine for realistic car-wash sound effects.
 * Zero external audio files needed — unlocks automatically on first touch/click.
 */
export class WashAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.activeTool = null;
    this.noiseGain = null;
    this.filter = null;
    this.osc = null;
    this.oscGain = null;
    this.isPlaying = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    // Create 2-second looping white noise buffer
    const bufSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'bandpass';
    this.filter.frequency.value = 1200;
    this.filter.Q.value = 0.9;

    this.noiseGain = this.ctx.createGain();
    this.noiseGain.gain.value = 0.0001;

    noise.connect(this.filter);
    this.filter.connect(this.noiseGain);
    this.noiseGain.connect(this.ctx.destination);
    noise.start();

    // Subtle turbine hum for the Air Sprayer
    this.osc = this.ctx.createOscillator();
    this.osc.type = 'sawtooth';
    this.osc.frequency.value = 240;
    const oscFilter = this.ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.value = 600;
    this.oscGain = this.ctx.createGain();
    this.oscGain.gain.value = 0.0001;

    this.osc.connect(oscFilter);
    oscFilter.connect(this.oscGain);
    this.oscGain.connect(this.ctx.destination);
    this.osc.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.stopTool();
  }

  playTool(tool) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    this.isPlaying = true;
    this.activeTool = tool;

    if (tool === 'foam') {
      this.filter.type = 'bandpass';
      this.filter.frequency.setTargetAtTime(1650, now, 0.05);
      this.filter.Q.setTargetAtTime(1.4, now, 0.05);
      this.noiseGain.gain.setTargetAtTime(0.085, now, 0.05);
      this.oscGain.gain.setTargetAtTime(0.0001, now, 0.04);
    } else if (tool === 'washer') {
      this.filter.type = 'highpass';
      this.filter.frequency.setTargetAtTime(680, now, 0.04);
      this.filter.Q.setTargetAtTime(0.6, now, 0.04);
      this.noiseGain.gain.setTargetAtTime(0.14, now, 0.04);
      this.oscGain.gain.setTargetAtTime(0.0001, now, 0.04);
    } else if (tool === 'towel') {
      this.filter.type = 'bandpass';
      this.filter.frequency.setTargetAtTime(920, now, 0.05);
      this.filter.Q.setTargetAtTime(2.6, now, 0.05);
      this.noiseGain.gain.setTargetAtTime(0.032, now, 0.05);
      this.oscGain.gain.setTargetAtTime(0.0001, now, 0.04);
    } else if (tool === 'air') {
      this.filter.type = 'bandpass';
      this.filter.frequency.setTargetAtTime(2400, now, 0.05);
      this.filter.Q.setTargetAtTime(1.1, now, 0.05);
      this.noiseGain.gain.setTargetAtTime(0.11, now, 0.05);
      this.osc.frequency.setTargetAtTime(295, now, 0.06);
      this.oscGain.gain.setTargetAtTime(0.035, now, 0.06);
    } else if (tool === 'ceramic') {
      this.filter.type = 'bandpass';
      this.filter.frequency.setTargetAtTime(3200, now, 0.05);
      this.filter.Q.setTargetAtTime(3.2, now, 0.05);
      this.noiseGain.gain.setTargetAtTime(0.025, now, 0.05);
      this.osc.frequency.setTargetAtTime(520, now, 0.06);
      this.oscGain.gain.setTargetAtTime(0.015, now, 0.06);
    }
  }

  stopTool() {
    if (!this.ctx || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    this.isPlaying = false;
    this.noiseGain.gain.setTargetAtTime(0.0001, now, 0.06);
    this.oscGain.gain.setTargetAtTime(0.0001, now, 0.06);
  }

  playChime() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(0.001, now + i * 0.09);
      g.gain.linearRampToValueAtTime(0.11, now + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.42);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(now + i * 0.09);
      o.stop(now + i * 0.09 + 0.45);
    });
  }
}
