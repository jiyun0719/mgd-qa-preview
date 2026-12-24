# MGD-006 1F A안 P1 보완 QA 프리뷰 (efcf05a)

- **프리뷰 주소**: https://jiyun0719.github.io/mgd-qa-preview/
- **기준 버전**: `feat/mgd006-1f-stage` @ `efcf05a` (`efcf05aad50aedb608cbc6773614d713016576ed`, 부모 `6d024a3`, 2026-12-24) — MGD-006 P1 저장 보존 보완(quickStart 보호·nextDay/returnToTitle 저장 실패 처리·R6 즉시 저장)
- **용도**: MGD-006 1F A안(P1 보완 포함) 테스트 전용. 실제 라이브 게임(`https://jiyun0719.github.io/jiyomi/dept-store-3d-demo/`)과 `jiyun0719/jiyomi` `main` 브랜치는 변경하지 않았습니다.
- **최종 승인·라이브 배포 아님**: 이 프리뷰는 QA 테스트 환경이며 게임 최종 승인이나 라이브 배포가 아닙니다.

## efcf05a에서 바뀐 것 (1bf41ad 대비)

- `js/game.js` 1파일만 변경(+41/−11, 커밋 2개 `6d024a3` → `efcf05a`). 저장 스키마·키·`SAVE_VERSION = 2` 변경 없음.
- `6d024a3` (`fix(mgd-006): preserve DAY2 save, tabSaveBtn, failure toast, Enter confirm, closing/lastCall`):
  - `saveGame()`: `closing`·`lastCall`·`lastCallEmpty`를 `false` 고정 대신 실제 상태로 저장.
  - `applySave()`: `closing`·`lastCall`·`lastCallEmpty` 복원(마감 완료 당일은 제외), `closing` 복원 시 `closeWallAt = performance.now() + 600`으로 기존 `endDay` 정산에 자연스럽게 연결.
  - `nextDay()`: 전환 후 `saveGame(false)` 즉시 저장 — 저장 전 새로고침 시 DAY 롤백 방지(전환 전/후 저장으로 `saveRev +2`).
  - `tabSaveBtn` HUD 바인딩 추가 · Enter(타이틀) `startNewGame()` 경로로 덮어쓰기 확인 · `returnToTitle`/`quitGame` 실패 토스트 사실대로 표시.
- `efcf05a` (`fix(mgd-006): guard quickStart, handle nextDay/returnToTitle save failure, verify R6`):
  - `#quickStart`: `startNewGame()` 경로로 통일 — 기존 세이브가 있으면 덮어쓰기 `confirm`(취소 시 화면·세이브 그대로), 승인 시에만 새 게임.
  - `nextDay()`: **전환 전 저장 확인(pre-flight gate)** — 일반 모드에서 저장 실패 시 `day`·통계를 건드리지 않고 결산 모달 유지 + 경고 토스트. `orderNowFromModal()`도 실패 시 발주 탭을 열지 않고 즉시 재시도 가능.
  - `returnToTitle()`: 저장 실패 시 퇴장 전 `confirm`(취소하면 현재 화면 유지·재시도 가능, 승인 시에만 타이틀 이동).
  - `openStore()`: `markSave()` → `markSaveNow()`(R6) — 직전 마감·다음 날 저장의 8초 스로틀 창에서 영업 오픈 상태가 누락되지 않도록 즉시 직렬화.
- **이어지는 1F A안 1~4단계 확장**(`1bf41ad` 포함): `F1_STAGES`(비용 0 / 10,000 / 15,000 / 10,000 = 35,000원 잠정), `F1_STAGE_ZONES` 4단계 전체 235.04㎡, `F1_STAGE_BARRIERS` 16, `F1_STAGE_FURNITURE` 16, `buyF1Stage`·`resolveF1SaveState`·`buildF1Stage`·`applyF1Stage`·`l0Gate` 그대로 포함.
- **참고(범위 구분)**: 1F A안의 계산대 F·가구는 **공간·가구만 구현**이며 **POS·대기열·직원 기능은 아직 연동되지 않았습니다**. 3단계 조명은 시각 확인 대상입니다. 단계 비용(총 35,000원)은 잠정입니다.

