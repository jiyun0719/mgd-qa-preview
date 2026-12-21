// MGD-012 QA 프리뷰 초기화 단위 테스트 (Node, 의존성 없음)
// 실행: node qa-preview.test.mjs
// qa-preview.js 를 모의 window/document/localStorage/sessionStorage 환경에서 실행해
// 접두사(mgd_preview_bdd8b89_) 키만 삭제되고 비접두사 키는 보존되는지 확인한다.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(__dirname, 'qa-preview.js'), 'utf8');
const PREFIX = 'mgd_preview_bdd8b89_';

function makeStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    get length() { return m.size; },
    key(i) { return Array.from(m.keys())[i] ?? null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    clear() { m.clear(); },
    _dump() { return Object.fromEntries(m); },
  };
}

function loadPreview({ local = {}, session = {}, search = '' } = {}) {
  const localStorage = makeStorage(local);
  const sessionStorage = makeStorage(session);
  const appended = [];
  const btn = { addEventListener() {} };
  const fakeEl = () => ({
    id: '', style: {}, innerHTML: '', textContent: '',
    setAttribute() {}, addEventListener() {},
    getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0 }; },
  });
  const document = {
    readyState: 'complete',
    head: { appendChild(el) { appended.push(el); } },
    body: { appendChild(el) { appended.push(el); } },
    createElement(tag) { return tag === 'button' ? btn : fakeEl(); },
    getElementById() { return null; },
    addEventListener() {},
  };
  const location = { href: 'https://jiyun0719.github.io/mgd-qa-preview/' + search, search };
  const history = { replaceState() {} };
  const window = { document, location, history, localStorage, sessionStorage };
  const ctx = vm.createContext({ window, document, location, history, localStorage, sessionStorage, URL, URLSearchParams });
  vm.runInContext(SRC, ctx, { filename: 'qa-preview.js' });
  return { window, localStorage, sessionStorage };
}

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' :: ' + JSON.stringify(detail) : '')); }
}

// 1) clear() — 접두사 키만 삭제, 비접두사 local/session 키는 보존
{
  const local = {
    'mgd_preview_bdd8b89_grand-dept-save-v1': 'preview-save',
    'mgd_preview_bdd8b89_grand-dept-settings-v1': '{}',
    'grand-dept-save-v1': 'live-save',
    'live_probe_do_not_clear_9f3c': 'must-survive',
  };
  const session = {
    'mgd_preview_bdd8b89_grand-dept-font-reload': '1',
    'mgd_preview_bdd8b89_invite_code': 'abc',
    'live_session_probe_9f3c': 'must-survive-session',
    'other_app_session': 'keep',
  };
  const env = loadPreview({ local, session });
  const res = env.window.__QA_PREVIEW__.clear();
  const l = env.localStorage._dump(), s = env.sessionStorage._dump();
  check('T1 local prefixed removed', !Object.keys(l).some(k => k.startsWith(PREFIX)), l);
  check('T2 session prefixed removed', !Object.keys(s).some(k => k.startsWith(PREFIX)), s);
  check('T3 live local save preserved', l['grand-dept-save-v1'] === 'live-save' && l['live_probe_do_not_clear_9f3c'] === 'must-survive', l);
  check('T4 unprefixed session preserved', s['live_session_probe_9f3c'] === 'must-survive-session' && s['other_app_session'] === 'keep', s);
  check('T5 return counts', res.local === 2 && res.session === 2, res);
  check('T6 sessionStorage.clear not in source', !/sessionStorage\.clear\s*\(/.test(SRC));
}

// 2) ?reset=1 로드 시 자동 초기화 — 같은 규칙 적용
{
  const local = { 'mgd_preview_bdd8b89_x': '1', 'grand-dept-save-v1': 'live-save' };
  const session = { 'mgd_preview_bdd8b89_y': '2', 'live_session_probe_9f3c': 'keep' };
  const env = loadPreview({ local, session, search: '?reset=1' });
  const l = env.localStorage._dump(), s = env.sessionStorage._dump();
  check('T7 reset=1 local prefixed removed', !Object.keys(l).some(k => k.startsWith(PREFIX)), l);
  check('T8 reset=1 session prefixed removed', !Object.keys(s).some(k => k.startsWith(PREFIX)), s);
  check('T9 reset=1 live local + unprefixed session preserved', l['grand-dept-save-v1'] === 'live-save' && s['live_session_probe_9f3c'] === 'keep', { l, s });
}

console.log(JSON.stringify({ pass, fail, total: pass + fail }));
process.exit(fail === 0 ? 0 : 1);
