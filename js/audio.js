// WebAudio 합성 효과음 — 외부 오디오 파일 없이 발걸음·바코드·금전등록기 소리를 만든다.
export class GameAudio {
  constructor() {
    this.enabled = true;
    this.volume = 0.75;
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.hum = null;
    this.stepFlip = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? (this.volume ?? 0.75) : 0;
    this.master.connect(this.ctx.destination);
    // 노이즈 버퍼
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.startAmbience();
  }

  /* 첫 클릭·터치·키 입력에서 안전하게 깨우기 — iOS·크롬 자동재생 정책 대응 */
  unlock() {
    if (!this.ctx) { this.init(); return; }
    if (this.ctx.state === 'suspended') {
      const p = this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
  }

  click() {
    if (!this._ok()) return;
    this._tone(880, 0.05, 0.05, 'triangle');
    this._tone(1320, 0.04, 0.03, 'triangle', null, 0.03);
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? this.volume ?? 0.75 : 0, this.ctx.currentTime, 0.05);
  }
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.enabled) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  _now() { return this.ctx ? this.ctx.currentTime : 0; }
  _ok() { return this.ctx && this.ctx.state === 'running' && this.enabled; }

  _noise(dur, freq, q, gain, type = 'bandpass') {
    if (!this._ok()) return;
    const t = this._now();
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  _tone(freq, dur, gain, type = 'sine', slideTo = null, delay = 0) {
    if (!this._ok()) return;
    const t = this._now() + delay;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur * 0.9);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  step() {
    this.stepFlip = !this.stepFlip;
    this._noise(0.13, this.stepFlip ? 620 : 480, 1.6, 0.055);
    this._tone(92, 0.07, 0.035, 'sine');
  }
  thud() {
    this._tone(120, 0.14, 0.16, 'sine', 62);
    this._noise(0.12, 300, 1.0, 0.07);
  }
  fill() {
    this._tone(430, 0.05, 0.05, 'triangle', 360);
    this._noise(0.035, 2600, 2.2, 0.035);
  }
  pick() {
    this._noise(0.09, 900, 1.2, 0.05);
    this._tone(240, 0.07, 0.03, 'sine');
  }
  beep() {
    this._tone(2680, 0.055, 0.09, 'square');
    this._tone(1900, 0.05, 0.05, 'square', null, 0.06);
  }
  register() {
    this._tone(880, 0.10, 0.10, 'sine');
    this._tone(1320, 0.20, 0.09, 'sine', null, 0.09);
    this._tone(1760, 0.30, 0.05, 'sine', null, 0.18);
    this._noise(0.25, 4200, 1.4, 0.02, 'highpass');
  }
  cash() {
    this._noise(0.18, 5200, 1.2, 0.07, 'highpass');
    this._tone(1800, 0.06, 0.03, 'triangle');
    this._tone(1200, 0.06, 0.03, 'triangle', null, 0.07);
  }
  card() {
    this._tone(1560, 0.08, 0.06, 'square');
    this._tone(2100, 0.08, 0.05, 'square', null, 0.11);
  }
  door() {
    this._tone(660, 0.22, 0.05, 'sine');
    this._tone(990, 0.30, 0.04, 'sine', null, 0.16);
    this._noise(0.5, 700, 0.8, 0.018);
  }
  error() {
    this._tone(180, 0.14, 0.07, 'sawtooth', 120);
  }
  pop() {
    this._tone(720, 0.07, 0.04, 'sine', 980);
  }
  coin() {
    this._tone(1400, 0.06, 0.05, 'triangle');
    this._tone(2100, 0.10, 0.04, 'triangle', null, 0.05);
  }
  delivery() {
    this._tone(520, 0.18, 0.06, 'sine');
    this._tone(780, 0.22, 0.05, 'sine', null, 0.14);
    this._noise(0.3, 500, 0.9, 0.03);
  }

  /* ── 손맛 패치: 계산 완료 차임 · 콤보 피치 상승 · 진열 톡 · 확인음 ── */
  _bell(freq, dur, gain, delay = 0) {
    this._tone(freq, dur, gain, 'sine', null, delay);
    this._tone(freq * 2.76, dur * 0.45, gain * 0.32, 'sine', null, delay);   // 종소리 배음
  }
  /* 계산 완료 — 경쾌한 '띠링!'. step 0~4(콤보 단계)만큼 음이 올라간다 */
  checkout(step = 0) {
    if (!this._ok()) return;
    const s = Math.max(0, Math.min(4, step | 0));
    const p = Math.pow(2, (s * 2) / 12);   // 단계마다 온음(2반음) 상승
    this._bell(1318.5 * p, 0.24, 0.085, 0);          // E6
    this._bell(1975.5 * p, 0.34, 0.065, 0.075);      // B6
    if (s > 0) this._bell(2637 * p, 0.26, 0.028, 0.145);
    this._noise(0.16, 5600, 1.6, 0.022, 'highpass');
  }
  /* 진열(매대 배치) — 짧고 경쾌한 '톡/착' */
  place() {
    if (!this._ok()) return;
    this._tone(588, 0.055, 0.055, 'triangle', 430);
    this._noise(0.05, 1900, 1.4, 0.045);
    this._tone(1210, 0.05, 0.02, 'sine', null, 0.035);
  }
  /* 매대 정리·발주 완료 — 짧은 2음 확인 */
  confirm() {
    if (!this._ok()) return;
    this._tone(784, 0.09, 0.055, 'triangle');
    this._tone(1046.5, 0.15, 0.045, 'triangle', null, 0.075);
  }

  startAmbience() {
    if (!this.ctx) return;
    // 냉장고 · 형광등 험
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.value = 0.0;
    g.gain.setTargetAtTime(0.022, t, 1.2);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    this.hum = { src, g };
    // 낮은 지속음
    const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 58;
    const og = this.ctx.createGain(); og.gain.value = 0.0;
    og.gain.setTargetAtTime(0.012, t, 1.5);
    o.connect(og).connect(this.master); o.start(t);
  }
}
