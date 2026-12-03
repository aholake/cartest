import type { Language } from '../types/sim';

/**
 * Procedural Web Audio synthesizer (engine RPM hum, signal click, exam chimes,
 * deduction beeps, hazard siren) + optional Web Speech API station announcements.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private lastBlinkOn = false;
  private hazardTimer = 0;

  private readonly unlock = (): void => {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupEngineOsc();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  };

  attach(): void {
    window.addEventListener('pointerdown', this.unlock, { passive: true });
    window.addEventListener('keydown', this.unlock, { passive: true });
  }

  detach(): void {
    window.removeEventListener('pointerdown', this.unlock);
    window.removeEventListener('keydown', this.unlock);
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
      } catch {
        // ignore if already stopped
      }
      this.engineOsc = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private setupEngineOsc(): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 48;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();

    this.engineOsc = osc;
    this.engineFilter = filter;
    this.engineGain = gain;
  }

  update(
    dt: number,
    rpm: number,
    signalBlinkOn: boolean,
    turnSignalActive: boolean,
    hazardSirenActive: boolean,
    soundEnabled: boolean,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Engine hum proportional to RPM
    if (this.engineOsc && this.engineFilter && this.engineGain) {
      if (!soundEnabled) {
        this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      } else {
        const freq = 38 + (rpm / 6000) * 95;
        this.engineOsc.frequency.setTargetAtTime(freq, now, 0.04);
        this.engineFilter.frequency.setTargetAtTime(
          150 + (rpm / 6000) * 420,
          now,
          0.05,
        );
        this.engineGain.gain.setTargetAtTime(
          0.028 + (rpm / 6000) * 0.032,
          now,
          0.05,
        );
      }
    }

    // Turn signal relay click on blink edges
    if (soundEnabled && turnSignalActive && signalBlinkOn !== this.lastBlinkOn) {
      this.playClick(signalBlinkOn ? 920 : 680);
    }
    this.lastBlinkOn = signalBlinkOn;

    // Emergency hazard warble beep every 0.4s
    if (soundEnabled && hazardSirenActive) {
      this.hazardTimer += dt;
      if (this.hazardTimer >= 0.42) {
        this.hazardTimer = 0;
        this.playTone(980, 0.14, 0.08, 'square');
      }
    } else {
      this.hazardTimer = 0.42;
    }
  }

  private playClick(freq: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  private playTone(
    freq: number,
    durationSec: number,
    volume: number,
    type: OscillatorType = 'sine',
    delaySec = 0,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const start = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  }

  playPassChime(soundEnabled: boolean): void {
    if (!soundEnabled) return;
    this.playTone(660, 0.14, 0.07, 'sine', 0);
    this.playTone(880, 0.22, 0.08, 'sine', 0.12);
  }

  playDeductAlert(soundEnabled: boolean, severe = false): void {
    if (!soundEnabled) return;
    if (severe) {
      this.playTone(320, 0.28, 0.11, 'sawtooth', 0);
      this.playTone(240, 0.35, 0.11, 'sawtooth', 0.22);
    } else {
      this.playTone(440, 0.13, 0.08, 'square', 0);
      this.playTone(370, 0.18, 0.08, 'square', 0.14);
    }
  }

  speakCue(text: string, lang: Language, voiceEnabled: boolean): void {
    if (!voiceEnabled || typeof window === 'undefined') return;
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'vi' ? 'vi-VN' : 'en-US';
      utter.rate = 1.04;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech synthesis errors on unsupported environments
    }
  }
}
