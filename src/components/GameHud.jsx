'use client';

import React, { useEffect, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Settings,
  Video,
  Smile,
  Home,
  HelpCircle,
  RotateCcw,
  Trophy,
  Gamepad2,
  X,
  Zap,
  MousePointer,
  Heart,
  Activity,
} from 'lucide-react';
import KickGauge from './KickGauge';
import TacticalRadar from './TacticalRadar';
import GoalkeeperHud from './GoalkeeperHud';
import GlbAvatar from './GlbAvatar';
import PlayerCard from './PlayerCard';
import { assetPath } from '../engine/assetPath';
import { computePlayerAttributes } from '../engine/progression';
import { getKitAppearance } from '../engine/playerPortrait';
import lockerData from '../data/lockerData.json';

export default function GameHud({
  hud,
  settings,
  profile = null,
  activeAccount = null,
  lastReward = null,
  muted,
  onToggleMute,
  onOpenSettings,
  onToggleCamera,
  onEmote,
  onRespawnBall,
  onReturnLobby,
  onRematch,
  onStartSecondHalf,
  onSkipReplay,
  onToggleShiftLock,
  presets,
  config,
  t,
}) {
  const [showLegend, setShowLegend] = useState(false);
  const [padLegendOverride, setPadLegendOverride] = useState(null);
  const isEs = settings.lang === 'es';
  const showPadLegend = padLegendOverride ?? hud.lastInputDevice === 'gamepad';

  useEffect(() => {
    const onKey = (e) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'KeyH' && !e.repeat) {
        setShowLegend((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const getCamBadge = () => {
    if (hud.cameraMode === 'follow') return 'PRO';
    if (hud.cameraMode === 'fifa') return 'FIFA';
    return 'TV';
  };

  const getCamLabel = () => {
    if (hud.cameraMode === 'follow') return t.cameraFifa;
    if (hud.cameraMode === 'fifa') return t.cameraBroadcast;
    return t.cameraFollow;
  };

  const totalHalves = hud.totalHalves || 1;
  const currentHalf = hud.currentHalf || 1;
  const halfDur = hud.halfDuration || settings.duration || 180;
  const elapsedSec = Math.max(0, halfDur - (hud.timeLeftSec ?? halfDur));
  const halfLabel = hud.isPractice
    ? 'PRAC'
    : hud.phase === 'halftime'
    ? (isEs ? 'DESC' : 'HT')
    : totalHalves === 2
    ? (currentHalf === 1 ? (isEs ? '1T' : '1ST') : (isEs ? '2T' : '2ND'))
    : (isEs ? 'ÚNICO' : 'FULL');

  const formatClock = () => {
    if (hud.isPractice) return 'PRAC';
    if (totalHalves === 2) {
      if (hud.phase === 'halftime') return '45:00';
      const frac = Math.max(0, Math.min(1, elapsedSec / Math.max(1, halfDur)));
      const simTotalSec = (currentHalf === 1 ? 0 : 2700) + Math.floor(frac * 2700);
      const min = Math.floor(simTotalSec / 60);
      const sec = simTotalSec % 60;
      return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }
    const min = Math.floor(elapsedSec / 60);
    const sec = elapsedSec % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const staminaPct = Math.max(0, Math.min(100, Math.round((hud.stamina ?? 1) * 100)));
  const staminaColor =
    staminaPct > 55
      ? 'bg-emerald-400'
      : staminaPct > 28
      ? 'bg-amber-400'
      : 'bg-rose-500';

  const powerPct = Math.min(100, Math.round((hud.chargePower || 0) * 100));
  const isBlueHuman = (hud.playerTeam || settings.team) === 'blue';

  const customPlayerName = (
    hud.playerName?.trim() ||
    settings.playerName?.trim() ||
    profile?.displayName?.trim() ||
    activeAccount?.username?.trim() ||
    'Jugador10'
  );

  const safeProfile = profile || {
    activeCardId: 'bronze_geom',
    equipped: {},
    goals: 0,
    assists: 0,
    passes: 0,
    tackles: 0,
    saves: 0,
    wins: 0,
    shotsOnTarget: 0,
  };
  const attr = computePlayerAttributes(safeProfile, settings.position);
  const kit = getKitAppearance(safeProfile.equipped, settings.position);
  const posShort =
    settings.position === 'gk'
      ? (isEs ? 'POR' : 'GK')
      : settings.position === 'left'
      ? (isEs ? 'EI' : 'LW')
      : settings.position === 'right'
      ? (isEs ? 'ED' : 'RW')
      : (isEs ? 'DC' : 'ST');

  const chargeLabel =
    hud.chargeType === 'powerShot'
      ? (isEs ? 'POTENTE' : 'POWER SHOT')
      : hud.chargeType === 'finesse'
      ? (isEs ? 'EFECTO' : 'FINESSE')
      : hud.chargeType === 'chip'
      ? (isEs ? 'VASELINA' : 'CHIP')
      : hud.chargeType === 'lowDriven'
      ? (isEs ? 'RAZO' : 'DRIVEN')
      : hud.chargeType === 'cross'
      ? (isEs ? 'CENTRO' : 'CROSS')
      : hud.chargeType === 'through'
      ? (isEs ? 'FILTRADO' : 'THROUGH')
      : hud.chargeType === 'pass'
      ? (isEs ? 'PASE' : 'PASS')
      : (isEs ? 'TIRO' : 'SHOOT');

  const paceBarPct = hud.isSprinting
    ? 96
    : hud.isExplosive
    ? 100
    : hud.hasPossession
    ? 76
    : 52;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* FIFA 23 Power Shot Dramatic Zoom Vignette */}
      {hud.isCharging && hud.chargeType === 'powerShot' && hud.phase === 'playing' && (
        <div
          className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-150"
          style={{
            background:
              'radial-gradient(circle at 50% 52%, transparent 44%, rgba(250,204,21,0.12) 72%, rgba(8,10,20,0.68) 100%)',
          }}
        />
      )}

      {/* Subtle target reticle on goal mouth while charging shot */}
      {hud.reticle && hud.phase === 'playing' && (
        <div
          className="pointer-events-none fixed z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center"
          style={{ left: `${hud.reticle.x}px`, top: `${hud.reticle.y}px` }}
        >
          <span className="h-4 w-4 rounded-full border border-white/75 bg-white/10 shadow-[0_0_10px_rgba(255,255,255,0.45)]" />
          <span className="absolute h-1.5 w-1.5 rounded-full bg-[#1ce5b0]" />
        </div>
      )}

      {/* Projected Overhead Indicators & Player Nametags */}
      {hud.tags?.map((tag) => (
        <div
          key={tag.id}
          className="pointer-events-none fixed z-10 flex flex-col items-center"
          style={{
            left: `${tag.x}px`,
            top: `${tag.y}px`,
            transform: 'translate(-50%, -100%)',
          }}
        >
          {tag.callingPass && (
            <div className="animate-float-bubble mb-1 rounded-full border border-[#1ce5b0]/80 bg-[#08101f]/90 px-2.5 py-0.5 text-[10px] font-extrabold tracking-widest text-[#1ce5b0] uppercase shadow-lg">
              {t.passBubble}
            </div>
          )}
          {!tag.isHuman && (
            <>
              <span className="text-stroke-sm whitespace-nowrap text-[10px] font-bold tracking-wide text-white/95">
                {tag.name}
              </span>
              <span
                className={`mt-0.5 h-0 w-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent drop-shadow ${
                  tag.team === 'blue' ? 'border-t-blue-400' : 'border-t-rose-400'
                }`}
              />
            </>
          )}
        </div>
      ))}

      {/* Classic FIFA 22 Slim Horizontal Power Bar above Player */}
      <KickGauge gauge={hud.kickGauge} t={t} config={config} />

      {/* Minimal FC 27 Goalkeeper Save UI */}
      <GoalkeeperHud
        gkHud={hud.gkHud}
        visible={settings.showGkUi !== false && hud.isHumanKeeper}
        t={t}
      />

      {/* Timed Finishing Bar */}
      {hud.timedActive !== null && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-[63%] z-30 flex w-36 -translate-x-1/2 flex-col items-center">
          <div className="relative h-2 w-full overflow-hidden rounded-full border border-white/55 bg-[#070d19]/92 shadow-xl">
            <div className="absolute inset-y-0 left-[34%] right-[24%] bg-[#1ce5b0]/85" />
            <div className="absolute inset-y-0 left-[76%] right-0 bg-rose-500/85" />
            <div
              className="absolute inset-y-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_#fff]"
              style={{ left: `${Math.min(100, Math.round(hud.timedActive * 100))}%` }}
            />
          </div>
        </div>
      )}
      {hud.timedBadge && (
        <div
          className="animate-pop-in pointer-events-none fixed left-1/2 top-[57%] z-30 -translate-x-1/2 rounded-full border border-white/30 px-3.5 py-0.5 text-[11px] font-black tracking-[0.16em] text-slate-950 uppercase shadow-2xl"
          style={{ backgroundColor: hud.timedBadge.color }}
        >
          {hud.timedBadge.label}
        </div>
      )}

      {/* Bottom-Center Broadcast Tactical Radar */}
      <TacticalRadar
        radar={hud.radar}
        visible={settings.showRadar !== false && hud.phase !== 'fulltime'}
        gamepadConnected={hud.gamepadConnected}
        cameraMode={hud.cameraMode}
      />

      {/* TOP ROW: EA FC BROADCAST TOP-LEFT SCOREBUG + TOP-RIGHT COMPETITION & UTILITIES */}
      <div className="flex items-start justify-between p-3.5 sm:p-5">
        {/* TOP-LEFT: Broadcast Scorebug matching reference */}
        <div className="flex flex-col items-start">
          {/* Eyebrow Pill */}
          <div className="ml-11 rounded-t border-x border-t border-white/20 bg-[#0b131f]/88 px-2.5 py-[2px] text-[8.5px] font-black tracking-[0.22em] text-white/85 uppercase backdrop-blur-md">
            RAGDOLL SOCCER
          </div>

          {/* Main Scorebar */}
          <div className="fc-hud-glass flex h-10 items-stretch overflow-hidden rounded-md text-white">
            {/* FC Crest Block (extracted fragment from reference UI!) */}
            <div className="flex w-11 items-center justify-center border-r border-white/15 bg-gradient-to-br from-slate-800/95 to-slate-950 p-1.5">
              <img
                src={assetPath('/ui/fc_emblem.png')}
                alt="FC"
                className="h-full w-full object-contain drop-shadow-[0_1px_4px_rgba(255,255,255,0.28)]"
              />
            </div>

            {/* Blue Team */}
            <div className="flex items-center gap-2 bg-gradient-to-r from-blue-600/25 to-transparent pl-2.5 pr-3">
              <span className="flex h-5 w-5 items-center justify-center rounded-sm border border-blue-300/60 bg-blue-600 text-[9px] font-black shadow">
                A
              </span>
              <span className="font-display text-[15px] font-black tracking-[0.1em] uppercase">
                {t.blueTeam.slice(0, 3)}
              </span>
            </div>

            {/* Score Core */}
            <div className="flex items-center justify-center border-x border-white/15 bg-[#060b14]/95 px-3.5">
              <span className="font-display text-xl font-black leading-none text-white tabular-nums">
                {hud.score.blue}
              </span>
              <span className="mx-1.5 text-sm font-bold text-white/50">–</span>
              <span className="font-display text-xl font-black leading-none text-white tabular-nums">
                {hud.score.red}
              </span>
            </div>

            {/* Red Team */}
            <div className="flex items-center gap-2 bg-gradient-to-l from-rose-600/25 to-transparent pl-3 pr-2.5">
              <span className="font-display text-[15px] font-black tracking-[0.1em] uppercase">
                {t.redTeam.slice(0, 3)}
              </span>
              <span className="flex h-5 w-5 items-center justify-center rounded-sm border border-rose-300/60 bg-rose-600 text-[9px] font-black shadow">
                R
              </span>
            </div>

            {/* Broadcast Match Clock */}
            <div className="flex items-center border-l border-white/15 bg-black/55 px-3.5">
              <span className="font-display text-[15px] font-extrabold tracking-wider text-white tabular-nums">
                {formatClock()}
              </span>
            </div>
          </div>

          {/* Sub-strip under Scorebug: Half • Stats • Live */}
          <div className="ml-11 flex items-center gap-3 rounded-b border-x border-b border-white/15 bg-[#09101c]/88 px-3 py-1 text-[9.5px] font-bold tracking-wider text-white/80 backdrop-blur-md">
            <span className="font-black text-white">{halfLabel}</span>
            <span className="text-white/40">|</span>
            <span>⚽ {hud.matchStats?.goals ?? 0}</span>
            <span>🎯 {hud.matchStats?.shotsOnTarget ?? 0}</span>
            <span className="flex items-center gap-1 text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-live-dot" />
              LIVE
            </span>
            {hud.mpRole && (
              <span className="rounded bg-emerald-500/20 px-1.5 py-[1px] text-[8.5px] font-black text-emerald-300 uppercase">
                {hud.mpRoomCode ? `SALA ${hud.mpRoomCode}` : 'P2P'} • {hud.mpRole === 'host' ? 'HOST' : 'GUEST'}
              </span>
            )}
          </div>

          {/* Shot Speed Broadcast Toast */}
          {hud.lastShotSpeed > 45 && hud.phase === 'playing' && (
            <div className="animate-pop-in mt-1.5 flex items-center gap-1.5 rounded border border-emerald-400/35 bg-[#0a0f1c]/88 px-2.5 py-0.5 text-[11px] font-bold text-[#1ce5b0] backdrop-blur-md">
              <Zap className="h-3 w-3 fill-[#1ce5b0]" />
              <span className="tabular-nums">{hud.lastShotSpeed} km/h</span>
            </div>
          )}

          {/* Skill Move / Acrobat Toast */}
          {hud.skillToast && hud.phase === 'playing' && (
            <div className="animate-pop-in mt-1 rounded border border-cyan-300/75 bg-gradient-to-r from-[#081722]/92 to-[#0b2730]/92 px-3 py-0.5 text-[11px] font-black tracking-[0.16em] text-cyan-200 uppercase shadow-[0_0_20px_rgba(34,211,238,0.35)] backdrop-blur-md">
              ★ {hud.skillToast}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Competition Crest Card + Compact Quick Utility Icons */}
        <div className="flex flex-col items-end gap-1.5">
          {/* Competition Badge with extracted trophy fragment */}
          <div className="fc-hud-glass hidden items-center gap-2.5 overflow-hidden rounded-md px-3 py-1.5 sm:flex">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-amber-300/35 bg-gradient-to-br from-slate-800/90 to-slate-950 p-1">
              <img
                src={assetPath('/ui/trophy_crest.png')}
                alt="Trophy"
                className="h-full w-full object-contain drop-shadow-[0_2px_6px_rgba(250,204,21,0.35)]"
              />
            </div>
            <div className="leading-tight">
              <div className="font-display text-[11px] font-black tracking-[0.12em] text-white uppercase">
                RAGDOLL CHAMPIONS
              </div>
              <div className="text-[8.5px] font-bold tracking-[0.18em] text-white/60 uppercase">
                {hud.isPractice
                  ? (isEs ? 'ENTRENAMIENTO' : 'PRACTICE ARENA')
                  : hud.mpRole
                  ? (isEs ? `SALA P2P • ${hud.modeLabel || '8V8'}` : `P2P ROOM • ${hud.modeLabel || '8V8'}`)
                  : `${hud.modeLabel || '8V8'} • ${totalHalves === 2 ? (isEs ? `TIEMPO ${currentHalf}/2` : `HALF ${currentHalf}/2`) : (isEs ? 'COPA FC' : 'GROUP STAGE')}`}
              </div>
            </div>
          </div>

          {/* Sleek Translucent Utility Strip */}
          <div className="pointer-events-auto flex items-center gap-1">
            <button
              onClick={onToggleCamera}
              title={getCamLabel()}
              className="fifa-scorebug flex h-7 items-center gap-1 rounded px-2 text-[10px] font-bold text-white/90 transition hover:border-white/40 hover:text-white cursor-pointer"
            >
              <Video className="h-3 w-3 text-[#1ce5b0]" />
              <span>{getCamBadge()}</span>
            </button>

            <button
              onClick={() => setShowLegend((v) => !v)}
              title={showLegend ? t.hideControls : t.controls}
              className={`fifa-scorebug flex h-7 items-center gap-1 rounded px-2 text-[10px] font-bold transition cursor-pointer ${
                showLegend ? 'border-[#1ce5b0]/70 text-[#1ce5b0]' : 'text-white/85 hover:border-white/40'
              }`}
            >
              <HelpCircle className="h-3 w-3" />
              <span className="hidden md:inline">[H]</span>
            </button>

            <button
              onClick={onToggleMute}
              title={muted ? t.soundOff : t.soundOn}
              className="fifa-scorebug flex h-7 w-7 items-center justify-center rounded text-white/85 transition hover:border-white/40 cursor-pointer"
            >
              {muted ? <VolumeX className="h-3 w-3 text-rose-400" /> : <Volume2 className="h-3 w-3 text-[#1ce5b0]" />}
            </button>

            <button
              onClick={onEmote}
              title={t.emote}
              className="fifa-scorebug hidden h-7 w-7 items-center justify-center rounded text-white/80 transition hover:border-white/40 sm:flex cursor-pointer"
            >
              <Smile className="h-3 w-3 text-amber-300" />
            </button>

            <button
              onClick={onRespawnBall}
              title={t.respawnBall}
              className="fifa-scorebug hidden h-7 w-7 items-center justify-center rounded text-white/80 transition hover:border-white/40 sm:flex cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>

            <button
              onClick={onOpenSettings}
              title={t.settings}
              className="fifa-scorebug flex h-7 w-7 items-center justify-center rounded text-white/85 transition hover:border-white/40 cursor-pointer"
            >
              <Settings className="h-3 w-3" />
            </button>

            <button
              onClick={onReturnLobby}
              title={t.returnLobby}
              className="fifa-scorebug flex h-7 items-center gap-1 rounded px-2 text-[10px] font-bold text-white/85 transition hover:border-white/40 hover:text-white cursor-pointer"
            >
              <Home className="h-3 w-3" />
              <span className="hidden md:inline">{isEs ? 'Menú' : 'Menu'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Kickoff Clean Title */}
      {hud.phase === 'kickoff' && (
        <div className="fixed inset-0 flex items-center justify-center">
          <div className="animate-pop-in flex flex-col items-center">
            <div className="rounded-md bg-[#0a0f1c]/80 px-7 py-2 font-display text-4xl font-extrabold tracking-[0.22em] text-white uppercase backdrop-blur-md sm:text-6xl">
              {t.kickoff}
            </div>
            <div className="mt-2 h-[3px] w-20 rounded-full bg-[#1ce5b0]" />
          </div>
        </div>
      )}

      {/* EA FC BROADCAST GOAL BANNER WITH PLAYER CARD */}
      {hud.phase === 'goal' && hud.lastGoalInfo && (() => {
        const isHumanScorer = !!hud.lastGoalInfo.scorerIsHuman;
        const botSeed = (hud.lastGoalInfo.scorerName || 'BOT').split('').reduce((s, ch) => s + ch.charCodeAt(0), 0);
        const botCardPool = ['bronze_geom', 'silver_geom', 'gold_geom'];
        const botCardId = botCardPool[botSeed % botCardPool.length];
        const botCard = lockerData.cardFamilies.find((c) => c.id === botCardId) || lockerData.cardFamilies[1];
        const botOvr = 74 + (botSeed % 8);
        const botStats = {
          pac: 75 + (botSeed % 7),
          sho: 73 + ((botSeed * 3) % 8),
          pas: 72 + ((botSeed * 5) % 8),
          dri: 74 + ((botSeed * 7) % 8),
          def: 58 + ((botSeed * 2) % 16),
          phy: 71 + ((botSeed * 11) % 8),
        };
        return (
        <div className="animate-goal-flash fixed bottom-32 left-1/2 z-30 flex w-[94%] max-w-lg -translate-x-1/2 items-center gap-3 overflow-hidden rounded-xl border border-white/25 bg-[#080f1d]/92 p-2.5 shadow-[0_24px_64px_rgba(0,0,0,0.75)] backdrop-blur-xl">
          {/* Show PlayerCard on Goal! Bots strictly use standard Bronze/Silver/Gold tiers, never the player's Special Card */}
          <div className="shrink-0">
            <PlayerCard
              card={isHumanScorer ? attr.card : botCard}
              ovr={isHumanScorer ? attr.ovr : botOvr}
              position={hud.lastGoalInfo.scorerRole || posShort}
              name={(isHumanScorer ? customPlayerName : hud.lastGoalInfo.scorerName || 'SCORER').slice(0, 14)}
              stats={isHumanScorer ? attr.stats : botStats}
              team={hud.lastGoalInfo.scorerTeam || kit.team}
              isKeeper={!!hud.lastGoalInfo.scorerIsKeeper}
              equipped={isHumanScorer ? safeProfile.equipped : {}}
              pose="bust"
              size="sm"
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col justify-center pr-2">
            <div className="flex items-center gap-2">
              <span
                className={`rounded px-2.5 py-0.5 font-display text-lg font-black tracking-[0.14em] text-white uppercase shadow ${
                  hud.lastGoalInfo.team === 'blue' ? 'bg-blue-600' : 'bg-rose-600'
                }`}
              >
                {hud.lastGoalInfo.isOwnGoal ? t.ownGoal : t.goal}
              </span>
              <span className="text-[10px] font-bold tracking-[0.18em] text-[#1ce5b0] uppercase">
                {t.scoredBy}
              </span>
            </div>

            <div className="mt-1 truncate font-display text-2xl font-black tracking-wide text-white uppercase">
              {hud.lastGoalInfo.scorerIsHuman ? customPlayerName : hud.lastGoalInfo.scorerName}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-bold text-white/80 tabular-nums">
              <span className="flex items-center gap-1 text-[#1ce5b0]">
                <Zap className="h-3.5 w-3.5 fill-[#1ce5b0]" />
                {hud.lastGoalInfo.speedKmh} km/h
              </span>
              {hud.celebrationLabel && (
                <span className="rounded border border-amber-300/40 bg-amber-400/15 px-2 py-[1px] text-[10px] font-black tracking-[0.14em] text-amber-300 uppercase">
                  ★ {hud.celebrationLabel}
                </span>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* CINEMATIC FIFA GOAL REPLAY OVERLAY */}
      {hud.phase === 'replay' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-5">
          <div className="pointer-events-none fixed inset-x-0 top-0 h-14 bg-gradient-to-b from-black/80 to-transparent" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 to-transparent" />

          <div className="relative flex items-center justify-between">
            <div className="flex items-center gap-2 rounded-md border border-white/25 bg-black/75 px-3.5 py-1.5 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-rose-500 animate-live-dot" />
              <span className="font-display text-sm font-black tracking-[0.2em] text-white uppercase">
                {isEs ? 'REPETICIÓN' : 'REPLAY'}
              </span>
              <span className="text-[10px] font-bold text-cyan-300">0.6×</span>
            </div>

            <button
              onClick={onSkipReplay}
              className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/30 bg-black/75 px-3.5 py-1.5 text-[11px] font-black tracking-wider text-white uppercase backdrop-blur-md hover:bg-white/20 cursor-pointer"
            >
              <span className="rounded bg-white px-1.5 py-[1px] text-[9px] text-slate-950">ESPACIO</span>
              {isEs ? 'SALTAR' : 'SKIP'}
            </button>
          </div>

          <div className="relative mx-auto flex w-full max-w-md flex-col items-center gap-1.5">
            {hud.lastGoalInfo && (
              <div className="text-xs font-extrabold tracking-[0.14em] text-white/90 uppercase">
                {hud.lastGoalInfo.scorerIsHuman ? customPlayerName : hud.lastGoalInfo.scorerName} •{' '}
                <span className="text-cyan-300">{hud.lastGoalInfo.speedKmh} km/h</span>
              </div>
            )}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-300 transition-[width] duration-75"
                style={{ width: `${Math.min(100, Math.round((hud.replayProgress || 0) * 100))}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* COLLAPSIBLE CONTROLS DRAWER */}
      {showLegend && hud.phase !== 'fulltime' && (
        <div className="pointer-events-auto fixed right-3.5 top-24 z-30 w-[268px] animate-pop-in overflow-hidden rounded-lg border border-white/15 bg-[#0a101e]/92 shadow-2xl backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <button
              onClick={() => setPadLegendOverride((v) => !(v ?? showPadLegend))}
              className="flex items-center gap-1.5 rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#1ce5b0] uppercase transition hover:bg-white/18 cursor-pointer"
            >
              <Gamepad2 className="h-3 w-3" />
              <span>{showPadLegend ? t.gamepadMode : t.keyboardMode}</span>
            </button>
            <button
              onClick={() => setShowLegend(false)}
              className="rounded p-0.5 text-white/55 transition hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto p-2.5">
            {(hud.isHumanKeeper ? presets.gkControlsLegend : presets.controlsLegend).map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded bg-white/[0.04] px-2 py-1 text-[10.5px]"
              >
                <span className="truncate font-semibold text-white/85">
                  {isEs ? item.actionEs : item.actionEn}
                </span>
                <span className="shrink-0 rounded bg-white/90 px-1.5 py-[1px] text-[9.5px] font-extrabold text-slate-950">
                  {showPadLegend ? item.pad : item.keys.join(' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT: EA FC PLAYER PORTRAIT, JERSEY # + CUSTOM NAME, STAMINA & OVR (like reference image!) */}
      {hud.phase !== 'fulltime' && (
        <div className="fixed bottom-3.5 left-3.5 flex flex-col items-start gap-1.5 sm:bottom-4 sm:left-5">
          {/* Quick status / camera chips above nameplate */}
          <div className="flex flex-wrap items-center gap-1.5">
            {hud.gamepadConnected && (
              <div className="fifa-scorebug flex items-center gap-1 rounded px-2 py-0.5 text-[9.5px] font-bold text-[#1ce5b0]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#1ce5b0] animate-live-dot" />
                <Gamepad2 className="h-3 w-3" />
                <span>PAD</span>
              </div>
            )}
            {hud.cameraMode === 'follow' && (
              <button
                onClick={onToggleShiftLock}
                className="pointer-events-auto fifa-scorebug flex items-center gap-1 rounded px-2 py-0.5 text-[9.5px] font-semibold text-white/80 transition hover:border-white/35 hover:text-white cursor-pointer"
                title="L"
              >
                <MousePointer className={`h-2.5 w-2.5 ${hud.mouseLookEnabled ? 'text-[#1ce5b0]' : 'text-white/45'}`} />
                <span>{hud.mouseLookEnabled ? (isEs ? 'Cámara Libre [L]' : 'Mouse-look [L]') : 'Pro Auto [L]'}</span>
              </button>
            )}
            {(hud.isExplosive || hud.isJockeying || hud.isShielding || hud.isAgileDribble) && (
              <span className="rounded border border-[#1ce5b0]/40 bg-[#0a101e]/88 px-2 py-0.5 text-[9.5px] font-extrabold tracking-widest text-[#1ce5b0] uppercase backdrop-blur-md">
                {hud.isExplosive ? t.explosiveSprint : hud.isAgileDribble ? t.agileDribble : hud.isShielding ? t.shield : t.jockey}
              </span>
            )}
          </div>

          {/* Horizontal Broadcast Player Card Box */}
          <div className="fc-hud-glass flex w-[256px] items-center gap-2.5 rounded-lg p-2 sm:w-[274px]">
            {/* Real 3D Chest-up Portrait */}
            <div
              className={`h-14 w-14 shrink-0 overflow-hidden rounded-md border ${
                isBlueHuman
                  ? 'border-blue-400/50 bg-gradient-to-b from-blue-900/60 to-slate-950'
                  : 'border-rose-400/50 bg-gradient-to-b from-rose-900/60 to-slate-950'
              }`}
            >
              <GlbAvatar
                equipped={safeProfile.equipped}
                position={settings.position}
                alt={customPlayerName}
                className="h-full w-full rounded-none object-cover object-top"
              />
            </div>

            {/* Name, Position, Stamina & OVR */}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-display text-[15px] font-black tracking-wide text-white uppercase">
                  {hud.playerNumber || 9} {customPlayerName}
                </span>
                <span className="shrink-0 font-display text-xs font-black tracking-wider text-cyan-300 uppercase">
                  {hud.positionShort || posShort}
                </span>
              </div>

              {/* Stamina green bar */}
              <div className="flex items-center gap-1.5">
                <Heart className="h-2.5 w-2.5 shrink-0 text-emerald-400" />
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                  <div
                    className={`h-full transition-[width] duration-100 ${staminaColor}`}
                    style={{ width: `${staminaPct}%` }}
                  />
                </div>
              </div>

              {/* Sprint / Form yellow bar + OVR */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-1 items-center gap-1.5">
                  <Activity className="h-2.5 w-2.5 shrink-0 text-amber-400" />
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-yellow-300 transition-[width] duration-100"
                      style={{ width: `${paceBarPct}%` }}
                    />
                  </div>
                </div>
                <span className="shrink-0 font-display text-[11px] font-extrabold tracking-wider text-white/90 tabular-nums">
                  OVR <strong className="text-sm text-white">{attr.ovr}</strong>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM-RIGHT: EA FC SHOT / POWER METER & BUTTON PROMPT WIDGET (like reference image!) */}
      {hud.phase !== 'fulltime' && (
        <div className="fixed bottom-3.5 right-3.5 flex flex-col items-end gap-1.5 sm:bottom-4 sm:right-5">
          {/* Active Curve indicator chip */}
          {(Math.abs(hud.curve) > 0.05 || hud.curveLatched) && (
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-extrabold tracking-wider uppercase backdrop-blur-md ${
                hud.curveLatched
                  ? 'border border-fuchsia-400/70 bg-fuchsia-950/85 text-fuchsia-200'
                  : 'bg-[#0a101e]/88 text-fuchsia-300'
              }`}
            >
              {hud.curveLatched ? '🔒 ' : ''}
              {t.curve} {hud.curve > 0.02 ? '→' : hud.curve < -0.02 ? '←' : '•'} {Math.abs(Math.round(hud.curve * 100))}%
            </span>
          )}

          <div className="fc-hud-glass w-[248px] rounded-lg px-3 py-2 sm:w-[274px]">
            {/* Top label row */}
            <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-black tracking-[0.12em] uppercase">
              <span className={hud.isCharging ? 'text-[#1ce5b0]' : 'text-white/95'}>
                {hud.isCharging
                  ? `${chargeLabel} ${powerPct}%`
                  : hud.hasPossession
                  ? (isEs ? 'CON BALÓN • LISTO' : 'BALL • READY')
                  : (isEs ? 'DISPARO 0%' : 'SHOOT 0%')}
              </span>
              <span className="text-white/60">POWER</span>
            </div>

            {/* Classic green-yellow-red Power Bar */}
            <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-white/15 bg-black/55">
              <div
                className="fifa-power-grad h-full transition-[width] duration-75"
                style={{ width: `${hud.isCharging ? powerPct : 0}%` }}
              />
              {[25, 50, 75].map((tick) => (
                <div
                  key={tick}
                  className="pointer-events-none absolute inset-y-0 w-[1px] bg-[#070d18]/80"
                  style={{ left: `${tick}%` }}
                />
              ))}
            </div>

            {/* Button Prompt Strip (Gamepad or Keyboard) */}
            <div className="mt-2 flex items-center justify-between text-[9px] font-extrabold tracking-wider text-white/80 uppercase">
              {showPadLegend ? (
                <>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-sky-500 text-[8px] font-black text-slate-950">X</span>
                    {isEs ? 'CENT' : 'CROSS'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white">B</span>
                    {isEs ? 'TIRO' : 'SHOOT'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-400 text-[8px] font-black text-slate-950">A</span>
                    {isEs ? 'PASE' : 'PASS'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-400 text-[8px] font-black text-slate-950">Y</span>
                    {isEs ? 'FILT' : 'THROUGH'}
                  </span>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-1">
                    <span className="rounded bg-rose-500 px-1 text-[8px] font-black text-white">LMB</span>
                    {isEs ? 'TIRO' : 'SHOOT'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="rounded bg-emerald-400 px-1 text-[8px] font-black text-slate-950">J/RMB</span>
                    {isEs ? 'PASE' : 'PASS'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="rounded bg-sky-400 px-1 text-[8px] font-black text-slate-950">C</span>
                    {isEs ? 'CENT' : 'CROSS'}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="rounded bg-amber-400 px-1 text-[8px] font-black text-slate-950">U</span>
                    {isEs ? 'FILT' : 'THROUGH'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HALF-TIME INTERMISSION OVERLAY (8v8 Real 2-Half Match) */}
      {hud.phase === 'halftime' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#060a14]/65 p-4 backdrop-blur-md">
          <div className="fifa-panel animate-pop-in w-full max-w-md rounded-xl p-6 text-center text-white">
            <img
              src={assetPath('/ui/trophy_crest.png')}
              alt="Half Time"
              className="mx-auto h-11 w-11 object-contain drop-shadow"
            />
            <p className="mt-2 text-[11px] font-black tracking-[0.24em] text-[#1ce5b0] uppercase">
              {isEs ? 'MEDIO TIEMPO • 45:00' : 'HALF TIME • 45:00'}
            </p>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-wide uppercase">
              {isEs ? 'FIN DEL 1ER TIEMPO' : 'END OF 1ST HALF'}
            </h2>

            <div className="my-4 flex items-center justify-center gap-4 rounded-lg border border-white/10 bg-[#070c17]/75 py-3">
              <div className="flex flex-col items-center px-3">
                <span className="text-[10px] font-bold tracking-widest text-blue-400 uppercase">{t.blueTeam}</span>
                <span className="font-display text-4xl font-black leading-none tabular-nums">{hud.score.blue}</span>
              </div>
              <span className="text-xl font-bold text-white/25">–</span>
              <div className="flex flex-col items-center px-3">
                <span className="text-[10px] font-bold tracking-widest text-rose-400 uppercase">{t.redTeam}</span>
                <span className="font-display text-4xl font-black leading-none tabular-nums">{hud.score.red}</span>
              </div>
            </div>

            {hud.mpRole !== 'client' ? (
              <button
                onClick={onStartSecondHalf}
                className="w-full rounded-lg bg-[#1ce5b0] py-3 text-xs font-black tracking-[0.16em] text-slate-950 uppercase transition hover:bg-[#3bf0bf] cursor-pointer"
              >
                {isEs
                  ? `INICIAR 2° TIEMPO (${hud.halftimeLeftSec || 0}s)`
                  : `START 2ND HALF (${hud.halftimeLeftSec || 0}s)`}
              </button>
            ) : (
              <div className="rounded-lg border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-cyan-200 uppercase">
                {isEs ? 'Esperando al Host para iniciar 2° tiempo...' : 'Waiting for Host to start 2nd half...'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FULL-TIME RESULT OVERLAY */}
      {hud.phase === 'fulltime' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#060a14]/70 p-4 backdrop-blur-md">
          <div className="fifa-panel animate-pop-in w-full max-w-md rounded-xl p-6 text-white">
            <Trophy className="mx-auto h-10 w-10 text-[#1ce5b0]" />
            <p className="mt-2 text-center text-[11px] font-bold tracking-[0.24em] text-white/55 uppercase">
              {t.fullTime}
            </p>
            <h2 className="mt-1 text-center font-display text-4xl font-extrabold tracking-wide uppercase">
              {hud.score.blue > hud.score.red
                ? t.winnerBlue
                : hud.score.red > hud.score.blue
                ? t.winnerRed
                : t.draw}
            </h2>

            <div className="my-4 flex items-center justify-center gap-4 rounded-lg border border-white/10 bg-[#070c17]/75 py-3.5">
              <div className="flex flex-col items-center px-3">
                <span className="text-[10px] font-bold tracking-widest text-blue-400 uppercase">
                  {t.blueTeam}
                </span>
                <span className="font-display text-5xl font-black leading-none tabular-nums">
                  {hud.score.blue}
                </span>
              </div>
              <span className="text-2xl font-bold text-white/25">–</span>
              <div className="flex flex-col items-center px-3">
                <span className="text-[10px] font-bold tracking-widest text-rose-400 uppercase">
                  {t.redTeam}
                </span>
                <span className="font-display text-5xl font-black leading-none tabular-nums">
                  {hud.score.red}
                </span>
              </div>
            </div>

            {lastReward && (
              <div className="mb-4 grid grid-cols-3 gap-2 rounded-lg border border-cyan-300/25 bg-cyan-950/30 p-2.5 text-center">
                <div>
                  <div className="font-display text-2xl font-black text-cyan-300">{lastReward.grade} ({lastReward.rating})</div>
                  <div className="text-[9px] font-bold tracking-wider text-white/55 uppercase">RATING</div>
                </div>
                <div>
                  <div className="font-display text-2xl font-black text-amber-300">+{lastReward.totalRc}</div>
                  <div className="text-[9px] font-bold tracking-wider text-white/55 uppercase">RC COINS</div>
                </div>
                <div>
                  <div className="font-display text-2xl font-black text-emerald-300">+{lastReward.xpEarned}</div>
                  <div className="text-[9px] font-bold tracking-wider text-white/55 uppercase">XP</div>
                </div>
              </div>
            )}

            <div className="flex gap-2.5">
              <button
                onClick={onRematch}
                className="flex-1 rounded-lg bg-[#1ce5b0] py-3 text-xs font-black tracking-[0.16em] text-slate-950 uppercase transition hover:bg-[#3bf0bf] cursor-pointer"
              >
                {t.rematch}
              </button>
              <button
                onClick={onReturnLobby}
                className="flex-1 rounded-lg border border-white/18 bg-white/8 py-3 text-xs font-extrabold tracking-[0.16em] text-white uppercase transition hover:bg-white/16 cursor-pointer"
              >
                {t.returnLobby}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
