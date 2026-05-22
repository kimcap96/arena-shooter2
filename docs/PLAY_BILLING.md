# 인앱결제 (Google Play Billing) 통합 가이드

## 1. 결제 흐름 한눈에 보기

```
┌─────────┐   ① launchPurchaseFlow(sku)   ┌──────────────┐
│ Android │ ─────────────────────────────▶ │ Google Play  │
│  App    │                                │   Billing    │
│ (Cap.)  │ ◀────── purchaseToken ──────── │              │
└────┬────┘                                └──────┬───────┘
     │ ② POST /api/shop/iap/purchase             │
     │   { sku, purchaseToken }                   │
     ▼                                            │
┌──────────────┐ ③ verify with Google API ─────▶ │
│ Our Server   │ ◀──── valid + product info ──── │
│              │ ④ credit cash + ledger          │
│              │ ⑤ purchases.products.consume() ▶│
└──────────────┘                                  │
```

핵심: **결제 검증은 100% 서버에서**. 클라이언트가 "결제했어요" 라고 보내는 것만으로 절대 지급하면 안 됩니다.

## 2. 서버 측 구현

### 2.1 Service Account 준비

1. Google Play Console → 설정 → API 액세스 → 새 서비스 어카운트 만들기
2. 권한: "재무 데이터 보기 + 주문 관리"
3. JSON 키 다운로드 → `data/google-sa.json` (절대 git 커밋 금지)

### 2.2 의존성 추가

```bash
npm install googleapis
```

### 2.3 검증 모듈 (`src/iap-verify.js`, 운영용 예시)

```js
const { google } = require('googleapis');
const path = require('path');

const auth = new google.auth.GoogleAuth({
  keyFile: path.join(__dirname, '..', 'data', 'google-sa.json'),
  scopes: ['https://www.googleapis.com/auth/androidpublisher'],
});

const androidPub = google.androidpublisher({ version: 'v3', auth });
const PACKAGE_NAME = process.env.ANDROID_PACKAGE || 'com.example.arena';

async function verifyProduct(sku, purchaseToken) {
  const r = await androidPub.purchases.products.get({
    packageName: PACKAGE_NAME,
    productId:   sku,
    token:       purchaseToken,
  });
  // r.data.purchaseState: 0=Purchased, 1=Cancelled, 2=Pending
  // r.data.consumptionState: 0=Yet, 1=Consumed
  // r.data.orderId: unique transaction id (use for idempotency!)
  return r.data;
}

async function consume(sku, purchaseToken) {
  await androidPub.purchases.products.consume({
    packageName: PACKAGE_NAME,
    productId:   sku,
    token:       purchaseToken,
  });
}

module.exports = { verifyProduct, consume };
```

### 2.4 `src/shop.js` 업데이트 (운영용)

```js
const { verifyProduct, consume } = require('./iap-verify');

router.post('/iap/purchase', authMiddleware, async (req, res) => {
  const { sku, purchaseToken } = req.body || {};
  if (!sku || !purchaseToken) return res.status(400).json({ error: 'bad_request' });

  // 1) 검증
  let data;
  try { data = await verifyProduct(sku, purchaseToken); }
  catch (e) { return res.status(400).json({ error: 'verify_failed', detail: e.message }); }

  if (data.purchaseState !== 0) {
    return res.status(400).json({ error: 'not_purchased', state: data.purchaseState });
  }

  // 2) 멱등성 — orderId 기반 중복 처리 방지
  const orderId = data.orderId;
  const ledger = db.read('ledger', []);
  if (ledger.some(l => l.refId === orderId)) {
    return res.json({ ok: true, alreadyProcessed: true });
  }

  // 3) 지급
  const item = ITEMS.find(i => i.iapSku === sku);
  const wallet = getWallet(req.user.id);
  wallet.cash += item.grantsCash;
  setWallet(req.user.id, wallet);
  appendLedger({
    accountId: req.user.id,
    currency: 'CASH', amount: item.grantsCash, balanceAfter: wallet.cash,
    reason: 'IAP_PURCHASE', refId: orderId, sku, purchaseToken,
  });

  // 4) Consume — 소비형 상품은 반드시 consume 호출해야 재구매 가능
  try { await consume(sku, purchaseToken); }
  catch (e) { console.error('[iap] consume failed:', e.message); }

  res.json({ ok: true, granted: item.grantsCash, wallet });
});
```

