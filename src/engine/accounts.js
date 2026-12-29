import { DEFAULT_PROFILE, saveProfile, PROFILE_STORAGE_KEY } from './progression';

const ACCOUNTS_KEY = 'ragdoll_soccer_accounts_v2';
const ACTIVE_ACCOUNT_KEY = 'ragdoll_soccer_active_account_v2';

export const RANK_TITLES = [
  { minLvl: 1, label: 'ROOKIE', color: '#94a3b8' },
  { minLvl: 3, label: 'PROSPECT', color: '#38bdf8' },
  { minLvl: 6, label: 'RISING STAR', color: '#2dd4bf' },
  { minLvl: 10, label: 'PRO', color: '#a3e635' },
  { minLvl: 15, label: 'WORLD CLASS', color: '#facc15' },
  { minLvl: 22, label: 'ELITE', color: '#e879f9' },
  { minLvl: 30, label: 'LEGEND', color: '#fb923c' },
  { minLvl: 40, label: 'ICON', color: '#fde047' },
];

export const LEVEL_MILESTONES = [
  { level: 2, rc: 150, labelEs: '+150 RC', labelEn: '+150 RC' },
  { level: 3, rc: 250, cardId: 'silver_geom', labelEs: '+250 RC • Carta Plata', labelEn: '+250 RC • Silver Card' },
  { level: 5, rc: 400, itemId: 'boot_cyan_speed', labelEs: '+400 RC • Botas Turquesa', labelEn: '+400 RC • Aqua Boots' },
  { level: 8, rc: 650, cardId: 'special_emerald', labelEs: '+650 RC • Carta Esmeralda', labelEn: '+650 RC • Emerald Card' },
  { level: 12, rc: 900, itemId: 'gear_headset', labelEs: '+900 RC • Gaming Headset', labelEn: '+900 RC • Gaming Headset' },
  { level: 15, rc: 1300, cardId: 'special_neon', labelEs: '+1,300 RC • Carta Neón', labelEn: '+1,300 RC • Neon Card' },
  { level: 20, rc: 1800, cardId: 'special_icon', labelEs: '+1,800 RC • Carta Icono', labelEn: '+1,800 RC • Icon Card' },
  { level: 25, rc: 2500, itemId: 'hat_crown', labelEs: '+2,500 RC • Corona Dorada', labelEn: '+2,500 RC • Gold Crown' },
];

/**
 * Quadratic XP progression curve (authentic EA FC / FIFA feel).
 */
export function totalXpForLevel(level) {
  if (level <= 1) return 0;
  let total = 0;
  for (let l = 1; l < level; l++) {
    total += 220 + (l - 1) * 95;
  }
  return total;
}

export function computeLevelInfo(xp = 0) {
  let level = 1;
  while (level < 99 && xp >= totalXpForLevel(level + 1)) {
    level++;
  }
  const curBase = totalXpForLevel(level);
  const nextBase = totalXpForLevel(level + 1);
  const into = Math.max(0, xp - curBase);
  const needed = Math.max(1, nextBase - curBase);
  const progress = Math.min(100, Math.round((into / needed) * 100));
  const rank = [...RANK_TITLES].reverse().find((r) => level >= r.minLvl) || RANK_TITLES[0];
  return { level, xp, into, needed, progress, rank };
}

async function hashPassword(password, salt = 'ragdoll_fc_27') {
  try {
    const enc = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // Simple fallback if Web Crypto unavailable (non-secure context)
    let h = 2166136261;
    const str = `${salt}:${password}`;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv_${(h >>> 0).toString(16)}`;
  }
}

export function loadAccountsDb() {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveAccountsDb(db) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(db));
  } catch {
    // ignore quota
  }
}

export function getActiveAccountId() {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_KEY) || null;
  } catch {
    return null;
  }
}

export function setActiveAccountId(id) {
  if (typeof window === 'undefined') return;
  try {
    if (id) localStorage.setItem(ACTIVE_ACCOUNT_KEY, id);
    else localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
  } catch {
    // ignore
  }
}

export async function registerAccount({ username, email, password, initialProfile }) {
  const cleanUser = (username || '').trim();
  if (cleanUser.length < 2) return { ok: false, error: 'Nombre muy corto (mín. 2)' };
  if (!password || password.length < 4) return { ok: false, error: 'Contraseña mín. 4 caracteres' };

  const db = loadAccountsDb();
  const id = cleanUser.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (db[id]) return { ok: false, error: 'Esa cuenta ya existe' };

  const passwordHash = await hashPassword(password);
  const profile = {
    ...DEFAULT_PROFILE,
    ...(initialProfile || {}),
    claimedLevels: [],
    matchHistory: [],
  };
  db[id] = {
    id,
    username: cleanUser,
    email: (email || `${id}@ragdollfc.local`).trim(),
    passwordHash,
    createdAt: Date.now(),
    profile,
  };
  saveAccountsDb(db);
  setActiveAccountId(id);
  saveProfile(profile);
  return { ok: true, account: db[id] };
}

export async function loginAccount({ username, password }) {
  const db = loadAccountsDb();
  const key = (username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const acc = db[key] || Object.values(db).find((a) => a.email?.toLowerCase() === (username || '').trim().toLowerCase());
  if (!acc) return { ok: false, error: 'Cuenta no encontrada' };
  const hash = await hashPassword(password || '');
  if (hash !== acc.passwordHash) return { ok: false, error: 'Contraseña incorrecta' };
  setActiveAccountId(acc.id);
  saveProfile(acc.profile);
  return { ok: true, account: acc };
}

export function switchAccountInstant(id) {
  const db = loadAccountsDb();
  const acc = db[id];
  if (!acc) return null;
  setActiveAccountId(acc.id);
  saveProfile(acc.profile);
  return acc;
}

export function persistProfileToActiveAccount(profile) {
  saveProfile(profile);
  const id = getActiveAccountId();
  if (!id) return;
  const db = loadAccountsDb();
  if (db[id]) {
    db[id].profile = profile;
    saveAccountsDb(db);
  }
}

export function deleteAccount(id) {
  const db = loadAccountsDb();
  delete db[id];
  saveAccountsDb(db);
  if (getActiveAccountId() === id) setActiveAccountId(null);
}

export function logoutAccount() {
  setActiveAccountId(null);
}

export function claimLevelReward(profile, level) {
  const ms = LEVEL_MILESTONES.find((m) => m.level === level);
  if (!ms) return profile;
  const claimed = new Set(profile.claimedLevels || []);
  if (claimed.has(level)) return profile;
  claimed.add(level);

  const unlockedCards = new Set(profile.unlockedCards || []);
  const unlockedItems = new Set(profile.unlockedItems || []);
  if (ms.cardId) unlockedCards.add(ms.cardId);
  if (ms.itemId) unlockedItems.add(ms.itemId);

  const next = {
    ...profile,
    coins: (profile.coins || 0) + (ms.rc || 0),
    unlockedCards: Array.from(unlockedCards),
    unlockedItems: Array.from(unlockedItems),
    claimedLevels: Array.from(claimed),
  };
  persistProfileToActiveAccount(next);
  return next;
}

// Keep reference used
void PROFILE_STORAGE_KEY;
