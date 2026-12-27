// My Grand Department — 1인칭 3D 백화점 경영 시뮬레이션
import * as THREE from 'three';
import { buildStore } from './store.js';
import { NavWorld } from './pathfind.js';
import { Customer, Staff, Walker, makeCar, makePerson, poseHuman } from './actors.js';
import { preloadPeople, attachPerson, poseSkinned, setPlayerLook, buildPreviewModel, setArmDrop, PRESETS, normalizeLook, peopleReady, peopleLibInfo } from './people.js';
import { GameAudio } from './audio.js';
import { FloatingFX, ComboMeter } from './fx.js';
import { L, STAIRS, nearestStair, rampY, inRamp, surfaceY, FLOORS, FLOOR_BY_ID, floorY, floorOf, PRAMP, inPRamp, inPRampLanding, B1_STAIR, B1_STAIRS, B1_HOLES, inB1Ramp, nearestB1Stair, b1RampY, ELEV_CAB, REST_BLOCKS, inRestBlock, F1_STAGES, F1_STAGE_SPLIT_X, f1StageAt, f1StageGate, f1UnlockedStatus, resolveF1SaveState } from './layout.js';
import { PRODUCTS, BY_ID, BRANDS, BRAND_BY_ID, BOOTHS, DECOR, CCTV_SPOTS, CCTV_PRICE, POPUPS, POPUP_SPOT, PRODUCT_GLB, productThumb, buildBeltProduct } from './products.js';
import { preloadGLBs, glbInfo as glbStats, FIXTURE_KEYS, PRODUCT_KEYS, registerGLBFloorMap, glbFloorKeys, glbFloorMapInfo } from './glb.js';
import { warnTex, KFONT, SFONT, skyTex, signTexAspect, drawPOS as drawPOSCanvas } from './textures.js';
import { LANGS, T, langTable as tableFor } from './i18n.js';
import { WeatherFX, SEASONS, WEATHER, seasonInfo, weatherOf, demandMul, SEASON_PRODUCTS } from './season.js';
import { buildRestroomUnit as buildRestroomUnitPublic } from './floors.js';
import * as Econ from './economy.js';
import { EffectComposer } from '../vendor/EffectComposer.js';
import { RenderPass } from '../vendor/RenderPass.js';
import { UnrealBloomPass } from '../vendor/UnrealBloomPass.js';


/* ================= 렌더러 ================= */
const AUTOMATED = navigator.webdriver === true;
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
const HI_RATIO = Math.min(window.devicePixelRatio || 1, 1.5);
// 모바일·터치 기기는 기본 '중' 화질 (블룸·그림자 부하를 줄여 60fps 확보)
const IS_MOBILE = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || Math.min(window.innerWidth, window.innerHeight) < 820;
const SETTINGS_KEY = 'mgd_preview_449c7bc_grand-dept-settings-v1';
const settings = { quality: AUTOMATED ? 'low' : (IS_MOBILE ? 'mid' : 'high'), sens: 1, volume: 0.75, muted: false, hudFold: false, lowSpec: false, lang: ((navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en') };
try {
  const raw = localStorage.getItem(SETTINGS_KEY);
  if (raw) Object.assign(settings, JSON.parse(raw));
} catch (e) {}
let quality = AUTOMATED ? 'low' : 'high';
/* d19: 저사양 최적화 모드 — 화질 설정과 별개로 그림자 해상도·픽셀 비율(devicePixelRatio 1.0 제한)·
   반사(환경맵)·후처리 블룸·날씨 파티클·NPC 밀도를 낮춰 모바일/저사양 기기 프레임을 안정시킨다. */
let lowSpec = !!settings.lowSpec;
const LOWSPEC_RATIO = 1.0;                 // 저사양: devicePixelRatio 를 1.0 으로 제한
const SHADOW_FULL = 1024, SHADOW_LOWSPEC = 512;   // 그림자 맵 해상도 (store.js 기본 1024)
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} }
function basePixelRatio(q = quality) { return q === 'low' ? 0.62 : q === 'mid' ? 0.85 : HI_RATIO; }
function effectivePixelRatio(q = quality) { const r = basePixelRatio(q); return lowSpec ? Math.min(r, LOWSPEC_RATIO) : r; }
function shadowWanted(q = quality) { return q !== 'low'; }
function postWanted(q = quality) { return q === 'high' && !lowSpec; }
function custCap() { return lowSpec ? 6 : 11; }      // 동시에 매장에 있는 손님 상한 (저사양: 절반 이하)
function walkerCap() { return lowSpec ? 4 : 8; }     // 광장 행인 상한

/* ================= 다국어 (i18n) ================= */
let LANG = settings.lang || 'en';
function langTable() { return tableFor(LANG); }
function applyLang() {
  const t = langTable();
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = el.dataset.i18n;
    if (k === 'settingsSub' || k === 'newGameSub' || k === 'quitSub') { if (t[k]) el.textContent = t[k]; return; }
    if (t[k]) el.textContent = t[k];
  });
  document.documentElement.lang = LANG;
  for (const id of ['langSel', 'langSel2']) { const el = $(id); if (el) el.value = LANG; }
  if (G && G.phase !== 'title') updateHUD(true);
}
function setLang(code) {
  LANG = T[code] ? code : 'en';
  settings.lang = LANG;
  saveSettings();
  applyLang();
  if (T[code]) {
    toast(LANG === 'ko' ? `언어: ${(LANGS.find((l) => l[0] === LANG) || ['', ''])[1]}` : `Language: ${(LANGS.find((l) => l[0] === LANG) || ['', ''])[1]}`);
  } else {
    toast('Translation for this language is not ready yet — showing English.', 'info');
  }
}
function initLang() {
  const opts = LANGS.map(([c, n]) => `<option value="${c}">${n}</option>`).join('');
  for (const id of ['langSel', 'langSel2']) { const el = $(id); if (el) { el.innerHTML = opts; el.value = LANG; el.addEventListener('change', () => setLang(el.value)); } }
  applyLang();
}


function setQuality(q) {
  quality = q;
  settings.quality = q;
  renderer.setPixelRatio(effectivePixelRatio(q));
  renderer.shadowMap.enabled = shadowWanted(q);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  usePost = postWanted(q);
  if (typeof composer !== 'undefined') sizePost();
  applyLowSpecVisuals();
  return quality;
}
renderer.setPixelRatio(effectivePixelRatio(settings.quality));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
renderer.shadowMap.enabled = shadowWanted(settings.quality);
renderer.shadowMap.type = THREE.PCFShadowMap;
// 그림자 맵은 6프레임에 한 번만 갱신 (매 프레임 씬 전체 재렌더 방지)
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.045, 240);

/* ================= 후처리 (은은한 블룸) ================= */
const composer = new EffectComposer(renderer);
// Phase A: 후처리 렌더타깃에 4x MSAA — high 품질에서 계단·먼 라인이 자글자글 떨리던 문제 완화
try { composer.renderTarget1.samples = 4; composer.renderTarget2.samples = 4; } catch (e) {}
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(Math.round(window.innerWidth * 0.55), Math.round(window.innerHeight * 0.55)), 0.18, 0.55, 0.94);
composer.addPass(bloom);
let usePost = postWanted(settings.quality);
function sizePost() {
  const w = window.innerWidth, h = window.innerHeight;
  composer.setSize(w, h);
  // 블룸은 뷰포트의 55% 해상도로만 계산 — 보기엔 거의 같고 GPU 부하는 절반 이하
  try { bloom.setSize(Math.round(w * 0.55), Math.round(h * 0.55)); } catch (e) {}
}
sizePost();
camera.rotation.order = 'YXZ';
scene.add(camera);

/* ================= 웹폰트 로드 대기 ================= */
// 3D 간판·라벨·POS 텍스처는 캔버스에 글자를 직접 그려 굽기 때문에, 웹폰트가 도착하기 전에
// 월드를 만들면 그 글자들이 시스템 글꼴(바탕체/돋움)로 굳어버린다.
// → Pretendard(한글·숫자) · Playfair Display(영문 장식)를 먼저 받고 나서 월드를 만든다.
async function waitForFonts(timeoutMs = 6000) {
  if (!document.fonts || !document.fonts.load) return false;
  const wanted = [
    '400 24px Pretendard', '600 24px Pretendard', '700 24px Pretendard',
    '400 32px "Playfair Display"', '500 32px "Playfair Display"', '600 32px "Playfair Display"',
  ];
  const limit = new Promise((res) => setTimeout(() => res(false), timeoutMs));
  let ok = false;
  try {
    const load = Promise.all(wanted.map((f) => document.fonts.load(f, '가A').catch(() => [])))
      .then(() => wanted.every((f) => { try { return document.fonts.check(f); } catch (e) { return false; } }));
    ok = await Promise.race([load, limit]);
    await Promise.race([document.fonts.ready, limit]);
  } catch (e) { ok = false; }
  return !!ok;
}
const FONTS_READY = await waitForFonts();
if (!FONTS_READY && document.fonts && document.fonts.ready) {
  // 드물게 제한 시간 안에 못 받은 경우: 폰트가 도착하면 세션당 한 번만 새로고침해 텍스처를 다시 굽는다.
  document.fonts.ready.then(() => {
    try {
      if (!sessionStorage.getItem('mgd_preview_449c7bc_grand-dept-font-reload')) {
        sessionStorage.setItem('mgd_preview_449c7bc_grand-dept-font-reload', '1');
        location.reload();
      }
    } catch (e) {}
  });
}

preloadPeople();
const W = buildStore(scene, renderer);
/* P0: 층별 GLB 사용 키 맵 — 월드 빌드 직후 1회 계산한다.
   · 진열대·장식: 각 층 그룹 안의 glbMount:KEY / glb:KEY 홀더 이름에서 수집
   · 상품: PRODUCT_GLB[pid] 키를 그 상품 브랜드 부스의 floorId 로 매핑 */
function buildGLBFloorMap() {
  const map = {};
  const add = (k, f) => { if (!k) return; (map[k] = map[k] || []).push(f); };
  for (const [fid, g] of Object.entries(W.floorGroups || {})) {
    if (!g) continue;
    g.traverse((o) => {
      const n = o.name || '';
      if (n.startsWith('glbMount:')) add(n.slice(9), fid);
      else if (n.startsWith('glb:')) add(n.slice(4), fid);
    });
  }
  const brandFloors = {};
  for (const b of (W.booths || [])) { if (!b.brand || !b.floorId) continue; (brandFloors[b.brand] = brandFloors[b.brand] || new Set()).add(b.floorId); }
  for (const p of PRODUCTS) {
    const m = PRODUCT_GLB[p.id];
    if (!m) continue;
    const fs = brandFloors[p.brand];
    if (fs && fs.size) for (const f of fs) add(m[0], f); else add(m[0], null);
  }
  for (const k of Object.keys(map)) map[k] = [...new Set(map[k])];
  return map;
}
const GLB_FLOOR_MAP_SIZE = registerGLBFloorMap(buildGLBFloorMap());
const _glbFloorQueued = new Set();
/* 현재 층 키를 큐 뒤에 덧붙인다 — 이미 받은/대기 중인 키는 건너뛴다 */
function preloadGLBsForFloor(fid) {
  if (/[?&]noglb=1/.test(location.search)) return 0;
  const keys = glbFloorKeys(fid).filter((k) => !_glbFloorQueued.has(k));
  for (const k of keys) _glbFloorQueued.add(k);
  if (keys.length) preloadGLBs(keys);
  return keys.length;
}
// 실사형 CC0 .glb 1차 교체분 — 진열대(우선) → 핵심 상품 순으로 백그라운드 로딩(준비 전엔 기존 코드 메시가 폴백)
// 게임이 실제로 시작된 뒤(타이틀 해제) **현재 층 우선**으로 백그라운드 로딩한다(다른 층 키는 그 층에 들어갈 때).
let _glbBooted = false;
const _glbBootTimer = setInterval(() => {
  if (_glbBooted) return;
  try {
    if (G && G.phase && G.phase !== 'title' && !/[?&]noglb=1/.test(location.search)) {
      _glbBooted = true; clearInterval(_glbBootTimer);
      preloadGLBsForFloor(currentFloorId());
    }
  } catch (e) { /* noop */ }
}, 600);

/* 그림자 캐스터 정리 — addBox 기본값이 castShadow=true 라서 손톱만한 장식·트림·진열 소품까지
   수천 개가 그림자 맵에 매번 다시 그려졌다(실측 3,984개). 화면에 보이는 그림자에 영향이 없는
   작은 메시(월드 바운딩 반경 < 0.5m)는 캐스터에서 뺀다. 사람·스킨드 메시는 유지. */
function pruneShadowCasters(root) {
  let cut = 0;
  const s = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.castShadow || o.isSkinnedMesh || o.isInstancedMesh) return;
    const g = o.geometry;
    if (!g) return;
    if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch (e) { return; } }
    if (!g.boundingSphere) return;
    o.getWorldScale(s);
    const r = g.boundingSphere.radius * Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z));
    if (r < 0.5) { o.castShadow = false; cut++; }
  });
  return cut;
}
const SHADOW_CASTERS_CUT = pruneShadowCasters(scene);

/* 셰이더 워밍업 — 처음 그 층에 올라갈 때 새 재질 셰이더를 그 자리에서 컴파일하며
   화면이 1~2초 멈추던 문제. 플레이 중에 층별로 하나씩 미리 컴파일해 둔다. */
const WARMUP = { i: 0, done: false };
function warmupShadersStep() {
  if (WARMUP.done) return;
  const ids = FLOORS.map((f) => f.id);
  if (WARMUP.i >= ids.length) { WARMUP.done = true; return; }
  const g = W.floorGroups[ids[WARMUP.i++]];
  if (!g) return;
  const prev = g.visible;
  g.visible = true;
  try { renderer.compile(scene, camera); } catch (e) {}
  g.visible = prev;
}
const weatherFX = new WeatherFX(scene);
const audio = new GameAudio();
const nav = new NavWorld({ x1: -26.0, x2: 26.0, z1: -36.0, z2: 40.5 }, 0.5);
nav.rebuild(W.colliders);
const GAME = {
  scene, G: null, nav,
  get customers() { return G.customers; },
  get time() { return G.time; },
  get player() { return player; },
  get ambient() { return AMBIENT; },
  speedScale: 1,
};

function rebuildNav() {
  nav.rebuild(W.colliders);
  // 경로 재탐색은 A* 라 손님 수만큼 비싸다 — 여기서 전부 돌리지 않고 프레임에 나눠 처리한다
  if (typeof G !== 'undefined' && G.customers) for (const c of G.customers) if (c && c.repath && c.moving) queueRepath(c);
}
const repathQueue = [];
function queueRepath(c) { if (c && repathQueue.indexOf(c) < 0) repathQueue.push(c); }
function drainRepath(budget = 2) {
  let n = 0;
  while (repathQueue.length && n < budget) {
    const c = repathQueue.shift();
    if (!c || !c.alive || !c.moving || !c.repath) continue;
    c.repath(); n++;
  }
}

/* ================= 상태 ================= */
const $ = (id) => document.getElementById(id);
/* 손맛 연출 — 부유 팝업은 정해진 슬롯을 돌려 쓴다(DOM 누수·렉 방지), 콤보는 2.8초 창 */
const popupFX = new FloatingFX($('popups'));
const comboMeter = new ComboMeter($('comboMeter'));
const G = {
  phase: 'title',
  time: 0,
  day: 1,
  dayElapsed: 0,
  dayLength: 480,
  money: 50000,
  pt: 0,
  rep: 4.0,
  storeName: 'MAISON LUMIÈRE',
  saveName: '1호점 플레이',
  zones: { starter: true, fashion: false, food: true, floor2: false, floor3: false, floor4: false, floor5: false, b1: false },
  // MGD-006 1F A안 — 1F 단계 확장 단일 권위(1..4). G.zones.fashion 은 여기서 파생되는 호환 플래그(이중 권위 금지)
  f1Stage: 1, f1Legacy: null, f1LastTx: null,
  floors: { '1F': true, '2F': false, '3F': false, '4F': false, '5F': false, 'B1': false, 'B2': false },
  restrooms: {},
  season: 'spring',
  weather: 'clear',
  placing: null,
  brands: new Set(['lumiere']),
  staff: { stocker: null },
  lastStaffFire: null,   // FB-012-FIX-01: 마지막 직원 해고 결과(성공/중단 사유) — 오류 메시지 표시·QA 확인용
  boothStaff: {},
  open: false,
  closing: false,
  lastCall: false,
  lastCallEmpty: false,
  closeDeadline: 0,
  lastSaveAt: 0,
  saveNote: '',
  loungeLevel: 1,
  cctvUnits: [], cctvStock: 0, props: [], propStock: {}, brandStyle: {},
  seasonForce: null,   // d21: 마스터 모드 4계절 즉시 전환 — 강제할 계절 id(없으면 날짜 기준 계절)
  decor: new Set(),
  cctv: new Set(),
  popup: null,
  transport: { escalator: false, elevator: false },
  parkingCap: 4,
  registers: [],
  customers: [],
  cars: [],
  boxes: [],
  orders: [],
  timers: [],
  sale: { active: false, until: 0, usedDay: 0 },
  vipDone: 0, vipSeq: 0,            // Phase C: VIP 퍼스널 쇼핑 완료 횟수 · 고유 uid 발급 순번
  rewards: {},                      // Phase C: 고유 키 기반 중복 지급 방지 기록 (key -> { day, at })
  unlocked: new Set(),              // Phase C: VIP 보상으로 해금된 특별 장식 kind
  holding: null,
  shopOpen: true,
  stats: { served: 0, lost: 0, sales: 0, gift: 0, vip: 0, food: 0, caught: 0, stolen: 0, stolenLoss: 0, pt: 0, tips: 0, dayPt: 0, daySales: 0, dayServed: 0, dayGift: 0, dayCaught: 0, dayStolen: 0, dayStolenLoss: 0, dayGoods: 0, dayFloorSales: 0, dayGiftTip: 0, dayPopBonus: 0, dayVipPay: 0, dayOpenRunServed: 0, dayOpenRunBonus: 0, dayOpenRunQty: 0, openRunServed: 0, openRunBonus: 0, openRunQty: 0,
    // P0-02 판매 통계 분리 — 누적/일간 (기존 sales 금액·건수 혼용은 legacy.salesMixed 로 보존)
    payCount: 0, itemQty: 0, servedCustomers: 0, goodsSales: 0, autoSalesCount: 0, autoSalesAmount: 0, vipGoodsSales: 0, vipBonusSales: 0, vipServiceCount: 0, otherIncome: 0, cashExpense: 0, cogs: 0, inventoryLoss: 0, cashLoss: 0, stolenItems: 0, returns: 0,
    dayPayCount: 0, dayItemQty: 0, dayServedCustomers: 0, dayAutoCount: 0, dayAutoAmount: 0, dayVipGoods: 0, dayVipBonus: 0, dayVipServiceCount: 0, dayOtherIncome: 0, dayCashExpense: 0, dayCogs: 0, dayInventoryLoss: 0, dayCashLoss: 0, dayStolenItems: 0, dayReturns: 0, dayReturnsOverflow: 0, dayWages: 0, dayPopFee: 0 },
  // P0-05: 마감 완료한 날 — 같은 날 마감(인건비·보상) 중복 처리 금지
  dayClosed: 0,
  // P0-02: 구버전 오염 값 보존 (legacy.salesMixed 등) — 근거 없이 복원하지 않음
  legacy: {},
  // P0 R3: 저장 리비전(saveRev: 일반 저장마다 +1) · 복구 세대(recoveryEpoch: -prev/백업 롤백에만 +1)
  saveRev: 0,
  recoveryEpoch: 0,
  saveMetaBlocked: false,
  saveBlocked: false,
  saveRefused: false, saveRefuseReason: null,   // MGD-006 P1-1: future_version·legacy_backup_failed 등 원본 보존형 저장 거부 — 지속 경고·confirm 대상(원본 보존 로직은 그대로)
  saveConfirmBlocked: false,   // MGD-006 P1-2(R3): 저장 실패 중 confirm 취소·억제·예외로 거래를 차단한 상태 — 정상 저장 시 초기화
  lastSaveResult: null,
  staleTimersDropped: 0,
  staleOrdersBlocked: 0,
  lastMapPrune: null,
  // P0 공통: 거래 ID·현금 원장·재고 이동/반환·임시 보관 상태
  inv: Econ.createEconomyState(50000),
  nextCarAt: 6,
  hover: null,
  speedScale: 1,
  pendingLost: 0,
  lastDaySummary: null,
  prices: {},
  priceRejects: 0,
  reliefDay: 0,
  quest: null,
  theme: 'cream',
  difficulty: 'normal',
  region: 'city',
  wholesale: { day: 0, map: {} },
};

GAME.G = G;
/* ================= MGD-006 1F A안 — 1F 단계 상태(단일 권위) =================
   · G.f1Stage(1..4) + G.f1Legacy('fashion'|'starter'|null) → f1UnlockedStage() 가 실제 개방 단계.
   · G.zones.fashion 은 f1UnlockedStage() >= 4 에서 파생되는 호환 플래그다(2F/B1 개방 조건은 현행 fashion 기준 유지).
   · nav.l0Gate: 잠긴 단계 구역(인클레이브 밖 스타터·명품관)은 1F 통행 불가(pathfind inRegion). */
function f1StageDef(stage) { return F1_STAGES[Math.max(0, Math.min(F1_STAGES.length - 1, (Number(stage) || 1) - 1))]; }
function f1UnlockedStage() { return f1UnlockedStatus(G.f1Stage, G.f1Legacy); }
function f1DeriveZones() { G.zones.fashion = f1UnlockedStage() >= 4; return G.zones.fashion; }
function f1NextStage() { return Math.min(F1_STAGES.length, f1UnlockedStage() + 1); }
function f1ApplyWorld(opts) {
  const st = f1UnlockedStage();
  if (W.applyF1Stage) W.applyF1Stage(st, opts || {});
  return st;
}
nav.l0Gate = (x, z) => f1StageGate(x, z, f1UnlockedStage());
nav.rebuild(W.colliders);
const STATS_TEMPLATE = JSON.parse(JSON.stringify(G.stats));

const STAFF_SPEC = {
  cashier: [
    { grade: 1, name: '수습', cost: 40000, wage: 8000, speed: 1.7, color: '#6b6257', desc: '느린 스캔 · 기본 응대' },
    { grade: 2, name: '숙련', cost: 70000, wage: 12000, speed: 1.0, color: '#243447', desc: '안정적인 스캔 · 포장 가능' },
    { grade: 3, name: '베테랑', cost: 110000, wage: 18000, speed: 0.55, color: '#2b2a33', desc: '초고속 · 선물포장/VIP 응대' },
  ],
  stocker: [
    { grade: 1, name: '수습', cost: 35000, wage: 8000, speed: 1.45, color: '#6b6257', desc: '느린 진열 · 기본 보충' },
    { grade: 2, name: '숙련', cost: 60000, wage: 12000, speed: 0.95, color: '#243447', desc: '빠른 진열 · 자동 보충' },
    { grade: 3, name: '베테랑', cost: 95000, wage: 18000, speed: 0.55, color: '#2b2a33', desc: '초고속 · 박스 처리 전문' },
  ],
};

/* 부스별 전용 캐셔 — 부스 하나당 한 명, 카운터 뒤에 상주 */
/* 난이도 — 인내심·도매가·도난·인건비 */
const DIFFICULTY = {
  // 도난율 밸런스(계산 정상화 후) — 예전 0.022/0.055/0.095 는 계산 매출 없이 잔고만 축나던 과도한 수치
  easy: { label: '쉬움', patience: 1.35, price: 0.9, theft: 0.010, wage: 0.85, sens: 0.8 },
  normal: { label: '보통', patience: 1.0, price: 1.0, theft: 0.026, wage: 1.0, sens: 1.0 },
  hard: { label: '어려움', patience: 0.75, price: 1.12, theft: 0.050, wage: 1.2, sens: 1.35 },
};
const diff = () => DIFFICULTY[G.difficulty] || DIFFICULTY.normal;

const BOOTH_STAFF = [
  { grade: 1, name: '수습', cost: 15000, wage: 2500, speed: 1.85, desc: '느린 스캔 · 기본 응대' },
  { grade: 2, name: '숙련', cost: 30000, wage: 4200, speed: 1.1, desc: '안정적인 스캔 · 선물 포장' },
  { grade: 3, name: '베테랑', cost: 48000, wage: 6500, speed: 0.6, desc: '초고속 · 포장·VIP 응대' },
];

/* ================= 마스터 확인 모드 (?master=1 · 이름 master) =================
   전 층·전 브랜드 해금 상태를 눈으로 확인하는 검수용 모드.
   · 일반 플레이 세이브(grand-dept-save-v1)를 절대 덮어쓰지 않는다 — 저장 키를 분리하고 자동 저장을 끈다.
   · 층/구역 해금은 실제 계약 경로(buyExpansion)를 그대로 태워 가벽·조명·내비·층 레일까지 정상 상태가 된다. */
const MASTER_NAME = 'master';
const WANT_MASTER = (() => {
  try {
    const v = new URLSearchParams(location.search).get('master');
    return v !== null && !['0', 'false', 'no', 'off'].includes(String(v).toLowerCase());
  } catch (e) { return false; }
})();
let MASTER = WANT_MASTER;
function isMasterName(n) { return String(n || '').trim().toLowerCase() === MASTER_NAME; }
const MASTER_EXPANSIONS = ['fashion', 'floor2', 'b1', 'floor3', 'floor4', 'floor5', 'b2', 'parking2', 'parking3', 'escalator', 'elevator'];

const EXPANSIONS = {
  fashion: { label: '1F 명품관 오픈', price: 35000, type: 'zone', zone: 'fashion', desc: '유리 가벽이 열리고 매장 면적이 넓어집니다.' },
  floor2: { label: '2F 패션관 오픈', price: 120000, type: 'zone', zone: 'floor2', floor: '2F', requires: ['fashion'], desc: '계단이 열리고 2F 패션관이 열립니다.' },
  floor3: { label: '3F 리빙·가전관 오픈', price: 160000, type: 'zone', zone: 'floor3', floor: '3F', requires: ['floor2'], desc: '엘리베이터로 3F 리빙·가전관이 열립니다.' },
  floor4: { label: '4F 컬처·키즈관 오픈', price: 210000, type: 'zone', zone: 'floor4', floor: '4F', requires: ['floor3'], desc: '도서·토이·문구·키즈 매장이 열립니다.' },
  floor5: { label: '5F 영화관·VIP 라운지 오픈', price: 280000, type: 'zone', zone: 'floor5', floor: '5F', requires: ['floor4'], desc: '매표소·팝콘·상영관 입구·VIP 라운지가 열립니다.' },
  b1: { label: 'B1 푸드코트·식품관 오픈', price: 140000, type: 'zone', zone: 'b1', floor: 'B1', requires: ['fashion'], desc: '베이커리·델리·그로서·스시와 식당가가 열립니다.' },
  b2: { label: 'B2 지하 주차장 오픈', price: 60000, type: 'zone', zone: 'b2', floor: 'B2', desc: '지하 주차 16면 · 손님 유입이 늘어납니다.' },
  parking2: { label: '주차장 확장 (4 → 8면)', price: 25000, type: 'parking', cap: 8, desc: '주차 대수가 늘어 손님이 더 자주 옵니다.' },
  parking3: { label: '주차장 확장 (8 → 12면)', price: 60000, type: 'parking', cap: 12, requires: ['parking2'], desc: 'VIP 방문 확률이 함께 올라갑니다.' },
  escalator: { label: '에스컬레이터 설치', price: 60000, type: 'transport', id: 'escalator', requires: ['floor2'], desc: '2층 이동 속도 +45% · 2층 방문 증가' },
  elevator: { label: '엘리베이터 설치 (B2~5F)', price: 90000, type: 'transport', id: 'elevator', requires: ['floor2'], desc: 'E키·층 선택 패널로 B2~5F 즉시 이동' },
};

/* ================= 손님 리뷰 · 돌발 이벤트 · 프로모션 ================= */
G.reviews = [];
G.rating = 4.0;
G.trouble = null;
G.troubleCool = 40;
G.security = 0;
G.promo = { active: false, threshold: 100000, given: 0, spent: 0 };
G.alerts = [];

const player = {
  pos: new THREE.Vector3(0, 0, 13.5),
  yaw: 0, pitch: -0.02, floor: 0, eye: 1.63, radius: 0.3,
  vel: new THREE.Vector3(), walkPhase: 0, stepAcc: 0, bob: 0, moving: false, sprint: false,
  jumpY: 0, vy: 0, grounded: true,
  third: false,
  crouch: false, eyeCur: 1.63,
};



/* ================= 시간대 하늘 · 자연광 ================= */
let skyDay = null, skyDusk = null, lastSkyKey = '';
function hourNow() {
  const total = 10 * 60 + (G.dayElapsed / G.dayLength) * 12 * 60;
  return (Math.floor(total / 60) % 24) + (total % 60) / 60;
}
/* 시간(소수) → 'HH:MM' — 정산 영수증 영업시간 표기(조기 마감 시각 포함) */
function clockHHMM(h) {
  const t = Math.round((Number(h) || 0) * 60);
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
function applySkyTime(force) {
  if (!W.sky || G.phase === 'title') return;
  const h = hourNow();
  const key = h.toFixed(1);
  if (!force && key === lastSkyKey) return;
  lastSkyKey = key;
  if (!skyDay) { skyDay = skyTex(false); skyDusk = skyTex(true); }
  // 10~16시 낮, 16~18시 노을, 18~20시 황혼, 20시 이후 밤
  let bg, fog, sunC, sunI, tint, duskMap = false;
  if (h < 16.2) { bg = 0xa9cbe8; fog = 0xc2d4e2; sunC = 0xfff4dc; sunI = 1.45; tint = 0xffffff; }
  else if (h < 18.2) { bg = 0xe0b487; fog = 0xd9bb98; sunC = 0xffca8a; sunI = 0.8; tint = 0xfff0d8; duskMap = true; }
  else if (h < 19.6) { bg = 0x6a5566; fog = 0x6a5a64; sunC = 0xff9a68; sunI = 0.5; tint = 0xd8c8d0; duskMap = true; }
  else { bg = 0x0d1220; fog = 0x1a2030; sunC = 0x9ab0d0; sunI = 0.22; tint = 0x8a96b8; duskMap = true; }
  if (W.sky.material) {
    const map = duskMap ? skyDusk : skyDay;
    if (W.sky.material.map !== map) { W.sky.material.map = map; W.sky.material.needsUpdate = true; }
    W.sky.material.color.setHex(tint);
  }
  if (scene.background && scene.background.isColor) scene.background.setHex(bg);
  if (scene.fog) scene.fog.color.setHex(fog);
  if (W.sun) { W.sun.color.setHex(sunC); W.sun.intensity = sunI; }
  if (W.hemi) W.hemi.intensity = (h >= 19.6 ? 0.05 : h >= 18.2 ? 0.12 : 0.2) * (lowSpec ? LOWSPEC_HEMI_BOOST : 1);
  if (W.outdoorAmb) W.outdoorAmb.intensity = h >= 19.6 ? 0.05 : h >= 18.2 ? 0.25 : 0.55;
  // 도심 빌딩 창문은 밤에만 켜진다 (낮에는 반사만)
  if (W.cityMats) {
    const em = h >= 19.2 ? 0.62 : h >= 17.8 ? 0.3 : 0.04;
    for (const m of W.cityMats) if (m.emissiveIntensity !== em) m.emissiveIntensity = em;
  }
  // ── 밤에도 백화점 실내는 환하고 따뜻하게 (제보 26)
  //    예전엔 해가 지면 실내 조명까지 같이 어두워져 매장이 갈색으로 죽었다.
  //    해가 진 뒤 실내 조명은 오히려 조금 올린다.
  const innerK = h >= 19.6 ? 1.18 : h >= 18.2 ? 1.08 : 1;
  if (W.interiorK !== innerK) {
    W.interiorK = innerK;
    const lifts = [];
    for (const arr of Object.values(W.floorLights || {})) if (Array.isArray(arr)) lifts.push(...arr);
    for (const arr of Object.values(W.lights || {})) if (Array.isArray(arr)) lifts.push(...arr);
    for (const l of lifts) {
      const base = l.userData && (l.userData.max != null ? l.userData.max : l.userData.baseI);
      if (base == null) continue;
      if (l.intensity <= 0.0001) continue;     // 꺼 둔 존 조명은 그대로
      if (l.userData.max == null) l.userData.baseI = base;
      l.intensity = base * innerK;
    }
  }
}

/* ================= 리뷰 · 별점 ================= */
function zoneLabelOf(x, z) {
  if (z < -9.0) return '명품관 갤러리';
  if (x < -6.9) return '뷰티관';
  if (x > 3.2 && x < 8.6 && z > 2.6 && z < 8.2) return '명품관';
  if (Math.abs(x) < 3.4 && z > 10) return '로비';
  return '매장';
}
function restroomScore() {
  const st = restState('1F');
  if (!st || !st.open) return -0.6;
  let s = 0.4;
  if (st.bidetMen || st.bidetWomen) s += 0.35;
  if (st.dryer) s += 0.1;
  if (st.powder) s += 0.1;
  if ((st.men || 0) + (st.women || 0) >= 4) s += 0.15;
  return s;
}
function reviewText(c, stars) {
  const bits = [];
  const zone = zoneLabelOf(c.pos.x, c.pos.z);
  if (stars >= 4.5) {
    bits.push(['쇼핑하기 좋은 매장이에요. 직원분들도 친절하고 동선이 편했어요.',
      '인테리어가 정말 고급스러워요. 사진 찍고 싶을 정도!',
      '진열이 깔끔하고 물건도 다양해서 또 오고 싶네요.'][Math.floor(Math.random() * 3)]);
  } else if (stars >= 3.5) {
    bits.push(['전반적으로 무난했어요. 나쁘지 않습니다.',
      '매장은 예쁜데 사람이 조금 많았어요.',
      '가격대비 괜찮아요. 다음에 또 들를게요.'][Math.floor(Math.random() * 3)]);
  } else if (stars >= 2.5) {
    bits.push(['계산 줄이 너무 길어서 오래 기다렸어요.',
      '화장실이 조금 아쉬웠어요.',
      '매장이 조금 휑한 느낌이었어요.'][Math.floor(Math.random() * 3)]);
  } else {
    bits.push(['불친절하고 매장이 어수선했어요. 별로였습니다.',
      '진상 손님이 있어도 아무도 제지하지 않더라고요.',
      '다시는 안 올 것 같아요.'][Math.floor(Math.random() * 3)]);
  }
  if (c.waitedLong) bits.push('계산이 오래 걸렸어요.');
  if (c.sawTrouble) bits.push('매장에서 소란이 있었는데 정리가 안 됐어요.');
  if (G.promo.active && c.gotGift) bits.push('사은품 이벤트 좋았어요!');
  if (restroomScore() > 0.7 && stars >= 4) bits.push('화장실도 깨끗했어요.');
  return `${zone} · ${bits.join(' ')}`;
}
function addReview(c) {
  const queuePain = Math.min(1.2, (c.waitedLong ? 0.7 : 0) + (c.sawTrouble ? 0.8 : 0));
  let score = 3.6 + restroomScore() * 0.5 + (G.zones.food ? 0.2 : 0) - queuePain + (G.decor.size * 0.04) + (G.security ? 0.15 : 0) + (G.promo.active ? 0.1 : 0);
  if (G.trouble && !G.trouble.resolved) score -= 0.7;
  const stars = Math.max(1, Math.min(5, Math.round(score * 2) / 2));
  G.rating = Math.max(1, Math.min(5, G.rating * 0.86 + stars * 0.14));
  G.reviews.unshift({ stars, text: reviewText(c, stars), day: G.day, name: c.reviewName || '손님' });
  if (G.reviews.length > 24) G.reviews.pop();
  pushAlert('review', `새 리뷰 ${'★'.repeat(Math.round(stars))} — ${G.rating.toFixed(1)}점`, 8);
}

/* ================= 진상 손님 · 보안 ================= */
/* P1-1: 진상 손님 경고 스프라이트 정리 — 제지·방치 타임아웃·정리 공용 */
function clearTroubleCustomer(c) {
  if (!c) return;
  if (c.warnSprite) {
    try { c.group.remove(c.warnSprite); if (c.warnSprite.material) c.warnSprite.material.dispose(); } catch (e) {}
    c.warnSprite = null;
  }
}
/* P1-1: G.trouble 상태 정리(마감·층 정리·손님 일괄 제거 공용) — 다음 날 칩 잔존·뒤늦은 별점 감점 방지 */
function clearTroubleState() {
  if (!G.trouble) return;
  clearTroubleCustomer(G.trouble.customer);
  G.trouble = null;
}
function spawnTrouble() {
  if (G.trouble) return null;
  const c = new Customer(GAME, { shady: true });
  c.group.position.set(-2 + Math.random() * 4, 0, 14.2);
  c.layer = 0;
  c.trouble = true;
  c.state = 'trouble';
  c.speed = 0.7;
  G.customers.push(c);
  // P1-1: enterStore(c) 는 state 를 'enter' 로 덮어쓰고 쇼핑 콜백 체인을 걸어,
  //   방치 타임아웃 뒤에도 'enter'·정지 상태로 매장에 영구 잔존하게 만들었다.
  //   진상 손님은 입구에서 진상 전용 상태('trouble') 그대로 목표 지점까지 걸어간다.
  const spots = [[-0.5, 8.5], [2.6, 6.4], [-8.4, 7.4], [-6.2, 3.4], [6.6, 4.2], [-10.6, 2.6]];
  // 이미 서 있는 손님·줄과 겹치지 않는 자리를 고른다
  const free = spots.filter(([x, z]) => !G.customers.some((o) => o.alive && Math.hypot(o.pos.x - x, o.pos.z - z) < 1.8));
  const [tx, tz] = (free.length ? free : spots)[Math.floor(Math.random() * (free.length || spots.length))];
  later(0.3, () => { if (c.alive && c.state === 'trouble' && !c._leaving && !c.goTo(tx, tz, 0)) c.pos.set(tx, 0, tz); });
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: warnTex(), transparent: true, depthWrite: false }));
  spr.scale.set(0.62, 0.62, 1);
  spr.position.set(0, 2.15, 0);
  c.group.add(spr);
  c.warnSprite = spr;
  G.trouble = { customer: c, t: 0, resolved: false, handledBy: null };
  pushAlert('trouble', '진상 손님 발생 — 매장을 어지럽히고 있어요', 14);
  toast('<b>진상 손님</b>이 나타났습니다! 가까이 가서 <b>E</b>로 제지하거나 보안요원을 부르세요');
  audio.error && audio.error();
  return c;
}
function resolveTrouble(by) {
  if (!G.trouble || G.trouble.resolved) return;
  const t = G.trouble;
  t.resolved = true;
  t.handledBy = by;
  const c = t.customer;
  if (c && c.alive) {
    c.bubble(by === 'player' ? '죄송합니다…' : '다음엔 안 그러겠습니다', 2.4);
    clearTroubleCustomer(c);
    c.state = 'leave';
    later(1.2, () => leaveStore(c));
  }
  G.rep = Math.min(10, G.rep + (by === 'player' ? 0.6 : 0.4));
  G.rating = Math.min(5, G.rating + (by === 'player' ? 0.12 : 0.08));
  G.stats.troubleHandled = (G.stats.troubleHandled || 0) + 1;
  pushAlert('ok', by === 'player' ? '진상 손님 제지 완료 — 평판 +' : '보안요원이 진상 손님을 안내했습니다', 8);
  toast(by === 'player' ? '진상 손님을 제지했습니다 · 평판 +0.6' : '보안요원이 진상 손님을 처리했습니다 · 평판 +0.4');
  later(2.0, () => { if (G.trouble === t) G.trouble = null; });
}
function updateTrouble(dt) {
  // 보안요원 자동 처리
  if (G.trouble && !G.trouble.resolved && G.security > 0) {
    const c = G.trouble.customer;
    if (c && c.alive) {
      const d = Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z);
      G.trouble.secT = (G.trouble.secT || 0) + dt * (1 + G.security * 0.35);
      if (G.trouble.secT > 6 || d < 4.2) resolveTrouble('security');
    }
  }
  if (G.trouble && !G.trouble.resolved) {
    G.trouble.t += dt;
    const c = G.trouble.customer;
    if (c && c.alive && Math.random() < dt * 0.5) c.bubble(['아 뭐야', '비켜', '여기 물건 왜 이래'][Math.floor(Math.random() * 3)], 1.8);
    for (const o of G.customers) if (o !== c && o.alive && Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < 3.4) o.sawTrouble = true;
    if (G.trouble.t > 40) {
      G.trouble.resolved = true;
      G.rating = Math.max(1, G.rating - 0.3);
      pushAlert('bad', '진상 손님을 방치해 별점이 떨어졌습니다', 10);
      toast('진상 손님을 방치해 별점이 떨어졌습니다', 'warn');
      // P1-1: 방치 타임아웃 시 손님을 실제로 퇴장시킨다 — G.trouble 만 비우면 손님이 매장에 영구 정지로 남았다
      clearTroubleCustomer(c);
      if (c && c.alive) leaveStore(c);
      const tt = G.trouble;
      later(1.5, () => { if (G.trouble === tt) G.trouble = null; });
    }
  }
  if (!G.trouble && G.open && G.phase === 'play') {
    G.troubleCool -= dt;
    if (G.troubleCool <= 0) {
      G.troubleCool = 55 + Math.random() * 60;
      if (Math.random() < 0.55) spawnTrouble();
    }
  }
}

/* ================= 프로모션 ================= */
function buyPromo(threshold) {
  if (G.money < 30000) { toast('행사 운영비 30,000원이 필요합니다', 'warn'); return; }
  spendCash('promo', 30000, '프로모션 운영비');
  G.promo.active = true;
  G.promo.threshold = threshold;
  G.promo.given = 0;
  toast(`사은품 행사 시작 — ${fmt(threshold)} 이상 구매 시 상품권 증정`);
  updateHUD(true); renderTablet();
}
function stopPromo() {
  G.promo.active = false;
  toast('사은품 행사를 종료했습니다');
  updateHUD(true); renderTablet();
}
function applyPromoOnSale(c, total) {
  if (!G.promo.active) return 0;
  if (total < G.promo.threshold) return 0;
  const gift = 5000;
  G.promo.given += 1;
  G.promo.spent += gift;
  spendCash('promo_gift', gift, '프로모션 상품권 사은품');
  c.gotGift = true;
  G.rep = Math.min(10, G.rep + 0.05);
  pushAlert('ok', `사은품 증정 — ${fmt(total)} 구매 · 상품권 ${fmt(gift)}`, 6);
  return gift;
}

/* ================= 알림 ================= */
function pushAlert(kind, text, secs = 8) {
  G.alerts.unshift({ kind, text, until: G.time + secs });
  if (G.alerts.length > 12) G.alerts.pop();
  renderAlertBar();
}
function activeAlerts() {
  return G.alerts.filter((a) => a.until > G.time);
}
function renderAlertBar() {
  const el = $('alertBar');
  if (!el) return;
  const list = liveAlertList();
  el.innerHTML = list.slice(0, 3).map((a) => `<span class="alert-chip ${a.kind}">${a.icon} ${a.text}</span>`).join('');
  el.classList.toggle('hidden', list.length === 0);
  const dot = $('hudFoldDot');
  if (dot) dot.classList.toggle('hidden', !settings.hudFold || !list.length);
}
/* P1: 대상(진상 손님·좀도둑)까지의 거리·방향 안내 — 같은 층이면 m·8방위 화살표, 다른 층이면 층 이름 */
function guideToTarget(c) {
  const dx = c.pos.x - player.pos.x, dz = c.pos.z - player.pos.z;
  const dist = Math.hypot(dx, dz);
  if ((c.layer === undefined ? 0 : c.layer) !== player.floor) {
    const f = FLOOR_BY_ID[floorOf(c.layer === undefined ? 0 : c.layer).id] || null;
    return ` · 다른 층(${f ? f.id + ' ' + f.kr : '이동 필요'}) — 엘리베이터·에스컬레이터로 이동`;
  }
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);           // 플레이어 전방(yaw=0 → -z)
  const rx = -fz, rz = fx;                                               // 오른쪽 벡터
  const fwd = dx * fx + dz * fz, right = dx * rx + dz * rz;
  const ang = Math.atan2(dx, -dz);                                       // 북(-z)=0, 동(+x)=+90°
  const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  const sec = ((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8;
  let rel;
  if (Math.abs(fwd) < dist * 0.38) rel = right >= 0 ? '오른쪽' : '왼쪽';
  else if (fwd >= 0) rel = Math.abs(right) < dist * 0.38 ? '앞' : (right >= 0 ? '앞오른쪽' : '앞왼쪽');
  else rel = Math.abs(right) < dist * 0.38 ? '뒤' : (right >= 0 ? '뒤오른쪽' : '뒤왼쪽');
  const z = zoneLabelOf(c.pos.x, c.pos.z);
  return ` · ${z} · ${Math.round(dist)}m ${arrows[sec]}(${rel})`;
}
function liveAlertList() {
  const out = [];
  if (G.trouble && !G.trouble.resolved) {
    const c = G.trouble.customer;
    out.push({ kind: 'trouble', icon: '⚠', text: '진상 손님' + (c ? guideToTarget(c) : '') });
  }
  if (G.secEvent && !G.secEvent.done && (G.secEvent.state === 'alert' || G.secEvent.state === 'approach' || G.secEvent.state === 'auto')) {
    const c = G.secEvent.c;
    const tag = G.secEvent.state === 'alert' ? '도난 시도' : G.secEvent.state === 'auto' ? 'CCTV 감지' : '수상한 손님';
    out.push({ kind: G.secEvent.state === 'alert' ? 'bad' : 'trouble', icon: G.secEvent.state === 'alert' ? '🚨' : '👤', text: tag + (c ? guideToTarget(c) : '') + (G.secEvent.state === 'alert' ? ' · E로 제지' : '') });
  }
  // 품절 = 한 번이라도 진열됐다가 다 팔린 진열대만. 새로 입점해 아직 채우지 않은 빈 진열대는 품절로 세지 않는다
  const soldout = W.shelves.filter((s) => s.active && s.everStocked && s.items.length === 0).length;
  if (soldout > 0) out.push({ kind: 'stock', icon: '▣', text: `품절 진열대 ${soldout}곳` });
  // P1-2: 칩 인원 = 실제 화면 인원과 같은 기준(줄 선 queue + 계산대로 이동 중 toRegister + 계산대 응대 중 customer)
  //   (예전에는 r.q.length 만 세어 toRegister 를 대기로 세고 응대 중인 손님을 빼먹어 1~2명 어긋났다)
  let queues = 0;
  for (const r of G.registers) {
    if (!r.active) continue;
    queues += r.q.filter((c) => c && c.alive && (c.state === 'queue' || c.state === 'toRegister')).length;
    if (r.customer) queues += 1;
  }
  if (queues >= 3) out.push({ kind: 'queue', icon: '⏱', text: `계산 대기 ${queues}명` });
  if (!G.security && G.trouble && !G.trouble.resolved) out.push({ kind: 'bad', icon: '🛡', text: '보안요원 미고용' });
  for (const a of activeAlerts()) out.push({ kind: a.kind, icon: a.kind === 'bad' ? '✕' : a.kind === 'ok' ? '✓' : '•', text: a.text });
  return out;
}

/* ================= 사장님 캐릭터 (실사 비율 Rocketbox) ================= */
function defaultPlayerLook() {
  const c = settings.character;
  const base = PRESETS.ceo_m;
  return normalizeLook({ ...base, ...(c && c.model ? { model: c.model } : {}), role: 'player' });
}
let playerLook = defaultPlayerLook();
const playerAvatar = new THREE.Group();
playerAvatar.visible = false;
scene.add(playerAvatar);
let avatarReady = false;
function buildPlayerAvatar() {
  playerAvatar.clear();
  avatarReady = false;
  attachPerson(playerAvatar, playerLook);
  setPlayerLook(playerLook);
  const check = () => {
    if (playerAvatar.userData.skinned) { avatarReady = true; }
    else setTimeout(check, 220);
  };
  setTimeout(check, 220);
}

/* ================= 입력 ================= */
// 시선 상·하한 — 아래를 더 깊게 내려다볼 수 있게 완화(벨트 위 상품을 내려다보며 조준)
const PITCH_DOWN = -1.45, PITCH_UP = 1.2;
const keys = new Set();
let dragging = false, dragDist = 0;
let fallbackLook = AUTOMATED;
let lockTimer = null;
function pointerLocked() { return document.pointerLockElement === canvas; }
function requestLock() {
  if (AUTOMATED) { fallbackLook = true; return; }
  if (!canvas.requestPointerLock) { fallbackLook = true; return; }
  // 잠금 요청~전환 사이의 큰 movement 스파이크(카메라 천장·바닥 튐)를 미리 막는다
  lookGuard = Math.max(lookGuard, performance.now() + 380);
  lockGuardMoves = Math.max(lockGuardMoves, 6);
  try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { fallbackLook = true; }); } catch (e) { fallbackLook = true; }
  clearTimeout(lockTimer);
  lockTimer = setTimeout(() => { if (!pointerLocked()) fallbackLook = true; }, 700);
}
let lastLockFail = 0;
document.addEventListener('pointerlockerror', () => { fallbackLook = true; lastLockFail = performance.now(); });
let lookGuard = 0;
let lockGuardMoves = 0;      // 포인터락 직후 첫몇 mousemove 의 movement 스파이크(카메라 천장 튐) 무시용
let lastUnlockAt = -9999;    // 포인터락 해제 시각 — Esc 로 잠금이 풀릴 때 설정창이 같이 열리지 않게
document.addEventListener('pointerlockchange', () => {
  if (pointerLocked()) { fallbackLook = false; clearTimeout(lockTimer); lookGuard = performance.now() + 600; lockGuardMoves = 8; dragging = false; dragDist = 0; }
  else { dragging = false; dragDist = 0; lastUnlockAt = performance.now(); }
});
// HUD·버튼·모달 등 UI 요소 클릭은 카메라 드래그/포인터 잠금 재요청으로 넘기지 않는다
let uiDownAt = -9999;
const UI_SEL = 'button, a, input, select, textarea, label, option, #hud, #tablet, #startScreen, #modePicker, #settingsPanel, #dayModal, #helpPanel, #placeBar, #floorPicker, #floorRail, .modal, .panel';
document.addEventListener('pointerdown', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest(UI_SEL)) { uiDownAt = performance.now(); dragging = false; }
}, true);

function handleTabKey() {
  if (G.phase === 'tablet') { closeTablet(); return true; }
  const sp = $('settingsPanel');
  if (sp && !sp.classList.contains('hidden')) { closeSettings(); openTablet(tabletTab); return true; }
  if (G.phase === 'play' || G.phase === 'paused') { openTablet(tabletTab); return true; }
  return false;
}
/* P0: Shift+C 마감 2단계 확인 — 첫 입력 후 3초 안에 한 번 더 눌러야 마감·정산이 실행된다 */
const CLOSE_CONFIRM_MS = 3000;
let closeConfirmAt = 0;
// 캡처 단계에서 Tab 을 먼저 잡는다 — 포커스가 버튼/입력에 있어도 브라우저 탭 이동에 뺏기지 않는다
window.addEventListener('keydown', (e) => {
  const code = e.code;
  if (code === 'Tab' || e.key === 'Tab') {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    handleTabKey();
    return;
  }
  if (code === 'Escape') {
    // 포인터락 중의 Esc 는 '잠금 해제' 전용 — 같은 순간 설정창(일시정지=시계 정지)을 열지 않는다.
    //   (예전엔 Esc 로 잠금을 풀면 설정창이 따라 열려 게임이 일시정지되고, HUD 첫 클릭이 설정창에 먹혔다)
    if (pointerLocked() || performance.now() - lastUnlockAt < 400) return;
    if (G.placing) { cancelPlacement(); return; }
    if (PF.active) { cancelFreePlace(); return; }
    if (G.phase === 'tablet') { closeTablet(); return; }
    if (!$('settingsPanel').classList.contains('hidden')) { closeSettings(); return; }
    if (G.phase === 'play') { openSettings(true); return; }
    return;
  }
  if (G.phase === 'title') { if (code === 'Enter') { e.preventDefault(); startNewGame($('storeNameInput').value); } return; }
  if (G.phase === 'modal') { if (code === 'Enter') { e.preventDefault(); nextDay(); } return; }
  if (G.phase !== 'play') return;
  keys.add(code);
  if (code === 'KeyE') { e.preventDefault(); interact(); }
  if (code === 'KeyG') { e.preventDefault(); toggleWrap(); }
  if (code === 'KeyT') { e.preventDefault(); startSale(); }
  if (code === 'KeyO') { e.preventDefault(); openStore(); }
  // 🏃 오픈런 예고 바로 소환 — 준비 시간(영업 전) 테스트·마스터용 단축키
  if (code === 'KeyR') { e.preventDefault(); if (!e.repeat) forceOpenRun(); }
  // C 는 오직 앉기만 — 영업 마감은 Shift+C 로만 (키 조합·반복 입력을 확실히 분리)
  // P0: Shift+C 오입력 방지 — 3초 안에 두 번 눌러야 마감·정산이 실행된다(상단 [■ 영업 마감] 버튼은 클릭 즉시).
  if (code === 'KeyC') {
    e.preventDefault();
    if (e.shiftKey) {
      if (!e.repeat) {
        const now = performance.now();
        if (closeConfirmAt && now - closeConfirmAt < CLOSE_CONFIRM_MS) { closeConfirmAt = 0; closeStore(); }
        else { closeConfirmAt = now; toast('영업 마감 — 3초 안에 <b>Shift+C</b>를 한 번 더 누르면 정산합니다', 'info'); }
      }
    } else if (!e.repeat) { closeConfirmAt = 0; player.crouch = !player.crouch; }
  }
  // d21: 마스터 모드 — 숫자 1·2·3·4 로 봄/여름/가을/겨울 즉시 전환
  if (MASTER && (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4')) {
    e.preventDefault(); setMasterSeason(SEASONS[Number(code.slice(-1)) - 1].id);
  }
  if (code === 'KeyK') { e.preventDefault(); saveGame(true); }
  if (code === 'KeyM') toggleSound();
  if (code === 'KeyF1') { e.preventDefault(); toggleHelp(); }
  if (code === 'F2') { e.preventDefault(); payCurrent('cash'); }
  if (code === 'F3') { e.preventDefault(); payCurrent('card'); }
  if (code === 'KeyQ') dropHeld();
  if (code === 'KeyL') { e.preventDefault(); if (!e.repeat) toggleLowSpec(); }
  if (code === 'KeyV') { e.preventDefault(); toggleThird(); }
  if (code === 'Space') { e.preventDefault(); jump(); }
}, { capture: true });
window.addEventListener('keyup', (e) => keys.delete(e.code));

/* 첫 클릭·터치·키 입력에서 AudioContext 안전 초기화(자동재생 정책 · suspended → resume) */
function unlockAudio() { audio.unlock(); }
window.addEventListener('pointerdown', unlockAudio, { passive: true });
window.addEventListener('touchstart', unlockAudio, { passive: true });
window.addEventListener('keydown', unlockAudio);

canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  audio.init();
  if (performance.now() - uiDownAt < 350) return;   // HUD 클릭 직후의 잔여 캔버스 클릭 무시
  if (G.phase !== 'play') return;
  dragging = true; dragDist = 0;
  if (G.placing) return;
  // 벨트 상품을 클릭한 거라면 포인터락을 요청하지 않는다 — 클릭 스캔에서 카메라가 튀지 않게(원천 차단)
  if (beltAtEvent(e)) return;
  if (deviceAtEvent(e)) return;   // 카드 단말·현금 트레이·POS 모니터 직접 클릭 — 포인터락 요청 없이 그 자리에서 결제
  if (!pointerLocked() && performance.now() - lastLockFail > 550) requestLock();   // 실패·해제 뒤에도 다음 클릭에 재시도(fallbackLook 유지 중엔 드래그 룩)
});
window.addEventListener('mousemove', (e) => {
  if (G.phase !== 'play') return;
  if (G.placing) return;
  if (performance.now() < lookGuard) return;
  if (performance.now() - uiDownAt < 350) return;   // HUD 클릭 직후의 큰 movementX/Y 무시(카메라 튐 방지)
  let dx = e.movementX || 0, dy = e.movementY || 0;
  // 비정상 스파이크(수백~수천 픽셀 movement)는 언제나 버린다 — 포인터락 직후 카메라가 천장/바닥으로 튀던 원인
  if (Math.abs(dx) > 170 || Math.abs(dy) > 170) return;
  // 포인터락 직후 첫몇 이벤트의 큰 movement 도 한 번 더 거른다
  if (pointerLocked() && lockGuardMoves > 0) {
    lockGuardMoves--;
    if (Math.abs(dx) > 40 || Math.abs(dy) > 40) return;
  }
  dx = Math.max(-45, Math.min(45, dx)); dy = Math.max(-45, Math.min(45, dy));
  if (dragging) dragDist += Math.abs(dx) + Math.abs(dy);
  const sens = settings.sens || 1;
  if (pointerLocked()) { player.yaw -= dx * 0.0022 * sens; player.pitch -= dy * 0.0022 * sens; }
  else if (dragging && dragDist > 4) { player.yaw -= dx * 0.0028 * sens; player.pitch -= dy * 0.0028 * sens; }   // 클릭(미세 이동)과 드래그 회전을 구분
  player.pitch = Math.max(PITCH_DOWN, Math.min(PITCH_UP, player.pitch));
});
window.addEventListener('mouseup', (e) => {
  if (!dragging) return;
  dragging = false;
  if (performance.now() - uiDownAt < 350) return;
  if (G.phase !== 'play') return;
  if (G.placing) { if (dragDist < 12) commitPlacement(); return; }
  if (PF.active) { if (dragDist < 12) commitFreePlace(); return; }
  // 클릭 = 상호작용. 포인터락 전환 중(잠금 직전 첫 클릭)에도 반드시 동작하도록 상태를 가리지 않는다.
  //   Phase C: 포인터락 중에는 마우스 미세 떨림(원시 movement)이 커서 클릭이 드래그로 버려지지 않게 여유를 둔다(10 → 18px).
  if (dragDist < (pointerLocked() ? 18 : 10)) clickInteract(e);
});

/* ================= 이동 ================= */
// 차체 충돌 — 주차·주행·도로 차량을 뚫고 지나가지 못하게
function carBlocks(x, z) {
  const pad = 0.34;
  const hit = (cx, cz, hx, hz) => Math.abs(x - cx) < hx + pad && Math.abs(z - cz) < hz + pad;
  for (const car of G.cars) {
    if (!car.group || car.state === 'leave') continue;
    const p = car.group.position;
    const hl = ((car.group.userData && car.group.userData.length) || 4.3) / 2;
    const hw = ((car.group.userData && car.group.userData.width) || 1.8) / 2;
    if (hit(p.x, p.z, hw, hl)) return true;
  }
  for (const v of (G.traffic || [])) if (hit(v.x, v.z, 2.3, 1.1)) return true;
  return false;
}
function inFloorBounds(f, x, z) {
  // Phase A: 실내 층(B2·B1·2F·3F~5F)은 확장된 건물 외곽(L.floor)을 넘어 허공으로 나가지 못하게 한다
  if (f === -2) {
    // d35: B2 지하주차장은 별도 확장 외곽(L.b2) + 동쪽 램프 착지대
    if (inPRampLanding(x, z)) return true;
    return x > L.b2.x1 + 0.26 && x < L.b2.x2 - 0.26 && z > L.b2.z1 + 0.26 && z < L.b2.z2 - 0.26;
  }
  if (f === -1 || f === 1 || f === 3 || f === 4 || f === 5) {
    // d20: 엘리베이터 카 내부(서벽에 매립)까지는 들어갈 수 있게 허용 — 카 벽·포켓은 콜라이더가 막는다
    if (x > ELEV_CAB.x1 + 0.07 && x < ELEV_CAB.x2 + 0.25 && z > ELEV_CAB.z1 + 0.05 && z < ELEV_CAB.z2 - 0.05) return true;
    // d38: 화장실 블록(문틀·간판 뒤, 외벽 밖으로 파고든 내부+수유실)까지 통행 허용
    if (inRestBlock(f, x, z)) return true;
    return x > L.floor.x1 + 0.26 && x < L.floor.x2 - 0.26 && z > L.floor.z1 + 0.26 && z < L.floor.z2 - 0.26;
  }
  if (f === 0) return (Math.abs(x) < 34 && z > L.floor.z1 + 0.26 && z < 46) || inRestBlock(0, x, z);
  return true;   // 에스컬레이터·램프(2, 6)는 inRegion 이 처리
}
function playerBlocked(x, z) {
  const f = player.floor;
  if (!nav.pointFree(f, x, z, 0.29)) return true;
  if (!inFloorBounds(f, x, z)) return true;
  if (f === 0 && carBlocks(x, z)) return true;
  return false;
}
/* MGD-006: 잠긴 1F 단계 구역에 막혔을 때의 안내(5초 스로톨) */
let f1GateNoticeAt = -99;
function f1GateNotice(x, z) {
  const st = f1StageAt(x, z);
  if (!st || st <= f1UnlockedStage()) return;
  if (G.time - f1GateNoticeAt < 5) return;
  f1GateNoticeAt = G.time;
  const def = f1StageDef(st);
  toast(`<b>1F ${st}단계 구역</b>은 아직 잠금입니다 — 태블릿 &gt; 확장에서 계약하세요 (${fmt(def.cost)})`, 'warn');
  if (audio.error) audio.error();
}

/* ================= 2F 잠금 게이트 ================= */
function floor2Open() { return !!(G.floors['2F'] && G.zones.floor2); }
// 상층부(3F·4F·5F) 외관 높이 — 해금된 층수만큼 타워가 올라간다
function syncTower() {
  if (W && W.setTowerHeight) W.setTowerHeight(['3F', '4F', '5F'].filter((id) => G.floors[id]).length);
}
let lastF2Notice = -99;
function floor2LockedNotice() {
  if (G.time - lastF2Notice < 5) return;
  lastF2Notice = G.time;
  toast('<b>2F 패션관</b> 오픈 후 이용 가능합니다 — 태블릿 &gt; 확장에서 계약하세요', 'warn');
  if (audio.error) audio.error();
}
function ejectFromStair() {
  const S = nearestStair(player.pos.x, player.pos.z);
  const z = S.z2 + 0.8;
  const cx = Math.min(Math.max(player.pos.x, S.x1 + 0.6), S.x2 - 0.6);
  if (nav.pointFree(0, cx, z, 0.3)) { player.pos.x = cx; player.pos.z = z; }
  else { player.pos.x = 0; player.pos.z = 15.5; }
  player.floor = 0;
}
function syncFloor2Gate(opts = {}) {
  const open = floor2Open();
  // 2F 가 열려 있으면 에스컬레이터 입구 가벽(좌·우)을 실제로 연다
  if (open && W.openPartition) { W.openPartition('stairsL'); W.openPartition('stairsR'); }
  if (W.floor2Gate) for (const c of W.floor2Gate) c.active = !open;
  // 2F 계약 전에 계단 입구를 막던 파티션 콜라이더도 함께 푼다(에스컬레이터 램프에 갇히지 않게)
  for (const c of W.colliders) if (c.tag === 'partition-stairs') c.active = !open;
  for (const p2 of W.partitions || []) if (p2.id && p2.id.indexOf('stairs') === 0) for (const g2 of p2.groups) g2.visible = !open;
  if (!opts || !opts.skipNav) rebuildNav();
}
function updatePlayer(dt) {
  let ix = 0, iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz += 1;
  if (keys.has('KeyA')) ix -= 1;
  if (keys.has('KeyD')) ix += 1;
  if (keys.has('ArrowLeft')) player.yaw += dt * 1.7;
  if (keys.has('ArrowRight')) player.yaw -= dt * 1.7;
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const speed = player.crouch ? 1.9 : (sprint ? 5.6 : 3.6);
  // 앉기: 카메라 눈높이를 부드럽게 내린다 (1.63 → 0.90). d34: 바닥면(0)에 닿거나 뚫지 않도록
  //   floorY + CROUCH_EYE(0.90) 위로 항상 유지한다 — 바닥/천장 면을 뚫고 아래층이 보이는 일을 막는다.
  const CROUCH_EYE = 0.90;
  const eyeTarget = player.crouch ? CROUCH_EYE : 1.63;
  player.eyeCur = player.eyeCur === undefined ? 1.63 : player.eyeCur + (eyeTarget - player.eyeCur) * Math.min(1, dt * 10);
  if (player.eyeCur < CROUCH_EYE - 0.001) player.eyeCur = CROUCH_EYE;
  const len = Math.hypot(ix, iz);
  let moving = false;
  if (len > 0) {
    moving = true;
    ix /= len; iz /= len;
    const sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
    const wx = ix * cos + iz * sin;
    const wz = -ix * sin + iz * cos;
    const nx = player.pos.x + wx * speed * dt;
    const nz = player.pos.z + wz * speed * dt;
    if (!playerBlocked(nx, player.pos.z)) player.pos.x = nx;
    if (!playerBlocked(player.pos.x, nz)) player.pos.z = nz;
    // MGD-006: 잠긴 1F 단계 구역 경계에 부딪히면 안내(잔금·가림막은 다음 단계 확장으로 열림)
    if (player.floor === 0 && (!f1StageGate(nx, player.pos.z, f1UnlockedStage()) || !f1StageGate(player.pos.x, nz, f1UnlockedStage()))) f1GateNotice(nx, nz);
    player.walkPhase += dt * speed * 2.4;
    player.stepAcc += dt * speed;
    if (player.stepAcc > (sprint ? 0.95 : 0.75)) { player.stepAcc = 0; audio.step(); }
  } else player.walkPhase += dt * 1.4;
  // 층 판정 (1F↔2F 계단 램프만) — 3F 이상·지하는 엘리베이터로만 이동한다.
  // 2F가 잠겨 있으면 램프·2F 레이어로는 절대 올라가지 않는다 (예전엔 계단 뒤 틈에서 2F로 튕겼다)
  if (player.floor === 0 || player.floor === 1 || player.floor === 2) {
    const open2 = floor2Open();
    // d37: 1F↔2F 램프와 1F↔B1 램프가 같은 웰을 쓴다. 1F(floor 0) 북쪽 끝(z1 부근)은 1F↔B1 승강구이므로
    //   거기서는 1F↔2F 램프(onRamp)로 잡지 않는다 — 2F 램프 1F 입구는 남쪽(z2)이다.
    const onRamp = inRamp(player.pos.x, player.pos.z) && (player.floor !== 0 || player.pos.z > L.stair.z1 + 1.3);
    if (!open2) {
      if (player.floor !== 0 || onRamp) { ejectFromStair(); floor2LockedNotice(); }
    } else if (onRamp) {
      player.floor = 2;                       // 램프 위 — 높이는 rampY(z) 를 따른다
    } else if (player.floor === 2) {
      // 램프를 벗어났다: 위쪽(계단 꼭대기)으로 나왔으면 2F, 아래쪽이면 1F
      //   (예전엔 '계단 x범위 안에서 z<1.55' 만 보고 2F로 올려버려서
      //    1F 오른쪽 복도를 걷다가 2층으로 순간이동했다)
      player.floor = player.pos.z < L.stair.z1 + 1.2 ? 1 : 0;
    }
  }
  // ── 1F ↔ B1 푸드코트 에스컬레이터 램프 — 걸어서 오르내린다 (d37: 양쪽 웰 아래, z1=북 1F · z2=남 B1)
  //   들어가는 곳은 1F는 북쪽(z1) 입구, B1은 남쪽(z2) 입구 뿐이다(같은 웰의 반대쪽 끝은 1F↔2F 승강구).
  if (player.floor === 0 || player.floor === -1 || player.floor === 7) {
    const inB = inB1Ramp(player.pos.x, player.pos.z);
    const canEnter = player.floor === 7
      || (player.floor === 0 && player.pos.z < B1_STAIR.z1 + 0.5)
      || (player.floor === -1 && player.pos.z > B1_STAIR.z2 - 0.6);
    if (inB && canEnter) {
      player.floor = 7;
    } else if (player.floor === 7 && !inB) {
      player.floor = player.pos.z > B1_STAIR.z2 - 0.45 ? -1 : 0;
    }
  }
  // B1 램프를 오르내리는 동안 B1 내부가 보이게 (층은 7 로 남아 있으므로 직접 켠다)
  if (W.floorGroups && W.floorGroups['B1'] && player.floor !== -1) {
    // 1F 에서도 에스컬레이터 웰 근처에 서면 B1 내부를 보여 준다 — 개구부로 밤하늘이 보이던 문제
    const nearB1Well = player.floor === 0 && Math.abs(player.pos.x) > 10.6 && player.pos.z > -1.0 && player.pos.z < 16.0;
    const show = player.floor === 7 || nearB1Well;
    if (W.floorGroups['B1'].visible !== show && currentFloorId() !== 'B1') {
      W.floorGroups['B1'].visible = show;
      for (const l of W.floorLights['B1'] || []) l.visible = show;
    }
  }
  // ── 지하주차장 경사로 — 광장 ↔ B2 를 걸어서 오간다 (d35: B2 안에서도 경사로로 올라가게)
  if (player.floor === 0 || player.floor === 6 || player.floor === -2) {
    if (inPRamp(player.pos.x, player.pos.z)) player.floor = 6;
    else if (player.floor === 6) player.floor = player.pos.z < PRAMP.zBot + 0.45 ? -2 : 0;
  }
  // 경사로를 내려가는 동안 B2 내부가 보이게 (층은 1F 로 남아 있으므로 직접 켠다)
  if (W.floorGroups && W.floorGroups['B2'] && player.floor !== -2) {
    const show = player.floor === 6;
    if (W.floorGroups['B2'].visible !== show && currentFloorId() !== 'B2') {
      W.floorGroups['B2'].visible = show;
      for (const l of W.floorLights['B2'] || []) l.visible = show;
    }
  }
  // 잠긴 2F 계단 입구에 다가가면 안내
  if (!floor2Open()) {
    for (const S of STAIRS) {
      if (player.pos.z > S.z2 - 0.2 && player.pos.z < S.z2 + 1.4
        && player.pos.x > S.x1 - 1.2 && player.pos.x < S.x2 + 1.2) floor2LockedNotice();
    }
  }
  // 점프 — 수직 속도 + 중력 + 바닥 착지
  if (!player.grounded || player.vy !== 0) {
    player.vy -= 13.5 * dt;
    player.jumpY += player.vy * dt;
    if (player.jumpY <= 0) { player.jumpY = 0; player.vy = 0; player.grounded = true; }
  }
  const targetBob = moving ? Math.sin(player.walkPhase * 2) * (sprint ? 0.032 : 0.024) : 0;
  player.bob += (targetBob - player.bob) * Math.min(1, dt * 10);
  player.moving = moving; player.sprint = sprint;
}
function playerY() { return surfaceY(player.pos.x, player.pos.z, player.floor); }
function jump() {
  if (G.phase !== 'play' || G.placing || PF.active) return;
  if (!player.grounded) return;
  player.grounded = false;
  player.vy = 4.4;                 // 약 0.72m 점프
  audio.step && audio.step();
}

/* ================= d18: 1·3인칭 카메라 충돌 =================
   3인칭: 머리 뒤 3.2m 까지 2D 콜라이더(벽·기둥·매대)로 레이를 촬영해 벽에 파고들기 전에 거리를 줄인다.
   1인칭: 눈 위치가 벽·기둥에 0.14m 안으로 들어가면 밖으로 밀어내고, 둘 다 천장(엘베 카 2.42m 포함) 아래로 묶는다. */
const CAM3 = { dist: 3.2, minDist: 0.16, pad: 0.24, radius: 0.14 };
// 카메라보다 낮은 소품(0.6m 이하)은 2D 레이에서 무시한다
const CAM_LOW_TAGS = new Set(['bench', 'curb', 'bollard', 'trash']);
function camCollidersFor(layer, px, pz) {
  const out = [];
  for (const c of W.colliders) {
    if (c.active === false) continue;
    if (c.tag && CAM_LOW_TAGS.has(c.tag)) continue;
    // 발밑에 깔린 콜라이더(램프 위에서 바닥 개구부 표시 등)는 벽이 아니므로 무시
    if (px > c.x1 && px < c.x2 && pz > c.z1 && pz < c.z2) continue;
    const f = c.floor;
    if (f === null || f === undefined || f === layer) { out.push(c); continue; }
    // 램프 레이어(2: 1F↔2F, 7: 1F↔B1, 6: 야외↔B2)는 양 끝 층의 벽·난간도 장애물이다
    if (layer === 2 && (f === 0 || f === 1)) out.push(c);
    else if (layer === 7 && (f === 0 || f === -1)) out.push(c);
    else if (layer === 6 && (f === 0 || f === -2)) out.push(c);
  }
  return out;
}
function raySlab2D(ox, oz, dx, dz, c, maxD) {
  let tmin = 0, tmax = maxD;
  if (Math.abs(dx) < 1e-6) { if (ox < c.x1 || ox > c.x2) return Infinity; }
  else { let t1 = (c.x1 - ox) / dx, t2 = (c.x2 - ox) / dx; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return Infinity; }
  if (Math.abs(dz) < 1e-6) { if (oz < c.z1 || oz > c.z2) return Infinity; }
  else { let t1 = (c.z1 - oz) / dz, t2 = (c.z2 - oz) / dz; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return Infinity; }
  return tmin >= 0 ? tmin : Infinity;
}
function camCeilY(floor, x, z, baseY) {
  // 엘리베이터 카 내부(천장 2.42m)는 더 낮다
  if (x > ELEV_CAB.x1 - 0.1 && x < ELEV_CAB.x2 + 0.3 && z > ELEV_CAB.z1 - 0.1 && z < ELEV_CAB.z2 + 0.1) return baseY + 2.42;
  return baseY + 3.62;      // 층 천장 4.0m 아래 여유
}
function applyThirdPersonCamera() {
  const baseY = playerY();
  const eyeOff = Math.max(0.85, player.eyeCur || player.eye);
  const eyeY = baseY + eyeOff + player.bob + player.jumpY;
  const dx = Math.sin(player.yaw), dz = Math.cos(player.yaw);
  let dist = CAM3.dist;
  for (const c of camCollidersFor(player.floor, player.pos.x, player.pos.z)) {
    const t = raySlab2D(player.pos.x, player.pos.z, dx, dz, c, dist);
    if (t < dist) dist = t;
  }
  dist = Math.max(CAM3.minDist, dist - CAM3.pad);
  player.camDist3 = dist;
  let cy = eyeY + 0.42;
  const ceilY = camCeilY(player.floor, player.pos.x + dx * dist, player.pos.z + dz * dist, baseY);
  if (cy > ceilY) cy = Math.max(baseY + 0.4, ceilY - 0.12);
  if (cy < baseY + 0.3) cy = baseY + 0.3;
  camera.position.set(player.pos.x + dx * dist, cy, player.pos.z + dz * dist);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch * 0.75 - 0.06;
  camera.rotation.z = 0;
}
function applyFirstPersonCamera() {
  const baseY = playerY();
  const eyeOff = Math.max(0.85, player.eyeCur || player.eye);
  let cy = baseY + eyeOff + player.bob + player.jumpY;
  let cx = player.pos.x, cz = player.pos.z;
  // d34: 앉아도 시선 높이는 항상 현재 층 바닥(floorY) 위로 0.85m 이상 확보
  const R = CAM3.radius;
  const cols = camCollidersFor(player.floor, player.pos.x, player.pos.z);
  for (let pass = 0; pass < 2; pass++) {
    for (const c of cols) {
      if (cx > c.x1 - R && cx < c.x2 + R && cz > c.z1 - R && cz < c.z2 + R) {
        const dl = cx - (c.x1 - R), dr = (c.x2 + R) - cx, dn = cz - (c.z1 - R), ds = (c.z2 + R) - cz;
        const m = Math.min(dl, dr, dn, ds);
        if (m === dl) cx = c.x1 - R; else if (m === dr) cx = c.x2 + R; else if (m === dn) cz = c.z1 - R; else cz = c.z2 + R;
      }
    }
  }
  const ceilY = camCeilY(player.floor, cx, cz, baseY) - 0.15;
  if (cy > ceilY) cy = Math.max(baseY + 0.35, ceilY);
  camera.position.set(cx, cy, cz);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
  camera.rotation.z = Math.sin(player.walkPhase) * 0.004 * (player.moving ? 1 : 0.2);
}

/* ================= 상호작용 ================= */
const raycaster = new THREE.Raycaster();
raycaster.far = 4.6;   // S1: 상자 집기 사거리(4.2m)까지 레이캐스트 — 나머지 상호작용은 아래에서 3.6m 로 거른다
const BOX_PICK_RANGE = 4.2;
const center2 = new THREE.Vector2(0, 0);
let beltMeshes = [];

function activeInteractables() {
  const out = [];
  for (const o of W.interactables) {
    const ud = o.userData;
    if (ud.kind === 'shelf' && !ud.shelf.active) continue;
    if (ud.reg && !ud.reg.active) continue;
    if (ud.box && ud.box.booth && !ud.box.booth.group.visible) continue;
    out.push(o);
  }
  return out;
}
// 상자와 플레이어 사이를 창고 가벽이 가로막는지 2D 로 검사
function boxLineClear(obj) {
  const b = obj.getWorldPosition(new THREE.Vector3());
  const px = player.pos.x, pz = player.pos.z;
  const d = Math.hypot(b.x - px, b.z - pz);
  const steps = Math.max(2, Math.ceil(d / 0.2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const tag = nav.insideCollider(player.floor, px + (b.x - px) * t, pz + (b.z - pz) * t, 0.01);
    if (tag && tag.indexOf('stock-wall') === 0) return false;
  }
  return true;
}
// 상자가 플레이어와 같은 층에 있는지 (램프 위 2/7 은 1F=0 으로 본다)
function boxOnPlayerFloor(obj) {
  const b = obj.userData && obj.userData.box;
  if (!b) return false;
  const bf = b.booth ? (b.booth.floor === undefined ? 0 : b.booth.floor) : 0;
  return bf === player.floor || ((player.floor === 2 || player.floor === 7) && bf === 0);
}
// 관대한 상자 조준 — 정중앙 광선이 살짝 빗나가도 시야 10° 안의 가장 잘 보이는 상자를 잡는다
function findBoxAimAssist() {
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd);
  const cam = camera.position;
  const v = new THREE.Vector3();
  let best = null, bestScore = -1;
  for (const o of W.interactables) {
    const ud = o.userData;
    if (!ud || ud.kind !== 'box' || !ud.box) continue;
    if (ud.box.booth && !ud.box.booth.group.visible) continue;
    if (!boxOnPlayerFloor(o)) continue;
    o.getWorldPosition(v);
    const dx = v.x - cam.x, dy = v.y - cam.y, dz = v.z - cam.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > BOX_PICK_RANGE || d < 0.05) continue;
    const dot = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
    if (dot < 0.985) continue;   // 약 10° 이내
    if (!boxLineClear(o)) continue;
    const score = dot - d * 0.02;
    if (score > bestScore) { bestScore = score; best = { object: o, distance: d, point: v.clone() }; }
  }
  return best;
}
const BELT_REACH = 3.2;              // 벨트 상품 상호작용 거리
const _beltNdc = new THREE.Vector2();
const _beltV = new THREE.Vector3();
/* 벨트 상품 직접 레이 — 확대 히트 박스(보이지 않는 구)와 실제 메시를 함께 검사 */
function beltRayPick(nx, ny, maxDist = BELT_REACH) {
  if (!beltMeshes.length) return null;
  raycaster.setFromCamera(_beltNdc.set(nx, ny), camera);
  const hits = raycaster.intersectObjects(beltMeshes, true);
  for (const hit of hits) {
    if (hit.distance > maxDist) break;
    let o = hit.object;
    while (o && !(o.userData && o.userData.beltRef)) o = o.parent;
    if (!o) continue;
    const item = o.userData.beltRef;
    if (item.scanned) continue;                       // 이미 스캔되어 사라지는 중인 상품은 건너뛴다
    if (!item.reg || !item.reg.customer) continue;
    return { kind: 'belt', item, object: o, reg: item.reg, dist: hit.distance, point: hit.point.clone() };
  }
  return null;
}
/* 관대한 벨트 조준 — 시야 방향과 상품 중심의 각도가 작으면 히트 박스를 살짝 벗어나도 잡는다 */
function beltAimPick(nx, ny, maxCos = 0.985, maxDist = BELT_REACH) {
  const origin = camera.position;
  _beltV.set(nx, ny, 0.5).unproject(camera).sub(origin).normalize();
  const dx0 = _beltV.x, dy0 = _beltV.y, dz0 = _beltV.z;
  let best = null, bestScore = -1;
  for (const reg of G.registers) {
    if (!reg.active || !reg.customer) continue;
    if (!registerInView(reg)) continue;
    for (const it of reg.items) {
      if (it.scanned) continue;
      const gp = it.group.position;
      const dx = gp.x - origin.x, dy = (gp.y + 0.12) - origin.y, dz = gp.z - origin.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.05 || d > maxDist) continue;
      const dot = (dx * dx0 + dy * dy0 + dz * dz0) / d;
      if (dot < maxCos) continue;
      const score = dot * 2 - d * 0.04;
      if (score > bestScore) {
        bestScore = score;
        best = { kind: 'belt', item: it, object: it.group, reg, dist: d, point: new THREE.Vector3(gp.x, gp.y + 0.12, gp.z) };
      }
    }
  }
  return best;
}
/* Phase C — 계산 바가 떠 있는데(응대 중 계산대 + 미스캔 상품) 조준·클릭이 빗나갈 때의 최후 fallback.
   POS 모니터·카운터 기둥·가격표·3인칭 아바타 등에 시선이 가려도 클릭/E 한 번으로 가장 가까운(화면중심에 가까운)
   미스캔 상품을 반드시 하나 스캔한다 — "스캔 금액이 ₩0에 머무는" 현상 원천 차단. */
function beltFallbackPick(nx = 0, ny = 0) {
  const reg = currentRegister();
  if (!reg || !reg.customer || !reg.items || !reg.items.length) return null;
  if (!reg.items.some((it) => !it.scanned)) return null;
  const origin = camera.position;
  _beltV.set(nx, ny, 0.5).unproject(camera).sub(origin).normalize();
  let best = null, bestScore = 1e9;
  for (const it of reg.items) {
    if (it.scanned) continue;
    const gp = it.group.position;
    const dx = gp.x - origin.x, dy = (gp.y + 0.12) - origin.y, dz = gp.z - origin.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > BELT_REACH + 1.4) continue;                 // 3인칭 카메라 포함 여유(최대 4.6m)
    const dot = (dx * _beltV.x + dy * _beltV.y + dz * _beltV.z) / (d || 1);
    const score = (1 - dot) * 10 + d * 0.1;             // 화면 방향에 가장 가까운 상품 우선
    if (score < bestScore) { bestScore = score; best = it; }
  }
  if (!best) return null;
  const gp = best.group.position;
  return { kind: 'belt', item: best, object: best.group, reg, dist: Math.hypot(gp.x - origin.x, gp.y + 0.12 - origin.y, gp.z - origin.z), point: new THREE.Vector3(gp.x, gp.y + 0.12, gp.z), fallback: true };
}
/* 좌클릭 — 클릭한 화면 좌표에서 벨트 상품을 관대하게 찾아 바로 스캔(포인터락 중이면 화면 중앙) */
function eventNdc(e) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return { nx: ((e.clientX - rect.left) / rect.width) * 2 - 1, ny: -((e.clientY - rect.top) / rect.height) * 2 + 1 };
}
function beltAtEvent(e) {
  if (!e || typeof e.clientX !== 'number' || pointerLocked()) return null;
  const n = eventNdc(e);
  if (!n) return null;
  // 벨트를 직접 맞혔거나, 계산 바가 떠 있는 동안의 클릭이면 포인터락을 요청하지 않는다(카메라 튐 방지)
  return beltRayPick(n.nx, n.ny) || beltAimPick(n.nx, n.ny, 0.94) || beltFallbackPick(n.nx, n.ny);
}
function clickInteract(e) {
  let nx = 0, ny = 0;
  const free = !pointerLocked() && e && typeof e.clientX === 'number';   // 포인터락 OFF — 커서 좌표로 직접 판정
  if (free) {
    const n = eventNdc(e);
    if (n) { nx = n.nx; ny = n.ny; }
  }
  const bp = beltRayPick(nx, ny) || beltAimPick(nx, ny, 0.94) || beltFallbackPick(nx, ny);
  if (bp) { scanItem(bp.item); updateHoverUI(); return; }
  // 클릭한 그 화면 좌표의 카드 단말·현금 트레이·POS 모니터를 직접 판정 — 시선 중심(G.hover)과 무관하게 결제·열기
  if (free) {
    const hit = pickInteractableAt(nx, ny);
    if (hit) {
      const prev = G.hover;
      G.hover = hit;
      interact();
      G.hover = prev;
      updateHoverUI();
      return;
    }
  }
  interact();
}
/* 지정한 화면 좌표(NDC)의 상호작용 대상 — 커서로 직접 눌린 카드 단말·현금 트레이·POS 모니터·진열대·상자를 잡는다 */
function pickInteractableAt(nx, ny) {
  if (G.phase !== 'play') return null;
  raycaster.setFromCamera(_beltNdc.set(nx, ny), camera);
  const hits = raycaster.intersectObjects(activeInteractables(), false);
  // 사거리: 상자는 4.2m, 나머지는 3.6m. 미스캔 상품이 남은 계산대의 POS 모니터는 건너뛴다(벨트 스캔 방해 방지)
  const first = hits.find((h) => {
    const ud = h.object.userData;
    if (ud.kind === 'pos') { const gr = gameRegisterOf(ud.reg); if (gr && gr.customer && gr.items.some((b) => !b.scanned)) return false; }
    return ud.kind === 'box'
      ? (h.distance <= BOX_PICK_RANGE && boxOnPlayerFloor(h.object) && boxLineClear(h.object))
      : h.distance <= 3.6;
  });
  if (!first) return null;
  const ud = first.object.userData;
  return { kind: ud.kind, ud, object: first.object, shelf: ud.shelf, reg: ud.reg, box: ud.box, point: first.point, dist: first.distance };
}
/* 포인터락 OFF — 커서가 직접 가리킨 상호작용 대상(클릭 시 포인터락 요청을 건너뛰기 위함) */
function deviceAtEvent(e) {
  if (!e || typeof e.clientX !== 'number' || pointerLocked()) return null;
  const n = eventNdc(e);
  if (!n) return null;
  return pickInteractableAt(n.nx, n.ny);
}
function pickHover() {
  if (G.phase !== 'play') { G.hover = null; return; }
  // 1) 벨트 상품 우선 — 확대 히트 박스 + 관대 조준(POS 모니터가 시선 앞에 있어도 벨트를 잡는다)
  const bDirect = beltRayPick(0, 0);
  if (bDirect) { G.hover = bDirect; return; }
  const bAssist = beltAimPick(0, 0, 0.96);
  if (bAssist) { G.hover = bAssist; return; }
  let first = pickInteractableAt(0, 0);
  if (!first) first = findBoxAimAssist();   // 상자만 관대 조준 허용
  // 빈손으로 진열대 하단(캐비닛 상자)을 내려다볼 때, 진열대의 투명 조준판이 상자보다 먼저 잡히면 상자를 우선한다
  if (first && first.kind === 'shelf' && !G.holding) {
    const ab = findBoxAimAssist();
    if (ab && ab.distance <= first.dist + 0.9) first = { kind: 'box', ud: ab.object.userData, object: ab.object, box: ab.object.userData.box, point: ab.point, dist: ab.distance };
  }
  G.hover = first || null;
}
function interact() {
  if (PF.active) { commitFreePlace(); return; }
  // 좀도둑 제지
  if (G.secEvent && !G.secEvent.done && G.secEvent.state === 'alert') {
    const c = G.secEvent.c;
    if (c && c.alive && Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z) < 2.9) { catchShoplifter('player'); return; }
  }
  // VIP 퍼스널 쇼퍼 응대
  if (G.vipShopper && !G.vipShopper.done) {
    const c = G.vipShopper.c;
    if (c && c.alive && Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z) < 3.2) { deliverToVipShopper(); return; }
  }
  // 진상 손님 제지 — P1: 같은 층에서 3.2m 이내(예전 2.6m · 층 구분 없음)
  if (G.trouble && !G.trouble.resolved) {
    const c = G.trouble.customer;
    if (c && c.alive && c.layer === player.floor && Math.hypot(c.pos.x - player.pos.x, c.pos.z - player.pos.z) < 3.2) { resolveTrouble('player'); return; }
  }
  const h = G.hover;
  // Phase C — 계산 바가 떠 있는 동안에는 E 도 벨트 스캔을 최우선으로 한다.
  //   (POS·카드·현금에 시선이 가 있어도 미스캔 상품이 있으면 스캔 — 표 찍다 결제 경고만 뜨고 ₩0에 머무는 현상 방지)
  if (!h) {
    const regA = currentRegister();
    if (regA && regA.customer) {
      const it = beltAimPick(0, 0, 0.88) || beltFallbackPick(0, 0);
      if (it) { scanItem(it.item); return; }
      // 결제 대기(모든 상품 스캔 완료) 상태에서 E — 즉시 카드 결제
      if (regA.items.length && regA.items.every((b) => b.scanned)) { payRegister(regA, 'card'); return; }
    }
    return;
  }
  if (h.kind === 'box') return pickupBox(h.box);
  if (h.kind === 'shelf') return fillShelf(h.shelf, h.point);
  if (h.kind === 'belt') return scanItem(h.item);
  if (h.kind === 'pos' || h.kind === 'card' || h.kind === 'cash' || h.kind === 'self') {
    const regP = currentRegister();
    if (regP && regP.customer && regP.items.some((it) => !it.scanned)) {
      const pick = beltAimPick(0, 0, 0.88) || beltFallbackPick(0, 0);
      if (pick) { scanItem(pick.item); return; }
    }
  }
  if (h.kind === 'pos') {
    // 손님 응대 중(결제 대기)이면 즉시 카드 결제 — 손님이 없을 때만 매장 태블릿 발주 열기
    const regPos = gameRegisterOf(h.reg);
    if (regPos && regPos.customer) { payRegister(regPos, 'card'); return; }
    openTablet('order'); return;
  }
  if (h.kind === 'self') { toast('셀프 계산대 — 손님이 직접 결제합니다', 'info'); return; }
  // 카드·현금 조준 결제 — 상호작용 대상은 월드 레지스터를 담으므로 게임 레지스터로 바꿔 결제한다
  if (h.kind === 'card') return payRegister(gameRegisterOf(h.reg), 'card');
  if (h.kind === 'cash') return payRegister(gameRegisterOf(h.reg), 'cash');
  if (h.kind === 'belt') return scanItem(h.item);
  if (h.kind === 'elevator' || h.kind === 'floorpanel') return openFloorPicker();
  if (h.kind === 'lost') {
    const rec = G.lostItems.find((r) => r.target === h.object);
    if (rec) pickupLostItem(rec);
    return;
  }
  if (h.kind === 'freeitem') {
    const rec = h.ud.rec;
    const kind = rec.kind;
    const name = FREE_ITEMS[kind] ? FREE_ITEMS[kind].name : '소품';
    // 바닥에서 집어 ‘이동’ 모드로 — 보유분으로 바꾸지 않고 원래 자리를 기억한다.
    //   Esc/취소를 누르면 원래 자리로 되돌아가고, 확정하면 새 자리에 놓인다(추가 차감 없음).
    const saved = pickupFreeForMove(rec);
    if (saved) startFreePlace(kind, saved);
    toast(`<b>${name}</b> 이동 — 놓을 위치를 클릭 · <b>Esc</b> 취소하면 원래 자리로 돌아갑니다`, 'info');
    return;
  }
}

/* ================= UI 기본 ================= */
const hudCache = {};
function setText(id, v) { if (hudCache[id] === v) return; hudCache[id] = v; const el = $(id); if (el) el.textContent = v; }
const fmt = (n) => '₩' + Math.round(n).toLocaleString('ko-KR');
const brandName = (id) => (BRAND_BY_ID[id] ? BRAND_BY_ID[id].name : id);
const R = (arr) => arr[Math.floor(Math.random() * arr.length)];
function priceOf(pid) { return G.prices[pid] ?? BY_ID[pid].price; }
function setPrice(pid, v) {
  const p = BY_ID[pid];
  const n = Math.max(100, Math.min(Math.round(v / 100) * 100, p.price * 3));
  G.prices[pid] = n;
  updateHUD(true);
  return n;
}
const sleepers = [];
/* P0 R3: 예약 작업은 예약 시점의 recoveryEpoch 를 함께 보관한다.
   -prev/백업 롤백으로 세대가 격상되면 롤백 이전에 예약된 stale 콜백은 실행하지 않는다(epoch 불일치).
   MGD-009: 핸들을 반환하고 취소할 수 있다. 취소된 타이머는 목록에서 바로 빼고
   실행 루프에서도 cancelled 를 한 번 더 확인해 stale 실행을 막는다. */
function later(sec, fn) {
  const t = { at: G.time + sec, fn, cancelled: false, epoch: Econ.currentRecoveryEpoch(G) };
  G.timers.push(t);
  return t;
}
function cancelLater(t) {
  if (!t || typeof t !== 'object') return false;
  t.cancelled = true;
  const i = G.timers.indexOf(t);
  if (i >= 0) G.timers.splice(i, 1);
  return true;
}

let lastToastHtml = '', lastToastAt = -9999;
function toast(html, cls = '') {
  const now = performance.now();
  // 같은 안내가 짧은 간격으로 중복되면 한 번만 보여 준다
  if (html === lastToastHtml && now - lastToastAt < 1600) return;
  lastToastHtml = html; lastToastAt = now;
  const el = document.createElement('div');
  el.className = 'toast-item ' + cls;
  el.innerHTML = html;
  const box = $('toast');
  box.appendChild(el);
  while (box.children.length > 3) box.removeChild(box.firstChild);
  setTimeout(() => el.remove(), 3400);
}
function popupText(text, cls = 'info') {
  popupFX.show(text, cls);
}
/* 3D 좌표 → 화면 픽셀. 카메라 등 뒤(화면 밖)면 null */
function screenPosOf(x, y, z) {
  const cam = camera.position;
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  if (dx * fwd.x + dy * fwd.y + dz * fwd.z <= 0.15) return null;
  const v = new THREE.Vector3(x, y, z).project(camera);
  return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
}
/* 계산대 카운터 위쪽 — 금액 팝업이 뜨는 자리 */
function registerPopupSpot(reg) {
  if (!reg || !reg.def) return null;
  const yaw = reg.def.yaw || 0;
  const cx = reg.def.cx ?? (reg.def.player ? reg.def.player.x : null);
  const cz = reg.def.cz ?? (reg.def.player ? reg.def.player.z : null);
  if (cx == null || cz == null) return null;
  const beltY = (reg.world && reg.world.beltY) || 1.0;
  return screenPosOf(cx - Math.sin(yaw) * 0.5, beltY + 0.55, cz - Math.cos(yaw) * 0.5);
}
/* 지금 내가 보고 있는 층의 계산대인가 */
function registerInView(reg) {
  if (!reg || !reg.def) return false;
  const pf = player.floor, f = reg.def.floor || 0;
  return pf === 2 ? (f === 0 || f === 1) : pf === f;
}
function toggleSound() {
  settings.muted = !!audio.enabled;      // 켜져 있었으면 끄고, 꺼져 있었으면 켠다
  audio.setEnabled(!settings.muted);
  saveSettings();
  const mt = $('muteToggle');
  if (mt) mt.checked = settings.muted;
  $('soundLabel').textContent = audio.enabled ? '소리 ON' : '소리 OFF';
  toast(audio.enabled ? '소리 켬' : '소리 끔 — M 키로 다시 켤 수 있어요');
}
function toggleHelp() { $('helpPanel').classList.toggle('hidden'); }

function prestigeLevel() {
  let p = 1;
  for (const id of G.decor) { const d = DECOR.find((x) => x.id === id); if (d) p += d.prestige; }
  return p;
}
function securityPct() {
  const cctv = ((G.cctvUnits ? G.cctvUnits.length : 0) + (G.cctv ? G.cctv.size : 0)) * 20;
  // P2: 고용된 보안요원 반영 — Lv.1 +20%p · Lv.2 +35%p (예전에는 CCTV만 계산해 보안요원 고용 후에도 0%가 고정이었다)
  const guard = G.security >= 2 ? 35 : G.security >= 1 ? 20 : 0;
  return Math.min(100, Math.round(cctv + guard));
}
function cctvZones() { const s = new Set(); for (const id of G.cctv) { const c = CCTV_SPOTS.find((x) => x.id === id); if (c) s.add(c.zone); } return s; }
function unlockedZones() { return ['starter', ...(G.zones.fashion ? ['fashion'] : []), ...(G.zones.food ? ['food'] : []), ...(G.zones.floor2 ? ['floor2'] : [])]; }

function updateHUD(force) {
  if (typeof renderAlertBar === 'function') renderAlertBar();
  setText('money', fmt(G.money));
  setText('pt', Math.round(G.pt) + ' PT');
  setText('prestige', '★ ' + prestigeLevel());
  setText('security', securityPct() + '%');
  setText('dayLabel', 'DAY ' + G.day);
  const total = 10 * 60 + (G.dayElapsed / G.dayLength) * 12 * 60;
  const hh = Math.floor(total / 60) % 24, mm = Math.floor(total % 60);
  setText('clockLabel', `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
  const _t = langTable();
  setText('phaseTag', G.sale.active ? _t.sale : G.phase === 'modal' ? _t.closing2 : G.closing ? _t.closing : G.lastCall ? '영업 종료 · 마감 대기' : G.open ? _t.openNow : _t.ready);
  updateBizButtons();
  const chips = [
    ['1F 뷰티', true], ['명품관', G.zones.fashion], ['2F 패션', G.zones.floor2],
    ['3F 리빙', G.zones.floor3], ['4F 컬처', G.zones.floor4], ['5F 영화관', G.zones.floor5], ['B1 푸드', G.zones.b1], ['B2 주차', G.floors.B2],
  ];
  const key = chips.map((c) => c[1] ? 1 : 0).join('') + (G.popup ? 'P' : '');
  if (force || hudCache.chips !== key) {
    hudCache.chips = key;
    $('zoneChips').innerHTML = chips.filter((c) => c[1] || force).map(([n, on]) => `<span class="chip ${on ? 'on' : 'off'}">${n}</span>`).join('')
      + (G.popup ? `<span class="chip popup">팝업</span>` : '');
  }
  const fl = FLOOR_BY_ID[currentFloorId()];
  setText('curFloorLabel', `${fl ? fl.id : '1F'} ${fl ? fl.kr : ''}`);
  const fd = $('floorTag');
  if (fd) fd.textContent = `${fl ? fl.id : '1F'} · ${fl ? fl.kr : ''}`;
  renderFloorRail();
  const sb = $('saleBanner');
  if (G.sale.active) {
    sb.classList.remove('hidden');
    const st = sb.querySelector('span');
    if (st) st.textContent = `전 품목 25% OFF · 남은 시간 ${Math.ceil(saleRemaining())}초 · 종료 후 원복`;
  }
  else sb.classList.add('hidden');
  updateOpenRunBanner();
  const pb = $('popupBadge');
  if (G.popup) {
    pb.classList.remove('hidden');
    pb.innerHTML = `<b>POP-UP</b> ${G.popup.kor} · D-${Math.max(0, G.popup.untilDay - G.day)}`;
  } else pb.classList.add('hidden');
  renderQuestCard();
  if (G.phase === 'tablet') {
    $('tabMoney').textContent = fmt(G.money);
    $('tabPt').textContent = Math.round(G.pt) + ' PT';
    $('tabPrestige').textContent = '★ ' + prestigeLevel();
    $('tabSecurity').textContent = securityPct() + '%';
  }
}
function updateCarry() {
  const card = $('carryCard');
  if (!G.holding) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  const p = BY_ID[G.holding.productId];
  $('carryName').textContent = p.short + ' 상자';
  $('carryUnits').textContent = G.holding.units + '개 남음';
}
function vipShopperNear(maxD = 3.2) {
  const sh = G.vipShopper;
  if (!sh || sh.done || !sh.c || !sh.c.alive) return null;
  if (sh.c.layer !== player.floor) return null;
  return Math.hypot(sh.c.pos.x - player.pos.x, sh.c.pos.z - player.pos.z) <= maxD ? sh : null;
}
function updateHoverUI() {
  const tag = $('hoverTag'), cross = $('crosshair');
  const h = G.hover;
  const vipNear = G.phase === 'play' ? vipShopperNear(3.2) : null;
  // d18: VIP 퍼스널 쇼퍼가 3.2m 안에 있으면 E 전달 안내를 항상 띄운다 (interact() 가 VIP 를 최우선 처리)
  if (vipNear) {
    const left = (vipNear.c.vipWants || []).filter((w) => !w.delivered).length;
    $('hoverAction').textContent = 'VIP 상품 전달';
    $('hoverNote').textContent = `E · 남은 요청 ${left}종`;
    tag.classList.remove('hidden'); cross.classList.add('hot');
    updateHint({ kind: 'vip', left });
    return;
  }
  if (!h || G.phase !== 'play') {
    tag.classList.add('hidden'); cross.classList.remove('hot'); updateHint(null); return;
  }
  let action = '', note = '';
  if (h.kind === 'box') { action = '상자 집기'; note = BY_ID[h.box.productId].short + ' · ' + h.box.units + '개' + (h.dist ? ' · ' + h.dist.toFixed(1) + 'm' : ''); }
  else if (h.kind === 'shelf') {
    const s = h.shelf;
    const _sp = BY_ID[s.productId] || BY_ID[s.tier];   // 빈 선반은 productId 가 null — 기본 상품명으로 안전하게
    const need = _sp ? _sp.short : '상품';
    if (!G.holding) { action = '진열대'; note = need + ' 상자 필요'; }
    else if (G.holding.productId === (s.productId || s.tier)) { action = '진열하기'; note = s.free() + '칸 비어 있음'; }
    else { action = '다른 상품'; note = '여긴 ' + need + ' 자리'; }
    if (s.free() <= 0) { action = '가득 참'; note = need + ' 진열 완료'; }
  } else if (h.kind === 'pos') {
    const gr = gameRegisterOf(h.reg);
    if (gr && gr.customer) {
      const ready = gr.items.length > 0 && gr.items.every((b) => b.scanned);
      action = ready ? 'POS · 카드 결제' : 'POS · 스캔';
      note = ready ? 'E / 클릭' : '벨트 상품을 스캔하세요';
    } else { action = 'POS · 태블릿'; note = 'E'; }
  }
  else if (h.kind === 'card') { action = '카드 결제'; note = 'E / 클릭 · F3'; }
  else if (h.kind === 'cash') { action = '현금 결제'; note = 'E / 클릭 · F2'; }
  else if (h.kind === 'self') { action = '셀프 계산대'; note = '무인 운영'; }
  else if (h.kind === 'belt') { action = '바코드 스캔'; note = 'E / 클릭 · ' + BY_ID[h.item.productId].short + ' ' + fmt(h.item.price); }
  else if (h.kind === 'elevator') { action = '엘리베이터'; note = 'E · 층 선택'; }
  else if (h.kind === 'floorpanel') { action = '층 선택 패널'; note = 'E · B2~5F'; }
  $('hoverAction').textContent = action;
  $('hoverNote').textContent = note;
  tag.classList.remove('hidden'); cross.classList.add('hot');
  updateHint(h);
}
function updateHint(h) {
  updateHintText(h);
  updateCheckoutUI();
}
/* G.hover 를 읽어 힌트 문구를 바로 갱신 (선물 포장 토글·스캔 직후 호출용) */
function updateHintUI() {
  updateHintText(G.hover);
  updateCheckoutUI();
}
function updateHintText(h) {
  let hint = G.guideOrder ? 'Tab 태블릿에서 첫 상품을 발주해 진열대에 채워 보세요 · WASD 이동 · C 앉기 · Tab 태블릿' : 'WASD 이동 · Shift 달리기 · Space 점프 · C 앉기 · E 상호작용 · Tab 태블릿';
  const reg = currentRegister();
  if (G.holding) hint = `${BY_ID[G.holding.productId].short} 상자 — 빈 진열대를 클릭해 진열 (${G.holding.units}개)`;
  if (reg && reg.customer) {
    const left = reg.items.filter((b) => !b.scanned).length;
    if (left) hint = `벨트 위 상품 ${left}개 — 클릭 또는 조준 후 E 스캔`;
    else hint = '결제 대기 — 현금·카드 버튼, E, 또는 카드 단말·POS 모니터 클릭';
  }
  if (h) {
    if (h.kind === 'vip') hint = `E — VIP 퍼스널 쇼퍼에게 요청 상품 전달 (남은 ${h.left}종)`;
    else if (h.kind === 'box') hint = `E 또는 클릭 — 상자 집기 (${BY_ID[h.box.productId].short} ${h.box.units}개${h.dist ? ' · ' + h.dist.toFixed(1) + 'm' : ''})`;
    else if (h.kind === 'shelf') hint = '클릭해 상품을 진열합니다';
    else if (h.kind === 'belt') hint = `E 또는 클릭 — ${BY_ID[h.item.productId].short} 바코드 스캔 (+${fmt(h.item.price)})`;
    else if (h.kind === 'card') hint = '클릭 또는 E — 카드 결제 (F3)';
    else if (h.kind === 'cash') hint = '클릭 또는 E — 현금 결제 (F2)';
    else if (h.kind === 'pos') {
      const gr = gameRegisterOf(h.reg);
      hint = (gr && gr.customer && gr.items.length && gr.items.every((b) => b.scanned))
        ? 'POS 모니터 — 클릭 또는 E로 카드 결제 (F3)' : 'E — 매장 태블릿 · 발주 열기';
    }
    else if (h.kind === 'elevator') hint = 'E로 층을 선택합니다 (B2~5F)';
    else if (h.kind === 'floorpanel') hint = 'E로 층을 선택합니다 (B2~5F)';
  }
  setText('hintText', hint);
}
/* 계산대 하단 바 · 계산 대기 안내 — 진입 조건(어디에 서야 하는지)을 항상 분명하게 보여 준다 */
function updateCheckoutUI() {
  const co = $('checkoutBar'), guide = $('checkoutGuide');
  const reg = currentRegister();
  if (reg && reg.customer) {
    co.classList.remove('hidden');
    const left = reg.items.filter((b) => !b.scanned).length;
    const ready = left === 0 && reg.items.length > 0;
    $('coTitle').textContent = reg.customer.vip ? 'VIP 응대' : (left ? '계산 중' : '결제 대기');
    $('coSub').textContent = left ? `벨트 위 상품 ${left}개 — 클릭 또는 조준+E 스캔` : '결제 대기 — 현금·카드 버튼 또는 E';
    $('coTotal').textContent = registerScannedTotal(reg).toLocaleString();
    $('coGift').classList.toggle('hidden', !reg.customer.wantsGift);
    $('coWrap').classList.toggle('hidden', !reg.wrap);
    // 하단 결제 칩 상태 — 포장 ON 하이라이트, 스캔이 끝나면 현금·카드 칩을 금색으로 강조
    const wrapBtn = $('coWrapBtn');
    if (wrapBtn) { wrapBtn.classList.toggle('on', !!reg.wrap); setText('coWrapLbl', reg.wrap ? '포장 ON' : '포장'); }
    const cashBtn = $('coCashBtn'), cardBtn = $('coCardBtn');
    if (cashBtn) cashBtn.classList.toggle('ready', ready);
    if (cardBtn) cardBtn.classList.toggle('ready', ready);
    $('hintBar').style.opacity = '0';
    if (guide) guide.classList.add('hidden');
    return;
  }
  co.classList.add('hidden');
  $('hintBar').style.opacity = '1';
  if (!guide) return;
  const w = (G.phase === 'play' || G.phase === 'tablet') ? nearestWaitingRegister() : null;
  if (!w) { guide.classList.add('hidden'); return; }
  const r = w.reg;
  const brand = r.def.brand ? brandName(r.def.brand) : '카운터';
  const fd = FLOORS.find((f) => f.code === (r.def.floor || 0));
  const flId = fd ? fd.id : '1F';
  const waiting = !!r.customer;
  const gb = $('cgTitle'), gn = $('cgNote');
  if (gb) gb.textContent = `💳 ${brand} ${r.def.kind === 'self' ? '셀프 계산대' : '카운터'} — ${waiting ? '손님 계산 대기' : '손님 줄 서는 중'}`;
  if (gn) gn.textContent = w.sameFloor
    ? `${Math.max(1, Math.round(w.dist))}m 이동 · 바닥 '계산 위치' 마커에 서서 스캔·결제`
    : `${flId} 층 계산대 · 엘리베이터로 이동해 '계산 위치' 마커에 서세요`;
  guide.classList.remove('hidden');
}

let _sbShown = false, _sbTextKey = '';   // MGD-006 안 B: 저장 실패 배너 표시·문구 상태 캐시 — 0.2초 tick마다 DOM 재작성 방지
const SB_REFUSED_TEXT = '이 세이브는 덮어쓸 수 없어 진행이 저장되지 않습니다 — 원본 세이브는 그대로 보존됩니다';
function saveWarnActive() { return !!(G.saveBlocked || G.saveRefused); }   // MGD-006 P1-1: 지속 경고·confirm 공통 가드(saveBlocked ‖ saveRefused)
function renderSaveBlockedUI() {
  const refused = !G.saveBlocked && !!G.saveRefused;   // P1-1: 원본 보존형 거부(future_version·legacy_backup_failed)는 배너 문구만 다르게
  const on = saveWarnActive() && G.phase !== 'title';
  if (on !== _sbShown) {
    _sbShown = on;
    const b = $('saveBlockedBanner'); if (b) b.classList.toggle('hidden', !on);
    const d = $('daySaveBlocked');    if (d) d.classList.toggle('hidden', !on);
  }
  // K 단축키는 play 전용 → 태블릿·결산 모달·일시정지에서는 K 안내 금지, [저장 재시도] 버튼 안내
  const inPlay = G.phase === 'play';
  const tk = on ? (refused ? 'refused' : (inPlay ? 'play' : G.phase)) : '';
  if (tk !== _sbTextKey) {
    _sbTextKey = tk;
    const st = $('saveBlockedText');
    if (st) st.innerHTML = refused ? SB_REFUSED_TEXT : (inPlay ? '지금 진행은 새로고침하면 사라집니다 — <b>[저장]</b> 또는 <b>K</b>로 다시 시도' : '지금 진행은 새로고침하면 사라집니다 — <b>[저장 재시도]</b>로 다시 시도');
  }
  const btn = $('btnSave'); if (btn) btn.classList.toggle('save-blocked', on);
  const lbl = $('saveLabel');
  if (lbl) { const txt = on ? '저장 실패 · 재시도' : (G.saveNote ? `${langTable().save} ${G.saveNote}` : langTable().save); if (lbl.textContent !== txt) lbl.textContent = txt; }
  const tb = $('tabSaveBtn');
  if (tb) { tb.classList.toggle('save-blocked', on); const txt = on ? '저장 실패 · 재시도' : '저장'; if (tb.textContent !== txt) tb.textContent = txt; }
}
/* MGD-006 P1-2(R3): 저장 실패 중 새 거래 전 소프트 확인.
   confirm() 이 false 를 반환하면 사용자 취소인지 브라우저 대화상자 억제인지 구분할 수 없으므로, 반환 시간(속도)으로 억제를 추정해 거래를 강행하지 않는다.
   true 일 때만 진행하고, 취소·억제(false)·예외는 모두 같은 실패로 보고 안전하게 차단한다(거래·저장 미진행, 지속 배너로 저장 실패 안내 유지). */
const _sbJosa = (s) => { const n = String(s || '').trim().slice(-1).charCodeAt(0); return (n >= 0xAC00 && n <= 0xD7A3 && (n - 0xAC00) % 28 !== 0) ? '을' : '를'; };
/* 저장 실패 중 새 거래 전 소프트 확인 — 정상(경고 없음)이면 즉시 true(비용 0) */
function confirmSaveBlocked(actionLabel) {
  if (!saveWarnActive() || MASTER) { G.saveConfirmBlocked = false; return true; }
  let ok = false;
  try {
    ok = confirm(`저장이 되지 않고 있습니다.\n지금 ${actionLabel}하면 저장되지 않아 새로고침·창 닫기 시 사라질 수 있습니다.\n취소를 권장합니다. 계속할까요?`) === true;
  } catch (e) {
    // P1-2(R3): 확인 호출 예외 — false 로 뭉개 우회하지 않고 명시적으로 차단하고 오류를 안내한다
    G.saveConfirmBlocked = true;
    toast(`확인창을 표시하지 못해 ${actionLabel}${_sbJosa(actionLabel)} 취소했습니다. 저장될 때까지 새로고침하면 진행이 사라집니다`, 'warn');
    return false;
  }
  if (ok) { G.saveConfirmBlocked = false; return true; }
  // P1-2: 취소·억제(false) 시 항상 피드백 — 조용히 아무 반응 없이 끝나지 않게 하고 차단 상태를 남긴다
  G.saveConfirmBlocked = true;
  toast(`저장 실패 중 — ${actionLabel}${_sbJosa(actionLabel)} 취소했습니다. 저장될 때까지 새로고침하면 진행이 사라집니다`, 'warn');
  return false;
}
function updateBizButtons() {
  const open = $('btnOpen'), close = $('btnClose');
  if (!open || !close) return;
  // 오픈·마감 두 버튼 모두 항상 보이게 두고, 지금 누를 수 있는 쪽을 골드로 강조한다
  open.classList.remove('hidden');
  close.classList.remove('hidden');
  const canClose = G.open || G.closing || G.lastCall;
  const canOpen = !G.open && !G.closing && !G.lastCall;
  open.classList.toggle('ready-open', canOpen);
  open.classList.toggle('off', !canOpen);
  close.classList.toggle('off', !canClose);
  close.disabled = !canClose;
  close.classList.toggle('on-air', !!G.open || !!G.lastCall);
  close.classList.toggle('biz-btn', canClose);
  const lbl = $('closeLabel');
  const _lt = langTable();
  if (lbl) lbl.textContent = G.closing ? '■ 정산 중' : G.lastCall ? '■ 영업 마감 (결산)' : '■ 영업 마감';
  renderSaveBlockedUI();
  // 타임세일 — 피크타임(15:00) 전·사용 후에는 흐리게, ON 이면 강조 + 남은 초 표시
  const sb = $('btnSale');
  if (sb) {
    const w = saleWindow();
    sb.classList.toggle('on-air', !!G.sale.active);
    sb.classList.toggle('off', !G.sale.active && !w.ok);
    const sp = sb.querySelector('span');
    if (sp) sp.textContent = G.sale.active ? `타임세일 ${Math.ceil(saleRemaining())}초` : '타임세일';
    sb.title = G.sale.active ? '타임세일 진행 중 — 누르면 즉시 종료(가격·간판 원복)' : (w.ok ? '피크타임 타임세일 발동 (45초 · 전 품목 25% 할인 · 하루 1회)' : w.why);
  }
}
function updateSaveLabel() { updateBizButtons(); }

/* ================= 발주 ================= */
function renderOrderList() {
  const list = $('orderList');
  if (!list) return;
  const items = PRODUCTS.filter((p) => G.brands.has(p.brand));
  list.innerHTML = items.map((p) => `
    <div class="order-row">
      <img src="${productThumb(p)}" alt="${p.name}" />
      <div class="order-info">
        <b>${p.name}</b>
        <span>${p.brandName} · ${p.qty}개입 · 판매가 ${fmt(p.price)}</span>
      </div>
      <div class="order-buy">
        <span class="price">${fmt(p.boxPrice)}</span>
        <button data-pid="${p.id}" ${G.money < p.boxPrice ? 'disabled' : ''}>발주</button>
      </div>
    </div>`).join('');
  list.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => orderBox(b.dataset.pid)));
}
function boothForProduct(pid) {
  const p = BY_ID[pid];
  const brand = p && p.brand;
  // 1) 그 상품을 진열하는 부스 → 2) 같은 브랜드 부스 (신상품·미진열 품목도 납품 가능)
  let pool = W.booths.filter((b) => b.shelves.some((sh) => (sh.slotPid || []).includes(pid) || sh.tier === pid || sh.productId === pid));
  if (!pool.length) pool = W.booths.filter((b) => b.brand === brand);
  if (!pool.length) return null;
  const active = pool.filter((b) => b.group.visible);
  const list = active.length ? active : pool;
  return [...list].sort((a, b) => a.rack.boxes.length - b.rack.boxes.length)[0];
}
function boothStock(boothId) {
  const b = W.booths.find((x) => x.id === boothId);
  const out = { boxes: 0, units: 0, items: {} };
  if (!b) return out;
  for (const box of b.rack.boxes) {
    out.boxes += 1;
    out.units += box.units;
    out.items[box.productId] = (out.items[box.productId] || 0) + box.units;
  }
  return out;
}
function rollWholesale(day) {
  const pool = PRODUCTS.filter((p) => G.brands.has(p.brand));
  const map = {};
  const n = Math.min(3, pool.length);
  const picked = new Set();
  while (picked.size < n) picked.add(Math.floor(Math.random() * pool.length));
  for (const i of picked) {
    const p = pool[i];
    map[p.id] = 0.15 + Math.round(Math.random() * 10) / 100; // 15~25% 할인
  }
  G.wholesale = { day, map };
}
function wholesaleOf(pid) {
  const w = G.wholesale;
  if (!w || w.day !== G.day) return 0;
  return w.map[pid] || 0;
}
function boxPriceOf(pid) {
  const p = BY_ID[pid];
  const d = wholesaleOf(pid);
  return Math.round(p.boxPrice * (1 - d) * diff().price);
}
/* ================= 긴급 운영 지원금 (파산 막힘 방지) =================
   잔고가 가장 싼 상자 값보다 적어지면 하루 1회 ₩30,000 을 지급해 재발주·회복이 가능하게 한다.
   (하루 시작에 자동 지급 + 태블릿 발주 탭에서 직접 받기 버튼) */
const RELIEF_AMOUNT = 30000;
function cheapestBoxPrice() {
  let min = Infinity;
  for (const p of PRODUCTS) if (G.brands.has(p.brand)) min = Math.min(min, boxPriceOf(p.id));
  return isFinite(min) ? min : 0;
}
function reliefEligible() {
  if ((G.reliefDay || 0) === G.day) return false;
  const min = cheapestBoxPrice();
  return min > 0 && G.money < min;
}
function grantRelief(silent) {
  if ((G.reliefDay || 0) === G.day) return false;
  gainCash('relief', RELIEF_AMOUNT, '긴급 운영 지원금', { other: true });
  G.reliefDay = G.day;
  G.stats.relief = (G.stats.relief || 0) + RELIEF_AMOUNT;
  if (!silent) toast(`🆘 긴급 운영 지원금 <b>${fmt(RELIEF_AMOUNT)}</b> 지급 — 잔고 ${fmt(G.money)}`, 'ok');
  updateHUD(true);
  markSave();
  return true;
}
function applyTheme(id) {
  G.theme = id || 'cream';
  const M = W.M;
  const set = (mat, hex) => { if (mat && mat.color) mat.color.setHex(hex); };
  if (G.theme === 'wood') {
    set(M.floor, 0xe9dcc4); set(M.wall, 0xefe2cb); set(M.ceiling, 0xe8ddc9);
    set(M.wallWarm, 0xe6d6bd); set(M.cream, 0xeadfcc); set(M.cove, 0xffe3b0);
    set(M.lightStrip, 0xffe0ac); scene.background = new THREE.Color(0x1a1712);
  } else if (G.theme === 'luxe') {
    set(M.floor, 0x4a4a52); set(M.wall, 0x3a3530); set(M.ceiling, 0x33302c);
    set(M.wallWarm, 0x3d3833); set(M.cream, 0xd9c9a8); set(M.cove, 0xffd98a);
    set(M.lightStrip, 0xffcf7a); scene.background = new THREE.Color(0x0b0a09);
  } else {
    set(M.floor, 0xf1ebdf); set(M.wall, 0xf2ece0); set(M.ceiling, 0xefe9dd);
    set(M.wallWarm, 0xefe8da); set(M.cream, 0xf1eade); set(M.cove, 0xfff4e0);
    set(M.lightStrip, 0xfff6e4); scene.background = new THREE.Color(0x0b0d12);
  }
  if (M.floor) M.floor.needsUpdate = true;
}
// P0 R2: 발주 만료 후 입고 실패 시 정책 — 먼저 재시도(5초 간격 3회)하고, 끝내 실패하면 삭제하지 않고 overflow 로 보존
const ORDER_DELIVER_RETRY_MAX = 3;
const ORDER_DELIVER_RETRY_GAP = 5;
function orderBox(pid, silent, confirmed) {
  const p = BY_ID[pid];
  if (!p) { toast('상품을 찾을 수 없습니다', 'warn'); return false; }
  if (!G.brands.has(p.brand)) { toast('아직 입점하지 않은 브랜드입니다', 'warn'); return false; }
  const cost = boxPriceOf(pid);
  if (G.money < cost) { toast('잔고가 부족합니다', 'warn'); audio.error(); return false; }
  const booth = boothForProduct(pid);
  if (!booth) { toast('납품할 부스를 찾을 수 없습니다', 'warn'); return false; }
  if (!confirmed && !confirmSaveBlocked('발주')) return false;   // MGD-006 안 B: 저장 실패 중 소프트 확인(취소 시 거래 ID·원장 변화 0)
  // P0 공통: 발주 고유 ID + 중복 처리 방지 + 현금 변동 원장 (현금 원장 ID = 발주 ID)
  // P0 R3: 발주 시점의 recoveryEpoch 를 주문에 바인딩 — 롤백 이전 stale 주문·콜백은 차단된다
  const oid = Econ.nextTxId(G, 'order');
  const oEpoch = Econ.currentRecoveryEpoch(G);
  if (!Econ.claimTx(G, oid, null, { epoch: oEpoch })) return false;
  ensureInv();
  const paid = Econ.applyCash(G, 'order', -cost, `${p.short} 발주`, oid, { epoch: oEpoch });
  if (!paid) return false;
  statsAdd('daySpend', cost); statsAdd('dayCashExpense', cost); statsAdd('cashExpense', cost);
  G.orders.push({ id: oid, productId: pid, boothId: booth.id, at: G.time + 12, orderedAt: G.time, retry: 0, epoch: oEpoch });
  Econ.logMove(G, { pid, qty: p.qty, tx: oid, from: 'supplier', to: 'order' });
  audio.confirm();
  if (!silent) toast(`<b>${p.short}</b> ${p.qty}개입 발주 — ${brandName(p.brand)} 부스 창고로 12초 뒤 입고`);
  updateHUD(true);
  markSave();
  return true;
}
function makeBoxMesh(p) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.34), W.M.cardboard || W.M.walnut);
  m.position.y = 0.15; m.castShadow = true; g.add(m);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.31, 0.35), new THREE.MeshStandardMaterial({ color: 0xd9c9a4, roughness: 0.8, transparent: true, opacity: 0.85 }));
  tape.position.y = 0.15; g.add(tape);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color || '#f7f1e4') }));
  label.position.set(0, 0.16, 0.176);
  g.add(label);
  // S1: 상자 하이라이트 광택 껍질 — 어두운 창고 안에서도 어떤 상자를 집을 수 있는지 한눈에 보이게
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
  const halo = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.42), haloMat);
  halo.position.y = 0.16; halo.renderOrder = 4; g.add(halo);
  return { g, m, halo, haloMat };
}
function addBoxToBooth(b, pid, units = null) {
  const p = BY_ID[pid];
  const rack = b.rack;
  const used = new Set(rack.boxes.map((x) => x.slot));
  let slot = -1;
  for (let i = 0; i < rack.slots.length; i++) if (!used.has(i)) { slot = i; break; }
  const { g, m, haloMat } = makeBoxMesh(p);
  if (slot < 0) {
    // 자리가 없으면 랙 아래 바닥에 쌓는다
    const base = rack.slots[rack.boxes.length % rack.slots.length].local;
    g.position.set(base.x + 0.3, 0.02, base.z + 0.44);
    slot = rack.boxes.length % rack.slots.length;
  } else {
    const at = rack.slots[slot].local;
    g.position.set(at.x, at.y, at.z);
  }
  g.rotation.y = (Math.random() - 0.5) * 0.16;
  b.group.add(g);
  const mod = b.mod;
  const sp = mod.boxStand || localToWorldPublic(b, mod.rackLocal.x, b.d / 2 + 0.95);
  const box = { group: g, mesh: m, haloMat: haloMat || null, productId: pid, units: units == null ? p.qty : units, label: p.name, booth: b, slot, stand: sp };
  m.userData = { kind: 'box', box };
  W.interactables.push(m);
  rack.boxes.push(box);
  G.boxes.push(box);
  return box;
}
function localToWorldPublic(cfg, lx, lz) {
  const yaw = { S: 0, N: Math.PI, W: -Math.PI / 2, E: Math.PI / 2 }[cfg.face] || 0;
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  return { x: cfg.x + lx * c + lz * sn, z: cfg.z - lx * sn + lz * c };
}
function deliverBox(boothId, pid, orderId = null) {
  const p = BY_ID[pid];
  if (!p) return null;
  // P0 R2: 보이지 않는(비활성) 부스로는 입고하지 않는다 — 실패를 반환해 재시도/overflow 정책이 처리
  let b = W.booths.find((x) => x.id === boothId);
  if (!b || !b.group || !b.group.visible) {
    const alt = boothForProduct(pid);
    b = (alt && alt.group && alt.group.visible) ? alt : null;
  }
  if (!b) { return null; }
  const box = addBoxToBooth(b, pid);
  Econ.logMove(G, { pid, qty: box.units, tx: orderId, from: 'order', to: 'booth:' + b.id });
  audio.delivery();
  toast(`<b>${p.short}</b> 입고 — ${brandName(b.brand)} 부스 창고`);
  // P1-4: 태블릿 발주 탭을 열어 둔 채 입고되면 '창고 N개'가 즉시 갱신되게 한다
  //   (예전에는 renderTablet 재호출이 없어 배송 후에도 '창고 0개'로 그대로 남았다)
  if (G.phase === 'tablet' && tabletTab === 'order') { try { renderTablet(); } catch (e) { console.warn(e); } }
  return box;
}
function pickupBox(box) {
  if (!box) return;
  if (G.holding) { toast('이미 상자를 들고 있습니다 (Q로 내려놓기)', 'warn'); audio.error(); return; }
  G.holding = { productId: box.productId, units: box.units };
  if (box.booth) {
    box.booth.group.remove(box.group);
    box.booth.rack.boxes = box.booth.rack.boxes.filter((x) => x !== box);
  } else {
    scene.remove(box.group);
  }
  W.interactables = W.interactables.filter((o) => o !== box.mesh);
  G.boxes = G.boxes.filter((b) => b !== box);
  audio.pick();
  heldBox.visible = true;
  updateCarry();
  toast(`<b>${BY_ID[box.productId].short}</b> 상자 ${box.units}개 — 진열대에 채우세요`);
}
function dropHeld() {
  if (!G.holding) return;
  const { productId, units } = G.holding;
  G.holding = null; heldBox.visible = false; audio.thud();
  // 가까운 부스 창고에 넣는다
  let best = null, bd = 5.0;
  for (const b of W.booths) {
    if (!b.group.visible) continue;
    if (!b.shelves.some((sh) => sh.productId === productId)) continue;
    const d = Math.hypot(player.pos.x - b.x, player.pos.z - b.z);
    if (d < bd) { bd = d; best = b; }
  }
  if (best) {
    addBoxToBooth(best, productId, units);
    toast(`<b>${brandName(best.brand)}</b> 부스 창고에 상자를 넣었습니다`);
    updateCarry();
    return;
  }
  spawnFloorBox(productId, units, player.pos.x, player.pos.z, player.floor);
  updateCarry();
}
function removeBoxFromBooth(box) {
  if (!box) return;
  if (box.booth) {
    box.booth.group.remove(box.group);
    box.booth.rack.boxes = box.booth.rack.boxes.filter((x) => x !== box);
  } else scene.remove(box.group);
  W.interactables = W.interactables.filter((o) => o !== box.mesh);
  G.boxes = G.boxes.filter((b) => b !== box);
}
function boothTakeUnits(boothId, pid, units) {
  const b = W.booths.find((x) => x.id === boothId);
  if (!b || units <= 0) return 0;
  let left = units, taken = 0;
  for (const box of [...b.rack.boxes]) {
    if (left <= 0) break;
    if (box.productId !== pid) continue;
    const t = Math.min(left, box.units);
    box.units -= t; left -= t; taken += t;
    if (box.units <= 0) removeBoxFromBooth(box);
  }
  return taken;
}
function boothAddUnits(boothId, pid, units) {
  const b = W.booths.find((x) => x.id === boothId);
  if (!b || units <= 0) return;
  const box = b.rack.boxes.find((x) => x.productId === pid);
  if (box) box.units += units;
  else addBoxToBooth(b, pid, units);
}

/* ================= P0 공통 처리 구조 — 재고 반환 · 임시 보관 · 집계 ================= */
function statsAdd(k, n) { G.stats[k] = (G.stats[k] || 0) + n; }
/* 현금 지출 — 실제 잔고 변동을 원장에 기록하고 dayCashExpense(실제 현금 지출)로 집계 */
function spendCash(kind, amount, note = '', txId = null) {
  const amt = Math.max(0, Math.round(Number(amount) || 0));
  if (!amt) return 0;
  const actual = Math.min(G.money, amt);
  if (!actual) return 0;
  const applied = Econ.recordCash(G, kind, -actual, note || kind, txId);   // txId 중복·워터마크 차단 시 0
  if (!applied) return 0;
  const spent = -applied;
  G.money -= spent;
  statsAdd('dayCashExpense', spent); statsAdd('cashExpense', spent);
  return spent;
}
/* 현금 유입(매출 외 보상·지원금 등) — opts.other 면 기타 보상(dayOtherIncome)으로 분리 집계 */
function gainCash(kind, amount, note = '', opts = {}) {
  const amt = Math.round(Number(amount) || 0);
  if (!amt) return 0;
  const applied = Econ.recordCash(G, kind, amt, note || kind, opts.txId || null, opts.epoch != null ? { epoch: opts.epoch } : null);
  if (!applied) return 0;
  G.money += applied;
  if (opts.other) { statsAdd('dayOtherIncome', applied); statsAdd('otherIncome', applied); }
  return applied;
}
function ensureInv() { if (!G.inv) G.inv = Econ.createEconomyState(G.money); return G.inv; }
/* 상품 units 를 원 소속 매대 → 부스 창고 → 실패 시 안전한 임시 보관(overflow) 순으로 되돌린다.
   어떤 경로로도 상품을 삭제하지 않는다 — 반환 실패분은 G.inv.overflow 에 수량이 보존된다.
   FB-012-FIX-01(원자성 계약): 물리 추가(부스/overflow)와 원장 logMove 1회를 하나의 반환 단위로 묶는다.
   logMove 등이 실패하면 방금 추가한 수량을 완전히 롤백하고 예외를 그대로 전파한다(부분 반영·중복 원장·
   부스+overflow 복제 0). from 을 주면 원장의 출처를 그 값으로 기록한다(진열 직원 반환은 'stocker'). */
function returnUnits(pid, units, reason = 'return', boothId = null, from = null) {
  ensureInv();
  if (!pid || units <= 0) return { ok: true, moved: 0 };
  const src = from || reason;
  if (BY_ID[pid]) {
    let b = boothId ? W.booths.find((x) => x.id === boothId) : null;
    if (!b || !b.group || !b.group.visible) b = boothForProduct(pid);
    if (b && b.rack && b.group && b.group.visible) {
      const prevBox = b.rack.boxes.find((x) => x.productId === pid) || null;
      try {
        boothAddUnits(b.id, pid, units);
        const mv = { pid, qty: units, from: src, to: 'booth:' + b.id };
        if (from) mv.reason = reason;
        Econ.logMove(G, mv);
        return { ok: true, moved: units, booth: b.id };
      } catch (e) {
        // 물리 추가 롤백 — 기존 상자에 더했으면 그만큼 빼고, 새 상자를 만들었으면 통째로 제거한다
        try {
          if (prevBox) prevBox.units = Math.max(0, prevBox.units - units);
          else {
            const created = b.rack.boxes.find((x) => x.productId === pid);
            if (created) removeBoxFromBooth(created);
          }
        } catch (e2) { console.warn(e2); }
        throw e;
      }
    }
  }
  let overflowAdded = false;
  try {
    Econ.overflowAdd(G, pid, units);
    overflowAdded = true;
    const mv = { pid, qty: units, from: src, to: 'overflow' };
    if (from) mv.reason = reason;
    Econ.logMove(G, mv);
  } catch (e) {
    if (overflowAdded && G.inv && G.inv.overflow) {
      try {
        const cur = G.inv.overflow[pid] || 0;
        if (cur > units) G.inv.overflow[pid] = cur - units; else delete G.inv.overflow[pid];
      } catch (e2) { console.warn(e2); }
    }
    throw e;
  }
  statsAdd('dayReturnsOverflow', units);
  return { ok: false, moved: units, overflow: true };
}
/* 개별 상품(uid) 1개 반환 — 같은 참조(uid)는 두 번 반환하지 않는다 (장바구니·벨트가 같은 상품을 참조해도 중복 반환 0)
   FB-012-FIX-01(공용 호출자 원자성): UID 마킹·dayReturns 통계는 물리 반환(매대/부스/overflow)과 원장 logMove 가
   함께 확정된 뒤에만 유지한다. 실패하면 방금 넣은 매대 상품과 UID 마킹을 원상복구하고 예외를 그대로 전파한다. */
function returnItemUnit(it, reason = 'return') {
  ensureInv();
  if (!it) return 0;
  const pid = it.pid || it.productId;
  if (!pid) return 0;
  if (!it.uid) it.uid = Econ.nextItemUid(G);
  if (!Econ.markReturned(G, it.uid)) return 0;   // 이미 판매·반환·손실 처리된 상품 참조
  const sh = it.fromShelfId ? W.shelves.find((s) => s.id === it.fromShelfId) : null;
  let shelfAdded = false;
  try {
    if (sh && sh.active && sh.accepts(pid) && sh.addItem(false, pid)) {
      shelfAdded = true;
      Econ.logMove(G, { pid, qty: 1, uid: it.uid, from: reason, to: 'shelf:' + sh.id });
    } else {
      returnUnits(pid, 1, reason, it.boothId || null);
    }
  } catch (e) {
    if (shelfAdded) {
      try {
        if (typeof sh.takeItem === 'function') sh.takeItem(pid);
        else if (Array.isArray(sh.items) && sh.items.length) {
          const m = sh.items[sh.items.length - 1];
          sh.items.pop();
          if (m && m.userData && m.userData.slotIndex != null && Array.isArray(sh.slotPid)) sh.slotPid[m.userData.slotIndex] = null;
          if (sh.group && sh.group.remove) sh.group.remove(m);
        }
      } catch (e2) { console.warn(e2); }
    }
    try { if (G.inv && G.inv.returned) delete G.inv.returned[it.uid]; } catch (e2) { console.warn(e2); }
    throw e;
  }
  statsAdd('dayReturns', 1);
  statsAdd('returns', 1);
  return 1;
}
/* 고객 장바구니의 미결제 상품 반환 (이미 벨트·판매로 넘어간 uid 는 건너뛴다)
   성공(또는 이미 처리된 중복 참조) 항목만 1회 제거한다 — 예외 시 실패 항목과 나머지는 장바구니에 그대로 남아 재시도에 안전하다. */
function returnBasket(c, reason = 'basket') {
  if (!c || !Array.isArray(c.basket) || !c.basket.length) return 0;
  let n = 0;
  while (c.basket.length) {
    const r = returnItemUnit(c.basket[0], reason);
    n += r;
    c.basket.shift();
  }
  c.basketValue = 0;
  return n;
}
/* 계산대 벨트의 미결제 상품 반환 */
function returnBelt(reg, reason = 'belt') {
  if (!reg) return 0;
  let n = 0;
  for (const b of reg.items || []) n += returnItemUnit(b, reason);
  return n;
}
/* 바닥에 놓인 박스(booth=null) 생성 — dropHeld·세이브 복원 공용 */
function spawnFloorBox(pid, units, x, z, floor = 0) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.34), W.M.walnut || W.M.cardboard);
  m.position.y = 0.15; m.castShadow = true; g.add(m);
  g.position.set(x, 0, z);
  scene.add(g);
  const box = { group: g, mesh: m, productId: pid, units, label: BY_ID[pid] ? BY_ID[pid].name : pid, booth: null, floor, stand: { x: x + 0.6, z } };
  m.userData = { kind: 'box', box };
  W.interactables.push(m);
  G.boxes.push(box);
  return box;
}
/* 상품별 수량 추적 — 매대·창고·바닥 박스·운반·발주 대기·장바구니·벨트·임시 보관 전부 합산 */
function inventorySnapshot() {
  const rows = {};
  const add = (pid, n, bucket) => {
    if (!pid || !(n > 0)) return;
    const r = rows[pid] || (rows[pid] = { total: 0, shelves: 0, booth: 0, floorBoxes: 0, holding: 0, orders: 0, baskets: 0, belts: 0, stocker: 0, overflow: 0 });
    r.total += n; r[bucket] = (r[bucket] || 0) + n;
  };
  for (const s of W.shelves) if (s.active) for (const m of s.items) add(m.userData.pid, 1, 'shelves');
  for (const b of W.booths) if (b.rack && b.group && b.group.visible) for (const box of b.rack.boxes) add(box.productId, box.units, 'booth');
  for (const box of G.boxes) if (!box.booth) add(box.productId, box.units, 'floorBoxes');
  if (G.holding) add(G.holding.productId, G.holding.units, 'holding');
  for (const o of G.orders) { const p = BY_ID[o.productId]; if (p) add(o.productId, p.qty, 'orders'); }
  for (const c of G.customers) if (c.basket) for (const it of c.basket) add(it.pid, 1, 'baskets');
  for (const reg of G.registers) for (const b of reg.items || []) add(b.productId, 1, 'belts');
  const st = G.staff.stocker; if (st && st.boxPid && st.units > 0) add(st.boxPid, st.units, 'stocker');
  for (const [pid, n] of Object.entries((G.inv && G.inv.overflow) || {})) add(pid, n, 'overflow');
  let total = 0; for (const r of Object.values(rows)) total += r.total;
  return { total, rows };
}
/* 상품 ID·참조 무결성 자동 검사 (P0-04) */
function productDataAudit() {
  const ids = new Set();
  const dup = [];
  for (const p of PRODUCTS) { if (ids.has(p.id)) dup.push(p.id); ids.add(p.id); }
  const noEn = PRODUCTS.filter((p) => !p.en).map((p) => p.id);
  const glbKeys = Object.keys(PRODUCT_GLB || {});
  const badGlb = glbKeys.filter((k) => !ids.has(k));
  const badBrand = [], badBooth = [];
  for (const b of BRANDS) for (const pid of b.products || []) { if (!ids.has(pid)) badBrand.push(b.id + ':' + pid); else if (BY_ID[pid].brand !== b.id) badBrand.push(b.id + ':' + pid + '(brand=' + BY_ID[pid].brand + ')'); }
  for (const bo of BOOTHS) {
    for (const lv of bo.levels || []) if (!ids.has(lv.pid)) badBooth.push(bo.id + ':' + lv.pid);
    if (bo.island && !ids.has(bo.island.pid)) badBooth.push(bo.id + ':island:' + bo.island.pid);
  }
  const prodIds = PRODUCTS.map((p) => p.id);
  const known = new Set(prodIds);
  const missingInBrand = prodIds.filter((id) => !BRANDS.some((b) => (b.products || []).includes(id)));
  return { ok: dup.length === 0 && noEn.length === 0 && badGlb.length === 0 && badBrand.length === 0 && badBooth.length === 0, count: PRODUCTS.length, dup, noEn, badGlb, badBrand, badBooth, missingInBrand, makeupCushion: !!BY_ID.makeup_cushion, linenCushion: !!BY_ID.linen_cushion, legacyCushion: !!BY_ID.cushion };
}
function shelfHasOther(shelf, pid) { return shelf.slotPid.some((p) => p && p !== pid); }
/* P1-3: 진열 보충 가능한 매대인지 — 상품 tier/매대 일치 검사.
   · 이미 상품이 진열된 단은 그 상품(productId)만 보충한다.
   · 빈 단은 기본 상품(tier)이 같은 단에만 보충한다 — 예: handcream 상자가 cleanser 기본 단(bo_lum_island)에 오진열되지 않게. */
function shelfStockerOk(sh, pid) {
  if (!sh || !pid) return false;
  if (sh.items.length) return sh.productId === pid;
  return sh.tier === pid;
}
function emptyShelfToBooth(shelf) {
  const back = {};
  for (const m of shelf.items) { const p = m.userData.pid; back[p] = (back[p] || 0) + 1; }
  const n = shelf.items.length;
  shelf.clearItems();
  for (const [p, k] of Object.entries(back)) boothAddUnits(shelf.boothId, p, k);
  return n;
}
/* 진열대 한 줄을 '같은 상품'으로 가지런히 통일한다 (기존 상품은 부스 창고로 반납) */
function unifyShelf(shelf, pid, silent) {
  if (!shelf || !shelf.active || !pid) return { ok: false, filled: 0 };
  emptyShelfToBooth(shelf);
  const avail = (boothStock(shelf.boothId).items[pid] || 0);
  const want = Math.min(shelf.max, avail);
  if (want <= 0) { if (!silent) toast(`부스 창고에 <b>${BY_ID[pid].short}</b> 재고가 없습니다 — 먼저 발주하세요`, 'warn'); return { ok: false, filled: 0 }; }
  const got = boothTakeUnits(shelf.boothId, pid, want);
  let filled = 0;
  for (let i = 0; i < got; i++) if (shelf.addItem(false, pid, i)) filled++;
  if (filled < got) boothAddUnits(shelf.boothId, pid, got - filled);
  if (filled > 0) G.guideOrder = false;   // P2: 직원·통일·재고 채움으로도 첫 진열이 끝나면 튜토리얼 힌트 해제
  audio.place();
  if (filled > 0 && shelf.free() <= 0) audio.confirm();
  if (!silent) toast(`<b>${BY_ID[pid].short}</b> ${filled}칸 진열 — 같은 상품으로 정리했습니다`);
  updateHUD(true);
  markSave();
  return { ok: filled > 0, filled };
}
function fillShelf(shelf, point) {
  G.guideOrder = false;
  if (!shelf) return;
  if (!shelf.active) return;
  if (!G.holding) { toast(`빈 진열 칸입니다 — ${brandName(shelf.brand)} 부스 창고에서 상자를 가져오세요`, 'warn'); audio.error(); return; }
  const pid = G.holding.productId;
  // 다른 상품이 섞여 있으면 창고로 되돌리고 같은 상품으로 통일한다
  if (shelf.items.length && shelfHasOther(shelf, pid)) {
    emptyShelfToBooth(shelf);
    toast('다른 상품은 부스 창고로 되돌리고 <b>' + BY_ID[pid].short + '</b>로 통일합니다', 'info');
  }
  const empties = shelf.emptySlots();
  if (!empties.length) {
    const same = shelf.slotPid.filter((x) => x === pid).length;
    if (!same) { toast('이 선반은 이미 다른 상품으로 가득 찼습니다 — 다 팔리면 다시 배치할 수 있습니다', 'warn'); audio.error(); return; }
    toast('이 선반은 가득 찼습니다', 'warn'); return;
  }
  // 조준한 지점과 가장 가까운 빈 칸부터 채운다
  let first = empties[0];
  if (point) {
    let bd = 1e9;
    for (const i of empties) {
      const sp = shelf.slots[i];
      const d = Math.hypot(sp.x - point.x, sp.z - point.z);
      if (d < bd) { bd = d; first = i; }
    }
  }
  const order = [first, ...empties.filter((i) => i !== first)];
  const n = Math.min(order.length, G.holding.units);
  for (let i = 0; i < n; i++) {
    (G.fillTasks = G.fillTasks || []).push({ shelf, at: G.time + i * 0.09, pid, slot: order[i], first: i === 0 });
  }
  audio.place();
  popupText(`${BY_ID[pid].short} 진열`, 'info');
}
function processFill() {
  if (!G.fillTasks) return;
  for (let i = G.fillTasks.length - 1; i >= 0; i--) {
    const t = G.fillTasks[i];
    if (G.time < t.at) continue;
    G.fillTasks.splice(i, 1);
    if (!G.holding || G.holding.productId !== t.pid) continue;
    if (t.shelf.addItem(true, t.pid, t.slot)) {
      G.holding.units -= 1;
      if (t.first) audio.place(); else audio.fill();
      if (G.holding.units <= 0) { G.holding = null; heldBox.visible = false; audio.thud(); }
      if (t.shelf.free() <= 0) audio.confirm();   // 매대가 꿉 찼을 때 짧은 확인음
      updateCarry();
    }
  }
}

/* ================= 계산대 ================= */
function initRegisters() {
  G.registers = W.registers.map((r) => {
    const o = {
      def: r.def, world: r, customer: null, q: [], items: [], wrap: false,
      staff: null, autoT: 0, autoMode: null, activeId: r.def.id,
    };
    Object.defineProperty(o, 'active', { get: () => r.active, enumerable: true });
    return o;
  });
  syncBoothStaff();
}
function regActive(reg) { return reg.active; }
/* 상호작용 대상(userData.reg)은 월드 레지스터를 담는다 — 게임 레지스터(G.registers)로 변환 */
function gameRegisterOf(wreg) {
  if (!wreg) return null;
  if (wreg.items && wreg.def) return wreg;
  return G.registers.find((g) => g.world === wreg || (g.def && wreg.def && g.def.id === wreg.def.id)) || null;
}
/* 계산대 응대 판정 — 부스 안(계산원 자리)이든 밖(손님 쪽 카운터 앞)이든 카운터 공간 반경 4.4m 안이면 잡는다.
   예전엔 계산원 자리(def.player)에서 3.4m 로 좁아, 부스 밖에 선 플레이어가 바로 계산대에 못 붙는 일이 있었다. */
const REGISTER_ZONE_R = 4.4;
function registerDist(reg) {
  const d1 = Math.hypot(player.pos.x - reg.def.cx, player.pos.z - reg.def.cz);
  const d2 = Math.hypot(player.pos.x - reg.def.player.x, player.pos.z - reg.def.player.z);
  return Math.min(d1, d2);
}
function currentRegister() {
  let best = null, bd = REGISTER_ZONE_R;
  for (const reg of G.registers) {
    if (!reg.active || !reg.customer) continue;
    if (!registerInView(reg)) continue;
    const d = registerDist(reg);
    if (d < bd) { bd = d; best = reg; }
  }
  return best;
}
/* 계산을 기다리는(응대 중이거나 줄 서 있는) 가장 가까운 계산대 — 플레이어가 아직 계산대 밖일 때 안내용 */
function nearestWaitingRegister() {
  let best = null, bd = 1e9;
  for (const reg of G.registers) {
    if (!reg.active) continue;
    if (!reg.customer && !(reg.q && reg.q.length)) continue;
    const d = Math.hypot(player.pos.x - reg.def.cx, player.pos.z - reg.def.cz);
    // 같은 층 계산대를 먼저(가까운 순). 다른 층은 거리 페널티 없이 보조로만
    const score = d + (registerInView(reg) ? 0 : 40);
    if (score < bd) { bd = score; best = { reg, dist: d, sameFloor: registerInView(reg) }; }
  }
  return best;
}
function nearestRegisterAny() {
  let best = null, bd = 3.2;
  for (const reg of G.registers) {
    if (!reg.active) continue;
    const d = Math.hypot(player.pos.x - reg.def.player.x, player.pos.z - reg.def.player.z);
    if (d < bd) { bd = d; best = reg; }
  }
  return best;
}
function queueSlot(reg, i) {
  const q = reg.world.queueSlots;
  if (i < q.length) { const s = q[i]; return { x: s.x, z: s.z }; }
  // P1-2: 기본 3칸을 넘는 대기 손님 — 예전에는 마지막 칸에 clamp 되어 앞사람이 비우지 않으면
  //   joinQueue 자리(매대 앞·홀·복도)에 state:'queue'·정지로 남았다. 줄 연장선(막히면 옆줄)의 빈 바닥을 찾아 배치한다.
  // FB-012-FIX-01: 추가 슬롯이 부족해도 마지막 슬롯으로 clamp(중복 배정)하지 않고 null 을 반환한다.
  //   호출부(joinQueue/queueHasSpace)가 대기 불가(다른 계산대/이탈)로 처리하고, layoutQueue/queueWatchdog 는 건너뛴다.
  const ex = queueExtraSlots(reg);
  const k = i - q.length;
  if (k >= 0 && k < ex.length) { const s = ex[k]; return { x: s.x, z: s.z }; }
  return null;
}
/* 이 계산대에 다음 대기 손님이 설 자리(기본 칸 + 추가 슬롯)가 있는지 — 없으면 joinQueue 가 중복 배정 대신 다른 계산대/이탈로 보낸다 */
function queueHasSpace(reg) {
  return !!(reg && reg.active && reg.world && reg.world.queueSlots && queueSlot(reg, reg.q ? reg.q.length : 0));
}
/* 대기열 추가 슬롯(4번째 이후) — 줄 방향 연장선을 먼저, 막히면 좌우 옆줄로 펼쳐 복도·홀에 서지 않게 한다.
   nav.version(층·콜라이더 변경)마다 다시 계산해 캐시한다. */
function queueExtraSlots(reg) {
  const rf = reg.def.floor || 0;
  const base = reg.world.queueSlots;
  const gen = nav.version || 0;
  const cache = reg.world._queueExtra;
  if (cache && cache.gen === gen && cache.rf === rf) return cache.slots;
  const slots = [];
  const a = base[base.length - 2] || base[0], b = base[base.length - 1];
  let dx = b.x - a.x, dz = b.z - a.z;
  const dl = Math.hypot(dx, dz) || 1;
  dx /= dl; dz /= dl;
  const px = -dz, pz = dx;
  const GAP = 0.85;
  const okPoint = (x, z) => nav.pointFree(rf, x, z, 0.30)
    && !base.some((s) => Math.hypot(s.x - x, s.z - z) < 0.62)
    && !slots.some((s) => Math.hypot(s.x - x, s.z - z) < 0.62);
  for (let k = 1; k <= 18 && slots.length < 10; k++) {
    const sx = b.x + dx * GAP * k, sz = b.z + dz * GAP * k;
    const cands = [
      [sx, sz],
      [sx + px * 0.95, sz + pz * 0.95], [sx - px * 0.95, sz - pz * 0.95],
      [sx + px * 1.9, sz + pz * 1.9], [sx - px * 1.9, sz - pz * 1.9],
    ];
    for (const [x, z] of cands) {
      if (Math.abs(x) > 17.2 || Math.abs(z) > 19.9) continue;
      if (okPoint(x, z)) { slots.push({ x, z }); break; }
    }
  }
  // QA 전용 — 추가 슬롯이 0/1칸처럼 부족한 상황을 모의하기 위한 상한(기본 null 이면 무제한)
  if (G.__qaQueueExtraCap != null && slots.length > G.__qaQueueExtraCap) slots.length = G.__qaQueueExtraCap;
  reg.world._queueExtra = { gen, rf, slots };
  return slots;
}
function layoutQueue(reg) {
  const rf = reg.def.floor || 0;   // 2026-12-19: 계산대가 있는 층(1F 0 · B1 -1 · 2F 1 · 3F 3 · 4F 4)에서 줄을 선다
  reg.q.forEach((c, i) => {
    if (!c.alive || c.moving || c.state !== 'queue') return;
    const s = queueSlot(reg, i);
    if (!s) return;   // 슬롯 없음(공간 부족) — 기존 슬롯에 겹쳐 배정하지 않는다. 앞 손님이 빠지면 다음 틱에 배치된다.
    if (Math.hypot(c.pos.x - s.x, c.pos.z - s.z) <= 0.5) return;
    // 앞 순번이 아직 그 자리를 비우지 않았으면 기다린다 (줄 뚫고 겹치지 않게)
    const taken = reg.q.some((o, j) => o !== c && j < i && o.alive && Math.hypot(o.pos.x - s.x, o.pos.z - s.z) < 0.6);
    if (taken) return;
    if (G.time - (c.lastPathAt || 0) < 1.6) return;
    c.lastPathAt = G.time;
    if (!c.goTo(s.x, s.z, rf)) { c.pos.set(s.x, 0, s.z); c.layer = rf; }
  });
}
function joinQueue(c, reg) {
  if (!c.alive || c._leaving) return;
  if (reg && !queueHasSpace(reg)) {
    // FB-012-FIX-01: 이 계산대 대기 공간(기본 3칸 + 추가 슬롯)이 꽉 찼으면 기존 슬롯에 겹쳐 배정하지 않는다 —
    //   같은 층의 다른 활성 계산대 중 빈 슬롯이 있는 곳으로 보내고, 없으면 대기 불가로 정상 퇴장한다.
    const rf = reg.def.floor || 0;
    const cands = G.registers.filter((r) => r !== reg && r.active && (r.def.floor || 0) === rf && queueHasSpace(r));
    let alt = null, bs = 1e9;
    for (const r of cands) {
      const score = r.q.length * 2 + (r.customer ? 2.4 : 0) + (r.staff ? 0 : 0.8);
      if (score < bs) { bs = score; alt = r; }
    }
    if (!alt) {
      c.bubble('줄이 너무 길어요… 다음에 올게요', 2.2);
      return leaveStore(c);
    }
    reg = alt;
  }
  c.reg = reg;
  c.state = 'queue';
  reg.q.push(c);
  layoutQueue(reg);
}
function chooseRegister(c) {
  // 2026-12-19: 손님이 지금 서 있는 층의 계산대를 먼저 고른다(3F·4F 손님은 그 층 계산대에서 결제 → 엘리베이터로 1F 퇴장).
  //   그 층에 계산대가 없으면(5F 영화관 등) 1F 계산대로. 예전엔 층을 안 가려 1F 손님이 3F 계산대 줄에 서서 엉뚱한 곳에서 계산했다.
  const all = G.registers.filter((r) => r.active);
  if (!all.length) return null;
  const cf = c.layer | 0;
  let cands = all.filter((r) => (r.def.floor || 0) === cf);
  if (!cands.length) cands = all.filter((r) => (r.def.floor || 0) === 0);
  if (!cands.length) cands = all;
  let best = cands[0], bs = 1e9;
  for (const r of cands) {
    const score = r.q.length * 2 + (r.customer ? 2.4 : 0) + (r.staff ? 0 : 0.8) + Math.random() * 0.4;
    if (score < bs) { bs = score; best = r; }
  }
  return best;
}
function advanceQueues() {
  for (const reg of G.registers) {
    if (!reg.active || reg.customer || !reg.q.length) continue;
    const c = reg.q[0];
    if (!c.alive || c.moving || c.state !== 'queue') continue;
    if (Math.hypot(c.pos.x - reg.def.customer.x, c.pos.z - reg.def.customer.z) > 0.6 && c.queueWait > 1.6) {
      c.state = 'toRegister';
      c.queueWait = 0;
      c.goTo(reg.def.customer.x, reg.def.customer.z, reg.def.floor || 0);
    }
  }
}
function atRegister(c, reg) {
  if (!c.alive) return;
  reg.q = reg.q.filter((x) => x !== c);
  layoutQueue(reg);
  reg.customer = c;
  reg.wrap = false;
  reg.items = [];
  c.state = 'atRegister';
  c.patience = (c.vip ? 200 : 150) * diff().patience;   // Phase C: 스캔 여유를 넉넉히(85 → 150초)
  c.queueWait = 0;
  c.group.rotation.y = reg.def.faceYaw ?? Math.PI;
  reg.customer.faceX = reg.def.customer.x;
  // 벨트에 상품
  c.basket.forEach((it, i) => addBeltItem(reg, it, i));
  c.basket = [];
  refreshPOS(reg);
  audio.door();
  const shady = c.shady;
  if (shady) { later(0.9, () => resolveTheft(c, reg)); }
  if (reg.staff) { reg.autoT = 0; reg.autoMode = 'cashier'; }
  else reg.autoMode = 'player';
}
function addBeltItem(reg, it, slot) {
  const p = BY_ID[it.pid];
  const g = buildBeltProduct(p, it.price);        // 실제 상품 형태·라벨·가격표 (크기 확대)
  // 벨트 3칸을 넘는 상품은 손님 쪽으로 한 줄 더 놓는다(예전엔 같은 자리에 겹쳐 놓였다)
  const nB = reg.world.belt.length;
  const row = Math.floor(slot / nB);
  const s = reg.world.belt[slot % nB];
  let ox = 0, oz = 0;
  if (row > 0) {
    const dxc = reg.def.customer.x - reg.def.cx, dzc = reg.def.customer.z - reg.def.cz;
    const dl = Math.hypot(dxc, dzc) || 1;
    ox = (dxc / dl) * 0.17 * row; oz = (dzc / dl) * 0.17 * row;
  }
  g.position.set(s.x + ox, reg.world.beltY + 0.02, s.z + oz);
  g.rotation.y = Math.PI;                          // 라벨·가격표가 계산원(북쪽) 쪽을 향하게
  // 넉넉한 히트 박스 — 정확히 상품을 맞히지 않아도 스캔되도록 보이지 않는 구를 함께 넣는다 (Phase C: 0.30 → 0.34m)
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(0, 0.13, 0);
  g.add(hit);
  scene.add(g);
  const item = { group: g, productId: p.id, price: it.price, snapSale: !!it.snapSale, scanned: false, reg,
    uid: it.uid || Econ.nextItemUid(G), fromShelfId: it.fromShelfId || null, boothId: it.boothId || null };
  Econ.logMove(G, { pid: p.id, qty: 1, uid: item.uid, from: it.uid ? 'basket' : 'direct', to: 'belt:' + (reg.def ? reg.def.id : '') });
  g.traverse((o) => { o.userData.beltRef = item; });
  reg.items.push(item);
  beltMeshes.push(g);
}
/* 계산대 금액 단일 소스 — 벨트 아이템의 스냅샷 단가(b.price) 합만 쓴다.
   POS·하단 계산 바·실제 결제가 모두 이 두 함수를 공유해 표시 금액과 결제 금액의 차액이 0원이다. */
function registerScannedTotal(reg) { return (reg.items || []).reduce((s, b) => s + (b.scanned ? b.price : 0), 0); }
function registerTotal(reg) { return (reg.items || []).reduce((s, b) => s + b.price, 0); }
function refreshPOS(reg) {
  const scannedItems = reg.items.filter((b) => b.scanned);
  const byPid = new Map();
  for (const b of scannedItems) {
    const cur = byPid.get(b.productId);
    if (cur) { cur.qty += 1; cur.price += b.price; }
    else byPid.set(b.productId, { name: BY_ID[b.productId].short, price: b.price, qty: 1 });
  }
  const lines = [...byPid.values()];
  const total = registerScannedTotal(reg);
  const pending = reg.items.length - scannedItems.length;
  reg.posTotal = total; reg.posLines = lines; reg.posPending = pending;   // POS 표시 금액 스냅샷(QA 대조용)
  if (reg.world.pos) {
    drawPOSLocal(reg.world.pos, {
      lines, total, customer: !!reg.customer, wrap: reg.wrap, pending,
      brandName: reg.def && reg.def.brand ? brandName(reg.def.brand) : '',
    });
  }
  const allScanned = reg.items.length > 0 && pending === 0;
  if (reg.world.cardScreen) reg.world.cardScreen.material.color.setHex(allScanned ? 0x9fffbe : 0x9fffc4);
}
let coBumpTimer = 0;
function bumpCheckoutBar() {
  const bar = $('checkoutBar');
  if (!bar) return;
  bar.classList.remove('bump');
  void bar.offsetWidth;
  bar.classList.add('bump');
  clearTimeout(coBumpTimer);
  coBumpTimer = setTimeout(() => bar.classList.remove('bump'), 340);
}
function scanItem(item) {
  if (!item || item.scanned) return;
  const reg = item.reg;
  if (!reg.customer) return;
  item.scanned = true;
  audio.beep();
  // 스캔할 때마다 금액이 그 자리에서 바로 튀어 오른다 (+₩2,800)
  const g = item.group;
  const spot = screenPosOf(g.position.x, g.position.y + 0.18, g.position.z) || registerPopupSpot(reg);
  popupFX.show('+' + fmt(item.price), 'money scan', spot ? spot.x : null, spot ? spot.y : null, 1000);
  popupFX.show('삑! ' + BY_ID[item.productId].short, 'beep', spot ? spot.x : null, spot ? spot.y + 30 : null, 900);
  refreshPOS(reg);
  bumpCheckoutBar();
  W.addAnim(0.3, (k) => { g.position.y = reg.world.beltY + 0.02 + k * 0.1; g.scale.setScalar(Math.max(0.001, 1 - k)); }, () => { scene.remove(g); beltMeshes = beltMeshes.filter((x) => x !== g); });
  updateHUD(true);
  if (G.phase === 'play') updateHoverUI();
}
function toggleWrap() {
  const reg = currentRegister();
  if (!reg || !reg.customer) { toast('계산 중인 손님이 없습니다', 'warn'); return; }
  if (reg.def.kind === 'self') return;
  reg.wrap = !reg.wrap;
  refreshPOS(reg);
  bumpCheckoutBar();
  if (G.phase === 'play') updateHintUI();
  toast(reg.wrap ? '🎀 선물 포장 ON — 결제하면 팁을 받습니다' : '선물 포장 OFF');
}
function payCurrent(method) { const reg = currentRegister(); if (reg) payRegister(reg, method); }
function payRegister(reg, method, byStaff = false) {
  if (!reg || !reg.customer) { toast('계산할 손님이 없습니다', 'warn'); return; }
  if (!reg.items.length) { toast('벨트에 상품이 없습니다', 'warn'); audio.error(); return; }
  if (!reg.items.every((b) => b.scanned)) {
    const left = reg.items.filter((b) => !b.scanned).length;
    toast(`아직 ${left}개 남았습니다 — 상품을 클릭해 스캔하세요`, 'warn'); audio.error(); return;
  }
  if (!byStaff && !confirmSaveBlocked('결제')) return;   // MGD-006 안 B: 수동 결제만 소프트 확인(취소 시 _payTxId 발급·원장 변화 0) · 부스 캐셔 자동 계산은 확인창으로 루프를 막지 않는다
  const c = reg.customer;
  // P0 R2: 결제 거래 ID 는 이 고객에게 1회 생성해 보관 — 재시도(중복 호출·예외 후 재호출)해도 같은 ID 를 재사용한다
  // P0 R3: 발급 시점의 recoveryEpoch 도 함께 바인딩 — 롤백 이전 stale 재시도는 epoch 불일치로 차단
  if (!c._payTxId) { c._payTxId = Econ.nextTxId(G, 'pos'); c._payTxEpoch = Econ.currentRecoveryEpoch(G); }
  const _payTx = c._payTxId;
  const _payEpoch = c._payTxEpoch != null ? c._payTxEpoch : Econ.currentRecoveryEpoch(G);
  if (!Econ.claimTx(G, _payTx, null, { epoch: _payEpoch })) return;   // 이미 처리된 결제·구 세대 재시도 차단 (중복 결제 방지)
  ensureInv();
  const total = registerTotal(reg);
  const wantsGift = c.wantsGift;
  const wrapped = reg.wrap;
  const tip = wantsGift && wrapped ? Math.max(500, Math.round(total * 0.06 / 100) * 100) : 0;
  const popBonus = G.popup ? Math.round(total * G.popup.bonus) : 0;
  // 🏃 오픈런 손님 — 계산 완료 시 평판 보너스(+1~2 PT) + 오픈런 보너스 매출(10%, 최소 ₩1,000)
  let openRunBonus = 0, openRunPt = 0;
  // P2: 오픈런 진행 중(rush)에만 보너스·응대 수를 적립한다 — 종료 알림 숫자와 정산·영수증 최종값 1원 단위 일치
  if (c.openRunner && !c.openRunPaid && G.openRun && G.openRun.state === 'rush') {
    c.openRunPaid = true;
    openRunBonus = Math.max(1000, Math.round(total * OPENRUN_BONUS_RATE / 100) * 100);
    openRunPt = c.openRunPt || 1;
    const o = G.openRun;
    if (o) { o.served = (o.served || 0) + 1; o.bonusPt = (o.bonusPt || 0) + openRunPt; o.bonusSales = (o.bonusSales || 0) + openRunBonus; }
    G.stats.dayOpenRunServed = (G.stats.dayOpenRunServed || 0) + 1;
    G.stats.dayOpenRunBonus = (G.stats.dayOpenRunBonus || 0) + openRunBonus;
    G.stats.openRunServed = (G.stats.openRunServed || 0) + 1;
    G.stats.openRunBonus = (G.stats.openRunBonus || 0) + openRunBonus;
    if (c.openRunSprite) { c.group.remove(c.openRunSprite); if (c.openRunSprite.material) c.openRunSprite.material.dispose(); c.openRunSprite = null; }
  }
  const paid = total + tip + popBonus + openRunBonus;
  // P0-02: 판매 통계 분리 — 결제 건수·상품 수량·실제 고객 수·상품가·원가를 각각 기록
  const qty = reg.items.length;
  const cogs = reg.items.reduce((s, b) => s + ((BY_ID[b.productId] && BY_ID[b.productId].cost) || 0), 0);
  // P0 R2: 현금 원장 row.id == 거래 ID (txLog.id 와 동일) — 같은 거래 ID 현금 기록은 1회만
  let _cashBooked = 0;
  if (paid > 0) {
    _cashBooked = Econ.recordCash(G, 'pos_sale', paid, `${reg.def ? reg.def.id : 'pos'} 결제 ${qty}개`, _payTx, { epoch: _payEpoch });
    if (!_cashBooked) return;   // 방어: 원장 중복 기록 차단
  }
  G.money += _cashBooked;
  G.stats.daySales += paid;
  // 정산 영수증 항목 분리 — 총매출(daySales) = 상품 판매 + 선물 포장 수익 + 팝업/오픈런/VIP 보너스 로 1원 단위 합계 일치
  G.stats.dayGoods = (G.stats.dayGoods || 0) + total;
  statsAdd('goodsSales', total);
  statsAdd('dayPayCount', 1); statsAdd('payCount', 1);
  statsAdd('dayItemQty', qty); statsAdd('itemQty', qty);
  statsAdd('dayServedCustomers', 1); statsAdd('servedCustomers', 1);
  statsAdd('dayCogs', cogs); statsAdd('cogs', cogs);
  if (tip) G.stats.dayGiftTip = (G.stats.dayGiftTip || 0) + tip;
  if (popBonus) G.stats.dayPopBonus = (G.stats.dayPopBonus || 0) + popBonus;
  G.stats.brandSales = G.stats.brandSales || {};
  const _bd = (reg.def && reg.def.brand) || 'lumiere';
  G.stats.brandSales[_bd] = (G.stats.brandSales[_bd] || 0) + paid;
  Econ.logTx(G, { id: _payTx, type: 'pos_sale', reg: reg.def ? reg.def.id : null, qty, goods: total, tip, popBonus, openRunBonus, paid, cogs,
    items: reg.items.map((b) => ({ pid: b.productId, price: b.price, uid: b.uid })) });
  try { if (c && c.total) applyPromoOnSale(c, c.total); } catch (e) {}
  G.stats.served += 1; G.stats.dayServed += 1;
  if (wantsGift && wrapped) { G.stats.gift += 1; G.stats.dayGift += 1; G.stats.tips += tip; }
  if (c.vip) G.stats.vip += 1;
  const ptMul = 1 + 0.06 * (prestigeLevel() - 1);
  let ptGain = 3 + (c.vip ? 5 : 0) + (wantsGift && wrapped ? 2 : 0) + (popBonus ? (G.popup.pt || 1) : 0);
  if (wantsGift && !wrapped) { ptGain = Math.max(0, ptGain - 2); G.rep = Math.max(0, G.rep - 0.08); }
  ptGain = Math.round(ptGain * ptMul);
  G.pt += ptGain; G.stats.dayPt += ptGain; G.stats.pt += ptGain;
  if (openRunPt) { G.pt += openRunPt; G.stats.dayPt += openRunPt; G.stats.pt += openRunPt; }
  // ── 계산 손맛: 차임(콤보 피치 상승) + 카운터 방향 금액 팝업
  // QA 검증용 결제 기록 — 표시 합(total)과 실제 반영(paid)의 차액을 바로 대조할 수 있다
  G.lastPay = { regId: reg.def ? reg.def.id : null, total, tip, popBonus, openRunBonus, openRunPt, paid, snapshotSale: reg.items.some((b) => b.snapSale), at: +G.time.toFixed(2) };
  const spot = registerPopupSpot(reg);
  if (byStaff) {
    // 직원 자동 계산은 화면에 보이는 내 층 카운터에서만 가볍게 표시(콤보는 내가 직접 계산할 때만)
    if (spot && registerInView(reg)) {
      popupFX.show('+' + fmt(paid), 'money mini', spot.x, spot.y, 900);
      audio.coin();
    }
  } else {
    const combo = comboMeter.hit();
    audio.checkout(combo.step);
    if (wantsGift && wrapped) audio.cash();
    else if (method === 'cash') audio.cash(); else audio.card();
    if (wantsGift && wrapped) popupText('🎀 선물 포장 +팁 ' + fmt(tip), 'gift');
    popupFX.show('+' + fmt(paid), 'money' + (combo.step > 0 ? ' hi' + combo.step : ''), spot ? spot.x : null, spot ? spot.y : null);
    if (popBonus) popupFX.show('팝업 보너스 +' + fmt(popBonus), 'info', spot ? spot.x : null, spot ? spot.y + 32 : null, 1100);
    if (openRunBonus) popupFX.show('🔥 오픈런 보너스 +' + fmt(openRunBonus) + ' · +' + openRunPt + ' PT', 'gift', spot ? spot.x : null, spot ? spot.y + 60 : null, 1300);
  }
  if (c.vip) c.bubble('VIP 서비스 감사합니다!', 3, true);
  else if (c.openRunner) c.bubble('오픈런 성공! 최고예요!', 2.8);
  else if (wantsGift && wrapped) c.bubble('포장 예쁘네요. 감사합니다!', 2.8);
  else if (wantsGift && !wrapped) c.bubble('포장은 안 해주시나요…', 2.6);
  else c.bubble('감사합니다!', 2.2);
  // 선물 포장 박스
  if (wrapped) spawnGiftBox(reg);
  // 정리 — 판매된 상품 unit 은 sold 로 확정하고 다시 반환될 수 없게 표시한다
  for (const b of reg.items) {
    if (b.uid) { Econ.markReturned(G, b.uid); Econ.logMove(G, { pid: b.productId, qty: 1, uid: b.uid, from: 'belt:' + (reg.def ? reg.def.id : ''), to: 'sold', tx: _payTx }); }
    const g = b.group;
    W.addAnim(0.2, (k) => { g.scale.setScalar(Math.max(0.001, 1 - k)); }, () => scene.remove(g));
    beltMeshes = beltMeshes.filter((x) => x !== g);
  }
  reg.items = [];
  reg.customer = null;
  reg.wrap = false;
  refreshPOS(reg);
  later(0.9, () => leaveStore(c));
  later(1.2, () => { advanceQueues(); layoutQueue(reg); });
  updateHUD(true);
  if (G.phase === 'tablet') renderTablet();
}
function spawnGiftBox(reg) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.24), new THREE.MeshStandardMaterial({ color: 0xf7f0e0, roughness: 0.7 }));
  box.position.y = 0.11; g.add(box);
  for (const s of [-1, 1]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.23, 0.245), new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.3 }));
    rib.position.set(s * 0.08, 0.11, 0); g.add(rib);
  }
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 12), new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4 }));
  bow.rotation.x = Math.PI / 2; bow.position.y = 0.23; g.add(bow);
  const yaw = reg.def.yaw || 0;
  g.position.set(reg.def.cx + Math.sin(yaw) * 0.55, reg.world.beltY - 0.9, reg.def.cz + Math.cos(yaw) * 0.55);
  scene.add(g);
  g.scale.setScalar(0.2);
  W.addAnim(0.35, (k) => g.scale.setScalar(0.2 + k * 0.8));
  later(14, () => scene.remove(g));
}
function resolveTheft(c, reg) {
  if (!c.alive || reg.customer !== c) return;
  // P0-07: 자유 설치 CCTV(G.cctvUnits, 층·월드 좌표 반경 9.5m) + 기존 레거시 CCTV(G.cctv 존) OR 판정
  const zone = c.zone || 'starter';
  const rf = reg.def && reg.def.floor !== undefined ? reg.def.floor : 0;
  const rx = (reg.def && reg.def.cx != null) ? reg.def.cx : c.pos.x;
  const rz = (reg.def && reg.def.cz != null) ? reg.def.cz : c.pos.z;
  const coveredByUnit = cctvCovers(rx, rz, rf);
  const coveredByZone = cctvZones().has(zone);
  const covered = coveredByUnit || coveredByZone;
  const txTheft = Econ.nextTxId(G, 'theft');
  if (!Econ.claimTx(G, txTheft, null, { epoch: Econ.currentRecoveryEpoch(G) })) return;
  const items = reg.items.slice();
  const value = items.reduce((n, b) => n + (Number(b.price) || 0), 0);   // 판매가 기준 참고 손실액
  const costSum = items.reduce((n, b) => n + ((BY_ID[b.productId] && BY_ID[b.productId].cost) || 0), 0);
  const qty = items.length;
  if (covered) {
    statsAdd('caught', 1); statsAdd('dayCaught', 1);
    G.pt += 1; statsAdd('dayPt', 1);
    c.bubble('저, 저기요…', 2.4);
    toast('CCTV 적발 — 도난을 막았습니다 (+1 PT)', 'ok');
    audio.error();
    // 계산 없이 퇴장 — 적발된 벨트 상품은 재고로 반환
    const returned = returnBelt(reg, 'theft_caught');
    Econ.logTx(G, { id: txTheft, type: 'theft_caught', reg: reg.def ? reg.def.id : null, qty, value, cost: costSum, returned, by: coveredByUnit ? 'cctv_unit' : 'cctv_zone', rx: +rx.toFixed(2), rz: +rz.toFixed(2), floor: rf });
    reg.items.forEach((b) => { scene.remove(b.group); beltMeshes = beltMeshes.filter((x) => x !== b.group); });
    reg.items = []; reg.customer = null;
    c.basket = [];
    later(0.7, () => leaveStore(c));
    later(1.1, () => { advanceQueues(); layoutQueue(reg); });
  } else {
    statsAdd('stolen', 1); statsAdd('dayStolen', 1);
    statsAdd('dayStolenItems', qty); statsAdd('stolenItems', qty);
    statsAdd('stolenLoss', value); statsAdd('dayStolenLoss', value);            // 판매가 기준 참고
    statsAdd('dayInventoryLoss', costSum); statsAdd('inventoryLoss', costSum);   // 재고 손실(원가 기준)
    // P0-07: 미적발 상품 도난은 재고 손실만 기록 — 실제 현금 도난이 없으므로 현금 차감 금지(현금 손실 0)
    G.rep = Math.max(0, G.rep - 0.25);
    G.pt = Math.max(0, G.pt - 2);
    c.bubble('…', 1.6);
    toast('도난 발생 — CCTV 사각지대 (' + qty + '개 · ' + fmt(value) + ' 손실)', 'warn');
    audio.error();
    // 미적발 — 상품은 손실 확정(재고 손실), 다시 재고로 반환되지 않게 표시
    for (const b of reg.items) { if (b.uid) { Econ.markReturned(G, b.uid); Econ.logMove(G, { pid: b.productId, qty: 1, uid: b.uid, from: 'belt:' + (reg.def ? reg.def.id : ''), to: 'lost', tx: txTheft }); } }
    Econ.logTx(G, { id: txTheft, type: 'theft_lost', reg: reg.def ? reg.def.id : null, qty, value, cost: costSum, cashLoss: 0, rx: +rx.toFixed(2), rz: +rz.toFixed(2), floor: rf });
    reg.items.forEach((b) => { scene.remove(b.group); beltMeshes = beltMeshes.filter((x) => x !== b.group); });
    reg.items = []; reg.customer = null;
    later(0.7, () => leaveStore(c));
    later(1.1, () => { advanceQueues(); layoutQueue(reg); });
  }
  updateHUD(true);
}
function drawPOSLocal(pos, info) {
  if (!pos || !pos.ctx) return;
  const TEX = W.texModule;
  if (!TEX) return;
  TEX.drawPOS(pos.ctx, 512, 320, info);
  pos.tex.needsUpdate = true;
}

/* ================= 손님 AI ================= */
const BROWSE = ['이거 괜찮네', '선물용으로 좋겠다', '색이 예쁘다', '가격 괜찮은데?', '이번 시즌 인기라며', '고민되네…'];
const PICK = ['이거 주세요', '이걸로 할게요', '하나만 더', '포장해 주세요'];
const FOOD = ['여기 커피 맛있네', '디저트도 사야지', '잠깐 앉았다 갈까', '냄새 좋다…'];
/* ── 매대 선택·도착 검증의 단일 기준(MGD-009, fail-closed) ─────────────────────
   unlockedShelfPool·browse·takeFromShelf 가 모두 같은 규칙을 쓴다.
   미확인 zone 은 false(통과 금지), zone→층 매핑이 실제 부스 층과 다르면 false. */
const SHELF_ZONE_FLOOR = { starter: 0, fashion: 0, food: -1, b1: -1, floor2: 1, floor3: 3, floor4: 4, floor5: 5 };
function shelfZoneOpen(zone, floor) {
  if (SHELF_ZONE_FLOOR[zone] === undefined || SHELF_ZONE_FLOOR[zone] !== floor) return false;
  switch (zone) {
    case 'starter': return !!G.zones.starter;
    case 'fashion': return !!G.zones.fashion;
    // food(식당가) · b1(베이커리·식품관)은 모두 B1(층 코드 -1) 매대다 — B1 해금 전에는 선택 금지
    case 'food':
    case 'b1': return !!(G.floors.B1 && G.zones.b1);
    // 2F 는 게이트가 실제로 열려 있어야 한다(해금 플래그만으로는 부족)
    case 'floor2': return floor2Open() && !(W.floor2Gate || []).some((c) => c.active !== false);
    case 'floor3': return !!(G.floors['3F'] && G.zones.floor3);
    case 'floor4': return !!(G.floors['4F'] && G.zones.floor4);
    case 'floor5': return !!(G.floors['5F'] && G.zones.floor5);
    default: return false;
  }
}
let SHELF_BOOTH_MAP = null;
function shelfBooth(s) {
  if (!s || !s.boothId || !W.booths) return null;
  if (!SHELF_BOOTH_MAP || SHELF_BOOTH_MAP.size !== W.booths.length) SHELF_BOOTH_MAP = new Map(W.booths.map((b) => [b.id, b]));
  return SHELF_BOOTH_MAP.get(s.boothId) || null;
}
/* 재고 정합 — 실제 슬롯에 연결된 유효 상품만 재고로 인정한다(빈 슬롯·유령 상품 제외) */
function shelfHasStock(s) {
  if (!s || !s.slotPid || !Array.isArray(s.items) || !s.items.length) return false;
  for (const m of s.items) {
    const ud = m && m.userData;
    if (!ud || !ud.pid || !BY_ID[ud.pid]) continue;
    const si = ud.slotIndex;
    if (si === undefined || si === null || s.slotPid[si] !== ud.pid) continue;
    return true;
  }
  return false;
}
/* 매대 정면(yaw) 기준 좌우(off)·앞뒤(dep) 오프셋을 월드 좌표로 — 월드 x/z 에 그대로 더하면
   동/서 방향 매대에서 목표가 벽·아일랜드 콜라이더로 파고든다(구 MGD-001 D-03). */
function shelfStandTarget(shelf, off = 0, dep = 0) {
  const st = shelf.stand;
  const yaw = st.yaw ?? 0;
  const sideX = Math.cos(yaw), sideZ = -Math.sin(yaw);
  const fwdX = Math.sin(yaw), fwdZ = Math.cos(yaw);
  return { x: st.x + sideX * off + fwdX * dep, z: st.z + sideZ * off + fwdZ * dep };
}
/* 접근 가능 영역 — 스탠드와 좌우 오프셋 지점이 실제 이동 가능 칸(콜라이더·영역 밖 아님)인지 */
function shelfApproachFree(s) {
  const st = s && s.stand;
  if (!st) return false;
  const layer = s.floor ?? 0;
  if (!nav.pointFree(layer, st.x, st.z, 0.2)) return false;
  for (const off of [0, 0.325, -0.325, 0.65, -0.65]) {
    const p = shelfStandTarget(s, off, 0);
    if (nav.pointFree(layer, p.x, p.z, 0.2)) return true;
  }
  return false;
}
/* 해금·층·점유(활성/가시/브랜드/부스 표시)·재고 정합·접근 가능 영역·층 이동 수단을 전부 검증.
   fromLayer 를 주면 손님이 지금 있는 층에서 실제로 갈 수 있는 매대인지도 확인한다. */
function shelfSelectable(s, fromLayer = null) {
  if (!s || !s.id || !s.boothId) return false;
  if (!s.active) return false;
  if (!s.group || !s.group.visible) return false;
  if (!G.brands || !G.brands.has(s.brand)) return false;
  const floor = s.floor ?? 0;
  if (!Object.prototype.hasOwnProperty.call(SHELF_ZONE_FLOOR, s.zone)) return false;   // 미확인 zone → fail-closed
  if (!shelfZoneOpen(s.zone, floor)) return false;
  if (!floorUnlocked(floorIdOfCode(floor))) return false;
  const booth = shelfBooth(s);
  if (!booth || !booth.group || !booth.group.visible) return false;                    // 매장 점유(열린 부스) 확인
  if ((booth.floor ?? 0) !== floor) return false;
  if (!shelfHasStock(s)) return false;
  if (!shelfApproachFree(s)) return false;
  // 층 이동 수단 — 3F~5F 는 엘리베이터 전용(램프·계단 링크 없음)
  if (floor > 1 && !(G.transport && G.transport.elevator)) return false;
  if (fromLayer !== null && fromLayer !== undefined) {
    const fl = fromLayer | 0;
    if (fl !== floor) {
      if (fl === 2) { if (floor !== 0 && floor !== 1) return false; }             // 2F 램프 위
      else if (fl === 7) { if (floor !== 0 && floor !== -1) return false; }       // B1 램프 위
      else if (fl > 1 || floor > 1) { if (!(G.transport && G.transport.elevator)) return false; }  // 3F~5F
      else if ((fl === 0 && floor === 1) || (fl === 1 && floor === 0)) { if (!floor2Open()) return false; }
      else if ((fl === 0 && floor === -1) || (fl === -1 && floor === 0)) { if (!(G.floors.B1 && G.zones.b1)) return false; }
      else if (fl < -1 || floor < -1) { return false; }   // B2(주차장) ↔ 매장층 직접 경로 없음
    }
  }
  return true;
}
function unlockedShelfPool(opts = {}) {
  const fromLayer = opts.fromLayer === undefined ? null : opts.fromLayer;
  return W.shelves.filter((s) => shelfSelectable(s, fromLayer)
    && (!opts.zone || s.zone === opts.zone)
    && (!opts.notFood || s.zone !== 'food')
    && (!opts.food || s.zone === 'food')
    && (opts.floor === undefined || s.floor === opts.floor)
    && (opts.maxFloor === undefined || (s.floor ?? 0) <= opts.maxFloor));
}
function pickShelfFor(c, opts = {}) {
  let pool = unlockedShelfPool({ ...opts, maxFloor: opts.maxFloor ?? 1, fromLayer: opts.fromLayer !== undefined ? opts.fromLayer : (c ? c.layer : null) });
  if (!pool.length) return null;
  if (c.vip) {
    pool = [...pool].sort((a, b) => (BY_ID[b.productId] || BY_ID[b.tier]).price - (BY_ID[a.productId] || BY_ID[a.tier]).price).slice(0, 6);
  }
  return pool[Math.floor(Math.random() * pool.length)];
}
function spawnCarGroup() {
  const bays = activeBays().filter((b) => !G.cars.some((c) => c.bay === b) && !(W.parkedBays || []).includes(b.idx));
  if (!bays.length) return false;
  const bay = bays[Math.floor(Math.random() * bays.length)];
  const group = makeCar(['#2c3a4a', '#8a2a2a', '#e8e8e4', '#3a3a40', '#5a6a7a', '#c9b18c'][Math.floor(Math.random() * 6)]);
  group.position.set(bay.x, 0, L.parking.roadZ + 2.2);
  group.rotation.y = 0;
  scene.add(group);
  const car = { group, bay, state: 'drive', path: [{ x: bay.x, z: L.parking.laneZ }, { x: bay.x, z: bay.z + 1.2 * bay.dir }, { x: bay.x, z: bay.z }], customers: [], collider: null, dir: bay.dir };
  G.cars.push(car);
  return true;
}
function activeBays() {
  const p = L.parking;
  const sorted = [...p.bays].sort((a, b) => (Math.abs(a.x) + Math.abs(a.z - 16) * 0.2) - (Math.abs(b.x) + Math.abs(b.z - 16) * 0.2));
  return sorted.slice(0, G.parkingCap);
}
function updateCars(dt) {
  for (const car of [...G.cars]) {
    if (car.state === 'drive' || car.state === 'leave') {
      const t = car.path[0];
      if (!t) {
        if (car.state === 'leave') { scene.remove(car.group); G.cars = G.cars.filter((c) => c !== car); }
        else { car.state = 'parked'; parkCar(car); }
        continue;
      }
      const dx = t.x - car.group.position.x, dz = t.z - car.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) { car.path.shift(); continue; }
      const step = Math.min(d, 5.2 * dt);
      car.group.position.x += (dx / d) * step;
      car.group.position.z += (dz / d) * step;
      const yaw = Math.atan2(dx, dz);
      let diff = yaw - car.group.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      car.group.rotation.y += diff * Math.min(1, dt * 6);
    } else if (car.state === 'parked') {
      // 정차 후 손님 하차
      if (!car.spawned) {
        car.spawned = true;
        later(0.8, () => {
          const n = 1 + (Math.random() > 0.55 ? 1 : 0);
          for (let i = 0; i < n; i++) {
            if (G.customers.length >= custCap()) break;   // 동시 손님 상한 준수(저사양 포함 · 오픈런 대기줄 포함)
            const c = new Customer(GAME, { vip: Math.random() < vipChance(), shady: Math.random() < diff().theft });
            // 주차 칸(차 사이) 대신 정문 앞 보도로 내린다
            const curb = curbSpot(car.bay.x, 0.25);
            c.group.position.set(curb.x, 0, curb.z);
            c.layer = 0;
            c.car = car;
            car.customers.push(c);
            G.customers.push(c);
            enterStore(c);
          }
          // 부모 손님과 함께 온 어린이 (4F 키즈관·장난감 구경)
          if (Math.random() < 0.3 && G.customers.length < custCap()) {
            const kid = new Customer(GAME, { child: true });
            const kcurb = curbSpot(car.bay.x, 0.65);
            kid.group.position.set(kcurb.x, 0, kcurb.z);
            kid.layer = 0;
            kid.car = car;
            car.customers.push(kid);
            G.customers.push(kid);
            enterStore(kid);
          }
        });
      }
      if (car.leaveCheck && car.customers.every((c) => !c.alive || c.done)) {
        car.collider.active = false;
        rebuildNav();
        car.state = 'leave';
        car.path = [{ x: car.bay.x, z: L.parking.laneZ }, { x: car.bay.x, z: L.parking.roadZ + 2.6 }];
      }
    }
  }
}
function parkCar(car) {
  car.group.position.set(car.bay.x, 0, car.bay.z);
  car.group.rotation.y = car.bay.dir > 0 ? 0 : Math.PI;
  car.state = 'parked';
  car.collider = W.addCollider(car.bay.x - 0.8, car.bay.x + 0.8, car.bay.z - 1.9, car.bay.z + 1.9, { floor: 0, tag: 'car' });
  // 차 밑에 손님이 있으면 밖으로 비켜 세운다
  for (const c of G.customers) {
    if (Math.hypot(c.pos.x - car.bay.x, c.pos.z - car.bay.z) < 5) c.trail = [];
    if (!nav.insideCollider(c.layer, c.pos.x, c.pos.z, 0.05)) continue;
    const side = c.pos.x >= car.bay.x ? 1.6 : -1.6;
    const nx = car.bay.x + side;
    if (nav.pointFree(c.layer, nx, c.pos.z, 0.3)) c.pos.x = nx;
    else c.pos.z = car.bay.z + (c.pos.z >= car.bay.z ? 2.7 : -2.7);
    c.trail = [];
    if (c.repath) c.repath();
    else if (c.path) c.path = [];
  }
  rebuildNav();
}
/* 정문 앞 보도(차가 없는 띠) 좌표 — x는 건물 폭 안으로, z는 주차 칸 앞 */
function curbSpot(x, jitter = 0) {
  // 손님은 정문 앞 '중앙' 보도로만 내린다 — 차 사이·외벽 틈으로 새지 않게.
  //   이미 서 있는 손님과 1.2m 이상 떨어진 자리를 고른다(두 명이 겹쳐 서는 문제).
  //   보도 볼라드 콜라이더 안에 내리지 않도록(pointFree) 빈 자리만 고른다.
  const base = Math.max(-6.2, Math.min(6.2, x * 0.25));
  let best = null, bestD = -1, fallback = null, fbD = -1;
  for (let k = 0; k < 14; k++) {
    const cx = Math.max(-6.2, Math.min(6.2, base + (Math.random() - 0.5) * 4.6));
    const cz = L.floor.z2 + 0.8 + jitter + (Math.random() - 0.5) * 0.5;
    let d = 9;
    for (const c of G.customers) if (c.alive) d = Math.min(d, Math.hypot(c.pos.x - cx, c.pos.z - cz));
    if (d > fbD) { fbD = d; fallback = { x: cx, z: cz }; }
    if (!nav.pointFree(0, cx, cz, 0.3)) continue;
    if (d > bestD) { bestD = d; best = { x: cx, z: cz }; }
    if (d > 1.2) break;
  }
  if (best) return best;
  // 그래도 없으면 정문 앞 중앙 보도 고정 좌표
  const fb = { x: 0, z: L.floor.z2 + 0.8 + jitter };
  return nav.pointFree(0, fb.x, fb.z, 0.3) ? fb : fallback;
}
// 분수 광장 스폰 — 분수대(중심 0, 25.8 · 반지름 2.5) 둘레의 빈 자리에서만 등장
function plazaSpawnSpot() {
  const spots = [];
  for (const [x, z] of [[-5.0, 23.4], [5.0, 23.4], [-4.6, 20.4], [4.6, 20.4], [-5.6, 26.4], [5.6, 26.4], [-3.2, 18.6], [3.2, 18.6]]) {
    if (nav.pointFree(0, x, z, 0.35)) spots.push({ x, z });
  }
  const base = spots.length ? spots[Math.floor(Math.random() * spots.length)] : { x: 0, z: 17.5 };
  return { x: base.x + (Math.random() - 0.5) * 0.9, z: base.z + (Math.random() - 0.5) * 0.9 };
}
// 손님이 차 콜라이더에 끼면 가장 가까운 보도로 꺼내고 경로를 다시 잡는다
function unstickCustomer(c) {
  const tag = nav.insideCollider(c.layer, c.pos.x, c.pos.z, 0.02);
  if (!tag) return false;
  const isCar = tag === 'car' || tag === 'parked-car';
  let nx = c.pos.x, nz = c.pos.z;
  if (isCar) {
    const spot = curbSpot(c.pos.x, 0.1);
    nx = spot.x; nz = spot.z;
  } else {
    const nf = nav.nearestFree(c.layer, c.pos.x, c.pos.z);
    if (nf) { nx = nav.cx(nf.i); nz = nav.cz(nf.j); }
  }
  if (!nav.pointFree(c.layer, nx, nz, 0.22)) return false;
  c.pos.x = nx; c.pos.z = nz;
  c.group.position.set(nx, c.group.position.y, nz);
  c.trail = [];
  c.path = [];
  c.moving = false;
  return true;
}
function vipChance() {
  return Math.min(0.4, 0.07 + 0.02 * (prestigeLevel() - 1) + (G.parkingCap - 4) * 0.008 + (G.transport.elevator ? 0.05 : 0));
}
function enterStore(c) {
  c.state = 'enter';
  // 문 안쪽 좌/우 레인을 거쳐 들어온다 — 한 점에 몰려 서로 밀어내지 않게
  const lane = c.lane || (Math.random() < 0.5 ? -1 : 1);
  // Phase A: 모든 손님이 같은 한 점(0, 11.6)을 거치며 5~6명이 겹쳐 뭉치던 문제 → 레인·좌표를 랜덤 분산
  const hx = (Math.random() - 0.5) * 5.2, hz = 10.4 + Math.random() * 1.6;
  // goTo 실패 시 도착 콜백은 호출되지 않는다(MGD-009) — 실패하면 다음 구간/쇼핑 단계로 안전하게 넘긴다
  const toShop = () => { if (!c.goTo(hx, hz, 0, () => planShopping(c))) planShopping(c); };
  if (!c.goTo(lane * (1.3 + Math.random() * 1.9), 12.2 + Math.random() * 1.6, 0, toShop)) toShop();
}
function planShopping(c) {
  if (!c.alive || c._leaving) return;
  // P1: 태블릿 열람 중(phase 'tablet')에도 손님이 쇼핑을 계속한다(예전엔 입장/쇼핑이 중단되고 퇴장했다)
  if (G.phase !== 'play' && G.phase !== 'tablet') { leaveStore(c); return; }
  // 🏃 오픈런 손님은 식음료·구경 없이 인기/한정 매대로 곧장 달려간다
  if (c.openRunner) { planOpenRun(c); return; }
  const foodPool = unlockedShelfPool({ food: true, fromLayer: c.layer });
  const goFood = G.zones.food && foodPool.length && Math.random() < 0.42;
  const shelf = goFood ? pickShelfFor(c, { food: true }) : null;
  if (shelf) {
    c.ate = true;
    browse(c, shelf, () => {
      if (!c.alive || c._leaving) return;
      // 푸드코트 테이블에 잠깐 앉기 — 현재 있는 층(B1 등)의 테이블을 고르고 같은 레이어로 간다
      if (!W.tables.length) return afterFood(c);
      const sameFloor = W.tables.filter((t) => (t.floor ?? 0) === c.layer);
      const pool = sameFloor.length ? sameFloor : W.tables;
      const table = pool[Math.floor(Math.random() * pool.length)];
      const seat = table.seats[Math.floor(Math.random() * table.seats.length)];
      const tLayer = table.floor ?? 0;
      // P1: 의자 콜라이더 추가 후 — 의자 중심이 막혀 있으면 테이블 바깥쪽 빈 자리로 걸어가 선다
      let sx2 = seat.x, sz2 = seat.z;
      if (!nav.pointFree(tLayer, sx2, sz2, 0.29)) {
        const dx = seat.x - table.x, dz = seat.z - table.z, dl = Math.hypot(dx, dz) || 1;
        for (const d of [0.62, 0.78, 0.95]) {
          const px = seat.x + (dx / dl) * d, pz = seat.z + (dz / dl) * d;
          if (nav.pointFree(tLayer, px, pz, 0.29)) { sx2 = px; sz2 = pz; break; }
        }
      }
      c.state = 'sit';
      const okSeat = c.goTo(sx2, sz2, tLayer, () => {
        c.group.rotation.y = seat.yaw;
        c.bubble('음~ 맛있다', 2.6);
        audio.pop();
        later(2.6, () => { c.state = 'walk'; afterFood(c); });
      });
      // 착석 경로 실패 — 앉은 척하지 않고 바로 다음 단계로 복귀
      if (!okSeat) { c.state = 'walk'; afterFood(c); }
    });
  } else {
    const n = c.vip ? 2 + Math.floor(Math.random() * 2) : (c.basket.length ? 1 : 1 + (Math.random() > 0.55 ? 1 : 0));
    shopRounds(c, n);
  }
}
function visitRestroom(c, cb) {
  if (!c.alive || !W.restroom) { cb && cb(); return; }
  c.state = 'restroom';
  c.bubble('화장실 다녀올게요', 2.0);
  const ok = c.goTo(W.restroom.x, W.restroom.z, 0, () => {
    later(2.2 + Math.random() * 1.2, () => {
      G.rep = Math.min(5, G.rep + 0.03 * (G.region === 'town' ? 1.3 : 1));
      G.stats.restroom = (G.stats.restroom || 0) + 1;
      G.pt += 0.5;
      c.bubble('깔끔하네요 👍', 1.8);
      cb && cb();
    });
  });
  if (!ok) { c.state = 'walk'; cb && cb(); }
}
function afterFood(c) {
  if (!c.alive || c._leaving) return;
  if (Math.random() < 0.3) { visitRestroom(c, () => afterFoodShop(c)); return; }
  afterFoodShop(c);
}
function afterFoodShop(c) {
  if (!c.alive || c._leaving) return;
  // 식음료 후 1층 잡화/패션 한 번 더 (시너지)
  const pool = unlockedShelfPool({ notFood: true, fromLayer: c.layer });
  if (pool.length) {
    G.stats.food += 1;
    const shelf = pool[Math.floor(Math.random() * pool.length)];
    c.satisfied = true;
    c.bubble('소화도 시킬 겸 둘러볼까', 2.4);
    browse(c, shelf, () => shopRounds(c, 1));
  } else shopRounds(c, 1);
}
function shopRounds(c, n) {
  if (!c.alive || c._leaving) return;
  if (n <= 0) {
    if (Math.random() < 0.12 && W.restroom) { visitRestroom(c, () => goCheckout(c)); return; }
    return goCheckout(c);
  }
  const fl = c.layer;
  const prefer2F = G.zones.floor2 && (c.vip ? Math.random() < 0.55 : Math.random() < 0.3 + (G.transport.elevator ? 0.08 : 0));
  const pool2 = unlockedShelfPool({ zone: 'floor2', fromLayer: fl });
  const pool1 = unlockedShelfPool({ notFood: true, maxFloor: 1, fromLayer: fl });
  // 3F~5F 매대 — 엘리베이터가 있을 때 · B1 푸드홀 매대 — 1F↔B1 에스컬레이터로 걸어서 오간다
  const poolUp = unlockedShelfPool({ notFood: true, fromLayer: fl }).filter((sh) => (sh.floor ?? 0) > 1);
  const poolB1 = unlockedShelfPool({ notFood: true, fromLayer: fl }).filter((sh) => (sh.floor ?? 0) === -1);
  let shelf = null;
  const r = Math.random();
  if (prefer2F && pool2.length) shelf = pool2[Math.floor(Math.random() * pool2.length)];
  else if (poolB1.length && r < 0.18) shelf = poolB1[Math.floor(Math.random() * poolB1.length)];
  else if (poolUp.length && G.transport.elevator && r < 0.42) shelf = poolUp[Math.floor(Math.random() * poolUp.length)];
  else if (pool1.length) shelf = pool1[Math.floor(Math.random() * pool1.length)];
  else if (pool2.length) shelf = pool2[Math.floor(Math.random() * pool2.length)];
  else if (poolUp.length) shelf = poolUp[Math.floor(Math.random() * poolUp.length)];
  if (!shelf) return goCheckout(c);
  browse(c, shelf, () => shopRounds(c, n - 1));
}
/* browse 진행 상태 정리 — 예약 타이머 취소 + 매대 연결 해제 */
function endBrowse(c, snap = null) {
  if (!c) return;
  if (snap) {
    if (snap.timer) { cancelLater(snap.timer); snap.timer = null; }
    if (c._browse !== snap) return;   // stale 스냅샷은 현재 상태를 건드리지 않는다
  }
  if (c._browse) {
    if (c._browse.timer) { cancelLater(c._browse.timer); c._browse.timer = null; }
    c._browse = null;
  }
  c.shelf = null; c.zone = null;
}
/* browse 실패(경로·도착 검증·매대 재검증 실패) — 상품을 집지 않고 다음 단계로 안전하게 복귀 */
function failBrowse(c, snap) {
  if (!c || !snap || c._browse !== snap || snap.failed) return;
  snap.failed = true;
  if (snap.timer) { cancelLater(snap.timer); snap.timer = null; }
  c._browse = null;
  c.shelf = null; c.zone = null;
  c.rush = false;
  if (c.state === 'browse' || c.state === 'elevator') c.state = 'walk';
  const cont = snap.cb;
  if (!c.alive || c._leaving || typeof cont !== 'function') return;
  later(0.05, () => { if (c.alive && !c._leaving) { try { cont(); } catch (e) { console.warn(e); } } });
}
function browse(c, shelf, cb, opts = {}) {
  if (!c.alive || c._leaving || !shelf) return cb && cb();
  const layer = shelf.floor !== undefined ? shelf.floor : (shelf.zone === 'floor2' ? 1 : 0);
  // 이전 매대에 남은 예약 타이머가 있으면 취소(다른 매대로 옮긴 뒤의 stale 구매 방지)
  if (c._browse) endBrowse(c, c._browse);
  let aborted = false;
  const abort = () => {
    if (aborted) return;
    aborted = true;
    if (c._browse) endBrowse(c, c._browse);
    else { c.shelf = null; c.zone = null; }
    c.rush = false;
    if (c.state === 'browse' || c.state === 'elevator') c.state = 'walk';
    if (c.alive && !c._leaving && typeof cb === 'function') later(0.05, () => { if (c.alive && !c._leaving) { try { cb(); } catch (e) { console.warn(e); } } });
  };
  // 선택 시점(이동 전)에도 해금·층·점유·재고·접근 영역을 재검증한다 — 부적격 매대는 고르지 않는다
  if (!shelfSelectable(shelf, c.layer)) { abort(); return; }
  c.shelf = shelf;
  c.zone = shelf.zone;
  const go = () => {
    if (!c.alive || c._leaving || aborted) return;
    if (c._browse) return;   // 이미 이 손님의 다른 browse 가 진행 중
    // 엘리베이터로 층을 옮긴 뒤 다시 검증 — 해금이 바뀌었거나 매대가 사라졌으면 진행하지 않는다
    if (!shelfSelectable(shelf, c.layer)) { abort(); return; }
    const st = shelf.stand;
    if (!st) { abort(); return; }
    // 같은 매대를 여러 손님이 볼 때 한 점에 겹쳐 서지 않게 좌우로 살짝 흩어 세운다.
    // 오프셋은 매대 정면(yaw) 기준 좌우 축으로 돌려 적용한다(월드 x/z 가산 금지 — 구 MGD-001 D-03).
    if (c._standOff === undefined) c._standOff = (Math.random() - 0.5) * 1.3;
    c.standOff = c._standOff;
    const dep = (Math.random() - 0.5) * 0.35;
    let target = null;
    for (const k of [1, 0.75, 0.5, 0.25, 0]) {
      const p = shelfStandTarget(shelf, c.standOff * k, dep * k);
      if (nav.pointFree(layer, p.x, p.z, 0.2)) { target = p; break; }
    }
    if (!target) { abort(); return; }
    const sx2 = target.x, sz2 = target.z;
    c.state = 'browse';
    const token = (c._browseSeq = (c._browseSeq || 0) + 1);
    const snap = { token, shelfId: shelf.id, boothId: shelf.boothId, layer, sx: sx2, sz: sz2, standX: st.x, standZ: st.z, phase: 'to', timer: null, cb, failed: false };
    c._browse = snap;
    const onArrive = () => {
      if (c._browse !== snap || snap.failed) return;   // 매대가 바뀐 뒤 도착한 stale 콜백은 무시
      if (!c.alive || c._leaving || c.state !== 'browse') { failBrowse(c, snap); return; }
      // 도착 반경·층·매대 재검증 — 스탠드 2.0m 이내이면서 목표 지점 0.7m 이내일 때만 "도착"으로 인정한다
      const standDist = Math.hypot(c.pos.x - st.x, c.pos.z - st.z);
      const targetDist = Math.hypot(c.pos.x - sx2, c.pos.z - sz2);
      if (c.shelf !== shelf || c.layer !== layer || standDist > 2.0 || targetDist > 0.7 || !shelfSelectable(shelf, c.layer)) {
        failBrowse(c, snap); return;
      }
      c.rush = false;   // 🏃 목적지 매대에 도착 — 돌진 종료, 진열대 앞에서 구경
      c.group.rotation.y = st.yaw;
      c.bubble(c.openRunner ? R(OPENRUN_BROWSE) : R(BROWSE), 2.2);
      c.playAnim = 'idle';
      snap.phase = 'wait';
      // 상층·지하에서 쇼핑을 마치면 엘리베이터로 1F에 내려와 계산·퇴장한다
      const wait = opts.fast ? 0.5 + Math.random() * 0.4 : 1.3 + Math.random() * 1.1;
      snap.timer = later(wait, () => {
        snap.timer = null;
        if (c._browse !== snap || !c.alive || c._leaving) return;   // 취소·이탈된 stale 타이머는 실행하지 않는다
        snap.phase = 'pick';
        takeFromShelf(c, shelf, () => {
          if (c._browse === snap) c._browse = null;
          if (!c.alive || c._leaving) return;
          // 2026-12-19: 3F~5F 손님은 그 층에서 쇼핑을 이어 가고 그 층 계산대에서 결제한 뒤 엘리베이터로 1F 퇴장한다.
          //   (예전엔 아이템을 집자마자 1F 로 내려가 3F·4F 계산대 XZ 좌표를 1F 에서 쓰는 바람에 순간이동처럼 사라졌다)
          if (c.layer === 3 || c.layer === 4 || c.layer === 5) { cb && cb(); return; }
          if (c.layer !== 0 && c.layer !== 2 && c.layer !== 7) {
            if (G.transport.elevator) elevatorRide(c, 0, cb, () => { if (c.alive && !c._leaving) cb && cb(); });
            else if (c.layer === 1 || c.layer === -1) cb && cb();   // 2F·B1 은 자기 층 계산대/매장에서 계산한다
            else { c.layer = 0; c.pos.set(0, 0, 11.6); c.group.position.set(0, 0, 11.6); cb && cb(); }
          } else cb && cb();
        }, snap);
      });
    };
    const ok = c.goTo(sx2, sz2, layer, onArrive);
    // 경로 실패 — goTo 가 도착 콜백을 부르지 않으므로 도착으로 취급하지 않고 다음 단계로 복귀
    if (!ok) failBrowse(c, snap);
  };
  // 층 이동: 1F↔2F·1F↔B1 은 램프(에스컬레이터)·엘리베이터, 3F~5F 는 엘리베이터로만 이동한다(없으면 방문 포기)
  const curL = c.layer;
  const upperL = (l) => l === 3 || l === 4 || l === 5;
  if (curL !== layer && curL !== 2 && curL !== 7) {
    if (layer === 0 || layer === 1 || layer === -1) {
      // 3F~5F 에서 내려올 때는 엘리베이터가 필수(램프로는 못 내려온다) — VIP·다품목 조건과 무관하게 태운다
      if (G.transport.elevator && (c.vip || c.basket.length >= 2 || upperL(curL))) elevatorRide(c, layer, go, abort);
      else if (upperL(curL)) { abort(); return; }
      else go();
    } else if (G.transport.elevator) {
      elevatorRide(c, layer, go, abort);
    } else { abort(); return; }
  } else go();
}
function Layer(l) { return l === 1 ? 1 : 0; }
function elevatorRide(c, floor, cb, onFail = null) {
  const p = W.elevatorPad || { x: -16.56, z: -2.5 };
  const cur = c.layer;
  if (cur === floor) { cb && cb(); return true; }
  // 경로·승강구 실패 — 도착 콜백(cb)을 부르지 않고 호출자의 실패 처리(onFail)로 안전하게 복귀한다
  const fail = () => {
    if (c.state === 'elevator') c.state = 'walk';
    if (c.alive && !c._leaving && typeof onFail === 'function') onFail();
    return false;
  };
  c.state = 'elevator';
  c.bubble('엘리베이터', 1.2);
  const arrive = () => {
    later(1.3, () => {
      if (!c.alive || c._leaving) return;
      c.pos.set(p.x, 0, p.z);
      c.layer = floor;
      c.group.position.set(p.x, surfaceY(p.x, p.z, floor), p.z);
      cb && cb();
    });
  };
  // 승강구가 문 닫힘 등으로 막혀 있어도(pointFree 실패) arrive()를 곧바로 부르지 않는다 —
  // 실제 경로(승강구 앞 빈 칸으로 스냅)를 찾아 걸어간 뒤에만 도착 처리하고, 경로조차 없으면 실패한다.
  const ok = c.goTo(p.x, p.z, cur, arrive);
  if (!ok) return fail();
  // 스냅된 경로 끝이 승강구에서 너무 멀이면(승강구 일대가 막혀 접근 불가) 도착으로 처리하지 않는다
  const last = c.path && c.path.length ? c.path[c.path.length - 1] : null;
  if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 2.0) {
    c.moving = false; c.path = []; c.onArrive = null;
    return fail();
  }
  return true;
}
function takeFromShelf(c, shelf, cb, snap = null) {
  if (!c.alive || c._leaving) return;
  // 진입 전 재검증 — 위치·층·매대 활성/해금·재고·스냅샷 정합. "2m 거리"만으로는 통과시키지 않는다.
  const st = shelf && shelf.stand;
  const layer = shelf ? (shelf.floor ?? 0) : null;
  const nearStand = !!(st && Math.hypot(c.pos.x - st.x, c.pos.z - st.z) <= 2.0);
  const snapOk = snap == null || (c._browse === snap && snap.shelfId === shelf.id && snap.phase === 'pick');
  const valid = !!shelf && nearStand && snapOk && c.state === 'browse' && c.layer === layer
    && shelfSelectable(shelf, c.layer) && shelfHasStock(shelf);
  if (!valid) {
    // 매대 앞이 아니거나 매대가 더 이상 유효하지 않다 — 상품을 집지 않고 다음 단계로 복귀
    if (snap) {
      if (snapOk) failBrowse(c, snap);
      else if (snap.timer) { cancelLater(snap.timer); snap.timer = null; }
      return;
    }
    endBrowse(c);
    later(0.05, () => { if (c.alive && !c._leaving) cb && cb(); });
    return;
  }
  const noStock = () => {
    c.bubble('재고가 없네…', 2.0);
    G.rep = Math.max(0, G.rep - 0.03);
    endBrowse(c, snap);
  };
  const pid0 = shelf.pickPid();
  if (!pid0 || !BY_ID[pid0]) { noStock(); return cb && cb(); }
  // 고른 상품이 실제 슬롯에 남아 있는지(빈 슬롯·유령 상품 방지)
  const slotOk = shelf.slotPid.some((p, i) => p === pid0 && shelf.items.some((m) => m.userData && m.userData.pid === pid0 && m.userData.slotIndex === i));
  if (!slotOk) { noStock(); return cb && cb(); }
  const baseP = BY_ID[pid0];
  const ratio = priceOf(baseP.id) / baseP.price;
  // 가격 탄력성: 권장가보다 비싸면 구매 포기 확률
  if (ratio > 1.05) {
    const skip = Math.min(0.95, (ratio - 1.05) * 1.65 * diff().sens);
    if (Math.random() < skip) {
      c.bubble('너무 비싸네…', 2.2);
      G.priceRejects += 1;
      G.rep = Math.max(0, G.rep - 0.01);
      endBrowse(c, snap);
      return cb && cb();
    }
  }
  const cheap = ratio < 0.9;
  const saleOn = !!G.sale.active;
  // Phase C — 타임세일 중에는 구매 가속: 한 사람이 한 개를 더 집어 갈 확률이 높아진다
  const extra = saleOn && Math.random() < 0.5 ? 1 : 0;
  let want = c.vip ? Math.min(2 + (cheap ? 1 : 0), shelf.items.length)
    : Math.min(1 + (Math.random() > (cheap ? 0.35 : 0.7) ? 1 : 0) + extra, shelf.items.length);
  // 🏃 오픈런 손님은 사재기 — 일반 손님보다 +1~2개 더 담는다
  if (c.openRunner) want = Math.min(shelf.items.length, want + 1 + Math.floor(Math.random() * 2));
  let got = 0;
  for (let i = 0; i < want; i++) {
    const pid = shelf.takeItem(pid0);
    if (!pid) break;
    got += 1;
    // 단가 스냅샷 — 장바구니에 담는 이 순간의 단가로 고정한다(이후 세일이 끝나도 이 값으로 결제)
    // P0 공통: 상품 참조 uid · 원 매대 추적 — 미결제 반환/중복 반환 방지에 사용
    const unit = { pid, price: saleUnitPrice(pid), snapSale: saleOn, uid: Econ.nextItemUid(G), fromShelfId: shelf.id, boothId: shelf.boothId || null };
    c.basket.push(unit);
    Econ.logMove(G, { pid, qty: 1, uid: unit.uid, from: 'shelf:' + shelf.id, to: 'basket' });
  }
  if (got <= 0) {
    // got=0 — 아무것도 못 집었으면 PICK 대사·장바구니 적재·결제 진행을 하지 않고 안전하게 복귀한다
    noStock();
    return later(0.05, () => { if (c.alive && !c._leaving) cb && cb(); });
  }
  if (c.openRunner) {
    c.openRunQty = (c.openRunQty || 0) + got;
    G.stats.dayOpenRunQty = (G.stats.dayOpenRunQty || 0) + got;
    G.stats.openRunQty = (G.stats.openRunQty || 0) + got;
  }
  c.basketValue = c.basket.reduce((s, b) => s + b.price, 0);
  c.bubble(R(PICK), 2.2);
  audio.pop();
  later(0.5, () => cb && cb());
}
function goCheckout(c) {
  if (!c.alive || c._leaving) return;
  if (!c.basket.length) {
    c.bubble('오늘은 그냥 구경만…', 2.2);
    return leaveStore(c);
  }
  const reg = chooseRegister(c);
  if (!reg) {
    c.bubble('계산할 곳이 없네', 2.2);
    return later(2, () => leaveStore(c));
  }
  const rf = reg.def.floor || 0;
  if ((c.layer | 0) !== rf) {
    // 다른 층 계산대로 갈 때(5F → 1F 등) — 엘리베이터로 그 층에 내린 뒤 줄을 선다
    if (G.transport.elevator) {
      const rid = reg.def.id;
      const join = () => {
        if (!c.alive || c._leaving) return;
        joinQueue(c, G.registers.find((r) => r.def.id === rid) || reg);
      };
      elevatorRide(c, rf, join, join);   // 엘리베이터 실패 시에도 같은 줄 서기로 복귀(도착 콜백 오용 없음)
      return;
    }
    joinQueue(c, reg);
    return;
  }
  joinQueue(c, reg);
}
/* 퇴장 — 계산대·매대에 걸려도 복도 중앙 노드를 거쳐 정문으로 빠져나간다.
   · 몸이 콜라이더 안이면 먼저 가장 가까운 열린 칸으로 꺼낸다
   · 문 안쪽은 좌/우 레인을 거쳐 나가 서로 겹쳐 맴돌지 않는다 */
function leaveStore(c) {
  if (!c.alive) return;
  if (!c.trouble && !c.done) { try { addReview(c); } catch (e) { console.warn(e); } }
  if (c._leaving && c.moving) return;         // 이미 나가는 중
  // 매대 예약 타이머 정리 — 퇴장 뒤 stale 타이머가 상품을 집지 않게
  endBrowse(c);
  c._leaving = true;
  c.state = 'leave';
  c.done = true;
  returnBasket(c, 'leave');                  // P0 공통: 미결제 장바구니 상품은 재고로 반환
  c.basket = [];
  c.onArrive = null;
  // 계산대/매대 콜라이더에 몸이 끼어 있으면 먼저 빈 바닥으로
  if (c.escapeToFreeNode && c.escapeToFreeNode()) { /* 꺼내졌다 */ }
  const car = c.car;
  const lane = c.lane || 1;
  // 차 사이로 들어가지 않는다 — 정문 앞 중앙 보도에서 차에 타는 것으로 처리
  const dest = curbSpot(car ? car.bay.x : 0, Math.random() * 0.5);
  const done = () => {
    if (!c.alive) return;
    if (car) { car.leaveCheck = true; }
    c.alive = false;
    scene.remove(c.group);
    G.customers = G.customers.filter((x) => x !== c);
  };
  const toCurb = () => {
    if (!c.alive) return;
    c.goTo(dest.x, dest.z, 0, done);
    // 경로가 없으면(문 앞이 붐빔) 잠시 뒤 보도 좌표로 직접 내보낸다
    if (!c.moving) { c.pos.set(dest.x, 0, dest.z); c.layer = 0; done(); }
  };
  const inside = () => {
    if (!c.alive) return;
    c.goTo(lane * (1.1 + Math.random() * 1.6), 14.6 + Math.random() * 1.6, 0, toCurb);
    if (!c.moving) toCurb();
  };
  // 계산을 마친 손님은 백화점 쇼핑백을 들어 보이게
  try { const bg = c.group.userData && c.group.userData.bag; if (bg) bg.visible = true; } catch (e) {}
  const rideFallback = () => { if (!c.alive) return; c.state = 'leave'; c.goTo(0, 11.4, 0, inside); if (!c.moving) inside(); };
  if (c.layer === 1) {
    // 2F — 계단 입구로 먼저 내려간 뒤 1F 복도 중앙을 지나 문으로
    c.goTo(10.6, 2.8, 1, () => { if (!c.alive) return; if (!c.goTo(0, 11.4, 0, inside)) inside(); });
  } else if (c.layer === 3 || c.layer === 4 || c.layer === 5) {
    // 3F~5F — 엘리베이터 문 앞까지 걸어가 엘리베이터를 타고 1F로 내려온 뒤 정문으로 걸어 나간다
    //   (예전엔 findPath 가 층 간 연결을 못 찾아 즉시 cb → 그 자리에서 순간이동 소멸)
    if (G.transport.elevator) elevatorRide(c, 0, () => { if (!c.alive) return; c.state = 'leave'; c.goTo(0, 11.4, 0, inside); if (!c.moving) inside(); }, rideFallback);
    else rideFallback();
  } else {
    // 1F·B1(-1)·B2(-2)·램프(2·7) — findPath 가 램프/계단 경유 경로를 잇는다
    if (!c.goTo(0, 11.4, 0, inside)) inside();
  }
  if (c.layer === 1 && !c.moving) inside();
}
function updateCustomers(dt, t) {
  // 애니메이션 LOD — 카메라에서 먼 손님·다른 층 손님은 포즈 갱신을 줄인다
  const cx = player.pos.x, cz = player.pos.z, cf = player.floor;
  for (const c of G.customers) {
    c.group.userData.near = (c.layer === cf || c.layer === 2 || c.layer === 7) && Math.hypot(c.pos.x - cx, c.pos.z - cz) < 26;
  }
  for (const c of [...G.customers]) {
    if (c.alive && !c.moving) unstickCustomer(c);
    c.update(dt, t);
    // browse 이동 중 경로가 사라진 경우(repath 실패·스텍 복구 재경로 실패 등) — 도착하지 못한 채 멈추지 않게 안전 복귀
    if (c.alive && !c._leaving && c.state === 'browse' && c._browse && c._browse.phase === 'to' && !c.moving) failBrowse(c, c._browse);
    if (c._leaving && c.state !== 'leave') c.state = 'leave';
    if (c.state === 'queue') { c.queueWait = (c.queueWait || 0) + dt; if (c._leaving) { c.state = 'leave'; } }
    if (c.state === 'toRegister') {
      if (!c.moving && c.reg) atRegister(c, c.reg);
    }
    if (c.state === 'atRegister') {
      c.patience -= dt;
      if (c.patience <= 0 && c.reg && c.reg.customer === c) {
        c.bubble('너무 오래 기다렸어요…', 2.2);
        G.rep = Math.max(0, G.rep - 0.2);
        G.stats.lost += 1; G.stats.dayPt = G.stats.dayPt;
        const reg = c.reg;
        returnBelt(reg, 'patience');
        reg.items.forEach((b) => { scene.remove(b.group); beltMeshes = beltMeshes.filter((x) => x !== b.group); });
        reg.items = []; reg.customer = null; reg.wrap = false;
        refreshPOS(reg);
        later(0.6, () => leaveStore(c));
        later(1.0, () => { advanceQueues(); layoutQueue(reg); });
      }
    }
  }
}
/* 자동 계산 (부스 캐셔) */
function updateRegisters(dt) {
  for (const reg of G.registers) {
    if (!reg.active || !reg.customer) continue;
    if (!reg.autoMode || reg.autoMode === 'player') {
      if (reg.staff) { reg.autoMode = 'cashier'; reg.autoT = 0; }
      else continue;
    }
    const speed = reg.staff ? BOOTH_STAFF[reg.staff.grade - 1].speed : 1;
    const wrapAuto = reg.autoMode === 'cashier' && reg.customer.wantsGift && reg.staff && reg.staff.grade >= 2;
    if (wrapAuto) reg.wrap = true;
    reg.autoT += dt;
    const next = reg.items.find((b) => !b.scanned);
    if (next) {
      if (reg.autoT >= speed) { reg.autoT = 0; scanItem(next); }
    } else if (reg.items.length) {
      if (reg.autoT >= 0.6) { reg.autoT = 0; payRegister(reg, 'card', true); }
    }
  }
}

function queueWatchdog(dt) {
  for (const reg of G.registers) {
    if (!reg.active) continue;
    for (const c of reg.q) {
      if (!c.alive || c.state !== 'queue' || c.moving) { c.stuckT = 0; continue; }
      const s = queueSlot(reg, reg.q.indexOf(c));
      if (!s) { c.stuckT = 0; continue; }
      if (Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 1.2) { c.stuckT = 0; continue; }
      c.stuckT = (c.stuckT || 0) + dt;
      if (c.stuckT > 2.5) {
        c.stuckT = 0;
        const rf = reg.def.floor || 0;
        if (!c.goTo(s.x, s.z, rf)) { c.pos.set(s.x, 0, s.z); c.layer = rf; }
      }
    }
    if (reg.customer && reg.customer.state === 'toRegister' && !reg.customer.moving) {
      const c = reg.customer;
      const d = Math.hypot(c.pos.x - reg.def.customer.x, c.pos.z - reg.def.customer.z);
      if (d > 1.2) atRegister(c, reg);
    }
  }
}

/* ================= 직원 ================= */
function boothStaffCost(boothId, grade) {
  const cur = G.boothStaff[boothId];
  const target = BOOTH_STAFF[grade - 1].cost;
  return cur ? Math.max(0, target - BOOTH_STAFF[cur.grade - 1].cost) : target;
}
function hireBoothStaff(boothId, grade = 1, silent = false) {
  const b = W.booths.find((x) => x.id === boothId);
  const reg = G.registers.find((r) => r.def.boothId === boothId);
  if (!b || !reg) return false;
  if (!reg.active) { toast('먼저 브랜드를 입점시키세요', 'warn'); return false; }
  const cur = G.boothStaff[boothId];
  if (cur && cur.grade >= grade) return false;
  const spec = BOOTH_STAFF[grade - 1];
  const price = boothStaffCost(boothId, grade);
  if (G.money < price) { toast('잔고가 부족합니다', 'warn'); return false; }
  spendCash('hire_booth_staff', price, `${boothId} 부스 캐셔`);
  if (!cur) {
    const st = new Staff(GAME, 'cashier', grade);
    st.boothId = boothId;
    st.layer = b.mod.floor || 0;   // 층 코드(-2~5) 그대로 — 3F~5F·B1 부스 캐셔가 엉뚱한 층 높이에 서지 않게
    st.group.position.set(b.mod.cashier.x, b.floorY, b.mod.cashier.z);
    st.home = { x: b.mod.cashier.x, z: b.mod.cashier.z };
    st.group.rotation.y = b.mod.cashier.yawFix ?? (b.mod.floor === 1 ? Math.PI : Math.PI);
    G.boothStaff[boothId] = { grade, actor: st };
    if (!silent) toast(`<b>${brandName(b.brand)}</b> 전용 캐셔 ${spec.name} 고용 — 일급 ${fmt(spec.wage)}`);
  } else {
    cur.grade = grade;
    cur.actor.grade = grade;
    if (!silent) toast(`<b>${brandName(b.brand)}</b> 캐셔 ${spec.name}(으)로 승급`);
  }
  syncBoothStaff();
  audio.register();
  updateHUD(true);
  markSave();
  return true;
}
function syncBoothStaff() {
  for (const reg of G.registers) {
    reg.staff = G.boothStaff[reg.def.boothId] || null;
    if (reg.staff && reg.customer && (!reg.autoMode || reg.autoMode === 'player')) {
      reg.autoMode = 'cashier'; reg.autoT = 0;
    }
  }
}
function boothWages() {
  let sum = 0;
  for (const k of Object.keys(G.boothStaff)) {
    const st = G.boothStaff[k];
    if (st) sum += BOOTH_STAFF[st.grade - 1].wage;
  }
  return sum;
}
function updateBoothStaff(dt) {
  // 애니메이션 LOD — 지금 보고 있는 층(에스컬레이터 램프에선 1F·2F)의 캐셔만 갱신한다
  const pf = player.floor;
  const viewing = pf === 2 ? [0, 1] : [pf];
  for (const reg of G.registers) {
    const st = G.boothStaff[reg.def.boothId];
    if (!st || !st.actor) continue;
    const a = st.actor;
    const c = reg.world.booth.mod.cashier;
    a.state = reg.customer ? 'work' : 'idle';
    a.fatigue = Math.min(1, a.fatigue + dt * 0.0012);
    if (!a.moving && Math.hypot(a.pos.x - c.x, a.pos.z - c.z) > 0.45) a.goTo(c.x, c.z, reg.def.floor);
    if (!a.moving) a.faceTo(reg.def.customer.x, reg.def.customer.z);
    const show = viewing.includes(reg.def.floor || 0);
    if (a.group.visible !== show) a.group.visible = show;   // 다른 층 캐셔는 그리지도 않는다(그림자·스킨 비용 절감)
    if (!show) continue;
    // 경로 이동 · 표면 높이 · idle/work 포즈(mixer.update) — 이 줄이 빠지면 캐셔가 A-포즈로 굳는다
    a.update(dt, G.time);
  }
}
function hireStaff(role, grade) {
  if (role === 'cashier') {
    // 구역/전체 일괄 고용 (QA·편의용)
    let n = 0;
    for (const reg of G.registers) {
      if (!reg.active) continue;
      if (G.boothStaff[reg.def.boothId] && G.boothStaff[reg.def.boothId].grade >= grade) continue;
      if (hireBoothStaff(reg.def.boothId, grade, true)) n += 1;
    }
    if (n) toast(`캐셔 ${n}개 부스 배치 완료`);
    return n;
  }
  const spec = STAFF_SPEC[role][grade - 1];
  const cur = G.staff[role];
  if (cur) return upgradeStaff(role, grade);
  if (G.money < spec.cost) { toast('잔고가 부족합니다', 'warn'); return; }
  spendCash('hire_staff', spec.cost, `${role} ${grade}차 직원 고용`);
  const s = new Staff(GAME, role, grade);
  s.hiredAt = G.day;
  G.staff[role] = s;
  s.group.position.set(-9.3, 0, 8.7);
  s.home = { x: -9.3, z: 8.7 };
  audio.register();
  toast(`진열 직원 ${spec.name} 고용 완료 — 일급 ${fmt(spec.wage)}`);
  updateHUD(true);
  markSave();
}
function upgradeStaff(role, grade) {
  const cur = G.staff[role];
  if (!cur) return hireStaff(role, grade);
  if (grade <= cur.grade) return;
  const diff = STAFF_SPEC[role][grade - 1].cost - STAFF_SPEC[role][cur.grade - 1].cost;
  if (G.money < diff) { toast('승급 비용이 부족합니다', 'warn'); return; }
  spendCash('upgrade_staff', diff, `${role} 직원 승급`);
  cur.grade = grade;
  cur.group.userData.grade = grade;
  cur.group.traverse((o) => {
    if (o.isMesh && o.material && o.material.color && (o.userData.isUniform)) o.material = W.M.ivory;
  });
  audio.register();
  toast(`진열 직원 ${STAFF_SPEC[role][grade - 1].name}(으)로 승급`);
  updateHUD(true);
  markSave();
}
/* P2: 직원 해고 — 고용비 환불은 없고, 해고한 날 마감 정산(endDay)부터 그 직원의 인건비가 나가지 않는다
   (endDay 는 마감 시점의 재직 직원만으로 인건비를 계산한다 → 안내 문구도 '오늘 마감 정산부터'로 일치시킨다).
   진열 직원이 상자를 들고 있었으면 재고를 잃지 않게 창고(또는 바닥/overflow)로 안전 반환한다.
   FB-012-FIX-01: 재고 반환이 실패하거나 예외가 나면 해고를 중단하고 직원·소지 상자를 그대로 보존하며 오류를 알린다. */
function fireStaff(role) {
  const s = G.staff[role];
  if (!s) { G.lastStaffFire = { role, ok: false, error: '해고할 직원이 없습니다', detail: 'no_staff', at: G.time }; return false; }
  if (s.boxPid && s.units > 0) {
    try {
      const returned = stockerReturnCarried(s, 'stocker_fire');
      if (!returned) throw new Error('return_failed');
    } catch (e) {
      const label = role === 'stocker' ? '진열 직원' : '직원';
      const error = `${label} 해고를 중단했습니다 — 상자 반환에 실패해 직원과 재고를 그대로 보존합니다`;
      G.lastStaffFire = { role, ok: false, error, detail: String((e && e.message) || e), at: G.time };
      console.warn('[fireStaff] 상자 반환 실패 — 해고 중단', e);
      toast(error, 'warn');
      return false;
    }
  }
  // 소지 상자 시각 모델 정리 — 상자 반환·소지 상태 해제는 이미 끝났으므로 여기서 예외가 나도 해고는 계속 진행한다
  // (FB-012-FIX-01 경계 반례: setCarry(null) 예외로 해고를 중단하면 이미 반환된 상자 12 + 직원 소지 12 = 24 가 된다).
  let carryVisualOk = true;
  try { s.setCarry(null); }
  catch (e) {
    carryVisualOk = false;
    console.warn('[fireStaff] 소지 상자 시각 모델 정리 실패 — 해고·재고 반환은 그대로 진행', e);
    try {
      if (s.carry && typeof scene !== 'undefined' && scene && typeof scene.remove === 'function') scene.remove(s.carry);
      s.carry = null;
      if (s.group && s.group.userData) s.group.userData.carryPose = false;
    } catch (e2) { console.warn(e2); }
  }
  scene.remove(s.group);
  G.staff[role] = null;
  G.lastStaffFire = { role, ok: true, error: null, detail: null, at: G.time, carryVisualOk };
  toast((role === 'stocker' ? '진열 직원' : '직원') + '을 해고했습니다 — 오늘 마감 정산부터 인건비가 나가지 않습니다');
  updateHUD(true); markSave();
  return true;
}
function fireBoothStaff(boothId) {
  const cur = G.boothStaff[boothId];
  if (!cur) return false;
  const reg = G.registers.find((r) => r.def.boothId === boothId);
  if (cur.actor) { try { cur.actor.setCarry(null); } catch (e) {} scene.remove(cur.actor.group); }
  delete G.boothStaff[boothId];
  syncBoothStaff();
  if (reg) { reg.autoMode = reg.customer ? 'player' : null; reg.autoT = 0; }
  toast(`<b>${brandName(reg && reg.def ? reg.def.brand : boothId)}</b> 전용 캐셔를 해고했습니다 — 오늘 마감 정산부터 인건비가 나가지 않습니다`);
  updateHUD(true); markSave();
  return true;
}
function fireSecurity() {
  if (!G.security) return false;
  G.security = 0;
  toast('보안요원을 해고했습니다');
  updateHUD(true); markSave();
  return true;
}

/* P0-06: 진열 직원 — 실제 층 코드(shelf.floor / booth.floor)로 이동한다.
   · 플레이어 보유 박스(G.holding)와 직원 보유 박스(s.boxPid/s.units) 완전 분리
   · 진열 실패·취소·가득 참 시 남은 재고는 반환(창고 → 안 되면 임시 보관) — 삭제 금지 */
function staffFloorOfShelf(sh) { return sh && sh.floor !== undefined && sh.floor !== null ? sh.floor : 0; }
function staffTeleportFloor(s, layer) {
  const pad = W.elevatorPad || { x: -16.56, z: -2.5 };
  s.layer = layer;
  s.pos.set(pad.x, 0, pad.z);
  s.path = []; s.moving = false; s.onArrive = null; s._arriveFailed = false;
  s.group.position.set(pad.x, surfaceY(pad.x, pad.z, layer), pad.z);
}
function staffGoTo(s, x, z, layer) {
  const target = layer === undefined || layer === null ? s.layer : layer;
  if (s.layer === target) return s.goTo(x, z, target);
  const walkPair = (s.layer === 0 && (target === 1 || target === -1)) || (target === 0 && (s.layer === 1 || s.layer === -1));
  if (walkPair && !(G.transport && G.transport.elevator)) {
    if (s.goTo(x, z, target)) return true;
  }
  if (G.transport && G.transport.elevator) {
    // 3F~5F(또는 경로 실패) — 엘리베이터로 층을 옮긴 뒤 목적지로
    staffTeleportFloor(s, target);
    if (s.goTo(x, z, target)) return true;
    const nf = nav.nearestFree(target, x, z);
    if (nf) {
      s.pos.set(nav.cx(nf.i), 0, nav.cz(nf.j));
      s.group.position.set(s.pos.x, surfaceY(s.pos.x, s.pos.z, target), s.pos.z);
      if (s.goTo(x, z, target)) return true;
    }
    s._arriveFailed = false;
    s.path = [{ x, z, layer: target }]; s.moving = true; s.onArrive = null;
    return true;
  }
  return false;
}

/* ── 진열 직원(updateStocker) 경로·도착 안전 가드 (MGD-009) ─────────────────────
   goTo 실패(false)·재경로 실패(_arriveFailed)는 moving=false 가 되므로, !moving 만으로
   도착을 판정하면 직원이 박스/매대에서 멀리 떨어진 채 원격 픽업·원격 진열을 저지른다.
   - 픽업·진열 전에는 반드시 goTo 반환값·재경로 실패·실제 스탠드 거리(≤1.0m)·층·매대 유효성을 검증한다.
   - 실패/무효 시 상자는 소멸시키지 않는다(원래 부스 창고로 복귀, 바닥 상자는 바닥에 내려놓기) → idle + 재시도 대기. */
const STOCKER_REACH_DIST = 1.0;   // 정상 도착 실측 0.10~0.14m — 1.0m 초과는 도착으로 인정하지 않는다
const STOCKER_RETRY_CD = 2.5;     // 경로 실패 후 재시도 대기(초) — 매 틱 goTo 남발 방지(상자는 보존)

function stockerBoxLayer(box) {
  if (!box) return 0;
  if (box.booth) return box.booth.floor ?? (box.booth.floorY ? 1 : 0);
  return box.floor ?? box.layer ?? 0;
}
function stockerShelfLayer(sh) {
  if (!sh) return null;
  return sh.floor ?? (sh.zone === 'floor2' ? 1 : 0);
}
/* 직원 목적 매대 유효성 — 손님용 shelfSelectable 과 달리 '재고 있음'은 요구하지 않는다(빈 칸을 채우러 감).
   활성·표시·구역 해금·층 해금·부스 점유·층 일치·스탠드 좌표를 모두 확인한다(fail-closed). */
function stockerShelfUsable(sh, layer = null) {
  if (!sh || !sh.id || !sh.boothId) return false;
  if (!sh.active) return false;
  if (!sh.group || !sh.group.visible) return false;
  const floor = sh.floor ?? 0;
  if (stockerShelfLayer(sh) !== floor) return false;
  if (!Object.prototype.hasOwnProperty.call(SHELF_ZONE_FLOOR, sh.zone)) return false;
  if (!shelfZoneOpen(sh.zone, floor)) return false;
  if (!floorUnlocked(floorIdOfCode(floor))) return false;
  const booth = shelfBooth(sh);
  if (!booth || !booth.group || !booth.group.visible) return false;
  if ((booth.floor ?? 0) !== floor) return false;
  if (!sh.stand) return false;
  if (layer !== null && layer !== undefined && (layer | 0) !== floor) return false;
  return true;
}
function stockerShelfFor(pid, boothId = null) {
  if (!BY_ID[pid]) return null;
  // 브랜드 부스가 비활성(미입점·해금 전)이거나 소속 부스가 없으면 진열할 매대가 없다 —
  // 엉뚱한 브랜드의 빈 매대로 보내지 않고, 호출자가 원래 자리/overflow 로 반환하게 한다(P0-06)
  const pb = boothForProduct(pid);
  if (!(pb && pb.group && pb.group.visible)) return null;
  const ok = (sh) => stockerShelfUsable(sh) && shelfStockerOk(sh, pid) && sh.accepts(pid) && !shelfHasOther(sh, pid) && sh.free() > 0;
  return W.shelves.find((sh) => ok(sh) && (!boothId || sh.boothId === boothId))
    || W.shelves.find((sh) => ok(sh)) || null;
}
/* 직원이 들고 있는 상자를 세상에 안전하게 되돌린다 — 소멸 금지(부스 창고 복귀 또는 바닥 내려놓기).
   MGD-008 경제 P0 원장(Econ.logMove·overflow)과 호환: 반환 이동도 원장에 남기고, 귀속 부스·매대가
   없는 상품은 returnUnits 규약(부스 → overflow)으로 보존한다.
   FB-012-FIX-01: 반환이 성공한 뒤에만 소지 상태(boxPid/units/carry)를 비운다. 도중에 예외가 나면
   방금 만든 상자/임시 보관분을 롤백하고 예외를 그대로 던져 호출자가 해고 중단·재고 보존을 할 수 있게 한다. */
function stockerReturnCarried(s, reason = 'stocker_return') {
  if (!s) return false;
  const pid = s.boxPid;
  const units = s.units | 0;
  const fromBoothId = s.boxFromBooth || null;
  // 시각 모델 정리(setCarry(null)) 전용 — 원장·실재고 반환이 이미 확정된 뒤에는 이 정리가 실패해도
  // 반환을 실패로 되돌리지 않고 소지 상태만 해제한다(직원 소지 12 + 반환 상자 12 = 24 이중 계산 방지).
  const clearCarryVisual = () => {
    try { s.setCarry(null); return true; }
    catch (e) {
      s._carryCleanupFailed = true;
      console.warn('[stocker] 소지 상자 시각 모델 정리 실패 — 재고·원장은 유지하고 소지 상태만 해제', e);
      try {
        const sc = s.scene || (typeof scene !== 'undefined' ? scene : null);
        if (s.carry && sc && typeof sc.remove === 'function') sc.remove(s.carry);
        s.carry = null;
        if (s.group && s.group.userData) s.group.userData.carryPose = false;
      } catch (e2) { console.warn(e2); }
      return false;
    }
  };
  if (!pid || units <= 0) {
    clearCarryVisual();   // 빈 상자 정리
    s.boxPid = null; s.units = 0; s.boxFromBooth = null; s.boxBoothId = null; s.targetShelf = null;
    return false;
  }
  let addedBox = null, addedOverflow = false, retInfo = null;
  try {
    if (!BY_ID[pid]) {
      // 미등록 상품 — 삭제하지 않고 임시 보관(overflow)으로 보존
      ensureInv();
      Econ.overflowAdd(G, pid, units);
      addedOverflow = true;
      Econ.logMove(G, { pid, qty: units, from: 'stocker', to: 'overflow', reason });
    } else {
      const booth = fromBoothId ? W.booths.find((b) => b.id === fromBoothId && b.group && b.group.visible && b.rack && b.rack.slots) : null;
      if (booth) {
        addedBox = addBoxToBooth(booth, pid, units);   // 원래 부스 창고 랙으로 복귀
        Econ.logMove(G, { pid, qty: units, from: 'stocker', to: 'booth:' + booth.id, reason });
      } else if (!fromBoothId) {
        // 플레이어가 내려놓은 바닥 상자 — 상품의 부스·매대가 살아 있으면 직원 발밑에 같은 규격의 바닥 상자로 복귀
        const pb = boothForProduct(pid);
        const liveBooth = !!(pb && pb.group && pb.group.visible && pb.shelves && pb.shelves.some((sh) => stockerShelfUsable(sh) && (sh.tier === pid || sh.productId === pid || sh.accepts(pid))));
        if (liveBooth) {
          const g = new THREE.Group();
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.34), W.M.walnut);
          m.position.y = 0.15; m.castShadow = true; g.add(m);
          const bx = s.pos.x, bz = s.pos.z, ly = s.layer ?? 0;
          g.position.set(bx, surfaceY(bx, bz, ly), bz);
          scene.add(g);
          let stx = bx, stz = bz;   // 스탠드 = 상자 자리(직원이 서 있는 칸) — 막혀 있으면 가까운 빈 칸
          if (nav && nav.pointFree && !nav.pointFree(ly, stx, stz, 0.28)) {
            for (const [ox, oz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6], [0.6, 0.6], [-0.6, -0.6]]) {
              if (nav.pointFree(ly, bx + ox, bz + oz, 0.28)) { stx = bx + ox; stz = bz + oz; break; }
            }
          }
          const box = { group: g, mesh: m, productId: pid, units, label: BY_ID[pid].name, booth: null, floor: ly, layer: ly, stand: { x: stx, z: stz } };
          m.userData = { kind: 'box', box };
          W.interactables.push(m);
          G.boxes.push(box);
          addedBox = box;
          Econ.logMove(G, { pid, qty: units, from: 'stocker', to: 'floorBox', reason });
        } else {
          // 매대도 부스도 없는 상품 — returnUnits 규약(부스 → overflow)으로 보존.
          // returnUnits 가 물리 추가 + 원장 1건(from:'stocker')을 원자적으로 처리한다(외부 중복 logMove 금지).
          retInfo = returnUnits(pid, units, reason, null, 'stocker');
        }
      } else {
        // 원래 부스가 비활성·소실 — returnUnits 규약(다른 활성 부스 → overflow)으로 보존. 원장 1건.
        retInfo = returnUnits(pid, units, reason, fromBoothId, 'stocker');
      }
    }
  } catch (e) {
    // 부분 반영 롤백 — 직원 소지 상태(boxPid/units/carry)는 건드리지 않아 재고 유실이 없다.
    try {
      if (addedBox) {
        if (addedBox.booth) { addedBox.booth.group.remove(addedBox.group); addedBox.booth.rack.boxes = addedBox.booth.rack.boxes.filter((x) => x !== addedBox); }
        else scene.remove(addedBox.group);
        W.interactables = W.interactables.filter((o) => o !== addedBox.mesh);
        G.boxes = G.boxes.filter((b) => b !== addedBox);
      }
      if (addedOverflow && G.inv && G.inv.overflow) {
        const cur = G.inv.overflow[pid] || 0;
        if (cur > units) G.inv.overflow[pid] = cur - units; else delete G.inv.overflow[pid];
      }
      if (retInfo) {
        if (retInfo.ok) { try { boothTakeUnits(retInfo.booth, pid, units); } catch (e3) {} }
        else if (retInfo.overflow && G.inv && G.inv.overflow) {
          const cur = G.inv.overflow[pid] || 0;
          if (cur > units) G.inv.overflow[pid] = cur - units; else delete G.inv.overflow[pid];
        }
      }
    } catch (e2) { console.warn(e2); }
    throw e;
  }
  // 반환(원장·실재고)은 try 안에서 이미 확정됐다 — 여기서는 시각 모델·소지 상태만 정리한다.
  // setCarry(null) 정리 예외는 반환 성공을 뒤집지 않는다(부분 롤백은 try/catch 안에서만 수행).
  clearCarryVisual();   // 반환 성공 후에만 시각 모델 해제 (기존처럼 남은 units 를 관찰한 뒤 소지 상태를 비운다)
  s.boxPid = null; s.units = 0; s.boxFromBooth = null; s.boxBoothId = null; s.targetShelf = null;
  return true;
}
/* 경로 실패(또는 매대 무효) — 상자를 안전하게 되돌리고 작업 취소 후 idle 복귀 */
function stockerAbortTask(s, returnBox, reason = 'stocker_return') {
  let carryLeft = false;
  if (returnBox) {
    try { stockerReturnCarried(s, reason); }
    catch (e) { console.warn('[stocker] 상자 반환 실패 — 상자 보존 후 재시도 대기', e); carryLeft = !!(s.boxPid && s.units > 0); }
  }
  s._arriveFailed = false;
  s.targetBox = null;
  s.targetShelf = null;
  s.state = 'idle';
  s.retryT = STOCKER_RETRY_CD;
  // 경로·도착·매대 무효 실패는 재시도 쿨다운으로 다음 박스 탐색을 막지만,
  // 정상 종료(매대 가득 참 → 잔량 반환, FB-009-FIX-01) 직후에는 다음 박스를 즉시 이어서 처리한다
  // (쿨다운 값 retryT 자체는 유지 — 통합 회귀 P0-06 인벤토리 스냅샷 정합용).
  s.retrySoft = (reason === 'stocker_full') && !carryLeft;
  s.path = []; s.onArrive = null; s.moving = false;
}
function updateStocker(dt) {
  const s = G.staff.stocker;
  if (!s) return;
  // 경로 이동 · 표면 높이 · 포즈(mixer.update) — 상태 머신이 조기 return 해도 매 프레임 돌려야 한다
  s.update(dt, G.time);
  s.workTimer += dt;
  s.fatigue = Math.min(1, s.fatigue + dt * 0.005);
  if (s.retryT > 0) { s.retryT = Math.max(0, s.retryT - dt); if (s.retryT <= 0) s.retrySoft = false; }
  if (s.state === 'rest') {
    if (s.workTimer > 14) { s.workTimer = 0; s.state = 'idle'; s.fatigue = Math.max(0, s.fatigue - 0.55); if (s.path.length === 0) staffGoTo(s, s.home.x, s.home.z, 0); }
    return;
  }
  if (s.state === 'toBox') {
    const box = s.targetBox;
    if (!s.moving) {
      if (!box || G.boxes.indexOf(box) < 0) { s.state = 'idle'; s.targetBox = null; s._arriveFailed = false; return; }
      // 도착 판정 — 경로 실패(false)·재경로 실패(_arriveFailed)·스탠드 거리/층 초과는 '도착'이 아니다 (MGD-009)
      const bp = box.stand || { x: box.group.position.x, z: box.group.position.z };
      const farFromStand = Math.hypot(s.pos.x - bp.x, s.pos.z - bp.z) > STOCKER_REACH_DIST || s.layer !== stockerBoxLayer(box);
      if (s._arriveFailed || farFromStand) {
        // 경로 실패 — 픽업 금지(상자·부스 랙·G.boxes 보존) · 작업 취소 후 idle 복귀
        stockerAbortTask(s, false);
        return;
      }
      // 상자 집기 — 플레이어가 든 박스(G.holding)는 절대 건드리지 않는다 (P0-06)
      if (box.booth) {
        box.booth.group.remove(box.group);
        box.booth.rack.boxes = box.booth.rack.boxes.filter((x) => x !== box);
      } else scene.remove(box.group);
      W.interactables = W.interactables.filter((o) => o !== box.mesh);
      G.boxes = G.boxes.filter((b) => b !== box);
      const carry = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.4), new THREE.MeshStandardMaterial({ color: 0xcba879, roughness: 0.9 }));
      carry.add(m);
      s.setCarry(carry);
      s.boxPid = box.productId; s.units = box.units || 0;
      s.boxFromBooth = box.booth ? box.booth.id : null;
      s.boxBoothId = s.boxFromBooth;   // P0-06 호환 필드(동일 값)
      s.targetBox = null;
      Econ.logMove(G, { pid: s.boxPid, qty: s.units, from: box.booth ? 'booth:' + box.booth.id : 'floorBox', to: 'stocker' });
      const shelf = stockerShelfFor(s.boxPid, s.boxFromBooth);
      if (!shelf) {
        // 진열할 매대가 없으면 상품을 삭제하지 않고 원래 자리(부스/바닥/overflow)로 되돌린다
        stockerAbortTask(s, true, 'stocker_noshelf');
        return;
      }
      s.targetShelf = shelf;
      s.state = 'toShelf';
      s._arriveFailed = false;
      const ok = staffGoTo(s, shelf.stand.x, shelf.stand.z, staffFloorOfShelf(shelf));
      if (!ok) {
        // 매대 경로 실패(goTo false) — filling 전환·원격 진열 금지: 상자 안전 복귀 후 idle
        stockerAbortTask(s, true, 'stocker_unreachable');
      }
    }
    return;
  }
  if (s.state === 'toShelf') {
    const sh = s.targetShelf;
    const shLayer = stockerShelfLayer(sh);
    const st = sh && sh.stand;
    const standDist = st ? Math.hypot(s.pos.x - st.x, s.pos.z - st.z) : Infinity;
    if (s.moving) {
      // 이동 중에도 매대가 사라졌거나(비활성·해금 해제·가득 참·다른 상품) 경로가 실패하면 계속 가지 않는다
      if (s._arriveFailed || !sh || !st || !stockerShelfUsable(sh) || sh.free() <= 0 || !shelfStockerOk(sh, s.boxPid) || !sh.accepts(s.boxPid) || shelfHasOther(sh, s.boxPid)) {
        stockerAbortTask(s, true, 'stocker_cancel');
        return;
      }
      s.turnT = (s.turnT || 0) + dt;
      if (s.turnT > 0.4) { s.turnT = 0; s.faceTo(sh.booth.x, sh.booth.z); }
      return;
    }
    // 도착 판정 — 경로 실패·재경로 실패·층/스탠드 거리 초과·매대 무효는 '도착'이 아니다
    const badArrive = !!s._arriveFailed || !sh || !st || s.layer !== shLayer || standDist > STOCKER_REACH_DIST
      || !stockerShelfUsable(sh, s.layer) || sh.free() <= 0 || !shelfStockerOk(sh, s.boxPid) || !sh.accepts(s.boxPid) || shelfHasOther(sh, s.boxPid);
    if (badArrive) {
      // 원격 진열 금지 — filling 으로 넘어가지 않고 상자를 안전하게 되돌린 뒤 idle 복귀
      stockerAbortTask(s, true);
      return;
    }
    s.state = 'filling';
    s.workTimer = 0;
    s.faceTo(sh.booth.x, sh.booth.z);
    s.turnT = (s.turnT || 0) + dt;
    if (s.turnT > 0.4) { s.turnT = 0; s.faceTo(sh.booth.x, sh.booth.z); }
    return;
  }
  if (s.state === 'filling') {
    const interval = STAFF_SPEC.stocker[s.grade - 1].speed / s.speedMul();
    if (s.workTimer >= interval) {
      s.workTimer = 0;
      const sh = s.targetShelf;
      const st = sh && sh.stand;
      const standDist = st ? Math.hypot(s.pos.x - st.x, s.pos.z - st.z) : Infinity;
      // 매 틱 재검증: 매대 유효성(활성·해금·부스)·층·스탠드 거리·상품 정합 — 어긋나면 addItem 금지
      const guardOk = !!sh && !!st && stockerShelfUsable(sh, s.layer) && standDist <= STOCKER_REACH_DIST
        && shelfStockerOk(sh, s.boxPid) && sh.accepts(s.boxPid) && !shelfHasOther(sh, s.boxPid);
      if (!guardOk) {
        // 원격 진열 가드 — 진열하지 않고 상자를 안전하게 되돌린 뒤 idle 복귀
        stockerAbortTask(s, true, 'stocker_stop');
        return;
      }
      if (s.units <= 0) {
        // 상자를 완전히 비움 — 잔여 단위 0일 때만 상자 소모 완료
        s.setCarry(null);
        s.state = 'idle';
        s.targetShelf = null;
        s.boxPid = null; s.boxFromBooth = null; s.boxBoothId = null;
        return;
      }
      if (sh.free() <= 0) {
        // FB-009-FIX-01: 매대가 가득 차 더 진열할 칸이 없어도 상자에 남은 단위(units > 0)는 폐기하지 않는다.
        // 원래 부스 랙(또는 바닥 상자)으로 남은 units 그대로 안전 복귀·보존 후 idle + 재시도 대기.
        stockerAbortTask(s, true, 'stocker_full');
        return;
      }
      if (sh.addItem(true, s.boxPid)) {
        G.guideOrder = false;   // P2: 직원이 첫 진열을 채워도 튜토리얼 힌트 해제
        s.units -= 1;
        audio.fill();
        if (s.units <= 0) {
          // 마지막 단위까지 진열 완료 — 이제 상자 소모 완료 (잔량 0)
          s.setCarry(null);
          s.state = 'idle';
          s.targetShelf = null;
          s.boxPid = null; s.boxFromBooth = null; s.boxBoothId = null;
        } else if (sh.free() <= 0) {
          // 이번 진열로 매대가 가득 참 — 남은 단위는 폐기하지 않고 안전 복귀·보존(FB-009-FIX-01)
          stockerAbortTask(s, true, 'stocker_full');
        }
      } else {
        // 매대가 진열을 거부 — 상자 소멸 대신 안전하게 되돌린다
        stockerAbortTask(s, true, 'stocker_full');
      }
    }
    return;
  }
  // idle
  // FB-012-FIX-01: 반환 실패로 아직 상자를 들고 있으면 다른 상자를 집지 않고 잠시 뒤 반환을 재시도한다(재고 보존)
  if (s.boxPid && s.units > 0) {
    if (s.retryT <= 0) {
      try { stockerReturnCarried(s, 'stocker_retry_return'); }
      catch (e) { console.warn('[stocker] 상자 반환 재시도 실패 — 상자 보존', e); s.retryT = STOCKER_RETRY_CD; s.retrySoft = false; }
    }
    return;
  }
  if (s.fatigue > 0.72) {
    s.state = 'rest';
    s.workTimer = 0;
    staffGoTo(s, W.staffRoom.seat.x, W.staffRoom.seat.z, 0);
    return;
  }
  const retryBlocked = s.retryT > 0 && !s.retrySoft;
  if (!retryBlocked) {
    const box = G.boxes.find((b) => {
      // 정상 진열 가능 — 같은 기본 상품(tier)/상품 단의 유효 매대에 빈 칸이 있다 (P1-3 오진열 차단)
      if (W.shelves.some((sh) => stockerShelfUsable(sh) && shelfStockerOk(sh, b.productId) && !shelfHasOther(sh, b.productId) && sh.free() > 0 && sh.accepts(b.productId))) return true;
      // 매대·부스가 없는 상품(비활성 브랜드·미등록)은 돌려놓기 위해 집는다 — P0-06 반환(overflow) 경로
      if (!BY_ID[b.productId]) return true;
      const pb = boothForProduct(b.productId);
      return !(pb && pb.group && pb.group.visible);
    });
    if (box) {
      const bp = box.stand || { x: box.group.position.x, z: box.group.position.z };
      s.targetBox = box;
      s.state = 'toBox';
      s._arriveFailed = false;
      s.retrySoft = false;
      const ok = staffGoTo(s, bp.x, bp.z, stockerBoxLayer(box));
      if (!ok) {
        // 박스 스탠드 경로 없음 — toBox 에 머무르지 않고 즉시 작업 취소(상자 보존) 후 재시도 대기
        stockerAbortTask(s, false);
      }
      return;
    }
    // 재시도 대기(cooldown) 중에는 귀가 이동을 시작하지 않고 idle 로 대기한다 — 쿨다운 뒤 박스가 없을 때만 귀가
    if (!s.moving && s.home && Math.hypot(s.pos.x - s.home.x, s.pos.z - s.home.z) > 1.0 && !s.resting) {
      staffGoTo(s, s.home.x, s.home.z, 0);
    }
  }
}
/* ================= 팝업 / 세일 / 꾸미기 ================= */
function contractPopup(id) {
  const p = POPUPS.find((x) => x.id === id);
  if (!p) return;
  if (G.popup) { toast('이미 팝업이 운영 중입니다', 'warn'); return; }
  if (G.money < p.deposit) { toast('계약금이 부족합니다', 'warn'); return; }
  spendCash('popup_deposit', p.deposit, `${p.kor} 계약금`);
  G.popup = { ...p, untilDay: G.day + p.days, startedDay: G.day };
  W.setPopupBrand(p.name, p.kor, p.color);
  W.setPopupOpen(true);
  syncPopupZone();
  rebuildNav();
  audio.register();
  toast(`<b>${p.kor}</b> 계약 완료 — ${p.days}일간 운영, 일 수수료 ${fmt(p.daily)}`);
  updateHUD(true);
}
/* ================= Phase C — 피크타임 타임세일 =================
   · 피크타임(15:00) ~ 21:00 사이 하루 1회, T 키 또는 HUD 버튼으로 발동
   · 45초(≈ 1게임 시간) 동안 전 품목 25% 할인 + 손님 유입·구매 가속 연출
   · 발동 시 3D TIME SALE 배너 표시 + 간판 emissiveIntensity 강조, 종료 시 가격·간판 정확히 원복
   · 단가 스냅샷: 손님이 장바구니에 담는 순간 saleUnitPrice() 로 고정 → 계산대 진입·스캔·결제가
     모두 그 값을 단일 소스로 공유한다(종료 직전 줄 선 손님도 진입 시점 할인가로 결제, 차액 0원). */
const SALE_FROM_HOUR = 15;
const SALE_TO_HOUR = 21;
const SALE_DURATION = 45;        // 실제 초 단위 (dayLength 480s = 12시간 → 45s ≈ 1게임 시간)
const SALE_RATE = 0.25;          // 전 품목 25% 할인

function saleActiveNow() { return !!G.sale.active && G.time < (G.sale.until || 0); }
/* 단가 단일 소스 — 세일 중이면 할인가, 아니면 정상 판매가. 모든 계산대 표시·결제·층 매출이 이 값을 쓴다 */
function saleUnitPrice(pid) {
  const base = priceOf(pid);
  if (!G.sale.active) return base;
  return Math.round(base * (1 - SALE_RATE) / 100) * 100;
}
function saleRemaining() {
  if (!G.sale.active) return 0;
  return Math.max(0, +((G.sale.until || 0) - G.time).toFixed(1));
}
function saleWindow() {
  const h = hourNow();
  if (!G.open || G.closing) return { ok: false, why: G.open ? '마감 정산 중에는 켤 수 없어요' : '영업 중에만 켤 수 있어요' };
  if (h < SALE_FROM_HOUR) return { ok: false, why: `피크타임 ${SALE_FROM_HOUR}:00부터 켤 수 있어요` };
  if (h >= SALE_TO_HOUR) return { ok: false, why: '영업이 끝나 타임세일을 켤 수 없어요' };
  if ((G.sale.usedDay || 0) === G.day) return { ok: false, why: '오늘 타임세일은 이미 사용했어요 — 내일 피크타임에 다시' };
  return { ok: true, why: '' };
}
function setSale(on, silent, auto) {
  if (on) {
    if (G.sale.active) return true;
    G.sale.active = true;
    G.sale.until = +(G.time + SALE_DURATION).toFixed(2);
    G.sale.usedDay = G.day;
    if (W.setSaleMode) W.setSaleMode(true);
    audio.register && audio.register();
    if (!silent) {
      toast('<b>피크타임 타임세일 ON</b> — 전 품목 25% 할인 · 손님 유입↑ · 45초 후 자동 종료', 'ok');
      popupText('TIME SALE 25% OFF', 'money');
    }
    pushAlert('ok', `타임세일 진행 중 · ${Math.round(SALE_RATE * 100)}% 할인 · ${SALE_DURATION}초`, 8);
  } else {
    if (!G.sale.active) return true;
    G.sale.active = false;
    G.sale.until = 0;
    if (W.setSaleMode) W.setSaleMode(false);
    if (!silent) toast('타임세일 종료 — 가격·간판이 정상으로 원복됐습니다', 'info');
  }
  updateHUD(true);
  markSaveNow();     // 사용 여부(하루 1회)를 즉시 직렬화
  return G.sale.active;
}
function toggleSale() {
  if (G.sale.active) return setSale(false);
  const w = saleWindow();
  if (!w.ok) { toast(w.why, 'warn'); updateHUD(true); return false; }
  return setSale(true);
}
// (호환) 예전 이름
function startSale() { return toggleSale(); }
/* 시간이 다 되면 자동 종료 — stepSim 에서 매 프레임 확인 */
function updateSaleTimer() {
  if (G.sale.active && G.time >= (G.sale.until || 0)) setSale(false, false, true);
}
function buyDecor(id) {
  const d = DECOR.find((x) => x.id === id);
  if (!d) return;
  if (G.decor.has(id)) return;
  if (d.requires && !G.zones[d.requires]) { toast('해당 구역을 먼저 오픈하세요', 'warn'); return; }
  if (G.money < d.price) { toast('잔고가 부족합니다', 'warn'); return; }
  spendCash('decor', d.price, `장식 ${d.name}`);
  G.decor.add(id);
  W.installDecor(id);
  rebuildNav();
  audio.pop();
  toast(`${d.name} 설치 완료 — 고급도 상승`);
  updateHUD(true);
}
function buyCCTV(id) {
  // CCTV — 원하는 위치에 직접 다는 방식으로 바뀌었다(재고 구매 → 설치)
  if (G.money < CCTV_PRICE) { toast('잔고가 부족합니다', 'warn'); return; }
  spendCash('cctv', CCTV_PRICE, 'CCTV 구매');
  G.cctvStock = (G.cctvStock || 0) + 1;
  audio.beep();
  toast(`CCTV 구매 — 보유 ${G.cctvStock}대 · 태블릿에서 <b>설치</b>를 눌러 원하는 곳에 다세요`);
  updateHUD(true);
}
/* ================= 자유 배치 (CCTV · 인테리어 소품) ================= */
// 심즈처럼 원하는 곳에 직접 놓고, 조준 후 E로 집어 다시 놓는다.
const FREE_ITEMS = {
  cctv: { name: 'CCTV 카메라', price: CCTV_PRICE, kind: 'cctv', mount: 'wall', size: [0.34, 0.34, 0.34] },
  plant: { name: '관엽 화분', price: 8000, kind: 'plant', mount: 'floor', size: [0.6, 1.6, 0.6] },
  tree: { name: '토피어리 나무', price: 12000, kind: 'tree', mount: 'floor', size: [0.7, 2.2, 0.7] },
  lamp: { name: '스탠드 조명', price: 15000, kind: 'lamp', mount: 'floor', size: [0.5, 1.8, 0.5] },
  bench: { name: '미니 벤치', price: 18000, kind: 'bench', mount: 'floor', size: [1.5, 0.6, 0.6] },
  sofa: { name: '라운지 소파', price: 26000, kind: 'sofa', mount: 'floor', size: [1.9, 0.9, 0.9] },
  rug: { name: '러그', price: 9000, kind: 'rug', mount: 'floor', size: [2.0, 0.1, 1.4] },
  vase: { name: '세라믹 오브제', price: 11000, kind: 'vase', mount: 'floor', size: [0.4, 1.0, 0.4] },
  stand: { name: '안내 스탠드', price: 13000, kind: 'stand', mount: 'floor', size: [0.8, 1.8, 0.4] },
  chandelier: { name: '샹들리에', price: 48000, kind: 'chandelier', mount: 'ceiling', size: [1.3, 1.2, 1.3] },
  /* Phase C — VIP 퍼스널 쇼퍼 보상으로만 해금되는 특별 장식(구매 불가 · 해금 시 보유 1개 지급) */
  vipChandelier: { name: 'VIP 샹들리에', price: 0, kind: 'vipChandelier', mount: 'ceiling', size: [1.5, 1.4, 1.5], reward: 'VIP 퍼스널 쇼핑 1회 완료' },
  goldPlanter: { name: '골드 플랜터', price: 0, kind: 'goldPlanter', mount: 'floor', size: [0.7, 1.75, 0.7], reward: 'VIP 퍼스널 쇼핑 2회 완료' },
  banner: { name: '축하 배너', price: 0, kind: 'banner', mount: 'ceiling', size: [1.7, 1.3, 0.3], reward: 'VIP 퍼스널 쇼핑 3회 완료' },
};
const VIP_REWARD_DECORS = [
  { at: 1, kind: 'vipChandelier', name: 'VIP 샹들리에', money: 20000, pt: 5 },
  { at: 2, kind: 'goldPlanter', name: '골드 플랜터', money: 30000, pt: 8 },
  { at: 3, kind: 'banner', name: '축하 배너', money: 50000, pt: 12 },
];
const PF = { active: false, kind: null, fromStock: false, preview: null, valid: false, pos: new THREE.Vector3(), yaw: 0, floor: 0, moving: null, hint: '' };
const freeMat = new THREE.MeshBasicMaterial({ color: 0x5cff9a, transparent: true, opacity: 0.42, depthWrite: false });
const freeMatBad = new THREE.MeshBasicMaterial({ color: 0xff5c5c, transparent: true, opacity: 0.42, depthWrite: false });
let freeRay = new THREE.Raycaster();

function propStockOf(kind) { return (G.propStock && G.propStock[kind]) || 0; }

/* 꾸미기 소품 자유 배치 — 돈은 오직 ‘설치 확정(commitFreePlace)’ 때만 차감한다.
   · 구매·배치 클릭 → 프리뷰만 띄운다(잔고 변동 없음)
   · Esc·취소 버튼 → 차감 없음. E로 집어 옮기던 소품은 원래 자리로 되돌린다(소품·돈 모두 그대로).
   · moving: E로 바닥에서 집어 올린 소품의 원래 위치(되돌리기용). */
function rewardDecorUnlocked(kind) { const it = FREE_ITEMS[kind]; return !it || !it.reward || !!(G.unlocked && G.unlocked.has(kind)); }
function startFreePlace(kind, moving = null) {
  const it = FREE_ITEMS[kind];
  if (!it) return;
  if (it.reward && !rewardDecorUnlocked(kind)) { toast(`🔒 <b>${it.name}</b> — ${it.reward} 시 해금되는 VIP 보상 장식입니다`, 'warn'); return; }
  if (!moving) {
    if (it.reward) {
      if (propStockOf(kind) <= 0) { toast(`<b>${it.name}</b> — 보유 수량이 없습니다. 이미 배치한 장식은 조준 후 <b>E</b>로 옮길 수 있어요`, 'info'); return; }
    } else if (kind === 'cctv' && (G.cctvStock || 0) <= 0 && G.money < it.price) { toast('CCTV를 먼저 구매하세요', 'warn'); return; }
    else if (kind !== 'cctv' && propStockOf(kind) <= 0 && G.money < it.price) { toast('잔고가 부족합니다', 'warn'); return; }
  }
  if (G.phase === 'tablet') closeTablet();
  if (document.pointerLockElement) document.exitPointerLock();
  cancelFreePlace(true);                       // 이전 이동 중 소품이 있으면 원래 자리로 되돌린다
  // P1-5: '구매·배치' 진입 직후 기본 시야(pitch≈0)는 벽/매대를 향해 바닥을 못 읽고 valid=false가 떴다.
  //   바닥 설치 소품은 진입 시 시선을 자연스럽게 아래로 내려 첫 프레임부터 바닥에 프리뷰가 닿게 한다.
  if (it.mount === 'floor' && !moving && (!player.pitch || player.pitch > -0.62)) player.pitch = -0.62;
  PF.active = true;
  PF.kind = kind;
  PF.floor = moving ? (moving.floor ?? player.floor) : player.floor;
  PF.fromStock = moving ? false : (kind === 'cctv' ? (G.cctvStock || 0) > 0 : propStockOf(kind) > 0);
  PF.moving = moving ? { ...moving } : null;
  PF.hint = '';
  const g = W.buildProp(it.kind);
  g.traverse((o) => { if (o.isMesh) { o.material = freeMat; o.castShadow = false; } });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.46, 24), freeMat);
  halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03;
  if (it.mount !== 'floor') halo.visible = false;
  g.add(halo);
  PF.preview = g;
  scene.add(g);
  $('placeBar').classList.remove('hidden');
  $('placeName').textContent = it.name;
  $('placeHint').textContent = it.mount === 'floor' ? '바닥을 조준해 설치' : it.mount === 'ceiling' ? '천장을 조준해 부착' : '벽면을 조준해 부착';
  $('placePrice').textContent = PF.moving ? '이동 (추가 요금 없음)' : it.reward ? 'VIP 보상 장식 · 보유분 사용' : (PF.fromStock ? '보유분 사용' : fmt(it.price) + ' · 설치 확정 시 차감');
  $('hud').classList.add('placing');
  toast(PF.moving
    ? `<b>${it.name}</b> 이동 — 조준한 곳에 <b>클릭/E</b> · <b>Esc</b> 취소하면 원래 자리로 돌아갑니다`
    : `<b>${it.name}</b> — 조준한 곳에 초록 프리뷰 · <b>클릭/E</b> 설치(확정 시 차감) · <b>Esc</b> 취소(무료)`, 'info');
  markSave();
}

function cancelFreePlace(silent) {
  if (!PF.active) return;
  const moving = PF.moving;
  if (PF.preview) { scene.remove(PF.preview); PF.preview = null; }
  PF.active = false; PF.kind = null; PF.moving = null; PF.hint = '';
  $('placeBar').classList.add('hidden');
  $('hud').classList.remove('placing');
  if (moving) {
    // 이동 중 취소 — 원래 자리로 되돌린다. 잔고·보유분 변동 없음
    const back = placeFreeItem(moving.kind, moving.x, moving.y, moving.z, moving.yaw, moving.floor);
    if (moving.region) back.region = moving.region;
    syncPlacedRegion();
    updateHUD(true);
    markSave();
    if (!silent) toast(`<b>${FREE_ITEMS[moving.kind] ? FREE_ITEMS[moving.kind].name : '소품'}</b> 이동 취소 — 원래 자리로 돌아갔습니다`, 'info');
    return;
  }
  if (!silent) toast('배치를 취소했습니다 — 잔고는 차감되지 않았습니다', 'info');
}

function freeItemHit() {
  // 조준선 정면 첫 충돌 — 프리뷰·소품 자신은 제외
  freeRay.setFromCamera(center2, camera);
  freeRay.far = 9;
  const hits = freeRay.intersectObject(scene, true);
  const skip = new Set();
  if (PF.preview) PF.preview.traverse((o) => skip.add(o));
  for (const h of hits) {
    let o = h.object;
    if (!o.isMesh || skip.has(o) || o.isSprite || o.isPoints) continue;
    const ud = o.userData || {};
    if (ud.kind === 'freeitem' || ud.noMount) continue;
    return h;
  }
  return null;
}

function updateFreePlace() {
  if (!PF.active || !PF.preview) return;
  const it = FREE_ITEMS[PF.kind];
  const hit = freeItemHit();
  let ok = false;
  if (hit) {
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    const p = hit.point.clone();
    if (it.mount === 'wall') {
      p.addScaledVector(n, 0.09);
      p.y = Math.max(1.7, Math.min(3.9, p.y));
      PF.yaw = Math.atan2(-n.x, -n.z);
      ok = Math.abs(n.y) < 0.6;         // 벽·기둥 면에만
    } else if (it.mount === 'ceiling') {
      // 천장에만 — 천장 판정 높이(실제 천장면)에 밀착시켜 허공에 뜨지 않게 (샹들리에 서스펜션 로드가 천장에 붙는다)
      const cy = camCeilY(player.floor, p.x, p.z, floorY(player.floor));
      p.y = Math.min(p.y - 0.03, cy - 0.01);
      ok = n.y < -0.5;                   // 천장에만
    } else {
      p.y = floorY(player.floor);
      ok = Math.abs(n.y) > 0.5 && hit.distance < 7.5;
    }
    if (Math.hypot(p.x, p.z) > 60) ok = false;
    PF.pos.copy(p);
  }
  PF.valid = ok;
  PF.preview.visible = !!hit;
  if (hit) {
    PF.preview.position.copy(PF.pos);
    PF.preview.rotation.y = PF.yaw;
    PF.preview.traverse((o) => { if (o.isMesh && o.material !== freeMatBad && o.material !== freeMat) o.material = ok ? freeMat : freeMatBad; });
    PF.preview.traverse((o) => { if (o.isMesh && (o.material === freeMat || o.material === freeMatBad)) o.material = ok ? freeMat : freeMatBad; });
  }
  // 배치 바 안내 — 설치 가능/불가 사유를 바로 보여 준다
  const hintEl = $('placeHint');
  const msg = !hit
    ? (it.mount === 'floor' ? '바닥을 조준하세요' : it.mount === 'ceiling' ? '천장을 조준하세요' : '벽면을 조준하세요')
    : ok
      ? (PF.moving ? '이동 위치로 설치 가능 — 클릭 (추가 요금 없음)' : it.mount === 'floor' ? '설치 가능 — 클릭 (확정 시 차감)' : it.mount === 'ceiling' ? '천장 부착 가능 — 클릭' : '벽면 부착 가능 — 클릭')
      : (it.mount === 'floor' ? '바닥을 조준하세요 (7.5m 이내)' : it.mount === 'ceiling' ? '천장만 부착할 수 있습니다' : '벽·기둥 면만 부착할 수 있습니다');
  if (hintEl && PF.hint !== msg) { PF.hint = msg; hintEl.textContent = msg; }
}

function itemMeshFrom(kind, floor) {
  const g = W.buildProp(FREE_ITEMS[kind].kind);
  g.userData.floor = floor;
  return g;
}

function placeFreeItem(kind, x, y, z, yaw, floor) {
  const it = FREE_ITEMS[kind];
  const g = itemMeshFrom(kind, floor);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  scene.add(g);
  const rec = { kind, x, y, z, yaw, floor, region: G.region || 'city', visible: true };
  let list;
  if (kind === 'cctv') { G.cctvUnits.push(rec); list = G.cctvUnits; }
  else { G.props.push(rec); list = G.props; }
  rec.ref = g;
  // 조준·회수를 위한 프록시 (그룹은 raycast 비재귀라 단일 메시로)
  const sz = it.size;
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(sz[0], sz[1], sz[2]), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  proxy.position.set(x, y + sz[1] * 0.5, z);
  proxy.rotation.y = yaw;
  proxy.userData = { kind: 'freeitem', rec };
  scene.add(proxy);
  rec.proxy = proxy;
  W.interactables.push(proxy);
  if (kind === 'cctv' && g.userData.led) W.cctvs.push({ group: g, led: g.userData.led, active: true });
  return rec;
}

function removeFreeItem(rec) {
  if (!rec) return;
  const kind = rec.kind;
  const gi = G.cctvUnits.indexOf(rec), pi = G.props.indexOf(rec);
  if (gi >= 0) G.cctvUnits.splice(gi, 1);
  if (pi >= 0) G.props.splice(pi, 1);
  if (rec.ref) scene.remove(rec.ref);
  if (rec.proxy) {
    scene.remove(rec.proxy);
    const ix = W.interactables.indexOf(rec.proxy);
    if (ix >= 0) W.interactables.splice(ix, 1);
  }
  W.cctvs = W.cctvs.filter((c) => c.group !== rec.ref);
  if (kind === 'cctv') G.cctvStock = (G.cctvStock || 0) + 1;
  else G.propStock[kind] = propStockOf(kind) + 1;
  updateHUD(true);
  markSave();
}

/* E로 바닥 소품을 집어 옮길 때 — 보유분(propStock)으로 바꾸지 않고 원래 자리만 기억한다.
   이동 취소(Esc)하면 cancelFreePlace가 원래 자리로 되돌리고, 확정하면 새 자리에 놓는다(추가 요금 없음). */
function pickupFreeForMove(rec) {
  if (!rec) return null;
  const saved = { kind: rec.kind, x: rec.x, y: rec.y, z: rec.z, yaw: rec.yaw, floor: rec.floor, region: rec.region || G.region || 'city' };
  const gi = G.cctvUnits.indexOf(rec), pi = G.props.indexOf(rec);
  if (gi >= 0) G.cctvUnits.splice(gi, 1);
  if (pi >= 0) G.props.splice(pi, 1);
  if (rec.ref) scene.remove(rec.ref);
  if (rec.proxy) {
    scene.remove(rec.proxy);
    const ix = W.interactables.indexOf(rec.proxy);
    if (ix >= 0) W.interactables.splice(ix, 1);
  }
  W.cctvs = W.cctvs.filter((c) => c.group !== rec.ref);
  return saved;
}

function commitFreePlace() {
  if (!PF.active) return;
  if (!PF.valid) { toast('여기에 놓을 수 없습니다 — 바닥·벽·천장을 조준하세요', 'warn'); return; }
  const it = FREE_ITEMS[PF.kind];
  const kind = PF.kind;
  const moving = PF.moving;
  // 잔고 차감은 오직 이 ‘설치 확정’ 지점에서만 한다(이동은 추가 요금 없음).
  if (!moving) {
    if (PF.fromStock) {
      if (kind === 'cctv') G.cctvStock = Math.max(0, (G.cctvStock || 0) - 1);
      else G.propStock[kind] = Math.max(0, propStockOf(kind) - 1);
    } else {
      if (G.money < it.price) { toast('잔고가 부족합니다', 'warn'); return; }
      spendCash('free_place', it.price, `자유 배치 ${BY_ID[it.id] ? BY_ID[it.id].short : it.id}`);
    }
  }
  PF.moving = null;                            // 확정 — cancelFreePlace가 원래 자리로 되돌리지 않게 먼저 비운다
  placeFreeItem(kind, PF.pos.x, PF.pos.y, PF.pos.z, PF.yaw, PF.floor);
  audio.pop();
  toast(moving
    ? `<b>${it.name}</b> 이동 완료`
    : it.reward
      ? `<b>${it.name}</b> 설치 완료 — VIP 보상 장식 · 조준 후 <b>E</b>로 옮길 수 있어요`
      : `<b>${it.name}</b> 설치 완료 — ${fmt(it.price)} 차감 · 조준 후 <b>E</b>로 회수·이동할 수 있어요`);
  updateHUD(true);
  markSaveNow();       // 배치 위치·표시 여부를 즉시 직렬화(새로고침 복원 보장)
  // 연속 설치: 같은 종류가 남아 있으면 계속 (이동은 한 번만)
  const more = !moving && (kind === 'cctv' ? (G.cctvStock || 0) > 0 : propStockOf(kind) > 0);
  if (more) { PF.active = false; if (PF.preview) { scene.remove(PF.preview); PF.preview = null; } startFreePlace(kind); }
  else cancelFreePlace(true);
}

function restoreFreeItems() {
  for (const rec of [...(G.cctvUnits || []), ...(G.props || [])]) {
    if (rec.ref) continue;
    const saved = { ...rec };
    const g = itemMeshFrom(saved.kind, saved.floor);
    g.position.set(saved.x, saved.y, saved.z);
    g.rotation.y = saved.yaw;
    scene.add(g);
    saved.visible = saved.visible !== false;
    saved.ref = g;
    g.visible = saved.visible;
    const sz = FREE_ITEMS[saved.kind].size;
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(sz[0], sz[1], sz[2]), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    proxy.position.set(saved.x, saved.y + sz[1] * 0.5, saved.z);
    proxy.rotation.y = saved.yaw;
    proxy.userData = { kind: 'freeitem', rec: saved };
    scene.add(proxy);
    saved.proxy = proxy;
    W.interactables.push(proxy);
    Object.assign(rec, saved);
    if (saved.kind === 'cctv' && g.userData.led) W.cctvs.push({ group: g, led: g.userData.led, active: true });
  }
  syncPlacedRegion();
}

/* 지도(지역)별로 배치를 분리한다 — 다른 지역으로 바꾸면 그 지역에서 놓은 소품·CCTV만 보인다. */
function syncPlacedRegion() {
  const cur = G.region || 'city';
  for (const rec of [...(G.cctvUnits || []), ...(G.props || [])]) {
    const on = (rec.region || 'city') === cur;
    rec.visible = on;
    if (rec.ref) rec.ref.visible = on;
    if (rec.proxy) rec.proxy.visible = on;
  }
}
/* 새 게임·세이브 불러오기 전에 이전 판의 배치를 완전히 청소한다(맵·세이브 섮임 방지) */
function clearFreeItems() {
  for (const rec of [...(G.cctvUnits || []), ...(G.props || [])]) {
    if (rec.ref) scene.remove(rec.ref);
    if (rec.proxy) {
      scene.remove(rec.proxy);
      const ix = W.interactables.indexOf(rec.proxy);
      if (ix >= 0) W.interactables.splice(ix, 1);
    }
  }
  W.cctvs = [];
  G.cctvUnits = [];
  G.props = [];
  G.cctvStock = 0;
  G.propStock = {};
  if (PF.preview) { scene.remove(PF.preview); PF.preview = null; }
  PF.active = false; PF.kind = null; PF.moving = null; PF.hint = '';
  $('placeBar').classList.add('hidden');
  $('hud').classList.remove('placing');
}

function upgradeLounge(level) {
  return;   // 직원휴게실 제거됨
  if (G.loungeLevel >= level) return;
  const key = level === 2 ? 'lounge2' : 'lounge3';
  const ex = EXPANSIONS[key];
  if (ex.requires && !hasExpansion(ex.requires[0])) { toast('이전 업그레이드가 필요합니다', 'warn'); return; }
  if (G.money < ex.price) { toast('잔고가 부족합니다', 'warn'); return; }
  spendCash('upgrade_lounge', ex.price, '직원휴게실 업그레이드');
  G.loungeLevel = level;
  W.setLoungeLevel(level);
  audio.pop();
  toast(`직원휴게실 Lv.${level} — 직원 효율 +${(level - 1) * 8}%`);
  updateHUD(true);
}
function hasExpansion(id) {
  if (id === 'fashion') return f1UnlockedStage() >= 4;   // MGD-006: 명품관(1F 4단계) 완료 시 개방 — 2F/B1 조건 현행 유지
  if (id === 'food') return G.zones.food;
  if (id === 'floor2') return G.zones.floor2;
  if (id === 'floor3') return G.zones.floor3;
  if (id === 'floor4') return G.zones.floor4;
  if (id === 'floor5') return G.zones.floor5;
  if (id === 'b1') return G.zones.b1;
  if (id === 'b2') return !!G.floors.B2;
  if (id === 'parking2') return G.parkingCap >= 8;
  if (id === 'elevator') return !!G.transport.elevator;
  if (id === 'escalator') return !!G.transport.escalator;
  return false;
}
/* ================= MGD-006 1F A안 — 1~4단계 확장 거래 =================
   · 단일 권위 G.f1Stage(1..4), 단계 비용은 layout.js F1_STAGES(잠정 0/10,000/15,000/10,000 = 35,000원)
   · 고유 거래 ID(f1stage-dN-M) + 사전 검증 + spendCash 1회 + 실패 시 롤백(잔고·단계·파생 플래그·월드 원복)
   · 이미 개방된 단계·순차 건너뛰기·잔고 부족은 상태 변경 전에 거절(중복 차감·재구매 0)
   · 기존 fashion 보유 세이브는 단계 4 완료권을 무상 인정(legacy 'fashion') — 이 함수는 추가 청구를 하지 않는다.
   · 공용 'fashion' 확장은 이 단계 거래로 위임한다(35,000원 일괄 차감 금지). */
function buyF1Stage(stage) {
  const st = Number(stage) | 0;
  const def = F1_STAGES[st - 1];
  if (!def) return false;
  const un = f1UnlockedStage();
  if (st <= un) return false;                                             // 이미 개방 — 재구매·중복 차감 0
  if (st !== un + 1) { toast(`1F ${un + 1}단계를 먼저 확장하세요`, 'warn'); return false; }
  if (G.money < def.cost) { toast('잔고가 부족합니다', 'warn'); return false; }
  ensureInv();
  const txId = Econ.nextTxId(G, 'f1stage');                                // 고유 거래 ID
  if (!txId || (G.inv && G.inv.txSeen && G.inv.txSeen[txId])) return false;   // 사전 검증
  const note = `1F ${st}단계 확장`;
  const paid = spendCash('f1stage', def.cost, note, txId);                 // 차감 1회 + 현금 원장 기록
  if (paid !== def.cost) return false;                                      // 차감 거절(중복·워터마크) → 변경 없음
  const prev = { stage: G.f1Stage, legacy: G.f1Legacy, fashion: !!G.zones.fashion };
  try {
    G.f1Stage = st;
    f1DeriveZones();                                                       // G.zones.fashion 은 파생 플래그
    f1ApplyWorld({ animate: true });                                       // 가림막 철거·가구 표시·콜라이더 전환
    if (W.setZoneLights) W.setZoneLights('fashion', !!G.zones.fashion);
    rebuildNav();
  } catch (e) {
    // 적용 실패 롤백 — 잔고 환원 + 단계/파생 플래그/월드 상태 원복
    try { G.f1Stage = prev.stage; G.f1Legacy = prev.legacy; G.zones.fashion = prev.fashion; } catch (e2) {}
    if (paid > 0) {
      try { Econ.applyCash(G, 'f1stage_rollback', paid, `${note} 실패 롤백`, txId + '-refund'); } catch (e2) {}
      statsAdd('dayCashExpense', -paid); statsAdd('cashExpense', -paid);
    }
    try { f1ApplyWorld({ animate: false }); rebuildNav(); } catch (e2) {}
    console.warn('[f1stage] rollback', e);
    toast('1F 단계 확장 처리에 실패해 차감을 되돌렸습니다', 'warn');
    updateHUD(true);
    return false;
  }
  G.f1LastTx = { stage: st, txId, amount: paid, at: Date.now() };
  markSaveNow();
  audio.door();
  toast(`<b>${def.label}</b> 개방 — ${fmt(def.cost)} 차감`);
  updateHUD(true);
  return true;
}
function buyExpansion(id) {
  // MGD-006: 1F 명품관은 1~4단계 거래로만 연다(기존 35,000원 일괄 차감 경로 차단)
  if (id === 'fashion' || id === 'f1') return buyF1Stage(f1NextStage());
  if (typeof id === 'string' && id.startsWith('f1:')) return buyF1Stage(Number(id.slice(3)));
  const ex = EXPANSIONS[id];
  if (!ex) return;
  if (ex.requires) for (const r of ex.requires) if (!hasExpansion(r)) { toast('선행 조건이 필요합니다', 'warn'); return; }
  if (G.money < ex.price) { toast('잔고가 부족합니다', 'warn'); return; }
  if (ex.type === 'zone' && G.zones[ex.zone]) return;
  if (ex.type === 'parking' && G.parkingCap >= ex.cap) return;
  if (ex.type === 'register') {
    const reg = G.registers.find((r) => r.def.id === ex.id);
    if (reg.active) return;
  }
  if (ex.type === 'transport' && G.transport[ex.id]) return;
  spendCash('expansion', ex.price, ex.label);
  if (ex.type === 'zone') {
    G.zones[ex.zone] = true;
    if (ex.floor) {
      G.floors[ex.floor] = true;
      restState(ex.floor);
      if (ex.floor === '2F') W.setFloor2Lights(true);
      if (ex.floor === '3F' || ex.floor === '4F' || ex.floor === '5F') { /* 새 층 전용 공간은 이미 지어져 있다 */ }
      // P0 추가발견 B: B1 계약 완료 → food 구역 활성화 + 이미 입점한 food 브랜드 부스 활성화
      if (ex.floor === 'B1') {
        G.zones.food = true;
        for (const bid of G.brands) { const bb = BRAND_BY_ID[bid]; if (bb && bb.zone === 'food') W.activateBooths(bid); }
      }
    }
    if (id === 'fashion') { W.openPartition('fashionW'); W.openPartition('fashionS'); W.openPartition('fashionN'); }
    W.setZoneLights(ex.zone, true);
    syncTower();
    // MGD-009: 2F 확장 직후 잠금 게이트(floor2-gate)를 즉시 해제하고 내비를 1회만 동기화한다.
    //   예전엔 openPartition 만 부르고 syncFloor2Gate 를 부르지 않아 리로드 전까지 1F↔2F 경로가 막혀 있었다.
    if (ex.floor === '2F' || id === 'floor2') syncFloor2Gate({ skipNav: true });
    rebuildNav();
    audio.door();
    toast(`<b>${ex.label}</b> — ${ex.floor ? ex.floor + ' 층이 열렸습니다! 엘리베이터로 이동하세요' : '명품 부티크가 열렸습니다! 브랜드를 입점시켜 채워보세요'}`);
    if (ex.floor) renderFloorRail();
  } else if (ex.type === 'parking') {
    G.parkingCap = ex.cap;
    audio.pop();
    toast(`주차장 확장 — ${ex.cap}면 운영, 손님 유입이 늘어납니다`);
  } else if (ex.type === 'register') {
    const reg = G.registers.find((r) => r.def.id === ex.id);
    reg.active = true;
    W.activateRegister(ex.id);
    rebuildNav();
    audio.register();
    toast(`${reg.def.label} 설치 완료`);
  } else if (ex.type === 'lounge') {
    upgradeLounge(ex.level);
    return;
  } else if (ex.type === 'transport') {
    G.transport[ex.id] = true;
    if (ex.id === 'escalator') { W.installEscalator(); rebuildNav(); }
    else { W.installElevator(); rebuildNav(); }
    audio.door();
    toast(ex.id === 'escalator' ? '에스컬레이터 설치 — 2층 이동이 빨라집니다' : '엘리베이터 설치 — 문 앞에서 E로 즉시 이동');
  }
  updateHUD(true);
}
function admitBrand(bid) {
  const b = BRAND_BY_ID[bid];
  if (!b) return;
  if (G.brands.has(bid)) return;
  // P0 추가발견 B: B1 잠금 상태와 zones.food 불일치 — food 브랜드는 B1 계약 전 입점 불가
  if (b.zone === 'food' && !floorUnlocked('B1')) { toast('B1 푸드코트·식품관을 먼저 오픈하세요', 'warn'); return; }
  if (!G.zones[b.zone]) { toast('해당 구역을 먼저 오픈하세요', 'warn'); return; }
  if (G.pt < b.pt) { toast('평판 PT가 부족합니다', 'warn'); return; }
  // 명품 부티크는 매장 별점 조건이 있다
  const luxuryGate = b.zone === 'fashion' ? 3.5 : 0;
  if (luxuryGate && G.rating < luxuryGate) {
    toast(`<b>${b.name}</b> 입점에는 매장 별점 <b>${luxuryGate.toFixed(1)}★</b> 이상이 필요합니다 (현재 ${G.rating.toFixed(1)}★)`, 'warn');
    return;
  }
  G.pt -= b.pt;
  G.brands.add(bid);
  W.activateBooths(bid);
  rebuildNav();
  // Phase A: 새 게임은 빈 매장에서 시작 — 입점 시 자동 진열하지 않는다(플레이어가 직접 발주·진열)
  audio.register();
  toast(`<b>${b.name}</b> 입점 완료 — ${b.products.length}개 상품 해금`);
  updateHUD(true);
}

/* ================= 층 이동 · 층 선택기 ================= */
function floorIdOfCode(code) { const f = FLOORS.find((x) => x.code === code); return f ? f.id : '1F'; }
function floorUnlocked(id) { return id === '1F' ? true : !!G.floors[id]; }
function currentFloorId() { return floorIdOfCode(player.floor); }
function restState(fid) {
  if (!G.restrooms[fid]) G.restrooms[fid] = { open: fid === '1F', men: fid === '1F' ? 1 : 0, women: fid === '1F' ? 1 : 0, bidetMen: false, bidetWomen: false, dryer: false, powder: false, nursing: false, janitor: false, extra: null };
  return G.restrooms[fid];
}
function syncRestroom(fid) {
  const unit = W.restrooms[fid];
  if (!unit) return;
  W.applyRestroom(unit, restState(fid));
}
function gotoFloor(id, opts = {}) {
  const def = FLOOR_BY_ID[id];
  if (!def) return false;
  if (!floorUnlocked(id)) {
    toast(`<b>${id}</b> ${def.kr} — 아직 잠겨 있습니다. 태블릿 확장에서 계약하세요`, 'warn');
    if (!opts.silent) openTablet('expand');
    return false;
  }
  if (def.code !== 0 && !G.transport.elevator) {
    toast('엘리베이터를 먼저 설치해야 층을 이동할 수 있습니다', 'warn');
    if (!opts.silent) openTablet('expand');
    return false;
  }
  if (G.placing) cancelPlacement();
  if (PF.active) cancelFreePlace(true);
  player.floor = def.code;
  // 도착 지점 — 벽·엘리베이터 코어·기둥·부스에 코를 박지 않게, 통로가 트인 자리를 골라 북쪽(매장 안)을 본다
  //   B2: d35 — 램프 입구 정면 진입 차로(z 7.75)는 기둥·주차차량이 없는 빈 통로
  const byFloor = {
    '-2': [[0, 7.75], [-6, 7.75], [6, 7.75], [-11, 7.75], [11, 7.75], [0, -9.5]],
    '-1': [[-14, 13.8], [0, 19.0], [-6, 19.0], [12.5, 18.8], [0, 13.0]],   // P1: 식탁 바로 앞(0,1) 대신 에스컬레이터 착지부·남단 통로
    1: [[0, 0.5], [0, -1], [-3, 0.5], [3, 0.5]],
    3: [[0, -3], [0, 1], [-3, -3], [3, -3]],
    4: [[0, 1], [0, -3], [-3, 1], [3, 1]],
    5: [[0, 5], [0, 1], [-3, 5], [3, 5]],
  };
  const spots = byFloor[def.code] || [[0, 5], [0, 1], [-3, 2], [3, 2], [-6, 4], [6, 4], [0, 9]];
  let sp = { x: spots[0][0], z: spots[0][1] };
  for (const [sx, sz] of spots) {
    if (nav.pointFree(def.code, sx, sz, 0.3)) { sp = { x: sx, z: sz }; break; }
  }
  if (def.code === 2) sp = { x: 8.6 + 2.0, z: 8.0 };
  if (def.code === 0) sp = { x: 0, z: 11.5 };
  player.pos.set(sp.x, 0, sp.z);
  player.yaw = def.code === 0 ? Math.PI : 0; player.pitch = -0.02;
  W.setFloorView(def.code);
  const flash = $('flash');
  flash.classList.add('on');
  setTimeout(() => flash.classList.remove('on'), 360);
  audio.door();
  const info = seasonInfoNow();
  toast(`<b>${def.id} ${def.kr}</b> · ${info.icon} ${info.kr} ${WEATHER[G.weather] ? WEATHER[G.weather].kr : ''}`);
  if (id !== '1F' && !restState(id).open) toast('이 층 화장실은 아직 휴무입니다 — 태블릿 > 화장실에서 유료 개방', 'info');
  updateHUD(true);
  renderFloorRail();
  if (_glbBooted) preloadGLBsForFloor(id);   // P0: 이 층에서 쓰는 GLB 를 그 층에 들어올 때 로딩
  requestLock();
  return true;
}

/* 층 레일을 상단 버튼 줄(.hud-right) 아래로 내려 겹치지 않게 한다 */
function placeFloorRail() {
  const rail = $('floorRail');
  if (!rail) return;
  if (window.innerWidth <= 900) { rail.style.top = ''; return; }
  const hr = document.querySelector('#hud .hud-right');
  if (!hr) return;
  const b = hr.getBoundingClientRect();
  rail.style.top = Math.round(b.bottom + 10) + 'px';
}

function renderFloorRail() {
  const rail = $('floorRail');
  if (!rail) return;
  placeFloorRail();
  const cur = currentFloorId();
  const key = FLOORS.map((f) => `${f.id}${floorUnlocked(f.id) ? 1 : 0}${cur === f.id ? '*' : ''}`).join('|');
  if (rail.dataset.key === key) return;
  rail.dataset.key = key;
  rail.innerHTML = [...FLOORS].sort((a, b) => b.code - a.code).map((f) => {
    const on = floorUnlocked(f.id);
    return `<button class="floor-btn ${cur === f.id && player.floor !== 2 ? 'on' : ''} ${on ? '' : 'locked'}" data-floor="${f.id}" title="${f.kr}">
      <b>${f.id}</b><span>${on ? f.icon : '🔒'}</span></button>`;
  }).join('');
  rail.querySelectorAll('button[data-floor]').forEach((b) => b.addEventListener('click', () => gotoFloor(b.dataset.floor)));
}

function openFloorPicker() {
  const p = $('floorPicker');
  if (!p) return;
  if (G.placing) cancelPlacement();
  if (document.pointerLockElement) document.exitPointerLock();
  p.innerHTML = `<div class="fp-head"><b>층 선택 · ELEVATOR</b><button class="close-btn" id="fpClose">✕</button></div>
    <div class="fp-grid">${[...FLOORS].sort((a, b) => b.code - a.code).map((f) => {
      const on = floorUnlocked(f.id);
      return `<button class="fp-item ${on ? '' : 'locked'} ${currentFloorId() === f.id ? 'on' : ''}" data-floor="${f.id}">
        <b>${f.id}</b><span>${f.icon} ${f.kr}</span><em>${on ? (restState(f.id).open ? '화장실 영업' : '화장실 휴무') : '잠김'}</em></button>`;
    }).join('')}</div>
    <div class="fp-note">엘리베이터로 이동합니다 · 잠긴 층은 태블릿 확장에서 계약</div>`;
  p.classList.remove('hidden');
  $('fpClose').addEventListener('click', () => p.classList.add('hidden'));
  p.querySelectorAll('button[data-floor]').forEach((b) => b.addEventListener('click', () => {
    if (gotoFloor(b.dataset.floor)) p.classList.add('hidden');
  }));
}

function useElevator() { openFloorPicker(); }

/* ================= 화장실 · 유료 개방 ================= */
const REST_PRICE = { open: 25000, tier: [15000, 22000], bidet: 18000, dryer: 9000, powder: 12000, nursing: 45000, janitor: 20000, extra: 60000 };
function restroomUnitOf(fid) { return W.restrooms[fid]; }
function restSummary(fid) {
  const st = restState(fid);
  return `남 ${st.men}/3 · 여 ${st.women}/3${st.bidetMen || st.bidetWomen ? ' · 비데' : ''}${st.dryer ? ' · 드라이기' : ''}${st.powder ? ' · 파우더룸' : ''}${st.nursing ? ' · 수유실' : ''}${st.janitor ? ' · 미화실' : ''}`;
}
function buyRestroomOpen(fid) {
  const st = restState(fid);
  if (st.open) return;
  if (G.money < REST_PRICE.open) { toast('잔고가 부족합니다', 'warn'); return; }
  spendCash('restroom_open', REST_PRICE.open, `${fid} 화장실 개방`);
  st.open = true;
  if (st.men < 1) st.men = 1;
  if (st.women < 1) st.women = 1;
  syncRestroom(fid);
  audio.door();
  toast(`<b>${fid} 화장실</b> 유료 개방 — ${fmt(REST_PRICE.open)} · 변기 1/3 · 세면대 1/3`, 'ok');
  updateHUD(true);
}

/* ================= 배치 모드 (천장 오픈 3D 탑뷰) ================= */
const PLACE_ITEMS = {
  stallMen: { name: '남자 변기 칸', desc: '변기 + 세면대 한 칸 (1/3 → 3/3)', price: 0, room: 'men' },
  stallWomen: { name: '여자 변기 칸', desc: '변기 + 세면대 한 칸 (1/3 → 3/3)', price: 0, room: 'women' },
  bidet: { name: '비데 업그레이드', desc: '화장실 변기 전체에 비데 설치', price: REST_PRICE.bidet },
  dryer: { name: '핸드드라이기', desc: '세면대 옆 벽걸이 드라이어', price: REST_PRICE.dryer },
  powder: { name: '파우더룸', desc: '여자 화장실 화장대 · 거울', price: REST_PRICE.powder },
  nursing: { name: '수유실 (NURSING ROOM)', desc: '별도 구획 수유실 개방', price: REST_PRICE.nursing },
  janitor: { name: '청소도구함 (미화실)', desc: '별도 구획 청소도구 보관실', price: REST_PRICE.janitor },
  extra: { name: '1F 추가 화장실', desc: '1F 남측 로비에 화장실 추가 (위치 선택)', price: REST_PRICE.extra },
  fountain: { name: '야외 분수대', desc: '분수 광장 앞마당 대형 분수', price: 35000 },
};
const EXTRA_1F_ZONE = { x1: 4.9, x2: 8.3, z1: 11.2, z2: 14.6 };

function restroomRestRect(fid) {
  const u = W.restrooms[fid];
  return u ? { x1: u.x1, x2: u.x2, z1: u.z1, z2: u.z2 } : null;
}
function inRect(r, x, z, m = 0) { return r && x > r.x1 + m && x < r.x2 - m && z > r.z1 + m && z < r.z2 - m; }

function startPlacement(itemId) {
  const item = PLACE_ITEMS[itemId];
  if (!item) return;
  const fid = currentFloorId();
  if (itemId === 'extra' && fid !== '1F') { toast('1F에서만 추가 화장실을 배치할 수 있습니다', 'warn'); return; }
  if (itemId === 'fountain' && G.region !== 'plaza') { toast('분수 광장 지역에서만 분수대를 배치할 수 있습니다', 'warn'); return; }
  if (G.phase === 'tablet') closeTablet();
  if (document.pointerLockElement) document.exitPointerLock();
  G.placing = { id: itemId, item, fid, valid: false, pos: new THREE.Vector3(), slot: -1, room: item.room || null };
  W.setTopView(true, player.floor);
  buildGhost(itemId);
  $('placeBar').classList.remove('hidden');
  $('placeName').textContent = item.name;
  $('placePrice').textContent = item.price ? fmt(item.price) : '확장 ' + fmt(REST_PRICE.tier[0]) + '부터';
  $('hud').classList.add('placing');
  // 전용 탑뷰 안내 칩 — 어느 층의 어느 칸을 보고 있는지
  const scope = REST_SCOPE[itemId];
  const sc = $('placeScope');
  if (sc) {
    sc.classList.toggle('hidden', !scope);
    if (scope) {
      $('psIco').textContent = scope.ico;
      $('psFloor').textContent = fid;
      $('psName').textContent = scope.name;
    }
  }
  toast(scope
    ? `<b>${item.name}</b> — ${fid} ${scope.name} 칸만 확대한 탑뷰 · 초록/빨강 미리보기`
    : `<b>${item.name}</b> — 바닥을 클릭해 설치 · 초록/빨강 미리보기`, 'info');
}


/* 배치 모드 카메라 — 화장실·수유실은 해당 칸만 크게 보는 전용 탑뷰, 나머지는 층 전체 탑뷰 */
const REST_SCOPE = {
  stallMen: { ico: '🚻', name: 'RESTROOM' },
  stallWomen: { ico: '🚻', name: 'RESTROOM' },
  bidet: { ico: '🚻', name: 'RESTROOM' },
  dryer: { ico: '🚻', name: 'RESTROOM' },
  powder: { ico: '🚻', name: 'POWDER ROOM' },
  nursing: { ico: '🍼', name: 'NURSING ROOM' },
  janitor: { ico: '🧹', name: 'JANITOR' },
  extra: { ico: '🚻', name: 'EXTRA RESTROOM' },
  fountain: { ico: '⛲', name: 'FOUNTAIN PLAZA' },
};
function placementScopeRect(id) {
  const fid = currentFloorId();
  const u = W.restrooms && W.restrooms[fid];
  if (id === 'nursing') return u && u.nurseRect ? u.nurseRect : null;
  if (id === 'janitor') return u && u.janRect ? u.janRect : null;
  if (id === 'extra') return EXTRA_1F_ZONE;
  if (id === 'fountain') return { x1: -10, x2: 10, z1: 16.0, z2: 24.5 };
  if (u) return { x1: u.x1, x2: u.x2, z1: u.z1, z2: u.z2 };
  return null;
}
function placeCamera() {
  if (!G.placing) return;
  const fy = floorY(player.floor);
  const rect = placementScopeRect(G.placing.id);
  if (player.floor < 0) {
    const p = G.placing.pos || { x: 0, z: 0 };
    camera.fov = 96;
    camera.position.set(p.x, fy + 3.15, p.z + 0.02);
    camera.rotation.set(-Math.PI / 2 + 0.01, 0, 0);
  } else if (rect) {
    // 해당 화장실·수유실 칸만 화면에 꽉 차게 — 층 전체를 보지 않는다
    const cx = (rect.x1 + rect.x2) / 2, cz = (rect.z1 + rect.z2) / 2;
    const w = rect.x2 - rect.x1, d = rect.z2 - rect.z1;
    const aspect = Math.max(0.8, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    const span = Math.max(d, w / aspect);
    // 화장실 전용 탑뷰 — 천장을 숨긴 채 방 바로 위(천장 높이)에서 내려다본다.
    //   예전엔 11m 위에서 내려다봐 건물 외피·위층 구조물에 가려 화면이 어두웠다(제보 25)
    const camY = fy + 5.2;
    const needFov = 2 * Math.atan((span * 1.08) / (2 * 5.2)) * 180 / Math.PI;
    camera.fov = Math.max(46, Math.min(86, needFov));
    camera.position.set(cx, camY, cz + 0.001);
    camera.rotation.set(-Math.PI / 2 + 0.002, 0, 0);
  } else {
    camera.fov = 55;
    camera.position.set(0, fy + 30, 3);
    camera.lookAt(0, fy, -0.5);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
}

function buildGhost(itemId) {
  if (G.ghost) { scene.remove(G.ghost); G.ghost = null; }
  const g = new THREE.Group();
  const ok = new THREE.MeshBasicMaterial({ color: 0x4dff9e, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const bad = new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const m1 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 1.0), ok);
  m1.position.y = 0.55;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 32), ok.clone());
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 8), ok.clone());
  beam.position.y = 1.6;
  g.add(m1, ring, beam);
  g.traverse((o) => { if (o.isMesh) { o.renderOrder = 999; o.castShadow = false; o.receiveShadow = false; } });
  g.position.y = floorY(player.floor);
  g.userData = { ok, bad, m1, ring };
  scene.add(g);
  G.ghost = g;
}

function cancelPlacement() {
  if (!G.placing) return;
  G.placing = null;
  if (G.ghost) { scene.remove(G.ghost); G.ghost = null; }
  W.setTopView(false, player.floor);
  const bar = $('placeBar'); if (bar) bar.classList.add('hidden');
  const sc = $('placeScope'); if (sc) sc.classList.add('hidden');
  const hud = $('hud'); if (hud) hud.classList.remove('placing');
  camera.fov = 70; camera.updateProjectionMatrix();
  requestLock();
}

const placeRay = new THREE.Raycaster();
const placeMouse = new THREE.Vector2(0, 0);
let placeMousePx = { x: 0, y: 0 };
canvas.addEventListener('mousemove', (e) => {
  placeMousePx = { x: e.clientX, y: e.clientY };
});
function floorPointFromMouse() {
  const rect = canvas.getBoundingClientRect();
  placeMouse.x = ((placeMousePx.x - rect.left) / rect.width) * 2 - 1;
  placeMouse.y = -((placeMousePx.y - rect.top) / rect.height) * 2 + 1;
  placeRay.setFromCamera(placeMouse, camera);
  const y = floorY(player.floor);
  const plane3 = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y);
  const hit = new THREE.Vector3();
  if (!placeRay.ray.intersectPlane(plane3, hit)) return null;
  return hit;
}

function evaluatePlacement(itemId, pos) {
  if (!pos) return { valid: false, reason: '바닥 밖' };
  const fid = currentFloorId();
  const st = restState(fid);
  const rr = restroomRestRect(fid);
  const unit = W.restrooms[fid];
  if (itemId === 'extra') {
    if (!inRect(EXTRA_1F_ZONE, pos.x, pos.z, 1.4)) return { valid: false, reason: '허용 구역(남측 로비) 밖' };
    if (G.restrooms['1F'].extra) return { valid: false, reason: '이미 추가 화장실이 있습니다' };
    return { valid: true };
  }
  if (itemId === 'fountain') {
    const z = { x1: -10, x2: 10, z1: 16.0, z2: 24.5 };
    if (!inRect(z, pos.x, pos.z, 0.5)) return { valid: false, reason: '분수 광장 앞마당 밖' };
    if (W.fountainPlaced) return { valid: false, reason: '이미 설치됨' };
    return { valid: true };
  }
  if (!rr) return { valid: false, reason: '이 층 화장실이 없습니다' };
  if (itemId === 'nursing') {
    if (st.nursing) return { valid: false, reason: '이미 개방됨' };
    if (!inRect(unit.nurseRect, pos.x, pos.z, 0.15)) return { valid: false, reason: '수유실 구획 밖' };
    return { valid: true };
  }
  if (itemId === 'janitor') {
    if (st.janitor) return { valid: false, reason: '이미 개방됨' };
    if (!inRect(unit.janRect, pos.x, pos.z, 0.15)) return { valid: false, reason: '미화실 구획 밖' };
    return { valid: true };
  }
  if (!inRect(rr, pos.x, pos.z, 0.15)) return { valid: false, reason: '이 층 화장실 구역 밖' };
  if (!st.open) return { valid: false, reason: '화장실 유료 개방이 필요합니다' };
  if (itemId === 'stallMen' || itemId === 'stallWomen') {
    const room = itemId === 'stallMen' ? unit.men : unit.women;
    const count = itemId === 'stallMen' ? st.men : st.women;
    // 가장 가까운 칸 슬롯 찾기
    let best = -1, bd = 1e9;
    room.stalls.forEach((s, i) => {
      const d = Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z);
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return { valid: false, reason: '칸 슬롯 없음' };
    if (best < count) return { valid: false, reason: `이미 설치된 ${best + 1}/3 칸입니다` };
    if (best > count) return { valid: false, reason: `잠긴 ${best + 1}/3 구역 — ${count + 1}/3부터 순서대로 확장` };
    return { valid: true, slot: best, room: itemId === 'stallMen' ? 'men' : 'women' };
  }
  if (itemId === 'bidet') {
    if (st.bidetMen && st.bidetWomen) return { valid: false, reason: '이미 비데 설치됨' };
    return { valid: true };
  }
  if (itemId === 'dryer') {
    if (st.dryer) return { valid: false, reason: '이미 설치됨' };
    return { valid: true };
  }
  if (itemId === 'powder') {
    if (st.powder) return { valid: false, reason: '이미 설치됨' };
    const women = { x1: rr.x1, x2: rr.x2, z1: (rr.z1 + rr.z2) / 2, z2: rr.z2 };
    if (!inRect(women, pos.x, pos.z, 0.1)) return { valid: false, reason: '여자 화장실 안에만 설치' };
    return { valid: true };
  }
  return { valid: false, reason: '알 수 없음' };
}

function placePriceFor(itemId, ev) {
  const item = PLACE_ITEMS[itemId];
  if (itemId === 'stallMen' || itemId === 'stallWomen') {
    const fid = currentFloorId();
    const st = restState(fid);
    const n = itemId === 'stallMen' ? st.men : st.women;
    return REST_PRICE.tier[Math.max(0, Math.min(1, n - 1))];
  }
  return item.price;
}

function updatePlacementGhost() {
  if (!G.placing || !G.ghost) return;
  const p = floorPointFromMouse();
  const ev = evaluatePlacement(G.placing.id, p);
  G.placing.valid = ev.valid;
  G.placing.slot = ev.slot ?? -1;
  if (p) {
    G.ghost.position.set(p.x, floorY(player.floor) + 0.02, p.z);
    G.ghost.visible = true;
  } else G.ghost.visible = false;
  const u = G.ghost.userData;
  u.ok.opacity = ev.valid ? 0.55 : 0.05;
  u.bad.opacity = ev.valid ? 0.05 : 0.6;
  u.ring.material = ev.valid ? u.ok : u.bad;
  const hint = $('placeHint');
  if (hint) hint.textContent = ev.valid ? '설치 가능 — 클릭' : ev.reason;
}

function commitPlacement() {
  if (!G.placing) return;
  const { id, fid } = G.placing;
  const p = floorPointFromMouse();
  const ev = evaluatePlacement(id, p);
  if (!ev.valid) { toast(ev.reason || '여기에는 설치할 수 없습니다', 'warn'); return; }
  const st = restState(fid);
  const price = placePriceFor(id, ev);
  if (G.money < price) { toast('잔고가 부족합니다', 'warn'); return; }
  spendCash('restroom_place', price, `화장실 설치 ${id}`);
  if (id === 'stallMen' || id === 'stallWomen') {
    if (id === 'stallMen') st.men = Math.min(3, st.men + 1); else st.women = Math.min(3, st.women + 1);
    syncRestroom(fid);
    audio.pop();
    toast(`<b>${PLACE_ITEMS[id].name}</b> 설치 — ${id === 'stallMen' ? '남' : '여'} ${id === 'stallMen' ? st.men : st.women}/3`, 'ok');
  } else if (id === 'bidet') {
    st.bidetMen = st.bidetWomen = true; syncRestroom(fid); audio.pop();
    toast('<b>비데</b> 업그레이드 완료 — 전 변기 비데 장착', 'ok');
  } else if (id === 'dryer') {
    st.dryer = true; syncRestroom(fid); audio.pop(); toast('<b>핸드드라이기</b> 설치', 'ok');
  } else if (id === 'powder') {
    st.powder = true; syncRestroom(fid); audio.pop(); toast('<b>파우더룸</b> 개방 — 여자 화장실 화장대', 'ok');
  } else if (id === 'nursing') {
    st.nursing = true; syncRestroom(fid); audio.door(); toast('<b>수유실</b> 개방 — 유아 휴게 공간', 'ok');
  } else if (id === 'janitor') {
    st.janitor = true; syncRestroom(fid); audio.door(); toast('<b>미화실</b> 개방 — 청소도구 보관', 'ok');
  } else if (id === 'extra') {
    buildExtraRestroom(p.x, p.z);
    audio.door();
    toast('<b>1F 추가 화장실</b> 배치 완료 — 남/여 1/3씩 오픈', 'ok');
  } else if (id === 'fountain') {
    buildPlacedFountain(p.x, p.z);
    audio.pop();
    toast('<b>야외 분수대</b> 설치 — 광장 방문객 증가', 'ok');
  }
  rebuildNav();
  updateHUD(true);
  cancelPlacement();
}

function buildPlacedFountain(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  scene.add(g);
  const M = W.M;
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.5, 32), M.marble);
  basin.position.y = 0.25; basin.castShadow = true; g.add(basin);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.08, 32), new THREE.MeshPhysicalMaterial({ color: 0x9fd0e8, roughness: 0.05, transparent: true, opacity: 0.8 }));
  water.position.y = 0.52; g.add(water);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.8, 16), M.marble);
  col.position.y = 1.3; g.add(col);
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.02, 1.4, 10), new THREE.MeshPhysicalMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.55 }));
  jet.position.y = 2.6; g.add(jet);
  W.plazaFountain = g;
  W.fountainPlaced = true;
  W.addCollider(x - 2.5, x + 2.5, z - 2.5, z + 2.5, { floor: 0, tag: 'fountain' });
  return g;
}

function buildExtraRestroom(cx, cz) {
  const gx1 = Math.max(EXTRA_1F_ZONE.x1, cx - 1.55), gx2 = Math.min(EXTRA_1F_ZONE.x2, cx + 1.55);
  const gz1 = Math.max(EXTRA_1F_ZONE.z1, cz - 1.6), gz2 = Math.min(EXTRA_1F_ZONE.z2, cz + 1.6);
  // 기존 유닛은 정적 지오메트리만 정리하고 새로 짓는다
  const unit = buildRestroomUnitPublic(scene, W, { floor: 0, x1: gx1, x2: gx2, z1: gz1, z2: gz2, id: '1F-extra', label: '1F+' });
  W.restrooms['1F-extra'] = unit;
  G.restrooms['1F-extra'] = { open: true, men: 1, women: 1, bidetMen: false, bidetWomen: false, dryer: false, powder: false, nursing: false, janitor: false };
  G.restrooms['1F'].extra = { x1: gx1, x2: gx2, z1: gz1, z2: gz2 };
  W.applyRestroom(unit, G.restrooms['1F-extra']);
  return unit;
}

/* ================= 층별 자동매출 (P0-01) =================
   · 재고 차감이 성공한 뒤에만 매출을 반영
   · 단가는 정상 판매가 또는 지금 실제 적용 중인 타임세일가(saleUnitPrice) 그대로 — 직원 수를 가격에 곱하지 않는다
   · 직원 수는 발생 빈도(확률) 보정에만 사용 — 아래 수치는 테스트 후보(사용자 승인 전 임의 확정 금지)
   · 자동매출은 실고객 판매와 별도 거래(auto_sale)·별도 통계(dayAutoCount/dayAutoAmount)로 기록한다 */
const AUTO_SALE = { interval: 12, baseChance: 0.25, staffChance: 0.05 };
function autoSaleChanceFor(def) {
  const staffed = W.booths.filter((b) => b.floor === def.code && G.boothStaff[b.id]).length;
  return { staffed, chance: Math.min(1, AUTO_SALE.baseChance + staffed * AUTO_SALE.staffChance) };
}
/* 한 층에 대한 자동매출 1회 시도 — 성공 시 거래 기록 반환, 실패(확률·재고 없음) 시 null */
function autoSalesForFloor(def, opts = {}) {
  if (def.code === 0 || def.code === 1) return null; // 1F·2F는 실제 손님 AI가 계산·결제까지 처리
  if (!floorUnlocked(def.id)) return null;
  const { chance } = autoSaleChanceFor(def);
  if (!opts.force && Math.random() > chance) return null;
  const shelves = W.shelves.filter((s) => s.active && s.floor === def.code && s.items.length > 0 && s.group && s.group.visible);
  if (!shelves.length) return null;
  const s = shelves[Math.floor(Math.random() * shelves.length)];
  const pid = s.pickPid();
  if (!pid) return null;
  // ① 재고 차감 성공 후에만 매출 반영 — 실패하면 아무것도 기록하지 않는다
  const got = s.takeItem(pid);
  if (!got) return null;
  const tx = Econ.nextTxId(G, 'auto');
  const autoEpoch = Econ.currentRecoveryEpoch(G);
  if (!Econ.claimTx(G, tx, null, { epoch: autoEpoch })) { s.addItem(false, got); return null; }   // 같은 거래 ID 중복 처리 방지
  // ② 정상 판매 단가(또는 실제 적용 할인가)
  const unitPrice = saleUnitPrice(got);
  // P0 R2: 현금 원장 ID = 자동매출 거래 ID (txLog.id 와 동일)
  const _autoCash = Econ.recordCash(G, 'auto_sale', unitPrice, `${def.id} 자동매출 ${BY_ID[got] ? BY_ID[got].short : got}`, tx, { epoch: autoEpoch });
  if (!_autoCash) { s.addItem(false, got); return null; }
  G.money += _autoCash;
  G.pt += 0.08;
  statsAdd('daySales', unitPrice);
  statsAdd('dayFloorSales', unitPrice);
  statsAdd('dayAutoAmount', unitPrice); statsAdd('dayAutoCount', 1);
  statsAdd('autoSalesAmount', unitPrice); statsAdd('autoSalesCount', 1);
  const _p = BY_ID[got]; if (_p) { statsAdd('dayCogs', _p.cost || 0); statsAdd('cogs', _p.cost || 0); }
  // 자동매출과 실고객 판매를 별도 거래로 기록 (동시 발생을 중복으로 단정하지 않는다)
  const rec = { id: tx, type: 'auto_sale', floor: def.id, shelf: s.id, pid: got, qty: 1, unitPrice, amount: unitPrice };
  Econ.logTx(G, rec);
  Econ.logMove(G, { pid: got, qty: 1, tx, from: 'shelf:' + s.id, to: 'sold_auto' });
  if (player.floor === def.code) popupText('+' + unitPrice.toLocaleString(), 'beep');
  return rec;
}
function updateFloorSales() {
  if (!G.open || G.closing) return;
  if (G.time < (G.floorSaleAt || 0)) return;
  G.floorSaleAt = G.time + AUTO_SALE.interval;
  for (const def of FLOORS) autoSalesForFloor(def);
}

/* ================= 사계절 ================= */
// d21: 마스터 모드 계절 강제 전환 — G.seasonForce 가 있으면 날짜(G.day) 대신 그 계절로 외관·광장·조명·날씨를 바꾼다
const MASTER_SEASON_WEATHER = { spring: 'petals', summer: 'clear', autumn: 'leaves', winter: 'snow' };
function seasonInfoNow() { return G.seasonForce ? (SEASONS.find((s) => s.id === G.seasonForce) || seasonInfo(G.day)) : seasonInfo(G.day); }
function seasonWeatherNow(info) { return G.seasonForce ? (MASTER_SEASON_WEATHER[G.seasonForce] || 'clear') : weatherOf(G.day, info.id); }
function setMasterSeason(id) {
  if (!MASTER) return false;
  if (!SEASONS.some((s) => s.id === id)) return false;
  G.seasonForce = id;
  applySeason(true);
  updateHUD(true);
  if (G.phase === 'tablet') renderTablet();
  const info = seasonInfoNow();
  toast(`${info.icon} <b>${info.kr}</b> 시즌으로 전환 — 외관·광장·조명·날씨를 바로 확인해 보세요`);
  return true;
}
function renderMasterSeason() {
  const bar = $('masterSeason');
  if (!bar) return;
  bar.classList.toggle('hidden', !MASTER);
  if (!MASTER) return;
  const cur = seasonInfoNow().id;
  bar.innerHTML = `<span class="ms-label">계절</span>` + SEASONS.map((s) => `<button class="ms-btn ${s.id === cur ? 'on' : ''}" data-mseason="${s.id}"><b>${s.icon} ${s.kr}</b><em>${s.en}</em></button>`).join('');
  bar.querySelectorAll('button[data-mseason]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); setMasterSeason(b.dataset.mseason); }));
}
function applySeason(force) {
  const info = seasonInfoNow();
  const w = seasonWeatherNow(info);
  if (!force && G.season === info.id && G.weather === w) return;
  G.season = info.id;
  G.weather = w;
  weatherFX.set(scene, W, info.id, w);
  const chip = $('seasonChip');
  if (chip) {
    const wi = WEATHER[w] || WEATHER.clear;
    chip.innerHTML = `<b>${info.icon} ${info.kr}</b><span>${wi.icon} ${wi.kr}</span><em>시즌 상품 수요 +42%</em>`;
  }
  renderFloorRail();
  renderMasterSeason();
}


/* ================= 태블릿 ================= */
let tabletTab = 'order';
function toggleTablet() { if (G.phase === 'tablet') closeTablet(); else openTablet(tabletTab); }
function openTablet(tab) {
  if (G.phase === 'title' || G.phase === 'modal') return;
  if (PF.active) cancelFreePlace(true);   // 배치 중 태블릿을 열면 배치 취소(이동 중이던 소품은 원래 자리로)
  tabletTab = tab || tabletTab;
  G.phase = 'tablet';
  $('tablet').classList.remove('hidden');
  const _bt = $('btnTablet');
  if (_bt) _bt.classList.add('on-air');
  if (document.pointerLockElement) document.exitPointerLock();
  renderTablet();
}
function closeTablet() {
  if (G.phase !== 'tablet') return;
  G.phase = 'play';
  $('tablet').classList.add('hidden');
  if (tabletTab === 'owner') unmountStage();
  const bt = $('btnTablet');
  if (bt) bt.classList.remove('on-air');
  requestLock();
}
function setStoreName(name) {
  const n = (name || '').trim().slice(0, 18) || 'MAISON LUMIÈRE';
  G.storeName = n;
  W.setStoreName(n);
  $('storeNameHud').textContent = MASTER ? `MASTER · ${n}` : n;
  $('nameInput').value = n;
  $('storeNameInput').value = n;
  document.title = 'My Grand Department · ' + n;
}

function viewReviews() {
  const rows = G.reviews.map((r) => `
    <div class="review-row">
      <div class="review-stars">${'★'.repeat(Math.round(r.stars))}${'☆'.repeat(5 - Math.round(r.stars))}</div>
      <div class="review-body">${r.text}<div class="review-meta">DAY ${r.day} · ${r.name}</div></div>
    </div>`).join('') || '<div class="empty">아직 등록된 리뷰가 없습니다. 손님이 쇼핑을 마치면 리뷰가 쌓입니다.</div>';
  const gate = G.rating >= 4.0 ? '명품 부티크 최상위 라인 입점 가능' : G.rating >= 3.5 ? '명품 부티크 입점 가능' : '명품 부티크 입점에는 3.5★ 이상 필요';
  return `
  <div class="rating-hero"><b>${G.rating.toFixed(1)}</b><div><div style="font-size:15px;color:var(--gold-bright)">${'★'.repeat(Math.round(G.rating))}${'☆'.repeat(5 - Math.round(G.rating))}</div>
    <div class="note" style="margin:2px 0 0">${gate}</div></div></div>
  <div class="sec-title">실시간 손님 리뷰 <span>최근 ${G.reviews.length}건</span></div>
  ${rows}
  <div class="note">별점은 대기 줄 · 화장실 상태 · 푸드코트 · 인테리어 · 진상 손님 대응으로 결정됩니다. 별점이 낮으면 명품 브랜드가 입점하지 않습니다.</div>`;
}

function viewShelfUnify() {
  const shelves = W.shelves.filter((s) => s.active);
  if (!shelves.length) return '';
  const rows = shelves.map((s) => {
    const opts = PRODUCTS.filter((p) => p.brand === s.brand).map((p) => `<option value="${p.id}" ${(s.productId || s.tier) === p.id ? 'selected' : ''}>${p.name}</option>`).join('');
    const cur = s.items.length ? `${BY_ID[s.items[0].userData.pid].short}${s.slotPid.some((x) => x && x !== s.items[0].userData.pid) ? ' 외' : ''}` : '비어 있음';
    return `<div class="unify-row">
      <b>${brandName(s.brand)} <em>${s.level + 1}단</em></b>
      <span class="unify-cur">${cur}</span>
      <select data-unify="${s.id}">${opts}</select>
      <button class="mini-btn" data-unifygo="${s.id}">같은 상품으로 채우기</button>
      <em class="unify-n">${s.items.length}/${s.max}</em>
    </div>`;
  }).join('');
  return `<div class="sec-title">진열대 통일 <span>칸마다 같은 상품으로 가지런히</span></div>
  <div class="unify-list">${rows}</div>
  <div class="note">선택한 상품으로 그 진열대의 모든 칸을 채웁니다. 기존 상품은 부스 창고로 되돌아가고, 창고 재고만큼만 채워집니다. 매장에서 상자를 들고 진열대를 클릭해도 같은 상품으로 통일됩니다.</div>`;
}

function viewPromo() {
  const p = G.promo;
  const opt = (v, label) => `<button class="chip ${p.active && p.threshold === v ? 'on' : ''}" data-promo="${v}">${label}</button>`;
  return `
  <div class="sec-title">사은품 · 상품권 행사 <span>${p.active ? '진행 중' : '중지'}</span></div>
  <div class="promo-card ${p.active ? 'on' : ''}">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div><b style="font-size:15px">구매 금액별 사은품</b>
        <div class="note" style="margin:4px 0 0">행사 중에는 손님들의 목표 구매액(객단가)이 올라갑니다. 상품권 5,000원은 매장 잔고에서 차감됩니다.</div></div>
      <div>${p.active ? '<button class="mini-btn" data-promostop="1">행사 종료</button>' : ''}</div>
    </div>
    <div class="chip-row" style="margin-top:12px">${opt(50000, '5만 원 이상')}${opt(100000, '10만 원 이상')}${opt(150000, '15만 원 이상')}</div>
    <div class="note" style="margin-top:10px">운영비 30,000원 · 지급 ${p.given}건 (${fmt(p.spent)})</div>
  </div>
  <div class="sec-title">행사 효과 <span>실시간</span></div>
  <div class="wh-row"><b>객단가 상승</b><span>${p.active ? '+40% 목표 구매액' : '없음'}</span><em>${p.active ? '적용 중' : '—'}</em></div>
  <div class="wh-row"><b>사은품 지급</b><span>${p.given}건</span><em>${fmt(p.spent)}</em></div>
  <div class="note">행사를 켜면 손님이 더 많이 구매하지만, 상품권 비용과 재고 소진이 빨라집니다. 별점·평판도 소폭 상승합니다.</div>`;
}

function renderTablet() {
  if (G.phase !== 'tablet') return;
  unmountStage();
  $('tabMoney').textContent = fmt(G.money);
  $('tabPt').textContent = Math.round(G.pt) + ' PT';
  $('tabPrestige').textContent = '★ ' + prestigeLevel();
  $('tabSecurity').textContent = securityPct() + '%';
  document.querySelectorAll('#tabletTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabletTab));
  const body = $('tabBody');
  if (tabletTab === 'order') body.innerHTML = viewOrder() + viewShelfUnify();
  else if (tabletTab === 'expand') body.innerHTML = viewPlan('expand') + viewExpand();
  else if (tabletTab === 'brand') body.innerHTML = viewPlan('brand') + viewBrands();
  else if (tabletTab === 'staff') body.innerHTML = viewStaff() + viewSecurity();
  else if (tabletTab === 'restroom') body.innerHTML = viewRestrooms();
  else if (tabletTab === 'place') body.innerHTML = viewPlace();
  else if (tabletTab === 'review') body.innerHTML = viewReviews();
  else if (tabletTab === 'promo') body.innerHTML = viewPromo();
  else if (tabletTab === 'owner') { body.innerHTML = viewOwner(); mountOwnerTab(); }
  else body.innerHTML = viewDecor();
  if (tabletTab === 'expand' || tabletTab === 'brand') { drawPlan(tabletTab); }
  bindTabBody();
}
let orderBrandId = null;
function viewOrder() {
  const admitted = BRANDS.filter((b) => G.brands.has(b.id));
  if (!admitted.length) {
    return `<div class="sec-title">발주 <span>입점 브랜드 0개</span></div><div class="empty">입점한 브랜드가 없습니다</div>`;
  }
  if (!orderBrandId || !G.brands.has(orderBrandId)) orderBrandId = admitted[0].id;
  const brand = BRAND_BY_ID[orderBrandId];
  const items = PRODUCTS.filter((p) => p.brand === orderBrandId);
  const booth = W.booths.find((b) => b.brand === orderBrandId && b.group.visible)
    || W.booths.find((b) => b.brand === orderBrandId);
  const tabBtn = (b) => {
    const n = PRODUCTS.filter((p) => p.brand === b.id).length;
    const fid = BRAND_ZONE_FLOOR[b.zone] || '1F';
    return `<button data-obrand="${b.id}" class="order-brand-tab ${b.id === orderBrandId ? 'on' : ''}"><b>${b.name}</b><span>${n}</span><em>${fid}</em></button>`;
  };
  const stockLine = (p) => {
    const b = boothForProduct(p.id);
    if (!b) return '';
    const st = boothStock(b.id);
    const n = st.items[p.id] || 0;
    return `<span class="stock-line ${n <= 0 ? 'empty' : ''}">창고 ${n}개</span>`;
  };
  const totalAll = items.reduce((s, p) => s + boxPriceOf(p.id), 0);
  const st = booth ? boothStock(booth.id) : { boxes: 0, items: {} };
  const stList = Object.keys(st.items).map((pid) => `${BY_ID[pid].short} ${st.items[pid]}`).join(' · ') || '비어 있음';
  const reliefBox = reliefEligible()
    ? `<div class="relief-box"><b>🆘 긴급 운영 지원금</b><span>잔고가 최소 발주 금액(${fmt(cheapestBoxPrice())})보다 적습니다 · 오늘 1회 ${fmt(RELIEF_AMOUNT)} 지급</span><button data-relief="1" class="mini-btn">${fmt(RELIEF_AMOUNT)} 받기</button></div>`
    : '';
  return `
  <div class="sec-title">발주 <span>입점 브랜드 ${G.brands.size}개 · ${PRODUCTS.filter((p) => G.brands.has(p.brand)).length}개 상품</span></div>
  ${reliefBox}
  <div class="order-brand-tabs">${admitted.map(tabBtn).join('')}</div>
  <div class="order-brand-head">
    <div><b>${brand.name}</b><span>${brand.kor} · ${brand.desc} · ${items.length}종</span></div>
    <button data-orderall="${brand.id}" class="order-all" ${totalAll > G.money ? 'disabled' : ''}>
      ${brand.name} 전체 구매 <em>${fmt(totalAll)}</em>
    </button>
  </div>
  <div class="order-list">${items.map((p) => `
    <div class="order-row">
      <img src="${productThumb(p)}" alt="${p.name}" />
      <div class="order-info"><b>${p.name}</b><span>${p.shortEn} · ${p.qty}개입 · 권장 ${fmt(p.price)}</span>
        ${stockLine(p)}
        <div class="price-edit"><span>판매가</span>
          <button data-pminus="${p.id}" class="step">−</button>
          <input data-pinput="${p.id}" type="number" step="100" value="${priceOf(p.id)}" />
          <button data-pplus="${p.id}" class="step">+</button>
          <em class="${priceOf(p.id) > p.price * 1.15 ? 'up' : priceOf(p.id) < p.price * 0.9 ? 'down' : ''}">${Math.round(priceOf(p.id) / p.price * 100)}%</em>
        </div>
      </div>
      <div class="order-buy">${wholesaleOf(p.id) ? `<span class="deal">오늘의 특가 -${Math.round(wholesaleOf(p.id) * 100)}%</span>` : ''}<span class="price">${fmt(boxPriceOf(p.id))}</span>
        <button data-order="${p.id}" ${G.money < boxPriceOf(p.id) ? 'disabled' : ''}>발주</button></div>
    </div>`).join('')}</div>
  <div class="sec-title">${brand.name} 부스 창고 <span>이 브랜드 상자는 해당 부스 창고로 입고됩니다</span></div>
  <div class="warehouse"><div class="wh-row"><b>${brand.name}</b><span>${stList}</span><em>상자 ${st.boxes}/${booth && booth.rack ? booth.rack.slots.length : 0}</em></div></div>
  <div class="note">발주한 상자는 12초 뒤 <b>그 상품을 파는 부스의 전용 창고 랙</b>에 도착합니다. 부스 창고에서 상자를 집어 진열대에 채우세요.</div>
  <div class="note">가격을 권장가보다 <b>20% 이상</b> 올리면 손님이 "너무 비싸다"며 구매를 포기합니다. <b>10% 이상</b> 낮추면 더 많이 사서 빨리 완판됩니다.</div>`;
}
/* 브랜드 구역 → 기본 표시 층 (탭의 층 배지) */
const BRAND_ZONE_FLOOR = { starter: '1F', fashion: '1F', food: 'B1', floor2: '2F', floor3: '3F', floor4: '4F', b1: 'B1' };
function orderBrandAll(bid) {
  const items = PRODUCTS.filter((p) => p.brand === bid && G.brands.has(p.brand));
  if (items.length && !confirmSaveBlocked('전체 발주')) return;   // MGD-006 안 B: 일괄 발주는 확인 1회만(품목마다 반복 확인 금지)
  let bought = 0, spent = 0, short = 0, noBooth = 0;
  for (const p of items) {
    const price = boxPriceOf(p.id);
    if (!boothForProduct(p.id)) { noBooth++; continue; }
    if (G.money < price) { short++; continue; }
    orderBox(p.id, true, true);
    bought++; spent += price;
  }
  if (bought) toast(`<b>${brandName(bid)}</b> 전체 구매 — ${bought}종 · ${fmt(spent)} 발주`, 'ok');
  if (short) toast(`잔고 부족으로 ${short}종은 발주하지 못했습니다`, 'warn');
  if (noBooth) toast(`${noBooth}종은 납품할 부스가 없습니다`, 'warn');
  updateHUD(true);
}
function f1StageCards() {
  // MGD-006 1F A안 — 1~4단계 카드(1: 기본 오픈 / 구세이브 권리는 '기존 권리 보존'으로 표기)
  const un = f1UnlockedStage();
  return F1_STAGES.map((def) => {
    const st = def.stage;
    const here = st <= un;
    let badge = '';
    let action = '';
    if (st === 1) badge = '<span class="badge ok">기본 오픈</span>';
    else if (here) badge = `<span class="badge ok">${(G.f1Legacy === 'starter' && st === 2) ? '기존 권리 보존' : '오픈'}</span>`;
    else if (st === un + 1) {
      badge = '<span class="badge">잠금</span>';
      action = `<button data-exp="f1:${st}" ${G.money < def.cost ? 'disabled' : ''}>${fmt(def.cost)} · 계약</button>`;
    } else {
      badge = '<span class="badge">잠금</span>';
      action = '<button disabled>이전 단계 먼저</button>';
    }
    return `
    <div class="card ${here ? 'done' : ''}">
      <div class="card-top"><b>${def.label}</b>${badge}</div>
      <p>${def.desc}</p>
      ${action}
    </div>`;
  });
}
function viewExpand() {
  const rows = [];
  const zoneRow = (id, label, on, desc) => `
    <div class="card ${on ? 'done' : ''}">
      <div class="card-top"><b>${EXPANSIONS[id].label || label}</b><span class="badge ${on ? 'ok' : ''}">${on ? '오픈' : '잠김'}</span></div>
      <p>${desc}</p>
      ${on ? '' : `<button data-exp="${id}" ${G.money < EXPANSIONS[id].price ? 'disabled' : ''}>${fmt(EXPANSIONS[id].price)} · 계약</button>`}
    </div>`;
  rows.push(...f1StageCards());   // MGD-006: 1F 명품관은 1~4단계로 분할 계약(0/10k/15k/10k=35,000원 잠정)
  rows.push(zoneRow('floor2', '2F 패션관', G.zones.floor2, EXPANSIONS.floor2.desc));
  rows.push(zoneRow('floor3', '3F 리빙·가전관', G.zones.floor3, EXPANSIONS.floor3.desc));
  rows.push(zoneRow('floor4', '4F 컬처·키즈관', G.zones.floor4, EXPANSIONS.floor4.desc));
  rows.push(zoneRow('floor5', '5F 영화관·VIP', G.zones.floor5, EXPANSIONS.floor5.desc));
  rows.push(zoneRow('b1', 'B1 푸드코트·식품관', G.zones.b1, EXPANSIONS.b1.desc));
  rows.push(zoneRow('b2', 'B2 지하 주차장', !!G.floors.B2, EXPANSIONS.b2.desc));
  const park = G.parkingCap >= 12 ? null : (G.parkingCap >= 8 ? 'parking3' : 'parking2');
  rows.push(park ? `<div class="card"><div class="card-top"><b>주차장</b><span class="badge">${G.parkingCap}면</span></div>
      <p>${EXPANSIONS[park].desc}</p><button data-exp="${park}" ${G.money < EXPANSIONS[park].price ? 'disabled' : ''}>${fmt(EXPANSIONS[park].price)} · 확장</button></div>`
    : `<div class="card done"><div class="card-top"><b>주차장</b><span class="badge ok">12면</span></div><p>최대 확장 완료</p></div>`);
  rows.push(`<div class="card ${G.transport.escalator ? 'done' : ''}"><div class="card-top"><b>에스컬레이터</b><span class="badge ${G.transport.escalator ? 'ok' : ''}">${G.transport.escalator ? '설치' : '미설치'}</span></div>
    <p>${EXPANSIONS.escalator.desc}</p>${G.transport.escalator ? '' : `<button data-exp="escalator" ${G.money < 60000 || !G.zones.floor2 ? 'disabled' : ''}>${fmt(60000)} · 설치</button>`}</div>`);
  rows.push(`<div class="card ${G.transport.elevator ? 'done' : ''}"><div class="card-top"><b>엘리베이터 (B2~5F)</b><span class="badge ${G.transport.elevator ? 'ok' : ''}">${G.transport.elevator ? '설치' : '미설치'}</span></div>
    <p>${EXPANSIONS.elevator.desc}</p>${G.transport.elevator ? '' : `<button data-exp="elevator" ${G.money < 90000 || !G.zones.floor2 ? 'disabled' : ''}>${fmt(90000)} · 설치</button>`}</div>`);
  const floorRows = FLOORS.map((f) => `<div class="fh-row ${floorUnlocked(f.id) ? 'on' : ''}">
      <b>${f.id}</b><span>${f.icon} ${f.kr}</span><em>${floorUnlocked(f.id) ? (restState(f.id).open ? '화장실 영업' : '화장실 휴무') : '잠김'}</em>
      ${floorUnlocked(f.id) ? `<button class="mini-btn" data-gotofloor="${f.id}">이동</button>` : ''}</div>`).join('');
  return `<div class="sec-title">구역 · 층 확장 <span>돈으로 면적을 넓힙니다</span></div>
    <div class="plan-hint">도면에서 잠긴 구역을 클릭해 바로 계약할 수 있습니다 · 1F/2F 전환</div>
    <div class="cards">${rows.join('')}</div>
    <div class="sec-title">7개 층 현황 <span>엘리베이터 · 층 선택 패널</span></div>
    <div class="floor-list">${floorRows}</div>
    <div class="note">엘리베이터를 설치하면 E키나 오른쪽 층 레일로 B2~5F를 오갑니다. 새 층을 열면 그 층 화장실은 <b>태블릿 &gt; 화장실</b>에서 유료로 개방합니다.</div>`;
}
function viewBrands() {
  const cards = BRANDS.map((b) => {
    const on = G.brands.has(b.id);
    const zoneOn = !!G.zones[b.zone];
    return `<div class="card brand ${on ? 'done' : ''}">
      <div class="card-top"><b>${b.name}</b><span class="badge ${on ? 'ok' : ''}">${on ? '입점' : (zoneOn ? b.pt + ' PT' : '구역 잠김')}</span></div>
      <p class="kor">${b.kor} · ${b.desc}</p>
      <div class="prod-mini">${b.products.map((pid) => `<span>${BY_ID[pid].short}</span>`).join('')}</div>
      ${on ? '' : `<button data-brand="${b.id}" ${!zoneOn || G.pt < b.pt ? 'disabled' : ''}>${b.pt === 0 ? '입점' : b.pt + ' PT · 입점 계약'}</button>`}
    </div>`;
  }).join('');
  return `<div class="sec-title">브랜드 입점 <span>평판 PT로 계약합니다</span></div>
    <div class="plan-hint">도면의 빈 부스를 클릭하면 브랜드 계약 목록이 열립니다</div>
    <div class="cards">${cards}</div>`;
}

function viewSecurity() {
  return `
  <div class="sec-title">보안요원 <span>${G.security ? '고용 중 Lv.' + G.security + ' · 매장 보안 ' + securityPct() + '%' : '미고용'}</span></div>
  <div class="card ${G.security ? 'done' : ''}">
    <div class="card-top"><b>매장 보안요원</b><span class="badge ${G.security ? 'ok' : ''}">${G.security ? '자동 출동' : '미고용'}</span></div>
    <p>진상 손님이 나타나면 자동으로 출동해 처리합니다. 처리 시 평판·별점이 함께 오릅니다. (미고용 시 플레이어가 직접 <b>E</b>로 제지)</p>
    ${G.security ? '' : `<button data-sechire="1" ${G.money < 45000 ? 'disabled' : ''}>${fmt(45000)} · 고용 (Lv.1)</button>`}
    ${G.security === 1 ? `<button data-sechire="2" ${G.money < 80000 ? 'disabled' : ''}>${fmt(80000)} · Lv.2 업그레이드</button>` : ''}
    ${G.security ? `<button class="mini-btn" data-secfire="1">해고</button>` : ''}
  </div>`;
}
function viewStaff() {
  const ZL = { starter: '1F 스타터 뷰티', fashion: '1F 패션·잡화관', food: '1F 푸드코트', floor2: '2F 리빙·가전관' };
  const regs = G.registers.filter((r) => r.active);
  const byZone = {};
  for (const r of regs) (byZone[r.def.zone] = byZone[r.def.zone] || []).push(r);
  const boothRow = (r) => {
    const st = G.boothStaff[r.def.boothId];
    const btns = BOOTH_STAFF.map((sp) => {
      const owned = st && st.grade >= sp.grade;
      const price = boothStaffCost(r.def.boothId, sp.grade);
      const can = !owned && (!st || st.grade === sp.grade - 1);
      return `<button class="mini-btn" data-booth="${r.def.boothId}:${sp.grade}" ${!can || G.money < price ? 'disabled' : ''}>${owned ? '★'.repeat(sp.grade) : `${'★'.repeat(sp.grade)} ${fmt(price)}`}</button>`;
    }).join('');
    return `<div class="booth-row">
      <div class="booth-name"><b>${brandName(r.def.brand)}</b><span>${r.def.label.replace(brandName(r.def.brand) + ' ', '')} · ${st ? BOOTH_STAFF[st.grade - 1].name + ' (' + '★'.repeat(st.grade) + ')' : '미고용'}</span></div>
      <div class="booth-btns">${btns}${st ? `<button class="mini-btn fire-btn" data-firebooth="${r.def.boothId}">해고</button>` : ''}</div></div>`;
  };
  const zoneBlocks = Object.keys(byZone).map((z) => `
    <div class="staff-block">
      <div class="staff-head"><b>${ZL[z] || z}</b><span>${byZone[z].length}개 부스</span></div>
      ${byZone[z].map(boothRow).join('')}
      <div class="note">부스마다 전용 캐셔를 배치하면 그 카운터에서 자동 결제합니다. 2등급부터 선물 포장까지 처리합니다.</div>
    </div>`).join('') || '<div class="empty">입점한 브랜드가 없습니다 — 브랜드 탭에서 계약하세요</div>';
  const roleCard = (role, title) => {
    const cur = G.staff[role];
    return `<div class="staff-block"><div class="staff-head"><b>${title}</b><span>${cur ? '현재 ' + STAFF_SPEC[role][cur.grade - 1].name + ' (' + '★'.repeat(cur.grade) + ')' : '미고용'}${cur ? ` <button class="mini-btn fire-btn" data-firestaff="${role}">해고</button>` : ''}</span></div>
    <div class="grade-table">${STAFF_SPEC[role].map((sp) => {
      const owned = cur && cur.grade >= sp.grade;
      const canUp = cur && cur.grade === sp.grade - 1;
      const canHire = !cur && sp.grade === 1;
      const price = canUp ? sp.cost - STAFF_SPEC[role][cur.grade - 1].cost : sp.cost;
      return `<div class="grade-row ${owned ? 'owned' : ''}">
        <span class="g-badge g${sp.grade}">${'★'.repeat(sp.grade)}</span>
        <div class="g-info"><b>${sp.grade}등급 · ${sp.name}</b><span>${sp.desc}</span>
          <em>일급 ${fmt(sp.wage)} · 처리 ${sp.speed.toFixed(2)}초/개</em></div>
        ${owned ? '<span class="owned-tag">보유</span>' : (canHire || canUp ? `<button data-staff="${role}:${sp.grade}" ${G.money < price ? 'disabled' : ''}>${canHire ? '고용' : '승급'} ${fmt(price)}</button>` : '<span class="locked-tag">이전 등급 필요</span>')}
      </div>`;
    }).join('')}</div></div>`;
  };
  return `<div class="sec-title">직원 <span>부스 전용 캐셔 · 진열 직원</span></div>
    ${zoneBlocks}
    ${roleCard('stocker', '진열·재고 직원 (전 부스 창고 담당)')}
    ${G.staff.stocker && !G.boxes.length ? '<div class="note">진열 직원은 창고에 쌓인 상자를 매대로 옮기는 역할입니다 — 지금 상자가 없으니 <b>발주 탭</b>에서 상품을 발주하세요.</div>' : ''}
    <div class="note">일급은 하루 영업이 끝날 때 정산됩니다. 부스 캐셔는 고용한 부스 카운터에 상주하며 자동 결제합니다.</div>`;
}
function viewDecor() {
  const decor = DECOR.map((d) => `<div class="card ${G.decor.has(d.id) ? 'done' : ''}">
    <div class="card-top"><b>${d.name}</b><span class="badge ${G.decor.has(d.id) ? 'ok' : ''}">${G.decor.has(d.id) ? '설치됨' : fmt(d.price)}</span></div>
    <p>${d.desc}</p>
    ${G.decor.has(d.id) ? '' : `<button data-decor="${d.id}" ${G.money < d.price || (d.requires && !G.zones[d.requires]) ? 'disabled' : ''}>설치</button>`}
  </div>`).join('');
  const units = G.cctvUnits || [];
  const cctvList = units.length
    ? units.map((u, i) => `<div class="card small done"><div class="card-top"><b>CCTV ${i + 1}</b><span class="badge ok">설치됨</span></div>
        <p>${['B2','B1','1F','2F','3F','4F','5F'][(u.floor || 0) + 2] || '1F'} · x ${u.x.toFixed(1)} / z ${u.z.toFixed(1)}</p>
        <button data-pickup="${i}">회수</button></div>`).join('')
    : '<div class="note">아직 설치한 CCTV가 없습니다. 구매 후 원하는 벽·천장에 직접 달아 보세요.</div>';
  const cctv = `<div class="card small"><div class="card-top"><b>CCTV 보유</b><span class="badge ${G.cctvStock ? 'ok' : ''}">${G.cctvStock || 0}대</span></div>
      <p>구매 후 설치 모드에서 벽·기둥·천장을 조준해 직접 부착합니다. 설치된 카메라는 <b>E</b>로 떼어 다시 달 수 있습니다.</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button data-cctvbuy ${G.money < CCTV_PRICE ? 'disabled' : ''}>구매 ${fmt(CCTV_PRICE)}</button>
        <button data-cctvplace ${(G.cctvStock || 0) > 0 ? '' : 'disabled'}>설치 모드</button>
      </div></div>` + cctvList;
  const popup = `<div class="popup-grid">${POPUPS.map((p) => `<div class="card ${G.popup && G.popup.id === p.id ? 'done' : ''}">
    <div class="card-top"><b>${p.kor}</b><span class="badge">${fmt(p.deposit)}</span></div>
    <p>${p.desc} · ${p.days}일 · 일 수수료 ${fmt(p.daily)} · 매출 +${Math.round(p.bonus * 100)}%</p>
    ${G.popup ? (G.popup.id === p.id ? '<span class="owned-tag">운영 중</span>' : '') : `<button data-popup="${p.id}" ${G.money < p.deposit ? 'disabled' : ''}>계약</button>`}
  </div>`).join('')}</div>`;
  const themeBtn = (id, name, desc) => `<button class="theme-btn ${G.theme === id ? 'on' : ''}" data-theme="${id}"><b>${name}</b><span>${desc}</span></button>`;
  // ── 자유 소품 배치 (심즈식)
  const propKeys = ['plant', 'tree', 'lamp', 'bench', 'sofa', 'rug', 'vase', 'stand', 'chandelier'];
  const mSeasonRow = MASTER ? `<div class="sec-title">계절 전환 <span>마스터 모드 — 외관·광장·조명·날씨 즉시 변경</span></div>
    <div class="master-season-row">${SEASONS.map((s) => `<button class="mini-btn ms-pick ${seasonInfoNow().id === s.id ? 'on' : ''}" data-mseason="${s.id}">${s.icon} ${s.kr} <em>${s.en}</em></button>`).join('')}</div>` : '';
  const props = propKeys.map((k) => {
    const it = FREE_ITEMS[k];
    const stock = propStockOf(k);
    const placed = (G.props || []).filter((p) => p.kind === k).length;
    return `<div class="card small"><div class="card-top"><b>${it.name}</b><span class="badge ${stock ? 'ok' : ''}">${stock ? `보유 ${stock}` : fmt(it.price)}</span></div>
      <p>${it.mount === 'ceiling' ? '천장에 부착' : '바닥에 자유 배치'} · 설치 ${placed}개</p>
      <button data-free="${k}" ${(stock > 0 || G.money >= it.price) ? '' : 'disabled'}>${stock ? '배치' : '구매·배치'}</button></div>`;
  }).join('');
  // Phase C — VIP 퍼스널 쇼퍼 보상을로 해금되는 특별 장식 3종
  const rewardProps = ['vipChandelier', 'goldPlanter', 'banner'].map((k) => {
    const it = FREE_ITEMS[k];
    const un = !!(G.unlocked && G.unlocked.has(k));
    const stock = propStockOf(k);
    const placed = (G.props || []).filter((p) => p.kind === k).length;
    return `<div class="card small ${un ? '' : 'dim'}"><div class="card-top"><b>${it.name}</b><span class="badge ${un && stock ? 'ok' : ''}">${un ? (stock ? `보유 ${stock}` : '배치됨') : '🔒 잠김'}</span></div>
      <p>${un ? `${it.mount === 'ceiling' ? '천장에 부착' : '바닥에 자유 배치'} · 설치 ${placed}개` : `${it.reward} 시 해금`}</p>
      ${un ? `<button data-free="${k}" ${stock > 0 ? '' : 'disabled'}>${stock ? '배치' : '배치됨'}</button>` : ''}</div>`;
  }).join('');
  // ── 브랜드별 꾸미기
  const palettes = [
    { id: 'ivory', name: '아이보리', panel: '#efe6d6', base: '#e6dcc6', tint: '#ffe8c8' },
    { id: 'blush', name: '블러시 로즈', panel: '#f0d8d4', base: '#e8c2bd', tint: '#ffc9d4' },
    { id: 'sage', name: '세이지', panel: '#dde6d8', base: '#c3d0bc', tint: '#cfeed6' },
    { id: 'walnut', name: '월넛', panel: '#6a4c34', base: '#4e3a28', tint: '#ffd9a0' },
    { id: 'charcoal', name: '차콜', panel: '#3c3a36', base: '#2a2824', tint: '#d8c8a8' },
    { id: 'ink', name: '딥 네이비', panel: '#33415a', base: '#232c3e', tint: '#bcd4ff' },
  ];
  const brandRows = (W.booths || []).slice(0, 40).map((b) => {
    const cur = G.brandStyle[b.id] || {};
    const sw = palettes.map((p) => `<button class="pal ${cur.panel === p.panel ? 'on' : ''}" data-brandstyle="${b.id}:${p.id}" title="${p.name}" style="background:${p.panel};border-color:${p.tint}"></button>`).join('');
    return `<div class="brand-row"><b>${brandName(b.brand)}</b><span>${b.floorId || '1F'} · ${b.id}</span><div class="pal-row">${sw}</div></div>`;
  }).join('');
  return `${mSeasonRow}<div class="sec-title">자유 배치 <span>화분 · 샹들리에 · 조명 · 벤치 · 러그</span></div>
    <div class="cards">${props}</div>
    <div class="sec-title">VIP 보상 장식 <span>VIP 퍼스널 쇼핑 완료 ${G.vipDone || 0}회 · 특별 장식 해금</span></div>
    <div class="cards">${rewardProps}</div>
    <div class="sec-title">브랜드별 꾸미기 <span>부스 1개씩 패널 컬러 · 톤 조명</span></div>
    <div class="brand-list">${brandRows}</div>
    <div class="sec-title">매장 테마 <span>바닥·벽·조명 분위기</span></div>
    <div class="themes">${themeBtn('cream', '크림 화이트 대리석', '신세계풍 밝은 톤')}${themeBtn('wood', '웜 우드 & 아이보리', '따뜻한 우드 톤')}${themeBtn('luxe', '블랙 & 골드 럭셔리', '어두운 럭셔리 톤')}</div>
    <div class="sec-title">인테리어 <span>고급도 ${prestigeLevel()} · PT 획득/VIP 확률 상승</span></div>
    <div class="cards">${decor}</div>
    <div class="sec-title">CCTV 보안 <span>커버리지 ${securityPct()}%</span></div>
    <div class="cards">${cctv}</div>
    <div class="sec-title">팝업존 계약 <span>1F 중앙 · 기간 한정</span></div>
    ${popup}
    <div class="note">CCTV가 커버하는 구역에서 발생한 도난은 자동 적발됩니다. 커버리지가 낮으면 손실과 평판 하락이 생깁니다.</div>`;
}

/* ---------- 화장실 · 수유실 · 미화실 ---------- */
function tierDots(n, max = 3) { let s = ''; for (let i = 0; i < max; i++) s += `<i class="dot ${i < n ? 'on' : ''}"></i>`; return s; }
function viewRestrooms() {
  const cur = currentFloorId();
  const blocks = FLOORS.slice().reverse().map((f) => {
    const on = floorUnlocked(f.id);
    const st = restState(f.id);
    const unit = W.restrooms[f.id];
    const isCur = f.id === cur;
    const itemBtn = (id, label, extra = '') => {
      const price = PLACE_ITEMS[id].price;
      return `<button class="place-btn" data-place="${id}" ${!on || !st.open || G.money < (id.startsWith('stall') ? 15000 : price) ? 'disabled' : ''}>${label}${price ? ' · ' + fmt(price) : ''}${extra}</button>`;
    };
    return `<div class="rest-block ${on ? '' : 'locked'} ${isCur ? 'cur' : ''}">
      <div class="rest-head"><b>${f.id} ${f.kr}</b><span>${on ? (st.open ? restSummary(f.id) : '휴무 — 유료 개방 필요') : '층 잠김'}</span>
        ${on && !isCur ? `<button class="mini-btn" data-gotofloor="${f.id}">이동</button>` : ''}</div>
      ${!on ? `<p class="rest-note">태블릿 &gt; 확장에서 ${f.id} 층을 먼저 여세요.</p>` : !st.open ? `<p class="rest-note">개방하면 남/여 변기 1칸 + 세면대 1개씩 영업합니다.</p>
        <button class="place-btn wide" data-restopen="${f.id}" ${G.money < REST_PRICE.open ? 'disabled' : ''}>화장실 유료 개방 · ${fmt(REST_PRICE.open)}</button>` : `
      <div class="rest-cols">
        <div><b>남자 화장실</b><div class="dots">${tierDots(st.men)}<em>${st.men}/3</em></div>${itemBtn('stallMen', '변기+세면대 확장', '')}</div>
        <div><b>여자 화장실</b><div class="dots">${tierDots(st.women)}<em>${st.women}/3</em></div>${itemBtn('stallWomen', '변기+세면대 확장', '')}</div>
      </div>
      <div class="rest-items">
        ${itemBtn('bidet', st.bidetMen && st.bidetWomen ? '비데 설치됨' : '비데 업그레이드')}
        ${itemBtn('dryer', st.dryer ? '핸드드라이기 설치됨' : '핸드드라이기')}
        ${itemBtn('powder', st.powder ? '파우더룸 개방됨' : '파우더룸 (여)')}
        ${itemBtn('nursing', st.nursing ? '수유실 개방됨' : '수유실 (NURSING ROOM)')}
        ${itemBtn('janitor', st.janitor ? '미화실 개방됨' : '청소도구함 (미화실)')}
        ${f.id === '1F' ? itemBtn('extra', G.restrooms['1F'].extra ? '1F 추가 화장실 배치됨' : '1F 추가 화장실 (위치 선택)') : ''}
      </div>
      <p class="rest-note">설치할 위치를 탑뷰에서 직접 고릅니다. 구역 밖·잠긴 칸은 빨간 미리보기로 막힙니다.</p>`}
    </div>`;
  }).join('');
  return `<div class="sec-title">화장실 · 수유실 · 미화실 <span>측면 배치 · 칸별 유료 확장</span></div>
    <div class="plan-hint">남/여 각각 변기 1 + 세면대 1로 시작해 1/3 → 2/3 → 3/3 순서로 확장합니다. 중앙 홀을 가리지 않게 측면에 배치됩니다.</div>
    ${blocks}`;
}
function viewPlace() {
  const cur = currentFloorId();
  const rows = Object.entries(PLACE_ITEMS).map(([id, it]) => `
    <div class="card ${G.money < (id.startsWith('stall') ? 15000 : it.price) ? 'dim' : ''}">
      <div class="card-top"><b>${it.name}</b><span class="badge">${it.price ? fmt(it.price) : '15,000~'}</span></div>
      <p>${it.desc}</p>
      <button data-place="${id}">탑뷰에서 배치</button>
    </div>`).join('');
  return `<div class="sec-title">배치 모드 <span>천장 오픈 3D 탑뷰 · 구역 검증</span></div>
    <div class="plan-hint">현재 층: <b>${cur}</b> · 배치를 누르면 천장이 사라지고 위에서 내려다보는 탑뷰로 전환합니다. 허용 구역은 초록색, 구역 밖이거나 잠긴 2/3·3/3 칸은 빨간색 미리보기로 설치가 막힙니다.</div>
    <div class="cards">${rows}</div>
    <div class="note">화장실 기구는 그 층 화장실 안에서만, 수유실·미화실은 각자 구획 안에서만 설치됩니다. 야외 분수대는 분수 광장 지역에서만 배치할 수 있습니다.</div>`;
}

/* ---------- 2D 도면 ---------- */
function planFloorDef(id) { return FLOOR_BY_ID[id] || FLOOR_BY_ID['1F']; }
const PLAN_FLOOR_ORDER = ['B2', 'B1', '1F', '2F', '3F', '4F', '5F'];

/* 매장 평면도 — 지금 고른 층 하나만 그린다.
   예전에는 1F/2F 두 장뿐이었고, 부스·계산대(AUTO CASHIER)를 층으로 거르지 않아
   1F 도면 위에 전 층 부스와 캐셔 원이 겹쳐 그려졌다. 지금은 선택한 층의
   부스·계산대·직원·손님·화장실·계단/엘리베이터만 그린다. */
function drawPlan(mode) {
  const cv = document.getElementById('planCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const Wd = cv.width = 860, Hd = cv.height = 430;
  ctx.clearRect(0, 0, Wd, Hd);
  const fid = FLOOR_BY_ID[planFloor] ? planFloor : '1F';
  const fdef = FLOOR_BY_ID[fid];
  const layer = fdef.code;
  const unlocked = floorUnlocked(fid);
  // 도면 경계 — 1F만 주차장·광장까지, 2F는 슬래브 끝(1.5m), 나머지는 건물 평면
  const b = fid === '1F' ? { x1: -20.5, x2: 20.5, z1: -15, z2: 27.6 }
    : fid === '2F' ? { x1: -13, x2: 13, z1: -15, z2: 2.5 }
    : fid === 'B1' ? { x1: -18.2, x2: 22.2, z1: -20.6, z2: 21.8 }   // P1: B1 실제 월드 경계(매장 -17.15~17.15 · 동쪽 화장실 블록 ~21.95 · z -19.85~21.15)
    : { x1: -13, x2: 13, z1: -15, z2: 15 };
  const lockedFloor = !unlocked;   // P1: 계약 전 층도 빈 화면 대신 미리보기 도면을 그린다
  const pad = 26;
  const legendH = 40;                       // 범례 띠 — 도면과 겹치지 않게 아래를 비워 둔다
  const planH = Hd - legendH;
  const sc = Math.min((Wd - pad * 2) / (b.x2 - b.x1), (planH - pad * 2) / (b.z2 - b.z1));
  const ox = (Wd - (b.x2 - b.x1) * sc) / 2, oy = (planH - (b.z2 - b.z1) * sc) / 2;
  const X = (x) => ox + (x - b.x1) * sc;
  const Y = (z) => oy + (z - b.z1) * sc;
  const rect = (x1, x2, z1, z2, fill, stroke, label, sub) => {
    const w = Math.max(1, (x2 - x1) * sc), h = Math.max(1, (z2 - z1) * sc);
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(X(x1), Y(z1), w, h); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.6; ctx.strokeRect(X(x1), Y(z1), w, h); }
    if (label && w > 34) {
      // 큰 구역은 이름을 위쪽에 붙여 부스 라벨과 겹치지 않게 한다
      const tall = h > 56;
      const cy = tall ? Y(z1) + 15 : Y((z1 + z2) / 2) + 4;
      ctx.fillStyle = '#f7efdf';
      ctx.font = '600 12px Pretendard, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, X((x1 + x2) / 2), cy);
      if (sub) { ctx.font = '500 9px Pretendard, sans-serif'; ctx.fillStyle = 'rgba(247,239,223,0.65)'; ctx.fillText(sub, X((x1 + x2) / 2), cy + 12); }
      ctx.textAlign = 'left';
    }
  };
  const dot = (x, z, r, fill, stroke) => {
    ctx.beginPath(); ctx.arc(X(x), Y(z), r, 0, 6.2832);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
  };
  const tag = (text, x, z, color, size = 8) => {
    ctx.fillStyle = color; ctx.font = `600 ${size}px Pretendard, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillText(text, X(x), Y(z) + size * 0.35); ctx.textAlign = 'left';
  };
  ctx.fillStyle = '#12100d';
  ctx.fillRect(0, 0, Wd, Hd);
  // 건물 외곽
  ctx.strokeStyle = 'rgba(201,164,92,0.75)';
  ctx.lineWidth = 2;
  const bx1 = fid === '1F' ? b.x1 + 0.4 : fid === 'B1' ? -17.15 : -13;
  const bx2 = fid === '1F' ? b.x2 - 0.4 : fid === 'B1' ? 17.15 : 13;
  ctx.strokeRect(X(bx1), Y(b.z1 + (fid === 'B1' ? 0.75 : 0)), (bx2 - bx1) * sc, (b.z2 - b.z1 - (fid === 'B1' ? 1.2 : 0)) * sc);
  planHits = [];

  // P1: 계약 전(!unlocked) 층 — 예전엔 검은 박스 하나만 그려 '빈 화면'처럼 보였다.
  //   이제 아래 도면 내용(구역·부스·화장실·에스컬레이터)을 잠금 톤으로 그대로 미리 보여주고,
  //   마지막에 반투명 베일·배지를 올려 계약 전임을 표시한다(클릭 구매는 확장 탭의 계약 버튼에서만).

  // ── 구역
  const hallZ2 = fid === '1F' ? 15 : Math.min(b.z2, 15);
  if (fid !== 'B1') rect(-12.6, 12.6, -14, hallZ2, 'rgba(201,164,92,0.07)', 'rgba(201,164,92,0.28)', fdef.id === '1F' ? null : `${fdef.id} ${fdef.kr}`, fdef.en);
  if (fid === '1F') {
    // MGD-006 1F A안 — 구역 표시를 1~4단계 진행도로 표기 (배지 소형: `1F ${_f1u}/4단계`)
    const _f1u = f1UnlockedStage();
    rect(-12.6, -3.4, 1.6, 10, _f1u >= 2 ? 'rgba(201,164,92,0.22)' : 'rgba(201,164,92,0.11)', 'rgba(201,164,92,0.5)', '뷰티 코너', `1F ${Math.min(_f1u, 2)}/2단계 · ${_f1u >= 2 ? '오픈' : '2단계 잠금'}`);
    if (_f1u < 2) planHits.push({ x1: -12.6, x2: -3.4, z1: 1.6, z2: 10, action: 'exp:f1', tip: `1F 2단계 확장 ${fmt(F1_STAGES[1].cost)}` });
    // MGD-006 P1 ROOM-122: 명품관은 3단계(서·중앙 x<7.0)와 4단계(동측 x≥7.0)를 F1_STAGE_SPLIT_X 로 나눠 색·라벨·클릭 핫스팟을 각각 정한다
    const _fxc = F1_STAGE_SPLIT_X, _fopenF = 'rgba(201,164,92,0.22)', _fopenL = 'rgba(201,164,92,0.5)', _flockF = 'rgba(120,60,60,0.28)', _flockL = 'rgba(200,90,90,0.6)';
    if (_f1u >= 4) {
      rect(0.55, 8.3, 1.6, 10, _fopenF, _fopenL, '명품관', 'OPEN');
    } else {
      const _s3open = _f1u >= 3;   // 3단계(서·중앙) 개방 여부 — 4단계(동측)는 _f1u>=4 전까지 잠금
      rect(0.55, _fxc, 1.6, 10, _s3open ? _fopenF : _flockF, _s3open ? _fopenL : _flockL, '명품관', _s3open ? '3단계 오픈' : '클릭해 확장');
      if (!_s3open) planHits.push({ x1: 0.55, x2: _fxc, z1: 1.6, z2: 10, action: 'exp:f1', tip: `1F ${_f1u + 1}단계 확장 ${fmt(F1_STAGES[_f1u].cost)}` });
      rect(_fxc, 8.3, 1.6, 10, _flockF, _flockL);   // 4단계 동측(도면 폭 ≈10px) — 라벨은 아래 잠금 문구로 표시
      if (_s3open) tag('4단계 잠금', (_fxc + 8.3) / 2 + 1.5, 2.6, 'rgba(250,200,190,0.95)', 8);
      planHits.push({ x1: _fxc, x2: 8.3, z1: 1.6, z2: 10, action: 'exp:f1', tip: _s3open ? `1F 4단계 확장 ${fmt(F1_STAGES[3].cost)}` : `1F ${_f1u + 1}단계 확장 ${fmt(F1_STAGES[_f1u].cost)}` });
    }
    rect(-12.6, 12.6, -14, 0, 'rgba(201,164,92,0.10)', 'rgba(201,164,92,0.3)', '아트리움 라운지', 'OPEN');
    rect(-7.1, -4.1, 12.9, 14.8, G.popup ? 'rgba(200,140,180,0.35)' : 'rgba(110,70,90,0.3)', 'rgba(220,160,200,0.6)', '팝업존', G.popup ? G.popup.kor : '계약 가능');
    planHits.push({ x1: -7.1, x2: -4.1, z1: 12.9, z2: 14.8, action: 'tab:decor', tip: '팝업존 계약' });
    rect(-19.4, 19.4, 15.4, 27.2, 'rgba(70,90,110,0.25)', 'rgba(120,160,200,0.55)', '주차장', G.parkingCap + '면');
    for (const bay of activeBays()) {
      ctx.strokeStyle = 'rgba(160,190,220,0.4)';
      ctx.strokeRect(X(bay.x - 1.2), Y(bay.z - 2.1), 2.4 * sc, 4.2 * sc);
    }
    planHits.push({ x1: -19.4, x2: 19.4, z1: 15.4, z2: 27.2, action: 'exp:parking', tip: '주차장 확장' });
  } else if (fid === '2F') {
    rect(-12.6, 12.6, -14, 1.4, 'rgba(201,164,92,0.18)', 'rgba(201,164,92,0.45)', '2F 패션관', '오픈');
    rect(3.5, 7.8, -7.0, -3.2, 'rgba(120,150,180,0.25)', 'rgba(150,190,220,0.4)', '라운지', '');
  } else if (fid === 'B1') {
    // P1: B1 실제 월드 좌표 기준 구역(카운터 북쪽 · 푸드코트 중앙 · 아일랜드 남쪽)
    rect(-16.0, 16.0, -19.4, -13.4, 'rgba(201,164,92,0.16)', 'rgba(201,164,92,0.4)', '식품관 카운터', 'BAKERY · DELI · GROCER · SUSHI · WINE');
    rect(-16.0, 16.0, -13.0, 8.4, 'rgba(120,150,180,0.16)', 'rgba(150,190,220,0.32)', '푸드코트', 'FOOD COURT · 테이블 12세트');
    rect(-16.0, 16.0, 8.6, 20.6, 'rgba(140,180,140,0.14)', 'rgba(160,210,160,0.3)', '신선 · 베이커리 · 음료', 'BAKERY · FRESH MARKET · BEVERAGE');
  } else if (fid === 'B2') {
    const B2_BAYS = [];
    for (let i = 0; i < 8; i++) { B2_BAYS.push([-10.4 + i * 2.9, 3.0, 1]); B2_BAYS.push([-10.4 + i * 2.9, 10.4, -1]); }
    for (const [bx, bz, dir] of B2_BAYS) {
      ctx.strokeStyle = 'rgba(160,190,220,0.45)';
      ctx.strokeRect(X(bx - 1.25), Y(bz - 2.2), 2.5 * sc, 4.4 * sc);
      if (dir > 0) { ctx.fillStyle = 'rgba(90,120,150,0.5)'; ctx.fillRect(X(bx - 0.8), Y(bz - 1.8), 1.6 * sc, 3.6 * sc); }
    }
    rect(-12.6, 12.6, -14, -9.0, 'rgba(70,90,110,0.14)', 'rgba(120,160,200,0.3)', 'B2 주차장', `${B2_BAYS.length}면`);
  } else if (fid === '5F') {
    rect(-12.6, 7.4, -14, -12.0, 'rgba(120,60,80,0.28)', 'rgba(200,120,150,0.45)', '상영관 1·2', 'SCREEN');
    rect(-12.6, 3.0, 5.6, 7.4, 'rgba(201,164,92,0.18)', 'rgba(201,164,92,0.4)', '매표·팝콘', 'TICKET · POPCORN');
  } else if (fid === '4F') {
    rect(-12.6, 12.6, 3.6, 5.8, 'rgba(140,110,170,0.2)', 'rgba(180,150,210,0.4)', '북 카페', '열람석');
  } else if (fid === '3F') {
    rect(-11.0, -3.6, 0.4, 3.2, 'rgba(140,110,90,0.2)', 'rgba(180,150,120,0.4)', '리빙 다이오라마', '소파 · 침실');
  }

  // ── 에스컬레이터·계단 — d37: 좌·우(U P/DOWN) 웰과 그 아래 1F↔B1 방향까지 표기
  for (const S of STAIRS) {
    const zz1 = Math.max(S.z1, b.z1 + 0.4), zz2 = Math.min(S.z2, b.z2 - 0.2);
    if (zz2 - zz1 < 0.2) continue;
    rect(S.x1, S.x2, zz1, zz2, 'rgba(140,140,150,0.28)', 'rgba(200,200,210,0.55)');
    tag(S.isUp ? '▲2F' : '▼2F', (S.x1 + S.x2) / 2, zz1 + 0.6, S.isUp ? 'rgba(185,240,200,0.95)' : 'rgba(250,200,190,0.95)', 7);
  }
  if (layer === 0 || layer === -1) {
    for (const S of B1_STAIRS) {
      const zz1 = Math.max(S.z1, b.z1 + 0.4), zz2 = Math.min(S.z2, b.z2 - 0.2);
      if (zz2 - zz1 < 0.2) continue;
      tag(S.isUp ? '▲B1' : '▼B1', (S.x1 + S.x2) / 2, zz2 - 0.5, S.isUp ? 'rgba(185,240,200,0.95)' : 'rgba(250,200,190,0.95)', 7);
    }
  }
  if (G.transport.elevator) rect(-12.6, -10.5, -3.3, -1.7, 'rgba(120,150,180,0.4)', 'rgba(160,200,230,0.6)', 'E/V', '');

  // ── 화장실
  const rest = W.restrooms && W.restrooms[fid];
  if (rest && rest.x1 !== undefined) {
    rect(rest.x1, rest.x2, rest.z1, rest.z2, 'rgba(120,200,190,0.22)', 'rgba(150,230,220,0.5)', '화장실', 'RESTROOM');
  }

  // ── 계산대 (이 층만)
  for (const reg of G.registers) {
    if (!reg.active) continue;
    const d = reg.def;
    if ((d.floor === undefined ? 0 : d.floor) !== layer) continue;
    const vertical = Math.abs(Math.abs(d.yaw) - Math.PI / 2) < 0.2;
    const rw = (vertical ? d.d : d.w), rd = (vertical ? d.w : d.d);
    rect(d.cx - rw / 2, d.cx + rw / 2, d.cz - rd / 2, d.cz + rd / 2, d.kind === 'self' ? 'rgba(120,220,170,0.5)' : 'rgba(232,201,138,0.55)', 'rgba(255,240,210,0.8)');
    tag(d.kind === 'self' ? 'SELF' : 'CASHIER', d.cx, d.cz, '#201d16', 7);
    if (reg.staff) {
      dot(d.cx, d.cz, 9, null, 'rgba(150,220,170,0.9)');
      tag('AUTO', d.cx, d.cz - 1.4, 'rgba(150,220,170,0.95)', 7);
    }
  }

  // ── 부스 (이 층만)
  for (const bth of W.booths) {
    const bf = bth.floor === undefined ? 0 : bth.floor;
    if (bf !== layer) continue;
    const on = G.brands.has(bth.brand);
    const vert = bth.face === 'E' || bth.face === 'W';
    const w = vert ? bth.d : bth.w;
    const dd = vert ? bth.w : bth.d;
    ctx.fillStyle = on ? 'rgba(232,201,138,0.75)' : 'rgba(90,90,90,0.45)';
    ctx.fillRect(X(bth.x - w / 2), Y(bth.z - dd / 2), w * sc, dd * sc);
    ctx.strokeStyle = on ? 'rgba(255,240,200,0.8)' : 'rgba(180,180,180,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(X(bth.x - w / 2), Y(bth.z - dd / 2), w * sc, dd * sc);
    if (on) {
      tag(BRAND_BY_ID[bth.brand].name.slice(0, 9), bth.x, bth.z, '#241d12', 8);
    } else {
      const zone = BRAND_BY_ID[bth.brand].zone;
      planHits.push({ x1: bth.x - w / 2, x2: bth.x + w / 2, z1: bth.z - dd / 2, z2: bth.z + dd / 2, action: 'brandzone:' + zone, tip: '빈 부스 — 브랜드 입점' });
    }
  }

  // ── 직원 · 손님 (이 층만)
  for (const [bid, v] of Object.entries(G.boothStaff || {})) {
    const a = v && v.actor;
    if (!a || !a.group) continue;
    if ((a.layer === undefined ? 0 : a.layer) !== layer) continue;
    dot(a.group.position.x, a.group.position.z, 2.4, 'rgba(232,201,138,0.95)');
  }
  for (const st of Object.values(G.staff || {})) {
    if (!st || !st.group) continue;
    if ((st.layer === undefined ? 0 : st.layer) !== layer) continue;
    if (st.role !== 'stocker') continue;
    dot(st.group.position.x, st.group.position.z, 2.8, 'rgba(255,255,255,0.95)');
  }
  for (const c of G.customers) {
    if (!c.alive) continue;
    if ((c.layer === undefined ? 0 : c.layer) !== layer) continue;
    dot(c.pos.x, c.pos.z, 1.9, c.vip ? 'rgba(230,180,90,0.95)' : 'rgba(120,190,255,0.9)');
  }

  // ── 실시간 알림 · 품절 마커
  if (G.trouble && !G.trouble.resolved && G.trouble.customer) {
    const c = G.trouble.customer;
    if ((c.layer === undefined ? 0 : c.layer) === layer) {
      const px = X(c.pos.x), py = Y(c.pos.z);
      ctx.save();
      ctx.beginPath(); ctx.arc(px, py, 11 + Math.sin(G.time * 6) * 2, 0, 6.2832);
      ctx.fillStyle = 'rgba(200,50,40,0.85)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,200,0.95)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Pretendard, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('!', px, py + 5);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffb4a8'; ctx.font = '600 10px Pretendard, sans-serif';
      ctx.fillText('진상 손님', px + 14, py + 4);
      ctx.restore();
    }
  }
  if (G.secEvent && !G.secEvent.done && G.secEvent.c && G.secEvent.state !== 'approach') {
    const c = G.secEvent.c;
    if ((c.layer === undefined ? 0 : c.layer) === layer) {
      const px = X(c.pos.x), py = Y(c.pos.z);
      ctx.save();
      ctx.beginPath(); ctx.arc(px, py, 10 + Math.sin(G.time * 6) * 2, 0, 6.2832);
      ctx.fillStyle = 'rgba(255,70,50,0.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,230,210,0.95)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px Pretendard, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', px, py + 4); ctx.textAlign = 'left';
      ctx.fillStyle = '#ffb4a8'; ctx.font = '600 10px Pretendard, sans-serif'; ctx.fillText('도난 시도', px + 13, py + 4);
      ctx.restore();
    }
  }
  const soldOut = W.shelves.filter((sh) => sh.active && sh.everStocked && ((sh.floor === undefined ? 0 : sh.floor) === layer) && sh.items.length === 0);
  for (const sh of soldOut.slice(0, 14)) {
    const sp = sh.slots[0];
    if (!sp) continue;
    dot(sp.x, sp.z, 4, 'rgba(240,200,120,0.9)');
  }

  // P1: 계약 전 미리보기 — 내용 위에 옅은 베일 + 상단 배지(계약 전 · 계약 가격)
  if (lockedFloor) {
    planHits = [];   // 계약 전 층은 지도 클릭으로 계약하지 않는다(확장 탭의 계약 버튼에서만 결제)
    const px1 = X(bx1), py1 = Y(b.z1), pw = (bx2 - bx1) * sc, ph = (b.z2 - b.z1) * sc;
    ctx.fillStyle = 'rgba(10,9,7,0.28)';
    ctx.fillRect(px1, py1, pw, ph);
    const exp = Object.values(EXPANSIONS).find((e) => e.floor === fid) || null;
    const badge = `${fid} · 계약 전 미리보기${exp ? ' · 계약 ' + fmt(exp.price) : ''}`;
    ctx.font = '700 13px Pretendard, sans-serif';
    const bw = ctx.measureText(badge).width + 26;
    ctx.fillStyle = 'rgba(18,16,12,0.9)'; ctx.strokeStyle = 'rgba(201,164,92,0.75)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(px1 + 10, py1 + 10, bw, 28, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f0d79f'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(badge, px1 + 23, py1 + 24);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(247,239,223,0.72)'; ctx.font = '500 11px Pretendard, sans-serif';
    ctx.fillText(`${fid} ${fdef.kr} — 아직 계약하지 않은 층입니다. 태블릿 > 확장의 [${exp ? exp.label : fdef.kr}] 버튼으로 계약하세요`, 16, planH - 8);
  }

  // 범례 — 아래 띠에 두 줄로 나눠 그리고 도면 영역을 침범하지 않는다
  ctx.strokeStyle = 'rgba(201,164,92,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(14, planH + 6); ctx.lineTo(Wd - 14, planH + 6); ctx.stroke();
  ctx.font = '500 10px Pretendard, sans-serif';
  ctx.fillStyle = 'rgba(247,239,223,0.62)';
  ctx.fillText('금색 오픈 부스 · 회색 빈 부스 · 초록 셀프 계산대 · AUTO 자동 운영', 16, planH + 20);
  ctx.fillStyle = 'rgba(247,239,223,0.5)';
  ctx.fillText('● 직원   ● 손님 (VIP 금색)   ● 노랑 품절   ! 빨강 진상 손님', 16, planH + 33);
  planMeta = { b, sc, ox, oy, floor: layer, fid };
}
function planClick(e) {
  const cv = e.target;
  const r = cv.getBoundingClientRect();
  const x = (e.clientX - r.left) * (cv.width / r.width);
  const y = (e.clientY - r.top) * (cv.height / r.height);
  const m = planMeta;
  if (!m) return;
  const wx = m.b.x1 + (x - m.ox) / m.sc;
  const wz = m.b.z1 + (y - m.oy) / m.sc;
  const hit = planHits.find((h) => wx >= h.x1 && wx <= h.x2 && wz >= h.z1 && wz <= h.z2);
  if (!hit) return;
  if (hit.action.startsWith('exp:')) {
    const id = hit.action.slice(4);
    if (id === 'parking') {
      const next = G.parkingCap >= 12 ? null : (G.parkingCap >= 8 ? 'parking3' : 'parking2');
      if (next) buyExpansion(next); else toast('주차장은 이미 최대입니다');
    } else buyExpansion(id);
    renderTablet();
  } else if (hit.action.startsWith('brandzone:')) {
    tabletTab = 'brand';
    renderTablet();
    toast('브랜드를 선택해 입점 계약하세요');
  } else if (hit.action.startsWith('tab:')) {
    tabletTab = hit.action.slice(4);
    renderTablet();
  }
}
function bindTabBody() {
  document.querySelectorAll('[data-sechire]').forEach((b) => b.addEventListener('click', () => {
    const lv = Number(b.dataset.sechire);
    const price = lv === 1 ? 45000 : 80000;
    if (G.money < price) { toast('잔고가 부족합니다', 'warn'); return; }
    spendCash('security_hire', price, `보안요원 Lv.${lv}`); G.security = lv;
    toast('보안요원을 고용했습니다 — 진상 손님 발생 시 자동 출동');
    updateHUD(true); renderTablet();
  }));
  document.querySelectorAll('[data-secfire]').forEach((b) => b.addEventListener('click', () => { fireSecurity(); renderTablet(); }));
  document.querySelectorAll('[data-firestaff]').forEach((b) => b.addEventListener('click', () => { fireStaff(b.dataset.firestaff); renderTablet(); }));
  document.querySelectorAll('[data-firebooth]').forEach((b) => b.addEventListener('click', () => { fireBoothStaff(b.dataset.firebooth); renderTablet(); }));
  document.querySelectorAll('[data-promo]').forEach((b) => b.addEventListener('click', () => buyPromo(Number(b.dataset.promo))));
  document.querySelectorAll('[data-promostop]').forEach((b) => b.addEventListener('click', () => stopPromo()));
  const body = $('tabBody');
  body.querySelectorAll('button[data-relief]').forEach((b) => b.addEventListener('click', () => { if (grantRelief()) renderTablet(); }));
  body.querySelectorAll('button[data-order]').forEach((b) => b.addEventListener('click', () => { orderBox(b.dataset.order); renderTablet(); }));
  body.querySelectorAll('button[data-obrand]').forEach((b) => b.addEventListener('click', () => { orderBrandId = b.dataset.obrand; renderTablet(); }));
  body.querySelectorAll('button[data-orderall]').forEach((b) => b.addEventListener('click', () => { orderBrandAll(b.dataset.orderall); renderTablet(); }));
  body.querySelectorAll('button[data-unifygo]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.unifygo;
    const sel = body.querySelector(`select[data-unify="${id}"]`);
    const sh = W.shelves.find((x) => x.id === id);
    unifyShelf(sh, sel && sel.value);
    renderTablet();
  }));
  document.querySelectorAll('[data-mseason]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); setMasterSeason(b.dataset.mseason); }));
  body.querySelectorAll('button[data-pminus]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.pminus; setPrice(id, priceOf(id) - 100); renderTablet(); }));
  body.querySelectorAll('button[data-pplus]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.pplus; setPrice(id, priceOf(id) + 100); renderTablet(); }));
  body.querySelectorAll('input[data-pinput]').forEach((inp) => {
    const apply = () => { setPrice(inp.dataset.pinput, Number(inp.value) || BY_ID[inp.dataset.pinput].price); renderTablet(); };
    inp.addEventListener('change', apply);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } });
  });
  body.querySelectorAll('button[data-exp]').forEach((b) => b.addEventListener('click', () => { buyExpansion(b.dataset.exp); renderTablet(); }));
  body.querySelectorAll('button[data-brand]').forEach((b) => b.addEventListener('click', () => { admitBrand(b.dataset.brand); renderTablet(); }));
  body.querySelectorAll('button[data-staff]').forEach((b) => b.addEventListener('click', () => {
    const [role, g] = b.dataset.staff.split(':');
    hireStaff(role, Number(g));
    renderTablet();
  }));
  body.querySelectorAll('button[data-booth]').forEach((b) => b.addEventListener('click', () => {
    const [bid, g] = b.dataset.booth.split(':');
    hireBoothStaff(bid, Number(g));
    renderTablet();
  }));
  body.querySelectorAll('button[data-theme]').forEach((b) => b.addEventListener('click', () => {
    applyTheme(b.dataset.theme);
    renderTablet();
    toast('매장 테마를 바꿨습니다');
    markSave();
  }));
  body.querySelectorAll('button[data-decor]').forEach((b) => b.addEventListener('click', () => { buyDecor(b.dataset.decor); renderTablet(); }));
  body.querySelectorAll('button[data-cctv]').forEach((b) => b.addEventListener('click', () => { buyCCTV(b.dataset.cctv); renderTablet(); }));
  const bc = body.querySelector('button[data-cctvbuy]');
  if (bc) bc.addEventListener('click', () => { buyCCTV('free'); renderTablet(); });
  const bp = body.querySelector('button[data-cctvplace]');
  if (bp) bp.addEventListener('click', () => { startFreePlace('cctv'); });
  body.querySelectorAll('button[data-pickup]').forEach((b) => b.addEventListener('click', () => {
    const rec = G.cctvUnits[Number(b.dataset.pickup)];
    if (rec) { removeFreeItem(rec); renderTablet(); toast('CCTV 회수 — 설치 모드에서 다시 달 수 있습니다', 'info'); }
  }));
  body.querySelectorAll('button[data-free]').forEach((b) => b.addEventListener('click', () => { startFreePlace(b.dataset.free); }));
  body.querySelectorAll('button[data-brandstyle]').forEach((b) => b.addEventListener('click', () => {
    const [boothId, palId] = b.dataset.brandstyle.split(':');
    const pal = [['ivory', '#efe6d6', '#e6dcc6', '#ffe8c8'], ['blush', '#f0d8d4', '#e8c2bd', '#ffc9d4'], ['sage', '#dde6d8', '#c3d0bc', '#cfeed6'], ['walnut', '#6a4c34', '#4e3a28', '#ffd9a0'], ['charcoal', '#3c3a36', '#2a2824', '#d8c8a8'], ['ink', '#33415a', '#232c3e', '#bcd4ff']]
      .find((x) => x[0] === palId);
    if (!pal) return;
    const st = { panel: pal[1], base: pal[2], tint: pal[3] };
    G.brandStyle[boothId] = st;
    W.applyBrandStyle(boothId, st);
    markSave(); renderTablet();
    toast('브랜드 스타일을 바꿨습니다');
  }));
  body.querySelectorAll('button[data-popup]').forEach((b) => b.addEventListener('click', () => { contractPopup(b.dataset.popup); renderTablet(); }));
  body.querySelectorAll('button[data-gotofloor]').forEach((b) => b.addEventListener('click', () => { closeTablet(); gotoFloor(b.dataset.gotofloor); }));
  body.querySelectorAll('button[data-restopen]').forEach((b) => b.addEventListener('click', () => { buyRestroomOpen(b.dataset.restopen); renderTablet(); }));
  body.querySelectorAll('button[data-place]').forEach((b) => b.addEventListener('click', () => { startPlacement(b.dataset.place); }));
  const cv = document.getElementById('planCanvas');
  if (cv) cv.addEventListener('click', planClick);
  body.querySelectorAll('button[data-planfloor]').forEach((b) => b.addEventListener('click', () => { planFloor = b.dataset.planfloor; renderTablet(); }));
}
function viewPlan(mode) {
  const fid = FLOOR_BY_ID[planFloor] ? planFloor : '1F';
  const fdef = FLOOR_BY_ID[fid];
  const btns = PLAN_FLOOR_ORDER.map((id) => {
    const f = FLOOR_BY_ID[id];
    const on = floorUnlocked(id);
    return `<button data-planfloor="${id}" class="${planFloor === id ? 'on' : ''}${on ? '' : ' locked'}">${id}</button>`;
  }).join('');
  return `<div class="plan-head">
      <div class="plan-title">매장 평면도 <span>${fid} · ${fdef.kr}</span></div>
      <div class="plan-floors">${btns}</div>
    </div>
    <canvas id="planCanvas" width="860" height="430"></canvas>`;
}
let planFloor = '1F';
let planHits = [];
let planMeta = null;

/* ================= 시작 / 하루 ================= */
function clearAllStock() {
  for (const sh of W.shelves) sh.clearItems();
  for (const b of W.booths) {
    for (const box of [...b.rack.boxes]) {
      b.group.remove(box.group);
      W.interactables = W.interactables.filter((o) => o !== box.mesh);
    }
    b.rack.boxes = [];
  }
  G.boxes = [];
  G.holding = null;
  G.fillTasks = [];
  if (typeof heldBox !== 'undefined' && heldBox) heldBox.visible = false;
}
function startGame(resume) {
  if (G.phase !== 'title') return;
  audio.init();
  G.phase = 'play';
  G.saveBlocked = false; G.saveMetaBlocked = false; G.saveRefused = false; G.saveRefuseReason = null; G.saveConfirmBlocked = false; G.lastSaveResult = null; renderSaveBlockedUI();   // MGD-006 안 B(+P1-1·R3): 세션 내 잔여 저장 실패·거부·차단 플래그 리셋
  player.yaw = 0; player.pitch = -0.02;
  // P0 추가발견 D: 마스터 세이브 키 선택 오류 수정 — 이어하기(readSave) 전에 MASTER 를 먼저 확정한다
  const typedName = $('storeNameInput').value;
  MASTER = WANT_MASTER || isMasterName(typedName);
  if (resume) {
    const d = readSave();
    if (d && applySave(d)) {
      $('startScreen').classList.add('hidden');
      $('hud').classList.remove('hidden');
      requestLock();
      syncFloor2Gate();
      updateHUD(true);
      toast(`저장된 매장을 불러왔습니다 — DAY ${G.day} · ${G.phase === 'modal' ? '저장된 결산을 확인하세요' : '<b>O</b>로 영업 오픈'}`);
      return;
    }
  }
  G.saveName = MASTER ? 'master · 확인용' : (typedName || '1호점 플레이').slice(0, 18);
  setStoreName('MAISON LUMIÈRE');
  applyRegion(G.region);
  // Phase A: 일반 새 게임은 1F 기본 부스 진열대·창고가 모두 0에서 시작 — 첫 발주는 시작 자금 50,000원으로 가능
  if (!MASTER) { clearAllStock(); G.guideOrder = true; player.crouch = false; player.eyeCur = 1.63; }
  G.floors = { '1F': true, '2F': false, '3F': false, '4F': false, '5F': false, 'B1': false, 'B2': false };
  // P0 추가발견 B: B1 잠금 상태와 zones.food 일치 — 새 게임 일반 모드에서는 B1 계약 전 food 구역을 활성화하지 않는다
  G.zones.floor3 = G.zones.floor4 = G.zones.floor5 = G.zones.b1 = false;
  if (!MASTER) G.zones.food = false;
  // MGD-006 1F A안: 새 게임 일반 모드는 1단계(55.45㎡·0원)부터 시작, 마스터 확인 모드는 4단계 전체 개방
  G.f1Stage = MASTER ? 4 : 1; G.f1Legacy = null; G.f1LastTx = null;
  if (MASTER) {
    // 확인 모드에서는 세이브 상태와 무관하게 전 층·전 구역을 열어 둔다
    for (const k of Object.keys(G.floors)) G.floors[k] = true;
    G.zones.floor2 = G.zones.floor3 = G.zones.floor4 = G.zones.floor5 = true;
    G.zones.b1 = G.zones.b2 = true;
    G.zones.starter = G.zones.food = true;
    G.transport.elevator = true;
    G.money = Math.max(G.money, 50000000);
    G.pt = Math.max(G.pt, 999);
  }
  f1DeriveZones();   // G.zones.fashion = 1F 4단계 완료 여부(파생)
  G.restrooms = {};
  G.seasonForce = null;   // d21: 새 게임은 날짜 기준 계절부터 (마스터 모드에서 버튼으로 전환)
  // Phase C — 새 게임은 타임세일·VIP 보상·특별 장식 해금을 빈 상태로 시작
  G.sale = { active: false, until: 0, usedDay: 0 };
  if (W.setSaleMode) W.setSaleMode(false);
  G.unlocked = new Set();
  G.rewards = {};
  G.vipDone = 0; G.vipSeq = 0;
  G.lastPay = null;
  resetOpenRun();
  clearFreeItems();
  restState('1F');
  syncRestroom('1F');
  player.floor = 0;
  player.pos.set(0, 0, 18.2);
  W.setFloorView(0);
  syncTower();
  renderFloorRail();
  applySeason(true);
  $('startScreen').classList.add('hidden');
  $('hud').classList.remove('hidden');
  requestLock();
  // 시계는 10:00에 멈춰 있고(O를 눌러야 흐른다) 손님도 그때부터 입장한다
  G.open = false;
  G.closing = false; G.lastCall = false; G.lastCallEmpty = false;
  G.dayElapsed = 0;
  G.quest = newDayQuest(1, null);
  f1ApplyWorld({ animate: false });   // 1F 가림막·단계 가구·콜라이더를 시작 단계에 맞춘다
  syncFloor2Gate();
  if (MASTER) { for (const k of Object.keys(G.floors)) G.floors[k] = true; }
  syncTower();
  prepareOpenRunForDay();      // 🏃 첫날(또는 마스터) 오픈런 예고 — 정문 앞 대기줄
  updateHUD(true);
  if (MASTER) { applyMasterState(); return; }
  toast('빈 매장 — <b>Tab</b> 태블릿에서 첫 상품을 발주해 진열대에 채워 보세요', 'info');
}

/* ================= 마스터 확인 모드 상태 만들기 =================
   전 층·전 구역·전 브랜드·전 부스 캐셔·진열까지 한 번에 해금한다.
   구역/층은 buyExpansion 을 그대로 태워 가벽·조명·내비·층 레일이 실제 플레이와 같은 상태가 된다. */
function applyMasterState() {
  G.money = 50000000;
  G.pt = 999;
  G.rating = 5;
  // 1) 전 구역·전 층 (의존 순서대로)
  for (const id of MASTER_EXPANSIONS) {
    if (!hasExpansion(id)) buyExpansion(id);
  }
  // 2) 전 브랜드 입점 — 구역·별점·PT 조건은 이미 충족
  for (const b of BRANDS) {
    if (G.brands.has(b.id)) continue;
    G.pt = Math.max(G.pt, b.pt);
    admitBrand(b.id);
  }
  // 3) 전 진열대 기본 상품 진열
  for (const sh of W.shelves) {
    if (!sh.active) continue;
    let guard = 0;
    while (sh.items.length < sh.max && guard++ < 40) {
      if (!sh.addItem(true, sh.slotPid.find((x) => x) || sh.tier)) break;
    }
  }
  // 4) 부스 창고 박스(상품 종류당 1상자, 랙 자리 한도 내)
  for (const b of W.booths) {
    if (!b.group.visible || !b.rack) continue;
    const pids = [...new Set((b.shelves || []).flatMap((s) => (s.slotPid || []).filter(Boolean)))];
    for (const pid of pids) {
      if (b.rack.boxes.some((x) => x.productId === pid)) continue;
      if (b.rack.boxes.length >= b.rack.slots.length) break;
      addBoxToBooth(b, pid);
    }
  }
  // 5) 전 부스 캐셔(베테랑) + 진열 직원(베테랑)
  for (const reg of G.registers) {
    if (!reg.active || !reg.def.boothId) continue;
    hireBoothStaff(reg.def.boothId, 3, true);
  }
  hireStaff('stocker', 3);
  // 6) 자금·평판·별점은 해금 과정의 지출과 무관하게 고정
  G.money = 50000000;
  G.pt = 999;
  G.rating = 5;
  // 7) 세이브 상태와 무관하게 전 층·전 구역 강제 해금(잠금 표시가 남지 않게)
  for (const k of Object.keys(G.floors)) G.floors[k] = true;
  G.zones.starter = G.zones.fashion = G.zones.food = true;
  G.zones.floor2 = G.zones.floor3 = G.zones.floor4 = G.zones.floor5 = true;
  G.zones.b1 = G.zones.b2 = true;
  G.transport.elevator = true;
  rebuildNav();
  renderFloorRail();
  syncFloor2Gate();
  // 8) d21: 보안요원 만렙(Lv.2) + 전 CCTV 스팟 100% 가동 → HUD 보안 100%
  G.security = 2;
  for (const spot of CCTV_SPOTS) {
    if (!G.cctv.has(spot.id)) G.cctv.add(spot.id);
    W.installCCTV(spot.id);
  }
  // 9) d21: 전 층 화장실 자동 개방 (1F·2F·3F·4F·5F·B1 — B2 주차장은 화장실 없음)
  for (const fid of ['1F', '2F', '3F', '4F', '5F', 'B1']) {
    const st = restState(fid);
    st.open = true;
    st.men = Math.max(st.men || 0, 1);
    st.women = Math.max(st.women || 0, 1);
    syncRestroom(fid);
  }
  // 10) d21: 계절 전환 버튼(봄 기준) 표시 + 조명
  //   newGame 에서 구역을 미리 켜 둔 탓에 buyExpansion 의 조명 토글이 건너뛰어져 1F 패션관·2F 조명이 꺼져 있었다
  for (const z of ['starter', 'fashion', 'food']) W.setZoneLights(z, true);
  W.setFloor2Lights(true);
  if (!G.seasonForce) G.seasonForce = 'spring';
  applySeason(true);
  updateHUD(true);
  pushAlert('ok', '마스터 확인 모드 — 전 층·전 브랜드·전 캐셔 해금', 14);
  toast('<b>마스터 확인 모드</b> — 전 층·전 브랜드 해금 · 일반 세이브는 건드리지 않습니다', 'ok');
}
/* ================= '오늘의 백화점' — 일일 퀘스트 =================
   · 실패 페널티 없음. 달성하면 명성도(별점)·평판 PT + 현금 소폭 보너스.
   · 영업 마감 정산에서 내일 목표 후보 3개 중 1개를 고른다. */
const QUEST_SETS = {
  regular: {
    title: '단골 만들기', icon: '🛍',
    goals: [
      { key: 'served', metric: 'dayServed', label: '손님 6명 응대', target: 6, money: 5000, pt: 1 },
      { key: 'gift', metric: 'dayGift', label: '선물 포장 2건', target: 2, money: 5000, pt: 1 },
    ],
  },
  sales: {
    title: '매출 스퍼트', icon: '📈',
    goals: [
      { key: 'sales', metric: 'daySales', label: '오늘 매출 ₩80,000', target: 80000, money: 7000, pt: 1 },
      { key: 'gift', metric: 'dayGift', label: '선물 포장 1건', target: 1, money: 4000, pt: 1 },
    ],
  },
  service: {
    title: '서비스의 달인', icon: '✨',
    goals: [
      { key: 'pt', metric: 'dayPt', label: '평판 2PT 쌓기', target: 2, money: 6000, pt: 1 },
      { key: 'served', metric: 'dayServed', label: '손님 5명 응대', target: 5, money: 4000, pt: 1 },
    ],
  },
  safety: {
    title: '안전 경영', icon: '🛡',
    goals: [
      { key: 'caught', metric: 'dayCaught', label: '좀도둑 1명 적발', target: 1, money: 8000, pt: 1 },
      { key: 'sales', metric: 'daySales', label: '오늘 매출 ₩60,000', target: 60000, money: 5000, pt: 1 },
    ],
  },
  vip: {
    title: 'VIP 데이', icon: '👑',
    goals: [
      { key: 'vip', metric: 'dayVipPay', label: 'VIP 매출 ₩50,000', target: 50000, money: 8000, pt: 1 },
      { key: 'served', metric: 'dayServed', label: '손님 4명 응대', target: 4, money: 4000, pt: 1 },
    ],
  },
};
const QUEST_IDS = Object.keys(QUEST_SETS);
const questClone = (set) => ({ ...set, goals: set.goals.map((g) => ({ ...g, done: false })) });
function recommendQuestSet(day) { return QUEST_IDS[(Math.max(1, day) - 1) % QUEST_IDS.length]; }
function newDayQuest(day, setId) {
  const id = QUEST_SETS[setId] ? setId : recommendQuestSet(day);
  return { day, setId: id, goals: QUEST_SETS[id].goals.map((g) => ({ ...g, done: false })), claimed: false, next: null };
}
function questMetric(name) {
  const st = G.stats || {};
  return Number(st[name] || 0);
}
function questAward(force) {
  const q = G.quest;
  if (!q || q.claimed) return false;
  let money = 0, pt = 0;
  for (const g of q.goals) if (g.done) { money += g.money || 0; pt += g.pt || 0; }
  if (force) for (const g of q.goals) if (!g.done) { g.done = true; money += g.money || 0; pt += g.pt || 0; }
  if (money) gainCash('reward_quest', money, '오늘의 목표 달성 보너스', { other: true });
  G.pt += pt;
  G.stats.dayPt = (G.stats.dayPt || 0) + pt;
  G.rating = Math.min(5, +((G.rating || 4) + 0.05).toFixed(2));
  q.claimed = true;
  try { renderQuestCard(); } catch (e) {}   // P1: 완료 즉시 카드 숨김
  pushAlert('ok', `오늘의 목표 달성! +${fmt(money)} · 명성 ★${G.rating.toFixed(1)}`, 12);
  toast(`<b>오늘의 백화점 목표 달성</b> — 보너스 ${fmt(money)} · 평판 +${pt}PT · 명성도 상승`, 'ok');
  audio.register && audio.register();
  updateHUD(true);
  markSave();
  return true;
}
function checkQuest() {
  const q = G.quest;
  if (!q || q.claimed) { renderQuestCard(); return; }
  let newly = null;
  for (const g of q.goals) {
    if (g.done) continue;
    if (questMetric(g.metric) >= g.target) { g.done = true; newly = g; }
  }
  if (newly) {
    const all = q.goals.every((g) => g.done);
    if (!all) {
      toast(`오늘의 목표 진행 — <b>${newly.label}</b> 달성`, 'ok');
      pushAlert('ok', `오늘의 목표 달성 · ${newly.label}`, 8);
    }
    renderQuestCard();
  }
  if (q.goals.every((g) => g.done)) questAward(false);
  else renderQuestCard();
}
function questLineHtml(g) {
  const v = Math.min(g.target, questMetric(g.metric));
  const pct = Math.max(0, Math.min(100, Math.round((v / g.target) * 100)));
  return `<div class="q-row ${g.done ? 'done' : ''}">
    <span class="q-chk">${g.done ? '✓' : '○'}</span>
    <span class="q-label">${g.label}</span>
    <span class="q-num">${fmtK(v)}/${fmtK(g.target)}</span>
    <span class="q-bar"><i style="width:${pct}%"></i></span>
  </div>`;
}
function fmtK(n) {
  n = Math.round(Number(n) || 0);
  if (n >= 10000) return (n / 10000).toFixed(n % 10000 === 0 ? 0 : 1) + '만';
  return String(n);
}
function renderQuestCard() {
  const card = $('questCard');
  if (!card) return;
  const q = G.quest;
  // P1: 완료(claimed)된 퀘스트 안내는 HUD에 남기지 않는다 — 보상 토스트/알림으로만 알리고 카드는 숨긴다
  if (!q || G.phase === 'title' || q.claimed) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  const set = QUEST_SETS[q.setId] || QUEST_SETS.regular;
  const doneN = q.goals.filter((g) => g.done).length;
  card.classList.toggle('cleared', !!q.claimed);
  card.title = q.goals.map((g) => `${g.done ? '✓' : '○'} ${g.label} ${fmtK(Math.min(g.target, questMetric(g.metric)))}/${fmtK(g.target)}`).join('\n');
  card.innerHTML = `<div class="q-head"><b>${set.icon} 오늘의 백화점</b><em>${q.claimed ? '완료' : `${doneN}/${q.goals.length}`}</em></div>
    ${q.goals.map(questLineHtml).join('')}
    ${q.claimed ? '<div class="q-foot">달성 보너스 지급 완료 · 내일도 화이팅!</div>' : ''}`;
}
function renderQuestPick() {
  const box = $('mQuest');
  if (!box) return;
  const q = G.quest || newDayQuest(G.day, null);
  const todayId = q.setId;
  const cand = [];
  for (let i = 0; i < 3; i++) {
    const id = QUEST_IDS[(QUEST_IDS.indexOf(todayId) + i) % QUEST_IDS.length];
    if (!cand.includes(id)) cand.push(id);
  }
  const sel = q.next || cand[0];
  box.innerHTML = `<div class="qp-head"><b>내일의 목표</b><span>3개 중 1개를 고르세요 · 실패 페널티 없음</span></div>
    <div class="qp-list">${cand.map((id) => {
      const st = QUEST_SETS[id];
      return `<button class="qp-card ${id === sel ? 'on' : ''}" data-questpick="${id}">
        <b>${st.icon} ${st.title}</b>
        <span>${st.goals.map((g) => g.label).join(' · ')}</span>
        <em>달성 보너스 ${fmt(st.goals.reduce((n, g) => n + (g.money || 0), 0))} · 평판 +${st.goals.reduce((n, g) => n + (g.pt || 0), 0)}PT</em>
      </button>`;
    }).join('')}</div>
    <div class="qp-note">선택하지 않으면 추천 목표로 진행됩니다.</div>`;
  box.querySelectorAll('[data-questpick]').forEach((b) => b.addEventListener('click', () => {
    G.quest.next = b.dataset.questpick;
    renderQuestPick();
    saveGame(false);
    toast('내일의 목표를 선택했습니다', 'info');
  }));
}

function endDay() {
  // P0-05: 같은 날 마감 반복 실행 금지 — 인건비·팝업·순위 보너스 중복 처리 방지
  if (G.dayClosed === G.day) { return; }
  G.dayClosed = G.day;
  if (G._closeTimer) { clearTimeout(G._closeTimer); G._closeTimer = 0; }
  G.closing = false; G.closeWallAt = 0;
  G.lastCall = false; G.lastCallEmpty = false;
  if (G.sale.active) setSale(false, true);   // 마감 정산 전 타임세일 종료(간판 원복)
  finishOpenRun(true);                      // 🏃 마감 정산 전 오픈런 상태·배너 정리
  G.guideOrder = false;                      // P2: 첫 날 마감 시 튜토리얼 발주 힌트 해제
  const wages = Math.round((boothWages() + (G.staff.stocker ? STAFF_SPEC.stocker[G.staff.stocker.grade - 1].wage : 0)) * diff().wage);
  const popFee = G.popup ? Math.round(G.popup.daily) : 0;
  const orderSpend = G.stats.daySpend || 0;
  // P0 R2: 발생 인건비(dayWagesDue)와 실지급액(dayWages) 분리 — 잔고 부족 시 차액은 dayWagesUnpaid
  const actualWages = Math.min(Math.max(0, G.money), wages);
  let wagesPaid = 0;
  if (actualWages > 0) {
    ensureInv();
    const _wApplied = Econ.applyCash(G, 'wages', -actualWages, '인건비', `wages-d${G.day}`);
    wagesPaid = _wApplied < 0 ? -_wApplied : 0;
  }
  statsAdd('dayWagesDue', wages); statsAdd('wagesDue', wages);
  statsAdd('dayWages', wagesPaid);
  statsAdd('dayWagesUnpaid', Math.max(0, wages - wagesPaid));
  if (G.popup) {
    gainCash('popup_fee', popFee, `${G.popup.kor} 일 수수료`, { txId: `popup_fee-d${G.day}` });
    G.pt += 1;
  }
  statsAdd('dayPopFee', popFee);
  G.stats.dayPt += G.popup ? 1 : 0;
  // 팝업 만료
  if (G.popup && G.day >= G.popup.untilDay) {
    toast(`<b>${G.popup.kor}</b> 계약 종료`);
    G.popup = null;
    W.setPopupOpen(false);
    syncPopupZone();
    rebuildNav();
  }
  G.phase = 'modal';
  if (document.pointerLockElement) document.exitPointerLock();
  // ── 지역 백화점 순위
  const ranked = regionRanking();
  const myRank = ranked.findIndex((r) => r.me) + 1;
  const prevRank = G.lastRank || myRank;
  let bonus = null;
  if (myRank < prevRank) {
    const ups = prevRank - myRank;
    const money = ups * 15000;
    gainCash('reward_rank', money, `순위 상승 보너스 ${ups}위`, { other: true });
    G.pt += ups * 2;
    G.stats.dayPt += ups * 2;
    bonus = { ups, money };
  }
  G.lastRank = myRank;
  // ── 리뷰 요약 (오늘 것)
  const todayReviews = G.reviews.filter((r) => r.day === G.day);
  const best = todayReviews.slice().sort((a, b) => b.stars - a.stars)[0];
  const worst = todayReviews.slice().sort((a, b) => a.stars - b.stars)[0];
  const praise = best && best.stars >= 4 ? `“${best.text}”` : '';
  const complain = worst && worst.stars <= 3 ? `“${worst.text}”` : '';
  // 도난 손실(건수·금액) — 영수증에 항목으로 명시해 순이익·잔고 흐름이 한눈에 맞도록
  const stolenLoss = G.stats.dayStolenLoss || 0;
  const stolenCount = (G.stats.dayStolen || 0) + (G.stats.dayShoplift || 0);
  // 실제 영업 시간 — 조기 마감이면 그 시각을 그대로 표시 (예: 10:00–13:45)
  const closeTime = clockHHMM(hourNow());
  const breakdown = dayReceiptBreakdown(G.stats.daySales);
  const profit = Econ.dayProfitSummary(G);
  const summary = { sales: G.stats.daySales, served: G.stats.dayServed, pt: G.stats.dayPt, wages, popFee, orderSpend, praise, complain,
    stolen: stolenCount, stolenLoss, openTime: '10:00', closeTime, breakdown, profit,
    wagesDue: G.stats.dayWagesDue != null ? G.stats.dayWagesDue : wages, wagesPaid: G.stats.dayWages || 0, wagesUnpaid: G.stats.dayWagesUnpaid || 0,
    payCount: G.stats.dayPayCount || 0, itemQty: G.stats.dayItemQty || 0, servedCustomers: G.stats.dayServedCustomers || 0,
    autoCount: G.stats.dayAutoCount || 0, autoAmount: G.stats.dayAutoAmount || 0,
    cogs: G.stats.dayCogs || 0, cogsBasis: 'standard', inventoryLoss: G.stats.dayInventoryLoss || 0, cashLoss: G.stats.dayCashLoss || 0, otherIncome: G.stats.dayOtherIncome || 0 };
  $('mDay').textContent = G.day;
  const rc = $('mReceipt');
  if (rc) rc.innerHTML = dayReceiptHtml(summary);
  const rk = $('mRank');
  if (rk) rk.innerHTML = rankRowsHtml(ranked, myRank, bonus);
  let comment = '차분한 하루였습니다.';
  if (G.stats.daySales > 400000) comment = '매출이 크게 올랐습니다. 브랜드 구성이 좋습니다.';
  else if (G.stats.daySales > 120000) comment = '안정적인 하루. 빈 진열대를 채우면 더 팔립니다.';
  else if (stolenCount > 0) comment = '도난이 있었습니다. CCTV로 사각지대를 줄여보세요.';
  const cEl = $('mComment');
  if (cEl) cEl.textContent = bonus ? `${comment} · 순위 ${prevRank}위 → ${myRank}위 (보너스 ${fmt(bonus.money)})` : `${comment} · 지역 ${myRank}위`;
  purgeCustomers();
  renderQuestPick();
  $('dayModal').classList.remove('hidden');
  audio.register();
  G.open = false;
  G.closing = false; G.lastCall = false; G.lastCallEmpty = false;
  clearFloor();
  G.lastDaySummary = summary;
  saveGame(false);
}
function purgeCustomers() {
  for (const c of [...G.customers]) { returnBasket(c, 'purge'); c.alive = false; if (c.group) scene.remove(c.group); }
  G.customers = [];
  if (G.secEvent) { if (G.secEvent.marker) { try { scene.remove(G.secEvent.marker.group); } catch (e) {} } G.secEvent.done = true; G.secEvent = null; }
  clearTroubleState();   // P1-1: 진상 칩·상태가 다음 날로 넘어가지 않게 마감·정리 시 함께 비운다
}
/** 마감 모달에서 바로 다음 날 준비 — 태블릿 발주 탭까지 한 번에 연다(중복 클릭 잠금) */
let orderNowBusy = 0;
function orderNowFromModal() {
  const now = performance.now();
  if (now < orderNowBusy) return false;          // 중복 클릭 잠금
  if (G.phase !== 'modal') return false;
  orderNowBusy = now + 700;
  const btn = $('orderNowBtn');
  if (btn) { btn.classList.add('busy'); btn.disabled = true; }
  const saved = nextDay();
  if (G.phase === 'modal') { orderNowBusy = 0; if (btn) { btn.classList.remove('busy'); btn.disabled = false; } return false; }   // P1-4: 저장 실패로 전환이 보류되면 발주 탭을 열지 않는다(재시도 즉시 가능)
  openTablet('order');
  if (btn) { btn.classList.remove('busy'); btn.disabled = false; }
  if (saved !== true) return false;   // P1-3(R3): nextDay() 반환은 === true 일 때만 성공 — false·undefined·null·truthy 비-boolean 은 모두 실패로 보고 성공 안내를 하지 않는다(MASTER 성공은 true)
  // P1-4b(ROOM-103 제안): 전환 후 저장 실패(meta_storage 등) 시 nextDay 경고 토스트만 남기고 성공 반환·성공 안내를 하지 않는다
  toast('다음 날 준비 — <b>발주</b> 탭에서 재고를 채우세요', 'info');
  return true;
}
function nextDay() {
  // P1-4: 저장 성공 전 진행 보류 — 다음 날로 넘어가기 전에 저장 가능 여부를 먼저 확인한다.
  //   일반 모드에서 저장이 실패하면 day·통계를 건드리지 않고 결산 모달을 그대로 둬 다시 시도할 수 있다(진행 유실 0).
  if (!MASTER && saveGame(false) !== true) {
    toast('저장하지 못해 다음 날로 넘어가지 못했습니다 — 브라우저 저장 공간을 확인한 뒤 다시 시도해 주세요 (결산은 그대로 유지됩니다)', 'warn');
    return false;
  }
  purgeCustomers();
  const nextQuest = (G.quest && G.quest.next) || null;
  G.day += 1;
  G.dayElapsed = 0;
  G.quest = newDayQuest(G.day, nextQuest);
  G.sale.active = false;
  G.sale.until = 0;
  G.sale.usedDay = 0;
  if (W.setSaleMode) W.setSaleMode(false);
  // P0-02: 일간 판매 통계 전부 초기화 (신설 분리 집계 포함)
  Econ.resetDailyStats(G.stats);
  G.dayClosed = 0;
  ensureInv();
  // P0 R2/R3: txSeen / returned 정리 — 워터마크 이하 구간만 삭제, 활성 거래·미결제 uid 보호, 초과분은 예외 보존
  try { if (typeof Econ.pruneEconomyMaps === 'function') G.lastMapPrune = Econ.pruneEconomyMaps(G); } catch (e) { console.warn(e); }
  G.inv.dayCashIn = 0; G.inv.dayCashOut = 0; G.inv.dayStartMoney = G.money;
  G.secCool = 45; G.lostCool = 60; G.vipCool = 80; G.photoCool = 26;
  rollWholesale(G.day);
  const beforeSeason = G.season;
  applySeason(true);
  G.phase = 'play';
  $('dayModal').classList.add('hidden');
  G.open = false;
  G.closing = false; G.lastCall = false; G.lastCallEmpty = false;
  G.nextCarAt = G.time + 2;
  prepareOpenRunForDay();      // 🏃 새 날 오픈런 예정이면 준비 시간에 대기줄·예고 배너
  updateHUD(true);
  requestLock();
  // 파산 막힘 방지 — 하루 시작 잔고가 최소 발주 금액보다 적으면 긴급 운영 지원금 지급
  if (G.money < cheapestBoxPrice()) {
    grantRelief(true);
    toast(`🆘 잔고가 최소 발주 금액보다 적어 긴급 운영 지원금 <b>${fmt(RELIEF_AMOUNT)}</b>을 지급했습니다`, 'ok');
  }
  const info = seasonInfo(G.day);
  if (G.season !== beforeSeason) toast(`${info.icon} <b>${info.kr}</b>이 시작됐습니다 — 시즌 상품 수요 +42%`, 'ok');
  else toast(`DAY ${G.day} 준비 중 — <b>Tab</b>으로 준비하고 <b>O</b>로 영업 오픈`);
  const saved = saveGame(false);   // P1-1: day+1·dayClosed 0·phase play 확정 후 즉시 저장 — 저장 전 새로고침 시 DAY 롤백 방지(마스터 모드는 saveGame 내부에서 자동 skip)
  if (!MASTER && saved !== true) { toast(`DAY ${G.day} 진행을 저장하지 못했습니다 — <b>K</b> 또는 [저장]으로 다시 시도해 주세요 (저장 전 새로고침하면 이전 결산으로 돌아갑니다)`, 'warn'); return false; }
  return true;   // P1-3: 모든 return 경로를 boolean 으로 통일 — MASTER 는 자동 저장 skip(saveGame=false)이 정상이므로 전환 성공(true)
}

/* ================= 영업 오픈 / 마감 ================= */
function clearFloor() {
  for (const c of [...G.customers]) { returnBasket(c, 'clearFloor'); c.alive = false; scene.remove(c.group); }
  G.customers = [];
  if (G.secEvent) { if (G.secEvent.marker) { try { scene.remove(G.secEvent.marker.group); } catch (e) {} } G.secEvent.done = true; G.secEvent = null; }
  clearTroubleState();   // P1-1: 마감·타이틀 복귀 시 진상 칩·상태 정리
  if (G.vipShopper) { G.vipShopper.done = true; G.vipShopper = null; renderVipCard(); }
  for (const rec of [...G.lostItems]) { scene.remove(rec.group); scene.remove(rec.target); W.interactables = W.interactables.filter((o) => o !== rec.target); }
  G.lostItems = [];
  for (const reg of G.registers) {
    returnBelt(reg, 'clearFloor');
    for (const b of reg.items) {
      scene.remove(b.group);
      beltMeshes = beltMeshes.filter((x) => x !== b.group);
    }
    reg.items = []; reg.customer = null; reg.q = []; reg.wrap = false; reg.autoMode = null;
    refreshPOS(reg);
  }
  for (const car of [...G.cars]) {
    if (car.collider) car.collider.active = false;
    scene.remove(car.group);
  }
  G.cars = [];
  rebuildNav();
  G.nextCarAt = G.time + 2;
  resetOpenRun(false);        // 🏃 마감·타이틀 복귀 — 오픈런 상태·배너 깨끗이 비움
}
function openStore() {
  if (G.phase !== 'play' && G.phase !== 'tablet') return;
  if (G.lastCall) { toast('오늘 영업 시간이 끝났습니다 — <b>[영업 마감]</b> 버튼으로 결산하세요', 'info'); return; }
  if (G.open) { toast('이미 영업 중입니다', 'info'); return; }
  if (!confirmSaveBlocked('영업 오픈')) return;   // MGD-006 안 B: 저장 실패 중 소프트 확인
  G.open = true; G.closing = false; G.lastCall = false; G.lastCallEmpty = false;
  if (G.sale.active) setSale(false, true);
  G.sale.until = 0;
  G.nextCarAt = G.time + 1.4;
  audio.door();
  // 🏃 오픈런 대기줄이 있으면 영업 오픈 순간 한꺼번에 매장으로 돌진시킨다
  if (G.openRun && G.openRun.state === 'standby') startOpenRunRush();
  else toast('영업 오픈 — 손님이 입장합니다');
  updateHUD(true);
  if (!markSaveNow() && !MASTER) toast('영업 오픈 상태를 저장하지 못했습니다 — <b>K</b> 또는 [저장]으로 다시 시도해 주세요', 'warn');   // P1-7b(ROOM-103 제안): 저장 실패를 정상 오픈으로 오인하지 않게 경고
}
function closeStore() {
  if (G.phase !== 'play' && G.phase !== 'tablet') return;
  if (!G.open && !G.closing && !G.lastCall) { toast('이미 마감했습니다 — O로 영업을 시작하세요', 'info'); return; }
  if (G.closing) { endDay(); return; }
  if (G.lastCall) { G.lastCall = false; G.lastCallEmpty = false; }
  G.open = false;
  if (G.sale.active) setSale(false, true);
  // 매장에 남은 손님은 쇼핑을 끝내고 전부 밖으로 나가게 한다
  for (const c of [...G.customers]) {
    if (!c.alive) continue;
    c.trouble = null;
    // 계산대에 서 있던 손님은 벨트·주문을 정리하고 나간다
    const reg = c.reg;
    if (reg && reg.customer === c) {
      returnBelt(reg, 'close');
      for (const b of reg.items) { scene.remove(b.group); beltMeshes = beltMeshes.filter((x) => x !== b.group); }
      reg.items = []; reg.customer = null; reg.wrap = false; reg.autoMode = null;
      refreshPOS(reg);
      advanceQueues(); layoutQueue(reg);
    }
    for (const r2 of G.registers) if (r2.q && r2.q.includes(c)) r2.q = r2.q.filter((x) => x !== c);
    c.reg = null;
    c.state = 'leave';
    c.path = []; c.moving = false; c.onArrive = null;
    if (!c.done) { c.done = true; returnBasket(c, 'close'); c.basket = []; }
    // 마감 후 퇴장은 3.5배속 — 정산 모달이 오래 뜨지 않도록
    c.speed = Math.min(6, Math.max(0.92, c.speed || 1) * 3.5);
    leaveStore(c);
  }
  // 🏃 영업 마감 시 오픈런 이벤트도 바로 종료 (남은 오픈런 손님은 일반 퇴장 흐름으로)
  if (G.openRun && G.openRun.state === 'rush') finishOpenRun(false);
  if (!G.customers.length) { endDay(); return; }
  G.closing = true;
  G.closeDeadline = G.time + 3.6;
  G.closeWallAt = performance.now() + 3900;   // 저프레임(게임 시간 감속)에서도 실제 4.6초 안에 강제 정산
  // 프레임이 아주 느린 기기에서도 실제 시간 기준으로 확실히 정산 모달이 뜨도록 타이머 안전장치
  if (G._closeTimer) clearTimeout(G._closeTimer);
  G._closeTimer = setTimeout(() => {
    G._closeTimer = 0;
    if (G.closing && G.phase === 'play' && !G.lastCall) { G.closing = false; G.lastCall = false; G.lastCallEmpty = false; G.closeWallAt = 0; endDay(); }
  }, 4000);
  toast('영업 마감 — 남은 손님 계산을 마치고 정산합니다');
  updateHUD(true);
  markSave();
}

/* ================= 🏃 오픈런 이벤트 =================
   · 영업 오픈 전 준비 시간에 '오픈런 예고' 배너 + 정문 밖 광장에 대기 손님 5~8명이 줄을 선다.
   · O / [영업 오픈] 순간 "🔥 OPEN RUN! 오픈런 시작!" 알림과 함께 한꺼번에 입장해 인기/한정 매대로 돌진.
   · 오픈런 손님: 구매 +1~2개 · 인기/한정(PREMIUM·LIMIT·BEST·HIT·NEW·SEASON·GIFT·₩30,000+) 매대 선호 ·
     계산 완료 시 평판 +1~2 PT + 오픈런 보너스 매출(결제액 10%, 최소 ₩1,000).
   · 발생 조건: 1일차 · 홀수 날 · 고급도 ★2+ · 평판 5+ · 명성 4.3+ · 마스터 모드(항상) · R키(준비 시간 소환).
   · 상태(G.openRun.state): idle → standby(대기줄) → rush(돌진·진행, 40초) → done. 마감·새 날·불러오기 때 초기화. */
const OPENRUN_BONUS_RATE = 0.10;        // 오픈런 보너스 매출 10% (최소 ₩1,000)
const OPENRUN_RUSH_TIME = 40;          // 오픈 순간부터 오픈런 진행 시간(초)
const OPENRUN_RUSH_GRACE = 10;         // P2: 종료 직전 계산 중·대기 중인 오픈런 손님 응대 유예(초) — 이후 보너스 누적 중단
const OPENRUN_HOT_BADGES = ['LIMIT', 'PREMIUM', 'BEST', 'HIT', 'NEW', 'SEASON', 'WINTER', 'GIFT'];
const OPENRUN_SHOUT = ['오픈런!!', '드디어 열었다!', '한정판 간다!!', '빨리 가야 돼!'];
const OPENRUN_BROWSE = ['드디어 찾았다!', '이거야 이거!', '하나 더 담자!', '빨리빨리!'];
const OPENRUN_WAIT = ['10시 오픈이래요', '한정판 남아 있으려나', '줄 좀 서 볼게요', '오늘 놓치면 안 돼…'];

function freshOpenRun() {
  return { state: 'idle', day: 0, count: 0, waiting: [], startedAt: 0, t: 0, until: 0, served: 0, bonusPt: 0, bonusSales: 0, left: 0, forced: false };
}
G.openRun = freshOpenRun();

/* 오늘 오픈런이 열리는 날인가 — 확정 조건을 한 곳에 모읍니다(UI·QA 공용) */
function openRunScheduledToday() {
  if (MASTER) return true;                                           // 마스터 확인 모드 — 항상
  if (G.openRun && G.openRun.forced && G.openRun.day === G.day) return true;   // R키 소환
  if (G.day === 1) return true;                                      // 새 게임 첫날
  if (G.day % 2 === 1) return true;                                  // 홀수 날마다
  if (prestigeLevel() >= 2) return true;                             // 고급도 ★2 이상 — 매일
  if ((G.rep || 0) >= 5) return true;                                // 전날 평판 5 이상
  if ((G.rating || 0) >= 4.3) return true;                           // 명성 4.3 이상
  return false;
}
/* 매대 인기·한정 점수 — 뱃지(한정·프리미엄·베스트 등) 4점, 고가(₩30,000+) 3점, 일반 1점 */
function openRunHotScore(s) {
  if (!s || !s.active || !s.items || !s.items.length) return 0;
  let best = 0;
  for (const m of s.items) {
    const p = BY_ID[m.userData.pid];
    if (!p) continue;
    let sc = 1;
    const tag = p.badge ? String(p.badge).toUpperCase() : '';
    if (OPENRUN_HOT_BADGES.includes(tag)) sc = 4;
    if (p.price >= 30000) sc = Math.max(sc, 3);
    best = Math.max(best, sc);
  }
  return best;
}
/* 정문(유리문 z 20.25) 바로 앞 광장 — 4명씩 두 줄 */
function openRunQueueSlot(i) {
  const xs = [-2.4, -0.8, 0.8, 2.4];
  const col = i % 4, row = Math.floor(i / 4);
  return { x: xs[col], z: L.floor.z2 + 1.25 + row * 1.05 };
}
function updateOpenRunBanner() {
  const el = $('openRunBanner');
  if (!el) return;
  const o = G.openRun;
  if (!o || G.phase === 'title' || (o.state !== 'standby' && o.state !== 'rush')) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const b = el.querySelector('b'), sp = el.querySelector('span');
  if (o.state === 'standby') {
    el.classList.remove('rush');
    if (b) b.textContent = '🏃 OPEN RUN 예고';
    if (sp) sp.textContent = `영업 오픈 10:00 · 정문 앞 오픈런 대기 ${o.count}명`;
  } else {
    el.classList.add('rush');
    if (b) b.textContent = '🔥 OPEN RUN! 오픈런 시작!';
    if (sp) sp.textContent = `대기 ${o.count}명 입장 · 한정·프리미엄 매대로 돌진! · 응대 ${o.served}/${o.count}`;
  }
}
/* 오픈런 상태·대기줄 정리 — removeWaiting=false 는 층/손님 청소 직후(clearFloor 등)에서 안전하게 상태만 비울 때 */
function resetOpenRun(removeWaiting = true) {
  const o = G.openRun;
  if (o && o.waiting && o.waiting.length) {
    for (const c of o.waiting) {
      if (!c) continue;
      c.openRunner = false; c.rush = false;
      if (removeWaiting && c.alive) {
        c.alive = false;
        if (c.group) scene.remove(c.group);
        G.customers = G.customers.filter((x) => x !== c);
      }
    }
  }
  if (Array.isArray(G.customers)) for (const c of G.customers) { if (c.openRunner) { c.openRunner = false; c.rush = false; } }
  G.openRun = freshOpenRun();
  updateOpenRunBanner();
}
/* 정문 앞 대기줄 소환 + '오픈런 예고' 배너 */
function beginOpenRunStandby(forced = false) {
  const o = G.openRun;
  if (!o || o.state !== 'idle' || G.phase === 'title') return false;
  if (G.open || G.closing || G.lastCall) return false;
  const base = 5 + Math.floor(Math.random() * 4);       // 5~8명
  const cap = custCap();
  const n = Math.max(1, Math.min(base, cap));
  o.state = 'standby'; o.day = G.day; o.count = n; o.forced = !!forced; o.waiting = [];
  for (let i = 0; i < n; i++) {
    const c = new Customer(GAME, { openRunner: true });
    let sp = openRunQueueSlot(i);
    if (!nav.pointFree(0, sp.x, sp.z, 0.3)) {
      const nf = nav.nearestFree(0, sp.x, sp.z);
      if (nf) sp = { x: nav.cx(nf.i), z: nav.cz(nf.j) };
    }
    c.group.position.set(sp.x, 0, sp.z);
    c.group.rotation.y = Math.PI;
    c.layer = 0;
    c.state = 'openrunWait';
    c.speed *= 1.06;
    G.customers.push(c);
    o.waiting.push(c);
  }
  pushAlert('ok', `🏃 오픈런 예고 — 영업 오픈(10:00) 때 정문 앞 ${n}명이 한꺼번에 입장합니다`, 16);
  toast(`<b>🏃 오픈런 예고</b> — 정문 밖 광장에 ${n}명이 줄을 서 있습니다. <b>O</b> 영업 오픈 순간 한꺼번에 들어옵니다!`, 'ok');
  updateOpenRunBanner();
  updateHUD(true);
  return true;
}
function prepareOpenRunForDay() {
  resetOpenRun();
  if (!openRunScheduledToday()) return false;
  return beginOpenRunStandby(false);
}
/* 영업 오픈 순간 — 대기줄 전원 돌진 입장 */
function startOpenRunRush() {
  const o = G.openRun;
  if (!o || o.state !== 'standby') return false;
  o.state = 'rush';
  o.startedAt = G.time;
  o.t = 0;
  o.until = +(G.time + OPENRUN_RUSH_TIME).toFixed(2);
  const list = o.waiting.filter((c) => c && c.alive);
  o.left = list.length;
  for (const c of list) {
    c.openRunner = true;
    c.rush = true;
    c.state = 'enter';
    if (Math.random() < 0.5) c.bubble(R(OPENRUN_SHOUT), 2.2);
    enterStore(c);      // → planShopping → (openRunner) planOpenRun → 인기/한정 매대로
  }
  o.waiting = [];
  toast(`<b>🔥 OPEN RUN! 오픈런 시작!</b> — 정문 앞 대기 손님 ${list.length}명이 한꺼번에 입장합니다`, 'ok');
  popupText('🔥 OPEN RUN!', 'money');
  pushAlert('ok', `🔥 오픈런 시작 — 대기 손님 ${list.length}명 입장 · 한정·프리미엄 매대로!`, 12);
  audio.register && audio.register();
  updateOpenRunBanner();
  updateHUD(true);
  markSave();
  return true;
}
/* 오픈런 손님이 달려갈 매대 — 1F(층 코드 0)만 · 80% 확률로 인기/한정 매대, 나머지는 1F 일반 매대.
   (B1 은 floor -1 이라 maxFloor:0 필터로는 걸러지지 않음 → 층 코드를 정확히 0 으로 고정한다) */
function pickOpenRunShelf(c, exclude) {
  const all = unlockedShelfPool({ fromLayer: c ? c.layer : null }).filter((s) => s !== exclude && (s.floor ?? 0) === 0);
  if (!all.length) return null;
  const hot = all.filter((s) => openRunHotScore(s) >= 3);
  if (hot.length && Math.random() < 0.8) return hot[Math.floor(Math.random() * hot.length)];
  return all[Math.floor(Math.random() * all.length)];
}
function planOpenRun(c) {
  if (!c.alive || c._leaving) return;
  if (G.phase !== 'play' && G.phase !== 'tablet') { leaveStore(c); return; }   // P1: 태블릿 열람 중에도 계속
  const shelf = pickOpenRunShelf(c, null);
  if (!shelf) return goCheckout(c);
  browse(c, shelf, () => {
    if (!c.alive || c._leaving) return;
    if (Math.random() < 0.5) {
      const s2 = pickOpenRunShelf(c, shelf);
      if (s2) return browse(c, s2, () => goCheckout(c), { fast: true });
    }
    goCheckout(c);
  }, { fast: true });
}
function updateOpenRun(dt) {
  const o = G.openRun;
  if (!o || o.state === 'idle' || o.state === 'done') return;
  if (o.state === 'standby') {
    // 저사양 전환 등으로 동시 손님 상한이 줄면 대기줄도 상한 안으로 맞춘다
    while (o.waiting.length > custCap()) {
      const c = o.waiting.pop();
      if (c && c.alive) { c.alive = false; if (c.group) scene.remove(c.group); G.customers = G.customers.filter((x) => x !== c); }
    }
    if (G.phase === 'play' && G.open && !G.closing) { startOpenRunRush(); return; }
    if (o.waiting.length && Math.random() < dt * 0.45) {
      const w = o.waiting[Math.floor(Math.random() * o.waiting.length)];
      if (w && w.alive && !w.moving && !w.sprite) w.bubble(R(OPENRUN_WAIT), 2.4);
    }
    return;
  }
  if (o.state === 'rush') {
    o.t = +(G.time - o.startedAt).toFixed(2);
    o.left = G.customers.filter((c) => c.alive && c.openRunner && !c.openRunPaid).length;
    // P2: 40초 시점에 아직 계산 중·대기 중인 오픈런 손님은 최대 10초 더 응대하고 종료한다(그 뒤 보너스 누적 없음)
    if (o.left === 0 || o.t > OPENRUN_RUSH_TIME + OPENRUN_RUSH_GRACE) finishOpenRun(false);
  }
}
function finishOpenRun(quiet = false) {
  const o = G.openRun;
  if (!o || o.state === 'done' || o.state === 'idle') return;
  const wasRush = o.state === 'rush';
  o.state = 'done'; o.until = 0; o.left = 0;
  // P2: 종료 시점 이후 미결제 오픈런 손님이 보너스·응대 수를 더 누적하지 않도록 자격을 확정한다.
  //   (종료 알림의 응대/보너스 = 이후 정산 영수증의 최종값)
  for (const c of G.customers) if (c.alive && c.openRunner) {
    c.rush = false;
    if (!c.openRunPaid) {
      c.openRunner = false;
      if (c.openRunSprite) { c.group.remove(c.openRunSprite); if (c.openRunSprite.material) c.openRunSprite.material.dispose(); c.openRunSprite = null; }
    }
  }
  if (wasRush && !quiet) pushAlert('ok', `오픈런 종료 — 응대 ${o.served}/${o.count}명 · 평판 +${o.bonusPt} PT · 보너스 ${fmt(o.bonusSales)}`, 10);
  updateOpenRunBanner();
  updateHUD(true);
}
/* R키·QA — 준비 시간에 오픈런 예고를 바로 소환 (오늘 오픈런 예정이 없어도) */
function forceOpenRun() {
  if (G.phase !== 'play' && G.phase !== 'tablet') return false;
  if (G.open || G.closing || G.lastCall) { toast('영업 중에는 오픈런을 새로 예고할 수 없습니다', 'info'); return false; }
  const o = G.openRun;
  if (o && o.state === 'standby') { toast('이미 오픈런 대기줄이 서 있습니다', 'info'); return false; }
  resetOpenRun();
  return beginOpenRunStandby(true);
}

/* ================= 🕵️ CCTV 사각지대 좀도둑 · 분실물 ================= */
G.secEvent = null;
G.secCool = 42;
G.lostItems = [];
G.lostCool = 55;
G.stats.dayShoplift = 0;

function cctvCovers(x, z, floor) {
  const f = floor === undefined ? 0 : floor;
  for (const u of (G.cctvUnits || [])) {
    if ((u.floor === undefined ? 0 : u.floor) !== f) continue;
    if (Math.hypot(u.x - x, u.z - z) <= 9.5) return true;
  }
  return false;
}
function zoneCctvCovers(zone) { return !!(zone && cctvZones().has(zone)); }
function theftShelves() {
  return W.shelves.filter((s) => s.active && s.items.length >= 2 && (s.floor === undefined ? 0 : s.floor) === 0 && s.group && s.group.visible);
}
/* P1: 도난 시도 위치 마커 — 대상 진열대 앞 바닥에 붉은 링·빛기둥·! 스프라이트(사각지대 도난 시도가 발생하면 표시) */
function makeTheftMarker(shelf) {
  const g = new THREE.Group();
  const sx = shelf.stand ? shelf.stand.x : (shelf.slots && shelf.slots[0] ? shelf.slots[0].x : 0);
  const sz = shelf.stand ? shelf.stand.z : (shelf.slots && shelf.slots[0] ? shelf.slots[0].z : 0);
  g.position.set(sx, 0.02, sz);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.42, 2.3, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xff5a44, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.position.y = 1.17; g.add(beam);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: warnTex(), color: 0xff6a5a, transparent: true, opacity: 0.95, depthWrite: false }));
  spr.scale.set(0.62, 0.62, 1); spr.position.y = 2.45; g.add(spr);
  g.visible = false;
  scene.add(g);
  return { group: g, ring, beam, spr, x: sx, z: sz, floor: shelf.floor ?? 0 };
}
function spawnShoplifter() {
  if (G.secEvent) return null;
  const pool = theftShelves();
  if (!pool.length) return null;
  const shelf = pool[Math.floor(Math.random() * pool.length)];
  const c = new Customer(GAME, { shady: true });
  c.group.position.set(-2.2 + Math.random() * 4.4, 0, 14.2);
  c.layer = 0;
  c.state = 'walk';
  c.speed = 0.92;
  c.shady = true;
  G.customers.push(c);
  enterStore(c);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: warnTex(), transparent: true, depthWrite: false, color: 0xffb4a0 }));
  spr.scale.set(0.5, 0.5, 1);
  spr.position.set(0, 2.1, 0);
  c.group.add(spr);
  c.warnSprite2 = spr;
  const _sf = shelf.floor !== undefined ? shelf.floor : 0;
  const covered = cctvCovers(shelf.stand.x, shelf.stand.z, _sf) || zoneCctvCovers(shelf.zone);
  const ev = { c, shelf, covered, state: 'approach', t: 0, done: false, value: 0, taken: [], marker: makeTheftMarker(shelf) };
  G.secEvent = ev;
  // 경로 실패 시 goTo 가 도착 콜백을 부르지 않는다(오류 수정 MGD-009) — 이벤트가 멈추지 않게 상태를 진행시킨다
  const okApproach = c.goTo(shelf.stand.x, shelf.stand.z, 0, () => {
    if (!ev.done) { ev.state = covered ? 'auto' : 'alert'; ev.t = 0; }
  });
  if (!okApproach) { ev.state = covered ? 'auto' : 'alert'; ev.t = 0; }
  pushAlert('trouble', '수상한 손님 — 매대에서 물건을 살피고 있어요', 10);
  return ev;
}
function finishShopliftEvent(msg, kind) {
  const ev = G.secEvent;
  if (!ev) return;
  ev.done = true;
  if (ev.marker) { try { scene.remove(ev.marker.group); } catch (e) {} ev.marker = null; }
  const c = ev.c;
  if (c && c.alive) {
    if (c.warnSprite2) { c.group.remove(c.warnSprite2); c.warnSprite2 = null; }
    c.state = 'leave';
    later(1.0, () => leaveStore(c));
  }
  later(2.5, () => { if (G.secEvent === ev) G.secEvent = null; });
  if (msg) pushAlert(kind || 'ok', msg, 10);
}
/* 좀도둑이 집어 간 상품 반환 — batch(ev.taken) 를 앞에서부터 1건씩 처리하고 성공 항목만 즉시 1회 제거한다.
   FB-012-FIX-01(공용 호출자 원자성): 원장/물리 반환이 실패하면 실패 항목(=매대 추가 롤백)과 남은 항목을
   ev.taken 에 그대로 보존하고 예외를 전파한다 — 재시도 시 이미 성공한 항목 재반환 0·무손실·무중복. */
function returnShopliftTaken(ev, reason) {
  if (!ev || !ev.taken || !ev.taken.length) return 0;
  let n = 0;
  while (ev.taken.length) {
    const pid = ev.taken[0];
    if (!BY_ID[pid]) { Econ.overflowAdd(G, pid, 1); n++; ev.taken.shift(); continue; }
    const sh = ev.shelf;
    let shelfAdded = false;
    try {
      if (sh && sh.active && sh.accepts(pid) && sh.addItem(false, pid)) {
        shelfAdded = true;
        Econ.logMove(G, { pid, qty: 1, from: reason, to: 'shelf:' + sh.id });
      } else {
        returnUnits(pid, 1, reason, sh ? sh.boothId : null);
      }
    } catch (e) {
      if (shelfAdded) {
        try {
          if (typeof sh.takeItem === 'function') sh.takeItem(pid);
          else if (Array.isArray(sh.items) && sh.items.length) {
            const m = sh.items[sh.items.length - 1];
            sh.items.pop();
            if (m && m.userData && m.userData.slotIndex != null && Array.isArray(sh.slotPid)) sh.slotPid[m.userData.slotIndex] = null;
            if (sh.group && sh.group.remove) sh.group.remove(m);
          }
        } catch (e2) { console.warn(e2); }
      }
      throw e;
    }
    ev.taken.shift();   // 성공 항목만 1회 제거 — 실패 항목·나머지는 ev.taken 에 그대로 보존
    n++;
  }
  return n;
}
function catchShoplifter(by) {
  const ev = G.secEvent;
  if (!ev || ev.done) return;
  const bonus = by === 'cctv' ? 4000 : 2500;      // 기존 적발 포상 금액 유지
  gainCash('reward_caught', bonus, by === 'cctv' ? 'CCTV 적발 포상' : '좀도둑 제지 포상', { other: true });
  G.pt += by === 'cctv' ? 2 : 3;
  G.stats.dayPt += by === 'cctv' ? 2 : 3;
  statsAdd('caught', 1); statsAdd('dayCaught', 1);
  G.stats.dayShoplift = (G.stats.dayShoplift || 0) + 1;
  G.rep = Math.min(10, G.rep + (by === 'cctv' ? 0.12 : 0.25));
  G.rating = Math.min(5, G.rating + 0.04);
  // P0-07: 적발된 좀도둑이 실제로 집은 상품(ev.taken)은 재고로 반환한다
  const returned = returnShopliftTaken(ev, 'shoplift_caught');
  ev.value = 0;
  const label = by === 'cctv' ? 'CCTV 자동 적발' : by === 'security' ? '보안요원 제지' : '직접 제지';
  popupText('보안 포상 +' + fmt(bonus), 'money');
  if (ev.c && ev.c.alive) ev.c.bubble(by === 'cctv' ? '카메라가…!' : '죄송합니다…', 2.4);
  audio.error && audio.error();
  finishShopliftEvent(`${label} — 좀도둑을 막았습니다 (포상 ${fmt(bonus)} · +${by === 'cctv' ? 2 : 3} PT)`, 'ok');
  toast(`<b>${label}</b> — 도난 방지 성공! 포상 ${fmt(bonus)}`, 'ok');
}
function shopliftSucceed() {
  const ev = G.secEvent;
  if (!ev || ev.done) return;
  // P0-07 / 추가발견 C: 손실 금액은 실제로 사라진 상품(ev.taken) 수량·단가(1배)에서만 산정
  const taken = ev.taken || [];
  if (!taken.length) {
    // 실제로 집어 간 상품이 없으면 손실 0 — 도난 성공 처리하지 않는다
    finishShopliftEvent('수상한 손님이 아무것도 가져가지 못하고 나갔습니다', 'ok');
    return;
  }
  const val = taken.reduce((n, pid) => n + priceOf(pid), 0);
  const cost = taken.reduce((n, pid) => n + ((BY_ID[pid] && BY_ID[pid].cost) || 0), 0);
  ev.value = val;
  statsAdd('stolen', 1); statsAdd('dayStolen', 1);
  statsAdd('dayStolenItems', taken.length); statsAdd('stolenItems', taken.length);
  statsAdd('stolenLoss', val); statsAdd('dayStolenLoss', val);                 // 판매가 기준 참고
  statsAdd('dayInventoryLoss', cost); statsAdd('inventoryLoss', cost);          // 재고 손실(원가 기준)
  // 실제 현금 도난이 아니므로 현금 차감 금지 (P0-07) — 현금 손실 통계 0 유지
  G.rep = Math.max(0, G.rep - 0.2);
  G.rating = Math.max(1, G.rating - 0.06);
  Econ.logTx(G, { id: Econ.nextTxId(G, 'shoplift'), type: 'shoplift_lost', qty: taken.length, pids: taken.slice(), value: val, cost, cashLoss: 0 });
  finishShopliftEvent(`사각지대 도난 — ${taken.length}개 · ${fmt(val)} 재고 손실 (CCTV를 설치해 막으세요)`, 'bad');
  toast(`사각지대에서 도난 — <b>${taken.length}개 · ${fmt(val)}</b> 재고 손실`, 'warn');
}
function updateSecurityEvents(dt) {
  const ev = G.secEvent;
  if (ev && !ev.done) {
    ev.t += dt;
    if (ev.state === 'approach' && ev.t > 48) {
      // 매대에 닿지 못하고 시간 초과 — 실제로 집은 상품이 없으므로 손실 없이 종료 (추가발견 C: ₩0 도난 처리 방지)
      finishShopliftEvent('수상한 손님이 매대에 닿지 못하고 나갔습니다', 'ok');
    }
    if (!ev.done && ev.state === 'auto') {
      if (ev.marker) { ev.marker.group.visible = true; }
      // CCTV 커버리지 — 진열대에 손대는 순간 자동 경보 (아직 상품을 집기 전이라 반환할 재고 없음)
      if (ev.t > 0.9) {
        const cand = ev.shelf.items.slice(0, 2).map((m) => m.userData.pid);
        ev.value = cand.reduce((n, pid) => n + priceOf(pid), 0);
        catchShoplifter('cctv');
      }
    } else if (!ev.done && ev.state === 'alert') {
      // 사각지대 — 알림이 뜨고 13초 안에 제지해야 한다
      const c = ev.c;
      if (ev.marker) {
        const mk = ev.marker; mk.group.visible = true;
        const pulse = 1 + Math.sin(ev.t * 7) * 0.12;
        mk.ring.scale.setScalar(pulse); mk.spr.scale.set(0.62 * pulse, 0.62 * pulse, 1);
        mk.beam.material.opacity = 0.14 + Math.sin(ev.t * 7) * 0.06 + 0.06;
      }
      if (ev.t < 0.2) {
        pushAlert('bad', 'CCTV 사각지대에서 도난 시도 — E로 제지하세요', 12);
        toast('<b>도난 시도</b> — 사각지대! 가까이 가서 <b>E</b>로 제지하세요', 'warn');
        audio.error && audio.error();
      }
      if (c && c.alive && ev.t > 8 && G.security > 0) catchShoplifter('security');
      if (!ev.done && ev.t > 9 && !ev.taken.length) {
        // 실제로 상품이 사라진다 — 실제 차감 성공분만 ev.taken 에 기록(손실액 = ev.taken 기준 1배)
        for (let i = 0; i < 2; i++) {
          const pid = ev.shelf.pickPid();
          if (!pid) break;
          const taken = ev.shelf.takeItem(pid);
          if (!taken) break;
          ev.taken.push(taken);
          Econ.logMove(G, { pid: taken, qty: 1, from: 'shelf:' + ev.shelf.id, to: 'shoplift_taken' });
        }
        ev.value = ev.taken.reduce((n, pid) => n + priceOf(pid), 0);
      }
      if (!ev.done && ev.t > 13) shopliftSucceed();
    }
  }
  if (!G.secEvent && G.open && G.phase === 'play') {
    G.secCool -= dt;
    if (G.secCool <= 0) {
      G.secCool = 85 + Math.random() * 80;
      if (Math.random() < 0.42) spawnShoplifter();
    }
  }
  updateLostItems(dt);
}
/* ── 분실물 (지갑·가방) — E로 주워 돌려주면 명성도 상승 ── */
const LOST_SPOTS = [
  { x: 0.4, z: 11.4 }, { x: -6.0, z: 11.2 }, { x: 6.6, z: 9.2 }, { x: -10.4, z: 8.6 },
  { x: 2.4, z: 3.4 }, { x: -7.0, z: 5.6 }, { x: 10.9, z: 6.0 }, { x: -1.8, z: -3.2 },
];
function spawnLostItem() {
  if (G.lostItems.length >= 2) return null;
  const spot = LOST_SPOTS[Math.floor(Math.random() * LOST_SPOTS.length)];
  const kind = Math.random() < 0.55 ? 'wallet' : 'bag';
  const g = new THREE.Group();
  g.position.set(spot.x, 0.03, spot.z);
  const c1 = kind === 'wallet' ? 0x6b4a30 : 0x2b2430;
  if (kind === 'wallet') {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.15), new THREE.MeshStandardMaterial({ color: c1, roughness: 0.55, metalness: 0.15 }));
    b.position.y = 0.025; b.castShadow = true; g.add(b);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.01, 0.03), new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.5 }));
    strap.position.set(0, 0.05, 0.04); g.add(strap);
  } else {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.24, 0.14), new THREE.MeshStandardMaterial({ color: c1, roughness: 0.6 }));
    b.position.y = 0.13; b.castShadow = true; g.add(b);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.014, 6, 16), new THREE.MeshStandardMaterial({ color: 0xc9a45c, roughness: 0.4, metalness: 0.5 }));
    handle.position.y = 0.28; handle.rotation.x = Math.PI / 2; g.add(handle);
  }
  // 바닥에 살짝 떠서 반짝이는 표식
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: warnTex(), color: 0xffe1a0, transparent: true, opacity: 0.85, depthWrite: false }));
  sprite.scale.set(0.36, 0.36, 1);
  sprite.position.y = 0.62;
  g.add(sprite);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffd78a, transparent: true, opacity: 0.5 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; g.add(ring);
  scene.add(g);
  const target = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.55), W.M.invisible);
  target.position.copy(g.position).setY(0.3);
  target.userData = { kind: 'lost' };
  W.interactables.push(target);
  scene.add(target);
  const rec = { kind, x: spot.x, z: spot.z, group: g, target, t: 0 };
  G.lostItems.push(rec);
  pushAlert('ok', '분실물 발견 — 지갑/가방이 복도에 떨어져 있어요', 8);
  return rec;
}
function pickupLostItem(rec) {
  const idx = G.lostItems.indexOf(rec);
  if (idx < 0) return;
  G.lostItems.splice(idx, 1);
  scene.remove(rec.group);
  scene.remove(rec.target);
  W.interactables = W.interactables.filter((o) => o !== rec.target);
  G.rep = Math.min(10, G.rep + 0.2);
  G.pt += 1; G.stats.dayPt += 1;
  G.rating = Math.min(5, G.rating + 0.03);
  G.stats.lostReturned = (G.stats.lostReturned || 0) + 1;
  popupText('분실물 전달 +1 PT', 'gift');
  toast(`<b>${rec.kind === 'wallet' ? '지갑' : '가방'}</b>을 주워 안내데스크에 전달했습니다 · 평판 +0.2`, 'ok');
  audio.beep && audio.beep();
  updateHUD(true);
}
function updateLostItems(dt) {
  for (const rec of G.lostItems) {
    rec.t += dt;
    rec.group.rotation.y += dt * 0.6;
    const s = 1 + Math.sin(rec.t * 2.4) * 0.08;
    rec.group.scale.setScalar(s);
  }
  if (G.open && G.phase === 'play') {
    G.lostCool -= dt;
    if (G.lostCool <= 0) {
      G.lostCool = 70 + Math.random() * 80;
      if (Math.random() < 0.6) spawnLostItem();
    }
  }
}

/* ================= 👑 VIP 퍼스널 쇼퍼 ================= */
G.vipShopper = null;
G.vipCool = 70;
/* Phase C — VIP 보상: 고유 키당 1회만 지급한다.
   · 완료 보상 키  vip-complete:<uid>   → ₩15,000 + PT 3
   · 해금 보상 키  vip-unlock:<kind>    → 특별 장식 1개 + 보너스 ₩·PT
   같은 손님·같은 해금 키로 다시 불려도 G.rewards 에 기록이 있으면 거절 → 중복 지급 0건. */
const VIP_COMPLETE_MONEY = 15000;
const VIP_COMPLETE_PT = 3;
/* P0-03 VIP 퍼스널 쇼퍼 보상 정책
   · 상품가 = 요청 확정 시점의 가격 스냅샷(w.price) 합계 — 전달 중 가격 변경과 무관
   · 서비스 보너스 = 상품가 × VIP_BONUS_RATE(4배, 100원 단위 반올림) → 총 결제 = 상품가 + 보너스(≈5배, 기존 정책 유지)
   · 서비스 보너스 상한 VIP_BONUS_CAP(250,000원)은 요청 전체 누적 기준의 테스트 후보(사용자 승인 전 확정 아님)
   · PT·평판·별점 서비스 보상은 요청 전체 완료 시 1회만 지급 — 완료 보상(₩15,000·PT 3·장식 해금)과 분리 기록 */
const VIP_BONUS_RATE = 4;
const VIP_BONUS_CAP = 250000;
const VIP_SERVICE_PT = 8;
const VIP_SERVICE_REP = 0.35;
const VIP_SERVICE_RATING = 0.08;
/* P0 R3 (FB-008-R2-06): 영구 보상 키는 economy.js claimRewardKey 로 위임.
   개별 키 전량 보존(압축 폐기) · 동일 키 영구 차단 · 상한 도달 시 비VIP 신규만 fail-closed,
   정상 VIP 보상(vip-*)은 2,000건을 넘어도 정상 지급한다. */
function rewardOnce(key, fn) {
  const res = Econ.claimRewardKey(G, key);
  if (!res || !res.ok) {
    if (res && res.reason === 'permanent_cap') { G.rewardCapBlocked = (G.rewardCapBlocked || 0) + 1; console.warn('[reward] permanent cap reached — blocked new non-VIP key', key); }
    return false;
  }
  try { fn && fn(); } catch (e) { console.warn(e); }
  return true;
}
function nextVipUid() {
  G.vipSeq = (G.vipSeq || 0) + 1;
  return `vip-d${G.day}-${G.vipSeq}`;
}
function unlockRewardDecor(kind, name, money = 0, pt = 0) {
  if (!G.unlocked) G.unlocked = new Set();
  if (G.unlocked.has(kind)) return false;
  G.unlocked.add(kind);
  G.propStock = G.propStock || {};
  G.propStock[kind] = (propStockOf(kind) || 0) + 1;
  if (money) {
    // P0 R3: 35,000원 차이의 별도 원장 행 — 해금 보상도 결정적 거래 ID 로 현금 원장·txLog 에 따로 기록
    const unlockTx = 'vipunlock:' + kind + ':cash';
    const applied = gainCash('reward_vip_unlock', money, `VIP 해금 보상 ${name}`, { other: true, txId: unlockTx });
    if (applied) Econ.logTx(G, { id: unlockTx, type: 'vip_reward_unlock', decor: kind, amount: applied, note: `VIP 해금 보상 ${name}` });
  }
  if (pt) { G.pt += pt; G.stats.dayPt += pt; G.stats.pt += pt; }
  toast(`🏆 <b>VIP 보상 해금 — ${name}</b> · 태블릿 &gt; 꾸미기에서 배치하세요`, 'ok');
  pushAlert('ok', `VIP 보상 해금 — ${name}`, 12);
  audio.register && audio.register();
  return true;
}
function completeVipShopper(sh) {
  if (!sh) return false;
  if (!sh.uid) sh.uid = nextVipUid();
  if (sh.rewarded) return false;
  sh.rewarded = true;
  const key = 'vip-complete:' + sh.uid;
  const granted = rewardOnce(key, () => {
    G.vipDone = (G.vipDone || 0) + 1;
    // P0 R3: 완료 보상 15,000원을 결정적 거래 ID 로 현금 원장·txLog 에 별도 행으로 기록
    //   (첫 완료 시 해금 보상 20,000원과 합쳐 35,000원 — vip_sale 119,000원과 분리된 별도 행)
    const completeTx = 'vipcomplete:' + sh.uid + ':cash';
    const applied = gainCash('reward_vip_complete', VIP_COMPLETE_MONEY, 'VIP 완료 보상', { other: true, txId: completeTx });
    if (applied) Econ.logTx(G, { id: completeTx, type: 'vip_reward_complete', vipUid: sh.uid, amount: applied, note: 'VIP 완료 보상' });
    G.pt += VIP_COMPLETE_PT; G.stats.dayPt += VIP_COMPLETE_PT; G.stats.pt += VIP_COMPLETE_PT;
    popupText('VIP 완료 보상 +' + fmt(VIP_COMPLETE_MONEY), 'money');
  });
  if (!granted) return false;   // 이미 지급된 고유 키 — 완료 횟수도 늘지 않는다
  for (const r of VIP_REWARD_DECORS) {
    if ((G.vipDone || 0) < r.at) continue;
    rewardOnce('vip-unlock:' + r.kind, () => unlockRewardDecor(r.kind, r.name, r.money, r.pt));
  }
  markSaveNow();     // 해금 상태·보상 기록 즉시 직렬화
  updateHUD(true);
  return true;
}
function shopperPool() {
  const pids = [];
  for (const s of W.shelves) {
    if (!shelfSelectable(s, null)) continue;
    for (const pid of s.items.map((m) => m.userData.pid)) if (!pids.includes(pid)) pids.push(pid);
  }
  return pids;
}
function buildVipCrown(c) {
  const crown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8b464, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
  crown.add(band);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), new THREE.MeshStandardMaterial({ color: 0xf0d488, metalness: 0.95, roughness: 0.2 }));
    spike.position.set(Math.cos(a) * 0.11, 0.07, Math.sin(a) * 0.11);
    crown.add(spike);
  }
  crown.position.set(0, 2.06, 0);
  c.group.add(crown);
  c.crown = crown;
  return crown;
}
function spawnVipShopper() {
  if (G.vipShopper) return null;
  const pool = shopperPool();
  if (pool.length < 2) return null;
  const want = [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  for (const pid of shuffled) { if (want.length >= (Math.random() < 0.5 ? 2 : 3)) break; want.push(pid); }
  const c = new Customer(GAME, { vip: true });
  c.group.position.set(0, 0, 14.4);
  c.layer = 0;
  c.state = 'walk';
  c.personalShopper = true;
  // 가격 스냅샷 — 요청 확정 시점 단가로 고정(이후 setPrice 변경과 무관)
  c.vipWants = want.map((pid) => ({ pid, price: priceOf(pid), delivered: false }));
  G.customers.push(c);
  enterStore(c);
  buildVipCrown(c);
  G.vipShopper = { c, t: 0, done: false, uid: nextVipUid(), rewarded: false, bonusPaid: 0, serviceRewarded: false };
  c.goTo(1.4, 11.0, 0, () => { if (c.alive && !c.done) c.bubble('퍼스널 쇼퍼 불러 주세요', 3, true); });
  c.bubble('퍼스널 쇼핑 부탁드려요', 4, true);
  pushAlert('ok', 'VIP 퍼스널 쇼퍼 방문 — 요청 상품 2~3종을 준비하세요', 14);
  toast('<b>VIP 퍼스널 쇼퍼</b>가 도착했습니다 — 우측 카드의 요청 상품을 매장에서 찾아 <b>E</b>로 전달하세요', 'ok');
  audio.door && audio.door();
  renderVipCard();
  return G.vipShopper;
}
function vipBonusQuote(goods, bonusPaid) {
  const capLeft = Math.max(0, VIP_BONUS_CAP - (bonusPaid || 0));
  const raw = Math.round(goods * VIP_BONUS_RATE / 100) * 100;
  return { raw, bonus: Math.min(raw, capLeft), capLeft, capReached: raw > capLeft };
}
function renderVipCard() {
  const card = $('vipCard');
  if (!card) return;
  const sh = G.vipShopper;
  if (!sh || sh.done) { card.classList.add('hidden'); return; }
  const all = sh.c.vipWants || [];
  const doneN = all.filter((w) => w.delivered).length;
  card.classList.remove('hidden');
  $('vipTitle').textContent = `VIP 퍼스널 쇼퍼 · ${doneN}/${all.length}`;
  $('vipList').innerHTML = all.map((w) => {
    const p = BY_ID[w.pid];
    return `<li class="${w.delivered ? 'done' : ''}"><b>${w.delivered ? '✓' : '○'}</b> ${p ? p.short : w.pid}<em>${fmt(w.price)}</em></li>`;
  }).join('');
  const total = all.reduce((s2, w) => s2 + (w.delivered ? w.price : 0), 0);
  const bonusPaid = sh.bonusPaid || 0;
  const rewardNote = `완료 보상 ${fmt(VIP_COMPLETE_MONEY)} + PT ${VIP_COMPLETE_PT}`;
  const policy = `서비스 보너스: 상품가의 ${VIP_BONUS_RATE}배(요청 누적 최대 ${fmt(VIP_BONUS_CAP)}) · 누적 ${fmt(bonusPaid)}`;
  $('vipNote').innerHTML = (doneN === all.length
    ? `모두 준비 완료 — <b>E</b>로 전달하면 결제 · ${rewardNote}`
    : `전달 완료 <b>${fmt(total)}</b> · 남은 ${all.length - doneN}종 · ${rewardNote}`) + `<br><small>${policy}</small>`;
}
function deliverToVipShopper() {
  const sh = G.vipShopper;
  if (!sh || sh.done) return;
  const c = sh.c;
  const wants = c.vipWants || [];
  const pending = wants.filter((w) => !w.delivered);
  if (!pending.length) return;
  // 매장 재고에서 요청 상품을 하나씩 챙긴다 — 재고 차감 성공분만 전달
  const got = [];
  const missing = [];
  for (const w of pending) {
    if (!BY_ID[w.pid]) { missing.push(w.pid); continue; }
    const shelf = W.shelves.find((s) => s.active && s.items.some((m) => m.userData.pid === w.pid));
    if (shelf) {
      const taken = shelf.takeItem(w.pid);
      if (taken) { w.delivered = true; got.push({ ...w, shelfId: shelf.id, boothId: shelf.boothId || null }); }
      else missing.push(BY_ID[w.pid].short);
    } else missing.push(BY_ID[w.pid].short);
  }
  if (!got.length) {
    toast(`요청 상품 재고가 없습니다 — ${missing.join(', ')} 발주 후 다시 오세요`, 'warn');
    c.bubble('아직 준비가 안 됐네요', 2.4, true);
    renderVipCard();
    return;
  }
  if (missing.length) toast(`${missing.join(', ')} 재고가 부족합니다 — 나머지는 발주 후 전달하세요`, 'info');
  // P0 R2: VIP 결제 거래 ID — 진행 중인 전달 시도에 1회 생성해 보관, 재시도 시 같은 ID 재사용(완료 후 새 거래 ID)
  // P0 R3: 발급 시점의 recoveryEpoch 를 함께 바인딩(복구 시 readSaveWithRecovery 가 새 epoch 로 재바인딩)
  if (!sh.txId) { sh.txId = Econ.nextTxId(G, 'vip'); sh.txEpoch = Econ.currentRecoveryEpoch(G); }
  const tx = sh.txId;
  const txEpoch = sh.txEpoch != null ? sh.txEpoch : Econ.currentRecoveryEpoch(G);
  if (!Econ.claimTx(G, tx, null, { epoch: txEpoch })) { for (const w of got) { w.delivered = false; returnUnits(w.pid, 1, 'vip_dup', w.boothId); } return; }
  // 상품가(스냅샷)와 서비스 보너스 분리 + 요청 전체 누적 상한
  const goods = got.reduce((s2, w) => s2 + w.price, 0);
  const quote = vipBonusQuote(goods, sh.bonusPaid);
  const bonus = quote.bonus;
  const pay = goods + bonus;
  // P0 R2: 현금 원장 ID == 거래 ID, 중복 기록 방어 — 실패 시 전달 상품을 되돌린다
  const _vipApplied = gainCash('vip_sale', pay, `VIP 퍼스널 쇼퍼 결제 (상품가 ${fmt(goods)} + 서비스 보너스 ${fmt(bonus)})`, { txId: tx, epoch: txEpoch });
  if (!_vipApplied) {
    for (const w of got) { w.delivered = false; returnUnits(w.pid, 1, 'vip_dup', w.boothId); }
    sh.txId = null;
    return;
  }
  sh.bonusPaid = (sh.bonusPaid || 0) + bonus;
  statsAdd('daySales', pay);
  statsAdd('dayVipGoods', goods); statsAdd('vipGoodsSales', goods);
  statsAdd('dayVipBonus', bonus); statsAdd('vipBonusSales', bonus);
  statsAdd('dayVipPay', pay);
  statsAdd('goodsSales', goods);
  statsAdd('dayItemQty', got.length); statsAdd('itemQty', got.length);
  let cogsV = 0;
  for (const w of got) {
    const bp = BY_ID[w.pid];
    if (bp) cogsV += bp.cost || 0;
    Econ.logMove(G, { pid: w.pid, qty: 1, tx, from: 'shelf:' + w.shelfId, to: 'sold_vip' });
  }
  statsAdd('dayCogs', cogsV); statsAdd('cogs', cogsV);
  // 브랜드별 매출 귀속 — 상품가는 상품별 브랜드에, 서비스 보너스는 상품가 비중대로 분배(100원 단위, 나머지는 마지막 브랜드)
  G.stats.brandSales = G.stats.brandSales || {};
  const brandGoods = {};
  for (const w of got) { const b = BY_ID[w.pid].brand; brandGoods[b] = (brandGoods[b] || 0) + w.price; }
  const brands = Object.keys(brandGoods);
  let bonusLeft = bonus;
  brands.forEach((b, i) => {
    let share = 0;
    if (i === brands.length - 1) share = bonusLeft;
    else { share = Math.round((bonus * brandGoods[b] / goods) / 100) * 100; share = Math.max(0, Math.min(share, bonusLeft)); }
    bonusLeft -= share;
    G.stats.brandSales[b] = (G.stats.brandSales[b] || 0) + brandGoods[b] + share;
  });
  Econ.logTx(G, { id: tx, type: 'vip_sale', items: got.map((w) => ({ pid: w.pid, price: w.price })), goods, bonus, rawBonus: quote.raw, capReached: quote.capReached, pay, bonusPaid: sh.bonusPaid });
  sh.txId = null;   // 이번 전달 거래 확정 — 다음 전달 시도는 새 거래 ID
  popupText('VIP 결제 +' + fmt(pay), 'money');
  audio.cash && audio.cash();
  if (wants.every((w) => w.delivered)) {
    sh.done = true;
    c.bubble('완벽해요. 최고의 서비스였습니다!', 3.5, true);
    // PT·평판·별점 서비스 보상은 요청 전체 완료 시 1회 — 고유 키(vip-service:<uid>)로 중복 방지
    if (!sh.serviceRewarded) {
      const svc = rewardOnce('vip-service:' + sh.uid, () => {
        G.pt += VIP_SERVICE_PT; statsAdd('dayPt', VIP_SERVICE_PT); statsAdd('pt', VIP_SERVICE_PT);
        G.rep = Math.min(10, G.rep + VIP_SERVICE_REP);
        G.rating = Math.min(5, G.rating + VIP_SERVICE_RATING);
        statsAdd('dayVipServiceCount', 1); statsAdd('vipServiceCount', 1);
      });
      if (svc) sh.serviceRewarded = true;
    }
    statsAdd('vip', 1);
    const note = bonus > 0 ? `상품가 ${fmt(goods)} + 서비스 보너스 ${fmt(bonus)}` : `상품가 ${fmt(goods)} (서비스 보너스 상한 도달)`;
    toast(`<b>VIP 퍼스널 쇼핑 완료</b> — ${fmt(pay)} 결제 (${note}) · 완료 보상 ${fmt(VIP_COMPLETE_MONEY)} + PT ${VIP_COMPLETE_PT}`, 'ok');
    pushAlert('ok', `VIP 퍼스널 쇼핑 완료 — ${fmt(pay)}`, 10);
    completeVipShopper(sh);   // Phase C — 고유 키 기반 완료 보상 + 특별 장식 해금
    later(2.2, () => { if (G.vipShopper === sh) { G.vipShopper = null; renderVipCard(); } });
    later(2.6, () => leaveStore(c));
    audio.register && audio.register();
  } else {
    c.bubble('좋아요, 나머지도 부탁해요', 2.6, true);
    toast(`요청 상품 ${got.length}종 전달 — ${fmt(pay)} 결제 (상품가 ${fmt(goods)}${bonus ? ' + 서비스 보너스 ' + fmt(bonus) : ''})`, 'ok');
  }
  renderVipCard();
  updateHUD(true);
}
function restoreVipShopper(vs) {
  if (!vs || !Array.isArray(vs.wants) || !vs.wants.length) return false;
  const c = new Customer(GAME, { vip: true });
  const x = vs.x != null ? Number(vs.x) : 1.4, z = vs.z != null ? Number(vs.z) : 11.0, ly = vs.layer | 0;
  c.group.position.set(x, surfaceY(x, z, ly), z);
  c.layer = ly; c.state = 'walk'; c.personalShopper = true;
  c.vipWants = vs.wants.map((w) => ({ pid: w.pid, price: Number(w.price) || 0, delivered: !!w.delivered }));
  G.customers.push(c);
  buildVipCrown(c);
  G.vipShopper = { c, t: Number(vs.t) || 0, done: false, uid: vs.uid || nextVipUid(), rewarded: !!vs.rewarded, serviceRewarded: !!vs.serviceRewarded, bonusPaid: Number(vs.bonusPaid) || 0, txId: vs.txId || null, txEpoch: vs.txEpoch != null ? Number(vs.txEpoch) : null };
  if (vs.uid) { const m = /^vip-d\d+-(\d+)$/.exec(String(vs.uid)); if (m) G.vipSeq = Math.max(G.vipSeq || 0, Number(m[1]) || 0); }
  renderVipCard();
  return true;
}
function updateVipShopper(dt) {
  const sh = G.vipShopper;
  if (sh && !sh.done) {
    sh.t += dt;
    const c = sh.c;
    if (c && c.alive && sh.t > 6 && Math.random() < dt * 0.25 && !c.moving) {
      c.bubble(['준비되면 알려 주세요', '이번 시즌 신상으로 부탁해요', '선물용이라 포장도 부탁드려요'][Math.floor(Math.random() * 3)], 2.6, true);
    }
    if (c && !c.alive) { G.vipShopper = null; renderVipCard(); return; }
    if (sh.t > 150) {
      sh.done = true;
      toast('VIP 퍼스널 쇼퍼가 기다리다 돌아갔습니다', 'warn');
      G.rep = Math.max(0, G.rep - 0.15);
      if (c && c.alive) leaveStore(c);
      G.vipShopper = null;
      renderVipCard();
    }
  }
  if (!G.vipShopper && G.open && G.phase === 'play') {
    G.vipCool -= dt;
    if (G.vipCool <= 0) {
      G.vipCool = 110 + Math.random() * 90;
      if (Math.random() < 0.5) spawnVipShopper();
    }
  }
}

/* ================= 🎪 로비 팝업스토어 · 포토존 ================= */
function buildPhotoZone() {
  if (W.photoZone) W.photoZone.visible = true;
}
function syncPopupZone() {
  // 팝업이 열려 있으면 로비 포토존 조형물이 함께 세워진다
  if (!W.photoZone) {
    const g = new THREE.Group();
    const SP = { x: 4.6, z: 12.2 };
    g.position.set(SP.x, 0, SP.z);
    scene.add(g);
    // 금장 아치 프레임 + 조명
    const frame = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.055, 8, 40, Math.PI), new THREE.MeshStandardMaterial({ color: 0xd8b464, metalness: 0.92, roughness: 0.22 }));
    frame.position.y = 1.35; frame.castShadow = true; g.add(frame);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.35, 10), new THREE.MeshStandardMaterial({ color: 0xd8b464, metalness: 0.92, roughness: 0.22 }));
      leg.position.set(sx * 1.25, 0.67, 0); g.add(leg);
    }
    // 백월 — 단면 Plane 은 뒤에서 투명해 아치가 뚫려 보였다(제보 29). 두께 있는 박스로 앞뒤 모두 보이게.
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xf2e8d4, roughness: 0.9 }));
    back.position.set(0, 1.2, -0.16); g.add(back);
    const backFace = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 2.14),
      new THREE.MeshStandardMaterial({ map: TEX_PHOTO_BACK(), roughness: 0.9 }));
    backFace.position.set(0, 1.2, -0.098); g.add(backFace);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe6b8 });
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (i / 10);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), bulbMat);
      b.position.set(Math.cos(a) * 1.28, 1.35 + Math.sin(a) * 1.28, 0.02);
      g.add(b);
    }
    const pl = new THREE.PointLight(0xffdcae, 6, 6, 2); pl.position.set(0, 1.9, 0.5); g.add(pl);
    // 포토존 매트 · 사인
    const mat = new THREE.Mesh(new THREE.CircleGeometry(1.5, 28), new THREE.MeshStandardMaterial({ color: 0xf1e6d0, roughness: 0.9 }));
    mat.rotation.x = -Math.PI / 2; mat.position.y = 0.02; g.add(mat);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX_PHOTO_SIGN(), transparent: true, depthWrite: false }));
    sign.scale.set(1.5, 0.5, 1); sign.position.set(0, 3.18, -0.35); g.add(sign);
    g.visible = false;
    W.photoZone = g;
    W.addCollider(SP.x - 1.4, SP.x + 1.4, SP.z - 0.3, SP.z + 0.25, { floor: 0, tag: 'photo-zone', active: false });
    W.photoZoneCols = [W.colliders[W.colliders.length - 1]];
  }
  const on = !!G.popup;
  if (W.photoZone) W.photoZone.visible = on;
  if (W.photoZoneCols) for (const c of W.photoZoneCols) c.active = on;
  rebuildNav();
}
function TEX_PHOTO_BACK() {
  return signTexAspect('PHOTO ZONE', 'TAKE YOUR SHOT', 2.4 / 2.2, { tone: 'light', glow: 0.15 });
}
function TEX_PHOTO_SIGN() {
  return signTexAspect('PHOTO SPOT', 'FREE TO SHOOT', 3, { tone: 'dark', glow: 0.35 });
}
/* 팝업 손님: 포토존 앞에서 사진을 찍는다 */
G.photoCool = 30;
function updatePopupZone(dt) {
  if (!G.popup || G.phase !== 'play' || !G.open) return;
  G.photoCool -= dt;
  if (G.photoCool > 0) return;
  G.photoCool = 26 + Math.random() * 30;
  // 포토존 앞에 잠깐 서서 사진 찍는 손님
  G.customers; // noop
  const pos = { x: 4.6 + (Math.random() - 0.5) * 0.8, z: 13.3 };
  if (G.phase === 'play' && G.customers.length < (lowSpec ? 6 : 12)) {
    const c = new Customer(GAME, {});
    c.group.position.set(4.6, 0, 14.2);
    c.layer = 0;
    c.state = 'walk';
    c.photoVisit = true;
    G.customers.push(c);
    enterStore(c);
    c.goTo(pos.x, pos.z, 0, () => {
      c.group.rotation.y = Math.PI;
      c.state = 'idle';
      c.bubble('여기서 한 장!', 2.6);
      audio.beep && audio.beep();
      G.rep = Math.min(10, G.rep + 0.03);
      G.rating = Math.min(5, G.rating + 0.02);
      later(2.4, () => { c.done = true; leaveStore(c); });
    });
  }
}

/* ================= 📊 일일 영수증 결산 · 지역 순위 ================= */
const RIVALS = [
  '메종 루미에르',
  '그랑 갤러리아 백화점',
  '라 클레르 드 서울',
  '노블 포레 디파트먼트',
  '세인트 모리스 백화점',
  '아르데코 플라자',
  '벨라루체 센트럴',
  '로운 스퀘어',
  '마세라티 타워몰',
  '코너스톤 백화점',
];
function rankingScore() {
  const zonesOpen = ['starter', 'fashion', 'food', 'floor2', 'floor3', 'floor4', 'floor5', 'b1'].filter((z) => G.zones[z]).length;
  const sales = G.stats.daySales || 0;
  return +(sales / 9000 + G.rep * 4 + G.rating * 6 + zonesOpen * 4 + prestigeLevel() * 3 + W.shelves.filter((s) => s.active && s.items.length).length * 0.35).toFixed(1);
}
function rivalScore(i) {
  const seed = Math.abs(Math.sin(G.day * 12.9898 + i * 78.233) * 43758.5453) % 1;
  const base = 22 + i * 3.1;
  return +(base + seed * 16 + G.day * 0.55).toFixed(1);
}
function regionRanking() {
  const list = [];
  for (let i = 1; i < 10; i++) list.push({ name: RIVALS[i], score: rivalScore(i), me: false });
  list.push({ name: RIVALS[0], score: rankingScore(), me: true });
  list.sort((a, b) => b.score - a.score);
  return list;
}
/* ── 정산 영수증 항목 분리 ──
   영업 중 발생하는 매출을 종류별로 나눠 집계한다: 상품 판매 / 층별 자동 매출 / 선물 포장 수익 / 팝업 보너스 /
   오픈런 보너스 / VIP 퍼스널 쇼핑. 합계(내역 합계)가 총 매출(daySales)과 1원 단위까지 일치하도록
   구버전 세이브·미집계 잔액은 '기타 매출'로 흡수해 보장한다. */
function dayReceiptBreakdown(sales) {
  const st = G.stats || {};
  const total = Math.round(Number(sales) || 0);
  const goods = Math.round(st.dayGoods || 0);
  const floor = Math.round(st.dayAutoAmount != null ? (st.dayAutoAmount || 0) : (st.dayFloorSales || 0));
  const giftTip = Math.round(st.dayGiftTip || 0);
  const popBonus = Math.round(st.dayPopBonus || 0);
  const openRunBonus = Math.round(st.dayOpenRunBonus || 0);
  const vipGoods = Math.round(st.dayVipGoods || 0);
  const vipBonus = Math.round(st.dayVipBonus || 0);
  const vipLegacy = Math.max(0, Math.round(st.dayVipPay || 0) - vipGoods - vipBonus);   // 구세이브 호환
  const vip = vipGoods + vipBonus + vipLegacy;
  let other = total - (goods + floor + giftTip + popBonus + openRunBonus + vip);
  let goodsShown = goods;
  if (other < 0) { goodsShown = Math.max(0, goods + other); other = 0; }
  const sum = goodsShown + floor + giftTip + popBonus + openRunBonus + vip + other;
  return { goods: goodsShown, floor, autoCount: st.dayAutoCount || 0, giftTip, popBonus, openRunBonus,
    vip, vipGoods, vipBonus, vipLegacy, other, sum, total,
    payCount: st.dayPayCount || 0, itemQty: st.dayItemQty || 0, servedCustomers: st.dayServedCustomers || 0,
    cogs: Math.round(st.dayCogs || 0), inventoryLoss: Math.round(st.dayInventoryLoss || 0), cashLoss: Math.round(st.dayCashLoss || 0),
    otherIncome: Math.round(st.dayOtherIncome || 0), cashExpense: Math.round(st.dayCashExpense || 0) };
}
function dayReceiptHtml(s) {
  const wages = s.wages || 0;
  const wagesUnpaid = s.wagesUnpaid || 0;
  const popFee = s.popFee || 0;
  const order = s.orderSpend || 0;
  const sales = s.sales || 0;
  const bd = s.breakdown || dayReceiptBreakdown(sales);
  const profit = (s.profit && s.profit.sales != null) ? s.profit : Econ.dayProfitSummary(G);
  const stolenLossSale = s.stolenLoss || 0;       // 판매가 기준 참고값
  const top = G.stats.brandSales ? Object.entries(G.stats.brandSales).sort((a, b) => b[1] - a[1])[0] : null;
  const row = (k, v, cls = '') => `<div class="rc-row ${cls}"><span>${k}</span><b>${v}</b></div>`;
  const sub = (k, v, cls = '') => `<div class="rc-row rc-sub ${cls}"><span>${k}</span><b>${v}</b></div>`;
  const subZ = (k, v) => sub(k, v, 'rc-zero');
  const goods = Object.entries(G.stats.brandSales || {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const caughtN = G.stats.dayCaught || 0;
  const vipLegacy = bd.vipLegacy || 0;
  const bdOk = bd.sum === sales;
  const profitOk = profit.operatingProfit >= 0;
  return `<div class="receipt">
    <div class="rc-head">${G.storeName}<em>DAY ${G.day} · ${s.openTime || '10:00'}–${s.closeTime || clockHHMM(hourNow())}</em><em>${new Date().toLocaleDateString('ko-KR')} · SALES RECEIPT</em></div>
    <div class="rc-sep"></div>
    ${row('총 매출', fmt(sales), 'big')}
    ${sub('· 상품 판매 (POS 결제 ' + (bd.payCount || 0) + '건 · ' + (bd.itemQty || 0) + '개)', fmt(bd.goods))}
    ${bd.giftTip > 0 ? sub('· 선물 포장 수익', '+' + fmt(bd.giftTip), 'good') : subZ('· 선물 포장 수익', fmt(0))}
    ${bd.popBonus > 0 ? sub('· 팝업 보너스', '+' + fmt(bd.popBonus), 'good') : subZ('· 팝업 보너스', fmt(0))}
    ${bd.openRunBonus > 0 ? sub('· 오픈런 보너스', '+' + fmt(bd.openRunBonus), 'good') : subZ('· 오픈런 보너스', fmt(0))}
    ${bd.vipGoods > 0 ? sub('· VIP 상품 판매', '+' + fmt(bd.vipGoods), 'good') : ''}
    ${bd.vipBonus > 0 ? sub('· VIP 서비스 보너스', '+' + fmt(bd.vipBonus), 'good') : ''}
    ${vipLegacy > 0 ? sub('· VIP 퍼스널 쇼핑 보너스(구세이브)', '+' + fmt(vipLegacy), 'good') : (bd.vip <= 0 ? subZ('· VIP 서비스 보너스', fmt(0)) : '')}
    ${bd.floor > 0 ? sub('· 층별 자동 매출 (' + (bd.autoCount || 0) + '건)', '+' + fmt(bd.floor)) : subZ('· 층별 자동 매출', fmt(0))}
    ${bd.other > 0 ? sub('· 기타 매출', '+' + fmt(bd.other)) : ''}
    ${sub('내역 합계', fmt(bd.sum), bdOk ? 'rc-sum' : 'bad')}
    <div class="rc-sep"></div>
    ${row('응대 손님', (bd.servedCustomers || s.served || 0) + '명')}
    ${row('결제 · 판매 수량', (bd.payCount || 0) + '건 · ' + (bd.itemQty || 0) + '개')}
    ${row('자동판매', (bd.autoCount || 0) + '건 · ' + fmt(bd.floor || 0))}
    ${(G.stats.dayOpenRunServed || 0) > 0 ? row('오픈런 응대', `${G.stats.dayOpenRunServed}명`) : ''}
    <div class="rc-sep"></div>
    ${row('인건비 (발생 기준)', '-' + fmt(wages))}
    ${wagesUnpaid > 0 ? sub('· 미지급 인건비 (잔고 부족)', fmt(wagesUnpaid), 'bad') : ''}
    ${row('팝업 수수료', (popFee > 0 ? '+' : '') + fmt(popFee), popFee > 0 ? 'good' : '')}
    ${row('상품 발주 (재고 구입)', '-' + fmt(order))}
    ${row('판매 상품 원가 (표준원가 기준)', '-' + fmt(profit.cogs || 0))}
    ${row('재고 손실 (원가)', '-' + fmt(bd.inventoryLoss || 0), (bd.inventoryLoss || 0) > 0 ? 'bad' : '')}
    ${row('현금 손실 (도난)', '-' + fmt(bd.cashLoss || 0), (bd.cashLoss || 0) > 0 ? 'bad' : '')}
    ${row('영업이익', fmt(profit.operatingProfit), profitOk ? 'good' : 'bad')}
    ${row('현금흐름 (실제 잔고 증감)', (profit.cashFlow >= 0 ? '+' : '') + fmt(profit.cashFlow), profit.cashFlow >= 0 ? 'good' : 'bad')}
    <div class="rc-calc">영업이익 = 총 매출 + 팝업 수수료 − 판매 원가(표준원가 BY_ID.cost 기준) − 발생 인건비 − 재고 손실(원가)<br>현금흐름 = 실제 현금 유입 − 지출(발주·인건비·투자 등) · 도난 손실(판매가 참고) ${fmt(stolenLossSale)}</div>
    <div class="rc-sep"></div>
    ${row('기타 보상 수입', '+' + fmt(bd.otherIncome || 0), (bd.otherIncome || 0) > 0 ? 'good' : '')}
    ${row('판매 1위 브랜드', top ? brandName(top[0]) + ' · ' + fmt(top[1]) : '—')}
    ${goods.length > 1 ? `<div class="rc-mini">${goods.slice(1).map(([b, v]) => `${brandName(b)} ${fmt(v)}`).join(' · ')}</div>` : ''}
    ${row('도난 적발', `${caughtN}건`)}
    ${row('평판 PT', '+' + (G.stats.dayPt || 0))}
    <div class="rc-sep"></div>
    <div class="rc-review"><b>오늘의 리뷰</b><br>👍 ${s.praise || '특이사항 없음'}<br>👎 ${s.complain || '특이사항 없음'}</div>
  </div>`;
}
function rankRowsHtml(ranked, rank, bonus) {
  return `<div class="rank-box">
    <div class="rank-head"><b>지역 백화점 순위</b><em>${ranked.length}곳 중 <b class="rk-now">${rank}위</b>${bonus ? ` <span class="rk-up">▲${bonus.ups} 순위 상승 보너스 ${fmt(bonus.money)}</span>` : ''}</em></div>
    <div class="rank-list">${ranked.map((r, i) => `<div class="rank-row ${r.me ? 'me' : ''}">
      <span class="rk-no">${i + 1}</span><span class="rk-name">${r.name}</span><span class="rk-score">${r.score.toFixed(1)}</span>
    </div>`).join('')}</div>
    <div class="rank-foot">점수 = 매출 · 평판 · 별점 · 층 확장 종합</div>
  </div>`;
}

/* ================= 저장 / 이어하기 ================= */
const SAVE_KEY_NORMAL = 'mgd_preview_449c7bc_grand-dept-save-v1';
const SAVE_KEY_MASTER = 'mgd_preview_449c7bc_grand-dept-save-master-v1';   // 마스터 확인 모드 전용 — 일반 플레이 세이브와 분리
const saveKey = () => (MASTER ? SAVE_KEY_MASTER : SAVE_KEY_NORMAL);
function SAVE_VERSION_NUM() { return Econ.SAVE_VERSION; }
let saveThrottle = 0;
let lastSaveRecovery = null;
function saveBackupKey() { return MASTER ? Econ.SAVE_BACKUP_MASTER : Econ.SAVE_BACKUP_NORMAL; }
/* P0-05: 손상 세이브는 원본을 따로 보관하고 직전 정상본(-prev) → 구버전 백업 순으로 복구
   P0 R2: 스키마 불일치는 복구 대상, 미래 버전(v > SAVE_VERSION)은 로드 거부(원본 무수정) */
function readSave() {
  try {
    const r = Econ.readSaveWithRecovery(localStorage, saveKey(), { backupKey: saveBackupKey() });
    if (r.refused || r.future) {
      G.saveFutureBlocked = true;
      G.saveRecoveryNote = '더 새로운 버전의 세이브입니다 — 현재 버전에서는 불러오지 않고 원본을 보존합니다';
      lastSaveRecovery = { source: 'future', version: r.version || null, at: Date.now(), refused: true };
      return null;
    }
    if (r.recovered) {
      // P0 R3: 복구 세대(epoch)·재바인딩·txSeq 보정·메타 실패 여부를 검수 기록에 남긴다
      lastSaveRecovery = {
        source: r.source, corruptKey: r.corruptKey || null, at: Date.now(), mainReason: r.mainReason || null,
        recoveryEpoch: r.recoveryEpoch != null ? r.recoveryEpoch : null, saveRev: r.saveRev != null ? r.saveRev : null,
        rebound: r.rebound || null, txSeqBumped: r.txSeqBumped || null, metaWriteFailed: !!r.metaWriteFailed,
      };
      G.saveMetaBlocked = !!r.metaWriteFailed;
      G.saveRecoveryNote = r.metaWriteFailed
        ? '손상된 세이브를 백업본에서 복구했지만 거래 메타 저장소에 기록하지 못했습니다'
        : '손상된 세이브를 백업본에서 복구했습니다';
    }
    return r.data || null;
  } catch (e) { return null; }
}
function serializeInv() {
  ensureInv();
  const inv = G.inv;
  return {
    seq: inv.seq, txSeq: inv.txSeq, itemSeq: inv.itemSeq,
    txSeen: { ...inv.txSeen }, returned: { ...inv.returned }, returnedLegacy: { ...(inv.returnedLegacy || {}) }, overflow: { ...inv.overflow },
    moves: inv.moves.slice(-300), cash: inv.cash.slice(-300), txLog: inv.txLog.slice(-300),
    dayCashIn: inv.dayCashIn, dayCashOut: inv.dayCashOut, dayStartMoney: inv.dayStartMoney,
    mapPrune: inv.mapPrune || null,
    // P0 R3: 워터마크·복구 세대 — 세이브 본문에 포함해야 구 V2 세이브와 구분되어 안전 마이그레이션(0/0)된다
    txWatermarkDay: Number(inv.txWatermarkDay) || 0, txWatermarkSeq: Number(inv.txWatermarkSeq) || 0,
    returnedWatermark: Number(inv.returnedWatermark) || 0, recoveryEpoch: Econ.currentRecoveryEpoch(G),
    staleTxBlocked: Number(inv.staleTxBlocked) || 0,
  };
}
function collectUnpaid() {
  // P0 R2: uid · 원 매대(fromShelfId) · 원 부스(boothId) 보존 — 로드 시 uid 기준 1회 복원·원 매대 복원에 사용
  const baskets = [], belts = [];
  for (const c of G.customers) for (const it of (c.basket || [])) {
    baskets.push({ pid: it.pid, price: it.price, snapSale: !!it.snapSale, uid: it.uid || null, fromShelfId: it.fromShelfId || null, boothId: it.boothId || null });
  }
  for (const reg of G.registers) for (const b of (reg.items || [])) {
    belts.push({ pid: b.productId, price: b.price, snapSale: !!b.snapSale, regId: reg.def ? reg.def.id : null, uid: b.uid || null, fromShelfId: b.fromShelfId || null, boothId: b.boothId || null });
  }
  return { baskets, belts };
}
function serializeVipShopper() {
  const sh = G.vipShopper;
  if (!sh || sh.done) return null;
  return {
    uid: sh.uid, t: +(sh.t || 0).toFixed(1), bonusPaid: sh.bonusPaid || 0, rewarded: !!sh.rewarded, serviceRewarded: !!sh.serviceRewarded,
    txId: sh.txId || null, txEpoch: sh.txEpoch != null ? sh.txEpoch : null,
    wants: ((sh.c && sh.c.vipWants) || []).map((w) => ({ pid: w.pid, price: w.price, delivered: !!w.delivered })),
    x: sh.c && sh.c.pos ? +sh.c.pos.x.toFixed(2) : 1.4, z: sh.c && sh.c.pos ? +sh.c.pos.z.toFixed(2) : 11.0, layer: sh.c ? (sh.c.layer | 0) : 0,
  };
}
function saveGame(manual) {
  if (G.phase === 'title') return false;
  if (MASTER && !manual) return false;   // 마스터 모드는 자동 저장하지 않는다(일반 세이브 보호)
  ensureInv();
  const nextSaveRev = (Number(G.saveRev) || 0) + 1;   // P0 R3: 일반 저장은 saveRev 만 올린다(recoveryEpoch 는 그대로)
  const data = {
    v: Econ.SAVE_VERSION, at: Date.now(), saveRev: nextSaveRev, recoveryEpoch: Econ.currentRecoveryEpoch(G),
    saveName: G.saveName, name: G.storeName, money: Math.round(G.money), pt: Math.round(G.pt), day: G.day, dayElapsed: +G.dayElapsed.toFixed(1),
    // P0-05: 평판·별점·리뷰·순위·보안요원·프로모션·마감 상태 복원
    rep: +(G.rep || 0), rating: +(G.rating || 0), reviews: (G.reviews || []).slice(-60).map((r) => ({ ...r })),
    lastRank: G.lastRank != null ? G.lastRank : null, security: G.security || 0, promo: { ...(G.promo || {}) },
    lastDaySummary: G.lastDaySummary || null, dayClosed: G.dayClosed || 0,
    open: G.open, closing: !!G.closing, lastCall: !!G.lastCall, lastCallEmpty: !!G.lastCallEmpty,
    zones: { ...G.zones }, brands: [...G.brands], parkingCap: G.parkingCap,
    // MGD-006 1F A안 — 1F 단계 단일 권위 + 어느 구세이브 이관인지(SAVE_VERSION=2 유지, 선택 필드)
    f1Stage: Math.max(1, Math.min(F1_STAGES.length, Number(G.f1Stage) || 1)), f1Legacy: G.f1Legacy || null,
    floors: { ...G.floors }, restrooms: JSON.parse(JSON.stringify(G.restrooms)),
    transport: { ...G.transport }, loungeLevel: G.loungeLevel,
    decor: [...G.decor], cctv: [...G.cctv], popup: G.popup,
    cctvUnits: (G.cctvUnits || []).map(({ kind, x, y, z, yaw, floor, region }) => ({ kind, x, y, z, yaw, floor, region })),
    cctvStock: G.cctvStock || 0,
    props: (G.props || []).map(({ kind, x, y, z, yaw, floor, region, visible }) => ({ kind, x, y, z, yaw, floor, region, visible: visible !== false })),
    propStock: { ...(G.propStock || {}) },
    // Phase C — VIP 보상·특별 장식 해금 상태 (고유 키 중복 지급 방지 기록 포함)
    unlocked: [...(G.unlocked || [])],
    rewards: { ...(G.rewards || {}) },
    vipDone: G.vipDone || 0,
    vipSeq: G.vipSeq || 0,
    brandStyle: { ...(G.brandStyle || {}) },
    staff: {
      stocker: G.staff.stocker ? G.staff.stocker.grade : 0,
      booths: Object.fromEntries(Object.entries(G.boothStaff).map(([k, v]) => [k, v.grade])),
    },
    prices: { ...G.prices },
    reliefDay: G.reliefDay || 0,
    theme: G.theme, wholesale: { ...G.wholesale }, difficulty: G.difficulty, region: G.region,
    shelves: W.shelves.map((sh) => ({ id: sh.id, slots: sh.slotPid.slice() })),
    booths: W.booths.map((b) => ({ id: b.id, stock: b.rack.boxes.map((x) => ({ pid: x.productId, units: x.units })) })),
    stats: { ...G.stats },
    legacy: { ...(G.legacy || {}) },
    inv: serializeInv(),
    sale: { ...G.sale },
    quest: G.quest ? {
      day: G.quest.day, setId: G.quest.setId, claimed: !!G.quest.claimed, next: G.quest.next || null,
      goals: G.quest.goals.map((g) => ({ key: g.key, done: !!g.done })),
    } : null,
    character: { ...playerLook },
    // P0-05: 발주 대기 · 운반 중 · 바닥 박스 · 미결제 상품 · 진행 중 VIP 보존
    orders: G.orders.map((o) => ({ id: o.id || null, productId: o.productId, boothId: o.boothId, remaining: Math.max(0, +(o.at - G.time).toFixed(1)), retry: o.retry || 0, epoch: o.epoch != null ? o.epoch : null })),
    holding: G.holding ? { productId: G.holding.productId, units: G.holding.units } : null,
    floorBoxes: G.boxes.filter((b) => !b.booth).map((b) => ({ productId: b.productId, units: b.units, x: +b.group.position.x.toFixed(2), z: +b.group.position.z.toFixed(2), floor: b.floor !== undefined ? b.floor : 0 })),
    stockerCarry: (G.staff.stocker && G.staff.stocker.boxPid && G.staff.stocker.units > 0) ? { productId: G.staff.stocker.boxPid, units: G.staff.stocker.units, x: +G.staff.stocker.pos.x.toFixed(2), z: +G.staff.stocker.pos.z.toFixed(2), floor: G.staff.stocker.layer !== undefined ? G.staff.stocker.layer : 0 } : null,
    unpaid: collectUnpaid(),
    vipShopper: serializeVipShopper(),
  };
  // 안전 저장 — 직전 정상본(-prev)을 남기고, 직렬화·검증·쓰기 실패 시 기존 세이브를 유지한다.
  // P0 R2: v1 원본 백업 성공을 확인한 뒤에만 v2 로 덮어쓰며, 미래 버전 세이브는 덮어쓰지 않는다.
  // P0 R3: 메타(__mgd_tx_meta) 또는 본문 쓰기 실패 시 상태 플래그를 남기고 안전 중단(기존 저장본 유지).
  const res = Econ.writeSaveSafely(localStorage, saveKey(), data, { backupKey: saveBackupKey(), now: Date.now() });
  G.lastSaveResult = { ok: !!res.ok, reason: res.reason || null, at: Date.now(), attemptedSaveRev: nextSaveRev, saveRev: res.saveRev != null ? res.saveRev : null };
  if (!res.ok) {
    if (res.reason === 'storage' || res.reason === 'meta_storage' || res.reason === 'stringify' || res.reason === 'verify') G.saveBlocked = true;   // MGD-006 안 B: 실패 원인 변경(future_version·legacy_backup_failed) 시 기존 경고 오해제 방지
    else if (res.reason === 'future_version' || res.reason === 'legacy_backup_failed' || res.reason === 'legacy_backup_required') { G.saveRefused = true; G.saveRefuseReason = res.reason; }   // MGD-006 P1-1: 원본 보존형 저장 거부도 지속 경고·confirm 대상(saveRefused, 원본 보존 로직 무변경)
    G.saveMetaBlocked = res.reason === 'meta_storage';
    renderSaveBlockedUI();
    if (manual) {
      const msg = res.reason === 'legacy_backup_failed' || res.reason === 'legacy_backup_required'
        ? '저장할 수 없습니다 (구버전 세이브 백업 실패 — 기존 원본 보존)'
        : res.reason === 'future_version'
          ? '저장할 수 없습니다 (더 새로운 버전의 세이브는 덮어쓰지 않습니다)'
          : res.reason === 'meta_storage'
            ? '저장할 수 없습니다 (거래 메타 저장 실패 — 기존 저장본 유지)'
            : '저장할 수 없습니다 (브라우저 저장소 차단·용량 초과)';
      toast(msg, 'warn');
    }
    return false;
  }
  G.saveBlocked = false; G.saveMetaBlocked = false; G.saveRefused = false; G.saveRefuseReason = null; G.saveConfirmBlocked = false;   // MGD-006 P1-1·P1-2(R3): 정상 저장 완료 시 경고·차단 관련 상태 모두 초기화
  renderSaveBlockedUI();   // P1-1(R3): 성공 즉시 배너·버튼 라벨 해제
  G.saveRev = res.saveRev != null ? res.saveRev : nextSaveRev;   // 성공 시에만 리비전 확정
  G.lastSaveAt = Date.now();
  G.saveNote = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  updateSaveLabel();
  if (manual) toast('저장 완료 — 시작 화면의 <b>이어하기</b>로 불러올 수 있습니다');
  return true;
}
function markSave() {
  const now = performance.now();
  if (now - saveThrottle < 8000) return;
  saveThrottle = now;
  saveGame(false);
}
/* 즉시 저장 — 해금·배치·타임세일처럼 상태 변화를 놓치면 안 되는 순간에 쓰로톨을 건너뛰고 바로 직렬화한다 */
function markSaveNow() {
  saveThrottle = performance.now();
  return saveGame(false);   // ROOM-103 제안: 저장 성공/실패 반환(기존 호출자 무시 가능, 실패 시 호출부가 경고 가능)
}
function clearSave() {
  // P0 R2: 미래 버전 세이브는 새 게임으로도 덮어쓰지 않는다 (원본 보존)
  let _future = false;
  try {
    const raw = localStorage.getItem(saveKey());
    if (raw) { const d = JSON.parse(raw); if (d && Number(d.v) > Econ.SAVE_VERSION) _future = true; }
  } catch (e) {}
  if (_future) return;
  try { localStorage.removeItem(saveKey()); } catch (e) {}
  refreshStartScreen();
}
function refreshStartScreen() {
  const d = readSave();
  const resume = $('resumeBtn'), info = $('saveInfo'), start = $('startBtn');
  if (!resume) return;
  if (d) {
    resume.classList.remove('hidden');
    const when = new Date(d.at || Date.now());
    // Phase A — 세이브 슬롯 카드: 날짜 · 보유금 · 층 진행도
    const ORDER7 = ['1F', '2F', '3F', '4F', '5F', 'B1', 'B2'];
    const fl = d.floors || { '1F': true };
    const unlocked = ORDER7.filter((k) => fl[k]);
    const flTxt = unlocked.length ? `${unlocked.join(' · ')} (${unlocked.length}/7)` : '1F (1/7)';
    info.innerHTML = `<span class="save-slot-tag">SAVE SLOT</span><b class="save-slot-name">${d.saveName || '1호점 플레이'}</b>`
      + `<span class="save-slot-grid"><span>날짜</span><em>DAY ${d.day || 1}</em><span>보유금</span><em>${fmt(d.money || 0)}</em><span>층 진행</span><em>${flTxt}</em></span>`
      + `<span class="save-slot-date">${when.getMonth() + 1}월 ${when.getDate()}일 ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')} 저장 · ${(d.brands || ['lumiere']).length}개 브랜드 · ${DIFFICULTY[d.difficulty] ? DIFFICULTY[d.difficulty].label : '보통'}</span>`;
    if (d.difficulty) { diffChoice = d.difficulty; pickDiff(d.difficulty); }
  } else {
    resume.classList.add('hidden');
  }
  if (start) start.innerHTML = `${LANG === 'ko' ? '솔로로 시작' : LANG === 'ja' ? 'ソロで開始' : LANG === 'zh-Hans' ? '单人开始' : 'Start Solo'} <small>Enter</small>`;
}
function createBoothStaff(boothId, grade) {
  const b = W.booths.find((x) => x.id === boothId);
  if (!b) return null;
  const st = new Staff(GAME, 'cashier', grade);
  st.boothId = boothId;
  st.layer = b.mod.floor || 0;   // 층 코드 그대로 (B1 -1 · 3F 3 …)
  st.group.position.set(b.mod.cashier.x, b.floorY, b.mod.cashier.z);
  st.home = { x: b.mod.cashier.x, z: b.mod.cashier.z };
  G.boothStaff[boothId] = { grade, actor: st };
  return st;
}
function createStocker(grade) {
  const st = new Staff(GAME, 'stocker', grade);
  st.group.position.set(-9.3, 0, 8.7);
  st.home = { x: -9.3, z: 8.7 };
  G.staff.stocker = st;
  return st;
}
/* P0-04: 중복 ID 'cushion' 해체 — 소속(매대·부스·브랜드) 정보로 판별. 소속 불명은 변환하지 않고 보존한다. */
function resolveLegacyProductId(pid, ctx = {}) {
  if (pid !== 'cushion') return { pid };
  const shelfId = String(ctx.shelfId || '');
  const boothId = String(ctx.boothId || '');
  let brand = ctx.brand || null;
  if (!brand && boothId) { const b = W.booths.find((x) => x.id === boothId); brand = b ? b.brand : null; }
  if (shelfId.startsWith('bo_chic') || boothId === 'bo_chic' || brand === 'chic') return { pid: 'makeup_cushion' };
  if (shelfId.startsWith('bo_terra') || boothId === 'bo_terra' || brand === 'terra') return { pid: 'linen_cushion' };
  return { pid: 'cushion', unknown: true };
}
function migrateLegacySave(d) {
  return Econ.migrateSave(d, {
    resolveLegacyPid: resolveLegacyProductId,
    resolveLegacyPrice: (pid, v) => ({ makeup_cushion: v, linen_cushion: v }),
    now: Date.now(),
  });
}
function applySave(d) {
  // P0 R2: 미래 버전(v > SAVE_VERSION) 세이브는 강제 다운그레이드하지 않고 로드 거부
  if (!d || typeof d !== 'object' || Number(d.v) > Econ.SAVE_VERSION) { G.saveFutureBlocked = true; return false; }
  // P0-05/P0 R2: 구버전(v1) 원본을 일반/마스터 분리 백업 키에 1회 보존 (덮어쓰기 전)
  // 백업 실패 시에는 저장 시점(writeSaveSafely)에 재시도하고, 실패하면 v1 을 덮어쓰지 않는다.
  let _legacyBackup = { ok: true, action: 'not-legacy' };
  try { _legacyBackup = Econ.backupLegacySave(localStorage, saveKey(), saveBackupKey()); } catch (e) { _legacyBackup = { ok: false, action: 'error' }; }
  G.legacyBackupBlocked = Number(d.v) < Econ.SAVE_VERSION && (!_legacyBackup || _legacyBackup.ok !== true);
  // P0-04/P0-05: 구버전 세이브 마이그레이션 (멱등 — 반복 적용 해도 동일 결과)
  d = migrateLegacySave(d);
  // P0 R3: 저장 리비전·복구 세대 복원 (없는 구세이브는 0) — 일반 로드는 epoch 를 올리지 않는다
  G.saveRev = Number(d.saveRev) || 0;
  G.recoveryEpoch = Number(d.recoveryEpoch) || 0;
  if (d.character) { playerLook = { ...PRESETS.ceo_m, ...d.character, role: 'player' }; buildPlayerAvatar(); }
  G.saveName = d.saveName || '1호점 플레이';
  G.money = d.money ?? 50000; G.pt = d.pt ?? 0; G.day = d.day || 1; G.dayElapsed = d.dayElapsed || 0;
  // P0-05: 평판·별점·리뷰·순위·보안요원·프로모션·마감 상태 복원 (v1 세이브는 저장된 적이 없어 기본값 — 복구 불가 명시됨)
  G.rep = (d.rep != null) ? Number(d.rep) : 4.0;
  G.rating = (d.rating != null) ? Number(d.rating) : 4.0;
  G.reviews = Array.isArray(d.reviews) ? d.reviews.map((r) => ({ ...r })) : [];
  G.lastRank = d.lastRank != null ? d.lastRank : null;
  G.security = Number(d.security) || 0;
  G.promo = { active: !!(d.promo && d.promo.active), threshold: (d.promo && d.promo.threshold) || 100000, given: (d.promo && d.promo.given) || 0, spent: (d.promo && d.promo.spent) || 0 };
  G.lastDaySummary = d.lastDaySummary || null;
  G.dayClosed = Number(d.dayClosed) || 0;
  // P0 R2: 원장·통계를 먼저 hydrate — 이후 미결제 반환·overflow·이동 기록이 저장값 덮어쓰기로 소실되지 않는다
  G.stats = { ...JSON.parse(JSON.stringify(STATS_TEMPLATE)), ...(d.stats || {}) };
  G.legacy = { ...(d.legacy || {}) };
  // 기존 오염 stats.sales 는 근거 없이 복원하지 않고 legacy.salesMixed 로만 보존 (P0-02)
  if (G.stats.sales && G.legacy.salesMixed == null) G.legacy.salesMixed = G.stats.sales;
  G.stats.sales = 0;
  G.inv = Econ.hydrateInv(d.inv);
  if (!d.inv) { G.inv.dayStartMoney = G.money; G.inv.dayCashIn = 0; G.inv.dayCashOut = 0; }
  G.inv.recoveryEpoch = G.recoveryEpoch;
  // P0 R3: 롤백 이전에 메모리에 남아 있던 stale 예약 작업(다른 recoveryEpoch)은 세션에서 폐기한다
  {
    const _curEp = Econ.currentRecoveryEpoch(G);
    const _tBefore = (G.timers || []).length;
    G.timers = (G.timers || []).filter((t) => t && (t.epoch == null || t.epoch === _curEp));
    G.staleTimersDropped = (G.staleTimersDropped || 0) + (_tBefore - G.timers.length);
  }
  // P0 추가발견 B: B1 잠금 상태와 zones.food 일치 — B1 계약 전에는 food 구역을 활성화하지 않는다
  const _b1Open = !!(d.floors && d.floors['B1']);
  G.zones = { starter: true, fashion: false, food: _b1Open, floor2: !!d.zones?.floor2, floor3: !!d.zones?.floor3, floor4: !!d.zones?.floor4, floor5: !!d.zones?.floor5, b1: !!d.zones?.b1 };
  if (d.floors) G.floors = { '1F': true, '2F': !!d.floors['2F'], '3F': !!d.floors['3F'], '4F': !!d.floors['4F'], '5F': !!d.floors['5F'], 'B1': !!d.floors['B1'], 'B2': !!d.floors['B2'] };
  // ── MGD-006 1F A안: 1F 단계 상태 복원(단일 권위) + 구세이브 이관
  //   · 새 세이브(f1Stage 필드) → 저장된 단계/legacy 그대로
  //   · 구세이브 fashion=true(35,000원 결제) → stage4 완료권 무상 인정(추가 청구 0·재구매 0·중복 차감 0)
  //   · 구세이브 fashion 미보유 → 기존 starter 권리 보존(117.52㎡ 유지, legacy 'starter'·추가 청구 0)
  {
    const _f1 = resolveF1SaveState(d);
    G.f1Stage = _f1.f1Stage; G.f1Legacy = _f1.f1Legacy; G.f1LastTx = null;
    f1DeriveZones();                     // G.zones.fashion 은 여기서 파생(이중 권위 금지)
    f1ApplyWorld({ animate: false });    // 1F 가림막·단계 가구·콜라이더를 복원 단계에 맞춘다
  }
  G.restrooms = {};
  for (const [fid, v] of Object.entries(d.restrooms || {})) G.restrooms[fid] = { ...v };
  for (const def of FLOORS) { restState(def.id); syncRestroom(def.id); }
  if (G.zones.fashion) { W.openPartition('fashionW'); W.openPartition('fashionS'); W.openPartition('fashionN'); }
  if (G.zones.floor2) { W.openPartition('stairsL'); W.openPartition('stairsR'); W.setFloor2Lights(true); }
  for (const z of ['starter', 'fashion', 'floor2']) W.setZoneLights(z, !!G.zones[z]);
  if (W.setZoneLights) W.setZoneLights('food', true);   // 1F 뒤쪽 라운지 조명은 zones.food(식품관)와 무관하게 항상 켜 둔다
  G.parkingCap = d.parkingCap || 4;
  G.transport = { escalator: !!(d.transport && d.transport.escalator), elevator: !!(d.transport && d.transport.elevator) };
  G.loungeLevel = 1;   // 직원휴게실 제거 — 예전 세이브 값은 무시
  clearFreeItems();    // 이전 판(다른 세이브·맵)의 배치가 남지 않게 먼저 청소
  G.cctvUnits = Array.isArray(d.cctvUnits) ? d.cctvUnits.map((r) => ({ ...r })) : [];
  G.cctvStock = d.cctvStock || 0;
  G.props = Array.isArray(d.props) ? d.props.map((r) => ({ ...r })) : [];
  G.propStock = d.propStock || {};
  G.brandStyle = d.brandStyle || {};
  if (typeof restoreFreeItems === 'function') restoreFreeItems();
  if (W.applyBrandStyle) for (const [bid, st] of Object.entries(G.brandStyle)) W.applyBrandStyle(bid, st);
  if (G.transport.escalator) W.installEscalator();
  if (G.transport.elevator) W.installElevator();
  G.decor = new Set(d.decor || []);
  for (const id of G.decor) W.installDecor(id);
  G.cctv = new Set(d.cctv || []);
  for (const id of G.cctv) W.installCCTV(id);
  if (d.popup) {
    G.popup = d.popup;
    W.setPopupBrand(d.popup.name, d.popup.kor, d.popup.color);
    W.setPopupOpen(true);
  }
  try { syncPopupZone(); } catch (e) {}
  syncFloor2Gate();
  G.brands = new Set(d.brands && d.brands.length ? d.brands : ['lumiere']);
  // B1 잠금 상태면 food 브랜드 부스는 활성화하지 않는다 (P0 추가발견 B)
  for (const bid of G.brands) { const bb = BRAND_BY_ID[bid]; if (bb && bb.zone === 'food' && !_b1Open) continue; W.activateBooths(bid); }
  G.prices = { ...(d.prices || {}) };
  G.reliefDay = d.reliefDay || 0;
  G.wholesale = d.wholesale || { day: 0, map: {} };
  G.difficulty = d.difficulty || 'normal';
  G.region = d.region || 'city';
  if (W.setRegion) W.setRegion(G.region);
  syncPlacedRegion();     // 지역 복원 후 배치 소품 표시 여부 재계산
  G.day = d.day || 1;
  applySeason(true);
  if (G.floors['1F']) W.setFloorView(player.floor === 2 ? 2 : player.floor);
  applyTheme(d.theme || 'cream');
  // 진열 재고 복원
  for (const sh of W.shelves) sh.clearItems();
  for (const rec of d.shelves || []) {
    const sh = W.shelves.find((x) => x.id === rec.id);
    if (!sh) continue;
    (rec.slots || []).forEach((pid, i) => { if (pid) sh.addItem(false, pid, i); });
  }
  // 부스 창고 복원
  for (const b of W.booths) {
    for (const box of [...b.rack.boxes]) {
      b.group.remove(box.group);
      W.interactables = W.interactables.filter((o) => o !== box.mesh);
    }
    b.rack.boxes = [];
  }
  G.boxes = [];
  for (const rec of d.booths || []) {
    const b = W.booths.find((x) => x.id === rec.id);
    if (!b) continue;
    for (const it of rec.stock || []) addBoxToBooth(b, it.pid, it.units);
  }
  // 직원
  if (d.staff && d.staff.stocker) createStocker(d.staff.stocker);
  for (const [bid, grade] of Object.entries((d.staff && d.staff.booths) || {})) {
    if (W.booths.some((b) => b.id === bid && b.group.visible)) createBoothStaff(bid, grade);
  }
  syncBoothStaff();
  // P0-05: 직원 운반 중이던 상자 — 상품을 잃지 않게 직원 위치에 바닥 박스로 보존(직원이 다시 집어 진열)
  if (d.stockerCarry && d.stockerCarry.productId && d.stockerCarry.units > 0) {
    if (BY_ID[d.stockerCarry.productId]) spawnFloorBox(d.stockerCarry.productId, d.stockerCarry.units, d.stockerCarry.x || -9.3, d.stockerCarry.z || 8.7, d.stockerCarry.floor || 0);
    else Econ.overflowAdd(G, d.stockerCarry.productId, d.stockerCarry.units);
  }
  // P0-05: 발주 대기 — 남은 시간 그대로 재예약 (저장/새로고침 시 돈만 나가고 상품 소실 방지)
  // P0 R2: 재시도 횟수(retry)도 함께 보존 — 입고 실패 재시도가 저장/로드를 거쳐도 상한 유지
  G.orders = (d.orders || []).filter((o) => o && BY_ID[o.productId]).map((o) => ({ id: o.id || null, productId: o.productId, boothId: o.boothId, orderedAt: G.time, retry: Number(o.retry) || 0, epoch: o.epoch != null ? Number(o.epoch) : Econ.currentRecoveryEpoch(G), at: G.time + Math.max(0, Number(o.remaining) || 0) }));
  // P0-05: 플레이어가 운반 중인 박스
  G.holding = (d.holding && BY_ID[d.holding.productId] && d.holding.units > 0) ? { productId: d.holding.productId, units: d.holding.units } : null;
  if (typeof heldBox !== 'undefined' && heldBox) heldBox.visible = !!G.holding;
  updateCarry();
  // P0-05: 바닥 박스(booth=null) 보존
  for (const fb of d.floorBoxes || []) {
    if (!fb || !fb.productId) continue;
    if (BY_ID[fb.productId]) spawnFloorBox(fb.productId, Math.max(1, fb.units | 0), Number(fb.x) || 0, Number(fb.z) || 0, fb.floor || 0);
    else Econ.overflowAdd(G, fb.productId, Math.max(1, fb.units | 0));
  }
  // P0 R2: 미결제 상품(고객 장바구니·계산대 벨트) — uid 기준 1회만 반환, 원 매대 → 원 부스 → overflow 순서로 복원
  //   (이미 hydrate 한 G.inv/G.stats 위에 기록하므로 반환·통계 증가분이 저장값으로 덮이지 않는다)
  const _unpaid = d.unpaid || {};
  const _unpaidStat = { restored: 0, skipped: 0, overflow: 0, shelf: 0, booth: 0 };
  for (const it of [...(_unpaid.baskets || []), ...(_unpaid.belts || [])]) {
    if (!it || !it.pid) continue;
    let _uid = it.uid || null;
    if (!_uid) _uid = Econ.nextItemUid(G);          // uid 없는 구세이브 규격 — 새 uid 부여
    if (!Econ.markReturned(G, _uid)) { _unpaidStat.skipped += 1; continue; }   // 이미 판매·반환·손실된 uid — 중복 반환 금지
    const _sh = it.fromShelfId ? W.shelves.find((s) => s.id === it.fromShelfId) : null;
    let _shelfAdded = false;
    try {
      if (!BY_ID[it.pid]) {
        // 미등록 상품(소속 불명 포함) — 삭제하지 않고 overflow 에 보존
        returnUnits(it.pid, 1, 'load_unpaid', it.boothId || null);
        _unpaidStat.overflow += 1; _unpaidStat.restored += 1;
      } else {
        if (_sh && _sh.active && _sh.accepts && _sh.accepts(it.pid) && _sh.free() > 0 && _sh.addItem(false, it.pid)) {
          _shelfAdded = true;
          Econ.logMove(G, { pid: it.pid, qty: 1, uid: _uid, from: 'load_unpaid', to: 'shelf:' + _sh.id });
          _unpaidStat.shelf += 1;
        } else {
          const _res = returnUnits(it.pid, 1, 'load_unpaid', it.boothId || null);
          if (_res && _res.ok) _unpaidStat.booth += 1; else _unpaidStat.overflow += 1;
        }
        statsAdd('dayReturns', 1); statsAdd('returns', 1);
        _unpaidStat.restored += 1;
      }
    } catch (e) {
      // FB-012-FIX-01(공용 호출자 원자성): 물리 반환+원장 확정 전 실패 — 매대 추가·UID 마킹·통계를 원상복구하고 예외 전파
      if (_shelfAdded) {
        try {
          if (typeof _sh.takeItem === 'function') _sh.takeItem(it.pid);
          else if (Array.isArray(_sh.items) && _sh.items.length) {
            const m = _sh.items[_sh.items.length - 1];
            _sh.items.pop();
            if (m && m.userData && m.userData.slotIndex != null && Array.isArray(_sh.slotPid)) _sh.slotPid[m.userData.slotIndex] = null;
            if (_sh.group && _sh.group.remove) _sh.group.remove(m);
          }
        } catch (e2) { console.warn(e2); }
      }
      try { if (G.inv && G.inv.returned) delete G.inv.returned[_uid]; } catch (e2) { console.warn(e2); }
      throw e;
    }
  }
  G.unpaidRestoreStat = _unpaidStat;
  // P0-05: 진행 중 VIP 퍼스널 쇼퍼 복원 (uid·요청·전달 상태·누적 보너스 유지 → 중복 보상 방지)
  G.vipShopper = null;
  if (d.vipShopper) restoreVipShopper(d.vipShopper);
  G.sale = { active: false, until: 0, usedDay: 0, ...(d.sale || {}) };
  G.sale.active = false; G.sale.until = 0;   // 불러온 직후에는 항상 OFF (피크타임에 직접 켠다)
  if (W.setSaleMode) W.setSaleMode(false);
  // Phase C — VIP 보상·특별 장식 해금 상태 복원 (예전 세이브는 빈 값으로 시작)
  G.unlocked = new Set(Array.isArray(d.unlocked) ? d.unlocked : []);
  G.rewards = (d.rewards && typeof d.rewards === 'object') ? { ...d.rewards } : {};
  G.vipDone = d.vipDone || 0;
  G.vipSeq = d.vipSeq || 0;
  if (d.quest && QUEST_SETS[d.quest.setId]) {
    G.quest = newDayQuest(d.quest.day || G.day, d.quest.setId);
    G.quest.claimed = !!d.quest.claimed;
    G.quest.next = d.quest.next || null;
    for (const g of G.quest.goals) { const sv = (d.quest.goals || []).find((x) => x.key === g.key); if (sv) g.done = !!sv.done; }
  } else G.quest = newDayQuest(G.day, null);
  // P0-05: 마감 완료한 날을 불러오면 같은 날 재마감(인건비 중복) 불가 — 저장된 결산 모달을 그대로 보여준다
  const _sameDay = G.dayClosed === G.day;
  G.open = !!d.open && !_sameDay && !d.closing && !d.lastCall;
  G.closing = !!d.closing && !_sameDay;
  G.lastCall = !!d.lastCall && !_sameDay;
  G.lastCallEmpty = !!d.lastCallEmpty && G.lastCall;
  if (G.closing) { G.closeDeadline = 0; G.closeWallAt = performance.now() + 600; }   // P1-2: 복원 직후 stepSim 이 기존 마감 정산(endDay)으로 자연스럽게 이어받는다
  if (G.dayClosed === G.day) {
    G.phase = 'modal';
    if (G.lastDaySummary && $('mReceipt')) {
      $('mDay').textContent = G.day;
      $('mReceipt').innerHTML = dayReceiptHtml(G.lastDaySummary);
      try {
        const ranked = regionRanking(); const myRank = ranked.findIndex((r) => r.me) + 1;
        if ($('mRank')) $('mRank').innerHTML = rankRowsHtml(ranked, myRank, null);
        renderQuestPick();
      } catch (e) {}
      $('dayModal').classList.remove('hidden');
    }
  } else {
    G.phase = 'play';
    $('dayModal').classList.add('hidden');
  }
  setStoreName(d.name || 'MAISON LUMIÈRE');
  $('storeNameInput').value = G.storeName;
  rebuildNav();
  syncTower();
  for (const reg of G.registers) if (reg.world.pos) refreshPOS(reg);
  // 🏃 오픈런은 세이브에 저장하지 않고 날·조건으로 다시 세팅 (불러오기·새로고침 오류 0건)
  resetOpenRun();
  prepareOpenRunForDay();
  if (_glbBooted) preloadGLBsForFloor(currentFloorId());   // P0: 불러온 세이브의 현재 층 GLB 를 우선 로딩
  return true;
}

/* ================= 거리 풍경 (차량·행인) ================= */
function initStreet() {
  G.traffic = [];
  G.walkers = [];
  const P = L.parking;
  // Phase A: 차선 폭을 차량 폭(1.8m)보다 넓게(2.2m 간격) 잡고 상행(+x)·하행(-x)을 도로 반으로 분리.
  //   가장자리(+1.05)는 주차장 진입·이탈 차량 전용 정차 차선.
  const lanes = [
    { z: P.roadZ + 3.0, dir: 1 }, { z: P.roadZ + 5.2, dir: 1 },
    { z: P.roadZ + 7.2, dir: -1 }, { z: P.roadZ + 9.4, dir: -1 },
  ];
  const colors = ['#2c3a4a', '#8a2a2a', '#e8e8e4', '#3a3a40', '#5a6a7a', '#c9b18c', '#1f2a34', '#6a2f2f'];
  const perLane = [3, 3, 2, 2];   // 차선별 차량 수 — 같은 차선 안에서 20m 이상 간격으로 배치
  let ci = 0;
  lanes.forEach((lane, li) => {
    const n = perLane[li];
    for (let k = 0; k < n; k++, ci++) {
      const g = makeCar(colors[ci % colors.length]);
      if (ci % 7 === 3) {
        const sign = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.26), new THREE.MeshStandardMaterial({ color: 0xffcf4a, emissive: 0xffb020, emissiveIntensity: 0.5, roughness: 0.5 }));
        sign.position.set(0, 1.36, 0.2);
        g.add(sign);
      }
      g.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2;   // 차체 앞(+z)이 진행 축과 정확히 일치
      const x0 = -56 + (k * (112 / n)) + (Math.random() - 0.5) * 8;
      g.position.set(x0, 0, lane.z);
      scene.add(g);
      G.traffic.push({ group: g, x: x0, z: lane.z, lane: li, dir: lane.dir, speed: 6 + Math.random() * 4, curSpeed: 6 + Math.random() * 4 });
    }
  });
  // 보도·광장 행인
  const walkerN = G.region === 'town' ? 8 : G.region === 'plaza' ? 14 : 12;
  for (let i = 0; i < walkerN; i++) {
    const sidewalk = i < Math.round(walkerN * 0.66);
    // Phase A: 건너편 보도(도로 남쪽)와 광장 중앙 레인으로 분리 — 주차 칸·램프·화분을 가로지르지 않는다
    const w = new Walker(GAME, {
      x: sidewalk ? -40 + Math.random() * 80 : -14 + Math.random() * 28,
      z: sidewalk ? P.roadZ + 13.2 : 22.1 + Math.random() * 0.5,
      y: 0.17,
      dir: Math.random() < 0.5 ? 1 : -1,
      min: sidewalk ? -46 : -15.2,
      max: sidewalk ? 46 : 15.2,
    });
    G.walkers.push(w);
  }
}
/* ================= 상주 NPC — 보안요원 · 창고/배달 ================= */
const AMBIENT = [];
function initAmbientCrew() {
  const add = (model, x, z, yaw, mode = 'idle', patrol = null) => {
    const g = makePerson({ role: mode === 'walk' ? 'customer' : 'guard', model, sex: 'm', noModel: true });
    g.position.set(x, 0, z);
    g.rotation.y = yaw;
    scene.add(g);
    const rec = { group: g, mode, patrol, dir: 1, speed: 0.55 };
    AMBIENT.push(rec);
    return rec;
  };
  // 정문 안쪽 경비실 앞 — 손님을 맞는 보안요원 (순찰 레인 z 14.4와 3m 이상 떨어진 자리로 분리)
  add('sec_m_01', -3.6, 17.4, 0.35, 'idle');
  // 로비를 천천히 순찰하는 보안요원 — 팝업 카운터(z 18.1)와 겹쳐 카운터를 뚫고 다녔다(제보 27).
  //   로비 안쪽(z 14.4)으로 레인을 내려 팝업·포토존을 피해 걷게 한다.
  add('sec_m_01', -8.4, 14.4, -Math.PI / 2, 'walk', { from: -8.4, to: 8.4, z: 14.4 });
  // 창고 앞 배달·재고 담당 — d20: 예전 좌표(-14.3, 12.7)는 1F→2F 상행 에스컬레이터 발판( x -15~-13 · z 2.03~13.5 ) 한가운데라
  //   무릎 아래가 계단에 파묻힌 채 서 있었다(지으면 님 제보 사진의 빨간 체크셔츠 남자). 에스컬레이터 왼쪽 통로로 옮겼다.
  // 2026-12-19: 에스컬레이터 옆 통로(-16.3,12.7)에 서 있어 통행을 방해 → 외부 정문 광장 동쪽(배달 차량 대기 구역)으로 이동
  // 2026-12-21: 사용자 추가 지시로 정문 광장 동쪽 고정 상주 NPC(del_m_01) 1명 제거 — people.js 모델 정의는 진열 직원(stocker)용으로 유지
  // 안전장치: 혹시라도 에스컬레이터 램프 위에 서게 된 앰비언트 NPC 는 통로 밖으로 비켜 세운다
  for (const a of AMBIENT) {
    const px = a.group.position.x, pz = a.group.position.z;
    if (inRamp(px, pz) || inB1Ramp(px, pz)) a.group.position.x = px > 0 ? 16.4 : -16.4;
  }
}
function updateAmbient(dt) {
  if (!AMBIENT.length) return;
  const t = G.time * 0.001;
  for (const a of AMBIENT) {
    const ud = a.group.userData;
    if (!ud) continue;
    if (a.patrol) {
      const tx = a.dir > 0 ? a.patrol.to : a.patrol.from;
      const dx = tx - a.group.position.x;
      if (Math.abs(dx) < 0.1) {
        a.dir *= -1;
        // 원래 순찰 레인으로 천천히 복귀
        const dz0 = a.patrol.z - a.group.position.z;
        if (Math.abs(dz0) > 0.01) a.group.position.z += Math.sign(dz0) * Math.min(Math.abs(dz0), a.speed * 0.6 * dt);
      } else {
        const dirSign = Math.sign(dx);
        const px = a.group.position.x, pz = a.group.position.z;
        const step = Math.min(Math.abs(dx), a.speed * dt);
        // 순찰 중 전방 0.9m 레이 체크 — 콜라이더·손님·플레이어·다른 상주 NPC에 막히면 옆(z)으로 슬라이딩, 그래도 막히면 돌아선다
        const LOOK = 0.9;
        let blocked = nav.clearDist(0, px, pz, dirSign, 0, LOOK, 0.32) < LOOK - 1e-4;
        if (!blocked) {
          for (const c of G.customers) {
            if (!c.alive || c.layer !== 0) continue;
            const rx = c.pos.x - px, rz = c.pos.z - pz;
            const along = rx * dirSign;
            if (along > 0.05 && along < LOOK * 0.85 && Math.abs(rz) < 0.55) { blocked = true; break; }
          }
        }
        // 플레이어·다른 상주 NPC 근처로는 걸어 들어가지 않는다 (카메라 코앞 접근 방지)
        if (!blocked && player.floor === 0) {
          const rx = player.pos.x - px, rz = player.pos.z - pz;
          if (Math.hypot(rx, rz) < 1.1 && rx * dirSign > -0.2) blocked = true;
        }
        if (!blocked) {
          for (const b of AMBIENT) {
            if (b === a || !b.group) continue;
            const rx = b.group.position.x - px, rz = b.group.position.z - pz;
            if (Math.hypot(rx, rz) < 1.05 && rx * dirSign > -0.25) { blocked = true; break; }
          }
        }
        if (blocked) {
          if (a.side === undefined) a.side = 1;
          let slid = false;
          for (const s of [a.side, -a.side]) {
            const nz = pz + s * step;
            if (Math.abs(nz - a.patrol.z) > 0.95) continue;
            if (nav.pointFree(0, px, nz, 0.30) && nav.clearDist(0, px, nz, dirSign, 0, 0.7, 0.30) > 0.24) {
              a.group.position.z = nz; a.side = s; slid = true; break;
            }
          }
          if (!slid) { a.dir *= -1; a.side = -(a.side || 1); }
        } else {
          a.group.position.x += dirSign * step;
          const dz = a.patrol.z - pz;
          if (Math.abs(dz) > 0.01) {
            const nz = pz + Math.sign(dz) * Math.min(Math.abs(dz), a.speed * 0.4 * dt);
            if (nav.pointFree(0, a.group.position.x, nz, 0.30)) a.group.position.z = nz;
          }
        }
        // 모델 정면은 +Z — dx>0(동쪽)으로 걸으려면 yaw = +π/2
        a.group.rotation.y = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      poseHuman(ud, t, 'walk', dt);
    } else {
      poseHuman(ud, t, 'idle', dt);
    }
  }
  // 상주 NPC끼리·플레이어와 겹치지 않게 최소 간격 유지 — 경비원 두 명이 겹쳐 서거나 카메라 코앞까지 오던 현상 방지
  for (const a of AMBIENT) {
    const p = a.group.position;
    let ax = 0, az = 0;
    const push = (tx, tz, R, mul) => {
      let dx = p.x - tx, dz = p.z - tz;
      let d = Math.hypot(dx, dz);
      if (d < 1e-4) { dx = 1; dz = 0; d = 1; }   // 정확히 겹쳤을 때도 반드시 밀어낸다
      if (d < R) { const w = ((R - d) / R) * mul; ax += (dx / d) * w; az += (dz / d) * w; }
    };
    if (player.floor === 0) push(player.pos.x, player.pos.z, 1.05, 1.8);
    for (const b of AMBIENT) {
      if (b === a || !b.group) continue;
      push(b.group.position.x, b.group.position.z, 1.05, 1.0);
    }
    for (const c of G.customers) {
      if (!c.alive || c.layer !== 0) continue;
      push(c.pos.x, c.pos.z, 0.95, 0.9);
    }
    const len = Math.hypot(ax, az);
    if (len > 0.001) {
      const k = Math.min(1, len) * Math.min(1, dt * 8) * 0.9;
      const nx = p.x + ax * k, nz = p.z + az * k;
      if (nav.pointFree(0, nx, p.z, 0.28)) p.x = nx;
      if (nav.pointFree(0, p.x, nz, 0.28)) p.z = nz;
    }
  }
}

function updateStreet(dt) {
  if (!G.traffic) return;
  for (const v of G.traffic) {
    // 같은 차선 앞차와 최소 안전거리 유지 — 앞차가 가까우면 감속(겹침·추돌 방지)
    let gap = 1e9, leadSpeed = v.speed;
    for (const o of G.traffic) {
      if (o === v || o.lane !== v.lane) continue;
      const d = (o.x - v.x) * v.dir;
      if (d > 0 && d < gap) { gap = d; leadSpeed = o.curSpeed; }
    }
    const MIN_GAP = 4.8, HARD_GAP = 3.6;
    let want = v.speed;
    if (gap < MIN_GAP) want = Math.max(0, leadSpeed * Math.max(0, (gap - HARD_GAP) / (MIN_GAP - HARD_GAP)));
    v.curSpeed += (want - v.curSpeed) * Math.min(1, dt * 3.2);
    if (v.curSpeed < 0.02) v.curSpeed = 0;
    v.x += v.dir * v.curSpeed * dt;
    let wrap = false;
    if (v.dir > 0 && v.x > 62) { v.x = -62; wrap = true; }
    if (v.dir < 0 && v.x < -62) { v.x = 62; wrap = true; }
    if (wrap) {
      for (const o of G.traffic) {
        if (o === v || o.lane !== v.lane) continue;
        const d = (o.x - v.x) * v.dir;
        if (d > 0 && d < 7.0) v.x = o.x - v.dir * 7.2;
      }
      v.curSpeed = 0;
    }
    v.group.rotation.y = v.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    v.group.position.x = v.x;
    v.group.position.z = v.z;
  }
  // 주차 차량 콜라이더 — 행인이 차 사이에 끼지 않게 밀어낸다
  const carBoxes = G.walkers.length ? W.colliders.filter((c) => c.tag === 'parked-car') : [];
  const pushOutOfCars = (p) => {
    for (const b of carBoxes) {
      if (p.x > b.x1 - 0.4 && p.x < b.x2 + 0.4 && p.z > b.z1 - 0.4 && p.z < b.z2 + 0.4) {
        p.z = Math.min(p.z, b.z1 - 0.42);   // 차 앞(보도) 쪽으로
      }
    }
  };
  // 광장 행인 장애물(화분·가로수·벤치·볼라드·램프 옹벽) — 통과하지 못하게 충돌 푸시아웃
  if (!G._plazaObs) G._plazaObs = W.colliders.filter((c) => c.floor === 0 && ['planter', 'tree', 'bench', 'table', 'bollard', 'ramp-wall', 'sign-stand', 'fountain'].includes(c.tag));
  const pushOutOfPlazaObs = (p) => {
    for (const b of G._plazaObs) {
      if (p.x > b.x1 - 0.32 && p.x < b.x2 + 0.32 && p.z > b.z1 - 0.32 && p.z < b.z2 + 0.32) {
        const dzTop = Math.abs(p.z - (b.z2 + 0.34)), dzBot = Math.abs((b.z1 - 0.34) - p.z);
        p.z = dzTop <= dzBot ? b.z2 + 0.34 : b.z1 - 0.34;
      }
    }
  };
  for (const w of G.walkers) {
    // 발 높이 — 광장 포장(0.16m) / 건너편 인도(0.03m) / 차로·주차장(0.005m) 위에 정확히 밀착
    w.y = w.pos.z < 23.0 ? 0.17 : (w.pos.z > 49.5 ? 0.035 : 0.02);
    w.update(dt, G.time * 0.5);
    if (w.pos.z < 30) { pushOutOfPlazaObs(w.pos); w.pos.z = Math.max(21.3, Math.min(23.2, w.pos.z)); }
    pushOutOfCars(w.pos);
    // 오픈 중에는 가끔 매장으로 들어온다
    if (G.open && !G.closing && w.state === 'walk' && Math.abs(w.pos.x) < 9.4 && w.pos.z < 27 && Math.random() < dt * 0.10) {
      if (G.customers.length < custCap()) {
        w.dispose();
        G.walkers = G.walkers.filter((x) => x !== w);
        const child = Math.random() < 0.2;
        const c = new Customer(GAME, { child, vip: !child && Math.random() < vipChance(), shady: !child && Math.random() < diff().theft });
        // 문 앞에서 갑자기 나타나지 않게 — 분수 광장 쪽 먼 곳에서 걸어 들어온다
        c.group.position.set(Math.max(-9.4, Math.min(9.4, w.pos.x * 0.5)), 0, 29.0 + Math.random() * 6);
        c.layer = 0;
        G.customers.push(c);
        enterStore(c);
      }
    }
  }
  // 행인이 줄면 새로 보충
  if (G.walkers.length < walkerCap()) {
    const P = L.parking;
    const sidewalk = Math.random() < 0.7;
    const w = new Walker(GAME, {
      x: sidewalk ? -40 + Math.random() * 10 : -14 + Math.random() * 28,
      z: sidewalk ? P.roadZ + 13.2 : 22.1 + Math.random() * 0.5,
      y: 0.17,
      dir: 1, min: sidewalk ? -46 : -15.2, max: sidewalk ? 46 : 15.2,
    });
    G.walkers.push(w);
  }
}

/* ================= 환경설정 · 메뉴 ================= */
/* ================= d19: 저사양 최적화 모드 ================= */
let fullEnvMap;               // 원래 scene.environment (PMREM) — 저사양 OFF 때 복원
let fullEnvSaved = false;
const LOWSPEC_HEMI_BOOST = 1.9;
const LOWSPEC_AMB_BOOST = 2.2;
function applyLowSpecVisuals() {
  // ① 그림자 해상도 1024 → 512 (맵 교체 후 다음 프레임에 다시 굽는다)
  if (typeof W !== 'undefined' && W && W.sun && W.sun.shadow) {
    const sm = W.sun.shadow;
    const size = lowSpec ? SHADOW_LOWSPEC : SHADOW_FULL;
    if (sm.mapSize.x !== size) {
      sm.mapSize.set(size, size);
      if (sm.map) { try { sm.map.dispose(); } catch (e) {} sm.map = null; }
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    }
  }
  // ② 반사(환경맵) — 저사양에서는 PMREM 환경맵 반사를 끄고, 대신 실내 기본광(hemisphere·indoor ambient)을 올려
  //   밝기 저하(-9.8% 실측)를 보정한다 (P2 저사양 화면 어두움)
  if (!fullEnvSaved) { fullEnvMap = scene.environment; fullEnvSaved = true; }
  const wantEnv = lowSpec ? null : fullEnvMap;
  if (scene.environment !== wantEnv) scene.environment = wantEnv;
  if (typeof W !== 'undefined' && W && W.hemi) { const _h = hourNow(); W.hemi.intensity = (_h >= 19.6 ? 0.05 : _h >= 18.2 ? 0.12 : 0.2) * (lowSpec ? LOWSPEC_HEMI_BOOST : 1); }
  if (typeof W !== 'undefined' && W && W.indoorAmb) W.indoorAmb.intensity = 0.19 * (lowSpec ? LOWSPEC_AMB_BOOST : 1);
  // ③ 고비용 이펙트 — 블룸(후처리)은 postWanted() 로 이미 끄고, 날씨 파티클은 갱신을 줄인다
  if (typeof weatherFX !== 'undefined' && weatherFX) weatherFX.lowSpec = lowSpec;
  // ④ NPC 밀도 — 저사양으로 켜면 이미 상한을 넘은 행인만 정리(손님은 다음 스폰부터 상한 적용)
  if (lowSpec && typeof G !== 'undefined' && G && Array.isArray(G.walkers)) {
    while (G.walkers.length > walkerCap()) {
      const w = G.walkers.pop();
      if (w && w.dispose) w.dispose();
    }
  }
  syncLowSpecUI();
}
function setLowSpec(on, silent) {
  settings.lowSpec = !!on;
  lowSpec = !!on;
  saveSettings();
  applySettings();
  if (!silent) toast(lowSpec
    ? '<b>저사양 모드 ON</b> — 그림자 해상도·반사·후처리·NPC 밀도를 낮춰 프레임을 확보합니다'
    : '저사양 모드 OFF — 기본 화질로 돌아갑니다', lowSpec ? 'ok' : 'info');
  return lowSpec;
}
function toggleLowSpec() { return setLowSpec(!lowSpec); }
function syncLowSpecUI() {
  const b = $('btnLowSpec');
  if (b) {
    const sp = b.querySelector('span');
    if (sp) sp.textContent = lowSpec ? '저사양 ON' : '저사양';
    b.classList.toggle('on-air', lowSpec);
    b.setAttribute('aria-pressed', lowSpec ? 'true' : 'false');
  }
  const t = $('lowSpecToggle');
  if (t) t.checked = !!lowSpec;
}
function applySettings() {
  lowSpec = !!settings.lowSpec;
  setQuality(settings.quality || 'mid');
  audio.setVolume(settings.volume);
  audio.setEnabled(!settings.muted);
  applyHudFold();
  const qs = document.querySelectorAll('#qualitySeg button');
  qs.forEach((b) => b.classList.toggle('on', b.dataset.q === (settings.quality || 'mid')));
  const sr = $('sensRange'), vr = $('volRange'), mt = $('muteToggle');
  if (sr) { sr.value = settings.sens; $('sensVal').textContent = Number(settings.sens).toFixed(1) + '×'; }
  if (vr) { vr.value = settings.volume; $('volVal').textContent = Math.round(settings.volume * 100) + '%'; }
  if (mt) mt.checked = !!settings.muted;
  const sl = $('soundLabel');
  if (sl) sl.textContent = settings.muted ? '소리 OFF' : '소리 ON';   // 저장된 음소거 상태를 HUD에도 반영
  syncLowSpecUI();
}
function syncSettingsUI() { applySettings(); }
/* ===== 좌상단 HUD 1줄 접이식 ===== */
function applyHudFold() {
  const strip = $('hudStrip'), btn = $('hudFoldIco');
  if (!strip) return;
  strip.classList.toggle('hidden', !!settings.hudFold);
  if (btn) btn.textContent = settings.hudFold ? '⌄' : '⌃';
  const dot = $('hudFoldDot');
  if (dot) dot.classList.toggle('hidden', !settings.hudFold || !liveAlertList().length);
}
function toggleHudFold() {
  settings.hudFold = !settings.hudFold;
  saveSettings();
  applyHudFold();
}
function openSettings(pause) {
  if (pause && G.phase === 'play') {
    G.phase = 'paused';
    if (document.pointerLockElement) document.exitPointerLock();
  }
  $('settingsPanel').classList.remove('hidden');
  $('pauseActions').classList.toggle('hidden', !pause);
  applySettings();
}
function closeSettings() {
  $('settingsPanel').classList.add('hidden');
  if (G.phase === 'paused') { G.phase = 'play'; requestLock(); }
  if (G.phase === 'title') refreshStartScreen();
}
function returnToTitle() {
  const saved = saveGame(false);
  // P1-5: 일반 모드 저장 실패 시 퇴장 전 확인 — 취소하면 현재 화면을 유지해 다시 저장·재시도할 수 있다(quitGame 과 일관)
  if (!saved && !MASTER) {
    toast('저장하지 못했습니다 — 이전 저장본은 유지됩니다 (<b>K</b> 또는 [저장]으로 다시 시도)', 'warn');
    if (!confirm('저장하지 못한 채 타이틀로 나갈까요? 지금 진행한 내용은 사라지고 이전 저장본만 남습니다.')) return;
  }
  clearFloor();
  G.phase = 'title';
  G.started = false;
  $('hud').classList.add('hidden');
  $('dayModal').classList.add('hidden');
  $('tablet').classList.add('hidden');
  $('settingsPanel').classList.add('hidden');
  $('startScreen').classList.remove('hidden');
  if (document.pointerLockElement) document.exitPointerLock();
  refreshStartScreen();
  // P1-3: 저장 결과를 사실대로 안내 — 성공 토스트는 실제 저장 성공 시에만
  if (saved) toast('저장하고 타이틀로 나왔습니다');
  else if (MASTER) toast('마스터 모드는 자동 저장되지 않습니다 — 타이틀로 나왔습니다 (일반 세이브는 변경되지 않음)', 'info');
  else toast('저장하지 못한 채 타이틀로 나왔습니다 — 이전 저장본은 유지됩니다', 'warn');
}
function quitGame() {
  if (G.phase === 'title') { setTimeout(() => { try { window.close(); } catch (e) {} }, 250); return; }   // 타이틀에서는 저장할 진행 상태가 없다
  const saved = saveGame(false);
  if (saved) {
    toast('저장 완료 — 창을 닫아도 됩니다');
  } else if (MASTER) {
    toast('마스터 모드는 자동 저장되지 않습니다 — 일반 세이브는 변경되지 않습니다', 'info');
  } else {
    toast('저장하지 못했습니다 — 이전 저장본은 유지됩니다', 'warn');
    if (!confirm('저장하지 못한 채 창을 닫을까요? (이전 저장본은 유지됩니다)')) return;
  }
  setTimeout(() => { try { window.close(); } catch (e) {} }, 250);
}
function startNewGame(name) {
  // 이름에 master 를 넣고 시작하면 마스터 확인 모드 (일반 세이브는 건드리지 않는다)
  MASTER = WANT_MASTER || isMasterName(name);
  if (!MASTER && readSave() && !confirm('저장된 매장이 있습니다. 새 게임을 시작하면 저장을 덮어씁니다. 계속할까요?')) return;
  clearSave();
  if (G.started) {
    try { localStorage.setItem('mgd_preview_449c7bc_grand-dept-pending-name', name || ''); } catch (e) {}
    location.reload();
    return;
  }
  if (name) { $('storeNameInput').value = name; G.saveName = name; }
  startGame(false);
}
let modeChoice = 'solo';
let diffChoice = 'normal';
let regionChoice = 'city';
function pickRegion(id) {
  regionChoice = id;
  document.querySelectorAll('.mode-card[data-region]').forEach((b) => b.classList.toggle('on', b.dataset.region === id));
}
function applyRegion(id) {
  G.region = id || 'city';
  if (W.setRegion) W.setRegion(G.region);
  syncPlacedRegion();
  rebuildNav();
}
function pickDiff(d) {
  diffChoice = d;
  document.querySelectorAll('.mode-card[data-diff]').forEach((b) => b.classList.toggle('on', b.dataset.diff === d));
}
let roomCodeValue = '';
function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  roomCodeValue = out;
  for (const id of ['roomCode', 'roomCode2']) { const el = $(id); if (el) el.textContent = out; }
  try { localStorage.setItem('mgd_preview_449c7bc_grand-dept-room', out); } catch (e) {}
  toast(`초대 코드 <b>${out}</b> 발급 — 복사해서 친구에게 보내세요`);
  return out;
}
function copyRoomCode() {
  const code = roomCodeValue || ($('roomCode') ? $('roomCode').textContent : '');
  if (!code || code === '------') { toast('먼저 코드를 발급하세요', 'warn'); return; }
  try { navigator.clipboard.writeText(code); toast(`초대 코드 <b>${code}</b> 복사 완료`); }
  catch (e) { toast(`초대 코드 ${code} — 길게 눌러 복사하세요`); }
}
function tryJoinCode(v) {
  const code = (v || '').trim().toUpperCase();
  if (code.length !== 6) { toast('방 코드 6자리를 입력하세요', 'warn'); return; }
  toast(`코드 <b>${code}</b> 확인 — 정적 웹 데모라 실시간 멀티 동기화는 서버 연동 후 지원됩니다`, 'info');
}
function pickMode(mode) {
  modeChoice = mode;
  document.querySelectorAll('.mode-card').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  const note = $('modeNote');
  const btn = $('startBtn');
  const inv = $('inviteBox');
  if (inv) inv.classList.toggle('hidden', mode === 'solo');
  if (mode !== 'solo' && !roomCodeValue) makeRoomCode();
  if (mode === 'solo') {
    note.classList.remove('warn');
    note.innerHTML = '현재 정적 웹 데모에서는 <b>솔로</b> 모드만 실동작합니다. 멀티·오픈 서버는 전용 서버와 Unity/Steamworks 연동이 준비되면 열립니다.';
    btn.innerHTML = '솔로로 시작 <small>Enter</small>';
  } else {
    note.classList.add('warn');
    note.innerHTML = `<b>${mode === 'multi' ? '멀티 (친구 초대)' : '오픈 서버'}</b>는 아직 열려 있지 않습니다. 전용 서버와 Unity/Steamworks 연동이 필요해 이 데모에서는 <b>솔로</b>로 플레이합니다.`;
    btn.innerHTML = '솔로로 체험하기 <small>Enter</small>';
  }
}

/* ================= 루프 ================= */
const clock = new THREE.Clock();
let hudTick = 0;
let frameNo = 0;
/* 엘리베이터 자동 슬라이딩 도어 — 플레이어·손님이 문 앞(2.6m)에 오면 열리고, 멀어지면 닫힌다
   d20: 닫힌 문은 가동 콜라이더(elevator-door)가 막고, 문이 열리면 풀어서 카 안으로 걸어 들어갈 수 있게 한다. */
function updateElevatorDoors(dt) {
  const sets = W.elevatorDoorSets;
  if (!sets || !sets.length) return;
  const pad = W.elevatorPad || { x: -12.45, z: -2.5 };
  for (const st of sets) {
    let target = 0;
    if (player.floor === st.floor && Math.hypot(player.pos.x - pad.x, player.pos.z - pad.z) < 2.6) target = 1;
    if (!target) {
      for (const c of G.customers) {
        if (!c.alive || (c.layer === undefined ? 0 : c.layer) !== st.floor) continue;
        if (Math.hypot(c.pos.x - pad.x, c.pos.z - pad.z) < 1.9) { target = 1; break; }
      }
    }
    st.open += (target - st.open) * Math.min(1, dt * 5.5);
    if (st.open < 0.002 && target === 0) st.open = 0;
    st.group.position.z = st.closedZ + (st.openZ - st.closedZ) * st.open;
    if (st.pocketX) st.group.position.x = -st.pocketX * st.open;   // 문틀 뒤 포켓으로 밀어 넣어 패널·프레임을 가리지 않는다
    st.group.visible = st.open < 0.9;
  }
  const cols = W.elevatorDoorCols;
  if (cols && cols.length) {
    const openByFloor = {};
    for (const st of sets) openByFloor[st.floor] = Math.max(openByFloor[st.floor] || 0, st.open);
    let changed = false;
    for (const dc of cols) {
      const act = !((openByFloor[dc.floor] || 0) > 0.35);
      if (dc.col.active !== act) { dc.col.active = act; changed = true; }
    }
    if (changed) rebuildNav();
  }
}

function stepSim(dt, realExtra = 0) {
  // P1-4: realExtra = 저프레임 보정분(실시간 기준) — 입고·오픈런·타임세일 같은 G.time 타이머가 dt 0.1s 상한에 묶여
  //   실제 시간보다 과도하게 느려지지 않게 한다(정상 60fps·QA simulate(dt) 호출은 0).
  const adv = dt + realExtra;
  G.time += adv;
  updateSaleTimer();       // 피크타임 타임세일 45초 만료 시 자동 종료(가격·간판 원복)
  if (G.open) G.dayElapsed += dt;
  if (G.open && G.dayElapsed >= G.dayLength && G.phase === 'play') {
    // 22:00 영업 종료 — 시계는 22:00에 멈춘다. 신규 입장만 막고, 남은 손님은 계산 후 알아서 퇴장.
    //   결산 모달은 플레이어가 HUD [영업 마감] 버튼(또는 Shift+C)을 직접 눌러야 열린다.
    G.dayElapsed = G.dayLength;
    G.open = false; G.lastCall = true;
    if (G.sale.active) setSale(false, true);
    toast('22:00 영업 종료 — 남은 손님 응대를 마친 뒤 <b>[영업 마감]</b> 버튼으로 결산하세요', 'info');
    updateHUD(true); markSave();
  }
  if (G.lastCall && G.phase === 'play' && !G.customers.length) G.lastCallEmpty = true;
  if (G.closing && G.phase === 'play' && !G.lastCall && (G.customers.length === 0 || G.time > G.closeDeadline || (G.closeWallAt && performance.now() > G.closeWallAt))) { G.closing = false; G.lastCall = false; G.lastCallEmpty = false; G.closeWallAt = 0; endDay(); }
  // 예약 작업 — P0 R3: 예약 시점 epoch 와 현재 recoveryEpoch 가 다르면 롤백 이전 stale 콜백 폐기,
  //   MGD-009: 취소된 타이머(cancelled)는 실행하지 않는다.
  for (let i = G.timers.length - 1; i >= 0; i--) {
    if (G.time >= G.timers[i].at) {
      const t = G.timers.splice(i, 1)[0];
      if (t.cancelled) continue;
      if (t.epoch != null && t.epoch !== Econ.currentRecoveryEpoch(G)) { G.staleTimersDropped = (G.staleTimersDropped || 0) + 1; continue; }
      try { t.fn(); } catch (e) { console.warn(e); }
    }
  }
  // 발주 → 배송 (P0 R2: 입고 실패 시 주문을 먼저 삭제하지 않는다 — 재시도 후 overflow 로 상품 보존)
  // P0 R3: 활성 주문은 복구 시 새 recoveryEpoch 로 재바인딩된다 — 구 세대 stale 주문은 차단
  for (let i = G.orders.length - 1; i >= 0; i--) {
    const o = G.orders[i];
    if (!o || G.time < o.at) continue;
    if (o.epoch != null && o.epoch !== Econ.currentRecoveryEpoch(G)) { G.staleOrdersBlocked = (G.staleOrdersBlocked || 0) + 1; continue; }
    if (deliverBox(o.boothId, o.productId, o.id || null)) { G.orders.splice(i, 1); continue; }
    o.retry = (o.retry || 0) + 1;
    if (o.retry < ORDER_DELIVER_RETRY_MAX) { o.at = G.time + ORDER_DELIVER_RETRY_GAP; continue; }
    // 재시도에도 입고 불가 — 결제한 상품을 삭제하지 않고 안전한 임시 보관(overflow)으로 보존
    G.orders.splice(i, 1);
    ensureInv();
    const _op = BY_ID[o.productId];
    const _oqty = _op ? _op.qty : 1;
    Econ.overflowAdd(G, o.productId, _oqty);
    Econ.logMove(G, { pid: o.productId, qty: _oqty, tx: o.id || null, from: 'order', to: 'overflow', reason: 'deliver_failed' });
    statsAdd('dayReturnsOverflow', _oqty);
    toast(`<b>${_op ? _op.short : o.productId}</b> 입고 실패 — 임시 보관(overflow)으로 보존했습니다`, 'warn');
  }
  processFill();
  if (G.time - (G.questTick || 0) > 0.4) { G.questTick = G.time; checkQuest(); }
  // 차량 · 손님 스폰
  const now = G.time;
  if (G.phase === 'play' && G.open && !G.closing && now >= G.nextCarAt && G.customers.length < (lowSpec ? 6 : 10)) {
    if (spawnCarGroup()) {
      const traffic = 1 + (G.popup ? G.popup.traffic : 0) + (G.sale.active ? 1.3 : 0) + (G.parkingCap - 4) * 0.1;
      G.nextCarAt = now + Math.max(2.6, (9.5 / traffic) * (0.75 + Math.random() * 0.6));
    } else G.nextCarAt = now + 2.5;
  }
  updateCars(dt);
  updateCustomers(dt, G.time);
  updateRegisters(dt);
  updateStocker(dt);
  updateBoothStaff(dt);
  updateFloorSales();
  updateTrouble(dt);
  updateSecurityEvents(dt);
  updateVipShopper(dt);
  updateOpenRun(dt);
  updatePopupZone(dt);
  advanceQueues();
  if (G.time % 1 < adv) renderAlertBar();
  for (const reg of G.registers) if (reg.active) layoutQueue(reg);
  queueWatchdog(dt);
}
/* 계산대 바닥 마커 펄스 — 손님이 오면 더 밝게·크게 숨쉬듯 */
function updateCheckoutMarkers(t = G.time) {
  for (const reg of G.registers) {
    const mk = reg.world && reg.world.marker;
    if (!mk || !mk.root.visible) continue;
    const waiting = !!reg.customer;
    const queued = !!(reg.q && reg.q.length);
    const pulse = 0.5 + 0.5 * Math.sin(t * (waiting ? 5.2 : 2.4));
    const base = waiting ? 0.95 : queued ? 0.8 : 0.62;
    mk.discMat.opacity = base * (0.72 + 0.28 * pulse);
    const sc = (waiting ? 1.12 : 1) + (waiting ? 0.06 : 0.02) * pulse;
    mk.disc.scale.set(sc, sc, 1);
    // 머리 위 안내 표지 — 컴팩트(0.88×0.22). 가까이(4.5m 이내) 왔거나 계산대가 사용 중(대기/스캔)이면 숨긴다
    const pd = Math.hypot(player.pos.x - reg.def.player.x, player.pos.z - reg.def.player.z);
    const sameFloor = player.floor === (reg.def.floor || 0);
    const near = sameFloor && pd < 4.5;
    const busy = waiting || queued;
    mk.label.visible = !(near || busy);
    mk.labelMat.opacity = 0.92;
    mk.label.position.y = 1.62 + 0.015 * pulse;
  }
}
let QA_CAM = null;
/* P1-4: 저프레임(dt 0.1s 상한)에서 G.time 이 실시간의 일부만 흐르던 문제 보정.
   정상 프레임(rawDt ≤ 0.1s)은 0, 한 프레임 최대 0.6s 보정(긴 프레임 정체 후에도 타이머가 생기를 잃지 않게). */
function simTimeExtra(rawDt, dt) {
  if (rawDt <= dt) return 0;
  if (G.phase !== 'play' && G.phase !== 'tablet') return 0;
  return Math.min(0.6, rawDt - dt);
}
function animate() {
  const rawDt = clock.getDelta();
  const dt = Math.min(0.1, rawDt);
  // 저프레임(헤드리스·저사양)에서도 영업 시계는 실제 시간만큼 흐른다 — dt 상한(0.1s)에 잘려 10:00 에 멈춘 듯 보이던 문제 보완
  if (G.open && rawDt > dt && rawDt < 1.2 && (G.phase === 'play' || G.phase === 'tablet')) G.dayElapsed = Math.min(G.dayLength, G.dayElapsed + (rawDt - dt));
  if (G.phase === 'play' || G.phase === 'tablet' || G.phase === 'modal' || G.phase === 'paused') {
  if (G.phase === 'play' || G.phase === 'tablet') { drainRepath(2); stepSim(dt, simTimeExtra(rawDt, dt)); }
  }
  if (G.phase === 'play') updatePlayer(dt);
  for (const c of G.customers) if (!c.moving) c.update(0.0001, G.time * 0.001);
  // 카메라
  if (QA_CAM) {
    camera.position.set(QA_CAM[0], QA_CAM[1], QA_CAM[2]);
    camera.lookAt(QA_CAM[3], QA_CAM[4], QA_CAM[5]);
    camera.rotation.z = 0;
  } else if (G.placing) {
    placeCamera();
    updatePlacementGhost();
  } else if (G.phase === 'title') {
    camera.fov = 70;
    camera.updateProjectionMatrix();
    // 타이틀 라이브 배경 — 아트리움 주변을 천천히 유영
    const a = G.time;
    camera.position.set(0.7 + Math.sin(a * 0.07) * 1.6, 1.82 + Math.sin(a * 0.11) * 0.04, 12.5 + Math.cos(a * 0.07) * 0.5);
    camera.rotation.y = Math.sin(a * 0.06) * 0.26;
    camera.rotation.x = -0.075 + Math.sin(a * 0.09) * 0.02;
    camera.rotation.z = 0;
  } else if (player.third) {
    applyThirdPersonCamera();
  } else {
    applyFirstPersonCamera();
  }
  // 손에 든 상자 (1인칭 뷰모델) — 3인칭에서는 아바타 가슴 앞 소품으로 따로 보여 준다
  if (heldBox.visible) {
    const sway = Math.sin(player.walkPhase * 0.9) * 0.012;
    heldBox.position.set(0.33 + sway, -0.42 - player.bob * 0.5, -0.6);
    heldBox.rotation.z = 0.05 + Math.sin(player.walkPhase * 0.9) * 0.02;
  }
  const regNear = currentRegister();
  scannerVM.visible = !!regNear && G.phase === 'play' && !player.third;
  vm.visible = !player.third;
  heldBox.visible = !!G.holding && !player.third;   // 3인칭에서는 뷰모델 상자를 끄고 아바타 손에 든 상자를 쓴다
  if (scannerVM.visible) scannerVM.position.set(0.40, -0.34 - player.bob * 0.4, -0.58);
  if (PF.active) { updateFreePlace(); updateHoverUI(); }
  else if (G.phase === 'play') { if ((frameNo & 1) === 0 || !G.hover) pickHover(); updateHoverUI(); }
  // 진열대 하이라이트
  for (const s of W.shelves) {
    if (!s.hlMat) continue;
    let target = 0;
    if (!s.active) target = 0;
    else if (G.hover && G.hover.kind === 'shelf' && G.hover.shelf === s) target = G.holding && G.holding.productId === (s.productId || s.tier) ? 0.45 : 0.2;
    else if (G.holding && G.holding.productId === (s.productId || s.tier) && s.free() > 0) target = 0.14;
    else if (!G.holding && s.free() > 0) target = 0.06 + Math.sin(G.time * 2 + s.slots[0].z) * 0.02;
    s.hlMat.opacity += (target - s.hlMat.opacity) * Math.min(1, dt * 8);
    s.highlight.visible = s.hlMat.opacity > 0.004 && s.active;
  }
  if (G.phase !== 'title') { updateStreet(dt); updateAmbient(dt); }
  // S1: 상자 하이라이트 껍질 숨쉬기 — 조준 중인 상자는 더 밝게
  for (const b of G.boxes) {
    if (!b.haloMat) continue;
    const t = (G.hover && G.hover.box === b) ? 0.38 : 0.15 + Math.sin(G.time * 2.6) * 0.045;
    b.haloMat.opacity += (t - b.haloMat.opacity) * Math.min(1, dt * 8);
  }
  updateElevatorDoors(dt);
  updateCheckoutMarkers(G.time);
  // d19: 저사양 모드에서는 날씨 파티클(수백 개 위치 갱신)을 3프레임에 한 번만 돌린다
  if (!lowSpec) weatherFX.update(dt, player.pos);
  else if (frameNo % 3 === 0) weatherFX.update(dt * 3, player.pos);
  // 문 근처
  // 자동문 감지 — 문 앞 5.5m·폭 8m 안이면 미리 열린다(코앞에서 반응하던 것을 앞당김)
  const doorNear = (Math.abs(player.pos.z - 19.6) < 5.5 && Math.abs(player.pos.x) < 8.2)
    || G.customers.some((c) => Math.abs(c.pos.x) < 3.4 && c.pos.z > 12.5 && c.pos.z < 21.5);
  W.update(dt, G.time, player.pos, doorNear);
  hudTick += rawDt;
  if (hudTick > 0.2) { hudTick = 0; if (G.phase !== 'title') { updateHUD(); applySkyTime(); } }
  if (G.phase === 'play' && !WARMUP.done && frameNo % 30 === 0) warmupShadersStep();
  updatePlayerAvatar(dt);
  if (renderer.shadowMap.enabled && frameNo % (lowSpec ? 12 : 6) === 0) {
    // 움직이는 것이 없으면 그림자 맵을 3배 간격으로만 갱신 (정지 상태 스터터 제거)
    const busy = (G.phase === 'play' && player.moving) || (G.customers && G.customers.some((c) => c.moving));
    if (busy || frameNo % (lowSpec ? 36 : 18) === 0) renderer.shadowMap.needsUpdate = true;
  }
  if (usePost) composer.render(); else renderer.render(scene, camera);
  frameNo++;
  requestAnimationFrame(animate);
}



/* ================= 사장님 캐릭터 커스터마이저 (실사 비율 Rocketbox) ================= */
const CHAR = { open: false, look: null, host: null };
// 미리보기 스테이지 — 시작 화면 패널과 태블릿 '사장님' 탭이 같은 캔버스를 나눠 쓴다
const STAGE = { canvas: null, renderer: null, scene: null, cam: null, obj: null, mixer: null, raf: 0, yaw: 0.55, drag: false, lastX: 0, look: null, host: null };

// 모델 선택 그룹 (전부 실사 7~8등신)
const CHAR_GROUPS = [
  ['정장 · 비즈니스', ['biz_m_01', 'biz_m_02', 'biz_f_01', 'biz_f_02']],
  ['캐주얼 · 남성', ['m_adult_01', 'm_adult_02', 'm_adult_03', 'm_adult_05']],
  ['캐주얼 · 여성', ['f_adult_01', 'f_adult_02', 'f_adult_03', 'f_adult_05']],
];

function ensureStage() {
  if (STAGE.renderer) return STAGE;
  const cv = document.createElement('canvas');
  cv.width = 320; cv.height = 420;
  cv.id = 'charCanvas';
  cv.className = 'char-canvas';
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.setSize(320, 420, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.18;
  STAGE.canvas = cv; STAGE.renderer = r;
  STAGE.scene = new THREE.Scene();
  STAGE.scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a48, 2.6));
  const key = new THREE.DirectionalLight(0xfff2dc, 3.6); key.position.set(2.2, 3.4, 2.6); STAGE.scene.add(key);
  const rim = new THREE.DirectionalLight(0xcddfff, 1.4); rim.position.set(-2.4, 2.0, -1.6); STAGE.scene.add(rim);
  const fill = new THREE.DirectionalLight(0xffe8cc, 1.1); fill.position.set(0, 0.6, 3.2); STAGE.scene.add(fill);
  STAGE.cam = new THREE.PerspectiveCamera(30, 320 / 420, 0.05, 40);
  STAGE.cam.position.set(0, 1.06, 3.55);
  STAGE.cam.lookAt(0, 0.94, 0);
  cv.addEventListener('pointerdown', (e) => { STAGE.drag = true; STAGE.lastX = e.clientX; try { cv.setPointerCapture(e.pointerId); } catch (err) {} });
  cv.addEventListener('pointermove', (e) => { if (!STAGE.drag) return; STAGE.yaw += (e.clientX - STAGE.lastX) * 0.012; STAGE.lastX = e.clientX; });
  cv.addEventListener('pointerup', () => { STAGE.drag = false; });
  cv.addEventListener('pointercancel', () => { STAGE.drag = false; });
  return STAGE;
}

function mountStage(host) {
  ensureStage();
  if (!host) return;
  STAGE.host = host;
  if (STAGE.canvas.parentElement !== host) host.insertBefore(STAGE.canvas, host.firstChild);
  host.classList.add('has-canvas');
  refreshCharPreview();
  cancelAnimationFrame(STAGE.raf);
  stageLoop();
}
function unmountStage() {
  cancelAnimationFrame(STAGE.raf);
  STAGE.raf = 0;
  STAGE.host = null;
}
function stageLoop() {
  const dt = 1 / 60;
  if (!STAGE.drag) STAGE.yaw += dt * 0.5;
  if (STAGE.obj) STAGE.obj.rotation.y = STAGE.yaw;
  if (STAGE.mixer) STAGE.mixer.update(dt);
  if (STAGE.renderer && STAGE.scene && STAGE.cam) STAGE.renderer.render(STAGE.scene, STAGE.cam);
  STAGE.raf = requestAnimationFrame(stageLoop);
}
function refreshCharPreview() {
  ensureStage();
  if (STAGE.obj) {
    STAGE.scene.remove(STAGE.obj);
    STAGE.obj.traverse((o) => { if (o.isMesh && o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose && m.dispose()); } });
    STAGE.obj = null; STAGE.mixer = null;
  }
  const look = CHAR.look || playerLook;
  const made = buildPreviewModel({ ...look, role: 'player' });
  if (!made) {
    const host = STAGE.host;
    if (host && !host.querySelector('.note.loading')) host.insertAdjacentHTML('beforeend', '<div class="note loading">실사 모델을 불러오는 중입니다…</div>');
    setTimeout(refreshCharPreview, 400);
    return;
  }
  const ld = (STAGE.host || $('charPanel') || document).querySelector?.('.note.loading');
  if (ld && ld.remove) ld.remove();
  STAGE.obj = made.obj; STAGE.mixer = made.mixer;
  STAGE.scene.add(STAGE.obj);
}

function charPanelEl() {
  let el = $('charPanel');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'charPanel';
  el.className = 'panel hidden';
  el.innerHTML = `
    <div class="panel-head">
      <div><div class="p-kicker">OWNER CHARACTER · ROCKETBOX</div><h2>사장님 캐릭터 꾸미기</h2></div>
      <button id="charClose" class="close-btn" aria-label="닫기">✕</button>
    </div>
    <div class="char-body">
      <div class="char-stage" id="charStage"><div class="hint">드래그해서 돌려보세요</div></div>
      <div class="char-controls" id="charControls"></div>
    </div>
    <div class="char-foot">
      <button id="charReset" class="mini-btn">기본값</button>
      <button id="charSave" class="cta small">이 모습으로 저장</button>
    </div>`;
  $('app').appendChild(el);
  $('charClose').addEventListener('click', closeCustomizer);
  $('charReset').addEventListener('click', () => { CHAR.look = normalizeLook({ ...PRESETS.ceo_m, role: 'player' }); renderCharControls(); refreshCharPreview(); });
  $('charSave').addEventListener('click', saveCharacter);
  return el;
}

function presetList() {
  return CHAR_GROUPS.map(([title, ids]) => [title, ids.map((id) => [id, PRESETS[id]]).filter(([, p]) => !!p)]);
}

/* 모델 칩 컨트롤 — 실사 모델은 의상·머리가 텍스처로 고정이라 '모델'을 고른다 */
function renderCharControls(box) {
  box = box || $('charControls');
  if (!box) return;
  const L = CHAR.look || playerLook;
  box.innerHTML = '';
  const note = document.createElement('div');
  note.className = 'char-note';
  note.innerHTML = '실사 비율(Rocketbox 7~8등신) 모델입니다. 키·체형·의상이 실제 사람 비율 그대로이며, 모델을 고르면 바로 바뀝니다.';
  box.appendChild(note);
  for (const [title, list] of presetList()) {
    const row = document.createElement('div');
    row.className = 'char-row';
    row.innerHTML = `<b>${title}</b>`;
    const wrap = document.createElement('div');
    wrap.className = 'chip-row';
    for (const [id, pr] of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (L.model === pr.model ? ' on' : '');
      b.textContent = pr.label;
      b.addEventListener('click', () => {
        CHAR.look = normalizeLook({ ...pr, role: 'player' });
        renderCharControls(box);
        refreshCharPreview();
      });
      wrap.appendChild(b);
    }
    row.appendChild(wrap);
    box.appendChild(row);
  }
  const info = document.createElement('div');
  info.className = 'char-note dim';
  info.innerHTML = `현재 모델 · <b>${(PRESETS[L.model] && PRESETS[L.model].label) || L.model}</b>`;
  box.appendChild(info);
}

function openCustomizer() {
  const el = charPanelEl();
  CHAR.look = normalizeLook({ ...playerLook, role: 'player' });
  el.classList.remove('hidden');
  CHAR.open = true;
  renderCharControls($('charControls'));
  mountStage($('charStage'));
}

function closeCustomizer() {
  const el = $('charPanel');
  if (el) el.classList.add('hidden');
  CHAR.open = false;
  unmountStage();
}

function saveCharacter() {
  const look = normalizeLook({ ...CHAR.look, role: 'player' });
  settings.character = { model: look.model, sex: look.sex };
  saveSettings();
  playerLook = look;
  buildPlayerAvatar();
  closeCustomizer();
  toast('사장님 캐릭터를 저장했습니다 · <b>V</b> 키로 3인칭에서 확인하세요');
}

/* ================= 태블릿 '사장님' 탭 (캐릭터 설정) ================= */
function viewOwner() {
  const L = playerLook;
  return `
  <div class="sec-title">사장님 캐릭터 <span>실사 비율 · 3인칭(V)에서 매장에 보입니다</span></div>
  <div class="char-body">
    <div class="char-stage" id="ownerStage"><div class="hint">드래그해서 돌려보세요</div></div>
    <div class="char-controls" id="ownerControls"></div>
  </div>
  <div class="char-foot" style="padding:6px 0 0">
    <button id="ownerReset" class="mini-btn">기본값</button>
    <button id="ownerSave" class="cta small">이 모습으로 저장</button>
    <span class="note" style="margin-left:auto">현재 · ${(PRESETS[L.model] && PRESETS[L.model].label) || L.model}</span>
  </div>`;
}
function mountOwnerTab() {
  const host = $('ownerStage');
  if (!host) return;
  CHAR.look = normalizeLook({ ...playerLook, role: 'player' });
  renderCharControls($('ownerControls'));
  mountStage(host);
  const rs = $('ownerReset'), sv = $('ownerSave');
  if (rs) rs.addEventListener('click', () => { CHAR.look = normalizeLook({ ...PRESETS.ceo_m, role: 'player' }); renderCharControls($('ownerControls')); refreshCharPreview(); });
  if (sv) sv.addEventListener('click', () => {
    const look = normalizeLook({ ...CHAR.look, role: 'player' });
    settings.character = { model: look.model, sex: look.sex };
    saveSettings();
    playerLook = look;
    buildPlayerAvatar();
    toast('사장님 캐릭터를 저장했습니다');
    renderTablet();
  });
}

/* ================= 사장님 캐릭터 갱신 ================= */

function toggleThird() {
  player.third = !player.third;
  toast(player.third ? '3인칭 시점 — 사장님 캐릭터가 보입니다' : '1인칭 시점', 'info');
  const b = $('btnView');
  if (b) b.querySelector('span').textContent = player.third ? '3인칭' : '1인칭';
}

function updatePlayerAvatar(dt) {
  // d18: 벽에 막혀 3인칭 카메라가 머리 바로 뒤까지 당겨지면 아바타 내부가 보이지 않게 아바타를 통째로 숨긴다
  const show = player.third && G.phase !== 'title' && G.phase !== 'modal' && (player.camDist3 === undefined || player.camDist3 > 0.55);
  playerAvatar.visible = show;
  // 3인칭 들고 있는 상자 — 아바타 가슴·양손 앞(몸통을 통과하지 않는 위치)에 붙인다
  if (carryAvatar.parent !== playerAvatar) playerAvatar.add(carryAvatar);
  carryAvatar.visible = show && !!G.holding;
  if (playerAvatar.userData) playerAvatar.userData.carryPose = carryAvatar.visible;
  if (carryAvatar.visible) carryAvatar.position.set(0, 1.01 + Math.sin(player.walkPhase * 2) * 0.008, 0.36);
  if (!show || !playerAvatar.userData.skinned) return;
  playerAvatar.position.set(player.pos.x, playerY() + player.jumpY, player.pos.z);
  playerAvatar.rotation.y = player.yaw + Math.PI;
  const ud = playerAvatar.userData;
  ud.speed = player.moving ? (player.sprint ? 4.4 : 2.6) : 1.2;
  poseSkinned(ud, G.time * 0.001, player.moving ? 'walk' : 'idle', dt, ud.speed);
}

/* ================= 뷰모델 ================= */
/* 3인칭에서 아바타가 드는 상자 (가슴 앞 양손 위치) */
const carryAvatar = new THREE.Group();
{
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.3), new THREE.MeshStandardMaterial({ color: 0xcba879, roughness: 0.9 }));
  m.castShadow = false; m.receiveShadow = false;
  carryAvatar.add(m);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0xb08f5e, roughness: 0.8 }));
  tape.position.set(0, 0.03, 0.152); carryAvatar.add(tape);
  carryAvatar.position.set(0, 1.01, 0.36);
  carryAvatar.visible = false;
}
const vm = new THREE.Group();
camera.add(vm);
const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0b48f, roughness: 0.72 });
const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x2b2a33, roughness: 0.8 });
function makeHand(x, y, z, rot) {
  const g = new THREE.Group();
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 12), sleeveMat);
  sleeve.position.y = -0.09; g.add(sleeve);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.095, 0.07), skinMat);
  hand.position.y = 0.02; g.add(hand);
  g.position.set(x, y, z); g.rotation.set(rot[0], rot[1], rot[2]);
  return g;
}
const heldBox = new THREE.Group();
{
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.3), new THREE.MeshStandardMaterial({ color: 0xcba879, roughness: 0.9 }));
  heldBox.add(m);
  heldBox.add(makeHand(-0.15, -0.1, 0.14, [0.5, 0, -0.3]));
  heldBox.add(makeHand(0.12, -0.08, -0.15, [0.2, 0, 0.3]));
  heldBox.scale.setScalar(0.85);
  heldBox.position.set(0.33, -0.42, -0.6);
  heldBox.rotation.set(0.2, -0.55, 0.06);
  heldBox.visible = false;
  vm.add(heldBox);
}
const scannerVM = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.19, 0.12), new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.45, metalness: 0.4 }));
  body.position.y = 0.05; scannerVM.add(body);
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.02), new THREE.MeshBasicMaterial({ color: 0xff3b2f }));
  tip.position.set(0, 0.1, -0.06); scannerVM.add(tip);
  scannerVM.add(makeHand(0.02, -0.11, 0.06, [0.2, 0, 0.1]));
  scannerVM.scale.setScalar(0.55);
  scannerVM.position.set(0.34, -0.26, -0.56);
  scannerVM.rotation.set(0.12, -0.16, -0.18);
  scannerVM.visible = false;
  vm.add(scannerVM);
}

/* 버튼 클릭 사운드 */
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'startBtn' || b.id === 'resumeBtn') audio.door();
  else audio.click ? audio.click() : audio.pop();
}, true);

/* ================= 초기화 ================= */
initRegisters();
initStreet();
initAmbientCrew();
rollWholesale(G.day);
applyTheme('cream');
W.activateBooths('lumiere');
rebuildNav();
W.texModule = { drawPOS: drawPOSCanvas };
for (const reg of G.registers) if (reg.world.pos) refreshPOS(reg);
setStoreName('MAISON LUMIÈRE');
// Phase A: 새 게임은 매장이 텅 빈 상태로 시작한다 — 부팅 시 자동 진열·시작 상자 없음.
//   (?master=1 마스터 확인 모드의 applyMasterState 가 전 층 진열을 채운다)
$('loadNote').textContent = '백화점 준비 완료 — 매장 열기를 눌러 시작하세요';
initLang();
refreshStartScreen();
// 7개 층 · 화장실 · 사계절 초기 상태
restState('1F');
syncRestroom('1F');
W.setFloorView(0);
renderFloorRail();
applySeason(false);
$('placeCancel').addEventListener('click', () => { if (G.placing) cancelPlacement(); else if (PF.active) cancelFreePlace(); });
$('floorRail').addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
$('startBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  G.difficulty = diffChoice;
  G.region = regionChoice;
  startNewGame($('storeNameInput').value);
});
$('menuNew').addEventListener('click', (e) => {
  e.stopPropagation();
  $('modePicker').classList.toggle('hidden');
  if (!$('modePicker').classList.contains('hidden')) pickMode(modeChoice);
});
$('modeClose').addEventListener('click', (e) => { e.stopPropagation(); $('modePicker').classList.add('hidden'); });
document.querySelectorAll('.mode-card[data-mode]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); pickMode(b.dataset.mode); }));
document.querySelectorAll('.mode-card[data-diff]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); pickDiff(b.dataset.diff); }));
document.querySelectorAll('.mode-card[data-region]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); pickRegion(b.dataset.region); }));
$('resumeBtn').addEventListener('click', (e) => { e.stopPropagation(); startGame(true); });
$('menuSettings').addEventListener('click', (e) => { e.stopPropagation(); openSettings(false); });
$('menuQuit').addEventListener('click', (e) => { e.stopPropagation(); quitGame(); });
$('hudFold').addEventListener('click', (e) => { e.stopPropagation(); toggleHudFold(); });
$('closeSettings').addEventListener('click', (e) => { e.stopPropagation(); closeSettings(); });
$('qualitySeg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-q]');
  if (!b) return;
  settings.quality = b.dataset.q;
  applySettings();
  saveSettings();
});
$('lowSpecToggle')?.addEventListener('change', (e) => { setLowSpec(e.target.checked); });
$('sensRange').addEventListener('input', (e) => {
  settings.sens = Number(e.target.value);
  $('sensVal').textContent = settings.sens.toFixed(1) + '×';
  saveSettings();
});
$('volRange').addEventListener('input', (e) => {
  settings.volume = Number(e.target.value);
  $('volVal').textContent = Math.round(settings.volume * 100) + '%';
  audio.setVolume(settings.volume);
  saveSettings();
});
$('muteToggle').addEventListener('change', (e) => {
  settings.muted = e.target.checked;
  audio.setEnabled(!settings.muted);
  saveSettings();
});
$('pauseSave').addEventListener('click', () => saveGame(true));
$('pauseResume').addEventListener('click', () => closeSettings());
$('pauseTitle').addEventListener('click', () => {
  if (!confirm('저장하고 타이틀로 나갈까요?')) return;
  returnToTitle();
});
$('newCode').addEventListener('click', () => makeRoomCode());
$('copyCode').addEventListener('click', () => copyRoomCode());
$('joinBtn').addEventListener('click', () => tryJoinCode($('joinCode').value));
$('newCode2').addEventListener('click', () => makeRoomCode());
$('copyCode2').addEventListener('click', () => copyRoomCode());
$('joinBtn2').addEventListener('click', () => tryJoinCode($('joinCode2').value));
$('nameSave').addEventListener('click', () => { setStoreName($('nameInput').value); toast('상호를 변경했습니다'); });
document.querySelectorAll('#tabletTabs button').forEach((b) => b.addEventListener('click', () => { tabletTab = b.dataset.tab; renderTablet(); }));
// HUD 버튼 클릭 바인딩 (키보드 단축키와 동일)
const HUD_BINDS = {
  btnOpen: () => openStore(), btnClose: () => closeStore(), btnSave: () => saveGame(true), tabSaveBtn: () => saveGame(true), saveBlockedRetry: () => saveGame(true), daySaveBlockedRetry: () => saveGame(true),
  quickStart: () => { if (G.phase === 'title') { $('modePicker') && $('modePicker').classList.add('hidden'); startNewGame($('storeNameInput').value); } },   // P1-6: Enter/startBtn 과 동일한 덮어쓰기 확인 경로
  btnTablet: () => toggleTablet(), btnSale: () => toggleSale(), btnHelp: () => toggleHelp(),
  btnSound: () => toggleSound(), btnLowSpec: () => toggleLowSpec(), closeHelp: () => toggleHelp(), closeTablet: () => closeTablet(),
  tabletClose2: () => closeTablet(), nextDayBtn: () => nextDay(), orderNowBtn: () => orderNowFromModal(), closeSettingsBtn: () => closeSettings(),
  // 하단 계산 바 결제 칩 — 클릭 즉시 포장 토글 / 현금 결제 / 카드 결제 (포인터락 OFF 여부와 무관)
  coWrapBtn: () => toggleWrap(), coCashBtn: () => payCurrent('cash'), coCardBtn: () => payCurrent('card'),
};
for (const [id, fn] of Object.entries(HUD_BINDS)) {
  const el = $(id);
  if (el && !el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', (e) => { e.stopPropagation(); fn(); try { el.blur(); } catch (err) {} });
  }
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  popupFX.resize();
  sizePost();
  placeFloorRail();
});
$('menuChar')?.addEventListener('click', openCustomizer);
// 상단 HUD '캐릭터' 버튼은 태블릿 '사장님' 탭으로 이동했다 (타이틀 메뉴의 사장님 캐릭터는 유지)
$('btnView')?.addEventListener('click', toggleThird);
buildPlayerAvatar();
updateHUD(true);
applySettings();          // 저장된 음소거·볼륨·화질을 시작 화면부터 반영(HUD 소리 라벨 포함)

/* ================= P0: WebGL 컨텍스트 안정성 =================
   · 컨텍스트 로스트(그래픽 드라이버 리셋·메모리 부족 등)를 감지하면 게임을 멈추지 않고
     복구를 시도(three.js 가 webglcontextrestored 에서 GL 컨텍스트를 재초기화)하며,
     화면에 안내 오버레이를 띄운다. 4초 안에 복구되지 않으면 [다시 불러오기] 버튼을 안내한다. */
const CTX = { lost: 0, restored: 0, timer: 0, wasLost: false };
function showCtxLost(retryFailed) {
  const box = $('ctxLost'); if (!box) return;
  box.classList.remove('hidden');
  $('ctxTitle').textContent = retryFailed ? '그래픽 연결이 복구되지 않았습니다' : '그래픽 연결이 끊겼습니다';
  $('ctxMsg').textContent = retryFailed
    ? '자동 복구에 실패했습니다. [다시 불러오기]를 누르면 저장된 게임으로 이어서 다시 시작합니다.'
    : '복구를 시도하는 중입니다… 잠시만 기다려 주세요.';
}
function hideCtxLost() { const box = $('ctxLost'); if (box) box.classList.add('hidden'); }
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  CTX.lost++; CTX.wasLost = true;
  showCtxLost(false);
  try { clearTimeout(CTX.timer); } catch (err) {}
  CTX.timer = setTimeout(() => { if (renderer.getContext().isContextLost()) showCtxLost(true); }, 4000);
}, false);
canvas.addEventListener('webglcontextrestored', () => {
  CTX.restored++;
  try { clearTimeout(CTX.timer); } catch (err) {}
  hideCtxLost();
  try { renderer.shadowMap.needsUpdate = true; } catch (err) {}
  if (CTX.wasLost) { CTX.wasLost = false; try { toast('그래픽 연결이 복구되었습니다'); } catch (err) {} }
}, false);
$('ctxReload')?.addEventListener('click', () => {
  try { if (G.phase !== 'title') saveGame(true); } catch (err) {}
  location.reload();
});

animate();

/* ================= QA 훅 ================= */
window.__DEPT__ = {
  get ready() { return true; },
  /* 성능 계측 — draw call/삼각형/그림자 캐스터/층별 메시 수와 프레임당 JS 비용 */
  perf() {
    const r = renderer.info;
    let meshes = 0, skinned = 0, inst = 0, casters = 0, visCasters = 0, tris = 0, visTris = 0, sprites = 0;
    const mats = new Set();
    scene.traverse((o) => {
      if (o.isMesh) {
        meshes++;
        const t = (o.geometry && o.geometry.index ? o.geometry.index.count : (o.geometry && o.geometry.attributes.position ? o.geometry.attributes.position.count : 0)) / 3;
        tris += t;
        if (o.isSkinnedMesh) skinned++;
        if (o.isInstancedMesh) inst++;
        if (o.castShadow) { casters++; if (o.visible) visCasters++; }
        if (o.visible) visTris += t;
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m.uuid));
      }
      if (o.isSprite) sprites++;
    });
    const perFloor = {};
    for (const [fid, g] of Object.entries(W.floorGroups || {})) {
      if (!g) continue;
      let c = 0, t = 0, cs = 0;
      g.traverse((o) => { if (o.isMesh) { c++; if (o.castShadow) cs++; t += (o.geometry && o.geometry.index ? o.geometry.index.count : (o.geometry.attributes.position ? o.geometry.attributes.position.count : 0)) / 3; } });
      perFloor[fid] = { visible: g.visible, meshes: c, casters: cs, tris: Math.round(t) };
    }
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) pickHover();
    const hoverMs = +((performance.now() - t0) / 20).toFixed(2);
    const t1 = performance.now();
    nav.rebuild(W.colliders);
    const navMs = +(performance.now() - t1).toFixed(1);
    const t2 = performance.now();
    updateHUD(true);
    const hudMs = +(performance.now() - t2).toFixed(1);
    return {
      calls: r.render.calls, tris: r.render.triangles, programs: r.programs.length,
      geometries: r.memory.geometries, textures: r.memory.textures,
      meshes, skinned, inst, casters, visCasters, sprites, materials: mats.size,
      sceneMeshes: Math.round(tris), visibleTris: Math.round(visTris),
      interactables: W.interactables.length, shelves: W.shelves.length, booths: W.booths.length,
      customers: G.customers.length, walkers: (G.walkers || []).length, ambient: AMBIENT.length, staff: (G.staff || []).length,
      perFloor, hoverMs, navMs, hudMs,
      shadow: !!renderer.shadowMap.enabled, pixelRatio: renderer.getPixelRatio(), post: !!usePost,
    };
  },
  /* P1 최적화 감사 — B1 층 메시를 구역(자식 그룹)·재질·컬링 상태로 집계(메시 병합 전/후 비교용) */
  b1Merge() { const s = W.b1MergeStats; return s ? { ceil: s.ceil, main: s.main, instances: s.instances, tables: W.b1TableMerge || null, booths: W.boothMerge || null } : null; },
  /* P1 계측 — 고정 카메라 상태에서 renderer.render 를 n회 동기 실행해 평균 프레임 비용(ms)을 잰다(rAF 스케줄 노이즈 제외) */
  qaRenderBench(n = 5) {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { if (usePost) composer.render(); else renderer.render(scene, camera); }
    const ms = (performance.now() - t0) / n;
    const r = renderer.info.render;
    return { n, avgMs: +ms.toFixed(2), calls: r.calls, tris: r.triangles, mem: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures } };
  },
  qaMerged() {
    const out = []; const root = W.floorGroups['B1']; if (!root) return out;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.userData || !o.userData.b1Merged) return;
      const g = o.geometry; g.computeBoundingBox();
      const bb = g.boundingBox.clone().applyMatrix4(o.matrixWorld);
      const m = o.material;
      out.push({ p: o.parent ? o.parent.name || o.parent.type : null, c: m.color ? m.color.getHexString() : null, map: !!m.map, tp: m.type, n: o.userData.b1Merged.count, zone: o.userData.b1Merged.zone,
        min: bb.min.toArray().map((v) => +v.toFixed(2)), max: bb.max.toArray().map((v) => +v.toFixed(2)), tris: Math.round((g.index ? g.index.count : g.attributes.position.count) / 3) });
    });
    return out;
  },
  b1Audit() {
    const root = W.floorGroups['B1']; if (!root) return null;
    const triOf = (g) => (g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0)) / 3;
    const fr = new THREE.Frustum(); fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const count = (grp) => {
      let meshes = 0, tris = 0, inView = 0, drawable = 0;
      const mats = new Set();
      grp.traverse((o) => {
        if (!o.isMesh) return;
        meshes++; tris += triOf(o.geometry);
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m.uuid));
        if (!o.geometry.boundingSphere) { try { o.geometry.computeBoundingSphere(); } catch (e) {} }
        const vis = o.visible && o.material && o.material.visible !== false;
        if (vis) { drawable++; if (o.frustumCulled === false || fr.intersectsObject(o)) inView++; }
      });
      return { meshes, drawable, inView, tris: Math.round(tris), materials: mats.size };
    };
    const byChild = root.children.map((c, i) => ({ i, name: c.name || c.type, visible: c.visible, pos: c.position.toArray().map((v) => +v.toFixed(2)), kids: c.children.slice(0, 4).map((x) => x.name || x.type), ...count(c) }));
    const g = root.getObjectByName('b1-modern-foodhall');
    const ceil = root.getObjectByName('b1-ceiling-detail');
    const gBreak = { total: g ? count(g) : null, ceil: ceil ? count(ceil) : null };
    if (g) {
      const byMat = {}; const byGeo = {};
      g.traverse((o) => {
        if (!o.isMesh) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (!m) continue;
          const k = (m.name || m.type) + '|' + m.uuid.slice(0, 6);
          const flag = (m.transparent ? 'T' : 'o') + (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01 && m.emissiveIntensity > 0.05 ? 'E' : '') + (m.map ? 'M' : '') + (m.side === 2 ? 'D' : '');
          byMat[flag] = (byMat[flag] || 0) + 1;
        }
        const gk = o.geometry.type + (o.geometry.attributes.uv ? '' : ':noUV');
        byGeo[gk] = (byGeo[gk] || 0) + 1;
      });
      gBreak.byMatFlag = byMat; gBreak.byGeo = byGeo;
    }
    // 씬 전체 — 층 그룹 밖에서 그대로 그려지는 메시(야외·거리·아바타 등) 집계
    const floorRoots = new Map();
    for (const [fid, grp] of Object.entries(W.floorGroups || {})) if (grp) floorRoots.set(grp, fid);
    const visChain = (o) => { let p = o; while (p && p !== scene) { if (!p.visible) return false; p = p.parent; } return true; };
    const outside = {}; let outsideInView = 0, outsideTotal = 0;
    const topIndex = new Map();
    scene.children.forEach((c, i) => topIndex.set(c, i));
    scene.traverse((o) => {
      if (!o.isMesh) return;
      let p = o, root = null, fid = null;
      while (p && p !== scene) { if (floorRoots.has(p)) fid = floorRoots.get(p); root = p; p = p.parent; }
      if (fid) return;
      if (!visChain(o)) return;
      outsideTotal++;
      if (!o.geometry.boundingSphere) { try { o.geometry.computeBoundingSphere(); } catch (e) {} }
      const key = (o.material ? (o.material.name || o.material.type) : 'nom') + '@' + (topIndex.has(root) ? topIndex.get(root) + ':' + (root.name || root.type) : '?');
      outside[key] = outside[key] || { n: 0, inView: 0 };
      outside[key].n++;
      if (o.frustumCulled === false || fr.intersectsObject(o)) { outside[key].inView++; outsideInView++; }
    });
    // B1 식품 부스 내부 분류 — 상품 아이템(동적)·하이라이트·상호작용·유리·발광·정적 고정물
    const interactSet = new Set(W.interactables || []);
    const itemSet = new Set(); for (const sh of W.shelves) for (const it of (sh.items || [])) { it.traverse((x) => itemSet.add(x)); }
    const hlSet = new Set(); for (const sh of W.shelves) { if (sh.highlight) sh.highlight.traverse((x) => hlSet.add(x)); if (sh.hlMat) hlSet.add(sh.hlMat); }
    const boothBreak = [];
    for (const b of (W.booths || [])) {
      if (b.floorId !== 'B1' || !b.group) continue;
      const st = { id: b.id, brand: b.brand, total: 0, item: 0, hl: 0, interact: 0, glassT: 0, emissive: 0, glb: 0, other: 0, otherInView: 0 };
      b.group.traverse((o) => {
        if (!o.isMesh) return;
        st.total++;
        let p = o, glb = false, it = false, hl = false, inter = false;
        while (p && p !== b.group) { if (p.name && (p.name.startsWith('glbMount:') || p.name.startsWith('glb:'))) glb = true; p = p.parent; }
        it = itemSet.has(o); hl = hlSet.has(o); inter = interactSet.has(o);
        const m = o.material;
        if (glb) st.glb++;
        else if (it) st.item++;
        else if (hl) st.hl++;
        else if (inter) st.interact++;
        else if (m && m.transparent) st.glassT++;
        else if (m && m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01 && m.emissiveIntensity > 0.05) st.emissive++;
        else { st.other++; if (!o.geometry.boundingSphere) { try { o.geometry.computeBoundingSphere(); } catch (e) {} } if (o.visible && (o.frustumCulled === false || fr.intersectsObject(o))) st.otherInView++; }
      });
      boothBreak.push(st);
    }
    return { byChild, gBreak, sceneOutside: { total: outsideTotal, inView: outsideInView, groups: Object.fromEntries(Object.entries(outside).sort((a, b) => b[1].inView - a[1].inView).slice(0, 18)) }, boothBreak,
      interactCount: interactSet.size, itemMeshCount: itemSet.size };
  },
  floors() { return FLOORS.map((f) => ({ ...f, unlocked: floorUnlocked(f.id), restroom: { ...restState(f.id) } })); },
  floorView() {
    return {
      current: currentFloorId(), playerFloor: player.floor, y: floorY(player.floor),
      groups: Object.fromEntries(FLOORS.map((f) => [f.id, !!W.floorGroups[f.id] && W.floorGroups[f.id].visible])),
      ceilVisible: Object.fromEntries(FLOORS.map((f) => [f.id, (W.floorCeils[f.id] || []).some((m) => m.visible)])),
      topview: !!G.placing,
    };
  },
  gotoFloor(id) { return gotoFloor(id, { silent: true }); },
  unlockFloor(id) {
    G.floors[id] = true;
    syncTower();
    const f = FLOOR_BY_ID[id];
    if (f && f.theme === 'food') { G.zones.b1 = true; G.zones.food = true; for (const bid of G.brands) { const bb = BRAND_BY_ID[bid]; if (bb && bb.zone === 'food') W.activateBooths(bid); } }
    if (f && f.theme === 'living') G.zones.floor3 = true;
    if (f && f.theme === 'culture') G.zones.floor4 = true;
    if (f && f.theme === 'cinema') G.zones.floor5 = true;
    if (id === '2F') G.zones.floor2 = true;
    restState(id);
    // 2F 해금 시에도 실제 게이트·내비를 동일하게 동기화한다(buyExpansion 과 같은 함수)
    if (id === '2F') syncFloor2Gate();
    renderFloorRail();
    updateHUD(true);
    return floorUnlocked(id);
  },
  restroom(fid) { const st = restState(fid); return { ...st, summary: restSummary(fid), unit: !!W.restrooms[fid] }; },
  openRestroom(fid) { buyRestroomOpen(fid); return restState(fid); },
  restUnits() { return Object.fromEntries(Object.entries(W.restrooms).map(([k, u]) => [k, { x1: u.x1, x2: u.x2, z1: u.z1, z2: u.z2, men: u.men.stalls.map((s) => s.group.visible), women: u.women.stalls.map((s) => s.group.visible), nursing: u.nursing.visible, janitor: u.janitor.visible }])); },
  labels() {
    return W.booths.map((b) => {
      const p = BY_ID[b.levels[0].pid];
      return { id: b.id, floor: b.floorId, main: p.brandName, sub: `${p.deptName} · ${b.floorId}`, bad: !p.brandName || !p.deptName || /undefined/.test(String(p.brandName) + String(p.deptName)) };
    });
  },
  startPlace(item) { startPlacement(item); return !!G.placing; },
  evalPlace(item, x, z) { return evaluatePlacement(item, new THREE.Vector3(x, floorY(player.floor), z)); },
  placeAt(item, x, z) {
    if (!G.placing || G.placing.id !== item) startPlacement(item);
    const p = new THREE.Vector3(x, floorY(player.floor), z);
    G.placing.pos = p;
    const ev = evaluatePlacement(item, p);
    if (!ev.valid) return { ok: false, reason: ev.reason };
    const before = G.money;
    // 마우스 없이 바로 설치하기 위해 commit 경로를 재사용한다
    const saved = G.placing;
    placeMousePx = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    const price = placePriceFor(item, ev);
    if (G.money < price) return { ok: false, reason: '잔고 부족' };
    G.money -= price;
    const fid = G.placing.fid;
    const st = restState(fid);
    if (item === 'stallMen' || item === 'stallWomen') { if (item === 'stallMen') st.men = Math.min(3, st.men + 1); else st.women = Math.min(3, st.women + 1); syncRestroom(fid); }
    else if (item === 'bidet') { st.bidetMen = st.bidetWomen = true; syncRestroom(fid); }
    else if (item === 'dryer') { st.dryer = true; syncRestroom(fid); }
    else if (item === 'powder') { st.powder = true; syncRestroom(fid); }
    else if (item === 'nursing') { st.nursing = true; syncRestroom(fid); }
    else if (item === 'janitor') { st.janitor = true; syncRestroom(fid); }
    else if (item === 'extra') buildExtraRestroom(x, z);
    else if (item === 'fountain') buildPlacedFountain(x, z);
    G.placing = saved;
    cancelPlacement();
    rebuildNav();
    updateHUD(true);
    return { ok: true, price, money: G.money, state: { ...st } };
  },
  cancelPlace() { cancelPlacement(); },
  ghostAt(x, z) {
    if (!G.placing) return null;
    placeCamera();
    const p = new THREE.Vector3(x, floorY(player.floor), z).project(camera);
    const rect = canvas.getBoundingClientRect();
    placeMousePx = { x: rect.left + (p.x * 0.5 + 0.5) * rect.width, y: rect.top + (-p.y * 0.5 + 0.5) * rect.height };
    updatePlacementGhost();
    return { hint: $('placeHint').textContent, valid: G.placing.valid };
  },
  project(x, y, z) {
    const p = new THREE.Vector3(x, y, z).project(camera);
    return { x: p.x, y: p.y, z: p.z };
  },
  setWeather(w) { G.weather = w; weatherFX.set(scene, W, G.season, w); return G.weather; },
  season() { const i = seasonInfoNow(); return { season: G.season, info: i, forced: G.seasonForce || null, weather: G.weather, w: WEATHER[G.weather], products: SEASON_PRODUCTS[G.season] }; },
  setDay(n) { G.day = n; applySeason(true); updateHUD(true); return G.day; },
  seatView(name) { this.screenshotPose(name); },
  trouble() { spawnTrouble(); return !!G.trouble; },
  resolveTrouble() { resolveTrouble('player'); return true; },
  troubleInfo() { return G.trouble ? { x: +G.trouble.customer.pos.x.toFixed(2), z: +G.trouble.customer.pos.z.toFixed(2), state: G.trouble.customer.state, moving: !!G.trouble.customer.moving, resolved: G.trouble.resolved, t: +G.trouble.t.toFixed(2) } : null; },
  troubleCount() { return { trouble: G.trouble ? 1 : 0, customers: G.customers.filter((c) => c && c.trouble).length }; },
  queueInfo(regId) {
    const reg = regId ? G.registers.find((r) => r.def && (r.def.id === regId || r.def.boothId === regId)) : G.registers.find((r) => r.active);
    if (!reg) return null;
    const q = reg.q.map((c, i) => { const s = queueSlot(reg, i); return { i, state: c.state, alive: c.alive, moving: !!c.moving, x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), slot: s ? [+s.x.toFixed(2), +s.z.toFixed(2)] : null, dist: s ? +Math.hypot(c.pos.x - s.x, c.pos.z - s.z).toFixed(2) : null }; });
    const extra = queueExtraSlots(reg).map((s) => [+s.x.toFixed(2), +s.z.toFixed(2)]);
    const visible = reg.q.filter((c) => c.alive && (c.state === 'queue' || c.state === 'toRegister')).length + (reg.customer ? 1 : 0);
    return { reg: reg.def.id, active: reg.active, q: q.length, states: reg.q.map((c) => c.state), customer: !!reg.customer, visible, baseSlots: reg.world.queueSlots.length, capacity: reg.world.queueSlots.length + extra.length, extra, qSlots: q, allRegs: G.registers.filter((r) => r.active).map((r) => ({ id: r.def.id, floor: r.def.floor || 0, q: r.q.length, customer: !!r.customer })) };
  },
  /* FB-012-FIX-01 QA 훅: 계산대별 슬롯 배정표(공간 부족 구간은 null) + 추가 슬롯 상한 모의 */
  queueSlotInfo(regId, n = 16) {
    const reg = regId ? G.registers.find((r) => r.def && (r.def.id === regId || r.def.boothId === regId)) : G.registers.find((r) => r.active);
    if (!reg) return null;
    const ex = queueExtraSlots(reg);
    const base = reg.world.queueSlots.length;
    const slots = [];
    for (let i = 0; i < n; i++) { const s = queueSlot(reg, i); slots.push(s ? [+s.x.toFixed(2), +s.z.toFixed(2)] : null); }
    return { reg: reg.def.id, base, extra: ex.map((s) => [+s.x.toFixed(2), +s.z.toFixed(2)]), capacity: base + ex.length, slots };
  },
  queueExtraCap(n) {
    G.__qaQueueExtraCap = (n == null ? null : Math.max(0, n | 0));
    for (const r of G.registers) if (r.world) r.world._queueExtra = null;
    return G.__qaQueueExtraCap == null ? null : G.__qaQueueExtraCap;
  },
  /* FB-012-FIX-01 QA 훅: 가짜 손님을 만들어 지정 계산대의 줄 서기(joinQueue)를 결정적으로 실행 — 공간 부족 시 다른 계산대/퇴장 검증 */
  qaQueueJoin(regId, n = 1) {
    const reg = G.registers.find((r) => r.def && (r.def.id === regId || r.def.boothId === regId)) || G.registers.find((r) => r.active);
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = new Customer(GAME, {});
      c.group.position.set(-8.5, 0, 9.0); c.layer = 0; c.state = 'browse';
      G.customers.push(c);
      const q0 = reg ? reg.q.length : null;
      joinQueue(c, reg);
      out.push({ state: c.state, leaving: !!c._leaving, reg: c.reg && c.reg.def ? c.reg.def.id : null, qBefore: q0, qAfter: reg ? reg.q.length : null });
    }
    return out;
  },
  simTimeExtra(rawDt, dt) { return simTimeExtra(rawDt, dt); },
  promo(v) { buyPromo(v || 100000); return { ...G.promo }; },
  stopPromo() { stopPromo(); return { ...G.promo }; },
  rating() { return { rating: G.rating, reviews: G.reviews.length, last: G.reviews[0] || null, alerts: liveAlertList() }; },
  security(n) { G.security = n; return G.security; },
  spawnTroubleAt(x, z) { spawnTrouble(); if (G.trouble) { G.trouble.customer.group.position.set(x, 0, z); } return true; },
  topviewScreenshot() {},
  state() {
    return {
      phase: G.phase, money: G.money, pt: G.pt, day: G.day, clock: $('clockLabel').textContent,
      storeName: G.storeName,
      zones: { ...G.zones }, brands: [...G.brands], popup: G.popup ? G.popup.id : null,
      parkingCap: G.parkingCap, open: G.open, closing: G.closing, lastCall: !!G.lastCall, lastCallEmpty: !!G.lastCallEmpty,
      staff: {
        cashier: Object.values(G.boothStaff).filter(Boolean).length,
        stocker: G.staff.stocker ? G.staff.stocker.grade : 0,
        booths: Object.fromEntries(Object.entries(G.boothStaff).map(([k, v]) => [k, v.grade])),
      },
      registers: G.registers.filter((r) => r.active).map((r) => r.def.id),
      counters: G.registers.filter((r) => r.active).map((r) => ({
        id: r.def.id, booth: r.def.boothId, brand: r.def.brand, zone: r.def.zone,
        customer: !!r.customer, queue: r.q.length, staff: r.staff ? r.staff.grade : 0,
        spot: r.def.customer, box: r.world.colliders[0],
      })),
      customers: G.customers.length, cars: G.cars.length, boxes: G.boxes.length, orders: G.orders.length,
      held: G.holding ? { ...G.holding } : null,
      shelves: W.shelves.filter((s) => s.active).length,
      filled: W.shelves.reduce((n, s) => n + s.items.length, 0),
      products: PRODUCTS.filter((p) => G.brands.has(p.brand)).length,
      sale: G.sale.active, security: securityPct(), prestige: prestigeLevel(),
      decor: [...G.decor], cctv: [...G.cctv], transport: { ...G.transport },
      stats: { ...G.stats }, hover: G.hover ? G.hover.kind : null,
      regCustomers: G.registers.filter((r) => r.customer).map((r) => ({ id: r.def.id, items: r.items.length, scanned: r.items.filter((b) => b.scanned).length, wrap: r.wrap, gift: r.customer.wantsGift, vip: r.customer.vip })),
      openRun: { state: G.openRun ? G.openRun.state : 'none', count: G.openRun ? G.openRun.count : 0, served: G.openRun ? G.openRun.served : 0 },
    };
  },
  startGame, openTablet, closeTablet, toggleTablet,
  setQuality(q) { return setQuality(q); },
  lowSpec(on) { if (on === undefined) return lowSpec; return setLowSpec(on, true); },
  lowSpecInfo() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}').lowSpec; } catch (e) {}
    const btn = $('btnLowSpec');
    return {
      on: lowSpec, saved: !!saved, quality, pixelRatio: +renderer.getPixelRatio().toFixed(2),
      shadow: !!renderer.shadowMap.enabled, shadowMap: W.sun && W.sun.shadow ? W.sun.shadow.mapSize.x : null,
      post: !!usePost, env: !!scene.environment, npcCap: custCap(), walkerCap: walkerCap(),
      customers: G.customers.length, walkers: (G.walkers || []).length,
      btnLabel: btn ? (btn.querySelector('span') || {}).textContent : null, btnOn: !!(btn && btn.classList.contains('on-air')),
      toggleChecked: !!($('lowSpecToggle') && $('lowSpecToggle').checked),
    };
  },
  camInfo() {
    return {
      third: !!player.third, camDist3: player.camDist3 != null ? +player.camDist3.toFixed(2) : null,
      cam: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)],
      player: [+player.pos.x.toFixed(2), +player.pos.y.toFixed(2), +player.pos.z.toFixed(2)], floor: player.floor,
      camInside: nav.insideCollider(player.floor, camera.position.x, camera.position.z, 0.0) || null,
      avatarVisible: !!playerAvatar.visible,
    };
  },
  signsInfo() {
    const out = [];
    const v = new THREE.Vector3();
    scene.traverse((o) => {
      if (o.userData && o.userData.sign) {
        o.getWorldPosition(v);
        out.push({ ...o.userData.sign, visible: o.visible, texId: (o.material && o.material.map && o.material.map.uuid) || null,
          pos: [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)] });
      }
    });
    return out;
  },
  navFree(x, z, floor = 0) { return nav.pointFree(floor, x, z, 0.29); },
  crouch() { return !!player.crouch; },
  shelfAudit() { return W.shelves.filter((s) => s.active).map((s) => { const p = s.group.position; return { id: s.id, floor: s.floor ?? 0, x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; }); },
  navPath(x0, z0, l0, x1, z1, l1) { const p = nav.findPath(x0, z0, l0, x1, z1, l1); return p ? p.map((q) => ({ x: +q.x.toFixed(2), z: +q.z.toFixed(2), l: q.layer })) : null; },
  tables() { return W.tables.map((t) => ({ x: +t.x.toFixed(2), z: +t.z.toFixed(2), floor: t.floor, seats: t.seats.length })); },
  b1Info() { return { stairs: B1_STAIRS.map((s) => ({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2, isUp: s.isUp })), holes: B1_HOLES }; },
  carsInfo() { return G.cars.map((c) => ({ state: c.state, x: +c.group.position.x.toFixed(2), z: +c.group.position.z.toFixed(2), bay: c.bay ? { x: c.bay.x, z: c.bay.z } : null, hasCol: !!c.collider, colActive: c.collider ? c.collider.active !== false : null })); },
  trafficInfo() { return (G.traffic || []).slice(0, 3).map((v) => ({ x: +v.x.toFixed(2), z: +v.z.toFixed(2), dir: v.dir })); },
  setCarsN(n) { return G.cars.length; },
  navInfo() { return { bounds: nav.b, colliders: W.colliders.filter(c => c.active !== false).length }; },
  // S1 QA: 창고 상자 월드 좌표·수량·거리 (집기 테스트용)
  boxInfo() {
    const v = new THREE.Vector3();
    return G.boxes.map((b, i) => {
      b.mesh.getWorldPosition(v);
      return { i, pid: b.productId, units: b.units, booth: b.booth ? b.booth.id : null, floor: b.booth ? (b.booth.floor || 0) : 0, slot: b.slot,
        x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), dist: +Math.hypot(v.x - camera.position.x, v.y - camera.position.y, v.z - camera.position.z).toFixed(2) };
    });
  },
  // QA: 진열대에 올라간 상품 메시의 월드 좌표·스케일 (보이지 않는 상품 추적용)
  shelfItems(pid) {
    const out = [];
    for (const sh of W.shelves) {
      if (!sh.active) continue;
      for (const m of sh.items) {
        if (pid && m.userData.pid !== pid) continue;
        const p = m.getWorldPosition(new THREE.Vector3());
        out.push({ shelf: sh.id, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), sc: +m.scale.x.toFixed(2), vis: m.visible });
      }
    }
    return out;
  },
  // QA: 손님·직원 위치/상태 목록 (에스컬레이터 막힘 추적용)
  customerList() {
    return G.customers.map((c, i) => ({ i, x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), layer: c.layer, state: c.state, moving: !!c.moving, y: +c.group.position.y.toFixed(2), dest: c.dest ? [+c.dest.x.toFixed(1), +c.dest.z.toFixed(1), c.dest.layer] : null, np: (c.path || []).length, p0: c.path && c.path[0] ? [+c.path[0].x.toFixed(2), +c.path[0].z.toFixed(2), c.path[0].layer] : null }));
  },
  // QA: 엘리베이터 도어 열림·가동 콜라이더 상태 (d20 문턱 검수)
  elevatorInfo() {
    const doors = {};
    for (const st of (W.elevatorDoorSets || [])) doors[st.floor] = +Math.max(doors[st.floor] || 0, st.open).toFixed(2);
    const cols = {};
    for (const c of (W.elevatorDoorCols || [])) cols[c.floor] = c.col.active;
    return { pad: W.elevatorPad, doors, doorColliderActive: cols };
  },
  // QA: 특정 영역을 막고 있는 콜라이더 조회 (문턱·벽 막힘 원인 확인용)
  collidersNear(x, z, r = 1.5, floor = player.floor) {
    return W.colliders.filter((c) => c.active !== false && (c.floor === null || c.floor === undefined || c.floor === floor)
      && c.x1 < x + r && c.x2 > x - r && c.z1 < z + r && c.z2 > z - r)
      .map((c) => ({ tag: c.tag, x1: +c.x1.toFixed(2), x2: +c.x2.toFixed(2), z1: +c.z1.toFixed(2), z2: +c.z2.toFixed(2), floor: c.floor }));
  },
  settings() { return { ...settings }; },
  setSetting(k, v) { settings[k] = v; applySettings(); saveSettings(); return { ...settings }; },
  frames() { return frameNo; },
  restockAll() { for (const sh of W.shelves) if (sh.active) { let guard = 0; while (sh.items.length < sh.max && guard++ < 20) if (!sh.addItem(false, sh.slotPid.find((x) => x) || sh.tier)) break; } if (W.shelves.some((sh) => sh.active && sh.items.length)) G.guideOrder = false; return true; },
  setMoney(n) { G.money = n; updateHUD(true); },
  addMoney(n) { G.money += n; updateHUD(true); },
  setPt(n) { G.pt = n; updateHUD(true); },
  setPrice(pid, v) { return setPrice(pid, v); },
  prices() { return PRODUCTS.map((p) => ({ id: p.id, base: p.price, now: priceOf(p.id), ratio: +(priceOf(p.id) / p.price).toFixed(2) })); },
  priceReport() { return { rejects: G.priceRejects, sales: (G.legacy && G.legacy.salesMixed) || 0, salesMixedLegacy: (G.legacy && G.legacy.salesMixed) || 0 }; },
  setStoreName, setDayRaw(n) { G.day = n; updateHUD(true); },
  order(id) { orderBox(id); renderTablet(); },
  orderRaw(id) { return orderBox(id, true); },
  fastDelivery() { for (const o of G.orders) o.at = G.time; },
  buy(id) { buyExpansion(id); renderTablet(); },
  admit(id) { admitBrand(id); renderTablet(); },
  hire(role, g) { hireStaff(role, g); renderTablet(); },
  hireBooth(id, g = 1) { const ok = hireBoothStaff(id, g); renderTablet(); return ok; },
  fire(role) { const ok = fireStaff(role || 'stocker'); if (G.phase === 'tablet') renderTablet(); return ok; },
  fireBooth(id) { const ok = fireBoothStaff(id); if (G.phase === 'tablet') renderTablet(); return ok; },
  fireSecurity() { const ok = fireSecurity(); if (G.phase === 'tablet') renderTablet(); return ok; },
  staffInfo() {
    return {
      stocker: G.staff.stocker ? { grade: G.staff.stocker.grade, inScene: !!(G.staff.stocker.group && G.staff.stocker.group.parent), state: G.staff.stocker.state, units: G.staff.stocker.units || 0, boxPid: G.staff.stocker.boxPid || null } : null,
      booths: Object.fromEntries(Object.entries(G.boothStaff).map(([k, v]) => [k, { grade: v.grade, inScene: !!(v.actor && v.actor.group && v.actor.group.parent) }])),
      security: G.security, securityPct: securityPct(),
      wages: (typeof boothWages === 'function' ? boothWages() : 0) + (G.staff.stocker ? STAFF_SPEC.stocker[G.staff.stocker.grade - 1].wage : 0),
      lastFire: G.lastStaffFire ? { ...G.lastStaffFire } : null,
    };
  },
  open() { openStore(); return G.open; },
  theme(id) { applyTheme(id); return G.theme; },
  region(id) { applyRegion(id); updateHUD(true); return G.region; },
  wholesale() { return { ...G.wholesale }; },
  rollWholesale() { rollWholesale(G.day); return G.wholesale; },
  close() { closeStore(); return G.phase; },
  save() { return saveGame(true); },
  load() { const d = readSave(); if (!d) return false; applySave(d); updateHUD(true); return true; },
  saved() { const d = readSave(); return d ? { day: d.day, money: d.money, brands: d.brands.length, at: d.at, v: d.v, dayClosed: d.dayClosed || 0 } : null; },
  /* P0-05 세이브 검수 훅 — 키 분리·백업·직전본·복구 상태 */
  saveInfo() {
    const key = saveKey();
    let v = null, stats = null, hasInv = false, dayClosed = null, orders = null, holding = null, floorBoxes = null, unpaid = null, vip = null;
    try { const raw = localStorage.getItem(key); if (raw) { const d = JSON.parse(raw); v = d.v; dayClosed = d.dayClosed || 0; orders = (d.orders || []).length; holding = d.holding || null; floorBoxes = (d.floorBoxes || []).length; unpaid = d.unpaid ? ((d.unpaid.baskets || []).length + (d.unpaid.belts || []).length) : 0; vip = d.vipShopper || null; hasInv = !!d.inv; stats = d.stats ? { payCount: d.stats.dayPayCount || 0, itemQty: d.stats.dayItemQty || 0, autoCount: d.stats.dayAutoCount || 0 } : null; } } catch (e) {}
    return { key, backupKey: saveBackupKey(), v, hasInv, dayClosed, orders, holding, floorBoxes, unpaid, vip: vip ? { uid: vip.uid, wants: (vip.wants || []).length, bonusPaid: vip.bonusPaid } : null, stats,
      hasBackup: !!localStorage.getItem(saveBackupKey()), hasPrev: !!localStorage.getItem(key + Econ.SAVE_PREV_SUFFIX),
      keys: Object.keys(localStorage).filter((k) => k.startsWith('mgd_preview_449c7bc_grand-dept-save') || k.includes('__mgd_tx_meta')), recovery: lastSaveRecovery };
  },
  /* P0 R3 검수 훅 — 저장 리비전·복구 세대·메타 키 원문 */
  saveMeta() {
    const key = saveKey();
    let meta = null, body = null, rawMeta = null;
    try { rawMeta = localStorage.getItem(Econ.txMetaKey(key)); if (rawMeta) meta = JSON.parse(rawMeta); } catch (e) {}
    try { const raw = localStorage.getItem(key); if (raw) { body = JSON.parse(raw); } } catch (e) {}
    return {
      key, metaKey: Econ.txMetaKey(key), meta, rawMetaLen: rawMeta ? rawMeta.length : 0,
      bodySaveRev: body ? (body.saveRev != null ? body.saveRev : null) : null, bodyRecoveryEpoch: body ? (body.recoveryEpoch != null ? body.recoveryEpoch : null) : null,
      G: { saveRev: G.saveRev || 0, recoveryEpoch: Econ.currentRecoveryEpoch(G), invEpoch: G.inv ? (G.inv.recoveryEpoch || 0) : 0, staleTxBlocked: G.inv ? (G.inv.staleTxBlocked || 0) : 0,
        staleTimersDropped: G.staleTimersDropped || 0, staleOrdersBlocked: G.staleOrdersBlocked || 0, lastSaveResult: G.lastSaveResult || null, saveBlocked: !!G.saveBlocked, saveMetaBlocked: !!G.saveMetaBlocked },
      watermark: G.inv ? { day: G.inv.txWatermarkDay || 0, seq: G.inv.txWatermarkSeq || 0, ret: G.inv.returnedWatermark || 0 } : null,
      lastMapPrune: G.lastMapPrune || null,
    };
  },
  /* P0 R3 검수 훅 — 예약 작업(later) 직접 투입·목록 */
  pushTimer(sec, tag) { later(sec, () => { G.__timerTags = G.__timerTags || []; G.__timerTags.push(tag || 't'); }); return G.timers[G.timers.length - 1]; },
  timerTags() { return (G.__timerTags || []).slice(); },
  /* P0-05: 세이브 마이그레이션 멱등성 검증 훅 — 원본 또는 현재 문서를 두 번 변환해 동일한지 비교 */
  migrateSaveRaw(raw) { const d = typeof raw === 'string' ? JSON.parse(raw) : raw; const a = migrateLegacySave(d); const b = migrateLegacySave(a); return { a, idempotent: JSON.stringify(a) === JSON.stringify(b) }; },
  clearSave() { clearSave(); },
  boothStock() { return W.booths.filter((b) => b.group.visible).map((b) => ({ id: b.id, brand: b.brand, boxes: b.rack.boxes.length, ...boothStock(b.id) })); },
  // 자유 배치·꾸미기 검증용
  startFree(kind) { startFreePlace(kind); return PF.active; },
  freeState() { return { active: PF.active, kind: PF.kind, valid: PF.valid, pos: [+PF.pos.x.toFixed(2), +PF.pos.y.toFixed(2), +PF.pos.z.toFixed(2)] }; },
  aim(yawDeg, pitchDeg) { player.yaw = (yawDeg * Math.PI) / 180; player.pitch = (pitchDeg * Math.PI) / 180; return true; },
  freeTick() { updateFreePlace(); return PF.valid; },
  commitFree() { commitFreePlace(); return true; },
  placeProp(kind, x, z, yaw = 0) {
    const rec = placeFreeItem(kind, x, floorY(player.floor), z, yaw, player.floor);
    markSave(); updateHUD(true); return { kind: rec.kind, x: rec.x, z: rec.z };
  },
  freeItems() { return { props: G.props.map((p) => p.kind), cctv: G.cctvUnits.length, cctvStock: G.cctvStock || 0, security: securityPct() }; },
  styleBrand(id, panel, base, tint) { G.brandStyle[id] = { panel, base, tint }; W.applyBrandStyle(id, { panel, base, tint }); markSave(); return true; },
  jump() { jump(); return { y: +player.jumpY.toFixed(3), grounded: player.grounded }; },
  // ── 신규 시스템 QA
  floor2Open() { return floor2Open(); },
  spawnThief() { const ev = spawnShoplifter(); return ev ? { state: ev.state, covered: ev.covered, shelf: ev.shelf.id } : null; },
  thiefInfo() { const e = G.secEvent; return e ? { state: e.state, covered: e.covered, t: +e.t.toFixed(1), done: e.done, x: e.c ? +e.c.pos.x.toFixed(2) : null, z: e.c ? +e.c.pos.z.toFixed(2) : null } : null; },
  catchThief() { catchShoplifter('player'); return true; },
  theftMarkerInfo() { const e = G.secEvent; return e && e.marker ? { visible: !!(e.marker.group && e.marker.group.visible && e.marker.group.parent), x: +e.marker.x.toFixed(2), z: +e.marker.z.toFixed(2), floor: e.marker.floor, state: e.state } : null; },
  lostItem() { const r = spawnLostItem(); return r ? { kind: r.kind, x: r.x, z: r.z } : null; },
  lostList() { return G.lostItems.map((r) => ({ kind: r.kind, x: r.x, z: r.z })); },
  pickupLost(i = 0) { const r = G.lostItems[i]; if (!r) return false; pickupLostItem(r); return true; },
  vipSpawn() { const v = spawnVipShopper(); return v ? v.c.vipWants.map((w) => w.pid) : null; },
  /* P0-03 QA 훅: 지정 상품으로 VIP 퍼스널 쇼퍼 강제 스폰 */
  vipSpawnFor(pids) {
    if (G.vipShopper) return null;
    const list = (pids || []).filter((p) => BY_ID[p]);
    if (!list.length) return null;
    const c = new Customer(GAME, { vip: true });
    c.group.position.set(1.4, 0, 11.0); c.layer = 0; c.state = 'walk'; c.personalShopper = true;
    c.vipWants = list.map((pid) => ({ pid, price: priceOf(pid), delivered: false }));
    G.customers.push(c); buildVipCrown(c);
    G.vipShopper = { c, t: 0, done: false, uid: nextVipUid(), rewarded: false, bonusPaid: 0, serviceRewarded: false };
    renderVipCard();
    return G.vipShopper.c.vipWants.map((w) => ({ pid: w.pid, price: w.price }));
  },
  vipInfo() { const v = G.vipShopper; if (!v) return null; return { done: v.done, uid: v.uid || null, rewarded: !!v.rewarded, serviceRewarded: !!v.serviceRewarded, bonusPaid: v.bonusPaid || 0, bonusCap: VIP_BONUS_CAP, bonusRate: VIP_BONUS_RATE, x: +v.c.pos.x.toFixed(2), z: +v.c.pos.z.toFixed(2), wants: v.c.vipWants.map((w) => ({ pid: w.pid, price: w.price, delivered: w.delivered })) }; },
  vipDeliver() { deliverToVipShopper(); return this.vipInfo(); },
  /* Phase C — VIP 보상·특별 장식 해금·배치 상태 (중복 지급 방지 검증용) */
  vipRewardInfo() {
    return {
      vipDone: G.vipDone || 0, vipSeq: G.vipSeq || 0,
      rewards: Object.keys(G.rewards || {}), rewardCount: Object.keys(G.rewards || {}).length,
      unlocked: [...(G.unlocked || [])],
      stock: { vipChandelier: propStockOf('vipChandelier'), goldPlanter: propStockOf('goldPlanter'), banner: propStockOf('banner') },
      props: (G.props || []).map((p) => ({ kind: p.kind, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +(p.yaw || 0).toFixed(2), floor: p.floor, region: p.region, visible: p.visible !== false, inScene: !!(p.ref && p.ref.parent) })),
      money: G.money, pt: Math.round(G.pt), day: G.day,
    };
  },
  /* 같은 손님에게 완료 보상을 다시 요구(플래그 가드) + 같은 uid 로 새 객체 재요구(고유 키 가드) — 둘 다 거절되어야 한다 */
  vipRetryReward() {
    const sh = G.vipShopper;
    const snap = () => ({ money: G.money, pt: Math.round(G.pt), vipDone: G.vipDone || 0, rewardCount: Object.keys(G.rewards || {}).length, stock: { vipChandelier: propStockOf('vipChandelier'), goldPlanter: propStockOf('goldPlanter'), banner: propStockOf('banner') } });
    const before = snap();
    const flagGuard = sh ? completeVipShopper(sh) : false;
    const keyGuard = completeVipShopper({ uid: (sh && sh.uid) || 'vip-none', rewarded: false });
    return { flagGuard, keyGuard, before, after: snap() };
  },
  /* 🏃 오픈런 이벤트 — 대기열·돌진·보너스·저장 상태 검수 */
  openRunInfo() {
    const o = G.openRun || {};
    return {
      state: o.state || 'idle', day: o.day || 0, count: o.count || 0, forced: !!o.forced, served: o.served || 0,
      bonusPt: o.bonusPt || 0, bonusSales: o.bonusSales || 0, t: +(o.t || 0).toFixed(2), until: +(o.until || 0).toFixed(2),
      left: G.customers.filter((c) => c.alive && c.openRunner && !c.openRunPaid).length,
      scheduled: openRunScheduledToday(), cap: custCap(), customers: G.customers.length,
      waiting: (o.waiting || []).filter((c) => c && c.alive).map((c) => ({ x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), state: c.state, layer: c.layer, yaw: +c.group.rotation.y.toFixed(2), badge: !!c.openRunSprite })),
      runners: G.customers.filter((c) => c.alive && c.openRunner).map((c) => ({ x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), state: c.state, rush: !!c.rush, paid: !!c.openRunPaid, basket: c.basket.length, qty: c.openRunQty || 0, layer: c.layer, moving: !!c.moving, shelf: c.shelf ? c.shelf.id : null, hot: c.shelf ? openRunHotScore(c.shelf) : 0, stuck: nav.insideCollider(c.layer, c.pos.x, c.pos.z, 0.02) || null })),
      banner: { hidden: $('openRunBanner') ? $('openRunBanner').classList.contains('hidden') : null, text: (($('openRunBanner') && $('openRunBanner').textContent) || '').replace(/\s+/g, ' ').trim(), rush: $('openRunBanner') ? $('openRunBanner').classList.contains('rush') : false },
      hotShelves: W.shelves.filter((s) => s.active && (s.floor ?? 0) === 0 && s.items.length && openRunHotScore(s) >= 3).map((s) => s.id),
      stats: { dayServed: G.stats.dayOpenRunServed || 0, dayBonus: G.stats.dayOpenRunBonus || 0, dayQty: G.stats.dayOpenRunQty || 0 },
    };
  },
  openRunForce() { return forceOpenRun(); },
  openRunOpen() { return openStore(); },
  scanReg(id) { const reg = G.registers.find((r) => r.def && r.def.id === id); if (!reg) return 0; let n = 0; for (const b of reg.items) if (!b.scanned) { scanItem(b); n++; } return n; },
  payReg(id, method = 'card') { const reg = G.registers.find((r) => r.def && r.def.id === id); if (!reg) return false; payRegister(reg, method); return true; },
  openRunnerReg() { const r = G.registers.find((r) => r.customer && r.customer.openRunner); return r ? { id: r.def.id, items: r.items.length, scanned: r.items.filter((b) => b.scanned).length } : null; },
  photoZone() { return { on: !!(W.photoZone && W.photoZone.visible), popup: !!G.popup }; },
  openPopup(id) { contractPopup(id || 'dessert'); return { popup: G.popup ? G.popup.id : null, photo: !!(W.photoZone && W.photoZone.visible) }; },
  ranking() { return regionRanking(); },
  myRank() { return regionRanking().findIndex((r) => r.me) + 1; },
  dayReport(n) { if (n) G.stats.daySales = n; return { sales: G.stats.daySales, spend: G.stats.daySpend || 0, brands: { ...(G.stats.brandSales || {}) },
    payCount: G.stats.dayPayCount || 0, itemQty: G.stats.dayItemQty || 0, servedCustomers: G.stats.dayServedCustomers || 0,
    autoCount: G.stats.dayAutoCount || 0, autoAmount: G.stats.dayAutoAmount || 0, vipGoods: G.stats.dayVipGoods || 0, vipBonus: G.stats.dayVipBonus || 0,
    otherIncome: G.stats.dayOtherIncome || 0, cashExpense: G.stats.dayCashExpense || 0, cogs: G.stats.dayCogs || 0,
    inventoryLoss: G.stats.dayInventoryLoss || 0, cashLoss: G.stats.dayCashLoss || 0, goods: G.stats.dayGoods || 0,
    profit: Econ.dayProfitSummary(G), breakdown: dayReceiptBreakdown(G.stats.daySales) }; },
  /* P0 공통 구조 검수 훅 — 재고 스냅샷(상품별 수량)·경제 상태·상품 ID 무결성 */
  inventory() { return inventorySnapshot(); },
  productAudit() { return productDataAudit(); },
  economyInfo() {
    ensureInv();
    const inv = G.inv;
    return {
      v: SAVE_VERSION_NUM(), saveKey: saveKey(), master: MASTER, day: G.day, dayClosed: G.dayClosed || 0,
      money: G.money, inv: { seq: inv.seq, txSeq: inv.txSeq, itemSeq: inv.itemSeq, txSeen: Object.keys(inv.txSeen).length, returned: Object.keys(inv.returned).length,
        overflow: { ...inv.overflow }, moves: inv.moves.length, cash: inv.cash.length, txLog: inv.txLog.length, dayCashIn: inv.dayCashIn, dayCashOut: inv.dayCashOut, dayStartMoney: inv.dayStartMoney },
      legacy: { ...(G.legacy || {}) },
      stats: { ...G.stats },
      profit: Econ.dayProfitSummary(G),
      inventory: (({ total, rows }) => ({ total, pids: Object.keys(rows).length }))(inventorySnapshot()),
      orders: G.orders.length, holding: G.holding ? { ...G.holding } : null,
      overflowStored: { ...inv.overflow },
    };
  },
  lastTx(n = 8) { const l = (G.inv && G.inv.txLog) || []; return l.slice(-n); },
  lastCash(n = 8) { const l = (G.inv && G.inv.cash) || []; return l.slice(-n); },
  /* P0-01 QA 훅(강제 테스트): 지정한 층의 자동매출 1회를 확률 무시하고 실행 */
  autoSaleForce(floorId = '3F') { const def = FLOORS.find((f) => f.id === floorId || f.code === floorId); if (!def) return null; return autoSalesForFloor(def, { force: true }); },
  autoSaleChance(floorId = '3F') { const def = FLOORS.find((f) => f.id === floorId || f.code === floorId); if (!def) return null; return autoSaleChanceFor(def); },
  endDayNow() { endDay(); return { phase: G.phase, rank: G.lastRank }; },
  orderNow() { const ok = orderNowFromModal(); return { ok, phase: G.phase, tab: tabletTab, modalHidden: $('dayModal').classList.contains('hidden') }; },
  /* 손맛 패치 검증 — 팝업 풀·콤보·오디오 상태 */
  fxShow(text, cls = 'money', x = null, y = null, life = 1250) { return popupFX.show(text, cls, x, y, life); },
  fx() {
    const cm = $('comboMeter');
    return {
      pool: popupFX.pool.length, live: popupFX.live(), spawned: popupFX.spawned, reused: popupFX.reused,
      combo: { count: comboMeter.count, best: comboMeter.best, window: comboMeter.window, max: comboMeter.max },
      comboShown: !!(cm && cm.classList.contains('on')), comboText: cm ? cm.textContent : '',
      audio: { enabled: audio.enabled, muted: !!settings.muted, state: audio.ctx ? audio.ctx.state : 'none', volume: audio.volume },
      soundLabel: $('soundLabel') ? $('soundLabel').textContent : '',
      pops: [...$('popups').children].map((el) => ({ cls: el.className, text: el.textContent })),
    };
  },
  carHit(x, z) { return carBlocks(x, z); },
  models() { return peopleLibInfo ? peopleLibInfo() : null; },
  ambient() { return AMBIENT.map((a) => ({ x: +a.group.position.x.toFixed(2), z: +a.group.position.z.toFixed(2), mode: a.mode, model: a.group.userData.look && a.group.userData.look.model })); },
  // ── 인물 애니메이션 검수용 — 모든 NPC 의 mixer 시간이 실제로 흘렀는지(포즈 갱신 여부) 확인
  npcAnim() {
    const info = (group) => {
      const ud = group && group.userData;
      if (!ud) return null;
      const arm = ud.bones && ud.bones.Bip01_L_UpperArm;
      const hand = ud.bones && ud.bones.Bip01_L_Hand;
      let handOff = null;
      if (hand) {
        const w = hand.getWorldPosition(new THREE.Vector3());
        const gp = group.getWorldPosition(new THREE.Vector3());
        handOff = [+(w.x - gp.x).toFixed(2), +(w.y - gp.y).toFixed(2), +(w.z - gp.z).toFixed(2)];
      }
      return {
        model: ud.look && ud.look.model, skinned: !!ud.skinned,
        mixer: ud.mixer ? +ud.mixer.time.toFixed(2) : null,
        armX: arm ? +arm.rotation.x.toFixed(3) : null,
        armZ: arm ? +arm.rotation.z.toFixed(3) : null,
        hand: handOff,
        y: +group.position.y.toFixed(3),
      };
    };
    return {
      booth: Object.fromEntries(Object.entries(G.boothStaff).map(([k, v]) => [k, info(v.actor && v.actor.group)])),
      stocker: G.staff.stocker ? { state: G.staff.stocker.state, moving: G.staff.stocker.moving, ...info(G.staff.stocker.group) } : null,
      ambient: AMBIENT.map((a) => info(a.group)),
      customers: G.customers.slice(0, 3).map((c) => info(c.group)),
      walkers: G.walkers.slice(0, 2).map((w) => info(w.group)),
    };
  },
  // ── 마스터 확인 모드 검사용
  masterInfo() {
    return {
      master: MASTER, want: WANT_MASTER, saveKey: saveKey(),
      zones: { ...G.zones }, floors: { ...G.floors },
      brands: [...G.brands].length, brandIds: [...G.brands],
      booths: W.booths.length, boothsVisible: W.booths.filter((b) => b.group.visible).length,
      shelvesActive: W.shelves.filter((s) => s.active).length, shelvesFilled: W.shelves.reduce((n, s) => n + s.items.length, 0),
      cashiers: Object.keys(G.boothStaff).length, registersActive: G.registers.filter((r) => r.active).length,
      stocker: G.staff.stocker ? G.staff.stocker.grade : 0,
      money: G.money, pt: Math.round(G.pt), rating: G.rating, parkingCap: G.parkingCap,
      transport: { ...G.transport },
      // d21: 보안 만렙·전 층 화장실 개방·계절 강제 상태
      security: G.security, securityPct: securityPct(), cctvSpots: G.cctv ? G.cctv.size : 0,
      restrooms: Object.fromEntries(['1F', '2F', '3F', '4F', '5F', 'B1'].map((f) => [f, { open: !!(G.restrooms[f] && G.restrooms[f].open), men: G.restrooms[f] ? G.restrooms[f].men : 0, women: G.restrooms[f] ? G.restrooms[f].women : 0 }])),
      seasonForce: G.seasonForce, season: G.season, weather: G.weather,
      seasonButtons: document.querySelectorAll('#masterSeason [data-mseason]').length,
    };
  },
  boothPos(id) {
    const b = W.booths.find((x) => x.id === id || x.brand === id);
    if (!b) return W.booths.map((x) => ({ id: x.id, brand: x.brand, cashier: x.mod.cashier }));
    return { id: b.id, brand: b.brand, floor: b.mod.floor, floorY: b.floorY, cashier: b.mod.cashier };
  },
  // QA: 화면 중앙 레이캐스트 — 무엇이 시야를 가리는지 확인
  probe() {
    const rc = new THREE.Raycaster();
    rc.far = 80;
    rc.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hits = rc.intersectObjects(scene.children, true).slice(0, 6);
    return hits.map((h) => ({
      d: +h.distance.toFixed(2), t: h.object.geometry && h.object.geometry.type,
      m: h.object.material && h.object.material.type,
      c: h.object.material && h.object.material.color ? h.object.material.color.getHexString() : null,
      p: [+h.point.x.toFixed(1), +h.point.y.toFixed(1), +h.point.z.toFixed(1)],
      cam: [+camera.position.x.toFixed(1), +camera.position.y.toFixed(1), +camera.position.z.toFixed(1)],
      yaw: +player.yaw.toFixed(2), pitch: +player.pitch.toFixed(2),
    }));
  },
  playerFloor() { return player.floor; },
  // QA: 화면 중앙 레이캐스트 — 오브젝트 이름·계층까지 (가림 원인 추적)
  probeDetail() {
    const rc = new THREE.Raycaster(); rc.far = 40;
    rc.setFromCamera(new THREE.Vector2(0, 0), camera);
    return rc.intersectObjects(scene.children, true).slice(0, 8).map((h) => {
      const o = h.object; const names = []; let p = o; for (let i = 0; i < 5 && p; i++) { if (p.name) names.push(p.name); p = p.parent; }
      const gp = o.getWorldPosition(new THREE.Vector3());
      return { d: +h.distance.toFixed(2), t: o.geometry && o.geometry.type, names: names.join(' < '), col: o.material && o.material.color ? o.material.color.getHexString() : null, map: !!(o.material && o.material.map), wp: [+gp.x.toFixed(2), +gp.y.toFixed(2), +gp.z.toFixed(2)], sc: o.scale ? +o.scale.x.toFixed(2) : null };
    });
  },
  playerPos() { return { x: +player.pos.x.toFixed(2), z: +player.pos.z.toFixed(2), floor: player.floor, y: +playerY().toFixed(2) }; },
  tick(n = 1, dt = 1 / 30) { for (let i = 0; i < n; i++) { stepSim(dt); if (G.phase === 'play') updatePlayer(dt); } return this.playerPos(); },
  staffCount() { return { kids: G.customers.filter((c) => c.child).length, total: G.customers.length }; },
  // 플레이어와 손님 사이 거리 — 몸속 침범(카메라 가림) 검수용
  crowd() {
    const pp = player.pos;
    return G.customers.map((c) => ({ d: +Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z).toFixed(2), layer: c.layer, state: c.state }))
      .sort((a, b) => a.d - b.d).slice(0, 8);
  },
  preset(id) { const p = PRESETS[id]; if (!p) return null; playerLook = { ...PRESETS.ceo_m, ...p, role: 'player' }; buildPlayerAvatar(); return { model: playerLook.model, height: playerLook.height }; },
  freeLook(id) {
    const pres = PRESETS[id] || PRESETS.ceo_m;
    playerLook = { ...pres, role: 'player' };
    if (CHAR.open) { CHAR.look = normalizeLook({ ...playerLook }); renderCharControls(); refreshCharPreview(); }
    buildPlayerAvatar();
    return { model: playerLook.model };
  },
  charPanel(on) { if (on) openCustomizer(); else closeCustomizer(); return !!CHAR.open; },
  third(on) { if (player.third !== !!on) toggleThird(); return player.third; },
  cameraAt(x, y, z, lx, ly, lz) { player.third = true; camera.position.set(x, y, z); camera.lookAt(lx, ly, lz); },
  /* QA 전용 — 애니메이션 루프가 덮어쓰지 않는 고정 카메라 (렌더 프레임에 그대로 적용) */
  cam(x, y, z, lx, ly, lz) { QA_CAM = [x, y, z, lx, ly, lz]; return QA_CAM; },
  camOff() { QA_CAM = null; return true; },
  /* QA 전용 — 그림자·톤 조회 */
  renderInfo() {
    return {
      shadow: !!renderer.shadowMap.enabled, type: renderer.shadowMap.type,
      sunBias: W.sun ? W.sun.shadow.bias : null, sunNormalBias: W.sun ? W.sun.shadow.normalBias : null,
      sunMap: W.sun ? W.sun.shadow.mapSize.x : null, sunI: W.sun ? W.sun.intensity : null,
      sunPos: W.sun ? W.sun.position.toArray().map((v) => +v.toFixed(1)) : null,
      exposure: renderer.toneMappingExposure, toneMapping: renderer.toneMapping,
      hemi: W.hemi ? W.hemi.intensity : null, outdoorAmb: W.outdoorAmb ? W.outdoorAmb.intensity : null,
      post: usePost, quality, hour: +hourNow().toFixed(2),
    };
  },
  qaCam(x, y, z, lx, ly, lz) { QA_CAM = [x, y, z, lx, ly, lz]; return true; },
  qaCamOff() { QA_CAM = null; return true; },
  qaShadow(on) { if (W.sun) { W.sun.castShadow = !!on; renderer.shadowMap.needsUpdate = true; } return !!on; },
  tower(n) { if (W.setTowerHeight) W.setTowerHeight(n); return n; },
  qaHold(code) { keys.add(code); return [...keys]; },
  qaRelease(code) { keys.delete(code); return [...keys]; },
  qaWalk(n = 60, dt = 1 / 30) { for (let i = 0; i < n; i++) updatePlayer(dt); return this.playerPos(); },
  tp(x, z, floor = 0, yaw = null, pitch = 0) {
    player.pos.set(x, 0, z);
    player.floor = floor;
    if (yaw !== null) player.yaw = yaw;
    player.pitch = pitch;
    return { x: player.pos.x, z: player.pos.z, floor: player.floor, y: playerY() };
  },
  spawnCrowd(n = 6) {
    for (let i = 0; i < n; i++) {
      const c = new Customer(GAME, { child: i === n - 1, vip: i === n - 2 });
      c.group.position.set(-2.4 + i * 0.9, 0, 13.2 - (i % 2) * 0.7);
      c.layer = 0; c.state = 'idle';
      G.customers.push(c);
    }
    return G.customers.length;
  },
  lookAtPos(x, y, z) { this.lookAt(x, y, z); return true; },
  lightInfo() {
    const out = {};
    for (const [k, v] of Object.entries(W.lights)) {
      if (!Array.isArray(v)) continue;
      out[k] = v.map((l) => ({ i: l.intensity, max: l.userData.max }));
    }
    return { lights: out, groups: Object.fromEntries(Object.entries(W.floorGroups || {}).map(([k, g]) => [k, g.visible])) };
  },
  colliderAt(x, z, floor = 0) {
    const tags = [];
    for (const c of nav.colliders) {
      if (c.floor !== null && c.floor !== undefined && c.floor !== floor) continue;
      if (x > c.x1 - 0.29 && x < c.x2 + 0.29 && z > c.z1 - 0.29 && z < c.z2 + 0.29) tags.push(c.tag + (c.active === false ? '(off)' : '') + ` [${c.x1.toFixed(2)},${c.x2.toFixed(2)},${c.z1.toFixed(2)},${c.z2.toFixed(2)}]`);
    }
    return tags;
  },
  jumpState() { return { jumpY: +player.jumpY.toFixed(3), vy: +player.vy.toFixed(3), grounded: player.grounded }; },
  hour() { return +hourNow().toFixed(2); },
  armDrop(v) { setArmDrop(v); return v; },
  boxes() { return G.boxes.map((b) => ({ pid: b.productId, units: b.units, booth: b.booth ? b.booth.id : null, floor: b.booth ? (b.booth.floor ?? 0) : (b.floor ?? 0), stand: b.stand })); },
  stockerInfo() { const s = G.staff.stocker; if (!s) return null; return { state: s.state, layer: s.layer, x: +s.pos.x.toFixed(2), z: +s.pos.z.toFixed(2), moving: !!s.moving, boxPid: s.boxPid || null, units: s.units || 0, targetShelf: s.targetShelf ? s.targetShelf.id : null, boxBoothId: s.boxFromBooth || s.boxBoothId || null, boxFromBooth: s.boxFromBooth || null, arriveFailed: !!s._arriveFailed, retryT: +(s.retryT || 0).toFixed(2), path: (s.path || []).length, fatigue: +(s.fatigue || 0).toFixed(2), carry: !!s.carry }; },
  qaFloorBox(pid) { if (!BY_ID[pid]) return false; const s = G.staff.stocker; const x = s ? s.pos.x + 0.5 : -8.5, z = s ? s.pos.z : 8.0, f = s ? (s.layer | 0) : 0; spawnFloorBox(pid, BY_ID[pid].qty, x, z, f); return true; },
  decor(id) { buyDecor(id); renderTablet(); },
  cctv(id) { buyCCTV(id); renderTablet(); },
  popup(id) { contractPopup(id); renderTablet(); },
  sale() { return toggleSale(); },
  saleState() {
    const w = saleWindow();
    const sp = PRODUCTS.find((p) => G.brands.has(p.brand)) || PRODUCTS[0];
    const btn = $('btnSale');
    return {
      active: !!G.sale.active, until: +(G.sale.until || 0).toFixed(2), remaining: saleRemaining(), usedDay: G.sale.usedDay || 0, day: G.day,
      ok: w.ok, why: w.why, hour: +hourNow().toFixed(2), rate: SALE_RATE, window: [SALE_FROM_HOUR, SALE_TO_HOUR], duration: SALE_DURATION,
      sample: { pid: sp.id, base: priceOf(sp.id), now: saleUnitPrice(sp.id), expected: Math.round(priceOf(sp.id) * (1 - SALE_RATE) / 100) * 100 },
      signsOn: !!W.saleOn, saleBannersVisible: !!(W.saleGroup && W.saleGroup.visible),
      glow: W.signGlowMats ? { n: W.signGlowMats.length, fascia: +W.fasciaMat.emissiveIntensity.toFixed(3), inner: +W.innerSignMat.emissiveIntensity.toFixed(3), first: +W.signGlowMats[0].mat.emissiveIntensity.toFixed(3), firstBase: +W.signGlowMats[0].base.toFixed(3) } : null,
      bannerHidden: $('saleBanner').classList.contains('hidden'), bannerText: ($('saleBanner').querySelector('span') || {}).textContent || '',
      btnOn: !!(btn && btn.classList.contains('on-air')), btnOff: !!(btn && btn.classList.contains('off')), btnText: btn ? (btn.querySelector('span') || {}).textContent : '',
    };
  },
  saleReset() { G.sale = { active: false, until: 0, usedDay: 0 }; if (W.setSaleMode) W.setSaleMode(false); updateHUD(true); return true; },
  saleGlowBase() { return (W.signGlowMats || []).map((s) => ({ base: +s.base.toFixed(4), now: +s.mat.emissiveIntensity.toFixed(4) })); },
  lastPay() { return G.lastPay ? { ...G.lastPay } : null; },
  registerTotals() { return G.registers.filter((r) => r.customer).map((r) => ({ id: r.def.id, total: registerTotal(r), scanned: registerScannedTotal(r), posTotal: r.posTotal != null ? r.posTotal : null, items: r.items.map((b) => ({ pid: b.productId, price: b.price, snapSale: !!b.snapSale, scanned: !!b.scanned })) })); },
  setHour(h) { G.dayElapsed = Math.max(0, Math.min(G.dayLength, ((h - 10) / 12) * G.dayLength)); applySkyTime(true); updateHUD(true); return +hourNow().toFixed(2); },
  quest() {
    const q = G.quest; if (!q) return null;
    return { day: q.day, setId: q.setId, claimed: !!q.claimed, next: q.next,
      goals: q.goals.map((g) => ({ label: g.label, metric: g.metric, v: questMetric(g.metric), target: g.target, done: !!g.done })),
      card: ($('questCard') && $('questCard').textContent || '').replace(/\s+/g, ' ').trim() };
  },
  questPick(id) { if (G.quest) { G.quest.next = id; renderQuestPick(); } return G.quest && G.quest.next; },
  questComplete() { return questAward(true); },
  unify(shelfId, pid) { const sh = W.shelves.find((x) => x.id === shelfId); return unifyShelf(sh, pid || (sh && sh.tier)); },
  shelfPids() { return W.shelves.filter((s) => s.active).map((s) => ({ id: s.id, slots: s.slotPid.slice(), n: s.items.length })); },
  customersRaw() { return G.customers.map((c) => ({ x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), state: c.state, moving: c.moving, layer: c.layer })); },
  customerStuck() {
    const out = [];
    for (const c of G.customers) {
      const tag = nav.insideCollider(c.layer, c.pos.x, c.pos.z, 0.02);
      if (tag) out.push({ x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), tag, state: c.state });
    }
    return out;
  },
  closeNow() { closeStore(); if (G.closing) endDay(); return { phase: G.phase, customers: G.customers.length }; },
  simulate(sec, dt = 1 / 30) {
    const n = Math.ceil(sec / dt);
    for (let i = 0; i < n; i++) {
      if (G.phase === 'modal') nextDay();
      if (G.phase !== 'play') break;
      stepSim(dt);
    }
    return this.state();
  },
  posePeople() {
    const spots = [[-1.7, 12.3, 0.35], [-0.4, 12.9, -0.18], [0.9, 12.4, 0.22], [2.1, 12.9, -0.35], [1.4, 13.6, 0.1]];
    for (const [x, z, yaw] of spots) {
      const c = new Customer(GAME, { vip: Math.random() < 0.35 });
      c.group.position.set(x, 0, z);
      c.group.rotation.y = yaw;
      c.state = 'idle';
      c.planned = true;
      G.customers.push(c);
    }
    this.teleport(0.2, 14.6, 0, -4, 0);
    return true;
  },
  spawnKid(x = 0.8, z = 12.6) {
    const c = new Customer(GAME, { child: true });
    c.group.position.set(x, 0, z);
    c.layer = 0; c.state = 'idle'; c.planned = true;
    G.customers.push(c);
    return { model: c.group.userData.look.model, h: +(c.group.userData.heightM || 0).toFixed(2) };
  },
  spawnCustomer(n = 1, opts = {}) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const c = new Customer(GAME, { vip: !!opts.vip, shady: !!opts.shady });
      // 분수 광장(문 밖 먼 곳)에서 스폰 — 정문까지 직접 걸어 들어온다
      const sp = plazaSpawnSpot();
      c.group.position.set(sp.x, 0, sp.z);
      c.layer = 0;
      G.customers.push(c);
      enterStore(c);
      out.push(c);
    }
    return out.length;
  },
  teleport(x, z, yawDeg = 0, pitchDeg = 0, floor = 0) {
    player.pos.set(x, 0, z);
    player.floor = floor;
    player.yaw = (yawDeg * Math.PI) / 180;
    player.pitch = (pitchDeg * Math.PI) / 180;
  },
  lookAt(x, y, z) {
    const dx = x - camera.position.x, dy = y - camera.position.y, dz = z - camera.position.z;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  },
  aimAt(kind, index = 0) {
    let obj = null;
    if (kind === 'belt') {
      const reg = G.registers.find((r) => r.customer && r.items.some((b) => !b.scanned));
      if (!reg) return null;
      obj = reg.items.filter((b) => !b.scanned)[index]?.group;
    } else {
      obj = W.interactables.filter((o) => o.userData.kind === kind && (!o.userData.shelf || o.userData.shelf.active) && (!o.userData.reg || o.userData.reg.active))[index];
    }
    if (!obj) return null;
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    let sx = c.x, sz = c.z + 1.3;
    if (kind === 'shelf') {
      const s = obj.userData.shelf;
      sx = s.stand.x; sz = s.stand.z;
      player.pos.set(sx, 0, sz); player.floor = s.zone === 'floor2' ? 1 : 0;
      camera.position.set(sx, playerY() + player.eye, sz);
      this.lookAt(c.x, c.y, c.z);
      return { id: s.id, pid: s.productId, free: s.free(), stand: s.stand };
    }
    if (kind === 'pos' || kind === 'card' || kind === 'cash') {
      const reg = obj.userData.reg;
      sx = reg.def.player.x; sz = reg.def.player.z;
      if (reg.def.kind === 'self') { sx = reg.def.customer.x; sz = reg.def.customer.z + 0.8; }
    }
    if (kind === 'belt') { const reg = obj.userData.beltRef.reg; sx = reg.def.player.x; sz = reg.def.player.z; }
    player.pos.set(sx, 0, sz); player.floor = 0;
    camera.position.set(sx, player.eye, sz);
    this.lookAt(c.x, c.y, c.z);
    return { c: c.toArray(), stand: [sx, sz] };
  },
  aimShelf(pid, nth = 0) {
    let cands = W.interactables.filter((o) => o.userData.kind === 'shelf' && o.userData.shelf.active && o.userData.shelf.slotPid.includes(pid) && o.userData.shelf.free() > 0);
    if (!cands.length) cands = W.interactables.filter((o) => o.userData.kind === 'shelf' && o.userData.shelf.active && o.userData.shelf.free() > 0 && (!pid || o.userData.shelf.brand === BY_ID[pid].brand));
    if (!cands[nth]) return null;
    const s = cands[nth].userData.shelf;
    player.pos.set(s.stand.x, 0, s.stand.z); player.floor = s.zone === 'floor2' ? 1 : 0;
    camera.position.set(s.stand.x, playerY() + player.eye, s.stand.z);
    const c = cands[nth].getWorldPosition(new THREE.Vector3());
    this.lookAt(c.x, c.y, c.z);
    return { id: s.id, pid: pid, free: s.free(), slots: s.slotPid.slice(), stand: s.stand };
  },
  giveBox(pid = 'handcream') {
    if (G.holding) return false;
    const p = BY_ID[pid];
    G.holding = { productId: pid, units: p.qty };
    heldBox.visible = true;
    updateCarry();
    return true;
  },
  stageCheckout(pids = ['handcream'], opts = {}) {
    const reg = G.registers.find((r) => r.active && (!opts.booth || r.def.boothId === opts.booth)) || G.registers.find((r) => r.active);
    if (reg.customer) {
      reg.items.forEach((b) => { scene.remove(b.group); beltMeshes = beltMeshes.filter((x) => x !== b.group); });
      reg.items = []; reg.customer = null; reg.wrap = false; reg.autoMode = null;
    }
    const c = new Customer(GAME, { vip: !!opts.vip, shady: !!opts.shady });
    c.group.position.set(reg.def.customer.x, 0, reg.def.customer.z);
    c.group.rotation.y = Math.PI;
    c.wantsGift = opts.gift !== undefined ? !!opts.gift : c.wantsGift;
    if (opts.openRun) { c.openRunner = true; c.openRunPt = 2; if (opts.gift === undefined) c.wantsGift = false; }
    c.basket = pids.map((pid) => ({ pid, price: saleUnitPrice(pid), snapSale: !!G.sale.active, uid: Econ.nextItemUid(G) }));
    c.basketValue = c.basket.reduce((s, b) => s + b.price, 0);
    c.state = 'atRegister';
    c.reg = reg;
    G.customers.push(c);
    reg.customer = c;
    reg.wrap = false;
    reg.items = [];
    c.patience = (c.vip ? 200 : 150) * diff().patience;   // 실제 atRegister 와 같은 인내심 공식
    // 벨트로 옮긴 상품은 장바구니에서 비운다 — 실제 atRegister 와 동일(같은 상품 참조 중복 반환 방지)
    pids.forEach((pid, i) => addBeltItem(reg, c.basket[i], i));
    c.basket = [];
    refreshPOS(reg);
    if (opts.shady) later(0.9, () => resolveTheft(c, reg));
    return true;
  },
  scanAll() { const reg = G.registers.find((r) => r.customer); if (reg) reg.items.forEach((b) => { if (!b.scanned) scanItem(b); }); },
  pay(method = 'card') { const reg = G.registers.find((r) => r.customer); if (reg) payRegister(reg, method); },
  /* 계산대 패치 검증 — 마커·안내 바·가이드·벨트 상품·POS 상태 */
  checkoutInfo() {
    const reg = currentRegister();
    const w = nearestWaitingRegister();
    return {
      current: reg ? reg.def.id : null,
      waiting: w ? { id: w.reg.def.id, dist: +w.dist.toFixed(2), sameFloor: w.sameFloor, customer: !!w.reg.customer, queue: w.reg.q ? w.reg.q.length : 0 } : null,
      barHidden: $('checkoutBar').classList.contains('hidden'),
      guideHidden: $('checkoutGuide').classList.contains('hidden'),
      guideTitle: $('cgTitle') ? $('cgTitle').textContent : '',
      guideNote: $('cgNote') ? $('cgNote').textContent : '',
      hover: G.hover ? { kind: G.hover.kind, pid: G.hover.item ? G.hover.item.productId : null, dist: G.hover.dist ? +G.hover.dist.toFixed(2) : null } : null,
      pitchDeg: +(player.pitch * 180 / Math.PI).toFixed(1),
      regs: G.registers.filter((r) => r.active).map((r) => ({
        id: r.def.id, customer: !!r.customer, queue: r.q.length, markerVisible: !!(r.world.marker && r.world.marker.root.visible),
        items: r.items.map((b) => ({ pid: b.productId, price: b.price, scanned: b.scanned, pos: [+b.group.position.x.toFixed(2), +b.group.position.y.toFixed(2), +b.group.position.z.toFixed(2)], kids: b.group.children.length, tag: !!(b.group.userData.beltProduct) })),
        pos: r.world.pos ? { w: r.world.pos.canvas.width, h: r.world.pos.canvas.height } : null,
      })),
    };
  },
  reliefInfo() { return { money: G.money, reliefDay: G.reliefDay || 0, day: G.day, cheapest: cheapestBoxPrice(), eligible: reliefEligible(), amount: RELIEF_AMOUNT }; },
  grantRelief() { return grantRelief(); },
  toggleWrap() { toggleWrap(); },
  register(id) { return G.registers.find((r) => r.def.id === id); },
  shelfInfo() { return W.shelves.filter((s) => s.active).map((s) => ({ id: s.id, brand: s.brand, pid: s.productId, slots: s.slotPid.slice(), zone: s.zone, n: s.items.length, max: s.max, stand: s.stand })); },
  // ── MGD-009 QA 훅: 매대 선택·도착·구매 검증용
  shelfSelectable(id, fromLayer = null) { const s = W.shelves.find((x) => x.id === id); return shelfSelectable(s, fromLayer); },
  shelfPool(opts = {}) { return unlockedShelfPool(opts).map((s) => s.id); },
  qaBrowse(custIndex, shelfId, opts = {}) {
    const c = G.customers[custIndex]; const s = W.shelves.find((x) => x.id === shelfId);
    if (!c || !s) return { ok: false, why: !c ? 'no-customer' : 'no-shelf' };
    window.__QA_BROWSE_CB = window.__QA_BROWSE_CB || {};
    const tag = opts.tag || ('b' + Math.floor(Math.random() * 1e6));
    window.__QA_BROWSE_CB[tag] = 0;
    browse(c, s, () => { window.__QA_BROWSE_CB[tag] = (window.__QA_BROWSE_CB[tag] || 0) + 1; }, opts);
    return { ok: true, tag, shelf: s.id, state: c.state, hasSnap: !!c._browse };
  },
  qaBrowseCb(tag) { return (window.__QA_BROWSE_CB && window.__QA_BROWSE_CB[tag]) || 0; },
  qaTakeFromShelf(custIndex, shelfId) {
    const c = G.customers[custIndex]; const s = W.shelves.find((x) => x.id === shelfId);
    if (!c || !s) return { ok: false };
    window.__QA_TAKE_CB = window.__QA_TAKE_CB || 0;
    const before = window.__QA_TAKE_CB;
    takeFromShelf(c, s, () => { window.__QA_TAKE_CB++; }, null);
    return { ok: true, cbBefore: before, cbAfter: window.__QA_TAKE_CB };
  },
  qaBrowseInfo(custIndex) {
    const c = G.customers[custIndex]; if (!c) return null;
    return { state: c.state, shelf: c.shelf ? c.shelf.id : null, moving: !!c.moving, x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), layer: c.layer, basket: c.basket.length,
      snap: c._browse ? { phase: c._browse.phase, shelfId: c._browse.shelfId, layer: c._browse.layer, sx: +c._browse.sx.toFixed(2), sz: +c._browse.sz.toFixed(2), hasTimer: !!c._browse.timer, failed: !!c._browse.failed } : null,
      timers: G.timers.length };
  },
  glbInfo() { return glbStats(); },
  glbPreload(keys) { preloadGLBs(keys); return true; },
  glbFloorInfo() { return { mapSize: GLB_FLOOR_MAP_SIZE, queued: _glbFloorQueued.size, booted: _glbBooted, ...glbFloorMapInfo() }; },
  glbPreloadFloor(fid) { return preloadGLBsForFloor(fid); },
  ctxInfo() {
    const gl = renderer.getContext();
    return { lost: CTX.lost, restored: CTX.restored, isLost: !!(gl && gl.isContextLost && gl.isContextLost()),
      overlayHidden: $('ctxLost') ? $('ctxLost').classList.contains('hidden') : null,
      title: $('ctxTitle') ? $('ctxTitle').textContent : null, msg: $('ctxMsg') ? $('ctxMsg').textContent : null };
  },
  // g5 검수: 실사형 에스컬레이터 GLB 4대(1F↔2F 2 · 1F↔B1 2) 배치·폴백 상태
  escalatorInfo() {
    const st = W.escalatorGLB || { total: 0, mounted: 0, applied: false, holders: [] };
    return {
      key: 'escalator-realistic', loaded: glbStats().loaded.includes('escalator-realistic'), failed: glbStats().failed.includes('escalator-realistic'),
      total: st.total, mounted: st.mounted, applied: !!st.applied,
      codeVisible: { stairs: !!(W.stairs && W.stairs.visible), escalator: !!(W.escalator && W.escalator.visible), b1Escalator: !!(W.b1Escalator && W.b1Escalator.visible) },
      units: (st.holders || []).map((h) => ({
        applied: !!h.userData.glbApplied, parent: h.parent === scene, pos: [+h.position.x.toFixed(2), +h.position.y.toFixed(3), +h.position.z.toFixed(3)],
        dims: h.userData.escalator ? Object.fromEntries(Object.entries(h.userData.escalator).map(([k, v]) => [k, +v.toFixed(3)])) : null,
        children: h.children.length, visible: h.visible,
      })),
      treads: { esc: (W.escalatorTreads || []).length, b1: (W.b1Treads || []).length },
    };
  },
  nav: {
    version: () => nav.version,
    path: (x0, z0, l0, x1, z1, l1) => nav.findPath(x0, z0, l0, x1, z1, l1),
    // QA: 격자·콜라이더 직접 조회 (2F 투명 벽·고립 구역 검사)
    free: (ly, x, z, r = 0.26) => nav.pointFree(ly, x, z, r),
    inside: (ly, x, z, shrink = 0) => nav.insideCollider(ly, x, z, shrink),
    cols: (ly) => nav.colliders.filter((c) => c.floor === null || c.floor === undefined || c.floor === ly)
      .map((c) => ({ tag: c.tag, f: c.floor, b: [+c.x1.toFixed(2), +c.x2.toFixed(2), +c.z1.toFixed(2), +c.z2.toFixed(2)], active: c.active })),
    grid: (ly) => {
      const rows = [];
      for (let j = 0; j < nav.nz; j++) {
        let row = '';
        for (let i = 0; i < nav.nx; i++) row += nav.blocked[ly][nav.idx(i, j)] ? '#' : '.';
        rows.push(row);
      }
      return { rows, x1: nav.b.x1, z1: nav.b.z1, cell: nav.cell };
    },
    // 자유 칸의 연결 요소 — 본체와 끊긴 주머니(플레이어가 갇히는 곳)를 찾는다
    pockets: (ly, seedX = 0, seedZ = 13) => {
      const nx = nav.nx, nz = nav.nz, arr = nav.blocked[ly];
      const seen = new Uint8Array(nx * nz);
      const si = nav.ix(seedX), sj = nav.iz(seedZ);
      const stack = [[si, sj]];
      seen[nav.idx(si, sj)] = 1;
      while (stack.length) {
        const [i, j] = stack.pop();
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b2 = j + dj;
          if (!nav.inGrid(a, b2)) continue;
          const k = nav.idx(a, b2);
          if (seen[k] || arr[k]) continue;
          seen[k] = 1; stack.push([a, b2]);
        }
      }
      const out = [];
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const k = nav.idx(i, j);
        if (!arr[k] && !seen[k]) out.push({ i, j, x: +nav.cx(i).toFixed(1), z: +nav.cz(j).toFixed(1) });
      }
      return { pockets: out, count: out.length };
    },
    // 막힌 칸을 콜라이더 태그로 되짚는다
    blockerOf: (ly, x, z) => {
      const out = [];
      for (const c of nav.colliders) {
        if (c.floor !== null && c.floor !== undefined && c.floor !== ly) continue;
        if (c.active === false) continue;
        if (x > c.x1 - 0.28 && x < c.x2 + 0.28 && z > c.z1 - 0.28 && z < c.z2 + 0.28) out.push(c.tag);
      }
      return out;
    },
  },
  collisionReport() {
    const violations = [];
    let samples = 0;
    for (const c of G.customers) {
      for (const p of c.trail) {
        samples++;
        const tag = nav.insideCollider(p.layer, p.x, p.z, 0.0);
        if (tag) violations.push({ who: c.vip ? 'vip' : 'customer', x: +p.x.toFixed(2), z: +p.z.toFixed(2), layer: p.layer, tag });
      }
      // 경로 노드
      for (const node of c.path) {
        const tag = nav.insideCollider(node.layer, node.x, node.z, 0.0);
        if (tag) violations.push({ who: 'path', x: +node.x.toFixed(2), z: +node.z.toFixed(2), layer: node.layer, tag });
      }
    }
    return { violations: violations.slice(0, 40), count: violations.length, samples, customers: G.customers.length };
  },
  queueReport() {
    const out = [];
    for (const r of G.registers) {
      if (!r.active) continue;
      out.push({
        id: r.def.id, customer: r.customer ? { x: +r.customer.pos.x.toFixed(2), z: +r.customer.pos.z.toFixed(2) } : null,
        queue: r.q.map((c) => [+c.pos.x.toFixed(2), +c.pos.z.toFixed(2)]),
        spot: r.def.customer, registerBox: W.colliders.find((c) => c.tag === 'register-' + r.def.id),
      });
    }
    return out;
  },
  customersPos() { return G.customers.map((c) => ({ x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), layer: c.layer, state: c.state, vip: c.vip, basket: c.basket.length })); },
  zones() { return { ...G.zones }; },
  /* MGD-006 1F A안 QA — 단계 상태·가림막/가구 전환·거래·통행 게이트·재고 스냅샷 */
  f1Stage() {
    const un = f1UnlockedStage();
    const next = f1NextStage();
    return {
      stage: G.f1Stage, unlocked: un, legacy: G.f1Legacy || null, zonesFashion: !!G.zones.fashion,
      next, nextCost: (F1_STAGES[next - 1] || {}).cost || 0, lastTx: G.f1LastTx ? { ...G.f1LastTx } : null,
      layout: W.f1StageInfo ? W.f1StageInfo() : null,
    };
  },
  f1Buy(stage) { const ok = buyF1Stage(stage === undefined ? f1NextStage() : Number(stage)); updateHUD(true); if (G.phase === 'tablet') renderTablet(); return !!ok; },
  f1Point(x, z) { return { stageAt: f1StageAt(x, z), free: nav.pointFree(0, x, z, 0.26), gate: f1StageGate(x, z, f1UnlockedStage()) }; },
  invSnapshot() { return inventorySnapshot(); },   // 기존 상품별 수량 추적(매대·창고·박스·발주·장바구니·벨트·overflow) 그대로
  colliderCount() { return W.colliders.filter((c) => c.active).length; },
  plan() { return { hits: planHits.map((h) => ({ ...h })), floor: planFloor }; },
  setPlanFloor(f) { planFloor = FLOOR_BY_ID[String(f).toUpperCase()] ? String(f).toUpperCase() : (Number(f) === 2 ? '2F' : '1F'); if (G.phase === 'tablet') renderTablet(); },
  elevator() { if (W.elevatorPad) useElevator(); },
  screenshotPose(name) {
    const poses = {
      start: { x: 0.6, z: 13.6, yaw: 14, pitch: -3 },
      interior: { x: -7.9, z: 5.9, yaw: 2, pitch: -5 },
      corner: { x: -4.4, z: 8.9, yaw: 52, pitch: -4 },
      characters: { x: 0.2, z: 13.6, yaw: 0, pitch: -3 },
      lounge: { x: -8.9, z: 12.6, yaw: 258, pitch: -5 },
      exterior: { x: 0.0, z: 23.0, yaw: 0, pitch: 6 },
      facade: { x: 0, z: 19.0, yaw: 0, pitch: 8 },
      food: { x: -2.2, z: -3.2, yaw: 178, pitch: -4 },
      secondfloor: { x: 2.0, z: -3.0, yaw: 186, pitch: -6, floor: 1 },
      checkout: { x: -8.0, z: 4.7, yaw: 182, pitch: -10 },
      park: { x: -6.0, z: 22.5, yaw: 8, pitch: -3 },
      atrium: { x: -0.6, z: 2.2, yaw: 182, pitch: 6 },
      atrium2: { x: -0.4, z: -11.5, yaw: 4, pitch: 10, floor: 1 },
      street: { x: 0, z: 20.0, yaw: 180, pitch: 2 },
    };
    const p = poses[name] || poses.start;
    this.teleport(p.x, p.z, p.yaw, p.pitch, p.floor || 0);
  },
  camera, scene, renderer, W, G, player, THREE, Econ,
};
