// 경제 시스템 공통 처리 구조 — P0 V1.1 (+ R2 검수 수정 + R3 거래 재실행 방지 V3)
// 거래 고유 ID·중복 처리 방지, 현금 변동 원장, 상품 재고 이동/반환 원장,
// 미결제 상품 반환·임시 보관(overflow), 세이브 V2 마이그레이션·백업·복구를 담당하는 순수 모듈.
// R3(FB-008-R2-06): 워터마크 기반 정리(이하만 삭제·초과분 예외 보존), 복구 세대(recoveryEpoch)와
// 저장 리비전(saveRev) 분리, 개별 영구키 전량 보존 + VIP 2,000건 초과 허용, 메타/본문 쓰기 실패 안전 중단.
// R3-FIX2(FB-008-R3-02): 메타 txGuard/rewardKeys 의 1,000건 임의 절단(slice) 폐지 — 워터마크로 차단할 수 없는
// 완료 ID·활성 ID·영구 보상 키는 무손실 전량 보존, 용량 초과 시 절단 없이 안전 중단(ok:false·meta_storage),
// 워터마크 아래로 내려간 장기 활성 주문도 현재 세대에서 정상 완료(활성 거래는 워터마크 차단 예외).
// R3-FIX3(FB-008-R3-03): parseTxPos(id)==null 인 해석 불가 거래 ID(실제 VIP 현금 ID vipcomplete:*:cash·
// vipunlock:*:cash)는 isTxBelowWatermark 로 차단할 수 없으므로 txGuard·prune 에서 삭제하지 않고 영구 보존.
// 해석 불가 반환 uid(uidSeqOf==null)도 삭제(망각) 대신 returnedLegacy 블랙리스트로 영구 보존하며,
// 워터마크 아래 활성 예외(isActiveTxId)는 실제 진행 중인 거래만 인정해 완료 ID 재호출을 허용하지 않는다.
// (three.js·DOM 비의존 — 브라우저 없이 단위 검증 가능)

export const SAVE_VERSION = 2;
export const SAVE_KEY_NORMAL = 'mgd_preview_a0a8a8d_grand-dept-save-v1';
export const SAVE_KEY_MASTER = 'mgd_preview_a0a8a8d_grand-dept-save-master-v1';
// 구버전(v1) 원본 백업 — 일반/마스터 분리
export const SAVE_BACKUP_NORMAL = 'mgd_preview_a0a8a8d_grand-dept-save-v1-backup-normal';
export const SAVE_BACKUP_MASTER = 'mgd_preview_a0a8a8d_grand-dept-save-v1-backup-master';
// 직전 정상 저장본(손상 복구용) / 손상 원본 보관
export const SAVE_PREV_SUFFIX = '-prev';
export const SAVE_CORRUPT_SUFFIX = '-corrupt-';

const LOG_CAP = 800;
// R2: txSeen / returned 맵 장기 용량 정책 — 최근 30일 보관 후 정리, 안전 상한 5000건
// R3: 정리는 워터마크 이하 구간만 수행하며, 워터마크를 넘은(> wm) 완료 거래는 상한을 넘어도 삭제하지 않는다(예외 보존).
export const MAP_KEEP_DAYS = 30;
export const MAP_MAX_ENTRIES = 5000;
// R3 (FB-008-R2-06): 개별 영구 보상 키(G.rewards) 상한 — 개별 키는 전량 보존(압축 폐기).
// 상한 도달 시 비VIP 신규 키만 fail-closed 로 막고, 정상 VIP 보상 키(vip-*)는 상한을 넘어도 정상 지급한다.
export const PERMANENT_MAX_ENTRIES = 2000;
// R3: 저장 리비전·복구 세대(epoch)·워터마크를 본문과 별도로 보관하는 경량 메타 키 접미사
// R3-FIX(FB-008-R3-01): 메타에 단조 watermark·최근 완료 거래 가드(txGuard)·영구 보상 키 가드(rewardKeys)·saveGen 을 보존한다.
export const TX_META_SUFFIX = '__mgd_tx_meta';
export const TX_META_VERSION = 2;
export function txMetaKey(key) { return String(key) + TX_META_SUFFIX; }
// R3-FIX2(FB-008-R3-02): 메타 txGuard/rewardKeys 는 임의 절단(크기 상한 slice)을 폐지하고 무손실 전량 보존한다.
// txGuard 에서 안전하게 정리할 수 있는 것은 워터마크 이하(워터마크가 차단하는 구간)이면서 활성 거래가 아닌 ID 뿐이며,
// 그 외(워터마크 초과 완료 ID·활성 거래 ID·영구 보상 키)는 어떤 상한으로도 잘라내지 않는다.
// 용량이 부족하면 절단하지 않고 저장/복구를 안전 중단(ok:false, reason:'meta_storage')한다.
// R2: v2 세이브 스키마 필수 필드 (불완전 JSON 을 정상 세이브로 인정하지 않는다)
export const REQUIRED_V1_FIELDS = ['money', 'day', 'brands', 'shelves', 'booths', 'stats', 'floors'];
export const REQUIRED_V2_FIELDS = ['inv', 'orders'];
export const REQUIRED_INV_FIELDS = ['txSeen', 'returned', 'overflow', 'moves', 'cash', 'txLog'];

/* ================= 공통 상태 ================= */
export function createEconomyState(money = 0) {
  return {
    seq: 0, txSeq: 0, itemSeq: 0,
    txSeen: {},          // txId -> { claimed:1, day, cash?:1 } (중복 처리 방지)
    returned: {},        // item uid -> day (동일 상품 참조 중복 반환 방지, 30일 후 정리)
    returnedLegacy: {},  // R3-FIX3: uidSeqOf==null 인 해석 불가 uid 영구 블랙리스트 (prune 으로 삭제하지 않는다)
    overflow: {},        // pid -> units (재고 반환 실패 시 안전한 임시 보관)
    moves: [],           // 상품 재고 이동 원장
    cash: [],            // 현금 변동 원장
    txLog: [],           // 거래 기록 (POS·자동매출·VIP·도난 …)
    dayCashIn: 0, dayCashOut: 0,
    dayStartMoney: money,
    mapPrune: null,      // 마지막 맵 정리 기록
    // R3 (V3): 워터마크·복구 세대 — 구 V2 세이브에 없으면 hydrateInv 가 0/0 으로 안전 초기화한다
    txWatermarkDay: 0,   // 이하 (day < wmDay || day === wmDay && seq <= wmSeq) 거래는 정리·차단된 구간
    txWatermarkSeq: 0,
    returnedWatermark: 0, // uidSeq < returnedWatermark 구간은 정리·차단된 반환 uid (독점 상한, 0=없음)
    recoveryEpoch: 0,    // -prev/백업 롤백 시에만 +1 격상(일반 저장은 올리지 않는다)
    staleTxBlocked: 0,   // 구 세대(stale epoch) 컨텍스트로 차단된 거래 시도 횟수(진단용)
  };
}

export function hydrateInv(raw) {
  const base = createEconomyState(0);
  if (!raw || typeof raw !== 'object') return base;
  return {
    seq: Number(raw.seq) || 0,
    txSeq: Number(raw.txSeq) || 0,
    itemSeq: Number(raw.itemSeq) || 0,
    txSeen: (raw.txSeen && typeof raw.txSeen === 'object') ? { ...raw.txSeen } : {},
    returned: (raw.returned && typeof raw.returned === 'object') ? { ...raw.returned } : {},
    returnedLegacy: (raw.returnedLegacy && typeof raw.returnedLegacy === 'object' && !Array.isArray(raw.returnedLegacy)) ? { ...raw.returnedLegacy } : {},
    overflow: (raw.overflow && typeof raw.overflow === 'object') ? { ...raw.overflow } : {},
    moves: Array.isArray(raw.moves) ? raw.moves.slice(-LOG_CAP) : [],
    cash: Array.isArray(raw.cash) ? raw.cash.slice(-LOG_CAP) : [],
    txLog: Array.isArray(raw.txLog) ? raw.txLog.slice(-LOG_CAP) : [],
    dayCashIn: Number(raw.dayCashIn) || 0,
    dayCashOut: Number(raw.dayCashOut) || 0,
    dayStartMoney: Number(raw.dayStartMoney) || 0,
    mapPrune: (raw.mapPrune && typeof raw.mapPrune === 'object') ? { ...raw.mapPrune } : null,
    // R3: 구 V2 세이브(txWatermarkDay 미보유)는 0/0 으로 초기화 — 기존 txSeen(숫자 1 혼재 포함)은 그대로 보존
    txWatermarkDay: Number(raw.txWatermarkDay) || 0,
    txWatermarkSeq: Number(raw.txWatermarkSeq) || 0,
    returnedWatermark: Number(raw.returnedWatermark) || 0,
    recoveryEpoch: Number(raw.recoveryEpoch) || 0,
    staleTxBlocked: Number(raw.staleTxBlocked) || 0,
  };
}

/* ================= 거래 고유 ID · 중복 방지 ================= */
export function nextTxId(G, kind = 'tx') {
  const inv = G.inv;
  let seq = (inv.txSeq || 0) + 1;
  // R3-FIX: 복구 본문의 day 가 메타 워터마크 day 보다 과거여도 새 거래 ID 가 워터마크 이하로 오차단되지 않도록
  // ID 일자 성분은 max(현재 day, watermarkDay), seq 는 watermarkSeq 초과를 보장한다(정상 플레이에선 영향 없음).
  const wmDay = Number(inv.txWatermarkDay) || 0;
  const wmSeq = Number(inv.txWatermarkSeq) || 0;
  const curDay = Number(G.day) || 0;
  const idDay = (wmDay > curDay) ? wmDay : curDay;
  if (wmDay > 0 && idDay === wmDay && seq <= wmSeq) seq = wmSeq + 1;
  inv.txSeq = seq;
  return `${kind}-d${idDay}-${seq}`;
}
/* ================= R3: 워터마크 비교 · 복구 세대(epoch) ================= */
const TX_ID_SEQ_RE = /-d(\d+)-(\d+)$/;      // pos-d1-5 · order-d35-5006 …
const TX_ID_DAY_ONLY_RE = /-d(\d+)$/;      // wages-d3 · popup_fee-d3 (일자만 있는 ID)
const UID_SEQ_RE = /^u(\d+)$/;
/* txId 위치(day, seq) — 정렬·워터마크 비교용. 일자형 ID 는 seq=0, 해석 불가면 null.
   주의: ':cash' 처럼 -dN-M 으로 끝나지 않는 보상 원장 ID 는 워터마크 대상이 아니다. */
