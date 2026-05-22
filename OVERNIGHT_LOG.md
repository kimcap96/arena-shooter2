# 🌙 야간 작업 로그 (2026-05-19)

> 사용자가 잠든 동안 Phase 1-5 로드맵 + 4가지 추가 요청을 진행한 결과 요약.
> 다음 세션에서 우선 확인할 항목과 미해결 사항을 정리해 둡니다.

---

## ✅ 완료 사항

### 가. 게임플레이 폴리시 (요청 사항)

| # | 항목 | 결과 |
|---|---|---|
| 1 | 레벨 / EXP 시스템 | [src/progress.js](src/progress.js) — 매치 종료 시 자동 지급. 로비 좌상단에 LV+XP 바 표시. 매치 결과 화면에 "+XX XP" 배너 |
| 2 | Hit 효과 (팀 색깔과 무관) | [client.js drawPlayers](public/client.js) — 빨간 플래시 제거, **흰색 강한 플래시 + 노란 외곽 + 1.18배 팝 스케일 + 노란 임팩트 링** + 본인 피격 시 화면 빨간 비네트 |
| 3 | 맵 3개 + 선택 | [config/maps.js](config/maps.js) — ARENA / FORTRESS / PLAINS. 싱글은 선택, 빠른매치는 랜덤 |
| 4 | Play Store / 광고 / IAP | 코드 스텁 + 4개 종합 가이드 문서 (아래 참조) |

### 나. Phase 1 (계정 / 인증)

- `bcryptjs` + `jsonwebtoken` 추가 → `npm install` 필요
- [src/db.js](src/db.js) — JSON 파일 기반 DB (운영은 Postgres 로 마이그레이션, [docs/PHASE_5_DEPLOY.md](docs/PHASE_5_DEPLOY.md) 참고)
- [src/auth.js](src/auth.js) — 회원가입 / 로그인 / JWT 7일 만료
- 가입 보너스: 500 골드 + 레벨 1
- 익명 플레이도 가능 (진행도 저장 안 됨)
- WS 핸드셰이크에 token 포함하면 서버가 accountId 를 player 에 attach

### 다. Phase 2-3 (실시간 전투 / 게임 루프)

이전 단계에서 완료된 기능들이 새 맵 시스템과 호환되도록 리팩토링:
- 모든 맵 관련 글로벌(MAP, MAP_W, REACHABLE, ROOMS) 제거
- 룸별 캐시 (`getMapState(mapId)`) 도입 → 룸마다 다른 맵 동시 실행 가능
- 플레이어 스폰은 룸 백레퍼런스로 처리

### 라. Phase 4 (상점 / 인벤토리 / 재화)

- [config/items.js](config/items.js) — 8종 아이템 카탈로그 (스킨 3, 무기도장 3, 소비 2, IAP 캐시 3)
- [src/shop.js](src/shop.js) — 구매 / 광고 보상 / IAP 충전 라우트
- 모든 wallet 변경은 `data/ledger.json` 에 append-only 원장 기록 → 감사 가능
- 광고 시청: 1시간 쿨다운 + 100 골드 (데모 모드는 5초 영상 시뮬레이션)
- IAP 캐시 패키지 3종 (100 / 550 / 1200 캐시) — 실제 출시 시 [docs/PLAY_BILLING.md](docs/PLAY_BILLING.md) 의 검증 코드로 교체

### 마. Phase 5 (배포 / 운영)

문서로 정리 — 코드로는 데모 수준 유지:
- [docs/PHASE_5_DEPLOY.md](docs/PHASE_5_DEPLOY.md) — JSON→Postgres 마이그레이션, EC2/ECS 인프라, 모니터링, 부하 테스트, 한국 시장 추가 절차

### 바. 모바일 / Play Store 문서

| 문서 | 다루는 내용 |
|---|---|
| [docs/MOBILE_PLAYSTORE.md](docs/MOBILE_PLAYSTORE.md) | TWA vs Capacitor vs Native 비교 / 터치 UI 설계 / 화면비 대응 / Play Console 셋업 / 등급분류 / 일정 (~6주) |
| [docs/PLAY_BILLING.md](docs/PLAY_BILLING.md) | Service Account 셋업 / 서버 측 검증 코드 / SKU 등록 / 환불 처리 / 가격 책정 |
| [docs/ADS_INTEGRATION.md](docs/ADS_INTEGRATION.md) | AdMob 셋업 / 클라이언트 통합 / SSV 서명 검증 / 정책 함정 |
| [docs/PHASE_1_AUTH.md](docs/PHASE_1_AUTH.md) | 인증 구현 요약 / 운영 강화 체크리스트 |
| [docs/PHASE_4_META.md](docs/PHASE_4_META.md) | 데이터 모델 / 락/멱등성 / XP 공식 / 한국 시장 함정 |

---

## 🚀 실행 방법 (자고 일어나서)

```powershell
cd c:\CIC\PRJ\Web_Game\LMS
npm install        # ← bcryptjs / jsonwebtoken 추가됐으므로 필수
npm start
```

브라우저 → http://localhost:3000

### 첫 사용 흐름

