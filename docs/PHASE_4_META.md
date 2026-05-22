# Phase 4 — 상점 / 인벤토리 / 재화 / 진행도

## 1. 데이터 모델

```
accounts
├── id  username  password_hash  created_at
│
wallets (1:1)
├── account_id  gold  cash  updated_at
│
inventories (1:N)
├── account_id  item_id  qty  acquired_at  expires_at
│
wallet_ledger (1:N, append-only)
├── ledger_id  account_id  currency  amount  balance_after
│   reason  ref_id  idempotency_key  created_at
│
progress (1:1)
├── account_id  level  xp  matches_played  total_kills  total_deaths
│
item_master (config, not DB)
└── id  name  category  price_gold  price_cash  unique  stack
```

현재 데모는 JSON 파일로 저장 (`data/wallets.json`, `data/inventories.json` 등). 운영 시 Postgres 로 마이그레이션 — `docs/PHASE_5_DEPLOY.md` 참고.

## 2. API 요약

| 메서드 | 경로 | 설명 | 인증 |
|---|---|---|---|
| GET  | `/api/shop`              | 아이템 목록 | ❌ |
| GET  | `/api/shop/wallet`       | 내 지갑 | ✅ |
| GET  | `/api/shop/inventory`    | 내 인벤토리 | ✅ |
| POST | `/api/shop/purchase`     | 골드/캐시로 아이템 구매 | ✅ |
| POST | `/api/shop/ads/reward`   | 광고 시청 보상 (1시간 쿨다운) | ✅ |
| POST | `/api/shop/iap/purchase` | Play Billing 캐시 충전 | ✅ |
| GET  | `/api/progress/me`       | 내 레벨/XP | ✅ |

## 3. 재화 (Currency)

| 종류 | 획득 | 사용처 |
|---|---|---|
| **GOLD** (소프트) | 매치 보상, 광고 시청, 신규가입 보너스 500 | 일반 스킨, 무기 도장 |
| **CASH** (하드) | Google Play Billing 충전 | 한정판 스킨, XP 부스트 |

## 4. 안전 장치

### 4.1 비관적 락 (Pessimistic Lock)
운영 Postgres 적용 시:
```sql
BEGIN;
  SELECT gold FROM wallets WHERE account_id = $1 FOR UPDATE;  -- 락 획득
  -- ... 검증 ...
  UPDATE wallets SET gold = gold - $2 WHERE account_id = $1 AND gold >= $2;
  -- DB 레벨 이중 검증 (gold >= $2)
  INSERT INTO wallet_ledger (account_id, currency, amount, ...) VALUES (...);
COMMIT;
```

### 4.2 멱등성 (Idempotency)
매치 보상 / IAP 처리에 `idempotency_key` 또는 `ref_id` UNIQUE 제약 사용:
```sql
ALTER TABLE wallet_ledger ADD CONSTRAINT uniq_ref UNIQUE (reason, ref_id);
-- 같은 매치ID로 두 번 INSERT 시 UNIQUE violation → rollback
```

### 4.3 원장(Ledger) 감사
**모든** 재화 변경은 `wallet_ledger` 에 1줄 → `UPDATE` / `DELETE` 절대 금지.
일일 배치로 `wallets.gold` vs `SUM(ledger.amount)` 비교 → 불일치 즉시 알람.

## 5. XP / 레벨 (Phase 4 일부로 포함)

레벨 N → N+1 필요 XP = `N × 100`
| 레벨 | 누적 XP |
|---|---|
| 1 → 2 | 100 |
| 2 → 3 | +200 (총 300) |
| 5 → 6 | +500 (총 1500) |
| 10 → 11 | +1000 (총 5500) |

지급 (매치 종료 시):
- 킬당 +25, 사망당 +5
- 매치 참여 +50, 승리 +200 (패배 +50)
- 깃발 보유 1초당 +1

균형 가이드:
- 평균 매치 (3분, 3킬 1사망, 30초 보유, 패배): 25×3 + 5×1 + 30 + 50 + 50 = 210 XP
- 즉, 평균 1매치 = 약 2 레벨 진행 (초기)

## 6. 새 아이템 추가 워크플로

1. `config/items.js` 에 항목 추가
2. (선택) 아이콘 / 스킨 시각 효과는 클라이언트 코드에 추가
3. IAP 라면 Google Play Console 에 SKU 등록 + `iapSku` 일치
4. 서버 재시작 → 즉시 상점에 표시

## 7. 추후 확장 아이디어

- **장착 (equipment)**: 보유 스킨을 실제로 캐릭터에 적용
- **트레이드 / 마켓**: 사용자 간 아이템 거래 (수수료)
- **시즌 패스**: 30일 단위 진행 트랙, 무료/유료 트랙
- **데일리 미션**: "3승" / "10킬" → 골드 보상
- **친구 / 클랜**: 친구 추가 + 클랜 단위 매칭
- **랭크 매치**: ELO / TrueSkill 기반 매칭

## 8. 한국 시장 함정

- **확률형 아이템**: 가챠 박스 / 랜덤 박스 → 2024.03 부터 확률 공개 의무
- **청소년 결제 한도**: 만 18세 미만 월 70,000원 (보호자 동의 별도)
- **환불 보장**: 콘텐츠 사용 전 7일 내 무조건 환불
- **약관 변경 고지**: 30일 전 공지 의무