export function parseTxPos(txId) {
  const s = String(txId == null ? '' : txId);
  const m = TX_ID_SEQ_RE.exec(s);
  if (m) return { day: Number(m[1]), seq: Number(m[2]), hasSeq: true };
  const m2 = TX_ID_DAY_ONLY_RE.exec(s);
  if (m2) return { day: Number(m2[1]), seq: 0, hasSeq: false };
  return null;
}
export function uidSeqOf(uid) {
  const m = UID_SEQ_RE.exec(String(uid == null ? '' : uid));
  return m ? Number(m[1]) : null;
}
/* 현재 복구 세대 — 일반 저장으로는 절대 오르지 않고, -prev/백업 롤백 시에만 +1 격상된다. */
export function currentRecoveryEpoch(G) {
  const a = (G && G.recoveryEpoch != null) ? Number(G.recoveryEpoch) || 0 : 0;
  const b = (G && G.inv && G.inv.recoveryEpoch != null) ? Number(G.inv.recoveryEpoch) || 0 : 0;
  return Math.max(a, b);
}
/* 엄격한 사전식 워터마크 비교 — (day < wmDay) || (day === wmDay && seq <= wmSeq) 인 경우에만 차단.
   같은 날이라도 seq > wmSeq 인 신규 거래는 100% 통과한다(동일일 신규 거래 오차단 제거). */
export function isTxBelowWatermark(G, txId) {
  const inv = (G && G.inv) || {};
  const wmDay = Number(inv.txWatermarkDay) || 0;
  const wmSeq = Number(inv.txWatermarkSeq) || 0;
  if (!(wmDay > 0)) return false;
  const p = parseTxPos(txId);
  if (!p || !Number.isFinite(p.day)) return false;
  return (p.day < wmDay) || (p.day === wmDay && p.seq <= wmSeq);
}
function cmpPos(a, b) { return (a.day !== b.day) ? (a.day - b.day) : (a.seq - b.seq); }
/* 현재 활성(진행 중) 거래 ID 여부 — 발주 대기 주문·미결제 결제·진행 중 VIP.
   R3-FIX2(FB-008-R3-02): 워터마크 이하로 내려간 장기 활성 주문(예: order-d1-1)도 현재 세대에서는
   정상 완료되어야 하므로, 활성 집합은 워터마크 차단 예외로 둔다. (pruneEconomyMaps 도 활성 ID 는 삭제하지 않는다.)
   R3-FIX3(FB-008-R3-03): 워터마크 예외는 "지금 실제로 미완료인 거래"에만 적용한다.
   - 결제는 "계산대에 붙어 있는 손님(reg.customer._payTxId)"만 진행 중이다. game.js 의 payRegister 는 결제 성공 시
     reg.customer = null 로 연결을 끊고, 손님 객체의 _payTxId 는 퇴장까지 잔존하므로 G.customers 의 _payTxId 를
     활성으로 보면 이미 완료된 최신 결제 ID(pos-dN-M)가 워터마크를 우회해 재호출될 수 있다.
   - VIP 는 완료(done)된 쇼퍼의 txId 를 활성으로 보지 않는다. */
export function isActiveTxId(G, txId) {
  if (!G || !txId) return false;
  const id = String(txId);
  for (const o of (G.orders || [])) if (o && o.id && String(o.id) === id) return true;
  for (const reg of (G.registers || [])) { const c = reg && reg.customer; if (c && c._payTxId && String(c._payTxId) === id) return true; }
  if (G.vipShopper && !G.vipShopper.done && G.vipShopper.txId && String(G.vipShopper.txId) === id) return true;
  return false;
}
/* 거래 게이트 — 같은 txId 는 1회만 통과.
   part 를 주면 같은 거래 ID 의 특정 기록(예: 'cash')이 아직 없을 때만 1회 통과한다.
   R3: ① opts.epoch 가 현재 recoveryEpoch 와 다르면 stale 컨텍스트로 차단,
       ② 워터마크 이하(정리된 구간) ID 는 txSeen 에 없어도 차단.
   R3-FIX2: ②의 예외 — 현재 활성 거래 ID(장기 활성 주문 등)는 워터마크 아래라도 정상 완료를 허용한다.
   txSeen[txId] 는 { claimed:1, day, ...} 객체(구세이브의 숫자 1 값도 호환). */
export function claimTx(G, txId, part = null, opts = null) {
  const inv = G.inv;
  if (!txId) return false;
  if (opts && opts.epoch != null) {
    const curEpoch = currentRecoveryEpoch(G);
    if (Number(opts.epoch) !== curEpoch) {
      inv.staleTxBlocked = (Number(inv.staleTxBlocked) || 0) + 1;
      return false;   // 롤백 이전 세대(stale epoch)의 재시도·콜백 — 차단
    }
  }
  if (isTxBelowWatermark(G, txId) && !isActiveTxId(G, txId)) return false;
  const cur = inv.txSeen[txId];
  if (part) {
    if (cur && typeof cur === 'object' && cur[part]) return false;
    const next = (cur && typeof cur === 'object') ? { ...cur } : (cur ? { claimed: 1 } : { claimed: 1, day: G.day });
    next[part] = 1;
    if (next.day == null) next.day = G.day;
    inv.txSeen[txId] = next;
    return true;
  }
  if (cur) return false;
  inv.txSeen[txId] = { claimed: 1, day: G.day };
  return true;
}
export function logTx(G, rec) {
  const inv = G.inv;
  const row = { id: rec.id || nextTxId(G, 'tx'), day: G.day, t: +(G.time || 0).toFixed(2), ...rec };
  inv.txLog.push(row);
  if (inv.txLog.length > LOG_CAP) inv.txLog.splice(0, inv.txLog.length - LOG_CAP);
  return row;
}

/* ================= 현금 변동 원장 ================= */
/* 실제로 G.money 를 바꾸는 곳에서 호출한다.
   txId 를 주면 같은 거래 ID 의 현금 기록은 1회만 남긴다(현금 원장 row.id == 거래 ID). */
export function recordCash(G, kind, delta, note = '', txId = null, opts = null) {
  const inv = G.inv;
  const amt = Math.round(Number(delta) || 0);
  if (!amt) return 0;
  let id = txId;
  if (txId) {
    if (!claimTx(G, txId, 'cash', opts || null)) return 0;
  } else {
    id = nextTxId(G, 'cash');
  }
  inv.cash.push({ id, day: G.day, t: +(G.time || 0).toFixed(2), kind, amount: amt, note });
  if (inv.cash.length > LOG_CAP) inv.cash.splice(0, inv.cash.length - LOG_CAP);
  if (amt >= 0) inv.dayCashIn += amt; else inv.dayCashOut += -amt;
  return amt;
}
/* 현금 반영 + 기록을 함께 수행.
   R2: 잔고보다 큰 차감은 실제 차감 가능액까지만 반영한다(예: 잔고 10, 차감 20 → 10 만 차감·기록).
   따라서 "원장 합계 == 실제 잔고 증감" 불변식이 항상 성립한다. 중복 txId 면 아무것도 하지 않고 0 반환. */
export function applyCash(G, kind, delta, note = '', txId = null, opts = null) {
  let amt = Math.round(Number(delta) || 0);
  if (!amt) return 0;
  const before = Number(G.money) || 0;
  if (amt < 0) {
    const avail = Math.max(0, before);
    amt = -Math.min(avail, -amt);
    if (!amt) return 0;                      // 차감 불가 — 기록 없이 거절
  }
  const applied = recordCash(G, kind, amt, note, txId, opts || null);
  if (!applied) return 0;
  G.money = before + applied;                // applied 로만 증감 → 원장 == 실제 잔고 증감
  return applied;
}

/* ================= 상품 재고 이동 · 개별 수량 추적 ================= */
export function nextItemUid(G) {
  G.inv.itemSeq = (G.inv.itemSeq || 0) + 1;
  return `u${G.inv.itemSeq}`;
}
/* 같은 상품 참조(uid)를 두 번 반환하지 않는다 — 이미 반환/판매/손실 처리된 uid 면 false.
   uid 가 처리된 일자를 함께 저장해 30일 정리 기준으로 쓴다. */
export function markReturned(G, uid) {
  if (!uid) return true;
  const inv = G.inv;
  if (inv.returned[uid]) return false;
  if (inv.returnedLegacy && inv.returnedLegacy[uid]) return false;   // R3-FIX3: 정리 후에도 해석 불가 uid 영구 차단
  const seq = uidSeqOf(uid);
  const rwm = Number(inv.returnedWatermark) || 0;
  if (seq != null && seq < rwm) return false;   // 정리된 uid 구간 — 재반환 차단
  inv.returned[uid] = (Number(G.day) || 1);
  return true;
}
export function logMove(G, mv) {
  const inv = G.inv;
  inv.moves.push({ day: G.day, t: +(G.time || 0).toFixed(2), ...mv });
  if (inv.moves.length > LOG_CAP) inv.moves.splice(0, inv.moves.length - LOG_CAP);
}
export function overflowAdd(G, pid, units) {
  if (!pid || units <= 0) return;
  G.inv.overflow[pid] = (G.inv.overflow[pid] || 0) + units;
}
export function overflowTake(G, pid, units) {
  const cur = G.inv.overflow[pid] || 0;
  const t = Math.min(cur, units);
  if (t <= 0) return 0;
  G.inv.overflow[pid] = cur - t;
  if (!G.inv.overflow[pid]) delete G.inv.overflow[pid];
  return t;
}

