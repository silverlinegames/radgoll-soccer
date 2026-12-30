'use client';

import React, { useState } from 'react';
import {
  Check,
  Lock,
  Sparkles,
  Footprints,
  Shirt,
  Glasses,
  PartyPopper,
  Crown,
  Scissors,
  X,
  RotateCw,
  Eye,
  Zap,
} from 'lucide-react';
import PlayerCard from './PlayerCard';
import { getKitAppearance } from '../engine/playerPortrait';
import lockerData from '../data/lockerData.json';
import { computePlayerAttributes } from '../engine/progression';

const SUB_TABS = [
  { id: 'overview', label: 'OVERVIEW' },
  { id: 'accessories', label: 'ACCESSORIES' },
  { id: 'cards', label: 'CARDS & BADGES' },
  { id: 'kits', label: 'KITS & BOOTS' },
  { id: 'emotes', label: 'EMOTES & CELEBRATIONS' },
  { id: 'stats', label: 'STATS' },
];

const RARITY_STYLES = {
  common: { badge: 'bg-slate-600/80 text-white', border: 'border-white/20', label: 'COMMON' },
  rare: { badge: 'bg-sky-500/85 text-slate-950', border: 'border-sky-300/65', label: 'RARE' },
  epic: { badge: 'bg-purple-500/90 text-white', border: 'border-purple-400/80', label: 'EPIC' },
  legendary: { badge: 'bg-amber-400 text-slate-950', border: 'border-amber-300/90', label: 'LEGENDARY' },
};

const CAT_ICON = {
  head: Crown,
  beard: Scissors,
  gear: Glasses,
  boots: Footprints,
  kits: Shirt,
  celebrations: PartyPopper,
  goalFx: Sparkles,
};

