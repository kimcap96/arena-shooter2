// =============================================================
// Arena Shooter — Client (Phase 2-3 Demo, v3)
// New in v3:
//   - Bright map by default + hard shadow on out-of-sight areas
//   - Projectile rendering (moving bullets, not hitscan)
//   - Doors with Space-to-toggle + nearby hint
//   - Weapons loaded from /api/weapons (server is the source of truth)
// =============================================================

const TILE_SIZE = 32;
const PLAYER_RADIUS = 12;
const VIEW_W = 800, VIEW_H = 576;
// 시야 반경은 캔버스 대각선(~985px)보다 크게 — 벽이 가리지 않으면 화면 끝까지 보임
const VIS_RANGE = 1000;
const VIS_RAYS = 120;
const SHADOW_ALPHA = 0.5;

// ---------- Globals ----------
let canvas = null;           // game canvas (set up after DOM loads)
let ctx = null;              // canvas 2d context
let WEAPONS = null;          // loaded from /api/weapons
let WEAPON_ORDER = [];       // order for UI
let CHARACTERS = null;       // loaded from joined message
let SPRITES = null;          // loaded from /api/sprites (for pixel art rendering)
let renderer = null;         // Renderer instance (initialized on bootstrap)
let animationCtrl = null;    // AnimationController instance
let ws = null;
let myId = null;
let mapData = null;
let mapW = 0, mapH = 0;
let config = null;
let snapshot = { players: [], events: [], remainingMs: 0, potions: [], doors: [], projectiles: [], hooks: [], flag: null, teamHoldMs: { BLUE: 0, RED: 0 }, towers: [], nexus: {} };
let doorsMap = new Map();    // "tx,ty" -> {tx, ty, open}
let roomsList = [];          // [{id, tiles: [[tx,ty]...]}, ...]
let tileRoomId = new Map();  // "tx,ty" -> roomId   (only set for room-interior tiles)
const projTrails = new Map();// id -> {x, y} for tracer trails
let predicted = null;
let pendingInputs = [];
let inputSeq = 0;
let lastStateAt = 0;
let selectedCharacter = 'commando';
let selectedWeapon = 'rifle';  // commando의 baseWeapon은 rifle
let pendingMode = null;
let killFeed = [];
const muzzleFx = [];
const swingFx  = [];
const pickupFx = [];
const impactFx = [];
const skillFx  = [];                // {kind, x, y, angle, t, ...} for kicks, dashes, deflect bursts
const damageFlashUntil = new Map(); // playerId -> timestamp ms; white-out flash window
const weaponActionAt = new Map();   // playerId -> {fire: ts, swing: ts}; drives weapon recoil/swing
const hitRingFx = [];               // {x, y, t} expanding impact rings on hit
const nexusShieldFx = [];           // {team, t} guard 포탑이 넥서스를 보호하는 이펙트
let selfHurtUntil = 0;              // screen-space red vignette when local player is hit
let SKILLS = null;                  // populated from joined message
let myTeam = null;                  // 'BLUE' | 'RED'

// ----- Siege mode state -----
let gameMode = 'ctf';               // 'ctf' or 'siege'
const revealedPlayers = new Map();  // playerId -> expireTs (for bush reveal)
const clientBurnedBushes = new Set(); // "tx,ty" burned bush locations
const riverWaveFx = [];              // [{x, y, t}] river wave effect tracking

// ----- Account / meta state (Phase 1 + 4) -----
let MAP_LIST_DATA = [];             // populated from /api/maps
let SHOP_ITEMS    = [];             // populated from /api/shop
let selectedMapId = null;           // single-mode user choice
let auth = {
  token: localStorage.getItem('arena_token') || null,
  user:  null,
  wallet: { gold: 0, cash: 0 },
  inventory: [],
  progress: { level: 1, xp: 0 },
  xpForNext: 100,
};
let doorHintNow = null;      // {tx, ty, open} or null

// ----- 인게임 상점 state -----
let myGold = 0;
let myEquippedItems = {};
let INGAME_ITEMS = [];
let ingameShopOpen = false;
let activeShopSlot = 'ring';
let lastRenderedGold = -1;
let lastRenderedSlot = null;

const keys = {};
const mouse = { x: VIEW_W/2, y: VIEW_H/2 };

// ---------- DOM helpers ----------
const $ = (id) => document.getElementById(id);
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}

// ---------- Bootstrap: load weapons before enabling lobby ----------
function setLobbyEnabled(enabled) {
  for (const id of ['btn-single', 'btn-multi-toggle', 'btn-multi-next']) {
    const b = $(id); if (b) b.disabled = !enabled;
  }
}
setLobbyEnabled(false);

// Load static catalogs (weapons + maps + characters + shop) up-front, then try to restore the session.
Promise.all([
  fetch('/api/weapons').then(r => r.json()),
  fetch('/api/maps').then(r => r.json()),
  fetch('/api/characters').then(r => r.json()),
  fetch('/api/sprites').then(r => r.json()).catch(() => ({ characters: {}, weapons: {}, effects: {}, skins: {} })),
  fetch('/api/shop').then(r => r.json()).then(j => j.items || []).catch(() => []),
  fetch('/api/ingame-items').then(r => r.json()).catch(() => []),
])
  .then(([w, maps, chars, spr, shop, ingameItems]) => {
    WEAPONS = w;
    WEAPON_ORDER = Object.keys(w);
    // CHARACTERS 먼저 로드해서 캐릭터의 baseWeapon 적용
    CHARACTERS = chars;
    // selectedWeapon이 유효한지 확인, 아니면 현재 캐릭터의 baseWeapon으로 설정
    if (!WEAPONS[selectedWeapon]) {
      const char = CHARACTERS[selectedCharacter];
      if (char && WEAPONS[char.baseWeapon]) {
        selectedWeapon = char.baseWeapon;
      } else {
        selectedWeapon = WEAPON_ORDER[0];
      }
    }
    MAP_LIST_DATA = maps;
    if (MAP_LIST_DATA.length) selectedMapId = MAP_LIST_DATA[0].id;
    SPRITES = spr;
    SHOP_ITEMS = shop;
    INGAME_ITEMS = ingameItems || [];

    // Initialize canvas if not already done
    if (!canvas) {
      const el = document.getElementById('game');
      if (el) {
        canvas = el;
        ctx = canvas.getContext('2d');
      }
    }

    // Initialize Renderer (for Pixel Art rendering when Assets are ready)
    if (typeof Renderer !== 'undefined' && canvas) {
      renderer = new Renderer(canvas, SPRITES);
      animationCtrl = new AnimationController();
      console.log('[Bootstrap] Renderer initialized. Ready for sprite-based rendering.');
      // Preload all sprite sheets
      if (SPRITES && Object.keys(SPRITES).length > 0) {
        renderer.preloadCharacterSprites().then(() => {
          console.log('[Bootstrap] Character sprites preloaded.');
        }).catch(err => {
          console.warn('[Bootstrap] Failed to preload character sprites:', err.message);
        });
        renderer.preloadWeaponSprites().then(() => {
          console.log('[Bootstrap] Weapon sprites preloaded.');
        }).catch(err => {
          console.warn('[Bootstrap] Failed to preload weapon sprites:', err.message);
        });
      }
    }

    console.log('[Bootstrap] Loaded CHARACTERS:', Object.keys(CHARACTERS).length, 'chars');
    console.log('[Bootstrap] Loaded SPRITES data structure');
    setLobbyEnabled(true);
    // Restore login if token present
    if (auth.token) restoreSession();
  })
  .catch(err => {
    console.error('Failed to bootstrap:', err);
    alert('서버 부트스트랩 실패. 새로고침 해주세요.');
  });

// ---------- Auth / account UI ----------
function api(method, url, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (auth.token) opts.headers['Authorization'] = 'Bearer ' + auth.token;
  if (body) opts.body = JSON.stringify(body);
  return fetch(url, opts).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  });
}

async function restoreSession() {
  try {
    const me = await api('GET', '/api/auth/me');
    auth.user = me.user;
    await refreshAccountState();
    renderAccountStrip();
  } catch (e) {
    auth.token = null;
    localStorage.removeItem('arena_token');
    renderAccountStrip();
  }
}

async function refreshAccountState() {
  if (!auth.token) return;
  try {
    const [w, inv, prog] = await Promise.all([
      api('GET', '/api/shop/wallet'),
      api('GET', '/api/shop/inventory'),
      api('GET', '/api/progress/me'),
    ]);
    auth.wallet = w;
    auth.inventory = inv;
    auth.progress = prog.progress;
    auth.xpForNext = prog.xpForNextLevel;
    renderAccountStrip();
  } catch (e) { console.warn('refresh failed', e.message); }
}

function renderAccountStrip() {
  const status = $('account-status');
  if (auth.user) {
    status.innerHTML = `로그인 중: <b>${escapeHtml(auth.user.username)}</b>`;
    $('btn-show-login').classList.add('hidden');
    $('btn-logout').classList.remove('hidden');
    $('btn-show-shop').disabled = false;
    $('btn-show-stats').disabled = false;
    $('btn-show-skin').disabled = false;
    $('level-strip').classList.remove('hidden');
    $('lvl-num').textContent = auth.progress.level;
    const pct = Math.min(100, Math.round((auth.progress.xp / auth.xpForNext) * 100));
    $('lvl-fill').style.width = pct + '%';
    $('lvl-xp').textContent = `${auth.progress.xp} / ${auth.xpForNext} XP`;
  } else {
    status.innerHTML = `<span class="muted">로그인하지 않음 — 게스트로 플레이 중 (진행도 저장 안 됨)</span>`;
    $('btn-show-login').classList.remove('hidden');
    $('btn-logout').classList.add('hidden');
    $('btn-show-shop').disabled = true;
    $('btn-show-stats').disabled = true;
    $('btn-show-skin').disabled = true;
    $('level-strip').classList.add('hidden');
  }
}

$('btn-show-login').onclick = () => { show('screen-auth'); };
$('btn-logout').onclick = () => {
  auth.token = null; auth.user = null;
  localStorage.removeItem('arena_token');
  renderAccountStrip();
};
$('btn-auth-back').onclick = () => show('screen-lobby');
$('tab-login').onclick = () => {
  $('tab-login').classList.add('active'); $('tab-register').classList.remove('active');
  $('auth-form-login').classList.remove('hidden'); $('auth-form-register').classList.add('hidden');
};
$('tab-register').onclick = () => {
  $('tab-register').classList.add('active'); $('tab-login').classList.remove('active');
  $('auth-form-register').classList.remove('hidden'); $('auth-form-login').classList.add('hidden');
};
$('btn-do-login').onclick = async () => {
  $('auth-err').textContent = '';
  const username = $('login-username').value.trim();
  const password = $('login-password').value;
  try {
    const j = await api('POST', '/api/auth/login', { username, password });
    auth.token = j.token; auth.user = j.user;
    localStorage.setItem('arena_token', auth.token);
    await refreshAccountState();
    show('screen-lobby');
  } catch (e) { $('auth-err').textContent = '로그인 실패: ' + e.message; }
};
$('btn-do-register').onclick = async () => {
  $('auth-err-reg').textContent = '';
  const username = $('reg-username').value.trim();
  const password = $('reg-password').value;
  try {
    const j = await api('POST', '/api/auth/register', { username, password });
    auth.token = j.token; auth.user = j.user;
    localStorage.setItem('arena_token', auth.token);
    await refreshAccountState();
    show('screen-lobby');
  } catch (e) { $('auth-err-reg').textContent = '가입 실패: ' + e.message; }
};

// ---------- AP Stats UI ----------
$('btn-show-stats').onclick = async () => {
  await refreshAccountState();
  buildStatsUI();
  show('screen-stats');
};
$('btn-stats-back').onclick = () => show('screen-lobby');