/* ================= R3: 워터마크 기반 정리 (pruneEconomyMaps) ================= */
function pruneEntryDay(val, key) {
  if (val && typeof val === 'object') {
    if (Number.isFinite(Number(val.day))) return Number(val.day);
    if (Number.isFinite(Number(val.d))) return Number(val.d);
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const p = parseTxPos(key);
  if (p && Number.isFinite(p.day)) return p.day;
  return null;
}
/* R3-FIX3(FB-008-R3-03): tx 위치는 txId 자체에서만 해석한다.
   parseTxPos(id)==null 인 해석 불가 ID(예: vipcomplete:vip-d1-1:cash · vipunlock:vipChandelier:cash)는
   isTxBelowWatermark 가 차단할 수 없으므로 day=null 로 두어 워터마크 흡수·삭제 대상에서 영구 제외한다.
   (이전에는 값의 day 필드로 대체해 워터마크 이하로 오인 → prune 이 삭제 → 재호출 허용 취약점) */
function pruneTxPos(key) {
  const p = parseTxPos(key);
  if (!p || !Number.isFinite(p.day)) return { day: null, seq: 0 };
  return { day: p.day, seq: p.hasSeq ? p.seq : 0 };
}
/* 활성(진행 중) 거래 ID — 발주 대기·진행 중 결제·진행 중 VIP 등 장기 미완료 거래를 보호한다. */
function collectActiveTxIds(G, opts) {
  const set = new Set();
  const add = (id) => { if (id) set.add(String(id)); };
  for (const o of (G.orders || [])) add(o && o.id);
  for (const reg of (G.registers || [])) { const c = reg && reg.customer; if (c && c._payTxId) add(c._payTxId); }
  for (const c of (G.customers || [])) { if (c && c._payTxId) add(c._payTxId); }
  if (G.vipShopper && G.vipShopper.txId) add(G.vipShopper.txId);
  for (const id of (opts.activeTxIds || [])) add(id);
  return set;
}
/* 활성(미결제) 상품 uid — 현재 장바구니·계산대 벨트에 있는 uid 는 정리·워터마크 전진에서 보호한다. */
function collectActiveUids(G, opts) {
  const set = new Set();
  const add = (u) => { if (u) set.add(String(u)); };
  for (const c of (G.customers || [])) for (const it of ((c && c.basket) || [])) add(it && it.uid);
  for (const reg of (G.registers || [])) for (const b of ((reg && reg.items) || [])) add(b && b.uid);
  for (const u of (opts.activeUids || [])) add(u);
  return set;
}
/* 활성 집합의 최솟값 바로 아래(minActive - 1) — 워터마크 전진 상한(순서 역전 방지).
   반환: null=무제한 · false=해석 불가 활성 ID 가 있어 전진 금지 · {day, seq}=상한. */
function activeTxCap(activeSet) {
  if (!activeSet || !activeSet.size) return null;
  let min = null;
  for (const id of activeSet) {
    const p = parseTxPos(id);
    if (!p || !Number.isFinite(p.day)) return false;
    const pos = { day: p.day, seq: p.hasSeq ? p.seq : 0 };
    if (!min || cmpPos(pos, min) < 0) min = pos;
  }
  if (min.seq > 0) return { day: min.day, seq: min.seq - 1 };
  if (min.day - 1 < 1) return false;
  return { day: min.day - 1, seq: Number.MAX_SAFE_INTEGER };
}
/* R3 (V3) 정리 정책:
   ① 삭제 대상은 워터마크 이하((day < wmDay) || (day === wmDay && seq <= wmSeq))이면서 activeTxIds 가 아닌 항목만.
   ② 워터마크는 현재 활성 거래 최솟값 바로 아래(minActive - 1)를 넘을 수 없다 — 장기 미완료가 있어도 순서 역전 없음.
   ③ 보관 기간(keepDays=30일) 초과 구간과 상한(5000건) 초과분을 워터마크로 흡수하되,
      워터마크를 넘은 완료 거래는 상한을 넘어도 절대 삭제하지 않고 보존한다(예외 보존).
   ④ 반환 uid(returned)도 같은 원리: uidSeq < returnedWatermark 구간만 삭제·차단, 활성 미결제 uid 보호.
   ⑤ R3-FIX3(FB-008-R3-03): 위치/시퀀스를 해석할 수 없는 ID(parseTxPos==null · uidSeqOf==null)는
      워터마크로 차단할 수 없으므로 txSeen 은 삭제하지 않고 영구 보존, returned 의 만료분은 returnedLegacy 로 이동해
      영구 보존한다(재호출·재반환 허용 취약점 방지). */
export function pruneEconomyMaps(G, opts = {}) {
  const inv = G && G.inv;
  if (!inv) return { txRemoved: 0, retRemoved: 0, keptTx: 0, keptRet: 0, txUnparseableKept: 0, retLegacyKept: 0, retLegacyTotal: 0 };
  const keepDays = opts.keepDays != null ? Math.max(1, Number(opts.keepDays)) : MAP_KEEP_DAYS;
  const maxEntries = opts.maxEntries != null ? Math.max(0, Number(opts.maxEntries)) : MAP_MAX_ENTRIES;
  const curDay = Number(G.day) || 1;
  const cutoff = curDay - keepDays;            // day <= cutoff → 보관 기간 초과
  const activeTx = collectActiveTxIds(G, opts);
  const activeUids = collectActiveUids(G, opts);

  /* ── txSeen ── */
  const txEntries = [];
  for (const k of Object.keys(inv.txSeen || {})) {
    const pos = pruneTxPos(k);
    txEntries.push({ k, day: pos.day, seq: pos.seq, active: activeTx.has(k), unparseable: pos.day == null });
  }
  txEntries.sort((a, b) => {
    if (a.day == null && b.day == null) return a.k < b.k ? -1 : 1;
    if (a.day == null) return 1;
    if (b.day == null) return -1;
    return (a.day - b.day) || (a.seq - b.seq) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0);
  });
  let wmDay = Number(inv.txWatermarkDay) || 0;
  let wmSeq = Number(inv.txWatermarkSeq) || 0;
  const wm = () => ({ day: wmDay, seq: wmSeq });
  const txCap = activeTxCap(activeTx);
  const eligibleTx = (txCap === false) ? [] : txEntries.filter((e) => {
    if (e.active || e.day == null) return false;
    if (txCap && cmpPos(e, txCap) > 0) return false;
    return true;
  });
  // ① 보관 기간 초과 구간을 워터마크로 흡수
  for (const e of eligibleTx) {
    if (e.day <= cutoff && cmpPos(e, wm()) > 0) { wmDay = e.day; wmSeq = e.seq; }
  }
  // ② 상한 초과분 — 전진 가능한 구간에서만 오래된 순으로 흡수(전진 불가분은 예외 보존)
  const txRemaining = txEntries.filter((e) => !e.active && !(e.day != null && wmDay > 0 && cmpPos(e, wm()) <= 0)).length;
  if (txRemaining > maxEntries) {
    const extra = txRemaining - maxEntries;
    const older = eligibleTx.filter((e) => cmpPos(e, wm()) > 0);
    if (older.length >= extra) { const cut = older[extra - 1]; wmDay = cut.day; wmSeq = cut.seq; }
  }
  let txRemoved = 0;
  for (const e of txEntries) {
    if (e.active || e.day == null) continue;   // R3-FIX3: 해석 불가 ID(day==null)는 삭제하지 않는다(영구 보존)
    if (wmDay > 0 && cmpPos(e, wm()) <= 0) { delete inv.txSeen[e.k]; txRemoved++; }
  }
  inv.txWatermarkDay = wmDay;
  inv.txWatermarkSeq = wmSeq;
  const txKept = Object.keys(inv.txSeen).length;
  const txOverCapKept = Math.max(0, txKept - maxEntries);
  const txUnparseableKept = txEntries.filter((e) => e.unparseable && inv.txSeen[e.k] !== undefined).length;

  /* ── returned (uid 반환 기록) ── */
  if (!inv.returnedLegacy || typeof inv.returnedLegacy !== 'object' || Array.isArray(inv.returnedLegacy)) inv.returnedLegacy = {};
  const retEntries = [];
  for (const k of Object.keys(inv.returned || {})) {
    const seq = uidSeqOf(k);
    // R3-FIX3(FB-008-R3-03): uid 시퀀스를 해석할 수 없는 uid 는 워터마크(returnedWatermark)로 차단할 수 없으므로
    // 만료 시 삭제(망각)하지 않고 returnedLegacy 블랙리스트로 옮겨 영구 보존한다(30일 정리 규칙은 그대로 유지).
    const d = pruneEntryDay(inv.returned[k], k);
    retEntries.push({ k, day: d, seq, active: activeUids.has(k) });
  }
  retEntries.sort((a, b) => {
    const as = a.seq == null ? Infinity : a.seq;
    const bs = b.seq == null ? Infinity : b.seq;
    if (as !== bs) return as - bs;
    const ad = a.day == null ? Infinity : a.day;
    const bd = b.day == null ? Infinity : b.day;
    if (ad !== bd) return ad - bd;
    return a.k < b.k ? -1 : a.k > b.k ? 1 : 0;
  });
  let retWm = Number(inv.returnedWatermark) || 0;   // uidSeq < retWm → 정리·차단된 구간
  let retCap = null;                                 // max blockable seq = min(activeUidSeq) - 1
  if (activeUids.size) {
    let minSeq = Infinity;
    for (const u of activeUids) { const s = uidSeqOf(u); if (s == null) { retCap = false; break; } if (s < minSeq) minSeq = s; }
    if (retCap !== false) retCap = minSeq - 1;
  }
  const retEligible = (e) => e.seq != null && !e.active && (retCap === null || (retCap !== false && e.seq <= retCap));
  const retBlocked = (e) => e.seq != null && e.seq < retWm;
  const retDayExpired = (e) => e.day != null && e.day <= cutoff;
  // ① 보관 기간 초과 구간 흡수 (해석 가능한 uid 만 seq 워터마크로 흡수 — 해석 불가 uid 는 워터마크 비대상)
  for (const e of retEntries) {
    if (!retEligible(e) || !retDayExpired(e)) continue;
    if (e.seq != null) retWm = Math.max(retWm, e.seq + 1);
  }
  // ② 상한 초과분 — 오래된 uid 순으로 흡수
  const retSurvive = (e) => e.active || (!retBlocked(e) && !(e.seq == null && retDayExpired(e)));
  const retRemaining = retEntries.filter(retSurvive).length;
  if (retRemaining > maxEntries) {
    const extra = retRemaining - maxEntries;
    const cands = retEntries.filter((e) => retEligible(e) && e.seq != null && e.seq >= retWm);
    if (cands.length >= extra) retWm = Math.max(retWm, cands[extra - 1].seq + 1);
  }
  let retRemoved = 0;
  let retLegacyKept = 0;
  for (const e of retEntries) {
    if (e.active) continue;
    if (e.seq != null) {
      if (e.seq < retWm) { delete inv.returned[e.k]; retRemoved++; }
    } else if (retDayExpired(e)) {
      // 해석 불가 uid — 만료분은 삭제(망각)하지 않고 returnedLegacy 블랙리스트로 옮겨 영구 보존한다.
      inv.returnedLegacy[e.k] = inv.returned[e.k];
      delete inv.returned[e.k];
      retLegacyKept++;
    }
  }
  const retLegacyTotal = Object.keys(inv.returnedLegacy).length;
  inv.returnedWatermark = retWm;
  inv.mapPrune = {
    day: curDay, keepDays, maxEntries, txRemoved, retRemoved,
    keptTx: txKept, keptRet: Object.keys(inv.returned).length,
    wmDay, wmSeq, retWm, activeTx: activeTx.size, activeUids: activeUids.size, txOverCapKept,
    txUnparseableKept, retLegacyKept, retLegacyTotal,
  };
  return {
    txRemoved, retRemoved, day: curDay, keepDays, maxEntries, keptTx: txKept, keptRet: inv.mapPrune.keptRet,
    wmDay, wmSeq, retWm, activeTx: activeTx.size, activeUids: activeUids.size, txOverCapKept,
    txUnparseableKept, retLegacyKept, retLegacyTotal,
  };
}

