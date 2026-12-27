# MGD-006 449c7bc 격리 QA 프리뷰 (배포됨 · 2026-12-27)

- **프리뷰 주소**: https://jiyun0719.github.io/mgd-qa-preview/ — 2026-12-27 별도 QA 프리뷰 저장소(`jiyun0719/mgd-qa-preview`)에만 배포했습니다. 라이브 게임 저장소(`jiyun0719/jiyomi`)·라이브 사이트는 변경하지 않았습니다.
- **기준 버전**: `feat/mgd006-p1-room122-local` @ `449c7bc` (`449c7bc7ae80d5705d2aa51d3bd026540e084cbc`, 부모 `b5254a5`, `b9fb4ec` 이후 `js/game.js` 1파일 `+50 / −15`)
  - `b5254a5`: MGD-006 P1 1~3 + ROOM-122 격리 수정 준비 — `saveRefused` 지속 경고·confirm 가드, confirm 취소 토스트, `nextDay` boolean 통일, 1F 명품관 도면 3/4단계 분할(`F1_STAGE_SPLIT_X = 7.0`)
  - `449c7bc`: b5254a5 GPT P1 보완 — confirm 억제 추정 우회 제거(취소·억제·예외 모두 차단), 정상 저장 시 경고·차단 상태 초기화, `nextDay === true` 방어 계약
- **용도**: MGD-006 P1 격리 수정 테스트 전용. 실제 라이브 게임(`https://jiyun0719.github.io/jiyomi/dept-store-3d-demo/`)과 `jiyun0719/jiyomi` `main`(`9a21859`)은 변경하지 않았습니다.
- **최종 승인·라이브 배포 아님**: 이 프리뷰는 QA 테스트 환경이며 게임 최종 승인이나 라이브 배포가 아닙니다.

## 449c7bc 에서 바뀐 것 (b9fb4ec · 현행 QA 프리뷰 efcf05a 대비)

- `js/game.js` 1파일만 변경(`+50 / −15`, 커밋 2개 `b5254a5` → `449c7bc`). 저장 스키마·키·`SAVE_VERSION = 2` 변경 없음.
- **P1-1** `saveRefused` 지속 경고 배너(`이 세이브는 덮어쓸 수 없어 진행이 저장되지 않습니다 — 원본 세이브는 그대로 보존됩니다`) · `saveWarnActive()` (= `saveBlocked ‖ saveRefused`) 가드로 오픈·발주·결제 소프트 confirm.
- **P1-2** 저장 실패 중 confirm 취소 시 취소 토스트(`저장 실패 중 — {라벨}을/를 취소했습니다…`) · R3에서 억제 추정 로직을 완전히 제거하고 `confirm() === true` 일 때만 진행, false·예외는 모두 차단(예외는 `확인창을 표시하지 못해 … 취소했습니다` 오류 토스트).
- **P1-3** `nextDay()` 반환 boolean 통일 · R3에서 호출부는 `saved !== true` 면 실패 처리(방어적 계약).
- **P1-4** `orderNowFromModal()` 은 `saved !== true` 이면 발주 탭을 열지 않고 성공 안내도 하지 않음.
- **R3-3** 정상 저장 성공 시 `saveBlocked · saveMetaBlocked · saveRefused · saveRefuseReason · saveConfirmBlocked` 전부 초기화 + `renderSaveBlockedUI()` 즉시 호출.
- **ROOM-122** 1F 명품관 2D 도면을 `F1_STAGE_SPLIT_X = 7.0` 기준으로 3단계(서·중앙, 금색 `3단계 오픈`)와 4단계(동측, 붉은 `4단계 잠금`)로 분할, 클릭 핫스팟도 잠긴 4단계 동측에만.
- **남은 미해결(이번 범위 밖, 기존 상태 유지)**: 1F 3단계 오픈(`un=3`)에서 브랜드 탭 명품관 4개 브랜드 `구역 잠김` 배지(파생 플래그 `G.zones.fashion` 이 4단계에서만 true — 정책 결정 필요), 계산 UI 조기 표시(카운터 반경 4.4m), 1F 1단계 대기열의 좁은 통로 병목.

## 테스트 저장 데이터 분리

- 이 번들은 라이브 게임 저장소(`jiyun0719/jiyomi`)와 완전히 별도인 공개 저장소(`jiyun0719/mgd-qa-preview`, GitHub Pages 무료)에 배포할 수 있게 만든 **테스트 전용** 빌드입니다.
- 저장 데이터는 **코드 내 키 접두사** `mgd_preview_449c7bc_` 로 완전히 분리했습니다(직전 프리뷰 `mgd_preview_efcf05a_` 와도 분리).
  - 프리뷰 게임이 쓰는 모든 키(localStorage 저장·백업·직전본·거래 메타·설정, sessionStorage 폰트 리로드, 초대코드 등)는 `mgd_preview_449c7bc_` 접두사가 붙습니다.
  - 라이브 게임의 저장 키(`grand-dept-save-v1` 등)는 프리뷰가 읽지도 쓰지도 않습니다.
  - 이전 프리뷰 버전(`efcf05a`·`1bf41ad`·`08fc141`·`4d6233c`·`a0a8a8d`·`bdd8b89`)의 접두사 키는 이 버전이 읽지 않습니다.

## 테스트 데이터 초기화

1. 화면 왼쪽 아래 배지 `🧪 QA 프리뷰 · 449c7bc · 테스트 저장소 분리됨` 옆의 **`🧹 테스트 데이터 초기화`** 버튼 클릭 → localStorage·sessionStorage 중 **`mgd_preview_449c7bc_` 접두사가 붙은 키만** 비우고 새로고침(접두사 없는 다른 키는 보존).
2. 또는 주소 뒤에 `?reset=1`을 붙여 접속: `https://jiyun0719.github.io/mgd-qa-preview/?reset=1` → 같은 초기화 후 주소에서 `reset=1`을 제거하고 정상 로드.

## 수정 이력

- **2026-12-27 `449c7bc` 반영(배포)**: 게임 파일을 `feat/mgd006-p1-room122-local` `449c7bc`(부모 `b5254a5`, `b9fb4ec` 이후 `js/game.js` `+50 / −15`)로 갱신해 QA 프리뷰 저장소에 배포. 프리뷰 저장 키 접두사 `mgd_preview_449c7bc_`.
- **2026-12-24 `efcf05a` 반영**: 게임 파일을 `feat/mgd006-1f-stage` `efcf05a` 로 갱신 — MGD-006 P1 저장 보존 보완(quickStart 덮어쓰기 보호·nextDay 저장 실패 시 전환 보류·returnToTitle 실패 confirm·closing/lastCall 복원·DAY2 즉시 저장·`tabSaveBtn`·R6 `openStore` 즉시 저장). 프리뷰 저장 키 접두사 `mgd_preview_efcf05a_`.
- **2026-12-22 `1bf41ad` 반영**: MGD-006 1F A안 v2 1~4단계 확장(단계 권위·가림막 16·가구 16·동선 게이트·구세이브 이관).
- **2026-12-22 `08fc141` 반영**: MGD-012 FB-012-FIX-01 공용 `returnUnits` 호출자 원자성 보완.
- **2026-12-22 `4d6233c` 반영**: FB-012-FIX-01 경계 보완.
- **2026-12-21 `a0a8a8d` 반영**: MGD-012 FIX2.
- 검증(449c7bc 번들): `node --check js/*.js` PASS · `qa-preview.test.mjs` 9/9 PASS · 로컬 Playwright 스모크(배지·meta·`__QA_PREVIEW__`·접두사 저장·초기화 버튼·`?reset=1`·비접두사 키 보존).