function buildStatsUI() {
  const prog = auth.progress || { ap: 0, stats: { hp: 0, damage: 0, attackSpeed: 0, moveSpeed: 0 } };
  const stats = prog.stats || { hp: 0, damage: 0, attackSpeed: 0, moveSpeed: 0 };
  const ap = prog.ap || 0;
  const availableAp = Math.max(0, ap - Object.values(stats).reduce((a,b)=>a+b, 0));

  $('ap-available').textContent = `남은 AP: ${availableAp}`;

  const grid = $('stats-grid');
  grid.innerHTML = '';

  const statConfigs = [
    { key: 'hp', name: '체력 (HP)', color: '#44dd44', desc: '1% 증가' },
    { key: 'damage', name: '공격력 (Damage)', color: '#ff8844', desc: '1% 증가' },
    { key: 'attackSpeed', name: '공격속도 (Attack Speed)', color: '#ffcc44', desc: '1% 증가' },
    { key: 'moveSpeed', name: '이동속도 (Move Speed)', color: '#44ccff', desc: '1% 증가' },
  ];

  for (const cfg of statConfigs) {
    const val = stats[cfg.key] || 0;
    const row = document.createElement('div');
    row.className = 'stat-row-invest';
    row.innerHTML = `
      <div class="stat-info">
        <div class="stat-name"><span style="color:${cfg.color}">●</span> ${cfg.name}</div>
        <div class="stat-value">투자: <b>${val}</b> / 30 (${(val * 1).toFixed(1)}% ↑)</div>
        <div class="stat-desc">${cfg.desc}</div>
      </div>
      <div class="stat-buttons">
        <button class="stat-minus" data-stat="${cfg.key}" ${val === 0 ? 'disabled' : ''}>−</button>
        <button class="stat-plus" data-stat="${cfg.key}" ${availableAp === 0 || val >= 30 ? 'disabled' : ''}>+</button>
      </div>
    `;
    grid.appendChild(row);
  }

  grid.querySelectorAll('.stat-plus').forEach(btn => {
    btn.onclick = async () => {
      const stat = btn.dataset.stat;
      console.log('[AP] Invest clicked:', stat);
      try {
        const result = await api('POST', '/api/progress/invest-ap', { stat, points: 1 });
        console.log('[AP] Invest result:', result);
        await refreshAccountState();
        buildStatsUI();
      } catch (e) { console.error('[AP] Invest failed:', e.message, e); }
    };
  });

  grid.querySelectorAll('.stat-minus').forEach(btn => {
    btn.onclick = async () => {
      const stat = btn.dataset.stat;
      console.log('[AP] Refund clicked:', stat);
      try {
        const result = await api('POST', '/api/progress/invest-ap', { stat, points: -1 });
        console.log('[AP] Refund result:', result);
        await refreshAccountState();
        buildStatsUI();
      } catch (e) { console.error('[AP] Refund failed:', e.message, e); }
    };
  });
}

// ---------- Skin Selection UI ----------
$('btn-show-skin').onclick = async () => {
  console.log('[Skin] btn-show-skin clicked');
  try {
    // CHARACTERS는 부트스트랩에서 로드됨 — 검증
    if (!CHARACTERS || Object.keys(CHARACTERS).length === 0) {
      console.error('[Skin] CHARACTERS 미로드');
      throw new Error('캐릭터 데이터 미로드');
    }

    show('screen-skin');
    await refreshAccountState();
    buildSkinUI();
    console.log('[Skin] UI 구성 완료');
  } catch (e) {
    console.error('[Skin] 실패:', e.message);
    alert('스킨 선택 화면을 열 수 없습니다: ' + e.message);
  }
};
$('btn-skin-back').onclick = () => show('screen-lobby');

// 탭 전환
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.onclick = () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.skin-tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $(`${tab}-skins-panel`).classList.add('active');
  };
});

function buildSkinUI() {
  const prog = auth.progress || { equipment: {} };
  const equipment = prog.equipment || {};
  const currentCharSkin = equipment.characterSkin || 'commando';
  const currentWeaponSkin = equipment.weaponSkin || null;
  const owned = new Set((auth.inventory || []).map(e => e.itemId));

  // 캐릭터 스킨 렌더링
  const charGrid = $('character-skins-grid');
  charGrid.innerHTML = '';
  // CHARACTERS를 배열로 변환
  const chars = Array.isArray(CHARACTERS) ? CHARACTERS : Object.values(CHARACTERS);
  for (const char of chars) {
    const isActive = char.id === currentCharSkin;
    const card = document.createElement('div');
    card.className = `skin-card ${isActive ? 'active' : ''}`;
    card.innerHTML = `
      <div class="skin-avatar" style="background: ${char.color}"></div>
      <div class="skin-name">${char.name}</div>
      ${isActive ? '<div class="skin-badge">장착 중</div>' : ''}
    `;
    card.onclick = async () => {
      try {
        await api('POST', '/api/progress/set-equipment', { characterSkin: char.id });
        await refreshAccountState();
        buildSkinUI();
      } catch (e) { console.warn('Skin change failed:', e.message); }
    };
    charGrid.appendChild(card);
  }

  // 무기 스킨 렌더링
  const weaponGrid = $('weapon-skins-grid');
  weaponGrid.innerHTML = '';
  const weaponSkins = SHOP_ITEMS.filter(it => it.category === 'weapon_skin');
  for (const skin of weaponSkins) {
    const isOwned = owned.has(skin.id);
    const isActive = skin.id === currentWeaponSkin;
    const card = document.createElement('div');
    card.className = `skin-card ${isActive ? 'active' : ''} ${!isOwned ? 'locked' : ''}`;
    card.innerHTML = `
      <div class="skin-preview">${skin.name}</div>
      ${isActive ? '<div class="skin-badge">장착 중</div>' : ''}
      ${!isOwned ? '<div class="skin-lock">🔒</div>' : ''}
    `;
    if (isOwned) {
      card.onclick = async () => {
        try {
          await api('POST', '/api/progress/set-equipment', { weaponSkin: skin.id });
          await refreshAccountState();
          buildSkinUI();
        } catch (e) { console.warn('Skin change failed:', e.message); }
      };
    }
    weaponGrid.appendChild(card);
  }
}

// ---------- Shop UI ----------
$('btn-show-shop').onclick = async () => {
  await refreshAccountState();
  buildShopUI();
  show('screen-shop');
};
$('btn-shop-back').onclick = () => show('screen-lobby');

function buildShopUI() {
  $('wallet-gold').textContent = auth.wallet.gold;
  $('wallet-cash').textContent = auth.wallet.cash;
  const owned = new Set((auth.inventory || []).map(e => e.itemId));
  const iapItems = SHOP_ITEMS.filter(it => it.category === 'iap_currency');
  // 로비 상점: iap_currency와 ingame_gear 제외 (ingame_gear는 인게임에서만)
  const reg     = SHOP_ITEMS.filter(it => it.category !== 'iap_currency' && it.category !== 'ingame_gear');
  $('shop-grid').innerHTML = reg.map(it => renderShopCard(it, owned.has(it.id))).join('');
  $('iap-grid').innerHTML  = iapItems.map(it => renderIapCard(it)).join('');
  $('shop-grid').querySelectorAll('button[data-buy]').forEach(b => {
    b.onclick = () => doBuy(b.dataset.buy);
  });
  $('iap-grid').querySelectorAll('button[data-iap]').forEach(b => {
    b.onclick = () => doIap(b.dataset.iap);
  });
}

function renderShopCard(item, owned) {
  const priceLabel = item.priceGold ? `${item.priceGold} 골드` : (item.priceCash ? `${item.priceCash} 캐시` : '-');
  const priceCls = item.priceCash ? 'cash' : '';
  const btn = owned
    ? `<button class="s-buy owned" disabled>보유 중</button>`
    : `<button class="s-buy primary" data-buy="${item.id}">구매</button>`;
  return `<div class="shop-card">
    <div class="s-icon">${item.icon || '🎁'}</div>
    <div class="s-name">${escapeHtml(item.name)}</div>
    <div class="s-desc">${escapeHtml(item.description || '')}</div>
    <div class="s-price ${priceCls}">${priceLabel}</div>
    ${btn}
  </div>`;
}
function renderIapCard(item) {
  return `<div class="shop-card">
    <div class="s-icon">${item.icon || '💎'}</div>
    <div class="s-name">${escapeHtml(item.name)}</div>
    <div class="s-desc">${escapeHtml(item.description || '')}</div>
    <div class="s-price cash">${item.grantsCash} 캐시 지급</div>
    <button class="s-buy primary" data-iap="${item.id}">💎 충전</button>
  </div>`;
}

async function doBuy(itemId) {
  try {
    const j = await api('POST', '/api/shop/purchase', { itemId });
    auth.wallet = j.wallet; auth.inventory = j.inventory;
    buildShopUI();
  } catch (e) { alert('구매 실패: ' + e.message); }
}
async function doIap(itemId) {
  const item = SHOP_ITEMS.find(i => i.id === itemId);
  if (!item) return;
  try {
    // PRODUCTION: this is where you'd trigger Google Play Billing native flow
    // and pass the returned purchaseToken. See docs/PLAY_BILLING.md.
    const j = await api('POST', '/api/shop/iap/purchase', {
      sku: item.iapSku,
      purchaseToken: 'demo-token-' + Date.now(),
    });
    auth.wallet = j.wallet;
    buildShopUI();
    alert(`+${j.granted} 캐시 지급 완료 (데모 모드)`);
  } catch (e) { alert('충전 실패: ' + e.message); }
}

// Ad-watch (simulated 5s timer; production = AdMob rewarded video)
$('btn-watch-ad').onclick = async () => {
  // Build modal overlay
  let modal = $('ad-modal');
  if (!modal) {
    modal = document.createElement('div'); modal.id = 'ad-modal';
    modal.innerHTML = `<h2>📺 광고 시청 중</h2>
      <div class="counter" id="ad-counter">5</div>
      <p class="ad-fake-content">(데모: 5초 후 자동 종료. 출시 빌드는 AdMob Rewarded Video.)</p>`;
    document.body.appendChild(modal);
  }
  let n = 5;
  $('ad-counter').textContent = n;
  const iv = setInterval(() => {
    n--; $('ad-counter').textContent = n;
    if (n <= 0) {
      clearInterval(iv);
      modal.remove();
      claimAdReward();
    }
  }, 1000);
};

async function claimAdReward() {
  try {
    const j = await api('POST', '/api/shop/ads/reward', {});
    auth.wallet = j.wallet;
    buildShopUI();
    alert(`+${j.reward} 골드 지급! (1시간 후 다시 시청 가능)`);
  } catch (e) {
    if (e.message === 'cooldown') alert('아직 광고 보상 쿨다운 중입니다 (1시간).');
    else alert('보상 지급 실패: ' + e.message);
  }
}

// ---------- Map select ----------
function buildMapGrid() {
  const cards = MAP_LIST_DATA.map(m => `
    <div class="map-card" data-map="${m.id}">
      <div class="m-icon">${m.id === 'arena' ? '🏟️' : m.id === 'fortress' ? '🏰' : '🌾'}</div>
      <div class="m-name">${escapeHtml(m.name)}</div>
      <div class="m-tag">${escapeHtml(m.tag || '')}</div>
      <div class="m-desc">${escapeHtml(m.description || '')}</div>
    </div>`).join('');
  $('map-grid').innerHTML = cards;
  $('map-grid').querySelectorAll('.map-card').forEach(c => {
    c.onclick = () => {
      selectedMapId = c.dataset.map;
      $('map-grid').querySelectorAll('.map-card').forEach(x => x.classList.remove('selected'));
      c.classList.add('selected');
      $('btn-map-next').disabled = false;
    };
  });
  // Pre-select first / previous
  const sel = $('map-grid').querySelector(`[data-map="${selectedMapId}"]`) || $('map-grid').querySelector('.map-card');
  if (sel) { sel.classList.add('selected'); $('btn-map-next').disabled = false; }
}
$('btn-map-back').onclick = () => show('screen-lobby');
$('btn-map-next').onclick = () => {
  console.log('[MapSelect] btn-map-next clicked, selectedMapId:', selectedMapId);
  if (!selectedMapId) {
    console.warn('[MapSelect] selectedMapId not set');
    return;
  }
  console.log('[MapSelect] Calling enterCharacterSelect()');
  enterCharacterSelect();
};

// ---------- Lobby ----------
$('btn-single').onclick = () => {
  if (!WEAPONS) return;
  const nick = $('nickname').value.trim() || 'Player';
  pendingMode = { nickname: nick, roomCode: null, isSingle: true, quickMatch: false };
  // Single mode: pick a map first
  buildMapGrid();
  show('screen-map');
};
$('btn-quickmatch').onclick = () => {
  if (!WEAPONS) return;
  const nick = $('nickname').value.trim() || 'Player';
  // Quick match: server picks an open room (random map). Skip map select.
  pendingMode = { nickname: nick, roomCode: null, isSingle: false, quickMatch: true, mode: 'ctf' };
  selectedMapId = null;
  enterCharacterSelect();
};
$('btn-siege-single').onclick = () => {
  if (!WEAPONS) return;
  const nick = $('nickname').value.trim() || 'Player';
  pendingMode = { nickname: nick, roomCode: null, isSingle: true, quickMatch: false, mode: 'siege', mapId: 'siege_valley' };
  // Siege: go directly to character select (no map select)
  enterCharacterSelect();
};
$('btn-multi-toggle').onclick = () => $('multi-form').classList.toggle('hidden');
$('btn-multi-next').onclick = () => {
  if (!WEAPONS) return;
  const nick = $('nickname').value.trim() || 'Player';
  const code = $('room-code').value.trim().toUpperCase();
  if (!code) { alert('방 코드를 입력하세요'); return; }
  pendingMode = { nickname: nick, roomCode: code, isSingle: false, quickMatch: false };
  selectedMapId = null;
  enterCharacterSelect();
};
$('room-code').addEventListener('input', (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
});
$('room-code').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-multi-next').click();
});
$('btn-back').onclick = () => { cleanup(); show('screen-lobby'); };

