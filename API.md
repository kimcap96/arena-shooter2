# Arena Shooter Demo v3 - API Documentation

**Server:** http://localhost:3000  
**Version:** 0.5.0  
**Date:** 2026-05-20

---

## Table of Contents

1. [Authentication](#authentication)
2. [Game Data](#game-data)
3. [Player Progress](#player-progress)
4. [Shop System](#shop-system)
5. [WebSocket Events](#websocket-events)
6. [Error Handling](#error-handling)

---

## Authentication

### POST /api/auth/register

계정 생성 및 로그인

**Request:**
```json
{
  "username": "string (3-16 chars, alphanumeric + underscore)",
  "password": "string (minimum 4 chars)"
}
```

**Response (200 OK):**
```json
{
  "token": "JWT token (expires in 7d)",
  "user": {
    "id": "number",
    "username": "string"
  }
}
```

**Startup Bonus:**
- Gold: 500
- Level: 1
- XP: 0

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 400 | bad_request | Missing/invalid username or password |
| 400 | username_length | Username must be 3-16 characters |
| 400 | password_too_short | Password must be at least 4 characters |
| 400 | username_chars | Username must be alphanumeric + underscore only |
| 409 | username_taken | Username already registered |
| 500 | server_error | Internal error with detail field |

**Example:**
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username":"player1","password":"pass123"}'
```

---

### POST /api/auth/login

기존 계정으로 로그인

**Request:**
```json
{
  "username": "string",
  "password": "string"
}
```

**Response (200 OK):**
```json
{
  "token": "JWT token",
  "user": {
    "id": "number",
    "username": "string"
  }
}
```

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 400 | bad_request | Missing username or password |
| 401 | invalid_credentials | Username or password incorrect |
| 500 | server_error | Internal error |

---

### GET /api/auth/me

현재 인증된 사용자 정보 조회

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
```

**Response (200 OK):**
```json
{
  "user": {
    "id": "number",
    "username": "string"
  }
}
```

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 401 | no_token | Authorization header missing |
| 401 | invalid_token | Token is invalid or expired |

---

## Game Data

### GET /api/characters

게임 내 플레이 가능한 캐릭터 목록

**Response (200 OK):**
```json
{
  "cowboy": {
    "id": "cowboy",
    "name": "카우보이",
    "description": "빠른 속도, 낮은 HP",
    "color": "#d4a574",
    "radius": 10,
    "baseWeapon": "pistol",
    "baseStats": {
      "hpMax": 80,
      "damage": 10,
      "attackSpeed": 1.0,
      "moveSpeed": 1.0
    },
    "animation": {
      "frameWidth": 32,
      "frameHeight": 32,
      "fps": 10
    }
  },
  "commando": { ... },
  "samurai": { ... }
}
```

**Fields:**
- `id`: 캐릭터 고유 ID
- `name`: 표시 이름 (한글)
- `color`: Canvas 렌더링 색상 (hex)
- `radius`: 충돌 반경 (픽셀)
- `baseStats`: 기본 능력치 (AP 미투자 상태)
- `animation`: 애니메이션 프레임 정보

---

### GET /api/weapons

게임 내 무기 목록

**Response (200 OK):**
```json
{
  "pistol": {
    "id": "pistol",
    "name": "권총",
    "damage": 10,
    "fireRate": 0.1,
    "bulletSpeed": 300,
    "range": 800,
    "cost": 0
  },
  "rifle": { ... },
  "shotgun": { ... }
}
```

**Fields:**
- `damage`: 기본 데미지 (AP 미적용)
- `fireRate`: 초당 발사 횟수 (bullets/sec)
- `bulletSpeed`: 총알 속도 (pixels/sec)
- `range`: 최대 사거리 (픽셀)
- `cost`: 구매 비용 (gold)

---

### GET /api/maps

게임 내 맵 목록 및 설정

**Response (200 OK):**
```json
[
  {
    "id": "arena",
    "name": "아레나",
    "description": "원형 경기장",
    "tag": "beginner",
    "width": 1280,
    "height": 960,
    "teamSpawns": {
      "BLUE": { "x": 256, "y": 880 },
      "RED": { "x": 960, "y": 96 }
    },
    "colorTheme": {
      "floor": "#2a3f5f",
      "wall": "#1a2f4f",
      "outline": "#4a5f9f"
    }
  }
]
```

**Fields:**
- `teamSpawns`: 팀별 고정 리스폰 좌표
- `colorTheme`: 맵 색상 테마 (Canvas 렌더링용)

---

### GET /api/shop

상점 아이템 목록

**Response (200 OK):**
```json
{
  "items": [
    {
      "id": "skin_cowboy_red",
      "name": "카우보이 빨강이",
      "category": "skin",
      "character": "cowboy",
      "color": "#ff4444",
      "priceGold": 500,
      "priceCash": null,
      "unique": true
    }
  ]
}
```

**Categories:**
- `skin`: 캐릭터 스킨
- `weapon_skin`: 무기 스킨
- `consumable`: 소모품 (예: 포션)
- `iap_currency`: IAP로만 구매 가능 (이 엔드포인트에서는 구매 불가)

---

## Player Progress

### GET /api/progress/:userId

플레이어 진행 상황 조회

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
```

**URL Parameters:**
- `userId`: 플레이어 ID (자신의 ID만 조회 가능)

**Response (200 OK):**
```json
{
  "level": 1,
  "xp": 0,
  "ap": 0,
  "stats": {
    "hp": 5,
    "damage": 10,
    "attackSpeed": 5,
    "moveSpeed": 8
  },
  "matchesPlayed": 0,
  "totalKills": 0,
  "totalDeaths": 0,
  "equipment": {
    "character": "cowboy",
    "weapon": "pistol",
    "characterSkin": null,
    "weaponSkin": null
  }
}
```

**Fields:**
- `stats`: AP 투자 현황 (0-30 points per stat)
- `ap`: 사용 가능한 AP 개수
- `equipment`: 현재 선택된 캐릭터/무기/스킨

---

### POST /api/progress/invest-ap

AP를 특정 능력치에 투자

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

**Request:**
```json
{
  "stat": "string (hp|damage|attackSpeed|moveSpeed)",
  "points": "number (-30 to +30)"
}
```

**Response (200 OK):**
```json
{
  "ok": true,
  "progress": {
    "ap": 0,
    "stats": {
      "hp": 6,
      "damage": 10,
      "attackSpeed": 5,
      "moveSpeed": 8
    }
  }
}
```

**Stat Scaling:**
- 1 AP point = 1% 증가
- 예: `hp: 5` = `80 * (1 + 0.05) = 84 hp max`

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 400 | invalid_request | Missing stat or points field |
| 400 | points_out_of_range | Points must be 0-30 |
| 400 | insufficient_ap | Not enough AP for this investment |
| 401 | invalid_token | Authorization required |
| 500 | server_error | DB I/O error |

---

### POST /api/progress/set-equipment

캐릭터/무기/스킨 선택

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

**Request:**
```json
{
  "character": "cowboy",
  "weapon": "pistol",
  "characterSkin": null,
  "weaponSkin": null
}
```

**Response (200 OK):**
```json
{
  "ok": true,
  "equipment": {
    "character": "cowboy",
    "weapon": "pistol",
    "characterSkin": null,
    "weaponSkin": null
  }
}
```

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 400 | invalid_request | Missing equipment fields |
| 401 | unauthorized | Not owned (for skins) |
| 500 | server_error | DB error |

---

## Shop System

### POST /api/shop/purchase

Gold 또는 Cash로 아이템 구매

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

**Request:**
```json
{
  "itemId": "string"
}
```

**Response (200 OK):**
```json
{
  "ok": true,
  "wallet": {
    "gold": 1500,
    "cash": 50
  },
  "inventory": [
    {
      "itemId": "skin_cowboy_red",
      "acquiredAt": 1716216000000
    }
  ]
}
```

**Server-Authoritative:**
- 가격은 항상 서버에서 결정 (config/items.js)
- 클라이언트 가격 정보는 무시됨

**Ledger Entry:**
- 모든 구매는 감사 추적을 위해 ledger에 기록됨

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 404 | item_not_found | ItemId doesn't exist |
| 400 | use_iap_purchase_endpoint | IAP 아이템은 별도 엔드포인트 사용 |
| 400 | not_purchasable | 구매 불가능한 아이템 |
| 400 | insufficient_balance | Gold/Cash 부족 |
| 409 | already_owned | 유니크 아이템 중복 구매 시도 |
| 500 | server_error | DB 에러 |

---

### POST /api/shop/ads/reward

광고 시청 보상 (Rewarded Video)

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
```

**Request:**
```json
{}
```

**Response (200 OK):**
```json
{
  "ok": true,
  "reward": 100,
  "wallet": {
    "gold": 1500,
    "cash": 0
  },
  "nextEligibleMs": 3600000
}
```

**Cooldown:**
- 1시간 단위 (3600000ms)
- Cooldown 중 요청 시 429 상태 코드

**Production Note:**
- 현재: 클라이언트 신뢰 (Demo only)
- 프로덕션: AdMob Server-Side Verification webhook 사용

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 429 | cooldown | 아직 보상 재시청 불가 (retryInMs 필드) |
| 500 | server_error | 에러 |

---

### POST /api/shop/iap/purchase

In-App Purchase (Google Play Billing)

**Headers:**
```
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

**Request:**
```json
{
  "sku": "string",
  "purchaseToken": "string (optional in demo)"
}
```

**Response (200 OK):**
```json
{
  "ok": true,
  "granted": 500,
  "wallet": {
    "gold": 500,
    "cash": 500
  }
}
```

**Production Verification:**
- 현재: Demo (토큰 검증 없음)
- 프로덕션: Google Play Developer API로 `purchaseToken` 검증 필수

**Ledger:**
- `purchaseToken`과 SKU가 기록되어 감사 추적 가능

**Error Responses:**
| Status | Error | Meaning |
|--------|-------|---------|
| 404 | unknown_sku | SKU가 존재하지 않음 |
| 401 | invalid_purchase_token | 토큰 검증 실패 (프로덕션) |
| 500 | server_error | 에러 |

---

## WebSocket Events

**Connection:** `ws://localhost:3000/ws`

### Client → Server

#### join
게임에 입장

```json
{
  "event": "join",
  "roomId": "arena_1",
  "character": "cowboy",
  "weapon": "pistol"
}
```

#### move
플레이어 이동 (각 tick)

```json
{
  "event": "move",
  "dx": 300,
  "dy": -150,
  "directionIndex": 2
}
```

#### shoot
무기 발사

```json
{
  "event": "shoot",
  "x": 640,
  "y": 480,
  "angle": 1.5707
}
```

#### flag
깃발 상호작용

```json
{
  "event": "flag"
}
```

---

### Server → Client

#### joined
게임 입장 확인

```json
{
  "event": "joined",
  "playerId": "user_123",
  "team": "BLUE",
  "roomState": { ... }
}
```

#### state
게임 상태 업데이트 (30Hz tick)

```json
{
  "event": "state",
  "tick": 150,
  "players": [
    {
      "id": "user_123",
      "x": 256,
      "y": 880,
      "hp": 80,
      "team": "BLUE",
      "character": "cowboy",
      "name": "Player1",
      "weapon": "pistol"
    }
  ],
  "projectiles": [
    {
      "id": "proj_456",
      "x": 300,
      "y": 850,
      "dx": 200,
      "dy": 50
    }
  ]
}
```

#### countdown
게임 시작 카운트다운

```json
{
  "event": "countdown",
  "remaining": 3
}
```

#### died
플레이어 사망

```json
{
  "event": "died",
  "playerId": "user_123",
  "killerId": "user_456"
}
```

---

## Error Handling

### Standard Error Response

```json
{
  "error": "error_code",
  "detail": "Human-readable message"
}
```

### Common HTTP Status Codes

| Code | Meaning | When |
|------|---------|------|
| 200 | OK | 성공 |
| 400 | Bad Request | 입력 값 오류 |
| 401 | Unauthorized | 인증 필요 또는 실패 |
| 404 | Not Found | 리소스 없음 |
| 409 | Conflict | 중복 또는 상태 충돌 |
| 429 | Too Many Requests | Rate limit 또는 cooldown |
| 500 | Internal Server Error | 서버 에러 (detail 필드로 디버깅) |

### Error Logging

모든 500 에러는 서버 콘솔에 기록됩니다:
```
[Auth] register error: message
[Shop] purchase error: message
[Progress] invest-ap error: message
```

클라이언트는 `detail` 필드로 추가 정보를 받을 수 있습니다.

---

## Security Notes

### Production Checklist

- [ ] JWT_SECRET을 강력한 값으로 변경
- [ ] HTTPS 활성화 (현재: HTTP only)
- [ ] CORS 설정 검토
- [ ] Rate limiting 추가
- [ ] Input sanitization (XSS 방지)
- [ ] SQL injection 방지 (현재: JSON DB)
- [ ] Password complexity 요구사항 강화
- [ ] AdMob/Google Play API 통합
- [ ] PostgreSQL 마이그레이션

### Current Limitations (Demo)

- JWT_SECRET: dev-only secret
- IAP verification: 클라이언트 신뢰 (Demo only)
- Ads reward: 토큰 검증 없음
- 데이터베이스: JSON 파일 기반 (동시성 제한)

---

**Last Updated:** 2026-05-20  
**Maintained by:** Arena Shooter Dev Team
