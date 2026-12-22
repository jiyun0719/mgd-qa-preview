// 건물 배치 상수 — store.js와 game.js·floors.js가 함께 쓴다.
/* ================= 매장 확장 배율 =================
   2026-12-16 2단계 2트랙: 매장 평수·통로를 1.35배로 넓힌다.
   · 홀·외벽·슬래브·에스컬레이터 같은 구조물은 아래 L 값이 이미 확장된 좌표다.
   · 손으로 찍어 둔 가구·소품 좌표(설계 좌표)는 spreadGroup() 으로 같은 배율만큼
     바깥으로 펼친다(크기는 그대로 두고 위치만 이동 → 통로가 넓어진다).
   · 설계 좌표로 적힌 게임 좌표(스폰·동선 등)는 ex()/ez() 로 옮긴다. */
export const EXP = 1.35;
export const ex = (v) => v * EXP;
export const ez = (v) => v * EXP;
// 설계 좌표로 지은 그룹의 자손 위치를 모두 바깥으로 펼친다(회전은 유지, 크기는 유지).
export function spreadGroup(root) {
  root.traverse((o) => {
    if (o === root) return;
    o.position.x *= EXP;
    o.position.z *= EXP;
  });
}
// 콜라이더 사각형을 같은 규칙으로 옮긴다 — 중심은 배율만큼, 크기는 그대로.
export function spreadRect(x1, x2, z1, z2) {
  const cx = (x1 + x2) / 2 * EXP, cz = (z1 + z2) / 2 * EXP;
  const hx = Math.abs(x2 - x1) / 2, hz = Math.abs(z2 - z1) / 2;
  return [cx - hx, cx + hx, cz - hz, cz + hz];
}

/* 엘리베이터 카(전 층 공통 위치) — 서벽에 매립된 카 내부와 문 개구부.
   floors.js(코어 건축·콜라이더) · store.js(서벽 콜라이더 비우기) · pathfind.js(카 내부 통행 허용)가 함께 쓴다. */
export const ELEV_CAB = { x1: -18.29, x2: -16.69, z1: -3.30, z2: -1.70, cz: -2.5, dw: 1.52 };

export const L = {
  floor: { x1: -17.55, x2: 17.55, z1: -20.25, z2: 20.25, h1: 4.0, h2: 7.75, slabZMax: 2.03 },
  // 에스컬레이터는 좌·우 양옆 대칭 두 대 — 램프는 z2(남·1F)에서 z1(북·2F)로 오른다.
  stair: { x1: 13.0, x2: 15.0, z1: 2.03, z2: 13.5, rise: 4.0, width: 2.0 },
  door: { x1: -5.94, x2: 5.94, z: 20.25, h: 3.6 },
  zones: {
    starter: { x1: -17.0, x2: -4.6, z1: 2.2, z2: 13.5, name: '1F 스타터 코너' },
    fashion: { x1: 0.8, x2: 11.2, z1: 2.2, z2: 13.5, name: '1F 명품관' },
    food: { x1: -17.0, x2: 17.0, z1: -18.9, z2: 0.0, name: '1F 델리·카페' },
    floor2: { x1: -17.0, x2: 17.0, z1: -18.9, z2: 2.0, name: '2F 패션관' },
    staffRoom: { x1: -17.0, x2: -11.9, z1: 13.8, z2: 19.7, name: '직원휴게실' },
  },
  // 부스 부속 집기 규격 (부스 로컬 좌표 기준, +z가 매장 앞)
  module: {
    // 카운터는 부스 폭 안쪽 모서리에 두고 부스 앞면에 붙여 세운다.
    //   sideGap = 카운터 바깥면과 부스 옆면 사이 여백 (부스 폭을 절대 넘지 않는다)
    //   gap     = 카운터 뒷면과 부스 앞면 사이 — 캐셔·플레이어가 실제로 서는 통로
    counter: { w: 0.95, d: 0.5, sideGap: 0.10, gap: 0.86 },
    rack: { w: 1.15, d: 0.42, inX: 0.62, inZ: 0.46, h: 2.02 },
    shelfInset: 1.28,      // 진열 벽이 랙 쪽에서 비워 두는 폭
    shelfEndPad: 0.16,     // 진열 벽 오른쪽 여백
    shelfMinSpan: 1.15,    // 카운터 쪽을 비울 때도 남겨 두는 최소 진열 폭
    standZ: 0.92,          // 손님이 진열대를 보는 위치
    customerZ: 1.76,       // 카운터 앞 손님 위치 (부스 앞면 기준) = gap + counter.d + 0.40
    cashierZ: 0.44,        // 캐셔가 카운터 뒤에 서는 위치 (부스 앞면 기준) — gap 안쪽
    queueGap: 0.85,
    queueMax: 3,
  },
  atrium: { x1: -5.67, x2: 3.78, z1: -11.88, z2: -2.70 },
  // d35: B2 지하주차장 전용 외곽(내부 기준). 위층(1F~5F)보다 훨씬 넓게 지하에 넓힌다.
  //   동쪽 벽(x2)은 야외 램프 출입문 자리라 그대로 두고 남·북으로 길게 확장.
  b2: { x1: -17.15, x2: 17.15, z1: -35.25, z2: 33.65 },
  parking: {
    // 광장 앞면(건물 남벽)에서 18m 를 비우고 그 너머로 차도가 지난다 — 차가 건물을 가로지르지 않는다.
    x1: -24.3, x2: 24.3, z1: 20.7, z2: 38.0,
    laneZ: 34.6, roadZ: 38.7, walkZ: 21.4,
    // 정문 앞 분수 광장에는 주차 칸을 두지 않는다 — 분수대와 겹침 방지
    bays: (() => {
      const out = [];
      // 동쪽 19.5·22.4 칸은 지하주차장 램프 입구(x 18.3~22.7) 정면 진입로를 막아 제거 — 램프 앞은 완전히 뚫어 둔다
      const xs = [-22.4, -19.5, -16.6, -13.7, -10.8, 10.8, 13.7, 16.6];
      xs.forEach((x, i) => {
        out.push({ x, z: 30.4, dir: 1, idx: i });
        out.push({ x, z: 36.0, dir: -1, idx: i + 100 });
      });
      return out;
    })(),
  },
  breakRoom: { x1: -17.0, x2: -11.9, z1: 13.8, z2: 19.7 },
};