/* ================= R3: 영구 보상 키 (G.rewards) — 개별 키 전량 보존 ================= */
/* archivedCount 압축을 폐기하고 모든 일회성 영구 키(vip-complete:*, vip-unlock:*, vip-service:*, quest:*, rank:*)
   를 개별 보존한다. 동일 키는 언제나 false(영구 차단).
   PERMANENT_MAX_ENTRIES(2000) 도달 시: 비정상 비VIP 신규 키만 fail-closed 로 차단하고,
   정상 VIP 보상 키(vip-*)는 상한을 넘어도 정상 신규 지급을 허용한다(FB-008-R2-06). */
export function isVipRewardKey(key) { return /^vip-/.test(String(key || '')); }
export function claimRewardKey(G, key, opts = {}) {
  if (!G.rewards || typeof G.rewards !== 'object' || Array.isArray(G.rewards)) G.rewards = {};
  if (!key) return { ok: false, reason: 'bad_key' };
  const k = String(key);
  if (Object.prototype.hasOwnProperty.call(G.rewards, k)) return { ok: false, reason: 'duplicate' };
  const count = Object.keys(G.rewards).length;
  if (count >= PERMANENT_MAX_ENTRIES && !isVipRewardKey(k)) {
    G.rewardCapBlocked = (Number(G.rewardCapBlocked) || 0) + 1;
    try { if (typeof opts.onBlocked === 'function') opts.onBlocked(k, count); } catch (e) {}
    return { ok: false, reason: 'permanent_cap', count };
  }
  G.rewards[k] = { day: Number(G.day) || 1, at: +((Number(G.time) || 0).toFixed(1)) };
  return { ok: true, count: count + 1 };
}

/* ================= 일간 경제 집계 초기 정의 ================= */
export const DAILY_STAT_KEYS = [
  'daySales', 'dayServed', 'dayGift', 'dayPt', 'dayCaught', 'dayStolen', 'dayVipPay', 'daySpend', 'dayShoplift',
  'dayStolenLoss', 'dayGoods', 'dayFloorSales', 'dayGiftTip', 'dayPopBonus',
  'dayOpenRunServed', 'dayOpenRunBonus', 'dayOpenRunQty',
  // P0-02: 분리 집계
  'dayPayCount', 'dayItemQty', 'dayServedCustomers', 'dayAutoCount', 'dayAutoAmount',
  'dayVipGoods', 'dayVipBonus', 'dayVipServiceCount', 'dayOtherIncome', 'dayCashExpense',
  'dayCogs', 'dayInventoryLoss', 'dayCashLoss', 'dayStolenItems', 'dayReturns', 'dayReturnsOverflow', 'dayWages', 'dayPopFee',
  // P0 R2: 발생 인건비와 실지급 인건비 분리
  'dayWagesDue', 'dayWagesUnpaid',
];
export function resetDailyStats(st) {
  for (const k of DAILY_STAT_KEYS) st[k] = 0;
  st.brandSales = {};
  return st;
}
/* 신설 누적 필드 기본값 (구세이브에 없어도 0으로 시작) */
export const STAT_DEFAULTS = {
  payCount: 0, itemQty: 0, servedCustomers: 0,
  goodsSales: 0, autoSalesCount: 0, autoSalesAmount: 0,
  vipGoodsSales: 0, vipBonusSales: 0, vipServiceCount: 0,
  otherIncome: 0, cashExpense: 0, cogs: 0, inventoryLoss: 0, cashLoss: 0, stolenItems: 0, returns: 0,
  wagesDue: 0,
};

/* ================= 세이브 스키마 검증 (R2) ================= */
/* 불완전 JSON(예: {v:2})을 정상 세이브로 인정하지 않는다. 미래 버전(v > SAVE_VERSION)은 future_version 으로 거부. */
export function validateSaveData(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, reason: 'not_object' };
  const v = Number(d.v);
  if (!Number.isInteger(v) || v < 1) return { ok: false, reason: 'bad_version' };
  if (v > SAVE_VERSION) return { ok: false, reason: 'future_version', version: v };
  for (const f of REQUIRED_V1_FIELDS) {
    const val = d[f];
    if (f === 'money') { if (typeof val !== 'number' || !Number.isFinite(val)) return { ok: false, reason: 'missing_money' }; }
    else if (f === 'day') { if (typeof val !== 'number' || !Number.isFinite(val) || val < 1) return { ok: false, reason: 'missing_day' }; }
    else if (f === 'brands' || f === 'shelves' || f === 'booths') { if (!Array.isArray(val)) return { ok: false, reason: 'missing_' + f }; }
    else if (val == null || typeof val !== 'object' || Array.isArray(val)) return { ok: false, reason: 'missing_' + f };
  }
  if (v >= 2) {
    if (!d.inv || typeof d.inv !== 'object' || Array.isArray(d.inv)) return { ok: false, reason: 'missing_inv' };
    const inv = d.inv;
    if (typeof inv.seq !== 'number' || typeof inv.txSeq !== 'number' || typeof inv.itemSeq !== 'number') return { ok: false, reason: 'bad_inv_seq' };
    for (const k of ['txSeen', 'returned', 'overflow']) {
      if (!inv[k] || typeof inv[k] !== 'object' || Array.isArray(inv[k])) return { ok: false, reason: 'bad_inv_' + k };
    }
    for (const k of ['moves', 'cash', 'txLog']) {
      if (!Array.isArray(inv[k])) return { ok: false, reason: 'bad_inv_' + k };
    }
    if (!Array.isArray(d.orders)) return { ok: false, reason: 'missing_orders' };
  }
  return { ok: true, version: v };
}

/* ================= 세이브 마이그레이션 · 백업 · 복구 ================= */
/* 순수 함수: 같은 입력 → 항상 같은 결과. 이미 v2 인 세이브에 다시 적용해도 결과가 같다(멱등).
   R2: 미래 버전(v > SAVE_VERSION)은 변환·다운그레이드하지 않고 그대로 반환한다. */
