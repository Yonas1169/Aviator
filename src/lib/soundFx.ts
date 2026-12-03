// Aviator audio engine using user-supplied WAV flight/crash tracks + crisp Web Audio bet/cashout FX
const BEFORE_CRASH_AUDIO_URL = '/assets/aistudio/aviator_flight_loop_d9fe3435.wav';
const CRASH_AUDIO_URL = '/assets/aistudio/aviator_crash_sound_1_24f032da.wav';

class AviatorSoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  private unlocked = false;
  private wantsFlightAudio = false;

  private beforeCrashAudio: HTMLAudioElement | null = null;
  private crashAudio: HTMLAudioElement | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.beforeCrashAudio = new Audio(BEFORE_CRASH_AUDIO_URL);
      this.beforeCrashAudio.loop = true;
      this.beforeCrashAudio.preload = 'auto';
      this.beforeCrashAudio.volume = 0.75;

      this.crashAudio = new Audio(CRASH_AUDIO_URL);
      this.crashAudio.preload = 'auto';
      this.crashAudio.volume = 0.85;

      const unlock = () => {
        if (this.unlocked) return;
        this.unlocked = true;
        this.ensureContext();
        if (this.enabled && this.wantsFlightAudio && this.beforeCrashAudio) {
          this.beforeCrashAudio.play().catch(() => {});
        }
      };
      window.addEventListener('pointerdown', unlock, { once: true, passive: true });
      window.addEventListener('keydown', unlock, { once: true, passive: true });
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setEnabled(next: boolean) {
    this.enabled = next;
    if (!next) {
      this.stopFlightEngine();
      if (this.crashAudio) {
        this.crashAudio.pause();
        this.crashAudio.currentTime = 0;
      }
    } else {
      this.ensureContext();
    }
  }

  // Crisp casino chip/ticket confirmation sound on Bet placement
  public playBetPlaced() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // Play attached before-crash audio during plane ascent
  public startFlightEngine() {
    this.wantsFlightAudio = true;
    if (!this.enabled || !this.beforeCrashAudio) return;
    try {
      this.beforeCrashAudio.currentTime = 0;
      this.beforeCrashAudio.play().catch(() => {});
    } catch {
      // Ignore autoplay blocks prior to first user gesture
    }
  }

  public updateFlightPitch(_multiplier: number) {
    // Handled natively by the continuous before-crash audio track
  }

  public stopFlightEngine() {
    this.wantsFlightAudio = false;
    if (this.beforeCrashAudio) {
      try {
        this.beforeCrashAudio.pause();
        this.beforeCrashAudio.currentTime = 0;
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  // Bright celebratory Cash Out chime
  public playCashout() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
      const t0 = now + idx * 0.048;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.095, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  // Stop before-crash audio and play attached crash audio on FLEW AWAY!
  public playCrash() {
    this.stopFlightEngine();
    if (!this.enabled || !this.crashAudio) return;
    try {
      this.crashAudio.currentTime = 0;
      this.crashAudio.play().catch(() => {});
    } catch {
      // Ignore autoplay blocks prior to first user gesture
    }
  }
}

export const soundFx = new AviatorSoundEngine();