// 두 대의 에스컬레이터 — 좌(서)·우(동) 대칭
export const STAIRS = [
  { ...L.stair, x1: -L.stair.x2, x2: -L.stair.x1, side: 'L', isUp: true },   // 좌측 = 1F→2F 상행(UP)
  { ...L.stair, side: 'R', isUp: false },                                      // 우측 = 2F→1F 하행(DOWN)
];

/* ================= 천장 개구부 ================= */
// 천장 조명 스트립·격자 바는 이 구멍들 위를 지나면 안 된다(허공에 뜬 막대가 된다).
//   아트리움 보이드 · 계단(에스컬레이터) 개구부 — 모든 층 공통 좌표.
export const CEIL_HOLES = [
  { x1: -5.67, x2: 3.78, z1: -11.88, z2: -2.70 },     // 1F 아트리움(2F까지 뚫린 보이드)
  ...STAIRS.map((s) => ({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2 })),  // 좌·우 에스컬레이터 개구부
];

// 축 방향 선(axis 'x' = 가로, 'z' = 세로)에서 개구부와 겹치는 구간을 빼고 남은 구간들을 돌려준다.
//   fixed = 선의 고정 좌표(가로선이면 z, 세로선이면 x)
export function stripSpans(axis, fixed, from, to, pad = 0.08, holes = CEIL_HOLES) {
  let spans = [[Math.min(from, to), Math.max(from, to)]];
  for (const h of holes) {
    const lo = axis === 'z' ? h.x1 : h.z1;
    const hi = axis === 'z' ? h.x2 : h.z2;
    if (fixed < lo - pad || fixed > hi + pad) continue;
    const a = axis === 'z' ? h.z1 : h.x1;
    const b = axis === 'z' ? h.z2 : h.x2;
    const out = [];
    for (const [s, e] of spans) {
      if (b <= s || a >= e) { out.push([s, e]); continue; }
      if (a > s) out.push([s, Math.min(a, e)]);
      if (b < e) out.push([Math.max(b, s), e]);
    }
    spans = out;
  }
  return spans.filter(([s, e]) => e - s > 0.12);
}

/* ================= 화장실·수유실 매립 블록 (d38) =================
   엘리베이터 카처럼 **문틀·간판만 복도 벽에서 살짝(0.35m) 나오게** 하고,
   실제 화장실(남/여 칸·세면대)·수유실·미화실 내부는 동쪽 외벽 바깥쪽으로 깊이(4.8m) 파고들어간다.
   · 1F·2F는 셸 외벽 안쪽 면이 x=17.55, 나머지 층(B1·3F~5F)은 17.15다.
   · 본체는 z1..z2, 부속(수유실+미화실)은 그 바로 남쪽 z2+0.08..z2+1.70 에 붙는다. */
