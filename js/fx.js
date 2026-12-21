// 계산·진열 손맛 연출 — 부유 팝업(풀 재사용)과 연속 계산 콤보.
// DOM 요소를 매번 만들고 지우지 않고 정해진 개수를 돌려 쓰기 때문에
// 연타해도 노드가 쌓이지 않고 레이아웃도 흔들리지 않는다.

const LIVE_MS = 1250;        // 팝업 하나가 화면에 떠 있는 시간
const SLOTS = 6;             // 동시에 살아 있는 최대 개수

export class FloatingFX {
  constructor(container, { size = SLOTS, life = LIVE_MS } = {}) {
    this.box = container;
    this.size = size;
    this.life = life;
    this.pool = [];
    this.spawned = 0;        // 진단용 — 지금까지 띄운 수
    this.reused = 0;         // 진단용 — 수명이 끝나기 전에 다시 쓴 수
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    for (let i = 0; i < size; i++) {
      const el = document.createElement('div');
      el.className = 'pop hidden';
      el.setAttribute('aria-hidden', 'true');
      this.box.appendChild(el);
      this.pool.push({ el, busyUntil: 0, timer: 0 });
    }
  }

  resize() { this.w = window.innerWidth; this.h = window.innerHeight; }

  /* 놀고 있는 슬롯 → 없으면 가장 먼저 풀릴 슬롯을 돌려 쓴다 */
  _pick(now) {
    let free = null, oldest = this.pool[0];
    for (const s of this.pool) {
      if (now >= s.busyUntil && (!free || s.busyUntil < free.busyUntil)) free = s;
      if (s.busyUntil < oldest.busyUntil) oldest = s;
    }
    return free ? { slot: free, reused: false } : { slot: oldest, reused: true };
  }

  /* text, css 클래스, 화면 좌표(px). 좌표를 안 주면 화면 가운데 위쪽 */
  show(text, cls = 'money', x = null, y = null, life = this.life) {
    const now = performance.now();
    const { slot, reused } = this._pick(now);
    if (reused) this.reused++;
    if (slot.timer) { clearTimeout(slot.timer); slot.timer = 0; }
    const el = slot.el;
    el.className = 'pop hidden';                 // 애니메이션을 처음부터 다시 재생하려고 잠깐 뗀다
    el.textContent = text;
    el.className = 'pop ' + cls;                 // P1 잘림 방지: 최종 클래스(폰트 크기)를 먼저 적용해 실제 폭을 잰다
    const halfW = Math.max(40, Math.min(this.w * 0.5 - 4, (el.offsetWidth || 120) * 0.5 + 8));
    const px = x == null ? this.w * 0.5 : Math.max(halfW, Math.min(this.w - halfW, x));
    const py = y == null ? this.h * 0.42 : Math.max(64, Math.min(this.h - 118, y));
    el.style.left = px + 'px';
    el.style.top = py + 'px';
    void el.offsetWidth;                         // 리플로우 — 같은 슬롯 재사용 시에도 다시 떠오른다
    el.className = 'pop hidden'; el.className = 'pop ' + cls;   // 애니메이션 처음부터 재생
    slot.busyUntil = now + life;
    this.spawned++;
    slot.timer = setTimeout(() => { slot.timer = 0; el.className = 'pop hidden'; }, life);
    return true;
  }

  /* 지금 화면에 떠 있는 팝업 수 (검증용) */
  live() {
    const now = performance.now();
    return this.pool.filter((s) => now < s.busyUntil).length;
  }
}

/* 연속 계산 콤보 — COMBO_WINDOW 안에 다음 계산이 들어오면 단계가 올라간다 */
export const COMBO_WINDOW = 2800;   // 2.8초
export const COMBO_MAX = 5;         // 피치·표시 최대 5단계

export class ComboMeter {
  constructor(el, { window: win = COMBO_WINDOW, max = COMBO_MAX } = {}) {
    this.el = el;
    this.window = win;
    this.max = max;
    this.count = 0;
    this.lastAt = -1e9;
    this.timer = 0;
    this.best = 0;      // 진단용 — 이번 판 최고 콤보
  }
  /* 계산이 하나 끝났을 때. { step, count, within } 반환 */
  hit(now = performance.now()) {
    const within = now - this.lastAt <= this.window;
    this.count = within ? this.count + 1 : 1;
    this.lastAt = now;
    this.best = Math.max(this.best, this.count);
    const step = Math.min(this.max - 1, this.count - 1);   // 0~4
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    this.timer = setTimeout(() => { this.timer = 0; this.count = 0; this._hide(); }, this.window);
    if (this.count >= 2) this._draw(this.count, step);
    else this._hide();
    return { step, count: this.count, within };
  }
  _draw(count, step) {
    if (!this.el) return;
    const el = this.el;
    el.textContent = `${Math.min(this.max, count)} COMBO!`;
    el.className = 'combo-meter hidden';
    void el.offsetWidth;
    el.className = 'combo-meter on step' + step;
  }
  _hide() { if (this.el) this.el.className = 'combo-meter hidden'; }
  reset() {
    if (this.timer) { clearTimeout(this.timer); this.timer = 0; }
    this.count = 0; this.lastAt = -1e9; this._hide();
  }
}
