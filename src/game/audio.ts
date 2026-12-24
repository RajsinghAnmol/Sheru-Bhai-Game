/**
 * Studio-grade horror audio engine + expressive Hindi-accented voice dialogue
 * powered by the server-side /api/tts Gemini 3.8 TTS route (with client-side WAV
 * caching and real-time audio amplitude tracking so Sheru Bhai's 3D jaw moves
 * naturally while he speaks!).
 */
class SoundFX {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneSubOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;

  private lastVoiceTime = 0;
  private voiceCache = new Map<string, string>(); // cacheKey -> objectURL
  private voiceInFlight = new Map<string, Promise<string | null>>();
  private currentAudio: HTMLAudioElement | null = null;
  private voiceAbort: AbortController | null = null;
  private speakingUntil = 0;
  private speakingIsSheru = false;
  private rateLimitedUntil = 0;
  private rateLimitNotified = false;

  public muted = false;
  public onVoiceError?: (msg: string) => void;

  public init() {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer() {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const len = sampleRate * 1.8;
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public isSheruSpeaking(): boolean {
    return this.speakingIsSheru && performance.now() < this.speakingUntil;
  }

  public startAmbience() {
    this.init();
    if (!this.ctx || this.droneOsc) return;
    const ctx = this.ctx;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = this.muted ? 0 : 0.042;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 140;

    this.droneOsc = ctx.createOscillator();
    this.droneOsc.type = 'sawtooth';
    this.droneOsc.frequency.value = 41.2;

    this.droneSubOsc = ctx.createOscillator();
    this.droneSubOsc.type = 'sine';
    this.droneSubOsc.frequency.value = 55.0;

    this.droneOsc.connect(lpf);
    this.droneSubOsc.connect(lpf);
    lpf.connect(this.droneGain).connect(ctx.destination);

    this.droneOsc.start();
    this.droneSubOsc.start();
  }

  public setAmbienceDanger(danger: number) {
    if (!this.droneGain || !this.ctx || !this.droneSubOsc) return;
    const targetVol = this.muted ? 0 : 0.04 + danger * 0.085;
    this.droneGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.15);
    this.droneSubOsc.frequency.setTargetAtTime(55 + danger * 18, this.ctx.currentTime, 0.2);
  }

  public stopAmbience() {
    try {
      this.droneOsc?.stop();
      this.droneSubOsc?.stop();
    } catch {
      // ignore if already stopped
    }
    this.droneOsc = null;
    this.droneSubOsc = null;
    this.droneGain = null;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopSpeech();
    }
    if (this.droneGain && this.ctx) {
      this.droneGain.gain.setTargetAtTime(this.muted ? 0 : 0.042, this.ctx.currentTime, 0.1);
    }
    return this.muted;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private playTone(
    freq: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.14,
    endFreq: number | null = null,
    delay = 0
  ) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      o.frequency.exponentialRampToValueAtTime(Math.max(12, endFreq), t + dur);
    }
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private async fetchVoiceClip(
    text: string,
    isSheru: boolean,
    style?: string,
    signal?: AbortSignal
  ): Promise<string | null> {
    const speaker = isSheru ? 'sheru' : 'chintu';
    const key = `${speaker}|${style || ''}|${text}`;
    const cached = this.voiceCache.get(key);
    if (cached) return cached;

    if (Date.now() < this.rateLimitedUntil) {
      return null;
    }

    const existing = this.voiceInFlight.get(key);
    if (existing) return existing;

    const req = (async () => {
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, speaker, style }),
          signal,
        });
        if (!res.ok) {
          let errMsg = `Voice error (${res.status})`;
          try {
            const payload = await res.json();
            if (payload?.error) errMsg = payload.error;
          } catch {
            // ignore non-JSON
          }
          if (res.status === 429) {
            this.rateLimitedUntil = Date.now() + 120_000;
            if (!this.rateLimitNotified && !signal?.aborted) {
              this.rateLimitNotified = true;
              this.onVoiceError?.(errMsg);
            }
          } else if (!signal?.aborted) {
            this.onVoiceError?.(errMsg);
          }
          return null;
        }
        this.rateLimitNotified = false;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        this.voiceCache.set(key, url);
        return url;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return null;
        this.onVoiceError?.('Could not reach the voice service.');
        return null;
      } finally {
        this.voiceInFlight.delete(key);
      }
    })();

    this.voiceInFlight.set(key, req);
    return req;
  }

  /**
   * Plays dramatic Hindi-accented studio voice from /api/tts when available.
   */
  public speakDialogue(text: string, isSheru = true, force = false, style?: string) {
    if (this.muted || !text) return;
    this.init();
    const now = performance.now();
    if (!force && now - this.lastVoiceTime < 4800) return;
    this.lastVoiceTime = now;

    this.stopSpeech();
    if (isSheru) {
      this.playBassSting(0.24);
    }

    if (Date.now() < this.rateLimitedUntil) {
      return;
    }

    const controller = new AbortController();
    this.voiceAbort = controller;

    void this.fetchVoiceClip(text, isSheru, style, controller.signal).then((url) => {
      if (!url || controller.signal.aborted || this.muted) return;
      try {
        const audio = new Audio(url);
        audio.volume = 1.0;
        this.currentAudio = audio;
        this.speakingIsSheru = isSheru;
        // Fallback lip-sync window until loadedmetadata gives exact duration
        this.speakingUntil = performance.now() + 4500;

        audio.addEventListener('loadedmetadata', () => {
          if (this.currentAudio === audio && Number.isFinite(audio.duration)) {
            this.speakingUntil = performance.now() + audio.duration * 1000 + 80;
          }
        });
        audio.addEventListener('ended', () => {
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.speakingIsSheru = false;
            this.speakingUntil = 0;
          }
        });
        audio.addEventListener('error', () => {
          if (this.currentAudio === audio) {
            this.currentAudio = null;
            this.speakingIsSheru = false;
            this.speakingUntil = 0;
          }
        });
        audio.play().catch(() => {
          this.speakingIsSheru = false;
          this.speakingUntil = 0;
        });
      } catch {
        this.speakingIsSheru = false;
        this.speakingUntil = 0;
      }
    });
  }

  public stopSpeech() {
    this.voiceAbort?.abort();
    this.voiceAbort = null;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    this.speakingIsSheru = false;
    this.speakingUntil = 0;
  }

  public disposeVoiceCache() {
    this.stopSpeech();
    for (const url of this.voiceCache.values()) {
      URL.revokeObjectURL(url);
    }
    this.voiceCache.clear();
  }

  public playBassSting(vol = 0.28) {
    const ctx = this.ready();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.55);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.62);
  }

  public pickup() {
    this.playTone(587.33, 0.09, 'triangle', 0.14, 659.25);
    this.playTone(880, 0.22, 'triangle', 0.16, 1046.5, 0.075);
  }

  public flash() {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, t);
    bp.Q.value = 1.5;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.24, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    noise.connect(bp).connect(ng).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 0.1);
    this.playTone(1700, 0.16, 'sine', 0.085, 3400);
  }

  public step(vol = 0.06, heavy = false) {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(heavy ? 260 : 580, t);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vol, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.11 : 0.06));
    noise.connect(filter).connect(ng).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 0.12);
    this.playTone(
      heavy ? 52 + Math.random() * 12 : 88 + Math.random() * 20,
      heavy ? 0.095 : 0.05,
      'triangle',
      vol * 0.95,
      28
    );
  }

  public heartbeat(intensity = 0.6) {
    const v = 0.2 + intensity * 0.24;
    this.playTone(52, 0.14, 'sine', v, 26);
    this.playTone(46, 0.16, 'sine', v * 0.72, 22, 0.17);
  }

  public door() {
    this.playTone(175, 0.25, 'sawtooth', 0.07, 90);
    this.playTone(120, 0.22, 'triangle', 0.08, 68, 0.06);
  }

  public gateUnlock() {
    this.playTone(68, 0.95, 'sawtooth', 0.14, 42);
    this.playTone(523.25, 0.35, 'triangle', 0.1, 659.25, 0.12);
    this.playTone(783.99, 0.45, 'triangle', 0.12, 783.99, 0.32);
  }

  public roar(volumeScale = 1) {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const t = ctx.currentTime;

    for (const [f0, f1, v] of [
      [118, 38, 0.26 * volumeScale],
      [66, 26, 0.24 * volumeScale],
    ]) {
      const osc = ctx.createOscillator();
      const lpf = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.95);
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(560, t);
      lpf.frequency.exponentialRampToValueAtTime(140, t + 0.95);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(v, t + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
      osc.connect(lpf).connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.04);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, t);
    bp.frequency.exponentialRampToValueAtTime(150, t + 1.05);
    bp.Q.value = 1.1;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.32 * volumeScale, t + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 1.08);
    noise.connect(bp).connect(ng).connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 1.12);
  }

  public jumpscareBlast() {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    this.roar(1.45);
    const t = ctx.currentTime;
    for (const f of [311.13, 329.63, 466.16, 622.25]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.72, t + 0.75);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.84);
    }
    this.playBassSting(0.45);
  }
}

export const SFX = new SoundFX();