export const REST_PORT_OUT = 0.35;   // 외벽에서 복도로 나오는 문틀 두께
export const REST_DEPTH = 4.8;       // 문틀 앞면부터 바깥쪽으로 파고드는 깊이
export const REST_ANNEX_D = 2.05;   // 본체 남쪽에 붙는 수유실·미화실 띠의 깊이(z) — 수유실 안을 여유 있게
export const EAST_WALL_FACE = { B1: 17.15, '1F': 17.55, '2F': 17.55, '3F': 17.15, '4F': 17.15, '5F': 17.15 };
export const REST_Z = {
  B1: [2.8, 8.8],
  '1F': [-6.6, -0.2],
  '2F': [-8.6, -2.6],
  '3F': [4.0, 10.2],
  '4F': [4.0, 10.2],
  '5F': [6.2, 12.2],
};
export const REST_BLOCKS = (() => {
  const out = {};
  for (const fid of Object.keys(REST_Z)) {
    const wallX = EAST_WALL_FACE[fid];
    const [z1, z2] = REST_Z[fid];
    out[fid] = { id: fid, wallX, x1: wallX - REST_PORT_OUT, x2: wallX + REST_DEPTH, z1, z2, az2: z2 + 0.08 + REST_ANNEX_D };
  }
  return out;
})();
export function restBlockOf(fid) { return REST_BLOCKS[fid] || null; }
// 해당 층의 화장실 블록(본체+부속) 안쪽인가 — 내비·바닥 경계가 외벽 밖 블록까지 통행을 허용한다
export function inRestBlock(floorCode, x, z) {
  for (const fid of Object.keys(REST_BLOCKS)) {
    const b = REST_BLOCKS[fid];
    if (FLOOR_BY_ID[fid].code !== floorCode) continue;
    if (x > b.x1 - 0.02 && x < b.x2 + 0.05 && z > b.z1 - 0.05 && z < b.az2 + 0.05) return true;
  }
  return false;
}

/* ================= 층 정의 (B2 ~ 5F) ================= */
// code: 물리 레이어 번호. 0=1F 1=2F 2=에스컬레이터 램프, 3=3F 4=4F 5=5F, -1=B1, -2=B2
export const FLOOR_Y = { '-2': -8.0, '-1': -4.0, 0: 0, 1: 4.0, 2: 4.0, 3: 7.75, 4: 11.5, 5: 15.25 };

export const FLOORS = [
  { id: 'B2', code: -2, y: -8.0, kr: '지하 주차장', en: 'B2 PARKING', short: 'P', icon: '🅿', theme: 'parking', price: 0, needs: null },
  { id: 'B1', code: -1, y: -4.0, kr: '푸드코트 · 식품관', en: 'FOOD HALL', short: 'F&B', icon: '🍽', theme: 'food', price: 120000, needs: 'food' },
  { id: '1F', code: 0, y: 0, kr: '뷰티 · 명품관', en: 'BEAUTY & LUXURY', short: 'BEAUTY', icon: '💄', theme: 'beauty', price: 0, needs: null },
  { id: '2F', code: 1, y: 4.0, kr: '패션관', en: 'FASHION HALL', short: 'FASHION', icon: '👗', theme: 'fashion', price: 190000, needs: 'fashion' },
  { id: '3F', code: 3, y: 7.75, kr: '리빙 · 가전관', en: 'LIVING & APPLIANCE', short: 'LIVING', icon: '🛋', theme: 'living', price: 260000, needs: 'floor2' },
  { id: '4F', code: 4, y: 11.5, kr: '컬처 · 키즈관', en: 'CULTURE & KIDS', short: 'CULTURE', icon: '🎠', theme: 'culture', price: 340000, needs: 'floor3' },
  { id: '5F', code: 5, y: 15.25, kr: '영화관 · VIP 라운지', en: 'CINEMA & VIP', short: 'CINEMA', icon: '🎬', theme: 'cinema', price: 450000, needs: 'floor4' },
];
export const FLOOR_BY_ID = Object.fromEntries(FLOORS.map((f) => [f.id, f]));
export const FLOOR_BY_CODE = Object.fromEntries(FLOORS.map((f) => [f.code, f]));
export const INTERIOR_LAYERS = FLOORS.map((f) => f.code).filter((c) => c !== 2);
export const floorY = (code) => (FLOOR_Y[code] !== undefined ? FLOOR_Y[code] : 0);
export const floorOf = (code) => FLOOR_BY_CODE[code] || FLOOR_BY_CODE[0];

export const STAIR_RISE = L.stair.rise;

/* ================= 야외 광장 ↔ B2 지하주차장 경사로 (걸어서 오가는 길) =================
   동쪽 옆면을 따라 광장(z 25.6, y 0)에서 B2 바닥(y -8)까지 내려간다.
   레이어 6 = 램프 위. 램프 끝의 착지대는 B2 레이어(동쪽 개구부)에 붙는다. */
