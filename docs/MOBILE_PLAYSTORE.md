# 모바일 / Google Play Store 출시 가이드

> 핵심 질문 답변:
> **새로 개발해야 하나?**
> → **아니오.** 현재 웹 빌드(Phaser/Canvas + WS) 를 그대로 Android 앱으로 포장할 수 있습니다. 단, **터치 컨트롤 UI 와 모바일 화면 비율 대응**, **Play Billing/AdMob 연동**은 추가로 필요합니다.

---

## 1. 포장 방식 — 3가지 선택지

| 방식 | 요약 | 코드 변경 | 추천도 |
|---|---|---|---|
| **TWA (Trusted Web Activity)** | Chrome Custom Tab 으로 웹을 풀스크린 표시. 사실상 PWA 의 앱 wrapper. | 거의 없음 — manifest.json + service worker | ★★★★★ (출시 검증용 빠름) |
| **Capacitor / Cordova** | 웹뷰 + 네이티브 플러그인 브리지. AdMob/Billing 플러그인 가능. | 적음 — 빌드 설정만 | ★★★★ (수익화 필요 시) |
| **Native rewrite (Kotlin/Unity)** | 게임 로직 전체 재작성 | 매우 큼 | ★ (현 시점 비추) |

### 1.1 TWA 한계
- Google Play Billing **불가능** (TWA는 외부 결제로 간주)
- AdMob 위 두 가지 가능하지만 까다로움
- **결론**: 출시는 가능, 하지만 수익화는 어려움

### 1.2 Capacitor (권장)
- 웹 코드 100% 재사용
- `@capacitor-community/admob` 으로 AdMob 통합
- `@capacitor-community/in-app-purchases` 또는 RevenueCat 으로 Billing
- **출시 + 수익화 양립**

---

## 2. Capacitor 적용 절차 (요약)

### 2.1 셋업
```bash
npm install @capacitor/core @capacitor/cli
npx cap init "Arena Shooter" "com.example.arena"
npm install @capacitor/android
npx cap add android
```

### 2.2 웹 빌드 디렉토리 지정
`capacitor.config.json`:
```json
{
  "appId": "com.example.arena",
  "appName": "Arena Shooter",
  "webDir": "public",
  "server": {
    "url": "https://your-server.com",
    "cleartext": false
  }
}
```

`server.url` 을 사용하면 클라이언트는 **항상 서버에서 최신 코드를 받아 표시** (앱 업데이트 없이 핫픽스 가능). 다만 Play Store 일부 정책 우려가 있음 — Capacitor 내장 webDir 사용 시 앱 번들에 정적 자산 포함이 안전.

### 2.3 Android 빌드
```bash
npx cap sync android
npx cap open android   # Android Studio 열림
# Android Studio 에서 release APK / AAB 빌드
```

### 2.4 서명 키
```bash
keytool -genkey -v -keystore arena-release-key.keystore \
  -alias arena -keyalg RSA -keysize 2048 -validity 10000
```
키스토어는 분실 시 앱 업데이트 불가 — **2곳 이상 백업 필수**.

---

## 3. 모바일 UI 개조 (반드시 해야 할 부분)

### 3.1 터치 컨트롤
현재 키보드(WASD) + 마우스 사용. 모바일은:
- **가상 조이스틱 (좌하단)**: 이동
- **가상 조이스틱 또는 탭 영역 (우하단)**: 조준 + 자동 사격, 또는 탭하면 사격
- **버튼 UI (우하단)**: SPACE/Q/E/F → 화면 우측에 큰 버튼들
- **TAB 스코어보드**: 상단의 작은 메뉴 아이콘 탭

신규 파일 예: `public/touch.js`
```js
class VirtualJoystick {
  constructor(elementId, side) { /* touch event handlers */ }
  getDirection() { return {x, y}; } // -1..1
}
```
`pointerdown / pointermove / pointerup` 이벤트 — `mousedown` 이 작동하지 않는 모바일 브라우저 대응.

### 3.2 화면 비율
- 현재 800x576 고정 canvas
- 모바일 가로 비율 다양: 16:9, 18:9, 19.5:9, 20:9
- **CSS 로 canvas 를 화면 비율에 맞게 letterbox** (검은 띠) 또는 `transform: scale()` 로 fit
- viewport-fit: cover + safe-area-inset 으로 노치 대응

### 3.3 성능
- Pixel ratio 처리: `canvas.width = clientW * devicePixelRatio`
- 모바일에서 60Hz 유지 위해 effects 단순화 (그라데이션 줄이기, 파티클 수 감소)
- 권장: 30Hz tick 유지, 60Hz 렌더링은 보간

---

## 4. Google Play Console 셋업

### 4.1 계정
- Google Play Console 개발자 계정 $25 일회성
- 한국에서 결제 받으려면 Merchant 계정 별도 등록 (사업자등록증 필요)
- 비사업자 개인은 Adyen 으로 정산 받음 (수수료 차감)

### 4.2 등록 필수 자료
- 앱 아이콘 (512x512)
- 피처 그래픽 (1024x500)
- 스크린샷 폰 7장, 태블릿 7장
- 짧은 설명 80자 / 긴 설명 4000자
- 개인정보처리방침 URL (필수, 공개 URL 필요)
- **콘텐츠 등급 설문지** (IARC) — 폭력 묘사 정도 등 답변
- **데이터 보안 양식** — 어떤 데이터를 어떻게 사용하는지 신고
- 대상 연령 (이 게임은 폭력 묘사로 12+ 또는 17+ 예상)

### 4.3 타겟 API 레벨
2025년 기준 Android 14 (API 34) 이상 타겟 필수. Capacitor 7.x 가 자동 처리.

### 4.4 출시 트랙
1. **내부 테스트** (~100명) — 즉시 가능
2. **비공개 테스트** — Google 검수 1~3일
3. **공개 테스트 / 사전 등록**
4. **프로덕션**

---

## 5. 알아야 할 정책 함정

- **앱 내 결제**: 게임은 Google Play Billing 의무 (외부 결제 안 됨, 단 KR 시장 일부 예외)
- **광고 ID**: Android 12+ 에서 사용자가 광고 ID 차단 가능 — fallback 필요
- **개인정보 동의**: GDPR/CCPA 적용 시 동의 UI 필수
- **앱 번들 (AAB)**: 2021 8월부터 APK 대신 AAB 필수
- **64-bit 라이브러리**: 네이티브 코드 사용 시 ARM64 포함 필수 (Capacitor 자동 처리)

---

## 6. 출시까지 일정 (예상)

| 단계 | 기간 |
|---|---|
| Capacitor 통합 + 터치 UI | 2주 |
| Play Billing + AdMob 통합 | 1주 |
| QA / 디바이스 호환성 (5~10대) | 1주 |
| Console 자료 준비 + 등급분류 | 3일 |
| 내부 테스트 → 검수 → 공개 | 1~2주 |
| **총** | **약 6~7주** |

---

## 7. 함께 보기

- 결제 통합: [PLAY_BILLING.md](PLAY_BILLING.md)
- 광고 통합: [ADS_INTEGRATION.md](ADS_INTEGRATION.md)
- 운영 배포: [PHASE_5_DEPLOY.md](PHASE_5_DEPLOY.md)
