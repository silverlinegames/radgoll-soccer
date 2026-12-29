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
} from 'lucide-react';
import KickGauge from './KickGauge';
import TacticalRadar from './TacticalRadar';
import GoalkeeperHud from './GoalkeeperHud';

export default function GameHud({
  hud,
  settings,
  lastReward = null,
  muted,
  onToggleMute,
  onOpenSettings,
  onToggleCamera,
  onEmote,
  onRespawnBall,
  onReturnLobby,
  onRematch,
  onSkipReplay,
  onToggleShiftLock,
  presets,
  config,
  t,
}) {
  // Clean unobstructed FIFA pitch by default — toggle legend with H or the ? pill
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

  const formatClock = () => {
    if (hud.isPractice) return 'PRAC';
    const elapsed = Math.max(0, (settings.duration || 180) - (hud.timeLeftSec ?? settings.duration ?? 180));
    const min = Math.floor(elapsed / 60);
    const sec = elapsed % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  const staminaPct = Math.max(0, Math.min(100, Math.round((hud.stamina ?? 1) * 100)));
  const staminaColor =
    staminaPct > 55
      ? 'bg-[#1ce5b0]'
      : staminaPct > 28
      ? 'bg-amber-400'
      : 'bg-rose-500';

  const powerPct = Math.min(100, Math.round((hud.chargePower || 0) * 100));
  const isBlueHuman = (hud.playerTeam || settings.team) === 'blue';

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

      {/* Subtle FIFA target indicator on goal mouth ONLY while charging a shot */}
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

      {/* FIFA 22 Timed Finishing Bar */}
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

      {/* Subtle Bottom-Center FIFA 22 Tactical Radar */}
      <TacticalRadar
        radar={hud.radar}
        visible={settings.showRadar !== false && hud.phase !== 'fulltime'}
      />

      {/* TOP ROW: AUTHENTIC FIFA 22 TOP-LEFT SCOREBUG + COMPACT RIGHT UTILITIES */}
      <div className="flex items-start justify-between p-3.5 sm:p-5">
        {/* TOP-LEFT: Broadcast Scorebug (Premier League / FIFA 22 Style) */}
        <div className="flex flex-col items-start gap-1.5">
          <div className="fc-hud-glass flex h-9 items-stretch overflow-hidden rounded-md text-white">
            {/* Blue team code + color stripe */}
            <div className="flex items-center gap-2 pl-2.5 pr-3">
              <span className="h-4 w-1 rounded-full bg-blue-500" />
              <span className="font-display text-sm font-extrabold tracking-[0.12em]">
                {t.blueTeam.slice(0, 3)}
              </span>
            </div>

            {/* Crisp white/dark score core */}
            <div className="flex items-center justify-center bg-gradient-to-b from-slate-900 to-slate-950 px-3 text-white">
              <span className="font-display text-lg font-black leading-none text-white tabular-nums">
                {hud.score.blue}
              </span>
              <span className="mx-1.5 text-xs font-bold text-cyan-300/75">–</span>
              <span className="font-display text-lg font-black leading-none text-white tabular-nums">
                {hud.score.red}
              </span>
            </div>

            {/* Red team code + color stripe */}
            <div className="flex items-center gap-2 pl-3 pr-2.5">
              <span className="font-display text-sm font-extrabold tracking-[0.12em]">
                {t.redTeam.slice(0, 3)}
              </span>
              <span className="h-4 w-1 rounded-full bg-rose-500" />
            </div>

            {/* Clean Match Clock */}
            <div className="flex items-center border-l border-white/12 bg-white/8 px-3">
              <span className="font-display text-xs font-bold tracking-wider text-white/95 tabular-nums">
                {formatClock()}
              </span>
            </div>
          </div>

          {/* Shot Speed Broadcast Toast (only right after striking!) */}
          {hud.lastShotSpeed > 45 && hud.phase === 'playing' && (
            <div className="animate-pop-in flex items-center gap-1.5 rounded bg-[#0a0f1c]/82 px-2.5 py-0.5 text-[11px] font-bold text-[#1ce5b0] backdrop-blur-md">
              <Zap className="h-3 w-3 fill-[#1ce5b0]" />
              <span className="tabular-nums">{hud.lastShotSpeed} km/h</span>
            </div>
          )}

          {/* Skill Move / Acrobat Toast (Chilena / Escorpión / Cabezazo / Bicicleta!) */}
          {hud.skillToast && hud.phase === 'playing' && (
            <div className="animate-pop-in rounded border border-cyan-300/75 bg-gradient-to-r from-[#081722]/92 to-[#0b2730]/92 px-3 py-0.5 text-[11px] font-black tracking-[0.16em] text-cyan-200 uppercase shadow-[0_0_20px_rgba(34,211,238,0.35)] backdrop-blur-md">
              ★ {hud.skillToast}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Minimal Translucent Control Strip */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            onClick={onToggleCamera}
            title={getCamLabel()}
            className="fifa-scorebug flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold text-white/90 transition hover:border-white/35 hover:text-white cursor-pointer"
          >
            <Video className="h-3.5 w-3.5 text-[#1ce5b0]" />
            <span>{getCamBadge()}</span>
          </button>

          <button
            onClick={() => setShowLegend((v) => !v)}
            title={showLegend ? t.hideControls : t.controls}
            className={`fifa-scorebug flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold transition cursor-pointer ${
              showLegend ? 'border-[#1ce5b0]/70 text-[#1ce5b0]' : 'text-white/85 hover:border-white/35'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">[H] {t.controlsShort || t.controls}</span>
          </button>

          <button
            onClick={onToggleMute}
            title={muted ? t.soundOff : t.soundOn}
            className="fifa-scorebug flex h-8 w-8 items-center justify-center rounded-md text-white/85 transition hover:border-white/35 cursor-pointer"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 text-[#1ce5b0]" />}
          </button>

          <button
            onClick={onEmote}
            title={t.emote}
            className="fifa-scorebug hidden h-8 w-8 items-center justify-center rounded-md text-white/80 transition hover:border-white/35 sm:flex cursor-pointer"
          >
            <Smile className="h-3.5 w-3.5 text-amber-300" />
          </button>

          <button
            onClick={onRespawnBall}
            title={t.respawnBall}
            className="fifa-scorebug hidden h-8 w-8 items-center justify-center rounded-md text-white/80 transition hover:border-white/35 sm:flex cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={onOpenSettings}
            title={t.settings}
            className="fifa-scorebug flex h-8 w-8 items-center justify-center rounded-md text-white/85 transition hover:border-white/35 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={onReturnLobby}
            title={t.returnLobby}
            className="fifa-scorebug flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-bold text-white/85 transition hover:border-white/35 hover:text-white cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{isEs ? 'Menú' : 'Menu'}</span>
          </button>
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

      {/* AUTHENTIC FIFA BROADCAST LOWER-THIRD GOAL BANNER */}
      {hud.phase === 'goal' && hud.lastGoalInfo && (
        <div className="animate-goal-flash fixed bottom-28 left-1/2 z-30 flex w-[92%] max-w-md -translate-x-1/2 overflow-hidden rounded-lg border border-white/20 bg-[#0a101e]/92 shadow-2xl backdrop-blur-xl">
          <div
            className={`flex items-center justify-center px-4 font-display text-2xl font-black tracking-[0.12em] text-white ${
              hud.lastGoalInfo.team === 'blue' ? 'bg-blue-600' : 'bg-rose-600'
            }`}
          >
            {hud.lastGoalInfo.isOwnGoal ? t.ownGoal : t.goal}
          </div>
          <div className="flex flex-1 flex-col justify-center px-4 py-2.5">
            <span className="text-[10px] font-bold tracking-[0.18em] text-[#1ce5b0] uppercase">
              {t.scoredBy}
            </span>
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-display text-xl font-extrabold tracking-wide text-white">
                {hud.lastGoalInfo.scorerName}
              </span>
              <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-white/75 tabular-nums">
                <Zap className="h-3 w-3 text-[#1ce5b0]" />
                {hud.lastGoalInfo.speedKmh} km/h
              </span>
            </div>
            {hud.celebrationLabel && (
              <span className="mt-0.5 text-[10px] font-black tracking-[0.16em] text-amber-300 uppercase">
                ★ {hud.celebrationLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* CINEMATIC FIFA GOAL REPLAY OVERLAY */}
      {hud.phase === 'replay' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-5">
          {/* Subtle top/bottom broadcast letterbox bars */}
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
                {hud.lastGoalInfo.scorerName} • <span className="text-cyan-300">{hud.lastGoalInfo.speedKmh} km/h</span>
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

      {/* COLLAPSIBLE CONTROLS DRAWER (hidden by default so pitch stays clean like FIFA!) */}
      {showLegend && hud.phase !== 'fulltime' && (
        <div className="pointer-events-auto fixed left-3.5 top-[68px] z-30 w-[268px] animate-pop-in overflow-hidden rounded-lg border border-white/15 bg-[#0a101e]/92 shadow-2xl backdrop-blur-xl">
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

      {/* BOTTOM-LEFT: Minimal Status / Gamepad / Mouse-Look Toggle */}
      {hud.phase !== 'fulltime' && (
        <div className="fixed bottom-3.5 left-3.5 flex flex-col items-start gap-1.5">
          {hud.gamepadConnected && (
            <div className="fifa-scorebug flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold text-[#1ce5b0]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1ce5b0] animate-live-dot" />
              <Gamepad2 className="h-3 w-3" />
              <span>{t.gamepadConnected}</span>
            </div>
          )}
          {hud.cameraMode === 'follow' && (
            <button
              onClick={onToggleShiftLock}
              className="pointer-events-auto fifa-scorebug flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10px] font-semibold text-white/75 transition hover:border-white/35 hover:text-white cursor-pointer"
              title="L"
            >
              <MousePointer className={`h-3 w-3 ${hud.mouseLookEnabled ? 'text-[#1ce5b0]' : 'text-white/45'}`} />
              <span>
                {hud.mouseLookEnabled
                  ? isEs
                    ? 'Cámara libre ON [L]'
                    : 'Mouse-look ON [L]'
                  : isEs
                  ? 'Pro Auto [L]'
                  : 'Pro Auto [L]'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* BOTTOM-RIGHT: AUTHENTIC FIFA 22 PLAYER NAMEPLATE + STAMINA + 4-BAR POWER */}
      {hud.phase !== 'fulltime' && (
        <div className="fixed bottom-3.5 right-3.5 flex flex-col items-end gap-1.5">
          {/* Active Stance / Curve chips */}
          <div className="flex items-center gap-1.5">
            {(hud.isExplosive || hud.isJockeying || hud.isShielding || hud.isAgileDribble) && (
              <span className="rounded bg-[#0a101e]/88 px-2 py-0.5 text-[10px] font-extrabold tracking-widest text-[#1ce5b0] uppercase backdrop-blur-md">
                {hud.isExplosive ? t.explosiveSprint : hud.isAgileDribble ? t.agileDribble : hud.isShielding ? t.shield : t.jockey}
              </span>
            )}
            {(Math.abs(hud.curve) > 0.05 || hud.curveLatched) && (
              <span className={`rounded px-2 py-0.5 text-[10px] font-extrabold tracking-wider uppercase backdrop-blur-md ${
                hud.curveLatched ? 'border border-fuchsia-400/70 bg-fuchsia-950/85 text-fuchsia-200' : 'bg-[#0a101e]/88 text-fuchsia-300'
              }`}>
                {hud.curveLatched ? '🔒 ' : ''}{t.curve} {hud.curve > 0.02 ? '→' : hud.curve < -0.02 ? '←' : '•'} {Math.abs(Math.round(hud.curve * 100))}%
              </span>
            )}
          </div>

          {/* FIFA / FC Edition Corner Player Card */}
          <div className="fc-hud-glass w-52 overflow-hidden rounded-md px-3 py-2">
            {/* Power Bar right above player name (classic FIFA corner placement!) */}
            <div className="relative mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="fifa-power-grad h-full transition-[width] duration-75"
                style={{ width: `${hud.isCharging ? powerPct : 0}%` }}
              />
              {[25, 50, 75].map((tick) => (
                <div
                  key={tick}
                  className="pointer-events-none absolute inset-y-0 w-[1px] bg-[#0a0f1c]/80"
                  style={{ left: `${tick}%` }}
                />
              ))}
            </div>

            {/* Player Name & Locked Role Badge */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className={`h-2.5 w-1 shrink-0 rounded-full ${
                    isBlueHuman ? 'bg-blue-500' : 'bg-rose-500'
                  }`}
                />
                <span className="truncate font-display text-sm font-extrabold tracking-wide text-white uppercase">
                  {hud.playerName || settings.playerName}
                </span>
              </div>
              <span className="shrink-0 rounded bg-white/12 px-1.5 py-[1px] text-[9.5px] font-extrabold tracking-wider text-white/90 uppercase">
                {hud.positionShort || (hud.isHumanKeeper ? 'POR' : 'DC')}
              </span>
              {hud.mpRole && (
                <span className="shrink-0 rounded border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-[1px] text-[9px] font-black tracking-wider text-emerald-300 uppercase">
                  {hud.mpRoomCode ? `SALA ${hud.mpRoomCode}` : 'ONLINE'} • {hud.mpRole === 'host' ? 'HOST' : 'P2P'}
                </span>
              )}
            </div>

            {/* Stamina Meter */}
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className={`h-full transition-[width] duration-100 ${staminaColor}`}
                style={{ width: `${staminaPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* FULL-TIME RESULT OVERLAY (Clean FIFA Match Summary Card) */}
      {hud.phase === 'fulltime' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#060a14]/70 p-4 backdrop-blur-md">
          <div className="fifa-panel animate-pop-in w-full max-w-md rounded-xl p-6 text-center text-white">
            <Trophy className="mx-auto h-10 w-10 text-[#1ce5b0]" />
            <p className="mt-2 text-[11px] font-bold tracking-[0.24em] text-white/55 uppercase">
              {t.fullTime}
            </p>
            <h2 className="mt-1 font-display text-4xl font-extrabold tracking-wide uppercase">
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