export function migrateSave(d, opts = {}) {
  const resolvePid = opts.resolveLegacyPid || ((pid) => ({ pid, unknown: pid === 'cushion' }));
  const resolvePriceKey = opts.resolveLegacyPrice || ((pid, v) => ({ makeup_cushion: v, linen_cushion: v }));
  const from = Number(d.v) || 1;
  // 입력을 변형하지 않도록 깊은 복사
  const out = JSON.parse(JSON.stringify(d));
  if (from > SAVE_VERSION) return out;   // 미래 버전 — 강제 다운그레이드 금지(호출부에서 로드 거부)
  const legacy = (out.legacy && typeof out.legacy === 'object') ? { ...out.legacy } : {};
  const fromV1 = from < SAVE_VERSION;

  if (fromV1) {
    // ── P0-04: 중복 ID 'cushion' → makeup_cushion / linen_cushion (소속 정보로 판별)
    const unknownItems = [];
    const fixShelfPid = (pid, shelfId) => {
      if (pid !== 'cushion') return pid;
      const r = resolvePid('cushion', { shelfId });
      if (r && r.pid && r.pid !== 'cushion') return r.pid;
      unknownItems.push({ pid: 'cushion', from: 'shelf:' + (shelfId || '?'), units: 1 });
      return null; // 소속 불명 — 삭제하지 않고 legacy.unknownItems 에 보존
    };
    // R2: 소속 불명 기록은 호출부에서 정확히 1회만 남긴다(이전: 1개 + units 중복 기록).
    const fixBoothPid = (pid, boothId, brand) => {
      if (pid !== 'cushion') return pid;
      const r = resolvePid('cushion', { boothId, brand });
      if (r && r.pid && r.pid !== 'cushion') return r.pid;
      return null;
    };
    if (Array.isArray(out.shelves)) {
      for (const rec of out.shelves) {
        if (!Array.isArray(rec.slots)) continue;
        rec.slots = rec.slots.map((p) => (p == null ? p : fixShelfPid(p, rec.id)));
      }
    }
    if (Array.isArray(out.booths)) {
      for (const rec of out.booths) {
        if (!Array.isArray(rec.stock)) continue;
        const next = [];
        for (const it of rec.stock) {
          if (!it) continue;
          const fixed = fixBoothPid(it.pid, rec.id, opts.brandOfBooth ? opts.brandOfBooth(rec.id) : null);
          if (fixed) next.push({ ...it, pid: fixed });
          else {
            // 소속 불명 창고 재고 — units 그대로 정확히 1건만 기록 (중복 금지)
            unknownItems.push({ pid: it.pid || 'cushion', from: 'booth:' + rec.id, units: Number(it.units) || 0 });
          }
        }
        rec.stock = next;
      }
    }
    if (out.prices && Object.prototype.hasOwnProperty.call(out.prices, 'cushion')) {
      const v = out.prices.cushion;
      const mapped = resolvePriceKey('cushion', v);
      delete out.prices.cushion;
      for (const [k, pv] of Object.entries(mapped)) if (out.prices[k] == null) out.prices[k] = pv;
      legacy.priceKeyCushion = mapped;   // 공통 가격 설정값 변환 정책 기록
    }
    if (out.holding && out.holding.productId === 'cushion') {
      const r = resolvePid('cushion', {});
      if (r && r.pid && r.pid !== 'cushion') out.holding.productId = r.pid;
      else unknownItems.push({ pid: 'cushion', from: 'holding', units: Number(out.holding.units) || 0 });   // 소속 불명 — 1건만 기록
    }
    if (Array.isArray(out.orders)) {
      out.orders = out.orders.map((o) => {
        if (!o || o.productId !== 'cushion') return o;
        const r = resolvePid('cushion', { boothId: o.boothId });
        if (r && r.pid && r.pid !== 'cushion') return { ...o, productId: r.pid };
        // R2: 소속 불명 발주를 makeup_cushion 으로 단정하지 않는다 — 원본 pid 유지 + legacy 에 보존 기록
        unknownItems.push({ pid: 'cushion', from: 'order', boothId: o.boothId || null, units: 1 });
        return o;
      });
    }
    if (unknownItems.length) legacy.unknownItems = [...(legacy.unknownItems || []), ...unknownItems];
    legacy.migratedFrom = from;
    legacy.migratedAt = opts.now || Date.now();
    // v1 에서는 저장된 적 없어 복구 불가한 데이터 명시 (rep·rating·reviews·security·promo·orders·holding 등)
    legacy.unrecoverable = ['rep', 'rating', 'reviews', 'lastRank', 'security', 'promo', 'orders', 'holding', 'floorBoxes', 'stockerCarry', 'vipShopper'];
  }

  // ── P0-02: 기존 오염 stats.sales(금액·건수 혼용) → legacy.salesMixed 로 보존, 복원하지 않음
  if (out.stats && typeof out.stats === 'object') {
    if (out.stats.sales && legacy.salesMixed == null) legacy.salesMixed = out.stats.sales;
    if (fromV1) out.stats.sales = 0;
  }
  out.legacy = legacy;
  out.v = SAVE_VERSION;
  return out;
}

/* ================= R3-FIX(FB-008-R3-01): 워터마크 단조성 · 메타 거래/영구키 가드 · 내용 해시 ================= */
function normWm(day, seq) {
  const d = Math.max(0, Math.floor(Number(day) || 0));
  if (!(d > 0)) return { day: 0, seq: 0 };
  return { day: d, seq: Math.max(0, Math.floor(Number(seq) || 0)) };
}
/* 두 워터마크의 사전식 최댓값 — 복구/저장 어느 쪽에도 더 낮은 값으로 후퇴하지 않는다(단조 증가). */
export function maxWatermark(aDay, aSeq, bDay, bSeq) {
  const a = normWm(aDay, aSeq), b = normWm(bDay, bSeq);
  if (b.day > a.day || (b.day === a.day && b.seq > a.seq)) return b;
  return a;
}
/* R3-FIX #3: 복구 서명용 결정적 내용 해시 — FNV-1a 64bit.
   UTF-16 문자열을 코드 단위의 하위·상위 바이트 순으로 처리해 모든 문자(한글 포함)를 결정적으로 반영한다. */
export function fnv1a64(str) {
  const s = String(str == null ? '' : str);
  let h = 0xcbf29ce484222325n;
  const prime = 0x00000100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    h = ((h ^ BigInt(code & 0xff)) * prime) & mask;
    h = ((h ^ BigInt((code >> 8) & 0xff)) * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}
/* txSeen 항목을 메타 보존용 평탄 항목으로 정규화 — day(위치 정보) 외 부품 플래그(claimed/cash 등)를 간결하게 남긴다.
   epoch/rebound 는 세대 한정 진단 필드라 메타 가드에는 저장하지 않는다. */
function guardTxEntry(id, val) {
  const p = parseTxPos(id);
  let day = p ? p.day : null;
  const entry = {};
  if (val && typeof val === 'object') {
    if (day == null && Number.isFinite(Number(val.day))) day = Number(val.day);
    for (const k of Object.keys(val)) {
      if (k === 'day' || k === 'd' || k === 'epoch' || k === 'rebound') continue;
      entry[k] = val[k];
    }
  } else if (day == null && Number.isFinite(Number(val)) && Number(val) > 0) {
    day = Number(val);
  }
  if (!entry.claimed) entry.claimed = 1;
  entry.day = Number.isFinite(Number(day)) ? Number(day) : 0;
  return entry;
}
function txGuardPos(id, entry) {
  const p = parseTxPos(id);
  if (p && Number.isFinite(p.day)) return { day: p.day, seq: p.hasSeq ? p.seq : 0 };
  const d = (entry && Number.isFinite(Number(entry.day))) ? Number(entry.day) : 0;
  return { day: d, seq: 0 };
}
/* 메타 txGuard 구성 — 이전 메타 가드 ∪ 현재 본문 txSeen.
   R3-FIX2(FB-008-R3-02): 크기 상한 절단(slice) 폐지 — 무손실 전량 보존.
   안전하게 정리할 수 있는 것은 오직 워터마크 이하((day<wmDay)||(day===wmDay&&seq<=wmSeq))이면서
   활성 거래가 아닌 완료 ID 뿐이다(그 구간은 워터마크가 차단한다).
   워터마크를 넘은 완료 ID·워터마크 아래 활성 거래 ID 는 절대 잘라내지 않는다. */
function buildTxGuard(data, prevGuard, wmDay, wmSeq) {
  const merged = {};
  const put = (id, val) => {
    if (!id) return;
    const k = String(id);
    const e = guardTxEntry(k, val);
    const cur = merged[k];
    if (!cur) { merged[k] = e; return; }
    for (const p of Object.keys(e)) {
      if (p === 'day') { if (!(Number(cur.day) > 0) && e.day > 0) cur.day = e.day; continue; }
      if (e[p]) cur[p] = e[p];
    }
  };
  if (prevGuard && typeof prevGuard === 'object' && !Array.isArray(prevGuard)) {
    for (const k of Object.keys(prevGuard)) put(k, prevGuard[k]);
  }
  const txSeen = (data && data.inv && data.inv.txSeen && typeof data.inv.txSeen === 'object' && !Array.isArray(data.inv.txSeen)) ? data.inv.txSeen : null;
  if (txSeen) for (const k of Object.keys(txSeen)) put(k, txSeen[k]);
  const active = collectActiveTxIds(data || {}, {});
  const wm = normWm(wmDay, wmSeq);
  const entries = [];
  for (const k of Object.keys(merged)) {
    const e = merged[k];
    const isActive = active.has(k);
    const p = parseTxPos(k);
    const comparable = !!(p && Number.isFinite(p.day));
    const pos = comparable ? { day: p.day, seq: p.hasSeq ? p.seq : 0 } : txGuardPos(k, e);
    // R3-FIX3(FB-008-R3-03): parseTxPos(k)==null 인 ID 는 워터마크(isTxBelowWatermark)로 차단할 수 없으므로
    // 워터마크 이하라 해도 가드에서 제외하지 않는다(영구 보존 — 삭제하면 재호출이 허용된다).
    if (comparable && !isActive && wm.day > 0 && (pos.day < wm.day || (pos.day === wm.day && pos.seq <= wm.seq))) continue;
    entries.push({ id: k, e, active: isActive, day: pos.day, seq: pos.seq });
  }
  entries.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.day !== b.day) return b.day - a.day;
    if (a.seq !== b.seq) return b.seq - a.seq;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
  const out = {};
  for (const x of entries) out[x.id] = x.e;   // R3-FIX2: 절단 없음 — 필터를 통과한 모든 항목 전량 보존
  return out;
}
function guardRewardEntry(v) {
  if (v && typeof v === 'object') {
    return { day: Number.isFinite(Number(v.day)) ? Number(v.day) : 1, at: Number.isFinite(Number(v.at)) ? Number(v.at) : 0 };
  }
  const d = Number(v);
  return { day: Number.isFinite(d) && d > 0 ? d : 1, at: 0 };
}
/* 메타 영구 보상 키 가드 — 이전 메타 ∪ 현재 본문 G.rewards 전량 보존.
   R3-FIX2(FB-008-R3-02): slice(0, 1000) 절단 폐지 — 영구 보상 키는 워터마크로 차단할 수 없으므로
   1,001·2,001·5,001건이라도 1건도 유실 없이 그대로 보존한다(적재 실패 시 저장 자체를 안전 중단). */