export const PRAMP = {
  x1: 18.30, x2: 22.70,
  zTop: 25.60, zBot: 9.20,
  yTop: 0, yBot: -8.0,
  door: { x: L.floor.x2 - 0.5, z1: 6.40, z2: 9.10 },   // (구) 1F 지면·동벽 구멍 기준
  open: { x: 17.05, z1: 4.90, z2: 10.30 },            // B2 주차장 동벽 개구부(넓은 착지대 연결) · 착지대 z1=4.75~z2=9.6
  layer: 6,
};
export function inPRamp(x, z) {
  return x > PRAMP.x1 && x < PRAMP.x2 && z > PRAMP.zBot - 0.05 && z < PRAMP.zTop + 0.05;
}
export function pRampY(z) {
  if (z >= PRAMP.zTop) return PRAMP.yTop;
  if (z <= PRAMP.zBot) return PRAMP.yBot;
  const t = (PRAMP.zTop - z) / (PRAMP.zTop - PRAMP.zBot);
  return PRAMP.yTop + t * (PRAMP.yBot - PRAMP.yTop);
}
// 램프 아래 착지대(= B2 바닥 높이, 동쪽 개구부 앞)
export const inPRampLanding = (x, z) => x > 16.35 && x < PRAMP.x2 && z > 4.80 && z < 9.55;
export const STAIR_RUN = L.stair.z2 - L.stair.z1;
export const FACE_YAW = { S: 0, N: Math.PI, W: -Math.PI / 2, E: Math.PI / 2 };

