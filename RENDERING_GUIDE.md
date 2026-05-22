# Rendering Architecture Guide

## Overview

**캐릭터와 무기를 독립적으로 관리 및 렌더링합니다.**

- 캐릭터 SVG: 캐릭터만 포함 (색상, 형태)
- 무기 SVG: 무기만 포함 (총기, 칼 등)
- 렌더링: 캐릭터 먼저 그린 후, 위에 무기 오버레이

---

## File Organization

```
public/
├── renderer.js          (Renderer 클래스)
│   ├── drawCharacter()  - 캐릭터만 렌더링
│   ├── drawWeapon()     - 무기 렌더링 (캐릭터 위)
│   ├── drawHealthBar()  - UI 요소
│   └── fallback 시스템  - Asset 없을 때 원형 사용

├── animation.js         (AnimationController)
│   ├── updateFrame()    - 애니메이션 프레임 업데이트
│   ├── getFrame()       - 현재 프레임 조회
│   └── getProgress()    - 재생 진행도

└── client.js            (클라이언트)
    ├── bootstrap에서 Renderer 초기화
    └── render 루프에서:
        ├── renderer.drawCharacter()
        ├── renderer.drawWeapon()
        └── 기타 UI 렌더링
```

---

## Renderer Class

### Initialization

```javascript
// Bootstrap에서 자동 초기화됨 (client.js)
renderer = new Renderer(canvas, SPRITES);
animationCtrl = new AnimationController();
```

### Character Rendering

**용도:** 캐릭터의 신체, 옷, 움직임

```javascript
renderer.drawCharacter(
  x,              // 위치 X
  y,              // 위치 Y
  character,      // 'cowboy' | 'commando' | 'samurai'
  direction,      // 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
  isMoving,       // true = walk 애니메이션, false = idle
  team,           // 'BLUE' | 'RED'
  playerName,     // "Player1"
  isMe            // true = 자신, false = 다른 플레이어
);
```

**내부 동작:**
1. SPRITES에서 charData 로드
2. 애니메이션 선택 (idle or walk)
3. 현재 프레임 계산
4. 스프라이트 시트에서 해당 부분 추출
5. Canvas에 drawImage()
6. 팀 테두리 + 이름 렌더링

**예시:**
```javascript
// drawPlayers() 내에서
renderer.drawCharacter(
  me.x, me.y,
  me.characterId || 'commando',
  currentDirection,  // 8방향 중 하나
  isMoving,
  me.team,
  me.name,
  true  // 자신
);
```

### Weapon Rendering

**용도:** 무기 (총, 칼 등)을 캐릭터 위에 렌더링

```javascript
renderer.drawWeapon(
  x,      // 위치 X (캐릭터와 동일)
  y,      // 위치 Y (캐릭터와 동일)
  weapon, // 'pistol' | 'rifle' | 'shotgun' | 'sniper'
  angle   // 라디안 각도 (마우스 방향)
);
```

**내부 동작:**
1. angle을 8방향 중 가장 가까운 방향으로 변환
2. SPRITES에서 weapon 프레임 선택
3. 스프라이트 시트에서 해당 프레임 추출
4. 캐릭터 위치에서 angle로 회전하여 렌더링

**예시:**
```javascript
// drawPlayers() 내에서, drawCharacter() 직후
const angle = Math.atan2(
  mouseY - me.y,
  mouseX - me.x
);
renderer.drawWeapon(me.x, me.y, me.weapon, angle);
```

### Current Drawing Order (drawPlayers)

```javascript
function drawPlayers(me) {
  for (const p of snapshot.players) {
    // 1. 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.ellipse(p.x, p.y + 4, ...);

    // 2. 캐릭터 (RENDERER 사용 대기)
    renderer.drawCharacter(
      p.x, p.y,
      p.characterId,
      directionIndex,
      isMoving,
      p.team,
      p.name,
      isMe
    );

    // 3. 무기 (RENDERER 사용 대기)
    renderer.drawWeapon(
      p.x, p.y,
      p.weapon,
      p.angle
    );

    // 4. 팀 테두리 (renderer에 통합됨)
    // 5. 이름 텍스트 (renderer에 통합됨)
    // 6. HP/AR 바
    // ...
  }
}
```

---

## Sprite Sheet Structure

### Character Spritesheet

**파일명:** `public/sprites/characters/{character}.png`

**레이아웃:** 8열 (방향) × N행 (애니메이션 프레임)

```
     N      NE      E      SE      S      SW      W      NW
┌─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┐
│     │     │     │     │     │     │     │     │  ↑ idle frame 1
├─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┤
│     │     │     │     │     │     │     │     │  idle frame 2
├─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┤
│     │     │     │     │     │     │     │     │  idle frame 3
├─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┤
│     │     │     │     │     │     │     │     │  idle frame 4
├─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┤
│     │     │     │     │     │     │     │     │  walk frame 1
├─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┤
│     │     │     │     │     │     │     │     │  walk frame 2
├─────┼─────┼─────┼─────┼─────┼─────┼─────┼─────┤
... (walk frame 3-6, aim, hit, death)
```

**프레임 계산:**
```javascript
// 주어진 애니메이션과 방향으로 프레임 인덱스 찾기
const animData = charData.walk;  // {startFrame: 32, frameCount: 48, fps: 10}
const directionIndex = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'].indexOf(direction);
const currentFrame = animController.getFrame(entityId);
const frameIndex = animData.startFrame + (directionIndex * 6) + (currentFrame % 6);

// 스프라이트 시트에서 좌표 계산
const col = frameIndex % 8;
const row = Math.floor(frameIndex / 8);
const sx = col * 32;
const sy = row * 32;
```