// ---------- Weapon Select ----------
function buildCharacterGrid(container) {
  if (!CHARACTERS) return;
  container.innerHTML = '';
  for (const [charId, charCfg] of Object.entries(CHARACTERS)) {
    const btn = document.createElement('button');
    btn.className = 'character-card';
    btn.dataset.character = charId;
    const statNames = ['HP', 'DMG', 'ATK SPD', 'MOV SPD'];
    const statValues = [
      charCfg.baseStats.hpMax,
      (charCfg.baseStats.damage * 100).toFixed(0),
      (charCfg.baseStats.attackSpeed * 100).toFixed(0),
      (charCfg.baseStats.moveSpeed * 100).toFixed(0),
    ];
    btn.innerHTML = `
      <div class="c-icon">${charCfg.icon || '?'}</div>
      <div class="c-name">${charCfg.name}</div>
      <div class="c-weapon">무기: ${charCfg.baseWeapon.toUpperCase()}</div>
      <div class="c-stats">
        ${statNames.map((n, i) => `<div><span>${n}</span><b>${statValues[i]}</b></div>`).join('')}
      </div>
      <div class="c-desc">${charCfg.description}</div>
    `;
    container.appendChild(btn);
  }
}
function enterCharacterSelect() {
  // CHARACTERS는 부트스트랩에서 로드됨 — 필수 데이터 검증
  if (!CHARACTERS || Object.keys(CHARACTERS).length === 0) {
    console.error('[CharSelect] CHARACTERS 미로드');
    alert('캐릭터 데이터를 로드하지 못했습니다. 새로고침해주세요.');
    return;
  }
  buildCharacterGrid($('character-grid'));
  $('character-grid').querySelectorAll('.character-card').forEach(btn => {
    btn.onclick = () => {
      selectedCharacter = btn.dataset.character;
      // 캐릭터의 기본 무기도 함께 설정
      if (CHARACTERS[selectedCharacter]) {
        selectedWeapon = CHARACTERS[selectedCharacter].baseWeapon;
      }
      $('character-grid').querySelectorAll('.character-card').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      $('btn-start').disabled = false;
    };
  });
  const initial = $('character-grid').querySelector(`[data-character="${selectedCharacter}"]`);
  if (initial) { initial.classList.add('selected'); $('btn-start').disabled = false; }
  show('screen-character');
}
$('btn-character-back').onclick = () => show('screen-lobby');

// ---------- Weapon Grid (for respawn selection) ----------
function buildWeaponGrid(container, opts = { isMini: false, characterId: null }) {
  if (!WEAPONS) return;
  container.innerHTML = '';

  // Get allowed weapon for this character (only show baseWeapon)
  const charId = opts.characterId || selectedCharacter;
  const char = CHARACTERS && CHARACTERS[charId];
  const allowedWeapon = char?.baseWeapon;

  for (const id of WEAPON_ORDER) {
    // Only show weapon if it matches character's baseWeapon
    if (allowedWeapon && id !== allowedWeapon) continue;

    const w = WEAPONS[id];
    if (opts.isMini) {
      const btn = document.createElement('button');
      btn.className = 'weapon-mini';
      btn.dataset.weapon = id;
      btn.innerHTML = `<span class="mi">${w.icon || '?'}</span><span class="mn">${w.name}</span>`;
      container.appendChild(btn);
    } else {
      const btn = document.createElement('button');
      btn.className = 'weapon-card';
      btn.dataset.weapon = id;
      const star = (n) => '<span class="stars">' + '★'.repeat(n) + '☆'.repeat(5 - n) + '</span>';
      const s = w.stars || { speed:0, damage:0, range:0 };
      btn.innerHTML = `
        <div class="w-icon">${w.icon || '?'}</div>
        <div class="w-name">${w.name}</div>
        <div class="w-stats">
          <div class="stat-label"><span>Speed</span>${star(s.speed)}</div>
          <div class="stat-label"><span>Damage</span>${star(s.damage)}</div>
          <div class="stat-label"><span>Range</span>${star(s.range)}</div>
        </div>
        <div class="w-tag">${w.tag || ''}</div>
      `;
      container.appendChild(btn);
    }
  }
}
$('btn-start').onclick = () => {
  console.log('[DEBUG] START clicked', { pendingMode, selectedCharacter, selectedWeapon });
  if (!pendingMode || !selectedCharacter) {
    console.error('[ERROR] Missing pendingMode or selectedCharacter');
    return;
  }
  console.log('[DEBUG] Connecting with:', pendingMode);
  connect(pendingMode);
};

// ---------- Respawn mini weapon grid ----------
function buildRespawnGrid() {
  const c = $('respawn-weapon-grid');
  buildWeaponGrid(c, { isMini: true });
  c.querySelectorAll('.weapon-mini').forEach(btn => {
    btn.onclick = () => {
      const w = btn.dataset.weapon;
      selectedWeapon = w;
      c.querySelectorAll('.weapon-mini').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type:'weapon', weapon: w }));
    };
  });
  highlightRespawnSelection();
}
function highlightRespawnSelection() {
  const c = $('respawn-weapon-grid');
  if (!c) return;
  c.querySelectorAll('.weapon-mini').forEach(b => {
    b.classList.toggle('selected', b.dataset.weapon === selectedWeapon);
  });
}

// ---------- Networking ----------
function connect(opts) {
  const { nickname, roomCode, isSingle, quickMatch, mode, mapId } = opts;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  console.log('[WS] Connecting to', `${proto}://${location.host}`);
  ws = new WebSocket(`${proto}://${location.host}`);
  ws.onopen = () => {
    // 게임 시작 전 최종 검증: 캐릭터와 무기 일치 확인
    let finalWeapon = selectedWeapon;
    if (CHARACTERS && CHARACTERS[selectedCharacter]) {
      const char = CHARACTERS[selectedCharacter];
      if (char.baseWeapon !== selectedWeapon) {
        console.warn('[WARN] Weapon mismatch: forcing', char.baseWeapon);
        finalWeapon = char.baseWeapon;
      }
    }
    const joinMsg = {
      type: 'join',
      nickname, roomCode, isSingle, quickMatch,
      character: selectedCharacter,
      weapon: finalWeapon,
      mapId: isSingle ? (mapId || selectedMapId) : null,
      mode: mode || 'ctf',
      token: auth.token || null,
    };
    console.log('[WS] Sending join message:', joinMsg);
    ws.send(JSON.stringify(joinMsg));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    console.log('[WS] Received message:', msg.type);
    if (msg.type === 'joined') onJoined(msg);
    else if (msg.type === 'state') onState(msg);
    else if (msg.type === 'countdown') onCountdown(msg);
    else if (msg.type === 'shop_result') onShopResult(msg);
    else if (msg.type === 'shop_error') onShopError(msg);
  };
  ws.onclose = () => console.log('[WS] closed');
  ws.onerror = (e) => console.error('[WS] error', e);
}

function cleanup() {
  if (ws) { try { ws.close(); } catch {} ws = null; }
  myId = null;
  snapshot = { players: [], events: [], remainingMs: 0, potions: [], doors: [], projectiles: [], hooks: [], flag: null, teamHoldMs: { BLUE: 0, RED: 0 }, towers: [], nexus: {} };
  doorsMap = new Map();
  roomsList = [];
  tileRoomId = new Map();
  projTrails.clear();
  predicted = null;
  pendingInputs = [];
  inputSeq = 0;
  killFeed = [];
  muzzleFx.length = 0;
  swingFx.length = 0;
  pickupFx.length = 0;
  impactFx.length = 0;
  skillFx.length = 0;
  damageFlashUntil.clear();
  weaponActionAt.clear();
  $('kill-feed').innerHTML = '';
  $('death-overlay').classList.add('hidden');
}

function onJoined(msg) {
  console.log('[Game] onJoined triggered', msg);
  myId = msg.playerId;
  mapData = msg.map;
  mapW = msg.config.MAP_W;
  mapH = msg.config.MAP_H;
  config = msg.config;
  gameMode = msg.mode || 'ctf';
  console.log('[Game] Map loaded:', { mapW, mapH, myId, gameMode });
  if (msg.weapons) {
    WEAPONS = msg.weapons;
    WEAPON_ORDER = Object.keys(msg.weapons);
  }
  if (msg.characters) CHARACTERS = msg.characters;
  if (msg.skills) SKILLS = msg.skills;
  if (msg.colorTheme) snapshot.colorTheme = msg.colorTheme;
  if (msg.progress && msg.progress.stats) snapshot.progress = msg.progress;
  myTeam = msg.myTeam || null;
  roomsList = msg.rooms || [];
  tileRoomId = new Map();
  for (const r of roomsList) {
    for (const [tx, ty] of r.tiles) tileRoomId.set(`${tx},${ty}`, r.id);
  }

  // Siege mode initialization
  if (gameMode === 'siege') {
    snapshot.towers = msg.towers || [];
    snapshot.nexus = msg.nexus || { BLUE: {}, RED: {} };
    console.log('[Siege Init] Nexus data:', snapshot.nexus);
    revealedPlayers.clear();
    clientBurnedBushes.clear();
    riverWaveFx.length = 0;
  }

  $('room-info').textContent = msg.roomCode;
  predicted = null;
  pendingInputs = [];
  inputSeq = 0;
  buildRespawnGrid();
  console.log('[Game] About to show screen-game');
  show('screen-game');
  console.log('[Game] Screen changed, starting game loop');
  startGameLoop();
  console.log('[Game] Game loop started');
}

function onCountdown(msg) {
  const overlay = $('countdown-overlay');
  const text = $('countdown-text');
  if (msg.remaining > 0) {
    text.textContent = msg.remaining;
    overlay.classList.remove('hidden');
  } else if (msg.remaining === 0 || msg.remaining < 0) {
    // 카운트다운 끝 — overlay 사라짐
    text.textContent = 'GO!';
    setTimeout(() => {
      overlay.classList.add('hidden');
    }, 500);  // 0.5초 후 숨김
  }
}