## 테스트 저장 데이터 분리

- 이 저장소는 라이브 게임 저장소(`jiyun0719/jiyomi`)와 완전히 별도인 공개 저장소(`jiyun0719/mgd-qa-preview`, GitHub Pages 무료)입니다.
- GitHub Pages 프로젝트 페이지는 `https://jiyun0719.github.io` 원본을 공유하므로, 저장 데이터는 **코드 내 키 접두사**로 완전히 분리했습니다.
  - 프리뷰 게임이 쓰는 모든 키(localStorage 저장·백업·직전본·거래 메타·설정, sessionStorage 폰트 리로드, 초대코드 등)는 `mgd_preview_efcf05a_` 접두사가 붙습니다.
  - 라이브 게임의 저장 키(`grand-dept-save-v1` 등)는 프리뷰가 읽지도 쓰지도 않습니다.
  - 이전 프리뷰 버전(`1bf41ad`·`08fc141`·`4d6233c`·`a0a8a8d`·`bdd8b89`)의 접두사 키는 이 버전이 읽지 않습니다.
- 프리뷰의 초기화 기능은 `mgd_preview_efcf05a_` 접두사가 붙은 키만 지우므로, 같은 브라우저에서 라이브 게임을 함께 플레이해도 라이브 세이브는 지워지지 않습니다.

## 테스트 데이터 초기화

1. 화면 왼쪽 아래 배지 `🧪 QA 프리뷰 · efcf05a · 테스트 저장소 분리됨` 옆의 **`🧹 테스트 데이터 초기화`** 버튼 클릭 → localStorage·sessionStorage 중 **`mgd_preview_efcf05a_` 접두사가 붙은 키만** 비우고 새로고침(접두사 없는 다른 키는 보존).
2. 또는 주소 뒤에 `?reset=1`을 붙여 접속: `https://jiyun0719.github.io/mgd-qa-preview/?reset=1` → 같은 초기화 후 주소에서 `reset=1`을 제거하고 정상 로드.

## 수정 이력

- **2026-12-24 `efcf05a` 반영**: 게임 파일을 `feat/mgd006-1f-stage` `efcf05a`(부모 `6d024a3`, `1bf41ad` 이후 `js/game.js` +41/−11)로 갱신했습니다 — MGD-006 P1 저장 보존 보완(quickStart 덮어쓰기 보호·nextDay 저장 실패 시 전환 보류·returnToTitle 실패 confirm·closing/lastCall 복원·DAY2 즉시 저장·`tabSaveBtn`·R6 `openStore` 즉시 저장). 프리뷰 저장 키 접두사도 `mgd_preview_efcf05a_` 로 올렸습니다(이전 `1bf41ad` 프리뷰 저장과 분리).
- **2026-12-22 `1bf41ad` 반영**: MGD-006 1F A안 v2 1~4단계 확장(단계 권위·가림막 16·가구 16·동선 게이트·구세이브 이관).
- **2026-12-22 `08fc141` 반영**: MGD-012 FB-012-FIX-01 공용 `returnUnits` 호출자 원자성 보완.
- **2026-12-22 `4d6233c` 반영**: FB-012-FIX-01 경계 보완(`stockerReturnCarried` 반환 확정 후 `setCarry(null)` 예외에도 원장·실재고 12 보존).
- **2026-12-21 `a0a8a8d` 반영**: MGD-012 FIX2(대기열 공간 부족 중복 배정 차단 `queueHasSpace`, `fireStaff` 재고 반환 실패 시 해고 중단/보존, `del_m_01` 상주 NPC 제거, P1·P2 수정).
- **2026-12-21 P1 수정 (`v2`)**: `qa-preview.js` `clearPreviewStorage()`에서 `sessionStorage.clear()`를 제거하고 localStorage·sessionStorage 모두 접두사가 붙은 키만 삭제하도록 변경했습니다.
- 검증: `qa-preview.test.mjs`(Node 모의 저장소 단위 테스트 9/9) + 배포 URL Playwright 실접속(HTTP 200, 콘솔·페이지 오류 0, 비접두사 local/session 키 보존, 접두사 키 삭제 — 버튼·`?reset=1` 둘 다).