### Weapon Spritesheet

**파일명:** `public/sprites/weapons/{weapon}.png`

**레이아웃:** 8열 (방향) × 1행

```
     N      NE      E      SE      S      SW      W      NW
┌─────┬─────┬─────┬─────┬─────┬─────┬─────┬─────┐
│     │     │     │     │     │     │     │     │
└─────┴─────┴─────┴─────┴─────┴─────┴─────┴─────┘
  24px  24px  24px  24px  24px  24px  24px  24px
```

**프레임 계산:**
```javascript
const dirIndex = Math.round((angle / (2 * Math.PI)) * 8) % 8;
const frameIndex = dirIndex;  // 무기는 프레임이 1개만 있음
const sx = frameIndex * 24;
const sy = 0;
```

---

## Animation System

### AnimationController

**목적:** 엔티티별 애니메이션 상태 관리

```javascript
// 애니메이션 초기화
animationCtrl.initAnimation('player_123', 4, 10);  // 4 프레임, 10 FPS

// 매 렌더링 프레임마다 업데이트
animationCtrl.updateFrame('player_123');

// 현재 프레임 조회
const frame = animationCtrl.getFrame('player_123');  // 0-3
```

**프레임 변경 로직:**
```javascript
updateFrame(entityId) {
  const anim = this.animations.get(entityId);
  const now = Date.now();
  const frameDuration = 1000 / anim.fps;  // ms per frame

  if (now - anim.lastTick >= frameDuration) {
    anim.frame = (anim.frame + 1) % anim.totalFrames;
    anim.lastTick = now;
  }
  return anim.frame;
}
```

---

## Z-Order (Rendering Layers)

**게임 렌더링 순서 (drawPlayers 내):**

```
1. 그림자
   └─ ellipse (검정색)

2. 캐릭터
   ├─ renderer.drawCharacter()  ← SPRITE 또는 FALLBACK 원형
   └─ (비투명도)

3. 무기
   ├─ renderer.drawWeapon()     ← 캐릭터 위에 오버레이
   └─ (회전된 스프라이트)

4. 팀 테두리
   ├─ renderer 내부에서 drawTeamBorder()
   └─ (arc + stroke)

5. 이름 텍스트
   ├─ renderer 내부에서 drawPlayerName()
   └─ (fillText)

6. HP/AR 바 (다른 플레이어만)
   └─ (fillRect)
```

---

## Fallback System

**Asset이 없을 때:** 자동으로 원형 렌더링

```javascript
drawCharacter(...) {
  if (!img) {
    // Fallback: 색상이 있는 원형
    this._drawCircleFallback(x, y, radius, character, team);
  }
}
```

**이 방식으로:**
- Asset 준비되기 전에도 게임 플레이 가능
- Asset 준비 후 자동으로 Sprite 렌더링으로 전환
- 코드 변경 없음

---

## Asset 준비 체크리스트

### SVG 제공 시

1. ✅ ASSET_SPEC.md 확인
2. ✅ 캐릭터 SVG (각 애니메이션, 각 방향)
3. ✅ 무기 SVG (각 방향)

### 변환 과정

```bash
# 1. SVG를 assets/svg 폴더에 배치

# 2. 스프라이트 변환 실행
python scripts/generate_sprites.py

# 3. PNG 파일이 public/sprites/에 생성됨
```

### 게임에 적용

```javascript
// 자동 적용됨:
// 1. renderer.preloadCharacterSprites() 호출 (bootstrap에 추가)
// 2. Image.onload 후 자동으로 sprite 렌더링 활성화
// 3. Fallback에서 Sprite로 자동 전환
```

---

## 성능 최적화

### Sprite Sheet 캐싱

```javascript
// renderer.js에서
this.spriteSheets = {};  // {key: Image}

// 한 번만 로드 후 재사용
if (!this.spriteSheets[key]) {
  this.spriteSheets[key] = new Image();
  // 로드...
}
```

### 애니메이션 프레임 캐싱

```javascript
// animationCtrl에서
this.animations = new Map();  // entityId → 애니메이션 상태

// 엔티티별로 프레임 상태 유지
animationCtrl.updateFrame(playerId);  // 빠름
```

### 메모리 정리

```javascript
// 주기적으로 오래된 애니메이션 상태 제거
renderer.cleanupAnimationCache();
animationCtrl.remove(deadPlayerId);
```

---

## Troubleshooting

### Sprite가 안 나옴

1. ✅ `/api/sprites` 응답 확인 (DevTools → Network)
2. ✅ `public/sprites/` 폴더 및 파일 확인
3. ✅ 브라우저 콘솔 에러 확인
4. ✅ Fallback 원형이 나오는지 확인 (Fallback이 작동하면 Sprite는 곧 적용됨)

### 애니메이션이 끊김

1. ✅ AnimationController가 초기화되었는지 확인
2. ✅ `animationCtrl.updateFrame()` 호출 확인
3. ✅ FPS 설정 확인 (너무 높으면 끊김)

### 무기가 잘못된 각도

1. ✅ `angle` 값 확인 (라디안 범위: 0~2π)
2. ✅ 방향 계산: `Math.round((angle / (2π)) * 8) % 8`
3. ✅ SVG에서 "위(북)"이 0° 기준인지 확인

---

## Future Enhancements

- [ ] 스킨 런타임 적용 (현재 색상 오버레이)
- [ ] 파티클 이펙트 (폭발, 혈흔)
- [ ] 웹소켓 실시간 애니메이션 동기화
- [ ] 캐릭터 커스터마이제이션 (색상 선택)