function buildRewardGuard(data, prevGuard) {
  const merged = {};
  if (prevGuard && typeof prevGuard === 'object' && !Array.isArray(prevGuard)) {
    for (const k of Object.keys(prevGuard)) merged[k] = guardRewardEntry(prevGuard[k]);
  }
  const rewards = (data && data.rewards && typeof data.rewards === 'object' && !Array.isArray(data.rewards)) ? data.rewards : null;
  if (rewards) for (const k of Object.keys(rewards)) merged[k] = guardRewardEntry(rewards[k]);
  const entries = Object.keys(merged).map((k) => ({ k, day: merged[k].day, at: merged[k].at }));
  entries.sort((a, b) => (b.day - a.day) || (b.at - a.at) || (a.k < b.k ? 1 : a.k > b.k ? -1 : 0));
  const out = {};
  for (const x of entries) out[x.k] = { day: x.day, at: x.at };   // R3-FIX2: 절단 없음 — 전량 보존
  return out;
}
/* R3-FIX #1·#2: 세이브 본문에 메타 방어 상태를 단조 병합한다.
   ① txWatermark/returnedWatermark 는 메타 값과의 max 로 절대 후퇴하지 않는다.
   ② 메타 txGuard(최근 완료/부품 거래 ID)를 txSeen 에 병합 — 복구 본문에 없던 최신 완료 ID 도 claimed 로 차단.
   ③ 메타 rewardKeys(영구 보상 키)를 G.rewards 에 병합 — 복구 후 재지급 차단.
   기존 항목의 값·진행 상태는 덮어쓰지 않고 없는 부품 플래그만 더한다. */
export function mergeMetaDefense(data, meta) {
  const out = { watermarkDay: 0, watermarkSeq: 0, returnedWatermark: 0, txMerged: 0, rewardsMerged: 0 };
  if (!data || typeof data !== 'object' || !meta || typeof meta !== 'object') return out;
  let inv = (data.inv && typeof data.inv === 'object' && !Array.isArray(data.inv)) ? data.inv : null;
  // 구 v1 백업처럼 inv 가 없는 이전 본문도 메타 방어 상태가 있으면 기본 inv 를 만들어 방어 상태를 보존한다.
  if (!inv && (meta.txGuard || (Number(meta.watermarkDay) || 0) > 0 || (Number(meta.returnedWatermark) || 0) > 0)) {
    inv = hydrateInv({});
    data.inv = inv;
  }
  if (inv) {
    const wm = maxWatermark(inv.txWatermarkDay, inv.txWatermarkSeq, meta.watermarkDay, meta.watermarkSeq);
    inv.txWatermarkDay = wm.day; inv.txWatermarkSeq = wm.seq;
    out.watermarkDay = wm.day; out.watermarkSeq = wm.seq;
    const retWm = Math.max(Number(inv.returnedWatermark) || 0, Number(meta.returnedWatermark) || 0, 0);
    inv.returnedWatermark = retWm; out.returnedWatermark = retWm;
    const guard = (meta.txGuard && typeof meta.txGuard === 'object' && !Array.isArray(meta.txGuard)) ? meta.txGuard : null;
    if (guard) {
      if (!inv.txSeen || typeof inv.txSeen !== 'object' || Array.isArray(inv.txSeen)) inv.txSeen = {};
      for (const id of Object.keys(guard)) {
        const g = guard[id];
        if (!g || typeof g !== 'object') continue;
        const cur = inv.txSeen[id];
        if (cur === undefined) {
          inv.txSeen[id] = { ...g }; out.txMerged++;
        } else if (cur && typeof cur === 'object') {
          let changed = false;
          for (const k of Object.keys(g)) {
            if (k === 'day' || k === 'd') continue;
            if (!cur[k] && g[k]) { cur[k] = g[k]; changed = true; }
          }
          if (cur.day == null && g.day != null) { cur.day = g.day; changed = true; }
          if (changed) out.txMerged++;
        } else {
          const next = { claimed: 1, day: (Number.isFinite(Number(cur)) && Number(cur) > 0) ? Number(cur) : (Number(g.day) || 0) };
          for (const k of Object.keys(g)) { if (k === 'day' || k === 'd') continue; next[k] = g[k]; }
          inv.txSeen[id] = next; out.txMerged++;
        }
      }
    }
  }
  const rg = (meta.rewardKeys && typeof meta.rewardKeys === 'object' && !Array.isArray(meta.rewardKeys)) ? meta.rewardKeys : null;
  if (rg) {
    if (!data.rewards || typeof data.rewards !== 'object' || Array.isArray(data.rewards)) data.rewards = {};
    for (const k of Object.keys(rg)) {
      if (Object.prototype.hasOwnProperty.call(data.rewards, k)) continue;
      data.rewards[k] = guardRewardEntry(rg[k]); out.rewardsMerged++;
    }
  }
  return out;
}

/* ================= R3: 거래 메타(__mgd_tx_meta) · 복구 세대 격상 · 활성 거래 재바인딩 ================= */
/* 본문과 별도인 경량 메타 키:
   { v, saveRev, saveGen, recoveryEpoch, latestDay, latestSeq, watermarkDay, watermarkSeq, returnedWatermark,
     txGuard, rewardKeys, recoveredSig?, recoveredFrom?, at }
   - saveRev/saveGen(일반 저장 리비전)은 모든 정상 저장에서만 증가하며 복구 시에도 최신값 아래로 후퇴하지 않는다.
   - recoveryEpoch(복구 세대)는 -prev/백업 롤백 시에만 +1 격상한다.
   - watermarkDay/Seq·returnedWatermark 는 단조(max) 유지, txGuard/rewardKeys 는 복구 시 소실되지 않도록 병합한다. */
export function readTxMeta(storage, key) {
  try {
    const raw = storage.getItem(txMetaKey(key));
    if (!raw) return null;
    const m = JSON.parse(raw);
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    return m;
  } catch (e) { return null; }
}
function writeTxMeta(storage, key, meta) {
  const raw = JSON.stringify(meta);
  storage.setItem(txMetaKey(key), raw);
  if (storage.getItem(txMetaKey(key)) !== raw) throw new Error('meta_verify');
  return raw;
}
/* 백업 세이브 본문에 합법적으로 존재하는 활성 거래(발주 대기·진행 중 VIP·미완료 part 거래)를
   새 recoveryEpoch 로 재바인딩한다. 완료된 part 는 그대로 남아 재지급을 차단하고,
   롤백 이전 메모리의 stale 컨텍스트(opts.epoch 불일치)만 claimTx/게임 타이머에서 차단된다. */
export function rebindRecoveredActiveTx(data, epoch) {
  const out = { epoch, orders: 0, vipTx: 0, txEntries: 0, reboundTxIds: [] };
  if (!data || typeof data !== 'object') return out;
  const activeIds = [];
  const addActive = (id) => { if (id && !activeIds.includes(String(id))) activeIds.push(String(id)); };
  if (Array.isArray(data.orders)) {
    for (const o of data.orders) { if (o && o.id) { addActive(o.id); o.epoch = epoch; out.orders++; } }
  }
  if (data.vipShopper && data.vipShopper.txId) { addActive(data.vipShopper.txId); data.vipShopper.txEpoch = epoch; out.vipTx++; }
  const txSeen = data.inv && data.inv.txSeen;
  if (txSeen && typeof txSeen === 'object') {
    const stamped = new Set();
    const stamp = (id) => {
      if (stamped.has(id)) return;
      const cur = txSeen[id];
      if (cur === undefined) return;
      const next = (cur && typeof cur === 'object') ? { ...cur, epoch, rebound: 1 } : { claimed: 1, epoch, rebound: 1 };
      txSeen[id] = next; stamped.add(id);
      out.txEntries++; out.reboundTxIds.push(id);
    };
    for (const id of activeIds) stamp(id);
    // 미완료 part 거래(claimed 외 부품 플래그가 붙은 항목)도 새 epoch 로 재바인딩
    for (const id of Object.keys(txSeen)) {
      if (stamped.has(id)) continue;
      const cur = txSeen[id];
      if (!cur || typeof cur !== 'object') continue;
      const hasPart = Object.keys(cur).some((k) => !['claimed', 'day', 'seq', 'epoch', 'rebound'].includes(k));
      if (hasPart) stamp(id);
    }
  }
  return out;
}
/* 메타 가드에서 병합된 활성 거래 ID(주문·미결제·VIP)에 현재 epoch·rebound 표기를 보장한다(R3-FIX2).
   rebindRecoveredActiveTx 가 이미 표기한 항목은 건드리지 않고, 가드 병합으로 새로 들어온 활성 항목만 표기한다. */
function stampActiveTxEpoch(data, epoch, rebound) {
  const txSeen = data && data.inv && data.inv.txSeen;
  if (!txSeen || typeof txSeen !== 'object') return 0;
  const active = collectActiveTxIds(data, {});
  let stamped = 0;
  for (const id of active) {
    const cur = txSeen[id];
    if (cur === undefined) continue;
    const next = (cur && typeof cur === 'object') ? { ...cur } : { claimed: 1 };
    if (next.epoch === epoch && next.rebound === 1) continue;
    next.epoch = epoch; next.rebound = 1;
    txSeen[id] = next;
    stamped++;
    if (rebound) {
      rebound.txEntries = (Number(rebound.txEntries) || 0) + 1;
      if (Array.isArray(rebound.reboundTxIds) && !rebound.reboundTxIds.includes(id)) rebound.reboundTxIds.push(id);
    }
  }
  return stamped;
}
/* 복구본을 새 세대로 격상 — latestEpoch+1(같은 복구 반복은 멱등), txSeq=max(restored, latestSeq) 보정, 활성 재바인딩.
   R3-FIX(FB-008-R3-01): ① 메타 watermark 가 복구 본문보다 높으면 max 로 유지(후퇴 금지),
     ② 메타 txGuard/rewardKeys 를 복구 본문에 병합(최신 완료 ID·영구키 방어 상태 보존),
     ③ recoveredSig 에 복구 본문 전체의 결정적 내용 해시(FNV-1a 64bit) 포함(동일 길이 백업 충돌 차단).
   R3-FIX2(FB-008-R3-02): ④ txGuard/rewardKeys 무손실 전량 보존(절단 없음), 메타 쓰기 실패 시 조용히 넘기지 않고
     metaWriteFailed 를 반환해 호출부가 ok:false·reason:'meta_storage' 로 안전 중단한다. */
