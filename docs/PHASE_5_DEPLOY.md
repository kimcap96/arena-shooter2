# Phase 5 — 배포 / 운영

## 0. 현재 데모와 운영 빌드의 차이

| 항목 | 현재(로컬 데모) | 운영 빌드(이 문서 적용 후) |
|---|---|---|
| DB | `data/*.json` 파일 | **PostgreSQL** (RDS Multi-AZ) |
| 캐시 / 세션 | 없음 (메모리) | **Redis (ElastiCache)** |
| 정적 호스팅 | Node 서버가 serve | **S3 + CloudFront** (or Cloudflare Pages) |
| 게임 서버 | 1프로세스, 로컬 | **EC2(Low-Latency) + 지역별 배포** |
| API 서버 | 같은 프로세스 | **ECS Fargate + ALB + Auto-Scaling** |
| TLS | 없음 (ws://) | Let's Encrypt 또는 ACM (wss://) |
| 모니터링 | 콘솔 | Prometheus + Grafana, Sentry |
| 로깅 | stdout | CloudWatch / ELK |
| 부하 테스트 | 안 함 | k6 / Artillery + Headless Bot |

## 1. 인프라 다이어그램 (목표)

```
                  ┌───────────────┐
                  │ CloudFront    │  (HTTPS 클라이언트 정적)
                  │ + S3          │
                  └──────┬────────┘
                         │
   wss / https           ▼
   ┌──────────────────────────────────────────┐
   │  ALB (TLS termination, sticky session)   │
   └──────────┬───────────────────┬──────────┘
              │ /api/*            │ /ws (Upgrade)
              ▼                   ▼
       ┌─────────────┐     ┌──────────────────┐
       │ API service │     │ Game Server pool │
       │ (Fargate)   │     │ (EC2 + 지역별)    │
       │ stateless   │     │ stateful per-room │
       └──┬──────┬───┘     └────┬─────────────┘
          │      │              │
          ▼      ▼              ▼
       Postgres Redis      Redis Pub/Sub
       (Multi-AZ)         (방 매칭/이벤트)
```

## 2. 마이그레이션 단계

### 2.1 데이터 — JSON → PostgreSQL

현재 `data/users.json` 등 파일 기반 DB를 사용 중. 운영용 마이그레이션 순서:

1. **Postgres 인스턴스** 프로비저닝 (RDS db.t3.medium 부터 시작)
2. **스키마** 적용 — 이전 답변에서 제시한 `accounts / wallets / wallet_ledger / inventories / item_master / equipments / match_results` 그대로
3. **DB 어댑터** 작성: `src/db.js` 를 두 종류 어댑터로 분기 (`fileDb` / `pgDb`)
   - 환경변수 `DB_DRIVER=pg|file` 로 선택
4. **마이그레이션 스크립트**: `scripts/migrate-json-to-pg.js`
   ```js
   // 의사코드
   const users = require('../data/users.json');
   for (const u of users.users) {
     await pg.query(
       'INSERT INTO accounts(account_id, email, password_hash, nickname, created_at) VALUES($1,$2,$3,$4,to_timestamp($5/1000))',
       [u.id, u.username + '@local', u.passwordHash, u.username, u.createdAt],
     );
   }
   ```
5. **이중 쓰기 기간 (1주)**: 파일 + Postgres 둘 다 쓰기 → 비교 → 파일 쓰기 차단

### 2.2 시크릿 / 환경변수

```
JWT_SECRET=<256-bit random>
DATABASE_URL=postgres://...
REDIS_URL=redis://...
NODE_ENV=production
PORT=3000
GOOGLE_PLAY_SA_KEY=<base64>     # IAP 검증용 서비스 어카운트
ADMOB_SSV_KEY=<verify-public-key>
```

`.env.example` 을 커밋, 실제 `.env` 는 깃 무시. 운영은 AWS Secrets Manager / GCP Secret Manager.

### 2.3 게임 서버 — Stateful 확장

문제: WebSocket 게임 서버는 **상태유지 (stateful)** — 방의 모든 데이터가 한 노드 메모리에 있음. 노드를 늘리려면:

- **방 단위 샤딩**: 한 방의 모든 플레이어는 같은 노드에 라우팅. ALB sticky session 또는 자체 게이트웨이.
- **방 카탈로그**: Redis 에 `room_id → node_id` 매핑. 신규 플레이어가 매칭 시 가장 한가한 노드 선택.
- **Graceful drain**: 노드 종료 시 진행 중인 방은 그대로 두고 신규 입장만 차단.

운영 패턴:
```
1) 신규 매치 요청 → API 서버
2) API 서버가 Redis 로 가장 한가한 게임 노드 조회
3) 노드의 WSS 엔드포인트 + 단기 roomToken 반환
4) 클라가 그 노드로 직접 WSS 연결
```

### 2.4 배포 파이프라인

GitHub Actions 예시:
```yaml
on: push
jobs:
  test:    npm test
  build:
    - docker build -t arena-server .
    - docker push ECR
  deploy-staging:
    - aws ecs update-service --force-new-deployment ...
  deploy-prod:
    needs: [test, build, deploy-staging]
    if: github.ref == 'refs/heads/main'
    - manual approval gate
    - blue/green via ECS or Lambda traffic shift
```

## 3. 모니터링 / 알람

| 지표 | 대시보드 | 알람 임계 |
|---|---|---|
| CCU (동시 접속) | Grafana | 노드당 200 초과 |
| Tick rate | Grafana | 25Hz 미만 (목표 30) |
| RTT p95 | Grafana | 150ms 초과 |
| API 5xx 비율 | Grafana | 1% 초과 5분 |
| Wallet 정합성 | Cron 비교 | 불일치 즉시 PagerDuty |
| 크래시 (Sentry) | Sentry | 분당 5개 초과 |
| DB CPU | CloudWatch | 70% 5분 |

## 4. 부하 테스트

`scripts/loadtest.js` — **Headless Bot Client**:
```js
const WebSocket = require('ws');
for (let i = 0; i < 1000; i++) {
  const ws = new WebSocket('wss://stage-game-1.svc:443');
  ws.on('open', () => ws.send(JSON.stringify({
    type:'join', nickname:'bot'+i, isSingle:false, quickMatch:true,
  })));
  // simulate 30Hz input
  setInterval(() => ws.send(...), 33);
}
```

목표:
- API: 1000 RPS, p95 < 200ms
- Game: 노드당 200 CCU, tick stable 30Hz
- 메모리 leak 없음 (24시간 sustained)

## 5. 보안 점검리스트 (런칭 전)

- [ ] HTTPS/WSS 강제, HSTS 헤더
- [ ] CORS 화이트리스트
- [ ] Rate limiting (Express middleware) — `/api/auth/login` 5회/분, 기타 100회/분
- [ ] CSP 헤더로 XSS 방어
- [ ] JWT 만료 7d, refresh token rotation
- [ ] 비밀번호 bcrypt cost 12 (현재 10)
- [ ] 결제 검증: 100% 서버 측, purchaseToken 1회만 인정
- [ ] WS 메시지 길이 제한 + JSON depth 제한
- [ ] 이상 행위 자동 밴 (Speed Hack, 사격 빈도)

## 6. 한국 서비스 추가 절차

- 게임물관리위원회 등급분류 (인디 게임은 자체등급분류 사업자 통해 가능)
- 개인정보보호법(PIPA) — 만 14세 미만 가입 시 법정대리인 동의
- 위치정보법 — 정밀 위치 수집 안 하므로 해당 없음
- 정통망법 — 본인확인 의무 (월 매출 100억 이상 시)
- 청약철회 / 환불 정책 명시
