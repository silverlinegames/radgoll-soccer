'use client';

import React, { useMemo, useState } from 'react';
import { Package, Sparkles } from 'lucide-react';
import lockerData from '../data/lockerData.json';
import PackOpeningModal from './PackOpeningModal';

export default function StorePanel({ profile, settings, attr, onOpenPack, onEquipReward, onClose }) {
  const [opening, setOpening] = useState(null);
  const [purchasingId, setPurchasingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const isEs = settings.lang === 'es';

  const handleBuy = (pack) => {
    if (purchasingId) return;
    if (profile.coins < pack.cost) {
      setErrorMsg(isEs ? 'No tienes suficientes monedas RC.' : 'Not enough RC coins.');
      return;
    }
    setErrorMsg('');
    setPurchasingId(pack.id);
    const res = onOpenPack(pack.id);
    setPurchasingId(null);
    if (res) {
      setOpening(res);
    } else {
      setErrorMsg(isEs ? 'No se pudo abrir el sobre. Intenta de nuevo.' : 'Could not open pack. Please try again.');
    }
  };

  // Pre-build stable spark seeds
  const ownedCount = useMemo(
    () => (profile.unlockedCards?.length || 0) + (profile.unlockedItems?.length || 0),
    [profile.unlockedCards, profile.unlockedItems]
  );

  return (
    <div className="animate-pop-in pointer-events-auto flex w-full max-w-[780px] flex-col gap-3 text-white">
      <div className="flex items-end justify-between border-b border-white/15 pb-2">
        <div>
          <h2 className="font-display text-2xl font-black tracking-[0.08em] uppercase sm:text-3xl">
            STORE / TIENDA
          </h2>
          <p className="text-[11px] font-semibold tracking-wider text-white/65 uppercase">
            {isEs
              ? `Sobres épicos estilo FC • Colección: ${ownedCount} desbloqueados`
              : `Epic FC Walkout Packs • Collection: ${ownedCount} unlocked`}
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-md border border-white/20 bg-white/10 px-3 py-1 text-xs font-bold hover:bg-white/20 cursor-pointer"
        >
          {isEs ? 'VOLVER' : 'BACK'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {lockerData.packs.map((pack) => {
          const canAfford = profile.coins >= pack.cost;
          return (
            <div
              key={pack.id}
              className={`group relative flex flex-col justify-between overflow-hidden rounded-xl border ${pack.border} bg-gradient-to-br ${pack.color} p-4 shadow-xl transition hover:-translate-y-0.5 hover:shadow-2xl`}
            >
              {/* Glossy foil sheen */}
              <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-white/15 blur-2xl transition group-hover:scale-125" />

              <div className="relative flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 rounded bg-black/40 px-2 py-0.5 text-[9px] font-black tracking-widest uppercase">
                    <Sparkles className="h-3 w-3" /> {pack.itemsCount} ITEMS
                  </span>
                  <h3 className="mt-1.5 font-display text-2xl font-black tracking-wide uppercase">
                    {isEs ? pack.nameEs : pack.nameEn}
                  </h3>
                </div>
                <Package className="h-11 w-11 text-white/90 drop-shadow-lg transition-transform group-hover:rotate-6 group-hover:scale-110" />
              </div>

              {/* Odds transparency */}
              <div className="relative my-3 grid grid-cols-4 gap-1 rounded-lg bg-black/40 p-2 text-center text-[9px] font-bold">
                <div><span className="block text-slate-200">{pack.odds.common}%</span>COM</div>
                <div><span className="block text-sky-300">{pack.odds.rare}%</span>RARE</div>
                <div><span className="block text-purple-300">{pack.odds.epic}%</span>EPIC</div>
                <div><span className="block text-amber-300">{pack.odds.legendary}%</span>LEG</div>
              </div>

              <button
                onClick={() => handleBuy(pack)}
                disabled={!canAfford}
                className={`relative flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-black tracking-[0.15em] uppercase transition cursor-pointer ${
                  canAfford
                    ? 'bg-white text-slate-950 shadow-lg hover:bg-cyan-100'
                    : 'bg-black/45 text-white/40 cursor-not-allowed'
                }`}
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] font-black text-slate-950">R</span>
                <span>{pack.cost.toLocaleString()} RC</span>
              </button>
            </div>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* Epic Multi-Stage FIFA Walkout Pack Opening Modal */}
      {opening && (
        <PackOpeningModal
          opening={opening}
          attr={attr}
          settings={settings}
          profile={profile}
          onEquipReward={onEquipReward}
          onClose={() => setOpening(null)}
        />
      )}
    </div>
  );
}
