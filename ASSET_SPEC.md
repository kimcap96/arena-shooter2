# Asset Specification - SVG Input Format

## Overview

**캐릭터와 무기를 분리 관리하여 독립적인 스킨 조합이 가능합니다.**

- 캐릭터: 8 방향 × 5 애니메이션 = 40개 SVG 파일
- 무기: 8 방향 = 8개 SVG 파일
- 이펙트: 독립적

---

## Directory Structure

```
assets/svg/
├── characters/
│   ├── cowboy/
│   │   ├── idle/
│   │   │   ├── cowboy_idle_n.svg
│   │   │   ├── cowboy_idle_ne.svg
│   │   │   ├── ... (8 방향)
│   │   │   └── cowboy_idle_nw.svg
│   │   ├── walk/
│   │   │   ├── cowboy_walk_n.svg
│   │   │   ├── ... (8 방향)
│   │   ├── aim/
│   │   ├── hit/
│   │   └── death/
│   ├── commando/
│   │   └── (same structure)
│   └── samurai/
│       └── (same structure)
│
├── weapons/
│   ├── pistol/
│   │   ├── pistol_n.svg
│   │   ├── pistol_ne.svg
│   │   ├── ... (8 방향)
│   │   └── pistol_nw.svg
│   ├── rifle/
│   ├── shotgun/
│   └── sniper/
│
├── effects/
│   ├── muzzle_flash/
│   ├── blood_splat/
│   └── explosion/
│
└── skins/
    ├── character_skins/
    │   ├── cowboy_red/
    │   │   ├── cowboy_red_idle_n.svg
    │   │   └── ... (같은 구조)
    │   └── ...
    └── weapon_skins/
        ├── rifle_gold/
        │   ├── rifle_gold_n.svg
        │   └── ... (8 방향)
        └── ...
```

---

## SVG Format Specifications

### Character SVG

**파일명:** `{character}_{animation}_{direction}.svg`

**예:**
- `cowboy_idle_n.svg` (cowboy, idle animation, north)
- `commando_walk_ne.svg` (commando, walk animation, northeast)
- `samurai_death_s.svg` (samurai, death animation, south)

**캔버스 크기:** 32x32 픽셀 (1 픽셀 = 1 단위)

**요구사항:**
- SVG viewBox: `0 0 32 32`
- 중심 정렬: 캐릭터 중심이 (16, 16)에 위치
- 색상: RGB (팀 색상은 렌더링 시 적용)
- 투명도: PNG 투명도 지원

**애니메이션 프레임:**
각 애니메이션 타입별로 여러 SVG 파일이 필요합니다.

| 애니메이션 | 파일 개수 | 프레임율 | 설명 |
|-----------|---------|--------|------|
| **idle** | 4개 프레임 | 10 FPS | 대기 상태 (같은 방향 4가지 상태) |
| **walk** | 6개 프레임 | 10 FPS | 이동 상태 (같은 방향 6가지 상태) |
| **aim** | 4개 프레임 | 15 FPS | 조준/공격 (같은 방향 4가지 상태) |
| **hit** | 3개 프레임 | 12 FPS | 피격 반응 (같은 방향 3가지 상태) |
| **death** | 6개 프레임 | 8 FPS | 사망 (같은 방향 6가지 상태) |

**방향 (8-directional):**
```
    N
  NW   NE
W    中    E
  SW   SE
    S
```

| 약자 | 각도 | 설명 |
|-----|------|------|
| n | 0° | 위 (북) |
| ne | 45° | 위-우측 |
| e | 90° | 우측 (동) |
| se | 135° | 아래-우측 |
| s | 180° | 아래 (남) |
| sw | 225° | 아래-좌측 |
| w | 270° | 좌측 (서) |
| nw | 315° | 위-좌측 |

**예시 구조:**
```
cowboy_idle_n.svg (프레임 1)
cowboy_idle_ne.svg (프레임 1) 
cowboy_idle_e.svg (프레임 1)
... (8방향, 모두 프레임 1)

cowboy_walk_n_frame1.svg → cowboy_walk_n.svg (프레임 1, 보행 사이클의 첫 번째)
cowboy_walk_n_frame2.svg → cowboy_walk_n.svg (프레임 2)
... (6프레임)
```

**참고:** SVG 파일 하나 = PNG 스프라이트 시트의 한 프레임

---

### Weapon SVG

**파일명:** `{weapon}_{direction}.svg`

**예:**
- `pistol_n.svg`
- `rifle_ne.svg`
- `shotgun_s.svg`

**캔버스 크기:** 24x24 픽셀

**요구사항:**
- SVG viewBox: `0 0 24 24`
- 회전 중심: (12, 12) - 무기 끝 부분이 정방향(북)을 가리키도록
- 8 방향별로 각각 파일 필요
- 무기는 캐릭터 위에 렌더링됨

**무기 방향:**
무기의 끝(배럴/칼끝)이 해당 방향을 가리켜야 합니다.

```
pistol_n.svg: 배럴이 위를 가리킴 (↑)
pistol_ne.svg: 배럴이 위-우측을 가리킴 (↗)
pistol_e.svg: 배럴이 우측을 가리킴 (→)
... 등등
```

---

### Effect SVG