function recoverRestoredBody(restored, restoredRaw, sourceKey, meta, mainRaw, storage, key) {
  const bodyEpoch = Math.max(Number(restored.recoveryEpoch) || 0, Number(restored.inv && restored.inv.recoveryEpoch) || 0);
  let mainEpoch = 0, mainSeq = 0;
  try {
    const md = JSON.parse(mainRaw);
    if (md && typeof md === 'object') {
      mainEpoch = Math.max(Number(md.recoveryEpoch) || 0, Number(md.inv && md.inv.recoveryEpoch) || 0);
      mainSeq = Number(md.inv && md.inv.txSeq) || 0;
    }
  } catch (e) {}
  const metaEpoch = Number(meta && meta.recoveryEpoch) || 0;
  const latestEpoch = Math.max(metaEpoch, bodyEpoch, mainEpoch);
  // 구 v1 백업 등 inv 가 없는 복구 본문도 기본 inv 로 정규화해 txSeq·워터마크·가드 병합을 동일하게 적용한다.
  if (!restored.inv || typeof restored.inv !== 'object' || Array.isArray(restored.inv)) restored.inv = hydrateInv({});
  const rawStr = String(restoredRaw || '');
  const sig = `${sourceKey}:${rawStr.length}:${Number(restored.saveRev) || 0}:${bodyEpoch}:${fnv1a64(rawStr)}`;
  let newEpoch;
  if (meta && meta.recoveredSig === sig && metaEpoch > bodyEpoch) newEpoch = metaEpoch;   // 같은 복구 반복 — 재격상 금지(멱등)
  else newEpoch = latestEpoch + 1;
  const beforeSeq = Number(restored.inv && restored.inv.txSeq) || 0;
  const metaLatestSeq = Number(meta && meta.latestSeq) || 0;
  const latestSeq = Math.max(metaLatestSeq, beforeSeq, mainSeq);
  // R3-FIX #1: 복구 본문 워터마크는 메타와의 사전식 최댓값으로만 유지한다(절대 후퇴 금지)
  const wm = maxWatermark(meta && meta.watermarkDay, meta && meta.watermarkSeq,
    restored.inv && restored.inv.txWatermarkDay, restored.inv && restored.inv.txWatermarkSeq);
  let afterSeq = beforeSeq;
  if (restored.inv && typeof restored.inv === 'object') {
    restored.inv.txSeq = Math.max(beforeSeq, latestSeq);
    restored.inv.recoveryEpoch = newEpoch;
    restored.inv.txWatermarkDay = wm.day;
    restored.inv.txWatermarkSeq = wm.seq;
    restored.inv.returnedWatermark = Math.max(Number(restored.inv.returnedWatermark) || 0, Number(meta && meta.returnedWatermark) || 0, 0);
    afterSeq = restored.inv.txSeq;
  }
  restored.recoveryEpoch = newEpoch;
  const prevSaveRev = Math.max(Number(meta && meta.saveRev) || 0, Number(meta && meta.saveGen) || 0, 0);
  restored.saveRev = Math.max(Number(restored.saveRev) || 0, prevSaveRev);
  const rebound = rebindRecoveredActiveTx(restored, newEpoch);
  // R3-FIX #2: 메타 방어 상태(워터마크·최근 완료 ID·영구 보상 키)를 복구 본문에 단조 병합
  const defense = mergeMetaDefense(restored, meta);
  // R3-FIX2(FB-008-R3-02): 가드에서 병합된 활성 주문·VIP tx 도 현재 epoch 로 표기
  const guardBound = stampActiveTxEpoch(restored, newEpoch, rebound);
  let metaWriteFailed = false;
  try {
    const finalSaveRev = Math.max(prevSaveRev, Number(restored.saveRev) || 0);
    const nextMeta = {
      v: TX_META_VERSION,
      saveRev: finalSaveRev,
      saveGen: finalSaveRev,
      recoveryEpoch: newEpoch,
      latestDay: Math.max(Number(meta && meta.latestDay) || 0, Number(restored.day) || 0),
      latestSeq: Math.max(metaLatestSeq, latestSeq),
      watermarkDay: wm.day,
      watermarkSeq: wm.seq,
      returnedWatermark: Math.max(Number(meta && meta.returnedWatermark) || 0, Number(restored.inv && restored.inv.returnedWatermark) || 0, 0),
      txGuard: buildTxGuard(restored, meta && meta.txGuard, wm.day, wm.seq),
      rewardKeys: buildRewardGuard(restored, meta && meta.rewardKeys),
      recoveredSig: sig,
      recoveredFrom: sourceKey,
      at: Number((typeof Date !== 'undefined' && Date.now) ? Date.now() : 0),
    };
    writeTxMeta(storage, key, nextMeta);
  } catch (e) { metaWriteFailed = true; }
  return {
    data: restored, recoveryEpoch: newEpoch, saveRev: restored.saveRev, rebound, guardBound,
    txSeqBumped: { before: beforeSeq, after: afterSeq }, metaWriteFailed,
    watermark: { day: wm.day, seq: wm.seq }, defense,
  };
}

/* localStorage 에서 읽기 — 손상 세이브는 원본을 따로 보관하고 직전본·백업본 순으로 복구.
   R2: 스키마 필수 필드 검사, 미래 버전(v > SAVE_VERSION)은 로드 거부(원본 무수정·덮어쓰기 금지).
   R3: main 정상 로드는 recoveryEpoch 를 올리지 않는다(활성 거래 유지).
       -prev/백업 롤백일 때만 recoveryEpoch=latestEpoch+1 격상 + txSeq 보정 + 활성 거래 재바인딩. */
export function readSaveWithRecovery(storage, key, opts = {}) {
  const inspect = (raw) => {
    if (!raw) return { state: 'missing' };
    let d;
    try { d = JSON.parse(raw); } catch (e) { return { state: 'corrupt', raw }; }
    const v = (d && typeof d === 'object' && !Array.isArray(d)) ? Number(d.v) : NaN;
    if (!Number.isInteger(v) || v < 1) return { state: 'invalid', raw, reason: 'bad_version' };
    if (v > SAVE_VERSION) return { state: 'future', raw, data: d, version: v };
    const sv = validateSaveData(d);
    if (!sv.ok) return { state: 'invalid', raw, reason: sv.reason };
    return { state: 'ok', data: d, raw, version: v };
  };
  const meta = readTxMeta(storage, key);
  let mainRaw = null;
  try { mainRaw = storage.getItem(key); } catch (e) { mainRaw = null; }
  const main = inspect(mainRaw);
  if (main.state === 'ok') {
    const d = main.data;
    // main 이 정상이어도 메타의 latestSeq 가 더 크면 txSeq 만 보정(충돌 방지). recoveryEpoch 는 절대 올리지 않는다.
    if (meta && d && d.inv && Number.isFinite(Number(meta.latestSeq)) && Number(meta.latestSeq) > (Number(d.inv.txSeq) || 0)) {
      d.inv.txSeq = Number(meta.latestSeq);
    }
    // R3-FIX: 메타 watermark·txGuard·rewardKeys 도 단조 병합(메타가 앞선 경우에도 본문 방어 상태를 후퇴·소실시키지 않는다)
    const defense = mergeMetaDefense(d, meta);
    const bodyEpoch = Math.max(Number(d && d.recoveryEpoch) || 0, Number(d && d.inv && d.inv.recoveryEpoch) || 0);
    return {
      data: d, source: 'main', recovered: false, ok: true, reason: null, version: main.version,
      saveRev: Math.max(Number(d && d.saveRev) || 0, Number(meta && meta.saveRev) || 0, Number(meta && meta.saveGen) || 0, 0),
      recoveryEpoch: Math.max(bodyEpoch, Number(meta && meta.recoveryEpoch) || 0),
      watermark: { day: defense.watermarkDay, seq: defense.watermarkSeq }, defense,
    };
  }
  if (main.state === 'missing') return { data: null, source: 'none', recovered: false };
  if (main.state === 'future') {
    // 미래 버전 — 다운그레이드·손상 격리 복사·자동 덮어쓰기 모두 하지 않고 원본을 그대로 둔 채 거부
    return { data: null, source: 'future', recovered: false, refused: true, future: true, version: main.version, corrupt: false };
  }
  // 손상·무효 원본은 삭제하지 않고 별도 키로 보관 (같은 원본은 한 번만)
  let corruptKey = null;
  try {
    let dup = false;
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(key + SAVE_CORRUPT_SUFFIX) && storage.getItem(k) === main.raw) { dup = true; break; } }
    if (!dup) { corruptKey = key + SAVE_CORRUPT_SUFFIX + Date.now(); storage.setItem(corruptKey, main.raw); }
  } catch (e) {}
  const chain = [key + SAVE_PREV_SUFFIX, opts.backupKey].filter(Boolean);
  for (const k of chain) {
    let raw = null;
    try { raw = storage.getItem(k); } catch (e) { raw = null; }
    const r = inspect(raw);
    if (r.state === 'ok') {
      const out = recoverRestoredBody(r.data, r.raw, k, meta, mainRaw, storage, key);
      return {
        data: out.data, source: k, recovered: true, corruptKey, version: r.version, mainReason: main.reason || main.state,
        // R3-FIX2(FB-008-R3-02): 복구 중 메타 쓰기 실패는 조용히 넘기지 않고 ok:false·reason:'meta_storage' 로 알린다
        ok: !out.metaWriteFailed, reason: out.metaWriteFailed ? 'meta_storage' : null,
        recoveryEpoch: out.recoveryEpoch, saveRev: out.saveRev, rebound: out.rebound,
        txSeqBumped: out.txSeqBumped, metaWriteFailed: out.metaWriteFailed,
        watermark: out.watermark, defense: out.defense,
      };
    }
  }
  return { data: null, source: 'none', recovered: false, corruptKey, corrupt: true, mainReason: main.reason || main.state };
}

