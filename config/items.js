// =============================================================
// Shop item master — single source of truth for purchaseable items.
// Server validates all purchases against this list (the client never
// dictates the price). Add a new item by appending an entry.
//
// fields:
//   id            stable string (used in inventory + ledger refs)
//   name          display name
//   category      'skin' | 'weapon_skin' | 'consumable'
//   icon          emoji shown in the shop card
//   priceGold     cost in soft currency (omit if cash-only)
//   priceCash     cost in hard currency (omit if gold-only)
//   description   one-line marketing copy
//   unique        true → can only be owned once (cosmetics)
//   stack         max stack size (consumables)
// =============================================================
module.exports = [
  // ----- Skins (one-time purchase, cosmetic) -----
  { id: 'skin_blue_hero',  name: 'BLUE HERO',  category: 'skin',
    icon: '🦸', priceGold: 5000,  unique: true,
    description: '블루 영웅 스킨 — 푸른 빛 외곽 효과' },
  { id: 'skin_red_venom',  name: 'RED VENOM',  category: 'skin',
    icon: '🐍', priceGold: 5000,  unique: true,
    description: '레드 베놈 스킨 — 독사 무늬' },
  { id: 'skin_gold_vip',   name: 'GOLD VIP',   category: 'skin',
    icon: '👑', priceCash: 200,   unique: true,
    description: 'VIP 황금 스킨 — 한정' },

  // ----- Weapon skins -----
  { id: 'weapon_pistol_gold', name: 'GOLD PISTOL', category: 'weapon_skin',
    icon: '🔫', priceGold: 8000,  unique: true,
    description: '황금 권총 도장' },
  { id: 'weapon_rifle_carbon', name: 'CARBON RIFLE', category: 'weapon_skin',
    icon: '🎯', priceGold: 12000, unique: true,
    description: '카본 파이버 라이플 도장' },
  { id: 'weapon_sword_obsidian', name: 'OBSIDIAN KATANA', category: 'weapon_skin',
    icon: '⚔️', priceCash: 250,   unique: true,
    description: '흑요석 카타나 — 한정' },

  // ----- Consumables (stackable, used during play) -----
  { id: 'boost_xp_1h',     name: 'XP +50% (1h)', category: 'consumable',
    icon: '⭐', priceCash: 50, stack: 99,
    description: '다음 매치부터 1시간 동안 획득 XP +50%' },
  { id: 'boost_gold_1h',   name: 'GOLD +50% (1h)', category: 'consumable',
    icon: '💰', priceCash: 60, stack: 99,
    description: '다음 매치부터 1시간 동안 골드 획득 +50%' },

  // ----- IAP currency packages (special handling — see /api/shop/iap/purchase) -----
  // priceCash 0 + iapSku populated → only purchasable via Play Billing
  { id: 'iap_cash_100',    name: '캐시 100',    category: 'iap_currency',
    icon: '💎', iapSku: 'cash_100',  grantsCash: 100,
    description: '캐시 100개' },
  { id: 'iap_cash_550',    name: '캐시 550',    category: 'iap_currency',
    icon: '💎💎', iapSku: 'cash_500', grantsCash: 550,
    description: '캐시 550개 (10% 보너스)' },
  { id: 'iap_cash_1200',   name: '캐시 1200',   category: 'iap_currency',
    icon: '💎💎💎', iapSku: 'cash_1000', grantsCash: 1200,
    description: '캐시 1200개 (20% 보너스)' },

  // ===== Ingame Gear (인게임 장비 아이템) =====
  // 슬롯당 3티어, 각 슬롯에 하나만 장착 가능

  // [ring - 공격력]
  { id: 'ring_copper',  name: '구리 반지',  category: 'ingame_gear', slot: 'ring',
    icon: '💍', priceGold: 200,  stat: { type: 'damage',  mode: 'percent', value: 0.08 },
    description: '공격력 +8%' },
  { id: 'ring_silver',  name: '은 반지',    category: 'ingame_gear', slot: 'ring',
    icon: '💍', priceGold: 450,  stat: { type: 'damage',  mode: 'percent', value: 0.15 },
    description: '공격력 +15%' },
  { id: 'ring_gold',    name: '금 반지',    category: 'ingame_gear', slot: 'ring',
    icon: '💍', priceGold: 900,  stat: { type: 'damage',  mode: 'percent', value: 0.25 },
    description: '공격력 +25%' },

  // [boots - 이동속도]
  { id: 'boots_leather', name: '가죽 신발', category: 'ingame_gear', slot: 'boots',
    icon: '👟', priceGold: 250,  stat: { type: 'moveSpeed', mode: 'percent', value: 0.08 },
    description: '이동속도 +8%' },
  { id: 'boots_iron',    name: '철 신발',   category: 'ingame_gear', slot: 'boots',
    icon: '👟', priceGold: 500,  stat: { type: 'moveSpeed', mode: 'percent', value: 0.15 },
    description: '이동속도 +15%' },
  { id: 'boots_wind',    name: '바람 신발', category: 'ingame_gear', slot: 'boots',
    icon: '👟', priceGold: 950,  stat: { type: 'moveSpeed', mode: 'percent', value: 0.25 },
    description: '이동속도 +25%' },

  // [armor - 아머 flat]
  { id: 'armor_cloth',  name: '천 갑옷',    category: 'ingame_gear', slot: 'armor',
    icon: '🧥', priceGold: 300,  stat: { type: 'armor', mode: 'flat', value: 20 },
    description: '아머 +20' },
  { id: 'armor_chain',  name: '사슬 갑옷',  category: 'ingame_gear', slot: 'armor',
    icon: '🧥', priceGold: 650,  stat: { type: 'armor', mode: 'flat', value: 40 },
    description: '아머 +40' },
  { id: 'armor_plate',  name: '판금 갑옷',  category: 'ingame_gear', slot: 'armor',
    icon: '🧥', priceGold: 1100, stat: { type: 'armor', mode: 'flat', value: 60 },
    description: '아머 +60' },

  // [helm - 최대 HP]
  { id: 'helm_cap',     name: '가죽 모자',  category: 'ingame_gear', slot: 'helm',
    icon: '🪖', priceGold: 350,  stat: { type: 'hp', mode: 'percent', value: 0.15 },
    description: '최대HP +15%' },
  { id: 'helm_helmet',  name: '철 투구',    category: 'ingame_gear', slot: 'helm',
    icon: '🪖', priceGold: 700,  stat: { type: 'hp', mode: 'percent', value: 0.25 },
    description: '최대HP +25%' },
  { id: 'helm_crown',   name: '왕관 투구',  category: 'ingame_gear', slot: 'helm',
    icon: '🪖', priceGold: 1200, stat: { type: 'hp', mode: 'percent', value: 0.40 },
    description: '최대HP +40%' },

  // [weapon_upgrade - 무기 데미지]
  { id: 'weapon_tip',    name: '날카로운 날',  category: 'ingame_gear', slot: 'weapon_upgrade',
    icon: '⚔️', priceGold: 200,  stat: { type: 'weaponDamage', mode: 'percent', value: 0.08 },
    description: '무기 데미지 +8%' },
  { id: 'weapon_edge',   name: '단련된 날',    category: 'ingame_gear', slot: 'weapon_upgrade',
    icon: '⚔️', priceGold: 450,  stat: { type: 'weaponDamage', mode: 'percent', value: 0.15 },
    description: '무기 데미지 +15%' },
  { id: 'weapon_master', name: '명인의 무기',  category: 'ingame_gear', slot: 'weapon_upgrade',
    icon: '⚔️', priceGold: 900,  stat: { type: 'weaponDamage', mode: 'percent', value: 0.25 },
    description: '무기 데미지 +25%' },
];