export default function LockerPanel({
  profile,
  settings,
  onUpdateProfile,
  onUpdateSettings,
  onRotateHero,
  studioPreview,
  onTogglePreview,
  onClose,
  onOpenStore,
}) {
  const [subTab, setSubTab] = useState('accessories');
  const [activeCat, setActiveCat] = useState('head');
  const [showCardDetails, setShowCardDetails] = useState(false);
  const [showCardPicker, setShowCardPicker] = useState(false);
  const isEs = settings.lang === 'es';
  const kit = getKitAppearance(profile.equipped, settings.position);
  const attr = computePlayerAttributes(profile, settings.position);
  const posShort =
    settings.position === 'gk' ? 'GK' : settings.position === 'left' ? 'LW' : settings.position === 'right' ? 'RW' : 'ST';

  const catItems = lockerData.items.filter((i) => i.category === activeCat);
  const unlockedSet = new Set(profile.unlockedItems || []);
  const unlockedCardsSet = new Set(profile.unlockedCards || []);

  const handleEquipItem = (item) => {
    if (!unlockedSet.has(item.id)) {
      if (profile.coins >= item.price) {
        onUpdateProfile({
          ...profile,
          coins: profile.coins - item.price,
          unlockedItems: [...profile.unlockedItems, item.id],
          equipped: { ...profile.equipped, [item.category]: item.id },
          lastLoadout: { ...profile.equipped, [item.category]: item.id },
        });
        if (item.kitKey && (item.kitKey === 'red' || item.kitKey === 'blue')) {
          onUpdateSettings({ team: item.kitKey });
        }
        if (item.hairStyle) onUpdateSettings({ hairStyle: item.hairStyle });
      }
      return;
    }

    // Toggle unequip on gear/hat if already equipped
    const cur = profile.equipped[item.category];
    const nextId = cur === item.id && item.category === 'gear' ? 'gear_none' : item.id;
    const nextEquipped = { ...profile.equipped, [item.category]: nextId };
    onUpdateProfile({
      ...profile,
      equipped: nextEquipped,
      lastLoadout: nextEquipped,
    });
    if (item.kitKey && (item.kitKey === 'red' || item.kitKey === 'blue')) {
      onUpdateSettings({ team: item.kitKey });
    }
    if (item.hairStyle) onUpdateSettings({ hairStyle: item.hairStyle });
  };

  const handleQuickEquip = () => {
    const nextEquipped = { ...(profile.lastLoadout || profile.equipped) };
    // Auto-pick best unlocked boots for max OVR!
    const bestBoot = lockerData.items
      .filter((i) => i.category === 'boots' && unlockedSet.has(i.id))
      .sort((a, b) => (b.statBoost?.sho || 0) + (b.statBoost?.pac || 0) - ((a.statBoost?.sho || 0) + (a.statBoost?.pac || 0)))[0];
    if (bestBoot) nextEquipped.boots = bestBoot.id;
    onUpdateProfile({ ...profile, equipped: nextEquipped });
  };

  const handleSelectCard = (cardId) => {
    if (!unlockedCardsSet.has(cardId)) return;
    onUpdateProfile({ ...profile, activeCardId: cardId });
    setShowCardPicker(false);
  };

  const handleSubTab = (id) => {
    setSubTab(id);
    if (id === 'accessories') setActiveCat('head');
    else if (id === 'kits') setActiveCat('kits');
    else if (id === 'emotes') setActiveCat('celebrations');
    else if (id === 'cards') setShowCardPicker(true);
    if (id !== 'cards') setShowCardPicker(false);
  };

  const getEquippedLabel = (catId) => {
    const id = profile.equipped?.[catId];
    const found = lockerData.items.find((i) => i.id === id);
    return found ? (isEs ? found.nameEs : found.nameEn) : 'Default';
  };

  return (
    <div className="animate-pop-in pointer-events-auto flex w-full max-w-[900px] flex-col gap-2.5 text-white">
      {/* Header + Sub-tabs */}
      <div>
        <h2 className="font-display text-2xl font-black tracking-[0.08em] text-white uppercase sm:text-3xl">
          LOCKER / VESTUARIO
        </h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-4 border-b border-white/12 pb-2 text-[10.5px] font-bold tracking-[0.14em]">
          {SUB_TABS.map((tb) => {
            const active = subTab === tb.id;
            return (
              <button
                key={tb.id}
                onClick={() => handleSubTab(tb.id)}
                className={`relative pb-1 transition cursor-pointer ${
                  active ? 'text-white' : 'text-white/55 hover:text-white/90'
                }`}
              >
                {tb.label}
                {active && <span className="absolute inset-x-0 -bottom-[9px] h-[2px] rounded-full bg-cyan-300" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Locker Grid: Active Card | Categories | Items Grid */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
        {/* LEFT: ACTIVE PLAYER CARD + Quick Access [X] / [Y] */}
        <div className="fc-tile-dark flex flex-col items-center rounded-xl p-3 md:col-span-4">
          <div className="mb-2 flex w-full items-center justify-between">
            <span className="text-[10px] font-extrabold tracking-[0.16em] text-white/75 uppercase">
              ACTIVE PLAYER CARD
            </span>
            <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 text-[9px] font-black text-cyan-200">
              CHEM {attr.chem}
            </span>
          </div>

          <PlayerCard
            card={attr.card}
            ovr={attr.ovr}
            position={posShort}
            name={(settings.playerName?.trim() || profile?.displayName?.trim() || 'Jugador10').slice(0, 14)}
            stats={attr.stats}
            team={kit.team}
            isKeeper={kit.isKeeper}
            equipped={profile.equipped}
            pose="bust"
            size="md"
          />

          <div className="mt-2.5 flex w-full flex-col gap-1.5">
            <button
              onClick={() => setShowCardDetails(true)}
              className="flex w-full items-center gap-2 rounded-md border border-white/15 bg-white/8 px-2.5 py-1.5 text-[10px] font-extrabold tracking-wider text-white hover:border-cyan-300/70 hover:bg-white/14 cursor-pointer"
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-400 text-[9px] font-black text-slate-950">X</span>
              <span>VIEW CARD DETAILS</span>
            </button>
            <button
              onClick={() => { setShowCardPicker((v) => !v); setSubTab('cards'); }}
              className="flex w-full items-center gap-2 rounded-md border border-white/15 bg-white/8 px-2.5 py-1.5 text-[10px] font-extrabold tracking-wider text-white hover:border-amber-300/70 hover:bg-white/14 cursor-pointer"
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] font-black text-slate-950">Y</span>
              <span>CHANGE CARD</span>
            </button>
            <div className="flex gap-1.5">
              <button
                onClick={onTogglePreview}
                className="flex flex-1 items-center justify-center gap-1 rounded-md border border-cyan-300/40 bg-cyan-500/15 py-1.5 text-[9.5px] font-extrabold tracking-wider text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                <Eye className="h-3 w-3" />
                {studioPreview ? (isEs ? 'CANCHA' : 'PITCH') : (isEs ? 'ESTUDIO' : 'STUDIO')}
              </button>
              <button
                onClick={handleQuickEquip}
                className="flex flex-1 items-center justify-center gap-1 rounded-md border border-emerald-300/40 bg-emerald-500/15 py-1.5 text-[9.5px] font-extrabold tracking-wider text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
              >
                <Zap className="h-3 w-3" />
                QUICK
              </button>
            </div>
          </div>
        </div>

        {/* CENTER-LEFT: CATEGORIES */}
        <div className="grid grid-cols-2 gap-1.5 md:col-span-3 md:flex md:flex-col">
          {lockerData.categories.map((cat) => {
            const Icon = CAT_ICON[cat.id] || Shirt;
            const selected = activeCat === cat.id && !showCardPicker && subTab !== 'stats';
            const count = lockerData.items.filter((i) => i.category === cat.id).length;
            return (
              <button
                key={cat.id}
                onClick={() => { setActiveCat(cat.id); setShowCardPicker(false); setSubTab(cat.subTab); }}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                  selected
                    ? 'border-cyan-300 bg-cyan-500/18 shadow-[0_0_18px_rgba(34,211,238,0.22)]'
                    : 'border-white/15 bg-[#121e2a]/70 hover:border-white/35'
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate font-display text-[12px] font-black tracking-wide text-white uppercase">
                    {cat.labelEn}
                  </div>
                  <div className="truncate text-[9px] text-white/60">
                    {getEquippedLabel(cat.id)} • {count}
                  </div>
                </div>
                <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-cyan-300' : 'text-white/65'}`} />
              </button>
            );
          })}
          <button
            onClick={() => onRotateHero?.(Math.PI / 4)}
            className="hidden items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/8 py-1.5 text-[9.5px] font-bold tracking-wider text-white/80 hover:border-cyan-300 hover:text-cyan-200 md:flex cursor-pointer"
          >
            <RotateCw className="h-3 w-3" />
            RS ROTATE 360°
          </button>
        </div>

        {/* CENTER-RIGHT: ITEMS GRID / CARD PICKER / STATS */}
        <div className="fc-panel flex flex-col justify-between rounded-xl p-3 md:col-span-5">
          {subTab === 'stats' ? (
            <div className="space-y-2.5">
              <div className="text-[11px] font-extrabold tracking-[0.16em] text-cyan-300 uppercase">
                {isEs ? 'PROGRESO & ESTADÍSTICAS OVR' : 'DYNAMIC OVR & STATS'}
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center">
                {[
                  ['MATCHES', profile.matches || 0],
                  ['WINS', profile.wins || 0],
                  ['GOALS', profile.goals || 0],
                  ['ASSISTS', profile.assists || 0],
                  ['SAVES', profile.saves || 0],
                  ['PASSES', profile.passes || 0],
                  ['TACKLES', profile.tackles || 0],
                  ['OVR', attr.ovr],
                ].map(([l, v]) => (
                  <div key={l} className="rounded-md border border-white/10 bg-black/35 py-1.5">
                    <div className="font-display text-lg font-black text-white tabular-nums">{v}</div>
                    <div className="text-[8.5px] font-bold tracking-wider text-white/55">{l}</div>
                  </div>
                ))}
              </div>
              <p className="text-[9.5px] font-semibold text-white/60">
                {isEs
                  ? 'Empiezas con 60 de media: tus atributos crecen con goles, asistencias, pases, atajadas y partidos.'
                  : 'Starts at 60 OVR: attributes grow dynamically with goals, assists, passes, saves & matches.'}
              </p>
              <div className="space-y-1.5 pt-1">
                {Object.entries(attr.stats).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2 text-[10px]">
                    <span className="w-8 font-black uppercase text-white/75">{k}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/12">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-300" style={{ width: `${v}%` }} />
                    </div>
                    <span className="w-6 text-right font-black tabular-nums">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : showCardPicker ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-amber-300 uppercase">
                  {isEs ? 'PLANTILLAS DE CARTAS' : 'CARD TEMPLATES'}
                </span>
                <button
                  onClick={onOpenStore}
                  className="rounded bg-amber-400/20 px-2 py-0.5 text-[9.5px] font-black text-amber-200 hover:bg-amber-400/35 cursor-pointer"
                >
                  + {isEs ? 'ABRIR SOBRES' : 'GET PACKS'}
                </button>
              </div>
              <div className="grid max-h-[340px] grid-cols-2 gap-2.5 overflow-y-auto p-1.5 sm:grid-cols-3">
                {lockerData.cardFamilies.map((card) => {
                  const owned = unlockedCardsSet.has(card.id);
                  const active = profile.activeCardId === card.id;
                  return (
                    <button
                      key={card.id}
                      onClick={() => handleSelectCard(card.id)}
                      className={`relative flex flex-col items-center justify-center rounded-lg p-1.5 transition cursor-pointer ${
                        active ? 'ring-2 ring-cyan-300 bg-cyan-500/15' : owned ? 'hover:bg-white/10' : 'opacity-45 grayscale'
                      }`}
                    >
                      <PlayerCard
                        card={card}
                        ovr={attr.ovr}
                        position={posShort}
                        name={(settings.playerName?.trim() || profile?.displayName?.trim() || 'Jugador10').slice(0, 12)}
                        stats={attr.stats}
                        team={kit.team}
                        isKeeper={kit.isKeeper}
                        equipped={profile.equipped}
                        pose="bust"
                        size="sm"
                      />
                      {!owned && (
                        <span className="absolute inset-0 flex items-center justify-center">
                          <Lock className="h-5 w-5 text-white drop-shadow-lg" />
                        </span>
                      )}
                      {active && (
                        <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-cyan-300 text-slate-950">
                          <Check className="h-3 w-3 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <>
              {(activeCat === 'head' || activeCat === 'beard') && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-white/12 bg-black/30 px-2.5 py-1.5">
                  <span className="text-[9.5px] font-black tracking-[0.14em] text-cyan-200 uppercase">
                    {isEs ? 'COLOR PELO / BARBA' : 'HAIR & BEARD COLOR'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(lockerData.hairColors || []).map((hex) => {
                      const activeCol = (profile.equipped?.hairColor || '#18181b') === hex;
                      return (
                        <button
                          key={hex}
                          onClick={() => {
                            const nextEquipped = { ...profile.equipped, hairColor: hex };
                            onUpdateProfile({ ...profile, equipped: nextEquipped, lastLoadout: nextEquipped });
                            onUpdateSettings({ hairColor: hex });
                          }}
                          className={`h-4 w-4 rounded-full border transition cursor-pointer ${
                            activeCol ? 'scale-125 border-white ring-2 ring-cyan-300' : 'border-white/30 hover:scale-110'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="grid max-h-[300px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {catItems.map((item) => {
                  const owned = unlockedSet.has(item.id);
                  const equipped = profile.equipped?.[item.category] === item.id;
                  const r = RARITY_STYLES[item.rarity] || RARITY_STYLES.common;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleEquipItem(item)}
                      className={`relative flex h-[106px] flex-col items-center justify-between rounded-lg border p-2 text-center transition cursor-pointer ${
                        equipped
                          ? 'border-cyan-300 bg-cyan-500/18 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                          : `${r.border} bg-[#0b1520]/80 hover:bg-white/10`
                      }`}
                    >
                      <span
                        className="mt-1 flex h-10 w-10 items-center justify-center rounded-full border border-white/25 shadow-inner"
                        style={{ backgroundColor: item.color }}
                      >
                        {equipped ? (
                          <Check className="h-4 w-4 text-white drop-shadow stroke-[3]" />
                        ) : !owned ? (
                          <Lock className="h-4 w-4 text-white/90 drop-shadow" />
                        ) : null}
                      </span>
                      <div className="w-full">
                        <div className="truncate font-display text-[11px] font-extrabold leading-tight text-white uppercase">
                          {isEs ? item.nameEs : item.nameEn}
                        </div>
                        <div className="mt-0.5 flex items-center justify-center gap-1">
                          <span className={`rounded px-1 text-[7.5px] font-black uppercase ${r.badge}`}>
                            {owned ? r.label : `${item.price} RC`}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-2 text-[9.5px] font-bold text-white/75">
                <div className="flex items-center gap-3">
                  <span><strong className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 text-[9px] text-slate-950">A</strong> EQUIP / BUY</span>
                  <button onClick={onClose} className="hover:text-white cursor-pointer">
                    <strong className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-400 text-[9px] text-slate-950">B</strong> BACK
                  </button>
                  <button onClick={onTogglePreview} className="hover:text-white cursor-pointer">
                    <strong className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-400 text-[9px] text-slate-950">X</strong> PREVIEW
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Card Details Overlay Modal */}
      {showCardDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="fc-panel animate-pop-in flex w-full max-w-md flex-col items-center gap-4 rounded-xl p-6 text-white">
            <div className="flex w-full items-center justify-between">
              <h3 className="font-display text-xl font-black tracking-wider uppercase">
                {isEs ? attr.card.nameEs : attr.card.nameEn}
              </h3>
              <button onClick={() => setShowCardDetails(false)} className="rounded bg-white/10 p-1 hover:bg-white/20 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <PlayerCard
              card={attr.card}
              ovr={attr.ovr}
              position={posShort}
              name={(settings.playerName?.trim() || profile?.displayName?.trim() || 'Jugador10').slice(0, 14)}
              stats={attr.stats}
              team={kit.team}
              isKeeper={kit.isKeeper}
              equipped={profile.equipped}
              pose="bust"
              size="lg"
            />
            <div className="w-full space-y-1.5 text-xs">
              <div className="flex justify-between text-white/75">
                <span>{isEs ? 'Bono de carta:' : 'Card bonus:'}</span>
                <span className="font-bold text-cyan-300">
                  +{attr.card.bonus.pac} PAC / +{attr.card.bonus.sho} SHO / +{attr.card.bonus.dri} DRI
                </span>
              </div>
              <div className="flex justify-between text-white/75">
                <span>{isEs ? 'Fórmula OVR:' : 'OVR Formula:'}</span>
                <span className="font-bold text-emerald-300">{isEs ? 'Stats reales + Carta + Botas' : 'Match stats + Card + Boots'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
