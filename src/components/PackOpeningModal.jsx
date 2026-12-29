'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X, FastForward, Shield } from 'lucide-react';
import PlayerCard from './PlayerCard';
import { getKitAppearance } from '../engine/playerPortrait';
import { PackOpening3DScene } from '../engine/packScene';
import { sound } from '../engine/sound';

const RARITY_ORDER = { legendary: 4, epic: 3, rare: 2, common: 1 };

const RARITY_THEME = {
  legendary: {
    badge: 'bg-amber-400 text-slate-950',
    accent: '#fde047',
    ring: 'border-amber-300 shadow-[0_0_80px_rgba(250,204,21,0.75)]',
    title: 'WALKOUT • ICONO',
    banner: 'from-amber-400 via-yellow-200 to-amber-500 text-slate-950',
  },
  epic: {
    badge: 'bg-purple-500 text-white',
    accent: '#22d3ee',
    ring: 'border-cyan-300 shadow-[0_0_75px_rgba(34,211,238,0.72)]',
    title: 'WALKOUT • ÉPICO',
    banner: 'from-cyan-400 via-fuchsia-400 to-purple-500 text-slate-950',
  },
  rare: {
    badge: 'bg-sky-400 text-slate-950',
    accent: '#7dd3fc',
    ring: 'border-sky-300 shadow-[0_0_60px_rgba(56,189,248,0.6)]',
    title: '¡BOARD • CARTA RARA!',
    banner: 'from-sky-400 via-cyan-200 to-blue-500 text-slate-950',
  },
  common: {
    badge: 'bg-slate-200 text-slate-950',
    accent: '#e2e8f0',
    ring: 'border-white/60 shadow-[0_0_45px_rgba(255,255,255,0.4)]',
    title: 'SOBRE ABIERTO',
    banner: 'from-slate-200 via-white to-slate-300 text-slate-950',
  },
};