## 3. 클라이언트 (Capacitor) 측

### 3.1 플러그인 설치
```bash
npm install @capacitor-community/in-app-purchases
npx cap sync
```

### 3.2 SKU 등록
Play Console → 모든 앱 → 모네타이즈 → 인앱 상품:
| SKU | 종류 | 가격 |
|---|---|---|
| `cash_100`  | 소비형 | ₩1,200 |
| `cash_500`  | 소비형 | ₩5,500 |
| `cash_1000` | 소비형 | ₩11,000 |

**중요**: SKU 이름은 `config/items.js` 의 `iapSku` 와 일치해야 함.

### 3.3 결제 호출 (TypeScript)
```ts
import { InAppPurchases } from '@capacitor-community/in-app-purchases';

async function buyCash(sku: string) {
  await InAppPurchases.connect();
  const result = await InAppPurchases.purchase({ productId: sku });
  // result.purchaseToken — Play 발급 토큰
  const r = await fetch('/api/shop/iap/purchase', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sku, purchaseToken: result.purchaseToken }),
  });
  if (!r.ok) {
    // 서버 검증 실패 — Play 결제는 됐지만 우리 서버에서 지급 못함
    // 재시도 큐에 넣어야 함 (앱 재시작 시 자동 재시도)
    queueForRetry(sku, result.purchaseToken);
  }
}
```

## 4. 환불 / 취소 처리

Google Developer API 의 **Real-time Developer Notifications** 를 구독:
1. Cloud Pub/Sub 토픽 생성
2. Play Console → 모네타이즈 → 모네타이즈 설정 → RTDN 구독
3. 백엔드 webhook 받기 — `subscriptionNotification.notificationType` 또는 `voidedPurchaseNotification` 처리
4. 환불 시 자동으로 사용자 캐시 차감 (ledger 음수 항목)

```js
router.post('/iap/webhook', verifyPubSubSignature, async (req, res) => {
  const data = JSON.parse(Buffer.from(req.body.message.data, 'base64').toString());
  if (data.voidedPurchaseNotification) {
    const { orderId } = data.voidedPurchaseNotification;
    // 1) Find ledger row, get accountId, sku
    // 2) Add reversing ledger entry
    // 3) Deduct cash; if can't (already spent), mark account negative balance
    //    and recover from next earnings
  }
  res.sendStatus(200);
});
```

## 5. 가격 책정 팁

| 패키지 | 한국 권장가 | 캐시량 | 단가 |
|---|---|---|---|
| 소액 | ₩1,200  | 100  | 12원/cash |
| 표준 | ₩5,500  | 550  | 10원/cash (10% 보너스) |
| 대량 | ₩11,000 | 1200 | 9.2원/cash (20% 보너스) |
| 메가 | ₩22,000 | 2500 | 8.8원/cash (25% 보너스) |
| 한정판 스킨 | ₩3,300 | - | 1회 구매 |

Google 수수료: 첫 USD $1M/연 매출 15%, 초과분 30%. (구독은 첫 해 30% 둘째 해부터 15%)

## 6. 어린이 보호 (한국 게임법)

- 청소년 가입 시 보호자 동의 필요 (모바일은 본인인증 의무는 아님)
- 결제 한도: 청소년 월 7만원 (시행령 기준)
- 확률형 아이템 정보 공개 의무화 (2024.03~)

## 7. 운영 체크리스트

- [ ] 서비스 어카운트 JSON 시크릿 관리자에 보관
- [ ] orderId 기반 idempotency 키 유지
- [ ] consume() 실패 시 재시도 큐
- [ ] RTDN webhook 구독 + 서명 검증
- [ ] 환불 자동화
- [ ] 결제 로그 별도 보존 (3년)
- [ ] 부정 거래 모니터링 (1초 내 다중 구매)