**파일명:** `{effect}_{frame}.svg`

**예:**
- `muzzle_flash_frame1.svg`
- `blood_splat_frame1.svg`
- `explosion_frame1.svg`

**캔버스 크기:**
- muzzle_flash: 16x16
- blood_splat: 32x32
- explosion: 48x48

**프레임 개수:**
- muzzle_flash: 3 프레임
- blood_splat: 5 프레임
- explosion: 8 프레임

---

### Skin SVG

**캐릭터 스킨**

**파일명:** `{character}_{skinname}_{animation}_{direction}.svg`

**예:**
- `cowboy_red_idle_n.svg`
- `commando_tactical_walk_ne.svg`

기본 캐릭터와 동일한 구조, 다른 색상/디자인만 변경

**무기 스킨**

**파일명:** `{weapon}_{skinname}_{direction}.svg`

**예:**
- `rifle_gold_n.svg`
- `shotgun_chrome_ne.svg`

---

## SVG 제작 가이드

### 색상 지정

**기본 캐릭터 색상 (RGB):**
```
cowboy:    #d4a574 (tan/brown)
commando:  #2d5016 (dark green)
samurai:   #9933cc (purple)
```

**권장 팔레트:**
```
피부색: #f5d5b8
옷:     [캐릭터별 기본색]
아래:   검은색 또는 어두운색
무기:   회색/검은색
```

**팀 색상은 렌더링 시 오버레이됨:**
- 아군: 파란색 테두리/오버레이
- 적군: 빨간색 테두리/오버레이
- 자신: 흰색 테두리/오버레이

### 레이어 권장 구조

```
SVG 레이어:
├── Background (선택사항, 투명도)
├── Body
├── Arms
├── Legs
├── Head
└── Details (모자, 액세서리 등)
```

### 파일 최적화

- **경로 단순화:** SVG 경로 점 최소화
- **그룹화:** 관련 요소를 그룹으로 정리
- **불필요한 속성 제거:** 인스크립트 정리 후 내보내기
- **좌표 정수:** 픽셀 정렬을 위해 정수 좌표 사용

---

## Conversion Process

**당신이 제공하는 것:**
```
assets/svg/
└── characters/cowboy/idle/
    └── cowboy_idle_n.svg (+ 3더, 프레임 1-4)
    └── cowboy_idle_ne.svg (+ 7더, 8방향)
└── weapons/pistol/
    └── pistol_n.svg (+ 7더, 8방향)
```

**내가 처리하는 것:**
```
Python script가:
1. SVG → PNG 변환 (32x32)
2. 각 방향별 PNG 생성
3. 스프라이트 시트 합치기
4. /public/sprites/ 폴더 생성
5. config/sprites.js 자동 업데이트
```

**결과:**
```
public/sprites/
├── characters/
│   ├── cowboy.png (스프라이트 시트)
│   ├── commando.png
│   └── samurai.png
├── weapons/
│   ├── pistol.png
│   ├── rifle.png
│   ├── shotgun.png
│   └── sniper.png
└── effects/
    ├── muzzle.png
    ├── blood.png
    └── explosion.png
```

---

## 체크리스트

제공 전 확인사항:

### 캐릭터 SVG
- [ ] 파일명 형식: `{character}_{animation}_{direction}.svg`
- [ ] 5개 애니메이션 타입 (idle, walk, aim, hit, death)
- [ ] 8개 방향 (n, ne, e, se, s, sw, w, nw)
- [ ] 캔버스: 32x32 (viewBox: 0 0 32 32)
- [ ] 중심: (16, 16)
- [ ] 투명 배경
- [ ] 적절한 색상 (캐릭터별 기본색)

### 무기 SVG
- [ ] 파일명 형식: `{weapon}_{direction}.svg`
- [ ] 8개 방향 (n, ne, e, se, s, sw, w, nw)
- [ ] 캔버스: 24x24 (viewBox: 0 0 24 24)
- [ ] 회전 중심: (12, 12)
- [ ] 투명 배경
- [ ] 배럴/끝이 해당 방향을 가리킴

### 이펙트 SVG (선택사항)
- [ ] 파일명 형식: `{effect}_{frame}.svg`
- [ ] 올바른 프레임 개수
- [ ] 올바른 캔버스 크기
- [ ] 투명 배경

---

## 예시 제공

다음 캐릭터로 시작하는 것을 권장합니다:

### Tier 1: 최소 요구
- **cowboy** (idle + 1개 방향) = 1개 파일로 테스트
- **pistol** (8방향) = 8개 파일

### Tier 2: 완성
- **cowboy** (5 애니메이션 × 8 방향) = 40개 파일
- **pistol** (8 방향) = 8개 파일

### Tier 3: 확장
- **commando**, **samurai** 추가
- **rifle**, **shotgun**, **sniper** 추가
- **스킨** 추가

---

## 피드백 루프

1. cowboy + pistol SVG 제공 → 내가 변환 및 테스트
2. 게임에서 실제 렌더링 확인
3. 필요한 수정사항 조정
4. 나머지 캐릭터/무기 추가

이렇게 하면 빠르게 진행하면서 품질도 보장할 수 있습니다.

---

**준비 되셨으면 SVG 파일을 전달해주세요!** 📁