function onState(msg) {
  snapshot.players = msg.players || [];
  snapshot.remainingMs = msg.remainingMs;
  snapshot.potions = msg.potions || [];
  snapshot.doors = msg.doors || [];
  snapshot.projectiles = msg.projectiles || [];
  snapshot.hooks = msg.hooks || [];
  snapshot.flag = msg.flag || null;
  snapshot.teamHoldMs = msg.teamHoldMs || { BLUE: 0, RED: 0 };
  snapshot.roomState = msg.roomState;

  // Siege mode state
  if (msg.mode === 'siege' || gameMode === 'siege') {
    snapshot.towers = msg.towers || [];
    snapshot.nexus = msg.nexus || snapshot.nexus;
    gameMode = msg.mode || 'siege';
  }

  lastStateAt = performance.now();

  // Hide countdown when game is playing
  if (msg.roomState === 'playing') {
    $('countdown-overlay').classList.add('hidden');
  }

  doorsMap.clear();
  for (const d of snapshot.doors) doorsMap.set(`${d.tx},${d.ty}`, d);

  // Projectile trail tracking
  const seenIds = new Set();
  for (const pr of snapshot.projectiles) {
    const prev = projTrails.get(pr.id) || { x: pr.x, y: pr.y };
    pr._prevX = prev.x; pr._prevY = prev.y;
    projTrails.set(pr.id, { x: pr.x, y: pr.y });
    seenIds.add(pr.id);
  }
  for (const id of [...projTrails.keys()]) {
    if (!seenIds.has(id)) projTrails.delete(id);
  }

  const now = Date.now();
  for (const ev of msg.events) {
    if (ev.type === 'fire') {
      muzzleFx.push({ ...ev, t: now });
      weaponActionAt.set(ev.from, { ...(weaponActionAt.get(ev.from) || {}), fire: now });
      if (window.GameAudio) GameAudio.fire(ev.weapon);
    } else if (ev.type === 'swing') {
      swingFx.push({ ...ev, t: now });
      weaponActionAt.set(ev.from, { ...(weaponActionAt.get(ev.from) || {}), swing: now });
      if (window.GameAudio) GameAudio.fire('sword');
    } else if (ev.type === 'pickup') {
      pickupFx.push({ ...ev, t: now });
      if (window.GameAudio) GameAudio.potion();
    } else if (ev.type === 'wallHit') {
      impactFx.push({ ...ev, t: now });
    } else if (ev.type === 'hit') {
      damageFlashUntil.set(ev.target, now + 220);
      const v = msg.players.find(p => p.id === ev.target);
      if (v) hitRingFx.push({ x: v.x, y: v.y, t: now });
      if (ev.target === myId) selfHurtUntil = now + 350;
      if (window.GameAudio) GameAudio.hit();
    } else if (ev.type === 'door') {
      if (window.GameAudio) (ev.open ? GameAudio.doorOpen() : GameAudio.doorClose());
    } else if (ev.type === 'skill') {
      // sword-e (deflect) is rendered as deflect effect
      if (ev.kind === 'sword-e') {
        skillFx.push({ kind: 'deflect', x: ev.x, y: ev.y, t: now });
        if (window.GameAudio) GameAudio.skill('deflect');
      } else {
        skillFx.push({ ...ev, t: now });
        if (window.GameAudio) GameAudio.skill(ev.kind);
      }
    } else if (ev.type === 'deflect') {
      skillFx.push({ kind:'deflect', x: ev.x, y: ev.y, t: now });
      if (window.GameAudio) GameAudio.skill('deflect');
    } else if (ev.type === 'nexusShielded') {
      nexusShieldFx.push({ team: ev.team, t: now });
    } else if (ev.type === 'kill') {
      killFeed.push({ killer: ev.killerName, victim: ev.victimName, weapon: ev.weapon, t: now });
      renderKillFeed();
    }
    // Siege mode events
    else if (ev.type === 'revealPos') {
      revealedPlayers.set(ev.targetId, ev.expireTs);
    } else if (ev.type === 'bushBurn') {
      clientBurnedBushes.add(`${ev.tx},${ev.ty}`);
    } else if (ev.type === 'bushRestore') {
      clientBurnedBushes.delete(`${ev.tx},${ev.ty}`);
    } else if (ev.type === 'riverWave') {
      riverWaveFx.push({ x: ev.x, y: ev.y, t: now });
    } else if (ev.type === 'towerShot') {
      // Tower shooting animation could go here
    } else if (ev.type === 'ammoReload') {
      // Ammo reload feedback
    } else if (ev.type === 'siegeEnd') {
      console.log('[Siege] Game ended, winner:', ev.winner);
      // Show result screen after a short delay
      setTimeout(() => {
        showResult(ev.winner, msg.players, {});
      }, 600);
    } else if (ev.type === 'goldKill' && ev.who === myId) {
      showGoldToast('+ ' + ev.amount + ' 💰 킬!');
    } else if (ev.type === 'goldAssist' && ev.who === myId) {
      showGoldToast('+ ' + ev.amount + ' 💰 어시!');
    }
  }

  const me = msg.players.find(p => p.id === myId);
  if (me) {
    if (!predicted) predicted = { x: me.x, y: me.y };
    pendingInputs = pendingInputs.filter(i => i.seq > me.lastSeq);
    predicted.x = me.x;
    predicted.y = me.y;
    for (const inp of pendingInputs) applyInputLocally(inp, me.weapon);
    const hpMax = config.PLAYER_HP_MAX || 100;
    const hpPct = Math.max(0, (me.hp / hpMax) * 100);
    $('hp-fill').style.width = hpPct + '%';
    $('hp-text').textContent = Math.round(me.hp);
    const arMax = config.PLAYER_ARMOR_MAX || 100;
    const arPct = Math.max(0, me.armor || 0);
    $('ar-fill').style.width = (arPct / arMax * 100) + '%';
    $('ar-text').textContent = `AR ${Math.round(arPct)}`;

    // 인게임 골드 업데이트
    const newGold = me.gold || 0;
    const hasGoldChanged = newGold !== myGold;
    myGold = newGold;
    myEquippedItems = me.equippedItems || {};
    $('hud-gold-val').textContent = myGold;

    // 상점이 열려있고 골드가 변경되었을 때만 재렌더링
    if (ingameShopOpen && (hasGoldChanged || lastRenderedGold === -1)) {
      $('ingame-shop-gold').textContent = '💰 ' + myGold;
      renderIngameShopGrid();
      lastRenderedGold = myGold;
      lastRenderedSlot = activeShopSlot;
    }

    // 게임 모드별 HUD 업데이트
    if (gameMode === 'siege') {
      // Siege 모드: CTF 요소 숨김, Siege 요소 표시
      $('hud-weapon').classList.add('hidden');
      $('hud-team-hold').classList.add('hidden');
      $('hud-ammo').classList.remove('hidden');
      $('hud-nexus').classList.remove('hidden');
      // 탄창
      if (me.ammo) {
        $('ammo-display').textContent = `${me.ammo.current} / ${me.ammo.max}`;
      }
      // 넥서스 HP
      if (snapshot.nexus) {
        if (snapshot.nexus.BLUE) $('nexus-blue-hp').textContent = Math.max(0, snapshot.nexus.BLUE.hp);
        if (snapshot.nexus.RED) $('nexus-red-hp').textContent = Math.max(0, snapshot.nexus.RED.hp);
      }
    } else {
      // CTF 모드: Siege 요소 숨김, CTF 요소 표시
      $('hud-weapon').classList.remove('hidden');
      $('hud-team-hold').classList.remove('hidden');
      $('hud-ammo').classList.add('hidden');
      $('hud-nexus').classList.add('hidden');
      const tb = (snapshot.teamHoldMs.BLUE || 0) / 1000;
      const tr = (snapshot.teamHoldMs.RED  || 0) / 1000;
      const ts = $('team-score');
      if (ts) ts.innerHTML = `<span class="team-blue">${tb.toFixed(1)}</span> : <span class="team-red">${tr.toFixed(1)}</span>`;
      $('weapon-label').textContent = WEAPONS[me.weapon] ? `${WEAPONS[me.weapon].icon} ${WEAPONS[me.weapon].name}` : '-';
    }

    const dead = !me.alive;
    $('death-overlay').classList.toggle('hidden', !dead);
    if (dead) {
      $('respawn-text').textContent = Math.ceil(me.respawnIn / 1000) + 's';
      highlightRespawnSelection();
    }
    updateSkillUI(me);
  }

  if (msg.matchEnd) {
    showResult(msg.matchEnd.winner, msg.players, msg.matchEnd.xpResults || {});
    if (auth.token) refreshAccountState();  // pull updated level/wallet
  }
  // Live-update scoreboard if it's open
  if (!$('scoreboard').classList.contains('hidden')) buildScoreboard();
}

function showResult(winner, players, xpResults) {
  const label = winner === 'TIE' ? '🤝 무승부'
              : winner === 'BLUE' ? '🏆 BLUE 팀 승리'
              : winner === 'RED'  ? '🏆 RED 팀 승리'
              : `🏆 Winner: ${winner}`;
  $('result-winner').textContent = label;
  const me = players.find(p => p.id === myId);
  const myXp = xpResults && xpResults[myId];
  const xpBanner = myXp
    ? `<div style="background:rgba(80,120,200,0.18);border:1px solid #4488ff;border-radius:8px;padding:12px;margin:8px 0;text-align:center">
         <div style="font-size:13px;color:#aac;letter-spacing:2px">매치 XP</div>
         <div style="font-size:28px;font-weight:800;color:#ffe080">+${myXp.earned} XP</div>
         <div style="font-size:12px;color:#9ab">현재 레벨 ${myXp.progress.level} · ${myXp.progress.xp}/${myXp.progress.level * 100}${myXp.levelUps > 0 ? ` · ⭐ ${myXp.levelUps}회 레벨업!` : ''}</div>
       </div>` : '';
  const blue = players.filter(p => p.team === 'BLUE').sort((a, b) => b.kills - a.kills);
  const red  = players.filter(p => p.team === 'RED' ).sort((a, b) => b.kills - a.kills);
  const row = (p) => `<div class="score-row">
       <span class="nm">${p.id === myId ? '👤 ' : ''}${escapeHtml(p.name)}${p.isBot ? ' 🤖' : ''}</span>
       <span class="kd">K ${p.kills} / D ${p.deaths} / 🚩 ${((p.flagHoldMs||0)/1000).toFixed(1)}s</span>
     </div>`;
  $('result-scoreboard').innerHTML = xpBanner +
    `<div style="color:#5ea4ff;font-weight:bold;margin-bottom:6px">BLUE</div>` + blue.map(row).join('') +
    `<div style="color:#ff5e5e;font-weight:bold;margin:12px 0 6px">RED</div>` + red.map(row).join('');
  setTimeout(() => show('screen-result'), 600);
}

function renderKillFeed() {
  const now = Date.now();
  killFeed = killFeed.filter(k => now - k.t < 4000).slice(-5);
  $('kill-feed').innerHTML = killFeed.map(k => {
    const wIcon = WEAPONS && WEAPONS[k.weapon] ? WEAPONS[k.weapon].icon : '💥';
    return `<div class="kill-msg"><span class="k">${escapeHtml(k.killer)}</span> <span class="w">${wIcon}</span> <span class="v">${escapeHtml(k.victim)}</span></div>`;
  }).join('');
}

// ---------- Input ----------
let bgmStarted = false;
function unlockAudio() {
  if (window.GameAudio) {
    GameAudio.resume();
    if (!bgmStarted) { GameAudio.startBGM(); bgmStarted = true; }
  }
}

function sendSkill(slot) {
  if (!ws || ws.readyState !== 1 || !predicted) return;
  const me = snapshot.players.find(p => p.id === myId);
  if (!me || !me.alive) return;
  const m = getMyMouseWorld();
  const angle = Math.atan2(m.y - predicted.y, m.x - predicted.x);
  ws.send(JSON.stringify({ type:'skill', slot, angle }));
}

window.addEventListener('keydown', (e) => {
  unlockAudio();
  keys[e.key.toLowerCase()] = true;
  // Tab → scoreboard (preventDefault so focus doesn't jump)
  if (e.key === 'Tab') {
    e.preventDefault();
    if (!e.repeat) showScoreboard();
    return;
  }
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  // Space → ROLL (was door)
  if (e.code === 'Space' || k === ' ') { e.preventDefault(); sendSkill('ROLL'); return; }
  // F → door (was Space)
  if (k === 'f') {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type:'door' }));
    return;
  }
  // Q / E → weapon skills
  if (k === 'q') { sendSkill('Q'); return; }
  if (k === 'e') { sendSkill('E'); return; }
  // B → 인게임 상점
  if (k === 'b') { toggleIngameShop(); return; }
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Tab') { e.preventDefault(); hideScoreboard(); }
});
window.addEventListener('blur', () => hideScoreboard()); // safety: if focus is lost while Tab is held
window.addEventListener('mousedown', unlockAudio);

function showScoreboard() {
  buildScoreboard();
  $('scoreboard').classList.remove('hidden');
}
function hideScoreboard() {
  $('scoreboard').classList.add('hidden');
}
function buildScoreboard() {
  const players = snapshot.players || [];
  const blue = players.filter(p => p.team === 'BLUE').sort((a, b) => b.kills - a.kills);
  const red  = players.filter(p => p.team === 'RED' ).sort((a, b) => b.kills - a.kills);
  const carrierId = snapshot.flag ? snapshot.flag.carrierId : null;

  function row(p) {
    const cls = [];
    if (p.id === myId)    cls.push('me');
    if (!p.alive)         cls.push('dead');
    if (p.id === carrierId) cls.push('carrier');
    const hold = ((p.flagHoldMs || 0) / 1000).toFixed(1);
    const name = `${p.name}${p.isBot ? ' 🤖' : ''}`;
    return `<tr class="${cls.join(' ')}">
      <td>${escapeHtml(name)}</td>
      <td>${p.kills}</td>
      <td>${p.deaths}</td>
      <td>${hold}s</td>
    </tr>`;
  }
  $('sb-blue-body').innerHTML = blue.map(row).join('');
  $('sb-red-body').innerHTML  = red.map(row).join('');

  const tb = (snapshot.teamHoldMs.BLUE || 0) / 1000;
  const tr = (snapshot.teamHoldMs.RED  || 0) / 1000;
  $('sb-blue-time').textContent = tb.toFixed(1) + 's';
  $('sb-red-time').textContent  = tr.toFixed(1) + 's';
  const ms = snapshot.remainingMs || 0;
  const mm = Math.floor(ms / 60000);
  const ss = Math.floor((ms % 60000) / 1000);
  $('sb-time-left').textContent = `${mm}:${ss.toString().padStart(2,'0')}`;
}
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

