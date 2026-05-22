# 광고 시청 리워드 통합 가이드

## 1. 흐름

```
┌─────────┐                ┌─────────┐
│ Player  │ click "광고"   │ Capacitor│
│         │ ─────────────▶ │ AdMob    │
│         │                │ Plugin   │
│         │ ◀─ 30초 영상 ─ │          │
│         │                └────┬─────┘
│         │ ② onAdReward(token) │
│         │ ◀──────────────────┘
│         │ ③ POST /api/shop/ads/reward
│         │ ────────────────────────────▶ Server
│         │                              │
│         │                              ▼
│         │       AdMob SSV callback ──▶ Server verifies
│         │ ◀─── 100 gold ──────────── credits user
└─────────┘
```

핵심: **서버 측 검증 (SSV)** 으로 클라이언트 위변조 차단.

## 2. AdMob 셋업

### 2.1 계정 생성
- [Google AdMob](https://admob.google.com) 가입
- 앱 등록 → App ID 발급 (예: `ca-app-pub-1234567890~1234567890`)
- 광고 단위 생성 → **리워드 광고** 단위 ID

### 2.2 단가 (Rewarded Video, 2024 기준)
- 한국 eCPM 평균: $8~$15
- 일일 광고 시청 1회 제한 시 사용자 1인당 ~$0.012/일 수익
- 보상 100골드 시 적정 (인앱 1캐시 = 12원 ≈ 1골드 → 8원 가치 / 광고 단가와 일치)

## 3. 클라이언트 (Capacitor)

```bash
npm install @capacitor-community/admob
npx cap sync
```

`AndroidManifest.xml`:
```xml
<application>
  <meta-data
    android:name="com.google.android.gms.ads.APPLICATION_ID"
    android:value="ca-app-pub-1234567890~1234567890"/>
</application>
```

런타임 코드:
```ts
import { AdMob, AdMobRewardItem } from '@capacitor-community/admob';

await AdMob.initialize({ requestTrackingAuthorization: true });

async function watchRewardedAd(): Promise<boolean> {
  try {
    await AdMob.prepareRewardVideoAd({
      adId: 'ca-app-pub-...rewarded-unit',
      ssvUserId: currentUser.id,                // 서버가 인식할 사용자 ID
      ssvCustomData: JSON.stringify({ accountId: currentUser.id }),
    });
    return await new Promise((resolve) => {
      AdMob.addListener('onRewardedVideoAdReward', (reward: AdMobRewardItem) => {
        resolve(true);
        // 클라이언트는 별도 API 호출하지 않음 — SSV 가 처리
      });
      AdMob.addListener('onRewardedVideoAdFailedToShow', () => resolve(false));
      AdMob.showRewardVideoAd();
    });
  } catch (e) { console.error(e); return false; }
}
```

## 4. 서버 측 — SSV (Server-Side Verification)

### 4.1 콜백 엔드포인트

AdMob 콘솔 → 앱 → SSV → 서버 URL 등록:
```
https://api.arena-shooter.com/api/ads/ssv-callback
```

### 4.2 SSV 검증 코드 (`src/ads-ssv.js`)

AdMob 은 매 보상 발생 시 GET 으로 콜백:
```
?ad_network=...&ad_unit=...&reward_amount=1&reward_item=gold
 &timestamp=1709...&transaction_id=abc-123
 &user_id=42&custom_data=...
 &signature=...&key_id=...
```

서명 검증 흐름:
1. AdMob 의 공개키 목록 fetch (https://www.gstatic.com/admob/reward/verifier-keys.json)
2. `key_id` 로 해당 공개키 선택
3. `signature` 와 `key_id` 를 query 에서 제외한 raw query string 을 ECDSA-SHA256 으로 검증
4. 검증 통과 시 `user_id` 와 `transaction_id` 로 지급 (idempotent)

```js
const express = require('express');
const crypto = require('crypto');
const fetch = require('node-fetch');
const db = require('./db');

const router = express.Router();
let _keysCache = null, _keysAt = 0;

async function getKeys() {
  if (_keysCache && Date.now() - _keysAt < 3600000) return _keysCache;
  const r = await fetch('https://www.gstatic.com/admob/reward/verifier-keys.json');
  _keysCache = await r.json();
  _keysAt = Date.now();
  return _keysCache;
}

router.get('/ssv-callback', async (req, res) => {
  const { signature, key_id, ...rest } = req.query;
  if (!signature || !key_id) return res.status(400).end();

  // 1) Build raw query in the order received (exclude signature & key_id)
  const url = new URL(req.originalUrl, 'http://x');
  const params = [];
  for (const [k, v] of url.searchParams) {
    if (k !== 'signature' && k !== 'key_id') params.push(`${k}=${v}`);
  }
  const raw = params.join('&');

  // 2) Fetch matching public key
  const keys = await getKeys();
  const key = keys.keys.find(k => String(k.keyId) === String(key_id));
  if (!key) return res.status(400).end();

  // 3) Verify ECDSA-SHA256 signature (base64url decoded)
  const pubKey = crypto.createPublicKey({ key: key.pem, format: 'pem' });
  const sigBuf = Buffer.from(signature.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const ok = crypto.verify('SHA256', Buffer.from(raw), {
    key: pubKey, dsaEncoding: 'ieee-p1363',
  }, sigBuf);
  if (!ok) return res.status(401).end();

  // 4) Idempotent grant
  const userId = parseInt(req.query.user_id, 10);
  const txnId = req.query.transaction_id;
  const ledger = db.read('ledger', []);
  if (ledger.some(l => l.refId === txnId)) return res.sendStatus(200);

  const wallets = db.read('wallets', {});
  const wallet = wallets[userId] || { gold: 0, cash: 0 };
  wallet.gold += 100; // reward
  wallets[userId] = wallet;
  db.write('wallets', wallets);
  ledger.push({
    accountId: userId, currency: 'GOLD', amount: 100, balanceAfter: wallet.gold,
    reason: 'AD_REWARD_SSV', refId: txnId, at: Date.now(),
  });
  db.write('ledger', ledger);
  res.sendStatus(200);
});

module.exports = { router };
```

## 5. 광고 정책 / UX 함정

- **빈도 제한**: 광고 너무 자주 띄우면 사용자 이탈. 권장: **시간당 1회**, **하루 5회 상한**
- **광고 차단 사용자**: 광고 ID 차단 시 fallback 메시지 ("광고를 시청할 수 없습니다")
- **GDPR / CCPA**: 추적 동의 UI 필수 — `AdMob.requestTrackingAuthorization()` 호출 후 진행
- **어린이용 앱**: 한국에서는 12세 미만 게임에 광고 표시 시 별도 규제 (개인화 광고 금지)
- **광고 정책**: 폭력적 게임 콘텐츠와 함께 광고 호출 시 차단될 수 있음 — 광고 호출 시 NSFW 콘텐츠 표시 안 되도록

## 6. 광고 외 부가 수익화

- **배너 광고**: 로비 화면 하단. eCPM 낮지만(약 $0.5~$2) 노출 많아 합산 가능
- **인터스티셜**: 매치 종료 후 결과 화면 진입 전. eCPM $3~$8
- **오퍼월**: "광고 시청 + 앱 설치 + 게임 플레이" 같은 보상형 오퍼 (특정 SDK 필요)

## 7. 운영 체크리스트

- [ ] SSV 콜백 URL HTTPS 필수 (HTTP 거부됨)
- [ ] 공개키 캐싱 + 1시간 갱신
- [ ] transaction_id idempotency 무한 유지 (1년 이상)
- [ ] 보상 한도 (시간/일/주) 서버에서 강제
- [ ] 광고 SDK 업데이트 (보안 패치 빠르게)
- [ ] AdMob 정책 위반 시 즉시 대응 (계정 정지 위험)
