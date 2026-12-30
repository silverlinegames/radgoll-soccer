import lockerData from '../data/lockerData.json';
import { computeLevelInfo } from './accounts';

export const PROFILE_STORAGE_KEY = 'ragdoll_soccer_fc_profile_v3';

export const DEFAULT_PROFILE = {
  xp: 0, // real account progression starts at LVL 1
  coins: 400, // earn coins via matches & achievements!
  matches: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  goals: 0,
  assists: 0,
  saves: 0,
  passes: 0,
  tackles: 0,
  shotsOnTarget: 0,
  ratingSum: 0,
  claimedLevels: [],
  matchHistory: [],
  activeCardId: 'bronze_geom',
  unlockedCards: ['bronze_geom'],
  unlockedItems: lockerData.items.filter((i) => i.defaultUnlocked).map((i) => i.id),
  equipped: {
    head: 'hair_fade',
    beard: 'beard_none',
    hairColor: '#18181b',
    gear: 'gear_none',
    boots: 'boot_red_pro',
    kits: 'kit_red_home',
    celebrations: 'cel_siu',
    goalFx: 'fx_confetti',
  },
  lastLoadout: {
    head: 'hair_fade',
    beard: 'beard_stubble',
    hairColor: '#18181b',
    gear: 'gear_glasses',
    boots: 'boot_red_pro',
    kits: 'kit_red_home',
    celebrations: 'cel_siu',
    goalFx: 'fx_confetti',
  },
};