// Initialize canvas (already declared in globals at top)
canvas = $('game');
ctx = canvas.getContext('2d');
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
  mouse.y = (e.clientY - r.top)  * (canvas.height / r.height);
});
canvas.addEventListener('mousedown', (e) => { if (e.button === 0) sendShoot(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- Map / collision (door-aware) ----------
function tileSolidClient(x, y) {
  if (!mapData) return false;
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (tx < 0 || tx >= mapW || ty < 0 || ty >= mapH) return true;
  const d = doorsMap.get(`${tx},${ty}`);
  if (d) return !d.open;
  return mapData[ty][tx] === '1';
}
function circleHitsWallClient(x, y) {
  const r = PLAYER_RADIUS - 1;
  return tileSolidClient(x - r, y - r) || tileSolidClient(x + r, y - r)
      || tileSolidClient(x - r, y + r) || tileSolidClient(x + r, y + r);
}

function applyInputLocally(inp, weaponId) {
  let dx = 0, dy = 0;
  if (inp.up) dy -= 1;
  if (inp.down) dy += 1;
  if (inp.left) dx -= 1;
  if (inp.right) dx += 1;
  if (dx === 0 && dy === 0) return;
  const len = Math.hypot(dx, dy);
  dx /= len; dy /= len;
  const w = WEAPONS && WEAPONS[weaponId] ? WEAPONS[weaponId] : { speed: 220 };
  const step = w.speed * inp.dt;
  const SUB = 3;
  const subs = Math.max(1, Math.ceil(step / SUB));
  const sub = step / subs;
  for (let i = 0; i < subs; i++) {
    const nx = predicted.x + dx * sub;
    if (!circleHitsWallClient(nx, predicted.y)) predicted.x = nx;
    const ny = predicted.y + dy * sub;
    if (!circleHitsWallClient(predicted.x, ny)) predicted.y = ny;
  }
}

function getMyMouseWorld() {
  return { x: mouse.x + cam.x, y: mouse.y + cam.y };
}
function sendShoot() {
  if (!ws || ws.readyState !== 1 || !predicted) return;
  const me = snapshot.players.find(p => p.id === myId);
  if (!me || !me.alive) return;
  const m = getMyMouseWorld();
  const angle = Math.atan2(m.y - predicted.y, m.x - predicted.x);
  ws.send(JSON.stringify({ type:'shoot', angle }));
}

// ---------- Main loop ----------
let inputTimer = null;
let lastInputTime = 0;
const cam = { x: 0, y: 0 };

function startGameLoop() {
  if (inputTimer) clearInterval(inputTimer);
  lastInputTime = performance.now();
  inputTimer = setInterval(sendInputTick, 33);
  requestAnimationFrame(render);
}
function sendInputTick() {
  if (!ws || ws.readyState !== 1 || !predicted) return;
  const me = snapshot.players.find(p => p.id === myId);
  if (!me) return;
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastInputTime) / 1000);
  lastInputTime = now;
  const m = getMyMouseWorld();
  const angle = Math.atan2(m.y - predicted.y, m.x - predicted.x);
  const input = {
    seq: ++inputSeq,
    up:    !!(keys['w'] || keys['arrowup']),
    down:  !!(keys['s'] || keys['arrowdown']),
    left:  !!(keys['a'] || keys['arrowleft']),
    right: !!(keys['d'] || keys['arrowright']),
    angle, dt,
  };
  if (me.alive) {
    pendingInputs.push(input);
    applyInputLocally(input, me.weapon);
  }
  ws.send(JSON.stringify({
    type:'input', seq: input.seq,
    up: input.up, down: input.down, left: input.left, right: input.right,
    angle,
  }));
}

// ---------- Visibility polygon ----------
function tileBlocksVision(x, y) {
  if (!mapData) return false;
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (tx < 0 || tx >= mapW || ty < 0 || ty >= mapH) return true;
  const d = doorsMap.get(`${tx},${ty}`);
  if (d && !d.open) return true;
  const tile = mapData[ty][tx];
  // Walls always block vision
  if (tile === '1') return true;
  // In Siege mode, bushes also block vision (unless burned)
  if (gameMode === 'siege' && tile === '2' && !clientBurnedBushes.has(`${tx},${ty}`)) return true;
  return false;
}

function computeVisibility(px, py) {
  const pts = [];
  for (let i = 0; i < VIS_RAYS; i++) {
    const a = (i / VIS_RAYS) * Math.PI * 2;
    const dx = Math.cos(a), dy = Math.sin(a);
    let dist = VIS_RANGE;
    const step = 6;
    for (let d = step; d <= VIS_RANGE; d += step) {
      if (tileBlocksVision(px + dx * d, py + dy * d)) { dist = d; break; }
    }
    pts.push({ x: px + dx * dist, y: py + dy * dist });
  }
  return pts;
}

// ---------- Door interaction hint ----------
function updateDoorHint(px, py) {
  let best = null, bestD = Infinity;
  const R = (config && config.DOOR_INTERACT_R) || 48;
  for (const d of doorsMap.values()) {
    const cx = d.tx * TILE_SIZE + TILE_SIZE / 2;
    const cy = d.ty * TILE_SIZE + TILE_SIZE / 2;
    const dist = Math.hypot(px - cx, py - cy);
    if (dist < R && dist < bestD) { bestD = dist; best = d; }
  }
  doorHintNow = best;
}

// ---------- Render ----------
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!mapData) { requestAnimationFrame(render); return; }
  // Ensure snapshot is properly initialized before rendering
  if (!snapshot || !Array.isArray(snapshot.players)) { requestAnimationFrame(render); return; }
  const me = snapshot.players.find(p => p.id === myId);
  if (!me) { requestAnimationFrame(render); return; }

  const px = me.alive && predicted ? predicted.x : me.x;
  const py = me.alive && predicted ? predicted.y : me.y;
  cam.x = Math.max(0, Math.min(mapW * TILE_SIZE - VIEW_W, px - VIEW_W / 2));
  cam.y = Math.max(0, Math.min(mapH * TILE_SIZE - VIEW_H, py - VIEW_H / 2));
  updateDoorHint(px, py);

  // Which room (if any) is the player currently inside?
  const currentRoom = getCurrentRoomId(px, py);

  ctx.save();
  ctx.translate(-cam.x, -cam.y);

  // 1) Bright base map — always visible
  drawMapBright();
  // 1.5) Team spawn point markers
  drawTeamSpawns();
  // 2) Doors (always visible so layout reads correctly even in shadow)
  drawDoors();
  // 3) Entities — clipped so anything inside a shadowed room is hidden.
  ctx.save();
  // Siege mode doesn't use room-based clipping, only apply for CTF
  if (gameMode !== 'siege') buildVisibleClip(currentRoom);

  drawPotions();
  drawFlag();
  drawTowers();
  drawNexus();
  drawProjectiles();
  drawHooks();
  drawSwings();
  drawPickups();
  drawSpawnPoints();
  drawImpacts();
  drawSkillFx();
  drawPlayers(me);
  drawHitRings();
  drawDeflectAuras();
  drawRiverWaves();
  drawMuzzles();
  ctx.restore();

  // 4) Door hint (overlay; always visible)
  drawDoorHint();

  ctx.restore(); // pop world transform

  // 5) Shadow: every room EXCEPT the one the player stands in (CTF only)
  if (gameMode !== 'siege') applyShadow(currentRoom);

  // 6) Self-hurt vignette (screen-space)
  drawSelfHurtVignette();

  // 7) Screen-space crosshair
  drawCrosshair();

  // HUD timer
  if (snapshot.remainingMs != null) {
    const m = Math.floor(snapshot.remainingMs / 60000);
    const s = Math.floor((snapshot.remainingMs % 60000) / 1000);
    $('timer').textContent = `${m}:${s.toString().padStart(2,'0')}`;
  }
  if (killFeed.length && Date.now() - killFeed[0].t > 4000) renderKillFeed();
  requestAnimationFrame(render);
}

function drawMapBright() {
  const tx0 = Math.max(0, Math.floor(cam.x / TILE_SIZE));
  const ty0 = Math.max(0, Math.floor(cam.y / TILE_SIZE));
  const tx1 = Math.min(mapW, Math.ceil((cam.x + VIEW_W) / TILE_SIZE));
  const ty1 = Math.min(mapH, Math.ceil((cam.y + VIEW_H) / TILE_SIZE));

  const colorTheme = snapshot.colorTheme || {};
  const floorColor = colorTheme.floor || '#4d5274';
  const wallColor = colorTheme.wall || '#6e75a0';
  const outlineColor = colorTheme.outline || '#2a2e4a';

  for (let ty = ty0; ty < ty1; ty++) {
    for (let tx = tx0; tx < tx1; tx++) {
      const x = tx * TILE_SIZE, y = ty * TILE_SIZE;
      const tile = mapData[ty][tx];
      const isDoor = doorsMap.has(`${tx},${ty}`);

      if (tile === '1' && !isDoor) {
        // Wall with theme color
        ctx.fillStyle = wallColor;
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        // Highlight
        const lightColor = shadeColor(wallColor, 0.2);
        ctx.fillStyle = lightColor;
        ctx.fillRect(x, y, TILE_SIZE, 4);
        // Shadow
        const darkColor = shadeColor(wallColor, -0.3);
        ctx.fillStyle = darkColor;
        ctx.fillRect(x, y + TILE_SIZE - 3, TILE_SIZE, 3);
        // Seam
        ctx.strokeStyle = outlineColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      } else if (tile === '2') {
        // Bush (Siege mode)
        ctx.fillStyle = '#2d5a2d';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        if (clientBurnedBushes.has(`${tx},${ty}`)) {
          ctx.fillStyle = 'rgba(255,140,0,0.6)';
        } else {
          ctx.fillStyle = 'rgba(80,160,80,0.7)';
        }
        ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      } else if (tile === '3') {
        // River/Water (Siege mode)
        const wave = Math.sin(Date.now() / 800 + tx * 0.5 + ty * 0.3) * 3;
        const g = ctx.createLinearGradient(x, y + wave, x, y + TILE_SIZE + wave);
        g.addColorStop(0, '#4a9eff');
        g.addColorStop(1, '#2266cc');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        // Wave pattern
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y + 8 + wave);
        ctx.quadraticCurveTo(x + 8, y + 4 + wave, x + 16, y + 8 + wave);
        ctx.quadraticCurveTo(x + 24, y + 12 + wave, x + 32, y + 8 + wave);
        ctx.stroke();
      } else {
        // Floor with alternating pattern using theme color
        const base = floorColor;
        const alt = shadeColor(floorColor, -0.08);
        ctx.fillStyle = (tx + ty) % 2 ? alt : base;
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      }
    }
  }
}

