// =============================================================
// Input Validation Module
// Centralized validation for all user inputs.
// All routes should use these validators before processing.
// =============================================================

const validators = {
  // Auth
  username: (str) => {
    if (typeof str !== 'string') return { ok: false, error: 'username_not_string' };
    if (str.length < 3 || str.length > 16) return { ok: false, error: 'username_length' };
    if (!/^[a-zA-Z0-9_]+$/.test(str)) return { ok: false, error: 'username_chars' };
    return { ok: true };
  },

  password: (str) => {
    if (typeof str !== 'string') return { ok: false, error: 'password_not_string' };
    if (str.length < 4) return { ok: false, error: 'password_too_short' };
    return { ok: true };
  },

  // Progress
  stat: (str) => {
    const validStats = ['hp', 'damage', 'attackSpeed', 'moveSpeed'];
    if (!validStats.includes(str)) return { ok: false, error: 'invalid_stat' };
    return { ok: true };
  },

  apPoints: (n) => {
    if (!Number.isInteger(n)) return { ok: false, error: 'points_not_integer' };
    if (n < -30 || n > 30) return { ok: false, error: 'points_out_of_range' };
    return { ok: true };
  },

  // Shop
  itemId: (str) => {
    if (typeof str !== 'string') return { ok: false, error: 'itemid_not_string' };
    if (str.length === 0) return { ok: false, error: 'itemid_empty' };
    if (str.length > 64) return { ok: false, error: 'itemid_too_long' };
    return { ok: true };
  },

  sku: (str) => {
    if (typeof str !== 'string') return { ok: false, error: 'sku_not_string' };
    if (str.length === 0 || str.length > 64) return { ok: false, error: 'sku_invalid' };
    return { ok: true };
  },

  purchaseToken: (str) => {
    // Optional, but if present must be non-empty string
    if (str === null || str === undefined) return { ok: true };
    if (typeof str !== 'string') return { ok: false, error: 'purchasetoken_not_string' };
    if (str.length === 0) return { ok: false, error: 'purchasetoken_empty' };
    return { ok: true };
  },

  // Equipment
  character: (str) => {
    const validChars = ['cowboy', 'commando', 'samurai'];
    if (!validChars.includes(str)) return { ok: false, error: 'invalid_character' };
    return { ok: true };
  },

  weapon: (str) => {
    const validWeapons = ['pistol', 'rifle', 'shotgun', 'sniper'];
    if (!validWeapons.includes(str)) return { ok: false, error: 'invalid_weapon' };
    return { ok: true };
  },

  skin: (str) => {
    // Skin can be null or a valid skin ID string
    if (str === null || str === undefined) return { ok: true };
    if (typeof str !== 'string') return { ok: false, error: 'skin_not_string' };
    if (str.length === 0 || str.length > 64) return { ok: false, error: 'skin_invalid' };
    return { ok: true };
  },

  // Batch validation
  equipment: (obj) => {
    if (typeof obj !== 'object' || obj === null) {
      return { ok: false, error: 'equipment_not_object' };
    }

    const charVal = validators.character(obj.character);
    if (!charVal.ok) return charVal;

    const weaponVal = validators.weapon(obj.weapon);
    if (!weaponVal.ok) return weaponVal;

    const charSkinVal = validators.skin(obj.characterSkin);
    if (!charSkinVal.ok) return charSkinVal;

    const weaponSkinVal = validators.skin(obj.weaponSkin);
    if (!weaponSkinVal.ok) return weaponSkinVal;

    return { ok: true };
  },
};

module.exports = validators;
