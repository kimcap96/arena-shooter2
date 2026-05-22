# Phase 1 — 계정 & 인증

## 구현된 것 (현 데모)

| 항목 | 위치 | 상태 |
|---|---|---|
| 회원가입 `/api/auth/register` | [src/auth.js](../src/auth.js) | ✅ |
| 로그인 `/api/auth/login` | src/auth.js | ✅ |
| 현재 사용자 `/api/auth/me` | src/auth.js | ✅ |
| JWT 7일 만료 | src/auth.js | ✅ |
| bcrypt cost 10 | src/auth.js | ✅ |
| WS 핸드셰이크 JWT 검증 | server.js (join 메시지의 token) | ✅ |
| 가입 보너스 500 골드 | src/auth.js + src/db.js | ✅ |
| 익명 플레이 허용 (token 생략 가능) | server.js | ✅ |

## 데이터 저장

현재 `data/users.json`:
```json
{
  "nextId": 3,
  "users": [
    { "id": 1, "username": "alice", "passwordHash": "$2a$10$...", "createdAt": 1750000000000 }
  ]
}
```

운영 마이그레이션 → PostgreSQL:
```sql
CREATE TABLE accounts (
  account_id     BIGSERIAL PRIMARY KEY,
  email          VARCHAR(255) UNIQUE,
  username       VARCHAR(20) UNIQUE NOT NULL,
  password_hash  VARCHAR(255) NOT NULL,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  last_login_at  TIMESTAMPTZ,
  status         SMALLINT DEFAULT 0,
  ban_until      TIMESTAMPTZ
);
CREATE INDEX idx_accounts_username ON accounts(LOWER(username));
```

## 보안 강화 (운영 전 적용)

- [ ] **Rate limiting**: `express-rate-limit`, `/api/auth/login` 5회/분/IP
- [ ] **Refresh token rotation**: 현재는 단일 JWT — 7d 만료 후 재로그인 필요. RT 도입 시 액세스 토큰은 15분, 리프레시 7일.
- [ ] **Password complexity**: 현재 4자 최소 — 8자 + 영문/숫자 혼합 필수
- [ ] **이메일 인증**: 가입 후 인증 메일 (SendGrid)
- [ ] **계정 잠금**: 5회 연속 실패 시 5분 잠금
- [ ] **세션 무효화**: 비밀번호 변경 시 모든 JWT 거부 (account 테이블에 `password_version`)
- [ ] **2FA**: TOTP (Google Authenticator) 선택사항
- [ ] **JWT_SECRET 회전**: 운영은 환경변수, 정기 회전

## 클라이언트 흐름

1. 페이지 로드 → `localStorage` 에서 `arena_token` 확인
2. 있으면 `GET /api/auth/me` 로 검증 → 성공 시 로비에 닉네임 표시
3. 실패 → 토큰 삭제, 비로그인 상태
4. 로그인/회원가입 → 토큰 받아 `localStorage` 저장
5. 게임 입장 시 WS 핸드셰이크에 `token` 포함 → 서버가 `accountId` 를 player 에 attach
6. 매치 종료 시 서버가 `accountId` 기준으로 progress.json 업데이트

## 익명 플레이

토큰 없이도 게임 가능. 단:
- 레벨/XP 기록 안 됨
- 골드/캐시/스킨 없음
- 통계 영구 보존 안 됨

이는 사용자 진입장벽 최소화를 위한 의도된 디자인. "회원가입하면 500골드"가 첫 진입의 동기부여.