export function rampY(z) {
  const t = (L.stair.z2 - z) / STAIR_RUN;
  return Math.max(0, Math.min(1, t)) * STAIR_RISE;
}
// 좌·우 두 램프 중 어디든 안쪽이면 램프 위다.
export function inRamp(x, z) {
  for (const s of STAIRS) {
    // d20: 판정 폭을 에스컬레이터 측면 콜라이더 안쪽(플레이어 반경 포함)과 같게 맞춘다 —
    //   예전엔 가장자리(x1+0.05~)에서 inRamp 가 꺼져 발밑 높이가 1F 로 떨어졌다(발판 밑 추락).
    //   꼭대기 쪽은 한 걸음(0.14m) 일찍 램프에서 내려 2F 로 넘긴다(기존 동작 유지).
    if (x > s.x1 + 0.40 && x < s.x2 - 0.40 && z > s.z1 + 0.14 && z < s.z2 - 0.05) return true;
  }
  return false;
}
// 플레이어·AI 가 램프를 벗어날 때 어느 쪽 램프였는지 — 가장 가까운 램프를 돌려준다
export function nearestStair(x, z) {
  let best = STAIRS[0], bd = Infinity;
  for (const s of STAIRS) {
    const cx = Math.min(Math.max(x, s.x1), s.x2);
    const cz = Math.min(Math.max(z, s.z1), s.z2);
    const d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
/* ================= 1F ↔ B1 푸드홀 에스컬레이터 (걸어서 오르내리는 통로) =================
   d37: 실제 백화점처럼 **양쪽 1F↔2F 에스컬레이터 바로 아래 웰**에 나란히 둔다(복도에 따로 튀어나오던
   옛 동북쪽 구조물은 없앴다). 위 램프와 반대 경사로 엇갈려 지나간다.
   · 서쪽 웰(x -15~-13): 1F 북쪽(z1=2.35)에서 타서 남쪽(z2=13.5) B1 도착 — 1F→B1 하행(DOWN)
   · 동쪽 웰(x 13~15):   B1 남쪽(z2=13.5)에서 타서 북쪽(z1=2.35) 1F 도착 — B1→1F 상행(UP)
   z1(북) = 1F 쪽 승강구, z2(남) = B1 쪽 승강구. b1RampY 는 z1에서 0(1F), z2에서 -4(B1).
   레이어 7 = B1 램프 위. */
export const B1_STAIR = { x1: 13.0, x2: 15.0, z1: 2.35, z2: 13.5, rise: 4.0, width: 2.0, layer: 7 };
export const B1_STAIRS = [
  { ...B1_STAIR, x1: -15.0, x2: -13.0, side: 'L', isUp: false },   // 서쪽 = 1F→B1 하행(DOWN)
  { ...B1_STAIR, side: 'R', isUp: true },                          // 동쪽 = B1→1F 상행(UP)
];
// 1F 바닥·B1 천장의 개구부 — 두 웰 각각
export const B1_HOLES = B1_STAIRS.map((s) => ({ x1: s.x1, x2: s.x2, z1: s.z1, z2: s.z2 }));
// 두 웰을 모두 아우르는 참고 경계(예전 단일 B1_HOLE 자리)
export const B1_HOLE = { x1: -15.0, x2: 15.0, z1: B1_STAIR.z1, z2: B1_STAIR.z2 };
export function inB1Ramp(x, z) {
  for (const s of B1_STAIRS) {
    if (x > s.x1 + 0.40 && x < s.x2 - 0.40 && z > s.z1 - 0.30 && z < s.z2 + 0.30) return true;
  }
  return false;
}
export function nearestB1Stair(x, z) {
  let best = B1_STAIRS[0], bd = Infinity;
  for (const s of B1_STAIRS) {
    const cx = Math.min(Math.max(x, s.x1), s.x2);
    const cz = Math.min(Math.max(z, s.z1), s.z2);
    const d = Math.hypot(x - cx, z - cz);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
export function b1RampY(z) {
  // z1(북)=1F(y 0) 에서 z2(남)=B1(y -4) 로 내려간다
  const t = (z - B1_STAIR.z1) / (B1_STAIR.z2 - B1_STAIR.z1);
  return -B1_STAIR.rise * Math.max(0, Math.min(1, t));
}
export function surfaceY(x, z, floor) {
  const c = floor === null || floor === undefined ? 0 : floor;
  if (c === 6) return pRampY(z);
  if (c === 7) return b1RampY(z);
  if (c === 2 || ((c === 0 || c === 1) && inRamp(x, z))) return rampY(z);
  return floorY(c);
}

// 진열 벽이 실제로 쓰는 x 범위 (부스 로컬). 카운터가 서는 쪽 끝은 카운터 폭만큼 비켜 준다.
//   cs        = 창고(랙)가 붙는 쪽의 반대쪽 … 랙은 -cs 쪽에 붙는다
//   counterSide = 카운터가 붙는 쪽 (기본 = cs). 옆에 식탁·가벽이 있으면 반대쪽으로 돌린다
export function shelfSpanLocal(cfg) {
  const M = L.module;
  const cs = cfg.cs === -1 ? -1 : 1;
  const cc = cfg.counterSide === undefined ? cs : (cfg.counterSide === -1 ? -1 : 1);
  const w = cfg.w;
  const inset = M.shelfInset, endPad = M.shelfEndPad;
  const base = w - inset - endPad;
  const reserve = Math.max(0, Math.min(M.counter.w + 0.30, base - M.shelfMinSpan));
  const rackLeft = cs < 0, counterLeft = cc < 0;
  const margin = (sideLeft) => {
    const isRack = rackLeft === sideLeft, isCounter = counterLeft === sideLeft;
    return (isRack ? inset : 0) + (isCounter ? reserve : 0) + (!isRack && !isCounter ? endPad : 0);
  };
  const left = margin(true), right = margin(false);
  return { x1: -w / 2 + left, x2: w / 2 - right, left, right, reserve, span: w - left - right };
}

// 부스 로컬 좌표 → 월드 좌표 (회전은 90° 단위)
export function localToWorld(cfg, lx, lz) {
  const yaw = FACE_YAW[cfg.face] || 0;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: cfg.x + lx * c + lz * s, z: cfg.z - lx * s + lz * c };
}

// 부스 하나의 전용 카운터·창고·대기열 좌표를 만든다.
export function boothModule(cfg) {
  const M = L.module;
  const cs = cfg.cs === -1 ? -1 : 1;
  const w = cfg.w, d = cfg.d;
  // 카운터는 부스 폭 안쪽 모서리 — 유리벽·파티션·복도로 절대 나가지 않는다.
  const cc = cfg.counterSide === undefined ? cs : (cfg.counterSide === -1 ? -1 : 1);
  const counterX = cc * (w / 2 - M.counter.w / 2 - M.counter.sideGap);
  const counterLocal = { x: counterX, z: d / 2 + M.counter.gap + M.counter.d / 2 };
  const rackLocal = { x: -cs * (w / 2 - M.rack.inX), z: -d / 2 + M.rack.inZ };
  const cashierLocal = { x: counterX, z: d / 2 + M.cashierZ };
  const customerLocal = { x: counterX, z: d / 2 + M.customerZ };
  const shelf = shelfSpanLocal(cfg);
  const standLocal = { x: (shelf.x1 + shelf.x2) / 2, z: d / 2 + M.standZ };
  const queue = [];
  for (let i = 0; i < M.queueMax; i++) {
    queue.push(localToWorld(cfg, customerLocal.x, customerLocal.z + (i + 1) * M.queueGap));
  }
  const counter = localToWorld(cfg, counterLocal.x, counterLocal.z);
  const isVertical = cfg.face === 'E' || cfg.face === 'W';
  const fl = cfg.floor === undefined ? 0 : cfg.floor;
  return {
    cs,
    counterLocal, rackLocal, cashierLocal, customerLocal, standLocal,
    counter,
    customer: localToWorld(cfg, customerLocal.x, customerLocal.z),
    cashier: localToWorld(cfg, cashierLocal.x, cashierLocal.z),
    player: localToWorld(cfg, counterX, d / 2 + M.cashierZ),
    stand: localToWorld(cfg, standLocal.x, standLocal.z),
    queue,
    shelf,
    // 월드 AABB 크기 (회전 90° 단위)
    cw: isVertical ? M.counter.d : M.counter.w,
    cd: isVertical ? M.counter.w : M.counter.d,
    floor: fl,
  };
}

/* ==========================================================================================
   MGD-006 1F A안 — 1~4단계 확장 지오메트리 (2026-12-22 뮤즈 「MGD006 1F A안 좌표·접근표 v2」 권위값)
   · 단일 좌표 권위: 이 블록의 수치가 store.js(가림막·단계 가구 렌더/콜라이더) · game.js(단계 해금·
     세이브 이관·동선 게이트) · pathfind.js(NavWorld.inRegion 1F 게이트)의 유일한 출처다.
   · 보존 자산(무변경): bo_lum(ID·진열 29칸·창고 6칸·brand lumiere), bo_atelier, 기존 1F 고정물.
   · 단계 비용 0/10,000/15,000/10,000 = 35,000원은 잠정 기준(로컬 QA fixture)이다 —
     정책 확정 전까지 2F/B1 개방 조건·후반 확장비·3F 자동매출 정책은 현행 유지.
   ========================================================================================== */
const F1_S1_ENCL  = { id: 'enclave',  x1: -12.81, x2: -5.65, z1: 4.35,  z2: 11.45 };   // bo_lum 인클레이브
const F1_S1_ENTR  = { id: 'entrance', x1: -7.35,  x2: -6.15, z1: 11.45, z2: 13.5 };    // 입구 회랑
const F1_S1_WAIT  = { id: 'wait',     x1: -11.35, x2: -10.30, z1: 11.45, z2: 13.5 };   // 대기 회랑
const F1_SPLIT_X = 7.0;                                                                  // 3단계(서·중앙) / 4단계(동측) 경계

// 단계 구역(면적표 기준) — 1: 인클레이브+회랑 2, 2: 스타터 코너 나머지(ESC 웰 제외), 3: 명품관 서·중앙, 4: 명품관 동측
export const F1_STAGE_ZONES = {
  1: [F1_S1_ENCL, F1_S1_ENTR, F1_S1_WAIT],
  2: [{ id: 'starter_rest', x1: L.zones.starter.x1, x2: L.zones.starter.x2, z1: L.zones.starter.z1, z2: L.zones.starter.z2 }],
  3: [{ id: 'fashion_w', x1: L.zones.fashion.x1, x2: F1_SPLIT_X, z1: L.zones.fashion.z1, z2: L.zones.fashion.z2 }],
  4: [{ id: 'fashion_e', x1: F1_SPLIT_X, x2: L.zones.fashion.x2, z1: L.zones.fashion.z1, z2: L.zones.fashion.z2 }],
};
export const F1_STAGE_SPLIT_X = F1_SPLIT_X;
export const F1_STAGE_ANCHORS = { enclave: F1_S1_ENCL, entrance: F1_S1_ENTR, wait: F1_S1_WAIT };

// 4단계 정의 — cost 는 잠정 기준(총액 35,000원 = 현행 EXPANSIONS.fashion 35,000원과 동일)
export const F1_STAGES = [
  { stage: 1, cost: 0, area: 55.4485, areaDoc: 55.45, cumDoc: 55.45,
    label: '1F 1단계 · LUMIÈRE 인클레이브',
    desc: 'LUMIÈRE 부티크 인클레이브와 입구·대기 회랑(55.45㎡). 기본 개방 구역입니다.' },
  { stage: 2, cost: 10000, area: 62.0715, areaDoc: 62.07, cumDoc: 117.52,
    label: '1F 2단계 · 뷰티 코너 확장',
    desc: '스타터 코너 나머지(62.07㎡)와 향수·카운터·테스터·쇼케이스·상담 가구 7종. 1단계 가림막을 전부 철거합니다.' },
  { stage: 3, cost: 15000, area: 70.06, areaDoc: 70.06, cumDoc: 187.58,
    label: '1F 3단계 · 명품관 서·중앙',
    desc: '명품관 서·중앙(70.06㎡)과 카운터·계산대 F·테스터·가방 가구 6종. bo_atelier 예약구역은 보존(비활성)됩니다.' },
  { stage: 4, cost: 10000, area: 47.46, areaDoc: 47.46, cumDoc: 235.04,
    label: '1F 4단계 · 명품관 동측',
    desc: '명품관 동측(47.46㎡) 개방 — 가방·쇼케이스·상담 가구 3종과 bo_atelier(명품 브랜드 입점). 3단계 가림막을 철거합니다.' },
];

/* 가림막(두께 0.08m) — v2 §3 표 9행. until = 이 단계 이상에서 철거(충돌 비활성 + 패널 철거).
   ※ 비차단 2번 반영: 2단계 해금 시 대기 회랑 측벽·z=13.5 전면(1단계 구간)까지 전부 철거(until: 2).
   ※ 1단계 서측은 ESC 웰 동측 실벽(기존 콜라이더 x[-13.01,-12.81])이 경계라 별도 가림막 없음. */
export const F1_STAGE_BARRIERS = [
  // ── 1단계 가림막 12개 (until 2)
  { id: 's1-north',   section: '1단계 북측',            until: 2, rect: [-12.81, -5.65, 4.31, 4.39] },
  { id: 's1-east',    section: '1단계 동측',            until: 2, rect: [-5.69, -5.61, 4.35, 11.45] },
  { id: 's1-south-a', section: '1단계 남측',            until: 2, rect: [-12.81, -11.35, 11.41, 11.49] },
  { id: 's1-south-b', section: '1단계 남측',            until: 2, rect: [-10.30, -7.35, 11.41, 11.49] },
  { id: 's1-south-c', section: '1단계 남측',            until: 2, rect: [-6.15, -5.65, 11.41, 11.49] },
  { id: 'wait-wall-w', section: '대기 회랑 측벽',       until: 2, rect: [-11.43, -11.35, 11.45, 13.5] },
  { id: 'wait-wall-e', section: '대기 회랑 측벽',       until: 2, rect: [-10.30, -10.22, 11.45, 13.5] },
  { id: 'entr-wall-w', section: '입구 회랑 측벽',       until: 2, rect: [-7.43, -7.35, 11.45, 13.5] },
  { id: 'entr-wall-e', section: '입구 회랑 측벽',       until: 2, rect: [-6.15, -6.07, 11.45, 13.5] },
  { id: 'front1-a',   section: 'z=13.5 전면(1단계 구간)', until: 2, rect: [-12.81, -11.35, 13.46, 13.54] },
  { id: 'front1-b',   section: 'z=13.5 전면(1단계 구간)', until: 2, rect: [-10.30, -7.35, 13.46, 13.54] },
  { id: 'front1-c',   section: 'z=13.5 전면(1단계 구간)', until: 2, rect: [-6.15, -5.65, 13.46, 13.54] },
  // ── 3단계 가림막 4개 (until 4)
  { id: 's3-east',    section: '3단계 동측',            until: 4, rect: [6.92, 7.00, 2.2, 13.46] },
  { id: 'front3-a',   section: 'z=13.5 전면(3단계 구간)', until: 4, rect: [0.8, 4.0, 13.46, 13.54] },
  { id: 'front3-b',   section: 'z=13.5 전면(3단계 구간)', until: 4, rect: [5.2, 5.9, 13.46, 13.54] },
  { id: 'front3-c',   section: 'z=13.5 전면(3단계 구간)', until: 4, rect: [7.0, 7.1, 13.46, 13.54] },
];

/* 단계 가구 16종 — body(본체 AABB, 콜라이더) · access(접근 공간, 비충돌) · staff(계산대F 직원 띠, 비충돌)
   좌표는 v2 §4 가구 좌표표 그대로. 신규 3D 모델 없이 기존 프리미티브로만 렌더한다. */
export const F1_STAGE_FURNITURE = [
  // 2단계 (7종)
  { id: 'f2_perfume1',  stage: 2, name: '향수1',     kind: 'display',  body: [-11.5, -9.1, 2.5, 2.95],   access: [[-11.5, -9.1, 2.95, 3.85]] },
  { id: 'f2_perfume2',  stage: 2, name: '향수2',     kind: 'display',  body: [-8.9, -6.5, 2.5, 2.95],    access: [[-8.9, -6.5, 2.95, 3.85]] },
  { id: 'f2_counter1',  stage: 2, name: '카운터1',   kind: 'counter',  body: [-6.3, -4.8, 2.5, 3.15],    access: [[-6.3, -4.8, 3.15, 4.05]] },
  { id: 'f2_tester1',   stage: 2, name: '테스터1',   kind: 'tester',   body: [-16.99, -16.09, 5.0, 6.8], access: [[-16.09, -15.19, 5.0, 6.8]] },
  { id: 'f2_showcase1', stage: 2, name: '쇼케이스1', kind: 'showcase', body: [-12.81, -12.26, 11.65, 12.85], access: [[-12.26, -11.36, 11.65, 12.85]] },
  { id: 'f2_desk1',     stage: 2, name: '상담1',     kind: 'desk',     body: [-9.9, -8.7, 11.6, 13.2],   access: [[-8.7, -7.8, 11.6, 13.2]] },
  { id: 'f2_tester2',   stage: 2, name: '테스터2',   kind: 'tester',   body: [-5.55, -4.65, 7.0, 8.8],  access: [[-4.65, -3.75, 7.0, 8.8]] },
  // 3단계 (6종)
  { id: 'f3_bag1',      stage: 3, name: '가방1',     kind: 'display',  body: [1.2, 3.6, 2.5, 3.0],      access: [[1.2, 3.6, 3.0, 3.9]] },
  { id: 'f3_bag2',      stage: 3, name: '가방2',     kind: 'display',  body: [3.8, 6.2, 2.5, 3.0],      access: [[3.8, 6.2, 3.0, 3.9]] },
  { id: 'f3_tester3',   stage: 3, name: '테스터3',   kind: 'tester',   body: [3.0, 4.8, 5.0, 5.9],      access: [[3.0, 4.8, 4.1, 5.0], [3.0, 4.8, 5.9, 6.8]] },
  { id: 'f3_counter3',  stage: 3, name: '카운터3',   kind: 'counter',  body: [0.95, 2.45, 5.0, 5.65],   access: [[0.95, 2.45, 5.65, 6.55]] },
  { id: 'f3_counter2',  stage: 3, name: '카운터2',   kind: 'counter',  body: [1.2, 2.7, 11.0, 11.65],   access: [[1.2, 2.7, 11.65, 12.55]] },
  { id: 'f3_checkoutF', stage: 3, name: '계산대F',   kind: 'checkout', body: [4.9, 5.7, 10.3, 12.25],   access: [[4.0, 4.9, 10.3, 12.25]], staff: [5.7, 6.6, 10.3, 12.25] },
  // 4단계 (3종)
  { id: 'f4_bag3',      stage: 4, name: '가방3',     kind: 'display',  body: [7.4, 9.8, 2.5, 3.0],      access: [[7.4, 9.8, 3.0, 3.9]] },
  { id: 'f4_showcase2', stage: 4, name: '쇼케이스2', kind: 'showcase', body: [8.0, 9.2, 4.65, 5.2],     access: [[8.0, 9.2, 5.2, 6.1]] },
  { id: 'f4_desk2',     stage: 4, name: '상담2',     kind: 'desk',     body: [8.8, 10.4, 11.0, 12.2],   access: [[8.8, 10.4, 12.2, 13.1]] },
];

// 1F 도면의 점 (x,z)가 속한 단계 — 0 = 단계 구역 아님(1F 공용: 남측 홀·중앙 홀·뒤쪽 라운지 등), 1..4 = 해당 단계 구역
export function f1StageAt(x, z) {
  const st = L.zones.starter, fs = L.zones.fashion;
  if (x >= st.x1 && x <= st.x2 && z >= st.z1 && z <= st.z2) {
    for (const r of F1_STAGE_ZONES[1]) if (x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2) return 1;
    return 2;
  }
  if (x >= fs.x1 && x <= fs.x2 && z >= fs.z1 && z <= fs.z2) return x < F1_SPLIT_X ? 3 : 4;
  return 0;
}
// 단계 게이트 — 잠긴 단계 구역은 통행 불가(1F 레이어 0 전용)
export function f1StageGate(x, z, unlockedStage) {
  const s = f1StageAt(x, z);
  return s === 0 || s <= unlockedStage;
}

/* 세이브 → 1F 단계 단일 권위 복원(구세이브 이관 정책)
   · 신규 세이브(f1Stage 필드 있음): 저장된 단계 + legacy 그대로.
   · 구세이브 + zones.fashion=true (35,000원 결제) → stage4 완료권 무상 인정(legacy 'fashion', 추가 청구 0).
   · 구세이브 + fashion 미보유 → 기존 starter 권리 보존(legacy 'starter', unlocked 2 = 117.52㎡ 유지).
     ※ starter→stage2 매핑은 새 정책으로 확정한 것이 아니라 구세이브 권리 보존 처리다(정책 확정 시 별도 확인). */
export function f1UnlockedStatus(stage, legacy) {
  let st = Math.max(1, Math.min(F1_STAGES.length, Math.round(Number(stage)) || 1));
  if (legacy === 'fashion') st = Math.max(st, 4);
  else if (legacy === 'starter') st = Math.max(st, 2);
  return st;
}
export function resolveF1SaveState(d) {
  const hasF1 = !!(d && d.f1Stage != null && Number.isFinite(Number(d.f1Stage)));
  if (hasF1) {
    const stage = Math.max(1, Math.min(F1_STAGES.length, Math.round(Number(d.f1Stage))));
    const legacy = (d.f1Legacy === 'fashion' || d.f1Legacy === 'starter') ? d.f1Legacy : null;
    return { f1Stage: stage, f1Legacy: legacy, unlocked: f1UnlockedStatus(stage, legacy), source: 'field' };
  }
  if (d && d.zones && d.zones.fashion) return { f1Stage: 4, f1Legacy: 'fashion', unlocked: 4, source: 'legacy-fashion' };
  return { f1Stage: 1, f1Legacy: 'starter', unlocked: 2, source: 'legacy-starter' };
}