export function loadProfile() {
  if (typeof window === 'undefined') return DEFAULT_PROFILE;
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      equipped: { ...DEFAULT_PROFILE.equipped, ...(parsed.equipped || {}) },
      lastLoadout: { ...DEFAULT_PROFILE.lastLoadout, ...(parsed.lastLoadout || {}) },
      unlockedCards: Array.from(new Set([...DEFAULT_PROFILE.unlockedCards, ...(parsed.unlockedCards || [])])),
      unlockedItems: Array.from(new Set([...DEFAULT_PROFILE.unlockedItems, ...(parsed.unlockedItems || [])])),
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Dynamic Player Attributes & OVR Formula (starts at 60 OVR!):
 * Base 60 attributes grow dynamically from real accumulated match performance
 * (goals, assists, saves, passes, tackles, shots, wins, matches)
 * + equipped card rarity bonuses + equipped boot bonuses + chemistry bonus.
 */
export function computePlayerAttributes(profile, position = 'center') {
  const m = profile.matches || 0;
  const g = profile.goals || 0;
  const a = profile.assists || 0;
  const s = profile.saves || 0;
  const ps = profile.passes || 0;
  const tk = profile.tackles || 0;
  const sh = profile.shotsOnTarget || 0;
  const w = profile.wins || 0;
  const lvlInfo = computeLevelInfo(profile.xp || 0);
  const xpBonus = Math.max(0, lvlInfo.level - 1) * 0.28;

  const clamp99 = (v) => Math.max(40, Math.min(99, Math.round(v)));

  const card = lockerData.cardFamilies.find((c) => c.id === profile.activeCardId) || lockerData.cardFamilies[0];
  const boots = lockerData.items.find((i) => i.id === profile.equipped?.boots);
  const bootBoost = boots?.statBoost || {};

  // Authentic 60 OVR starting career baseline growing linearly/logarithmically with real match stats
  const base = {
    pac: 61 + Math.min(31, w * 0.75 + m * 0.4 + (g + a) * 0.2 + xpBonus),
    sho: 60 + Math.min(32, g * 1.15 + sh * 0.3 + w * 0.25 + xpBonus),
    pas: 59 + Math.min(32, a * 1.35 + ps * 0.22 + m * 0.25 + xpBonus),
    dri: 61 + Math.min(31, g * 0.45 + a * 0.55 + ps * 0.14 + m * 0.35 + xpBonus),
    def: (position === 'gk' ? 60 : 56) + Math.min(32, s * 1.2 + tk * 0.65 + w * 0.3 + m * 0.2 + xpBonus),
    phy: 60 + Math.min(30, m * 0.5 + tk * 0.4 + w * 0.4 + s * 0.35 + xpBonus),
  };

  const cb = card.bonus || {};
  const stats = {
    pac: clamp99(base.pac + (cb.pac || 0) + (bootBoost.pac || 0)),
    sho: clamp99(base.sho + (cb.sho || 0) + (bootBoost.sho || 0)),
    pas: clamp99(base.pas + (cb.pas || 0) + (bootBoost.pas || 0)),
    dri: clamp99(base.dri + (cb.dri || 0) + (bootBoost.dri || 0)),
    def: clamp99(base.def + (cb.def || 0) + (bootBoost.def || 0)),
    phy: clamp99(base.phy + (cb.phy || 0) + (bootBoost.phy || 0)),
  };

  // Position-weighted OVR formula (exact FIFA ST / LW / RW / GK weighting -> 60 OVR at match 0!)
  const weights =
    position === 'gk'
      ? { pac: 0.1, sho: 0.04, pas: 0.12, dri: 0.1, def: 0.44, phy: 0.2 }
      : position === 'left' || position === 'right'
      ? { pac: 0.28, sho: 0.2, pas: 0.18, dri: 0.25, def: 0.02, phy: 0.07 }
      : { pac: 0.22, sho: 0.34, pas: 0.1, dri: 0.22, def: 0.02, phy: 0.1 };

  const rawOvr =
    stats.pac * weights.pac +
    stats.sho * weights.sho +
    stats.pas * weights.pas +
    stats.dri * weights.dri +
    stats.def * weights.def +
    stats.phy * weights.phy +
    (card.chemBonus || 0) * 0.6;

  const ovr = Math.max(60, Math.min(99, Math.round(rawOvr)));
  const chem = Math.min(33, 21 + Math.min(6, Math.floor(m / 2)) + (card.chemBonus || 0) * 2);

  return {
    ovr,
    chem,
    stats,
    card,
    level: lvlInfo.level,
    xpProgress: lvlInfo.progress,
    rank: lvlInfo.rank,
  };
}

/**
 * Balanced Post-Match Economy Formula (hard-earned RC + Match Rating 1.0–10.0 / D–S):
 */
export function computeMatchReward({ won, draw, goals = 0, assists = 0, saves = 0, passes = 0, tackles = 0, shotSpeed = 0 }) {
  let rating = 5.8;
  rating += goals * 0.85;
  rating += assists * 0.6;
  rating += saves * 0.55;
  rating += Math.min(0.6, passes * 0.06);
  rating += Math.min(0.5, tackles * 0.15);
  rating += won ? 0.85 : draw ? 0.35 : -0.3;
  if (shotSpeed >= 120) rating += 0.2;
  rating = Math.max(1.0, Math.min(10.0, +rating.toFixed(1)));

  let grade = 'D';
  let mult = 0.8;
  if (rating >= 9.0) { grade = 'S'; mult = 1.35; }
  else if (rating >= 8.0) { grade = 'A'; mult = 1.22; }
  else if (rating >= 7.0) { grade = 'B'; mult = 1.1; }
  else if (rating >= 5.5) { grade = 'C'; mult = 1.0; }

  const baseCoins = won ? 180 : draw ? 95 : 55;
  const bonusCoins = goals * 45 + assists * 30 + saves * 30 + Math.min(40, passes * 2) + tackles * 15;
  const totalRc = Math.round((baseCoins + bonusCoins) * mult);
  const xpEarned = Math.round((won ? 140 : draw ? 85 : 55) + goals * 45 + assists * 32 + saves * 28 + passes * 3 + tackles * 10);

  return { rating, grade, mult, baseCoins, bonusCoins, totalRc, xpEarned };
}

function rollRarity(odds) {
  const r = Math.random() * 100;
  let acc = 0;
  for (const key of ['legendary', 'epic', 'rare', 'common']) {
    acc += odds[key] || 0;
    if (r < acc) return key;
  }
  return 'common';
}

/**
 * Pack Opening Drop Generator: returns real rewards (Cards, Cosmetics) + duplicate RC refund!
 */
export function openPack(packId, profile) {
  const pack = lockerData.packs.find((p) => p.id === packId) || lockerData.packs[0];
  const rewards = [];
  const nextCards = new Set(profile.unlockedCards);
  const nextItems = new Set(profile.unlockedItems);
  let refundRc = 0;

  for (let i = 0; i < pack.itemsCount; i++) {
    const rarity = rollRarity(pack.odds);
    const wantsCard = i === 0 || Math.random() < pack.cardChance * 0.6;

    if (wantsCard) {
      const pool = lockerData.cardFamilies.filter((c) => c.rarity === rarity);
      const fallback = lockerData.cardFamilies;
      const pick = (pool.length ? pool : fallback)[Math.floor(Math.random() * (pool.length ? pool.length : fallback.length))];
      const isDuplicate = nextCards.has(pick.id);
      if (isDuplicate) {
        const ref = rarity === 'legendary' ? 650 : rarity === 'epic' ? 350 : rarity === 'rare' ? 180 : 75;
        refundRc += ref;
        rewards.push({ kind: 'card', id: pick.id, nameEs: pick.nameEs, nameEn: pick.nameEn, rarity: pick.rarity, duplicate: true, refundRc: ref, card: pick });
      } else {
        nextCards.add(pick.id);
        rewards.push({ kind: 'card', id: pick.id, nameEs: pick.nameEs, nameEn: pick.nameEn, rarity: pick.rarity, duplicate: false, card: pick });
      }
    } else {
      const pool = lockerData.items.filter((it) => it.rarity === rarity && it.price > 0);
      const fallback = lockerData.items.filter((it) => it.price > 0);
      const pick = (pool.length ? pool : fallback)[Math.floor(Math.random() * (pool.length ? pool.length : fallback.length))];
      const isDuplicate = nextItems.has(pick.id);
      if (isDuplicate) {
        const ref = Math.round(pick.price * 0.25);
        refundRc += ref;
        rewards.push({ kind: 'item', id: pick.id, category: pick.category, nameEs: pick.nameEs, nameEn: pick.nameEn, rarity: pick.rarity, color: pick.color, duplicate: true, refundRc: ref });
      } else {
        nextItems.add(pick.id);
        rewards.push({ kind: 'item', id: pick.id, category: pick.category, nameEs: pick.nameEs, nameEn: pick.nameEn, rarity: pick.rarity, color: pick.color, duplicate: false });
      }
    }
  }

  const updatedProfile = {
    ...profile,
    coins: Math.max(0, profile.coins - pack.cost + refundRc),
    unlockedCards: Array.from(nextCards),
    unlockedItems: Array.from(nextItems),
  };

  return { pack, rewards, refundRc, updatedProfile };
}