1. 로비 → **로그인 / 회원가입** → 아무 ID/비번 가입 (가입 시 500 골드)
2. 로비 좌상단에 **LV 1 / 0 XP** 표시됨
3. **🛒 상점** 들어가서:
   - 광고 시청 → 5초 후 +100 골드
   - 스킨 구매 → 인벤토리에 추가
   - 💎 캐시 충전 → 데모 모드 즉시 지급
4. **싱글 (4v4 vs BOT)** → 맵 선택 화면 → ARENA/FORTRESS/PLAINS 중 택 1 → 무기 선택 → 게임 시작
5. **⚡ 빠른매치** → 맵 선택 스킵, 서버가 랜덤 맵 할당 + 열려있는 방 우선 매칭
6. 매치 종료 (3분) → 결과 화면에 **+XX XP** 배너 → 로비로 돌아가면 레벨/XP 바 갱신

---

## ⚠️ 알려진 제한 (다음 세션에서 결정 필요)

### 1. `npm install` 안 하면 동작 실패
새 의존성 (`bcryptjs`, `jsonwebtoken`) 가 추가되어 반드시 설치 필요.
미설치 시 `/api/auth/*`, `/api/shop/*`, `/api/progress/*` 가 404 로 응답 (서버는 그래도 게임은 동작 — try/catch 로 보호함).

### 2. JSON DB → Postgres 마이그레이션 미구현
스키마와 마이그레이션 스크립트 *설계* 는 PHASE_5_DEPLOY.md 에 있지만 **코드로 작성하지 않음**.
현재 `data/*.json` 파일 기반은 멀티 노드 환경에서 작동 안 함.
**언제 마이그레이션할지** 결정 필요.

### 3. 캐릭터 스킨 / 무기 도장 *시각 적용* 미구현
상점에서 구매는 되지만, 인벤토리에 저장만 되고 실제 캐릭터 외형에는 반영 안 됨.
"장착(equipment)" 시스템이 별도 필요 — Phase 4 후속 작업으로 분리.

### 4. 모바일 빌드 미진행
Capacitor 통합은 별도 작업 (예상 2주). 결정 필요:
- 모바일 우선 진행하시겠습니까?
- 아니면 웹 배포 (Phase 5) 먼저?

### 5. IAP / 광고 — 실제 통합 보류
현재는 데모 스텁 (즉시 지급). 실제 Play Billing / AdMob 통합은:
- Play Console 계정 ($25)
- Service Account JSON 키
- AdMob 광고 단위 등록
…이 선행되어야 코드 적용 가능. 결정 필요:
- 출시 일정?
- 검증 로직을 미리 추가해둘까요? (production 모드 분기로 같이 살아있게)

### 6. 운영 보안 강화 미적용
PHASE_1_AUTH.md 의 체크리스트:
- Rate limiting (express-rate-limit)
- Refresh token rotation
- 비밀번호 복잡도 강화 (현재 4자)
- 이메일 인증
- 2FA
…은 출시 직전 일괄 적용 예정.

### 7. 부하 테스트 코드 미작성
PHASE_5_DEPLOY.md 의 headless bot client (`scripts/loadtest.js`) 미작성.
실제 출시 전 작성 필요.

---

## 📂 새로 생긴 파일 목록

```
LMS/
├── OVERNIGHT_LOG.md             ← 이 파일
├── package.json                 ← bcryptjs/jsonwebtoken 추가
├── config/
│   ├── maps.js                  ← 새 (3 maps)
│   └── items.js                 ← 새 (shop catalog)
├── src/                         ← 새 디렉토리
│   ├── db.js                    ← JSON DB 헬퍼
│   ├── auth.js                  ← /api/auth/*
│   ├── shop.js                  ← /api/shop/* (구매/광고/IAP)
│   └── progress.js              ← /api/progress/*, grantMatchXp
└── docs/                        ← 새 디렉토리
    ├── PHASE_1_AUTH.md
    ├── PHASE_4_META.md
    ├── PHASE_5_DEPLOY.md
    ├── MOBILE_PLAYSTORE.md
    ├── PLAY_BILLING.md
    └── ADS_INTEGRATION.md
```

`data/` 디렉토리는 서버 첫 실행 시 자동 생성 (회원가입 등 발생 시).

---

## 💬 다음 세션에서 결정해야 할 항목 정리

1. **JSON → Postgres 마이그레이션 언제?** (단일 노드면 보류 가능)
2. **모바일 출시 먼저? 웹 배포 먼저?** 둘 다라면 일정/우선순위
3. **스킨 시각 적용 (장착 시스템)** — Phase 4 후속으로 진행할까?
4. **IAP/광고 실 통합** — 출시 일정 정해지면 본 작업 진행
5. **운영 보안 강화** — 출시 직전 일괄 적용 시점 결정
6. **부하 테스트** — Phase 5 실제 진행 시 작성
7. **현재 데모의 밸런스** — 4v4 CTF 가 3분 너무 짧지 않은지, XP 곡선이 너무 빠르거나 느린지 플레이 후 피드백 필요

위 7가지 중 어떤 것부터 진행할지 알려주시면 그 방향으로 작업 이어가겠습니다.