export default function PackOpeningModal({ opening, attr, settings, profile, onEquipReward, onClose }) {
  const [stage, setStage] = useState('sealed');
  const [mounted, setMounted] = useState(false);
  const canvasHostRef = useRef(null);
  const sceneRef = useRef(null);

  const isEs = settings.lang === 'es';
  const kit = getKitAppearance(profile?.equipped, settings.position);
  const posShort =
    settings.position === 'gk' ? 'GK' : settings.position === 'left' ? 'LW' : settings.position === 'right' ? 'RW' : 'ST';

  useEffect(() => setMounted(true), []);

  const bestReward = [...(opening?.rewards || [])].sort(
    (a, b) => (RARITY_ORDER[b.rarity] || 0) - (RARITY_ORDER[a.rarity] || 0)
  )[0];
  const rarity = bestReward?.rarity || 'common';
  const theme = RARITY_THEME[rarity] || RARITY_THEME.common;

  // Mount & drive real Three.js 3D Pack Opening Stage
  useEffect(() => {
    if (!opening || !mounted || !canvasHostRef.current) return;
    const sc = new PackOpening3DScene(canvasHostRef.current, {
      rarity,
      packName: isEs ? opening.pack.nameEs : opening.pack.nameEn,
      team: kit.team,
      isKeeper: kit.isKeeper,
      equipped: profile?.equipped,
    });
    sceneRef.current = sc;
    return () => {
      sc.dispose();
      sceneRef.current = null;
    };
  }, [opening, mounted, rarity, kit.team, kit.isKeeper]);

  // Sync stage transitions to 3D engine & sound
  useEffect(() => {
    sceneRef.current?.setStage(stage);
  }, [stage]);

  useEffect(() => {
    if (!opening) return;
    setStage('sealed');
    sound.init();
    sound.playPackTunnel();
    const t0 = setTimeout(() => setStage('tunnel'), 1350);
    const t1 = setTimeout(() => setStage('teaser'), 2550);
    const t2 = setTimeout(() => {
      setStage('walkout');
      sound.playPackReveal(rarity);
    }, 3850);
    const t3 = setTimeout(() => setStage('summary'), 6600);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [opening, rarity]);

  if (!opening || !mounted) return null;

  const modalNode = (
    <div className="pointer-events-auto fixed inset-0 z-[9999] overflow-hidden bg-[#050811] text-white">
      {/* FULLSCREEN LIVE 3D WEBGL WALKOUT STAGE */}
      <div ref={canvasHostRef} className="absolute inset-0 h-full w-full" />

      {/* Motion-Graphic Broadcast Letterbox & Diagonal Energy Slashes */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-10 h-14 bg-gradient-to-b from-black/85 to-transparent" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-14 bg-gradient-to-t from-black/85 to-transparent" />
      {stage === 'tunnel' && (
        <div className="animate-pack-flash pointer-events-none fixed inset-0 z-10 bg-white/80 mix-blend-screen" />
      )}

      {/* Top Skip / Close Bar */}
      <div className="fixed inset-x-0 top-4 z-30 flex items-center justify-between px-6">
        <span className={`rounded-full px-4 py-1 text-[10px] font-black tracking-[0.22em] uppercase shadow-xl ${theme.badge}`}>
          {theme.title}
        </span>
        {stage !== 'summary' ? (
          <button
            onClick={() => setStage('summary')}
            className="flex items-center gap-1.5 rounded-full border border-white/30 bg-black/65 px-4 py-1.5 text-[11px] font-bold tracking-wider backdrop-blur-md hover:bg-white/20 cursor-pointer"
          >
            <FastForward className="h-3.5 w-3.5" />
            {isEs ? 'SALTAR' : 'SKIP'}
          </button>
        ) : (
          <button
            onClick={onClose}
            className="rounded-full border border-white/30 bg-black/65 p-2 backdrop-blur-md hover:bg-white/20 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* STAGE 0 HUD CAPTION */}
      {stage === 'sealed' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-12 z-20 flex flex-col items-center gap-1">
          <div className="font-display text-2xl font-black tracking-[0.24em] uppercase drop-shadow-xl">
            {isEs ? opening.pack.nameEs : opening.pack.nameEn}
          </div>
          <span className="text-[11px] font-extrabold tracking-[0.3em] text-cyan-200/85 uppercase animate-pulse">
            {isEs ? 'CARGANDO TÚNEL 3D...' : 'INITIALIZING WALKOUT...'}
          </span>
        </div>
      )}

      {/* STAGE 2: MOTION GRAPHICS BROADCAST TEASER BOARDS (FLAG -> LEAGUE -> POS -> OVR) */}
      {stage === 'teaser' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center gap-5 px-4">
          <div className="animate-mg-slash flex flex-wrap items-center justify-center gap-5">
            <div className="flex h-24 w-32 flex-col items-center justify-center rounded-xl border border-white/35 bg-black/65 shadow-2xl backdrop-blur-xl">
              <span className="h-10 w-16 rounded-sm bg-gradient-to-b from-red-600 via-yellow-400 to-red-600 shadow-lg" />
              <span className="mt-1.5 text-[9px] font-black tracking-widest text-white/70">NATION</span>
            </div>
            <div className="flex h-24 w-24 flex-col items-center justify-center rounded-xl border border-white/35 bg-black/65 shadow-2xl backdrop-blur-xl">
              <Shield className="h-9 w-9 text-cyan-300" />
              <span className="mt-1 text-[10px] font-black">{bestReward?.card?.league || 'RCL'}</span>
            </div>
            <div className="flex h-24 w-24 flex-col items-center justify-center rounded-xl border border-white/35 bg-black/65 shadow-2xl backdrop-blur-xl">
              <span className="font-display text-4xl font-black leading-none">{posShort}</span>
              <span className="mt-0.5 text-[9px] font-black tracking-widest text-white/70">POS</span>
            </div>
          </div>
          <div className={`animate-pop-in bg-gradient-to-r px-8 py-2 font-display text-2xl font-black tracking-[0.28em] uppercase shadow-2xl ${theme.banner}`} style={{ clipPath: 'polygon(6% 0%, 100% 0%, 94% 100%, 0% 100%)' }}>
            OVR {attr.ovr} • {rarity.toUpperCase()}
          </div>
        </div>
      )}

      {/* STAGE 3: HERO 3D WALKOUT (3D jugador3.glb SIUUU ON LEFT + CHEST-UP CARD REVEAL ON RIGHT!) */}
      {stage === 'walkout' && bestReward && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-end px-6 sm:px-16 md:px-24">
          <div className="animate-card-walkout flex flex-col items-center gap-4">
            {bestReward.kind === 'card' ? (
              <PlayerCard
                card={bestReward.card}
                ovr={attr.ovr}
                position={posShort}
                name={(settings.playerName?.trim() || profile?.displayName?.trim() || 'Jugador10').slice(0, 14)}
                stats={attr.stats}
                team={kit.team}
                isKeeper={kit.isKeeper}
                equipped={profile?.equipped}
                pose="bust"
                size="lg"
              />
            ) : (
              <div
                className={`flex h-[268px] w-[192px] flex-col items-center justify-center rounded-2xl border-2 p-4 text-center backdrop-blur-md ${theme.ring}`}
                style={{ background: `linear-gradient(160deg, ${bestReward.color}bb, #08121f)` }}
              >
                <span className="mb-4 h-20 w-20 rounded-full border-4 border-white/85 shadow-2xl" style={{ backgroundColor: bestReward.color }} />
                <div className="font-display text-2xl font-black uppercase">
                  {isEs ? bestReward.nameEs : bestReward.nameEn}
                </div>
                <span className="mt-1 text-xs font-bold uppercase opacity-80">{bestReward.category}</span>
              </div>
            )}
            <div className={`bg-gradient-to-r px-7 py-1.5 font-display text-2xl font-black tracking-[0.2em] uppercase shadow-2xl ${theme.banner}`} style={{ clipPath: 'polygon(5% 0%, 100% 0%, 95% 100%, 0% 100%)' }}>
              {isEs ? bestReward.nameEs : bestReward.nameEn}
            </div>
          </div>
        </div>
      )}

      {/* STAGE 4: ALL PULLS SUMMARY */}
      {stage === 'summary' && (
        <div className="relative z-20 flex h-full w-full flex-col items-center justify-center overflow-y-auto bg-black/55 px-4 py-14 backdrop-blur-sm">
          <div className="animate-pop-in flex w-full max-w-4xl flex-col items-center gap-5">
            <div className="text-center">
              <h3 className="font-display text-3xl font-black tracking-[0.14em] uppercase">
                {isEs ? opening.pack.nameEs : opening.pack.nameEn}
              </h3>
              {opening.refundRc > 0 && (
                <p className="mt-1 text-xs font-bold text-amber-300">
                  {isEs ? `Reembolso por duplicados: +${opening.refundRc.toLocaleString()} RC` : `Duplicate refund: +${opening.refundRc.toLocaleString()} RC`}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              {opening.rewards.map((rw, idx) => (
                <div
                  key={`${rw.id}_${idx}`}
                  className="flex flex-col items-center gap-2 rounded-xl border border-white/20 bg-black/60 p-3 backdrop-blur-md"
                >
                  {rw.kind === 'card' ? (
                    <PlayerCard
                      card={rw.card}
                      ovr={attr.ovr}
                      position={posShort}
                      name={(settings.playerName?.trim() || profile?.displayName?.trim() || 'Jugador10').slice(0, 12)}
                      stats={attr.stats}
                      team={kit.team}
                      isKeeper={kit.isKeeper}
                      equipped={profile?.equipped}
                      pose="bust"
                      size="sm"
                    />
                  ) : (
                    <div
                      className="flex h-[134px] w-[96px] flex-col items-center justify-center rounded-lg border border-white/25 p-2 text-center"
                      style={{ background: `linear-gradient(155deg, ${rw.color}66, #09131e)` }}
                    >
                      <span className="mb-2 h-10 w-10 rounded-full border-2 border-white/75 shadow-lg" style={{ backgroundColor: rw.color }} />
                      <span className="font-display text-xs font-black uppercase">{isEs ? rw.nameEs : rw.nameEn}</span>
                      <span className="mt-1 text-[8px] font-bold uppercase opacity-75">{rw.category}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 text-[9px] font-black uppercase">
                    {rw.duplicate ? (
                      <span className="text-amber-300">+{rw.refundRc} RC</span>
                    ) : (
                      <span className="flex items-center gap-0.5 text-emerald-300">
                        <Check className="h-3 w-3 stroke-[3]" /> NEW
                      </span>
                    )}
                  </div>

                  {onEquipReward && (
                    <button
                      onClick={() => onEquipReward(rw)}
                      className="w-full rounded bg-cyan-400/20 px-2.5 py-1 text-[9px] font-black tracking-wider text-cyan-200 uppercase hover:bg-cyan-400/35 cursor-pointer"
                    >
                      {isEs ? 'EQUIPAR' : 'EQUIP'}
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={onClose}
              className="rounded-lg bg-white px-10 py-3 text-xs font-black tracking-[0.2em] text-slate-950 uppercase shadow-xl hover:bg-cyan-100 cursor-pointer"
            >
              {isEs ? 'GUARDAR EN EL LOCKER' : 'SEND TO LOCKER'}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return createPortal(modalNode, document.body);
}