function shadeColor(color, percent) {
  const num = parseInt(color.replace(/^#/,''), 16);
  const r = Math.max(0, Math.min(255, (num >> 16) + Math.round(2.55 * percent)));
  const g = Math.max(0, Math.min(255, ((num >> 8) & 0xFF) + Math.round(2.55 * percent)));
  const b = Math.max(0, Math.min(255, (num & 0xFF) + Math.round(2.55 * percent)));
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

function drawDoors() {
  for (const d of doorsMap.values()) {
    const x = d.tx * TILE_SIZE, y = d.ty * TILE_SIZE;
    if (d.open) {
      // open: thin door leaves at sides + visible floor in middle
      ctx.fillStyle = '#6b3e1a';
      ctx.fillRect(x + 1, y + 2, 5, TILE_SIZE - 4);
      ctx.fillRect(x + TILE_SIZE - 6, y + 2, 5, TILE_SIZE - 4);
      ctx.strokeStyle = '#3a1f0a';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1, y + 2, 5, TILE_SIZE - 4);
      ctx.strokeRect(x + TILE_SIZE - 6, y + 2, 5, TILE_SIZE - 4);
    } else {
      // closed: full panel with plank lines + handle
      ctx.fillStyle = '#8b5a2a';
      ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      ctx.strokeStyle = '#5a3110';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      // planks
      ctx.strokeStyle = '#6a3f1a';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x + 2 + (TILE_SIZE - 4) * (i / 4), y + 3);
        ctx.lineTo(x + 2 + (TILE_SIZE - 4) * (i / 4), y + TILE_SIZE - 3);
        ctx.stroke();
      }
      // handle
      ctx.fillStyle = '#ffd864';
      ctx.beginPath();
      ctx.arc(x + TILE_SIZE - 8, y + TILE_SIZE / 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawDoorHint() {
  if (!doorHintNow) return;
  const d = doorHintNow;
  const cx = d.tx * TILE_SIZE + TILE_SIZE / 2;
  const cy = d.ty * TILE_SIZE - 6;
  const text = `[F] ${d.open ? '닫기' : '열기'}`;
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 14;
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillRect(cx - w/2, cy - 14, w, 18);
  ctx.strokeStyle = '#ffcc44';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - w/2 + 0.5, cy - 14 + 0.5, w - 1, 17);
  ctx.fillStyle = '#ffcc44';
  ctx.fillText(text, cx, cy);
}

function drawPotions() {
  if (!Array.isArray(snapshot.potions)) return;
  const now = Date.now();
  for (const pot of snapshot.potions) {
    if (!pot.active) continue;
    const pulse = 1 + Math.sin(now / 200) * 0.1;
    ctx.fillStyle = '#22aa44';
    ctx.strokeStyle = '#88ffaa';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pot.x, pot.y, 10 * pulse, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pot.x - 5, pot.y); ctx.lineTo(pot.x + 5, pot.y);
    ctx.moveTo(pot.x, pot.y - 5); ctx.lineTo(pot.x, pot.y + 5);
    ctx.stroke();
    const g = ctx.createRadialGradient(pot.x, pot.y, 4, pot.x, pot.y, 24);
    g.addColorStop(0, 'rgba(100, 255, 150, 0.4)');
    g.addColorStop(1, 'rgba(100, 255, 150, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(pot.x - 24, pot.y - 24, 48, 48);
  }
}

function drawProjectiles() {
  if (!Array.isArray(snapshot.projectiles)) return;
  for (const pr of snapshot.projectiles) {
    const w = (WEAPONS && WEAPONS[pr.weapon]) || {};
    const r = w.bulletRadius || 4;
    const color = w.bulletColor || '#ffcc55';
    // tracer trail
    if (pr._prevX != null) {
      const grad = ctx.createLinearGradient(pr._prevX, pr._prevY, pr.x, pr.y);
      grad.addColorStop(0, color + '00');
      grad.addColorStop(1, color);
      ctx.strokeStyle = grad;
      ctx.lineWidth = r * 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pr._prevX, pr._prevY);
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
    }
    // bullet head + glow
    const g = ctx.createRadialGradient(pr.x, pr.y, 1, pr.x, pr.y, r * 3);
    g.addColorStop(0, color);
    g.addColorStop(0.4, color + 'aa');
    g.addColorStop(1, color + '00');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, r * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSwings() {
  const now = Date.now();
  for (let i = swingFx.length - 1; i >= 0; i--) {
    const s = swingFx[i];
    const age = now - s.t;
    if (age > 220) { swingFx.splice(i, 1); continue; }
    const alpha = 1 - age / 220;
    const half = s.arc / 2;
    ctx.fillStyle = `rgba(200, 220, 255, ${alpha * 0.35})`;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, s.range, s.angle - half, s.angle + half);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(220, 240, 255, ${alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.range, s.angle - half, s.angle + half);
    ctx.stroke();
  }
}

function drawMuzzles() {
  const now = Date.now();
  for (let i = muzzleFx.length - 1; i >= 0; i--) {
    const m = muzzleFx[i];
    const age = now - m.t;
    if (age > 80) { muzzleFx.splice(i, 1); continue; }
    const alpha = 1 - age / 80;
    const fx = m.x + Math.cos(m.angle) * 18;
    const fy = m.y + Math.sin(m.angle) * 18;
    const g = ctx.createRadialGradient(fx, fy, 1, fx, fy, 14);
    g.addColorStop(0, `rgba(255, 230, 150, ${alpha})`);
    g.addColorStop(1, 'rgba(255, 230, 150, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(fx, fy, 14, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Expanding rings at hit positions — yellow, very visible
function drawHitRings() {
  const now = Date.now();
  for (let i = hitRingFx.length - 1; i >= 0; i--) {
    const h = hitRingFx[i];
    const age = now - h.t;
    if (age > 320) { hitRingFx.splice(i, 1); continue; }
    const a = 1 - age / 320;
    const r1 = 12 + age * 0.16;
    const r2 = 18 + age * 0.22;
    ctx.strokeStyle = `rgba(255, 230, 80, ${a})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(h.x, h.y, r1, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(255, 120, 60, ${a * 0.7})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(h.x, h.y, r2, 0, Math.PI * 2); ctx.stroke();
    // tiny center spark
    ctx.fillStyle = `rgba(255, 255, 200, ${a})`;
    ctx.beginPath(); ctx.arc(h.x, h.y, 3, 0, Math.PI * 2); ctx.fill();
  }
}

// Screen-space red vignette when local player takes damage
function drawSelfHurtVignette() {
  const now = Date.now();
  if (selfHurtUntil <= now) return;
  const r = (selfHurtUntil - now) / 350;
  // central fill
  ctx.fillStyle = `rgba(255, 30, 30, ${r * 0.10})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // edge vignette
  const g = ctx.createRadialGradient(
    canvas.width / 2, canvas.height / 2, 80,
    canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) * 0.7
  );
  g.addColorStop(0, 'rgba(255, 0, 0, 0)');
  g.addColorStop(1, `rgba(180, 0, 0, ${r * 0.55})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawImpacts() {
  const now = Date.now();
  for (let i = impactFx.length - 1; i >= 0; i--) {
    const im = impactFx[i];
    const age = now - im.t;
    if (age > 260) { impactFx.splice(i, 1); continue; }
    const alpha = 1 - age / 260;
    const r = 3 + age / 25;
    ctx.fillStyle = `rgba(255, 200, 100, ${alpha})`;
    ctx.beginPath();
    ctx.arc(im.x, im.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 230, 160, ${alpha})`;
    ctx.lineWidth = 1.5;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + age / 60;
      ctx.beginPath();
      ctx.moveTo(im.x + Math.cos(a) * r, im.y + Math.sin(a) * r);
      ctx.lineTo(im.x + Math.cos(a) * (r + 6), im.y + Math.sin(a) * (r + 6));
      ctx.stroke();
    }
  }
}

function drawPickups() {
  const now = Date.now();
  for (let i = pickupFx.length - 1; i >= 0; i--) {
    const p = pickupFx[i];
    const age = now - p.t;
    if (age > 500) { pickupFx.splice(i, 1); continue; }
    const alpha = 1 - age / 500;
    const radius = 14 + age / 10;
    ctx.strokeStyle = `rgba(120, 255, 160, ${alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(180, 255, 200, ${alpha})`;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('+50', p.x, p.y - 16 - age / 12);
  }
}

function drawTeamSpawns() {
  // Draw fixed spawn point markers for both teams
  const blueSpawn = { x: 64, y: 480 };
  const redSpawn = { x: 1216, y: 96 };

  const now = Date.now();
  const pulse = (Math.sin((now / 1500) * Math.PI * 2) + 1) / 2;  // 0 to 1

  // Draw spawn markers with subtle pulsing
  const drawSpawnMarker = (pos, color, label) => {
    const alpha = 0.3 + pulse * 0.2;
    const radius = 28;

    // Inner circle
    ctx.fillStyle = color.replace(')', `, ${alpha})`).replace('rgb', 'rgba');
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Border
    ctx.strokeStyle = color.replace(')', `, ${alpha + 0.3})`).replace('rgb', 'rgba');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Label
    ctx.fillStyle = color;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, pos.x, pos.y - 40);
  };

  drawSpawnMarker(blueSpawn, 'rgba(68, 136, 255', 'BLUE SPAWN');
  drawSpawnMarker(redSpawn, 'rgba(255, 68, 68', 'RED SPAWN');
}

function drawSpawnPoints() {
  const now = Date.now();
  // Draw spawn circles for players who are respawning
  for (const p of snapshot.players) {
    if (p.alive) continue;  // Only show for dead players (respawning)
    const respawnIn = Math.max(0, p.respawnIn || 0);
    if (respawnIn <= 0) continue;  // Already respawned or no respawn time

    const pulse = Math.sin((now / 300) * Math.PI * 2) * 0.5 + 0.5;
    const radius = 22 + pulse * 8;
    const alpha = 0.6 + pulse * 0.2;

    // Outer glow ring
    ctx.strokeStyle = `rgba(100, 200, 255, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Inner circle
    ctx.fillStyle = `rgba(100, 200, 255, ${alpha * 0.3})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius * 0.6, 0, Math.PI * 2);
    ctx.fill();

    // Respawn countdown text
    const sec = Math.ceil(respawnIn / 1000);
    ctx.fillStyle = '#66ccff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${sec}s`, p.x, p.y + 4);
  }
}

function drawTowers() {
  if (!snapshot.towers || gameMode !== 'siege') return;
  const now = Date.now();
  for (const t of snapshot.towers) {
    if (!t.alive) continue;
    const sx = t.x, sy = t.y;
    const teamColor = t.team === 'BLUE' ? '#3399ff' : '#ff4433';
    const angle = t.angle || 0;
    const hpRatio = t.hp / t.maxHp;

    if (t.tier === 'guard') {
      // ===== Guard 포탑 (48×48, 마름모 심볼) =====
      // 외부 두꺼운 테두리 (glow)
      ctx.strokeStyle = t.team === 'BLUE' ? '#88ddff' : '#ffaa66';
      ctx.lineWidth = 5;
      ctx.strokeRect(sx - 24, sy - 24, 48, 48);

      // 내부 배경
      ctx.fillStyle = '#111';
      ctx.fillRect(sx - 22, sy - 22, 44, 44);

      // 중앙 마름모 (guard 구분 심볼)
      ctx.fillStyle = t.team === 'BLUE' ? '#3399ff' : '#ff6633';
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-10, -10, 20, 20);
      ctx.restore();

      // 포신 (굵고 김)
      const barrelLength = 26;
      const barrelX = sx + Math.cos(angle) * barrelLength;
      const barrelY = sy + Math.sin(angle) * barrelLength;
      ctx.strokeStyle = t.team === 'BLUE' ? '#88ddff' : '#ffaa66';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(barrelX, barrelY);
      ctx.stroke();

      // HP 바
      ctx.fillStyle = '#333';
      ctx.fillRect(sx - 24, sy - 32, 48, 6);
      if (hpRatio > 0.5) ctx.fillStyle = '#44ff44';
      else if (hpRatio > 0.25) ctx.fillStyle = '#ffaa00';
      else ctx.fillStyle = '#ff3333';
      ctx.fillRect(sx - 24, sy - 32, 48 * hpRatio, 6);
    } else {
      // ===== 일반 포탑 (40×40) =====
      // Outer ring (team color)
      ctx.strokeStyle = teamColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(sx - 20, sy - 20, 40, 40);

      // Inner box (dark)
      ctx.fillStyle = '#222';
      ctx.fillRect(sx - 18, sy - 18, 36, 36);

      // Barrel (gun pointing direction)
      const barrelLength = 22;
      const barrelX = sx + Math.cos(angle) * barrelLength;
      const barrelY = sy + Math.sin(angle) * barrelLength;
      ctx.strokeStyle = shadeColor(teamColor, 0.3);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(barrelX, barrelY);
      ctx.stroke();

      // HP bar
      ctx.fillStyle = '#333';
      ctx.fillRect(sx - 20, sy - 28, 40, 5);
      if (hpRatio > 0.5) ctx.fillStyle = '#44ff44';
      else if (hpRatio > 0.25) ctx.fillStyle = '#ffaa00';
      else ctx.fillStyle = '#ff3333';
      ctx.fillRect(sx - 20, sy - 28, 40 * hpRatio, 5);
    }
  }
}

function drawNexus() {
  if (!snapshot.nexus || gameMode !== 'siege') {
    console.log('[drawNexus] Early return:', { nexusExists: !!snapshot.nexus, gameMode });
    return;
  }

  for (const [team, nx] of Object.entries(snapshot.nexus)) {
    if (!nx.x || !nx.y) {
      console.log(`[drawNexus] Missing coords for ${team}:`, nx);
      continue;
    }
    const sx = nx.x, sy = nx.y;  // 서버에서 받은 실제 좌표 사용
    const teamColor = team === 'BLUE' ? '#0066ff' : '#ff0000';

    // Nexus circle
    ctx.strokeStyle = teamColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 30, 0, Math.PI * 2);
    ctx.stroke();

    // Inner glow
    ctx.fillStyle = `rgba(100,100,255,0.2)`;
    ctx.beginPath();
    ctx.arc(sx, sy, 28, 0, Math.PI * 2);
    ctx.fill();

    // HP text
    const hpPct = Math.ceil((nx.hp / nx.maxHp) * 100);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(`${hpPct}%`, sx, sy + 5);
  }

  // 방패 이펙트 (guard 포탑이 살아있어서 차단됨)
  const now = Date.now();
  for (let i = nexusShieldFx.length - 1; i >= 0; i--) {
    const fx = nexusShieldFx[i];
    const age = now - fx.t;
    if (age > 500) { nexusShieldFx.splice(i, 1); continue; }
    const a = 1 - age / 500;
    const pos = snapshot.nexus[fx.team];
    if (!pos) continue;
    const sx = pos.x, sy = pos.y;
    ctx.strokeStyle = `rgba(255, 80, 80, ${a})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 30 + age * 0.06, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawRiverWaves() {
  if (gameMode !== 'siege') return;
  const now = Date.now();
  // Clean up old waves
  for (let i = riverWaveFx.length - 1; i >= 0; i--) {
    if (now - riverWaveFx[i].t > 800) {
      riverWaveFx.splice(i, 1);
    }
  }

  for (const w of riverWaveFx) {
    const p = (now - w.t) / 800;  // 0 to 1
    const r = p * 40;
    const alpha = 1 - p;
    ctx.strokeStyle = `rgba(180,220,255,${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function isPlayerVisible(p) {
  if (!p) return false;
  const isMe = p.id === myId;
  // Always see yourself
  if (isMe) return true;
  // In single-player modes, see everyone. In multi, only see yourself and teammates
  if (myTeam && p.team === myTeam) return true;
  // In Siege mode, check bush hiding and reveal mechanics
  if (gameMode === 'siege') {
    // If recently revealed by being hit, show them
    if (revealedPlayers.has(p.id) && Date.now() < revealedPlayers.get(p.id)) return true;
    // If in an unburned bush, hide them
    const tx = Math.floor(p.x / TILE_SIZE);
    const ty = Math.floor(p.y / TILE_SIZE);
    // Bounds check before accessing mapData
    if (mapData && ty >= 0 && ty < mapH && tx >= 0 && tx < mapW &&
        mapData[ty][tx] === '2' && !clientBurnedBushes.has(`${tx},${ty}`)) {
      return false;
    }
  }
  return true;
}

function drawPlayers(me) {
  const now = Date.now();
  for (const p of snapshot.players) {
    if (!p.alive) continue;
    if (!isPlayerVisible(p)) continue;
    const isMe = p.id === myId;
    const x = isMe && predicted ? predicted.x : p.x;
    const y = isMe && predicted ? predicted.y : p.y;
    const w = (WEAPONS && WEAPONS[p.weapon]) || { type:'projectile' };

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw character using renderer
    const characterId = p.characterId || 'cowboy';
    const isMoving = Math.abs(p.vx || 0) > 0.1 || Math.abs(p.vy || 0) > 0.1;

    if (renderer && typeof renderer.drawCharacter === 'function') {
      // Map mouse position to direction (all characters face mouse pointer)
      const mouseWorldX = mouse.x + cam.x;
      const mouseWorldY = mouse.y + cam.y;
      const dx = mouseWorldX - p.x;
      const dy = mouseWorldY - p.y;
      const mouseAngle = Math.atan2(dy, dx);

      const angleNorm = mouseAngle / (2 * Math.PI);
      const dirIndex = Math.round(angleNorm * 8) % 8;
      const directions = ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'];
      const direction = directions[dirIndex];
      renderer.drawCharacter(x, y, characterId, direction, isMoving, p.team, p.name, isMe, p.id, mouseAngle);
    }

    // Character border for team identification
    const charRadius = (SPRITES?.characters?.[characterId]?.metadata?.radius) || 12;
    const flashUntil = damageFlashUntil.get(p.id) || 0;
    const flashing = flashUntil > now;

    if (flashing) {
      // Damage flash overlay — white flash on hit
      const flashPhase = Math.max(0, (flashUntil - now) / 220);
      ctx.fillStyle = `rgba(255, 255, 255, ${flashPhase * 0.85})`;
      ctx.beginPath();
      ctx.arc(x, y, charRadius, 0, Math.PI * 2);
      ctx.fill();
      // Bright yellow border during hit
      ctx.strokeStyle = '#ffe040';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, charRadius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Normal team-based border with animation
      let borderColor = '#ffffff';  // 기본값
      if (p.team === myTeam) {
        borderColor = '#ffffff';  // 아군 - 흰색
      } else if (p.team) {
        borderColor = '#ff4444';  // 적 - 빨간색
      }

      // Pulsing alpha animation: 0 → 1 → 0 over 1.5 seconds
      const pulsePhase = (now % 1500) / 1500;  // 0 to 1
      const pulseAlpha = Math.sin(pulsePhase * Math.PI);  // smooth sine wave

      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);  // 점선: 4px 선, 3px 공백
      ctx.lineDashOffset = -(now / 20);  // 회전 효과
      ctx.strokeStyle = borderColor.replace(')', `, ${pulseAlpha * 0.8})`).replace('rgb', 'rgba');

      ctx.beginPath();
      ctx.arc(x, y, charRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);  // 점선 해제
    }

    // Me indicator: green outer ring
    if (isMe) {
      ctx.strokeStyle = '#44ff88';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, charRadius + 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Flag carrier marker: small flag icon above head
    if (snapshot.flag && snapshot.flag.carrierId === p.id) {
      drawFlagIcon(x, y - 26, 1.0);
    }

    // Weapon (use fallback drawing for now, sprite rendering to be implemented)
    drawWeapon(x, y, p.angle, p.weapon, p.id);

    // Name + weapon icon (team-colored)
    if (isMe) {
      ctx.fillStyle = '#fff';  // 자신 - 흰색
    } else if (p.team === myTeam) {
      ctx.fillStyle = '#4488ff';  // 아군 - 파랑색
    } else {
      ctx.fillStyle = '#ff4444';  // 적군 - 빨강색
    }
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${p.name}${p.isBot ? ' 🤖' : ''} ${(w && w.icon) || ''}`, x, y - 20);

    // Other player HP/AR bars
    if (!isMe) {
      const bw = 30;
      // HP
      ctx.fillStyle = '#222';
      ctx.fillRect(x - bw/2, y - 16, bw, 3);
      ctx.fillStyle = p.hp > 50 ? '#44dd44' : (p.hp > 25 ? '#ddaa44' : '#dd4444');
      ctx.fillRect(x - bw/2, y - 16, bw * (Math.max(0, p.hp) / 100), 3);
      // AR
      const arMax = (config && config.PLAYER_ARMOR_MAX) || 100;
      const ar = Math.max(0, p.armor || 0);
      if (ar > 0) {
        ctx.fillStyle = '#1a3540';
        ctx.fillRect(x - bw/2, y - 12, bw, 2);
        ctx.fillStyle = '#66c2ff';
        ctx.fillRect(x - bw/2, y - 12, bw * (ar / arMax), 2);
      }
    }
  }
}

// Top-down weapon drawing. Centered on player, rotated to facing angle.
// Recoil pulls guns back along their axis when firing; katana sweeps an arc.
function drawWeapon(x, y, angle, weaponId, playerId) {
  const action = weaponActionAt.get(playerId) || {};
  const now = Date.now();
  // Recoil: weapon kicks back briefly after each shot (peak 4px, decays 120ms)
  let recoil = 0;
  if (action.fire) {
    const dt = now - action.fire;
    if (dt < 120) recoil = Math.max(0, (1 - dt / 120)) * 4;
  }
  // Swing: katana sweeps through ±60° over 200ms after each swing event
  let swingPhase = -1;
  if (weaponId === 'katana' && action.swing) {
    const dt = now - action.swing;
    if (dt < 200) swingPhase = dt / 200; // 0 → 1
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  if (weaponId === 'pistol') {
    // Top-down: short body + short barrel, no side-view grip
    // Body (slide/frame)
    ctx.fillStyle = '#3a3d4d';
    ctx.fillRect(4 - recoil, -2.5, 5, 5);
    ctx.strokeStyle = '#1d1f28';
    ctx.lineWidth = 0.7;
    ctx.strokeRect(4 - recoil, -2.5, 5, 5);
    // Barrel
    ctx.fillStyle = '#5a5d6a';
    ctx.fillRect(9 - recoil, -1.4, 9, 2.8);
    ctx.strokeRect(9 - recoil, -1.4, 9, 2.8);
    // Muzzle
    ctx.fillStyle = '#0e0f17';
    ctx.fillRect(17 - recoil, -1.6, 1.5, 3.2);
    // Tiny front sight
    ctx.fillStyle = '#1d1f28';
    ctx.fillRect(15 - recoil, -2.7, 0.9, 0.7);
  }
  else if (weaponId === 'rifle') {
    // Top-down: stock behind player, receiver, long barrel, scope on top
    // Stock
    ctx.fillStyle = '#6b3e1a';
    ctx.fillRect(-12 - recoil, -2.5, 7, 5);
    ctx.strokeStyle = '#3a1f0a';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(-12 - recoil, -2.5, 7, 5);
    // Receiver
    ctx.fillStyle = '#2c2e3a';
    ctx.fillRect(-5 - recoil, -3, 10, 6);
    ctx.strokeStyle = '#0e0f17';
    ctx.strokeRect(-5 - recoil, -3, 10, 6);
    // Scope (visible above-from-top)
    ctx.fillStyle = '#1a1c25';
    ctx.fillRect(-2 - recoil, -4.5, 6, 1.5);
    ctx.fillStyle = '#4554a0';
    ctx.fillRect(-1 - recoil, -4.2, 1.2, 0.9);
    // Long barrel
    ctx.fillStyle = '#3c3e4a';
    ctx.fillRect(5 - recoil, -1.4, 22, 2.8);
    ctx.strokeStyle = '#0e0f17';
    ctx.strokeRect(5 - recoil, -1.4, 22, 2.8);
    // Muzzle
    ctx.fillStyle = '#0e0f17';
    ctx.fillRect(26 - recoil, -1.6, 1.5, 3.2);
  }
  else if (weaponId === 'katana') {
    // Top-down: handle just past player, tsuba bar, long thin blade.
    // Swing sweeps the entire weapon ±60° around player center.
    if (swingPhase >= 0) {
      const swingAngle = (swingPhase - 0.5) * (Math.PI * 2 / 3); // -60° → +60°
      ctx.rotate(swingAngle);
    }
    // Handle
    ctx.fillStyle = '#2c2419';
    ctx.fillRect(2, -1.6, 6, 3.2);
    ctx.strokeStyle = '#1a1209';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(2, -1.6, 6, 3.2);
    // Tsuba (guard)
    ctx.fillStyle = '#c8a23a';
    ctx.fillRect(7.5, -3.6, 1.6, 7.2);
    ctx.strokeStyle = '#6a4c10';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(7.5, -3.6, 1.6, 7.2);
    // Blade body
    const grad = ctx.createLinearGradient(9, 0, 32, 0);
    grad.addColorStop(0, '#d0d6e8');
    grad.addColorStop(0.6, '#ffffff');
    grad.addColorStop(1, '#a8b0c8');
    ctx.fillStyle = grad;
    ctx.fillRect(9.2, -1.6, 22.5, 3.2);
    // Blade tip
    ctx.beginPath();
    ctx.moveTo(31.7, -1.6);
    ctx.lineTo(35.5, 0);
    ctx.lineTo(31.7, 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7a8090';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(9.2, -1.6);
    ctx.lineTo(31.7, -1.6);
    ctx.lineTo(35.5, 0);
    ctx.lineTo(31.7, 1.6);
    ctx.lineTo(9.2, 1.6);
    ctx.closePath();
    ctx.stroke();
    // Edge highlight
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(10, -1.0);
    ctx.lineTo(31, -0.4);
    ctx.stroke();
    // Active swing — leading-edge motion blur
    if (swingPhase >= 0) {
      const a = 1 - swingPhase;
      ctx.strokeStyle = `rgba(200, 230, 255, ${a * 0.55})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(34, 0);
      ctx.stroke();
    }
  }

  ctx.restore();
}

// Which room does the player currently occupy?
// Returns the room id, or undefined if the player is in open area.
// Standing on an open-door wall tile counts as being in the adjacent room.
function getCurrentRoomId(px, py) {
  const tx = Math.floor(px / TILE_SIZE);
  const ty = Math.floor(py / TILE_SIZE);
  const direct = tileRoomId.get(`${tx},${ty}`);
  if (direct !== undefined) return direct;
  // Player on a wall tile (an open door) — pick the closest room neighbor.
  if (mapData && mapData[ty] && mapData[ty][tx] === '1') {
    let best, bestD = Infinity;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = tx + dx, ny = ty + dy;
      const r = tileRoomId.get(`${nx},${ny}`);
      if (r === undefined) continue;
      const cx = nx * TILE_SIZE + TILE_SIZE / 2;
      const cy = ny * TILE_SIZE + TILE_SIZE / 2;
      const d = Math.hypot(px - cx, py - cy);
      if (d < bestD) { bestD = d; best = r; }
    }
    return best;
  }
  return undefined;
}

// Clip path = entire viewport MINUS tiles of any shadowed room.
// Anything drawn inside the clip won't appear in a shadowed room.
function buildVisibleClip(currentRoom) {
  ctx.beginPath();
  ctx.rect(cam.x - 50, cam.y - 50, VIEW_W + 100, VIEW_H + 100);
  for (const room of roomsList) {
    if (room.id === currentRoom) continue;
    for (const [tx, ty] of room.tiles) {
      ctx.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
  }
  ctx.clip('evenodd');
}

// Shadow every room except the one the player is in.
function applyShadow(currentRoom) {
  if (!roomsList || roomsList.length === 0) return;
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = `rgba(0, 0, 0, ${SHADOW_ALPHA})`;
  ctx.beginPath();
  for (const room of roomsList) {
    if (room.id === currentRoom) continue;
    for (const [tx, ty] of room.tiles) {
      ctx.rect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
  }
  ctx.fill();
  ctx.restore();
}

function applyVignette() {
  const g = ctx.createRadialGradient(
    VIEW_W/2, VIEW_H/2, VIS_RANGE * 0.55,
    VIEW_W/2, VIEW_H/2, VIS_RANGE * 1.0
  );
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

// ---------- Skill UI (bottom-left HUD) ----------
const SKILL_LABEL = {
  pistol: { Q: 'POWER', E: 'KICK' },
  rifle:  { Q: 'BURST', E: 'HOOK' },
  sword:  { Q: 'DASH',  E: 'DEFLECT' },
};
const SKILL_ICON = {
  pistol: { Q: '🔥', E: '🦵' },
  rifle:  { Q: '⚡', E: '🪝' },
  sword:  { Q: '💨', E: '🛡️' },
};

function updateSkillUI(me) {
  const cds = me.skillCD || {};
  const now = Date.now();
  const slots = ['ROLL', 'Q', 'E'];
  for (const slot of slots) {
    const el = document.querySelector(`.skill-slot[data-slot="${slot}"]`);
    if (!el) continue;
    const ready = (cds[slot] || 0) - now;
    if (slot !== 'ROLL') {
      const iconEl = el.querySelector('.skill-icon');
      const nameEl = el.querySelector('.skill-name');
      const map = SKILL_ICON[me.weapon] || {};
      const nm = SKILL_LABEL[me.weapon] || {};
      iconEl.textContent = map[slot] || '✨';
      nameEl.textContent = nm[slot] || '-';
    }
    if (ready > 0) {
      el.classList.add('cooling');
      el.classList.remove('ready');
      el.querySelector('.skill-cd').textContent = (ready / 1000).toFixed(1);
    } else {
      el.classList.remove('cooling');
      el.classList.add('ready');
    }
  }
}

// ---------- Skill / hook visuals ----------
// Reusable gold flag icon used both for dropped flag and carrier marker
function drawFlagIcon(cx, cy, scale = 1) {
  const s = scale;
  // pole
  ctx.fillStyle = '#3a2f1a';
  ctx.fillRect(cx - 1 * s, cy - 12 * s, 2 * s, 22 * s);
  // cloth
  ctx.fillStyle = '#ffcc44';
  ctx.beginPath();
  ctx.moveTo(cx + 1 * s, cy - 11 * s);
  ctx.lineTo(cx + 12 * s, cy - 8 * s);
  ctx.lineTo(cx + 8 * s, cy - 4 * s);
  ctx.lineTo(cx + 12 * s, cy + 0 * s);
  ctx.lineTo(cx + 1 * s, cy - 2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#8a5a10';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

function drawFlag() {
  const f = snapshot.flag;
  if (!f || f.carrierId) return; // carrier draws their own marker
  // gentle pulse for visibility
  const t = Date.now() / 300;
  const pulse = 1 + Math.sin(t) * 0.08;
  // ground glow
  const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, 28);
  g.addColorStop(0, 'rgba(255, 220, 100, 0.45)');
  g.addColorStop(1, 'rgba(255, 220, 100, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(f.x - 28, f.y - 28, 56, 56);
  drawFlagIcon(f.x, f.y + 4, pulse);
}

function drawHooks() {
  for (const h of (snapshot.hooks || [])) {
    const owner = snapshot.players.find(p => p.id === h.ownerId);
    if (!owner) continue;
    // Chain
    ctx.strokeStyle = h.attached ? '#ffcc44' : '#cccccc';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(owner.x, owner.y);
    ctx.lineTo(h.x, h.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Hook head
    ctx.fillStyle = h.attached ? '#ffaa22' : '#888';
    ctx.beginPath();
    ctx.arc(h.x, h.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawDeflectAuras() {
  const now = Date.now();
  for (const p of snapshot.players) {
    if (!p.alive) continue;
    if (!p.deflectUntil || p.deflectUntil <= now) continue;
    const remaining = p.deflectUntil - now;
    const alpha = Math.min(0.5, remaining / 800);
    const cfg = (SKILLS && SKILLS.SWORD_E) || { arcDeg: 100 };
    const half = (cfg.arcDeg * Math.PI / 180) / 2;
    // Arc shield
    ctx.fillStyle = `rgba(110, 200, 255, ${alpha * 0.4})`;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.arc(p.x, p.y, 38, p.deflectAngle - half, p.deflectAngle + half);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = `rgba(180, 230, 255, ${alpha + 0.3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 38, p.deflectAngle - half, p.deflectAngle + half);
    ctx.stroke();
  }
}

function drawSkillFx() {
  const now = Date.now();
  for (let i = skillFx.length - 1; i >= 0; i--) {
    const fx = skillFx[i];
    const age = now - fx.t;
    if (fx.kind === 'pistol-e') {
      if (age > 200) { skillFx.splice(i, 1); continue; }
      const a = 1 - age / 200;
      const reach = 56 * (0.3 + 0.7 * (age / 200));
      const ex = fx.x + Math.cos(fx.angle) * reach;
      const ey = fx.y + Math.sin(fx.angle) * reach;
      ctx.strokeStyle = `rgba(255, 220, 80, ${a})`;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx.x, fx.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 200, 80, ${a})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'sword-q' || fx.kind === 'roll') {
      if (age > 350) { skillFx.splice(i, 1); continue; }
      const a = 1 - age / 350;
      const len = 24 + age / 6;
      const tx = fx.x - Math.cos(fx.angle) * len;
      const ty = fx.y - Math.sin(fx.angle) * len;
      const g = ctx.createLinearGradient(fx.x, fx.y, tx, ty);
      const col = fx.kind === 'sword-q' ? '180, 220, 255' : '255, 220, 140';
      g.addColorStop(0, `rgba(${col}, ${a * 0.7})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx.x, fx.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    } else if (fx.kind === 'deflect') {
      // deflect는 drawDeflectAuras()에서 플레이어 상태로 렌더링되므로 여기서는 제거만
      if (age > 300) skillFx.splice(i, 1);
    } else if (fx.kind === 'rifle-e') {
      // Hook launch effect
      if (age > 200) { skillFx.splice(i, 1); continue; }
      const a = 1 - age / 200;
      const reach = 80 * (age / 200);
      const ex = fx.x + Math.cos(fx.angle) * reach;
      const ey = fx.y + Math.sin(fx.angle) * reach;
      ctx.strokeStyle = `rgba(100, 150, 200, ${a})`;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx.x, fx.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = `rgba(150, 180, 220, ${a})`;
      ctx.beginPath();
      ctx.arc(ex, ey, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (fx.kind === 'pistol-q') {
      // Multi-shot burst effect
      if (age > 250) { skillFx.splice(i, 1); continue; }
      const a = 1 - age / 250;
      for (let j = 0; j < 5; j++) {
        const ang = fx.angle + (j - 2) * 0.3;
        const reach = 40 + age / 4;
        const ex = fx.x + Math.cos(ang) * reach;
        const ey = fx.y + Math.sin(ang) * reach;
        ctx.fillStyle = `rgba(255, 200, 100, ${a * 0.6})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 4 - j * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (fx.kind === 'rifle-q') {
      // Rapid fire boost effect
      if (age > 250) { skillFx.splice(i, 1); continue; }
      const a = 1 - age / 250;
      const r1 = 15 + age / 8;
      const r2 = 25 + age / 5;
      ctx.strokeStyle = `rgba(100, 200, 255, ${a * 0.6})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(100, 200, 255, ${a * 0.3})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (age > 600) {
      skillFx.splice(i, 1);
    }
  }
}

function drawCrosshair() {
  ctx.strokeStyle = '#ff4444';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(mouse.x - 8, mouse.y); ctx.lineTo(mouse.x - 3, mouse.y);
  ctx.moveTo(mouse.x + 3, mouse.y); ctx.lineTo(mouse.x + 8, mouse.y);
  ctx.moveTo(mouse.x, mouse.y - 8); ctx.lineTo(mouse.x, mouse.y - 3);
  ctx.moveTo(mouse.x, mouse.y + 3); ctx.lineTo(mouse.x, mouse.y + 8);
  ctx.stroke();
}

// ---------- Ingame Shop Functions ----------
function toggleIngameShop() {
  ingameShopOpen = !ingameShopOpen;
  const panel = $('ingame-shop');
  if (ingameShopOpen) {
    panel.classList.remove('hidden');
    activeShopSlot = 'ring';
    lastRenderedGold = -1;  // 강제 재렌더링
    lastRenderedSlot = null;
    renderIngameShopGrid();
    // 초기 탭 활성화
    document.querySelectorAll('.ishop-tab').forEach(t => t.classList.remove('active'));
    document.querySelector('.ishop-tab[data-slot="ring"]')?.classList.add('active');

    // 탭 클릭 핸들러 등록 (매번 재등록)
    document.querySelectorAll('.ishop-tab').forEach(btn => {
      btn.onclick = (e) => {
        activeShopSlot = e.target.dataset.slot;
        lastRenderedSlot = null;  // 강제 재렌더링
        document.querySelectorAll('.ishop-tab').forEach(t => t.classList.remove('active'));
        e.target.classList.add('active');
        renderIngameShopGrid();
      };
    });
  } else {
    panel.classList.add('hidden');
  }
}

function renderIngameShopGrid() {
  const grid = $('ingame-shop-grid');
  grid.innerHTML = '';

  const items = INGAME_ITEMS.filter(item => item.slot === activeShopSlot);

  for (const item of items) {
    const card = document.createElement('div');
    card.className = 'ishop-item';

    if (myEquippedItems[item.slot] === item.id) {
      card.classList.add('equipped');
    }
    if (myGold < item.priceGold) {
      card.classList.add('unaffordable');
    }

    let statText = '';
    if (item.stat) {
      if (item.stat.mode === 'percent') {
        statText = `${item.stat.type} +${Math.round(item.stat.value * 100)}%`;
      } else {
        statText = `${item.stat.type} +${item.stat.value}`;
      }
    }

    card.innerHTML = `
      <div class="ishop-item-icon">${item.icon}</div>
      <div class="ishop-item-name">${item.name}</div>
      <div class="ishop-item-stat">${statText}</div>
      <div class="ishop-item-price">${item.priceGold} 골드</div>
    `;

    card.onclick = () => buyIngameItem(item.id);
    grid.appendChild(card);
  }
}

function buyIngameItem(itemId) {
  if (!ws || ws.readyState !== 1) {
    console.error('[SHOP] WebSocket not ready:', ws?.readyState);
    return;
  }
  console.log('[SHOP] 구매 요청 전송:', itemId, '보유 골드:', myGold);
  ws.send(JSON.stringify({ type: 'shop_buy', itemId }));
}

function onShopResult(msg) {
  console.log('[SHOP] 구매 성공:', msg);
  myGold = msg.gold || 0;
  myEquippedItems = msg.equippedItems || {};
  console.log('[SHOP] 업데이트됨 - 골드:', myGold, '장비:', myEquippedItems);
  $('hud-gold-val').textContent = myGold;
  $('ingame-shop-gold').textContent = '💰 ' + myGold;
  renderIngameShopGrid();
  $('ingame-shop-msg').textContent = '구매 완료!';
  $('ingame-shop-msg').style.color = '#44dd44';
  setTimeout(() => {
    $('ingame-shop-msg').textContent = '';
  }, 1500);
}

function onShopError(msg) {
  const reasonMap = {
    'unknown_item': '알 수 없는 아이템',
    'not_enough_gold': '골드 부족',
  };
  const errMsg = reasonMap[msg.reason] || msg.reason || '오류 발생';
  $('ingame-shop-msg').textContent = errMsg;
  $('ingame-shop-msg').style.color = '#ff8844';
}

function showGoldToast(text) {
  const toast = document.createElement('div');
  toast.className = 'gold-toast';
  toast.textContent = text;
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s ease-out';
    setTimeout(() => toast.remove(), 300);
  }, 1500);
}

// 상점 닫기 버튼 핸들러 (별도 처리)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    const closeBtn = $('btn-ingame-shop-close');
    if (closeBtn) closeBtn.onclick = () => toggleIngameShop();
  });
} else {
  const closeBtn = $('btn-ingame-shop-close');
  if (closeBtn) closeBtn.onclick = () => toggleIngameShop();
}