/* 안전 저장 — 직전 정상본을 남기고, 실패 시 기존 세이브를 건드리지 않는다.
   R2: ① 미래 버전 세이브는 덮어쓰지 않는다. ② 기존 세이브가 v1 이면 backupKey 로 원본 백업 성공을 확인한 뒤에만 v2 로 쓴다.
   R3: ③ 거래 메타(__mgd_tx_meta)를 본문보다 먼저 기록 — 메타/본문 쓰기 실패 시 예외를 삼키고
          상태 플래그(reason:'meta_storage'|'storage')와 함께 안전 중단(기존 저장본 유지). */
export function writeSaveSafely(storage, key, data, opts = {}) {
  // R3-FIX: 이전 메타를 먼저 읽어 watermark·saveGen·완료 거래/영구키 가드를 단조(max·∪)로 유지한다.
  const prevMeta = readTxMeta(storage, key);
  const prevWm = maxWatermark(prevMeta && prevMeta.watermarkDay, prevMeta && prevMeta.watermarkSeq, 0, 0);
  const prevRetWm = Math.max(Number(prevMeta && prevMeta.returnedWatermark) || 0, 0);
  const inv = (data && data.inv && typeof data.inv === 'object' && !Array.isArray(data.inv)) ? data.inv : null;
  // 본문 inv 워터마크가 메타보다 낮으면 max 로 끌어올린다(복구 본문·구본으로 인한 후퇴 방지)
  if (inv) {
    const bodyWm = maxWatermark(inv.txWatermarkDay, inv.txWatermarkSeq, 0, 0);
    const wm = maxWatermark(bodyWm.day, bodyWm.seq, prevWm.day, prevWm.seq);
    inv.txWatermarkDay = wm.day; inv.txWatermarkSeq = wm.seq;
    if (prevRetWm > (Number(inv.returnedWatermark) || 0)) inv.returnedWatermark = prevRetWm;
  }
  let raw;
  try { raw = JSON.stringify(data); } catch (e) { return { ok: false, reason: 'stringify', error: String(e) }; }
  try { const back = JSON.parse(raw); if (!back || back.v !== SAVE_VERSION) return { ok: false, reason: 'verify' }; }
  catch (e) { return { ok: false, reason: 'verify', error: String(e) }; }
  let prevRaw = null, prevParsed = null, prevCorrupt = false;
  try { prevRaw = storage.getItem(key); } catch (e) { prevRaw = null; }
  if (prevRaw) {
    try {
      prevParsed = JSON.parse(prevRaw);
      if (prevParsed && typeof prevParsed === 'object' && Number(prevParsed.v) > SAVE_VERSION) {
        return { ok: false, reason: 'future_version', version: Number(prevParsed.v) };   // 미래 버전 보호 — 덮어쓰기 거부
      }
    } catch (e) { prevCorrupt = true; }
  }
  // v1 → v2 최초 덮어쓰기: 원본 백업 성공 없이는 쓰지 않는다 (기존 v1 보존)
  if (prevParsed && typeof prevParsed === 'object' && Number(prevParsed.v) < SAVE_VERSION) {
    if (!opts.backupKey) return { ok: false, reason: 'legacy_backup_required' };
    const bk = backupLegacySave(storage, key, opts.backupKey);
    if (!bk || bk.ok !== true) return { ok: false, reason: 'legacy_backup_failed', detail: bk || null };
  }
  // ── R3: 거래 메타를 본문보다 먼저 기록 — 실패 시 본문을 건드리지 않고 안전 중단
  const baseRev = Math.max(Number(prevMeta && prevMeta.saveRev) || 0, Number(prevMeta && prevMeta.saveGen) || 0, 0);
  const bodyRev = Number(data && data.saveRev);
  const saveRev = Math.max(baseRev, (Number.isFinite(bodyRev) && bodyRev > 0) ? Math.floor(bodyRev) : baseRev + 1);
  const bodyEpoch = Math.max(Number(data && data.recoveryEpoch) || 0, Number(inv && inv.recoveryEpoch) || 0);
  const recoveryEpoch = Math.max(Number(prevMeta && prevMeta.recoveryEpoch) || 0, bodyEpoch);   // 일반 저장은 올리지 않는다
  const wmNow = maxWatermark(inv && inv.txWatermarkDay, inv && inv.txWatermarkSeq, prevWm.day, prevWm.seq);
  const nextMeta = {
    v: TX_META_VERSION, saveRev, saveGen: saveRev, recoveryEpoch,
    latestDay: Math.max(Number(prevMeta && prevMeta.latestDay) || 0, Number(data && data.day) || 0),
    latestSeq: Math.max(Number(prevMeta && prevMeta.latestSeq) || 0, Number(inv && inv.txSeq) || 0),
    watermarkDay: wmNow.day,
    watermarkSeq: wmNow.seq,
    returnedWatermark: Math.max(prevRetWm, Number(inv && inv.returnedWatermark) || 0),
    txGuard: buildTxGuard(data, prevMeta && prevMeta.txGuard, wmNow.day, wmNow.seq),
    rewardKeys: buildRewardGuard(data, prevMeta && prevMeta.rewardKeys),
    at: Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now(),
  };
  // R3-FIX2(FB-008-R3-02): 메타 쓰기 실패(QuotaExceededError 포함) 시 절단·누락 없이 안전 중단
  try { writeTxMeta(storage, key, nextMeta); }
  catch (e) { return { ok: false, reason: 'meta_storage', error: String(e), metaWritten: false }; }
  try {
    if (prevRaw && !prevCorrupt && prevParsed && Number(prevParsed.v) === SAVE_VERSION) {
      try { storage.setItem(key + SAVE_PREV_SUFFIX, prevRaw); } catch (e) {}
    }
    storage.setItem(key, raw);
    return { ok: true, rawLen: raw.length, saveRev, recoveryEpoch, metaWritten: true };
  } catch (e) {
    // 본문 쓰기 실패(용량 초과 포함) — 메타를 직전 원문 그대로 되돌려 무결성 유지(예외는 삼키고 오류 플래그 반환)
    let metaRolledBack = false;
    try {
      if (prevMeta) {
        const prevMetaRaw = JSON.stringify(prevMeta);
        storage.setItem(txMetaKey(key), prevMetaRaw);
        metaRolledBack = storage.getItem(txMetaKey(key)) === prevMetaRaw;
      } else {
        storage.removeItem(txMetaKey(key));
        metaRolledBack = storage.getItem(txMetaKey(key)) == null;
      }
    } catch (e2) { metaRolledBack = false; }
    return { ok: false, reason: 'storage', error: String(e), metaRolledBack };
  }
}

/* v1 원본이 아직 남아 있으면 백업 키에 1회만 보존 (일반/마스터 키 분리).
   R2 반환값: { ok:true, action:'backed'|'exists'|'not-legacy'|'none' } 또는 { ok:false, action, reason }
   실패 시 호출부(v1→v2 덮어쓰기)는 저장을 중단하고 기존 v1 을 보존해야 한다. */
export function backupLegacySave(storage, key, backupKey) {
  try {
    const raw = storage.getItem(key);
    if (!raw) return { ok: true, action: 'none' };
    let d;
    try { d = JSON.parse(raw); } catch (e) { return { ok: false, action: 'parse', reason: 'parse' }; }
    if (!d || typeof d !== 'object' || Number(d.v) >= SAVE_VERSION) return { ok: true, action: 'not-legacy' };
    const existing = storage.getItem(backupKey);
    if (existing) return { ok: existing === raw, action: existing === raw ? 'exists' : 'exists-mismatch', raw: existing };
    storage.setItem(backupKey, raw);
    if (storage.getItem(backupKey) !== raw) return { ok: false, action: 'verify', reason: 'verify' };
    return { ok: true, action: 'backed', rawLen: raw.length };
  } catch (e) { return { ok: false, action: 'error', reason: 'storage', error: String(e) } };
}

/* 영업 손익 계산 — 영업이익(발생 기준)과 현금흐름(실제 잔고 변동)을 분리.
   R2: cogs 는 표준원가(BY_ID.cost) 기준 매출원가(cogsBasis:'standard') — 실제 발주 취득원가는 발주 지출(daySpend)로 별도 집계.
       인건비는 발생 인건비(wages: dayWagesDue, 없으면 dayWages)와 실지급액(wagesPaid: dayWages)을 분리한다. */
export function dayProfitSummary(G) {
  const st = G.stats || {};
  const inv = G.inv || {};
  const sales = Number(st.daySales) || 0;
  const cogs = Number(st.dayCogs) || 0;                 // 표준원가(BY_ID.cost) 기준 매출원가
  const wagesPaid = Number(st.dayWages) || 0;           // 실지급 인건비(현금 차감분)
  const wagesAccrued = (st.dayWagesDue != null) ? (Number(st.dayWagesDue) || 0) : wagesPaid;   // 발생 인건비
  const wagesUnpaid = Math.max(0, wagesAccrued - wagesPaid);
  const invLoss = Number(st.dayInventoryLoss) || 0;
  const popFee = Number(st.dayPopFee) || 0;
  const operatingProfit = Math.round(sales + popFee - cogs - wagesAccrued - invLoss);
  const cashFlow = Math.round((inv.dayCashIn || 0) - (inv.dayCashOut || 0));
  return {
    sales, cogs, cogsBasis: 'standard',
    wages: wagesAccrued, wagesPaid, wagesUnpaid,
    inventoryLoss: invLoss, popFee, operatingProfit, cashFlow,
    cashIn: inv.dayCashIn || 0, cashOut: inv.dayCashOut || 0,
  };
}
