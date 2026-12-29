'use client';

import React, { useEffect, useState } from 'react';
import {
  Flag,
  Shirt,
  Settings,
  Wifi,
  Trophy,
  Users,
  X,
  Play,
  Globe,
  Shield,
  Check,
  SlidersHorizontal,
  Gamepad2,
  Sparkles,
} from 'lucide-react';
import LockerPanel from './LockerPanel';
import StorePanel from './StorePanel';
import PlayerCard from './PlayerCard';
import { assetPath } from '../engine/assetPath';
import GlbAvatar from './GlbAvatar';
import { getKitAppearance } from '../engine/playerPortrait';
import { computePlayerAttributes } from '../engine/progression';

const HOME_TILES = ['kickoff', 'career', 'league', 'rut', 'practice', 'customize', 'settings'];
const NAV_ORDER = ['home', 'play', 'club', 'locker', 'store', 'season'];

export default function LobbyOverlay({
  settings,
  profile,
  activeAccount = null,
  gamepadConnected = false,
  updateSettings,
  onUpdateProfile,
  onOpenPack,
  onEquipReward,
  onOpenAccount,
  onLockerStateChange,
  onRotateHero,
  onStart,
  onOpenMultiplayer,
  mpStatus,
  mpMemberCount = 0,
  registerMenuPad,
  presets,
  teams,
  t,
}) {
  const [navTab, setNavTab] = useState('home'); // home | play | club | locker | store | season
  const [modal, setModal] = useState(null); // null | kickoff | career | customize | settings
  const [focusIdx, setFocusIdx] = useState(0);
  const [studioPreview, setStudioPreview] = useState(true);
  const isEs = settings.lang === 'es';
  const kit = getKitAppearance(profile.equipped, settings.position);
  const activeMode = presets.modes.find((m) => m.id === settings.mode) || presets.modes[0];
  const activePos = presets.positions.find((p) => p.id === settings.position) || presets.positions[1];
  const attr = computePlayerAttributes(profile, settings.position);
  const posShort =
    settings.position === 'gk' ? 'GK' : settings.position === 'left' ? 'LW' : settings.position === 'right' ? 'RW' : 'ST';

  // Sync 3D engine pedestal & accessories whenever Locker / preview changes
  useEffect(() => {
    const inLockerStudio = navTab === 'locker' && studioPreview;
    onLockerStateChange?.({
      studioMode: inLockerStudio,
      equipped: profile.equipped,
      kitTeam: profile.equipped?.kits === 'kit_blue_away' ? 'blue' : profile.equipped?.kits === 'kit_emerald_pro' ? 'blue_gk' : 'red',
    });
  }, [navTab, studioPreview, profile.equipped, onLockerStateChange]);

  const selectTab = (id) => {
    setNavTab(id);
    if (id === 'home') setModal(null);
    else if (id === 'play') setModal('kickoff');
    else if (id === 'club') setModal('career');
    else if (id === 'locker' || id === 'store' || id === 'season') setModal(null);
  };

  const closeToHome = () => {
    setModal(null);
    setNavTab('home');
  };

  const activateTile = (idx) => {
    const id = HOME_TILES[idx] || 'kickoff';
    if (id === 'kickoff') onStart();
    else if (id === 'career') { setNavTab('club'); setModal('career'); }
    else if (id === 'league') { onOpenMultiplayer?.(); }
    else if (id === 'rut') setNavTab('locker');
    else if (id === 'practice') onStart({ mode: 'practice' });
    else if (id === 'customize') setNavTab('locker');
    else if (id === 'settings') setModal('settings');
  };

  // Gamepad Menu Navigation across ALL tabs & modals!
  useEffect(() => {
    const handler = (action) => {
      const ci = NAV_ORDER.indexOf(navTab);
      if (action === 'nextTab') {
        selectTab(NAV_ORDER[(ci + 1) % NAV_ORDER.length]);
        return;
      }
      if (action === 'prevTab') {
        selectTab(NAV_ORDER[(ci - 1 + NAV_ORDER.length) % NAV_ORDER.length]);
        return;
      }
      if (action === 'quick') { onStart(); return; }
      if (action === 'back') {
        if (modal || navTab !== 'home') closeToHome();
        return;
      }
      if (action === 'confirm') {
        if (navTab === 'home' && !modal) activateTile(focusIdx);
        else if (modal === 'kickoff' || modal === 'career') onStart();
        return;
      }
      if (navTab === 'home' && !modal) {
        if (action === 'right') setFocusIdx((i) => Math.min(HOME_TILES.length - 1, i + 1));
        else if (action === 'left') setFocusIdx((i) => Math.max(0, i - 1));
        else if (action === 'down') setFocusIdx((i) => (i <= 1 ? i + 2 : i === 2 ? 4 : i === 3 ? 6 : i));
        else if (action === 'up') setFocusIdx((i) => (i >= 4 ? (i === 4 ? 2 : 3) : i >= 2 ? i - 2 : i));
      } else if (modal === 'career') {
        const ids = presets.positions.map((p) => p.id);
        const idx = ids.indexOf(settings.position);
        if (action === 'right' || action === 'down') updateSettings({ position: ids[(idx + 1) % ids.length] });
        if (action === 'left' || action === 'up') updateSettings({ position: ids[(idx - 1 + ids.length) % ids.length] });
      }
    };
    registerMenuPad?.(handler);
    return () => registerMenuPad?.(null);
  });

  const navItems = [
    { id: 'home', label: 'HOME' },
    { id: 'play', label: 'PLAY' },
    { id: 'club', label: 'CLUB' },
    { id: 'locker', label: 'LOCKER' },
    { id: 'store', label: 'STORE' },
    { id: 'season', label: 'SEASON 1' },
  ];

  const pitchPins = [
    { id: 'left', cx: 132, cy: 36, short: isEs ? 'EI' : 'LW' },
    { id: 'center', cx: 162, cy: 84, short: isEs ? 'DC' : 'ST' },
    { id: 'right', cx: 132, cy: 132, short: isEs ? 'ED' : 'RW' },
    { id: 'gk', cx: 34, cy: 84, short: isEs ? 'POR' : 'GK' },
  ];

  const ringCls = (idx) =>
    focusIdx === idx && !modal && navTab === 'home'
      ? 'ring-2 ring-cyan-300 shadow-[0_0_26px_rgba(34,211,238,0.45)] scale-[1.015]'
      : '';

  const showLockerBg = navTab === 'locker' && studioPreview;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between overflow-hidden">
      {/* Optional dark Locker Room studio backdrop on left/behind (keeps right 3D player sharp!) */}
      {showLockerBg && (
        <div
          className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-50 transition-opacity duration-300"
          style={{ backgroundImage: `url(${assetPath('/textures/locker_room_bg.jpg')})` }}
        />
      )}

      {/* Atmospheric scrim keeping right 3D jugador2.glb bright & crisp */}
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-r from-[#06111c]/84 via-[#071522]/42 to-transparent" />
      <div className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-[#040b14]/88 to-transparent" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#040b14]/90 to-transparent" />

      {/* Geometric FC cyan/teal accent wireframes */}
      <svg className="pointer-events-none fixed inset-0 h-full w-full opacity-45" viewBox="0 0 1280 720" preserveAspectRatio="none">
        <polygon points="-20,160 220,120 40,340" fill="none" stroke="rgba(45,212,191,0.45)" strokeWidth="1.5" />
        <polygon points="-10,275 85,295 -10,390" fill="none" stroke="rgba(34,211,238,0.75)" strokeWidth="2.2" />
        <polygon points="1295,120 1185,380 1295,430" fill="none" stroke="rgba(163,230,53,0.35)" strokeWidth="1.5" />
        <polygon points="1295,525 1190,625 1295,625" fill="none" stroke="rgba(34,211,238,0.68)" strokeWidth="2" />
      </svg>

      {/* TOP NAVIGATION BAR (HOME | PLAY | CLUB | LOCKER | STORE | SEASON 1 + RB) */}
      <header className="pointer-events-auto relative z-10 flex items-center justify-between px-4 pt-3.5 pb-2 sm:px-8">
        <div className="flex items-center gap-5 lg:gap-7">
          <button onClick={closeToHome} className="flex items-center gap-2 text-left cursor-pointer">
            <svg viewBox="0 0 42 36" className="h-7 w-8 shrink-0">
              <polygon points="4,4 38,4 32,12 12,12 8,32 0,32" fill="#ffffff" />
              <polygon points="16,16 32,16 28,23 19,23 17,32 10,32" fill="#ffffff" />
            </svg>
            <div className="leading-[0.92]">
              <div className="font-display text-base font-black italic tracking-wide text-white sm:text-lg">RAGDOLL</div>
              <div className="font-display text-base font-black italic tracking-wide text-white sm:text-lg">SOCCER</div>
              <div className="mt-0.5 inline-block border border-white/50 px-1 py-[0.5px] text-[7px] font-extrabold tracking-[0.2em] text-white/90">FC EDITION</div>
            </div>
          </button>

          <span className="hidden h-7 w-[1px] bg-white/25 md:block" />

          <nav className="hidden items-center gap-4 lg:gap-5 md:flex">
            {navItems.map((item) => {
              const active = navTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => selectTab(item.id)}
                  className={`relative text-[11.5px] font-bold tracking-[0.14em] transition cursor-pointer ${
                    active ? 'text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && <span className="absolute -bottom-1.5 inset-x-0 h-[2px] rounded-full bg-cyan-300" />}
                </button>
              );
            })}
            <button
              onClick={() => selectTab(NAV_ORDER[(NAV_ORDER.indexOf(navTab) + 1) % NAV_ORDER.length])}
              className="rounded border border-white/35 bg-white/10 px-1.5 py-[1px] text-[9px] font-extrabold text-white/85 hover:bg-white/20 cursor-pointer"
            >
              RB
            </button>
          </nav>
        </div>

        {/* Right: XP LVL | RC Coins | Avatar | Server Ping */}
        <div className="flex items-center gap-3.5 text-[11px]">
          <button
            onClick={onOpenAccount}
            className="hidden items-center gap-2 rounded-md border border-transparent px-1.5 py-1 hover:border-cyan-300/40 hover:bg-white/5 lg:flex cursor-pointer"
            title={isEs ? 'Nivel y Recompensas' : 'Level & Rewards'}
          >
            <div className="flex h-7 w-7 items-center justify-center rounded border border-cyan-300/60 bg-cyan-500/15 text-[9px] font-black text-cyan-200">
              XP
            </div>
            <div className="w-24 text-left">
              <div className="flex items-center justify-between text-[10px] font-extrabold tracking-wider text-white">
                <span>LVL {attr.level}</span>
                {attr.rank && <span className="text-[8px]" style={{ color: attr.rank.color }}>{attr.rank.label}</span>}
              </div>
              <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-teal-300" style={{ width: `${Math.max(8, attr.xpProgress)}%` }} />
              </div>
            </div>
          </button>

          <button
            onClick={() => selectTab('store')}
            className="hidden items-center gap-1.5 rounded-full border border-amber-300/30 bg-black/35 px-2.5 py-1 font-bold text-white hover:border-amber-300/70 sm:flex cursor-pointer"
          >
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-yellow-600 text-[9px] font-black text-slate-950">R</span>
            <span className="tabular-nums tracking-wide">{profile.coins.toLocaleString()} RC</span>
          </button>

          <div className="flex flex-col items-end">
            <div className="flex items-center gap-2">
              <button onClick={onOpenAccount} className="flex items-center gap-2 rounded-full border border-transparent px-1 py-0.5 hover:border-cyan-300/50 cursor-pointer">
                <GlbAvatar
                  equipped={profile.equipped}
                  position={settings.position}
                  alt="avatar"
                  className="h-6 w-6 rounded-full border border-cyan-300/60"
                />
                <span className="text-xs font-bold tracking-wide text-white">
                  {settings.playerName?.trim() || activeAccount?.username || 'PRO_PLAYER99'}
                </span>
              </button>
              <button
                onClick={() => updateSettings({ lang: isEs ? 'en' : 'es' })}
                className="flex items-center gap-1 rounded border border-white/25 bg-white/10 px-1.5 py-0.5 text-[9.5px] font-bold text-white hover:bg-white/20 cursor-pointer"
              >
                <Globe className="h-3 w-3 text-cyan-300" />
                {isEs ? 'ES' : 'EN'}
              </button>
            </div>
            <div className="mt-0.5 hidden items-center gap-2 text-[9px] font-semibold text-white/75 sm:flex">
              {gamepadConnected && <span className="flex items-center gap-1 text-cyan-300"><Gamepad2 className="h-3 w-3" />PAD</span>}
              <button
                onClick={onOpenMultiplayer}
                className="flex items-center gap-1 rounded px-1 py-[1px] hover:bg-white/10 hover:text-emerald-300 transition cursor-pointer"
                title={isEs ? 'Salas Online P2P' : 'Online P2P Rooms'}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-live-dot" />
                {mpStatus?.status === 'open' ? `P2P ${mpStatus.roomCode}` : 'P2P Online'}
              </button>
              <span className="flex items-center gap-1"><Wifi className="h-2.5 w-2.5 text-emerald-400" />18ms</span>
            </div>
          </div>
        </div>
      </header>

      {/* MAIN AREA */}
      <main className="relative z-10 flex flex-1 items-center overflow-y-auto px-4 py-2 sm:px-8">
        {navTab === 'locker' ? (
          <LockerPanel
            profile={profile}
            settings={settings}
            onUpdateProfile={onUpdateProfile}
            onUpdateSettings={updateSettings}
            onRotateHero={onRotateHero}
            studioPreview={studioPreview}
            onTogglePreview={() => setStudioPreview((v) => !v)}
            onClose={closeToHome}
            onOpenStore={() => selectTab('store')}
          />
        ) : navTab === 'store' ? (
          <StorePanel
            profile={profile}
            settings={settings}
            attr={attr}
            onOpenPack={onOpenPack}
            onEquipReward={onEquipReward}
            onClose={closeToHome}
          />
        ) : navTab === 'season' ? (
          <div className="animate-pop-in fc-panel pointer-events-auto w-full max-w-[600px] rounded-xl p-6 text-white">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-cyan-300" />
                <h2 className="font-display text-2xl font-black tracking-wider uppercase">SEASON 1 • FC 27</h2>
              </div>
              <button onClick={closeToHome} className="rounded bg-white/10 p-1.5 hover:bg-white/20 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-white/12 bg-black/35 p-3">
                <div className="font-display text-2xl font-black text-cyan-300">LVL {attr.level}</div>
                <div className="text-[10px] font-bold text-white/60">PROGRESSION</div>
              </div>
              <div className="rounded-lg border border-white/12 bg-black/35 p-3">
                <div className="font-display text-2xl font-black text-amber-300">{attr.ovr}</div>
                <div className="text-[10px] font-bold text-white/60">DYNAMIC OVR</div>
              </div>
              <div className="rounded-lg border border-white/12 bg-black/35 p-3">
                <div className="font-display text-2xl font-black text-emerald-300">{profile.wins}</div>
                <div className="text-[10px] font-bold text-white/60">WINS</div>
              </div>
            </div>
            <div className="mt-4 rounded-lg border border-cyan-300/30 bg-cyan-950/35 p-3 text-xs text-white/85">
              {isEs
                ? 'Gana partidos y anota goles para subir calificación (D → S), ganar más monedas RC y desbloquear sobres especiales en la Tienda.'
                : 'Win matches and score goals to boost your match grade (D → S), earn more RC coins, and unlock Special packs in the Store.'}
            </div>
            <button onClick={() => onStart()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-white py-2.5 text-xs font-black tracking-[0.18em] text-slate-950 uppercase cursor-pointer">
              <Play className="h-4 w-4 fill-slate-950" /> {t.play}
            </button>
          </div>
        ) : !modal ? (
          <div className="animate-pop-in pointer-events-auto w-full max-w-[600px]">
            <div className="mb-2 text-[11px] font-extrabold tracking-[0.22em] text-white/85 uppercase">DYNAMIC</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                onMouseEnter={() => setFocusIdx(0)}
                onClick={() => activateTile(0)}
                className={`fc-tile-hero group relative flex h-[132px] flex-col justify-between overflow-hidden rounded-lg p-4 text-left text-slate-900 cursor-pointer ${ringCls(0)}`}
              >
                <div>
                  <div className="font-display text-2xl font-black tracking-wide text-slate-900 uppercase">
                    {isEs ? 'PARTIDO RÁPIDO' : 'KICK OFF'}
                  </div>
                  <div className="text-[10.5px] font-bold tracking-[0.12em] text-slate-600 uppercase">
                    {isEs ? `JUGAR AHORA • ${activeMode.label}` : `PLAY NOW • ${activeMode.label}`}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1.5">
                  <div className="flex h-11 w-11 flex-col items-center justify-center rounded-md border border-slate-400/50 bg-slate-200/75 text-[10px] font-black text-slate-800">
                    <Users className="h-4 w-4 text-slate-700" />
                    <span>{settings.mode === 'practice' ? 'PR' : settings.mode.toUpperCase()}</span>
                  </div>
                  <div className="h-14 w-14 overflow-hidden rounded-full border-2 border-slate-800/80 shadow-lg transition-transform group-hover:rotate-12">
                    <img src={assetPath('/textures/official_ball.jpg')} alt="ball" className="h-full w-full object-cover scale-125" />
                  </div>
                </div>
              </button>

              <button
                onMouseEnter={() => setFocusIdx(1)}
                onClick={() => activateTile(1)}
                className={`fc-tile-dark relative flex h-[132px] flex-col justify-between overflow-hidden rounded-lg p-4 text-left cursor-pointer ${ringCls(1)}`}
              >
                <div>
                  <div className="font-display text-[19px] font-extrabold tracking-wide text-white uppercase">
                    {isEs ? 'CARRERA & CLUB' : 'CLUB & CAREER'}
                  </div>
                  <div className="text-[10px] font-semibold tracking-[0.12em] text-white/65 uppercase">
                    {isEs ? `POSICIÓN: ${activePos.labelEs}` : `ROLE: ${activePos.labelEn}`}
                  </div>
                </div>
                <span className="self-start rounded border border-cyan-300/45 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-cyan-200 uppercase">
                  OVR {attr.ovr} • CHEM {attr.chem}
                </span>
              </button>

              <button
                onMouseEnter={() => setFocusIdx(2)}
                onClick={() => activateTile(2)}
                className={`fc-tile-dark relative flex h-[112px] flex-col justify-between overflow-hidden rounded-lg p-4 text-left cursor-pointer ${ringCls(2)}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-[19px] font-extrabold tracking-wide text-white uppercase">
                      {isEs ? 'SALAS ONLINE' : 'ONLINE ROOMS'}
                    </div>
                    <div className="mt-0.5 text-[10px] font-semibold tracking-[0.08em] text-emerald-300/90 uppercase">
                      {mpStatus?.status === 'open'
                        ? (isEs ? `EN SALA ${mpStatus.roomCode} (${mpMemberCount} JUG.)` : `IN ROOM ${mpStatus.roomCode} (${mpMemberCount} PLYRS)`)
                        : (isEs ? 'ELIGE EQUIPO Y POSICIÓN • BOTS IA' : 'PICK TEAM & SLOT • AI AUTO-FILL')}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black tracking-wider uppercase ${mpStatus?.status === 'open' ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/50' : 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/35'}`}>
                    P2P
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-white/80">
                  <Trophy className="h-3.5 w-3.5 text-cyan-300" />
                  <span className="uppercase">{settings.mode.toUpperCase()} • {isEs ? 'MULTIJUGADOR' : 'MULTIPLAYER'}</span>
                </div>
              </button>

              <button
                onMouseEnter={() => setFocusIdx(3)}
                onClick={() => activateTile(3)}
                className={`fc-tile-dark relative flex h-[126px] items-center justify-between overflow-hidden rounded-lg px-4 py-3 text-left cursor-pointer ${ringCls(3)}`}
              >
                <div className="min-w-0 pr-2">
                  <div className="font-display text-[17px] font-extrabold leading-tight tracking-wide text-white uppercase">
                    LOCKER &<br />ULTIMATE CARD
                  </div>
                  <div className="mt-0.5 text-[9.5px] font-semibold tracking-wider text-cyan-200 uppercase">
                    {isEs ? 'CARTAS, KITS & BOTAS' : 'CARDS, KITS & BOOTS'}
                  </div>
                </div>
                <PlayerCard
                  card={attr.card}
                  ovr={attr.ovr}
                  position={posShort}
                  name={(settings.playerName?.trim() || activeAccount?.username || 'Jugador10').slice(0, 14)}
                  stats={attr.stats}
                  team={kit.team}
                  isKeeper={kit.isKeeper}
                  equipped={profile.equipped}
                  pose="bust"
                  size="xs"
                />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-3">
              <button onMouseEnter={() => setFocusIdx(4)} onClick={() => activateTile(4)} className={`fc-tile-dark flex h-[78px] items-center justify-between rounded-lg px-3.5 text-left cursor-pointer ${ringCls(4)}`}>
                <span className="font-display text-sm font-extrabold leading-tight tracking-wide text-white uppercase whitespace-pre-line">
                  {isEs ? 'ARENA DE\nPRÁCTICA' : 'PRACTICE\nARENA'}
                </span>
                <Flag className="h-7 w-7 shrink-0 text-white/80" />
              </button>
              <button onMouseEnter={() => setFocusIdx(5)} onClick={() => activateTile(5)} className={`fc-tile-dark flex h-[78px] items-center justify-between rounded-lg px-3.5 text-left cursor-pointer ${ringCls(5)}`}>
                <span className="font-display text-sm font-extrabold leading-tight tracking-wide text-white uppercase whitespace-pre-line">
                  {isEs ? 'VESTUARIO\nLOCKER' : 'LOCKER\nROOM'}
                </span>
                <Shirt className="h-7 w-7 shrink-0 text-white/80" />
              </button>
              <button onMouseEnter={() => setFocusIdx(6)} onClick={() => activateTile(6)} className={`fc-tile-dark flex h-[78px] items-center justify-between rounded-lg px-3.5 text-left cursor-pointer ${ringCls(6)}`}>
                <span className="font-display text-sm font-extrabold leading-tight tracking-wide text-white uppercase whitespace-pre-line">
                  {isEs ? 'AJUSTES Y\nCONTROLES' : 'SETTINGS &\nCONTROLS'}
                </span>
                <Settings className="h-7 w-7 shrink-0 text-white/80" />
              </button>
            </div>
          </div>
        ) : (
          <div className="animate-pop-in fc-panel pointer-events-auto w-full max-w-[540px] rounded-xl p-5 text-white">
            <div className="mb-4 flex items-center justify-between border-b border-white/15 pb-3">
              <div className="flex items-center gap-2">
                {modal === 'settings' ? <SlidersHorizontal className="h-4 w-4 text-cyan-300" /> : <Shield className="h-4 w-4 text-cyan-300" />}
                <h2 className="font-display text-xl font-black tracking-[0.12em] uppercase">
                  {modal === 'kickoff' && (isEs ? 'CONFIGURAR PARTIDO' : 'MATCH SETUP')}
                  {modal === 'career' && (isEs ? 'CLUB • POSICIÓN & OVR' : 'CLUB • ROLE & OVR')}
                  {modal === 'settings' && (isEs ? 'AJUSTES & CONTROLES' : 'SETTINGS & CONTROLS')}
                </h2>
              </div>
              <button onClick={closeToHome} className="rounded-md border border-white/20 bg-white/8 p-1.5 text-white/80 hover:bg-white/18 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            {modal === 'kickoff' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2">
                  {['blue', 'red'].map((teamId) => (
                    <button key={teamId} onClick={() => updateSettings({ team: teamId })} className={`rounded-md border py-2 text-xs font-extrabold tracking-widest uppercase cursor-pointer ${settings.team === teamId ? (teamId === 'blue' ? 'border-sky-300 bg-blue-600/45' : 'border-rose-300 bg-rose-600/45') : 'border-white/15 bg-white/6 text-white/60'}`}>
                      {isEs ? teams[teamId].labelEs : teams[teamId].labelEn}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {presets.modes.map((m) => (
                    <button key={m.id} onClick={() => updateSettings({ mode: m.id })} className={`rounded border py-1.5 text-xs font-bold cursor-pointer ${settings.mode === m.id ? 'border-white bg-white text-slate-950' : 'border-white/15 bg-white/6 text-white/75'}`}>
                      {m.id === 'practice' ? (isEs ? 'Prác' : 'Free') : m.id.toUpperCase()}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="grid grid-cols-3 gap-1">
                    {presets.difficulties.map((d) => (
                      <button key={d.id} onClick={() => updateSettings({ difficulty: d.id })} className={`rounded border py-1.5 text-[11px] font-bold cursor-pointer ${settings.difficulty === d.id ? 'border-cyan-300 bg-cyan-400/25 text-cyan-200' : 'border-white/15 bg-white/6 text-white/65'}`}>
                        {isEs ? d.labelEs : d.labelEn}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {presets.durations.map((dur) => (
                      <button key={dur.id} onClick={() => updateSettings({ duration: dur.id })} className={`rounded border py-1.5 text-[11px] font-bold cursor-pointer ${settings.duration === dur.id ? 'border-white/70 bg-white/22 text-white' : 'border-white/15 bg-white/6 text-white/65'}`}>
                        {dur.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {modal === 'career' && (
              <div className="space-y-3">
                <div className="grid grid-cols-4 gap-2 text-center text-[10px]">
                  <div className="rounded bg-white/6 py-1.5"><strong className="block text-sm text-amber-300">{attr.ovr}</strong>OVR</div>
                  <div className="rounded bg-white/6 py-1.5"><strong className="block text-sm text-cyan-300">{attr.chem}</strong>CHEM</div>
                  <div className="rounded bg-white/6 py-1.5"><strong className="block text-sm text-emerald-300">{profile.wins}</strong>WINS</div>
                  <div className="rounded bg-white/6 py-1.5"><strong className="block text-sm text-white">{profile.goals}</strong>GOALS</div>
                </div>
                <div className="overflow-hidden rounded-lg border border-white/18 bg-gradient-to-br from-[#0e3f2d] to-[#0b2e21] p-2">
                  <svg viewBox="0 0 260 168" className="h-36 w-full">
                    <rect x="8" y="8" width="244" height="152" rx="3" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />
                    <line x1="130" y1="8" x2="130" y2="160" stroke="rgba(255,255,255,0.4)" strokeWidth="1.4" />
                    <circle cx="130" cy="84" r="24" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.4" />
                    {pitchPins.map((pin) => {
                      const sel = settings.position === pin.id;
                      return (
                        <g key={pin.id} onClick={() => updateSettings({ position: pin.id })} className="cursor-pointer">
                          {sel && <circle cx={pin.cx} cy={pin.cy} r="20" fill="rgba(45,212,191,0.28)" stroke="#2dd4bf" strokeWidth="1.6" />}
                          <circle cx={pin.cx} cy={pin.cy} r="14" fill={sel ? '#2dd4bf' : 'rgba(8,14,24,0.88)'} stroke="#fff" strokeWidth="1.5" />
                          <text x={pin.cx} y={pin.cy + 4} textAnchor="middle" fontSize="9.5" fontWeight="800" fill={sel ? '#06121a' : '#fff'}>{pin.short}</text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
                <div className="flex items-center justify-between text-xs text-white/75">
                  <span>{isEs ? 'Cámara:' : 'Camera:'}</span>
                  <div className="flex gap-1.5">
                    {[
                      { id: 'follow', label: 'PRO' },
                      { id: 'fifa', label: 'FIFA' },
                      { id: 'broadcast', label: 'TV' },
                    ].map((c) => (
                      <button key={c.id} onClick={() => updateSettings({ cameraMode: c.id })} className={`rounded px-2.5 py-1 text-[11px] font-bold cursor-pointer ${settings.cameraMode === c.id ? 'bg-white text-slate-950' : 'bg-white/10 text-white/70'}`}>
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {modal === 'settings' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-md border border-white/12 bg-black/30 px-3 py-2 text-xs">
                  <span>{t.sensitivity}</span>
                  <div className="flex items-center gap-2">
                    <input type="range" min="0.4" max="2.2" step="0.1" value={settings.sensitivity} onChange={(e) => updateSettings({ sensitivity: parseFloat(e.target.value) })} className="w-24 accent-cyan-300" />
                    <span className="font-bold text-cyan-300">{settings.sensitivity.toFixed(1)}×</span>
                  </div>
                </div>
                {[
                  { key: 'lowGraphics', label: t.lowGraphics || (isEs ? 'Gráficos bajos (Más FPS)' : 'Low Graphics (High FPS)'), val: !!settings.lowGraphics },
                  { key: 'showNames', label: t.showNames, val: settings.showNames !== false },
                  { key: 'showRadar', label: t.showRadar, val: settings.showRadar !== false },
                  { key: 'showGkUi', label: t.showGkUi, val: settings.showGkUi !== false },
                  { key: 'timedFinishing', label: t.timedFinishing, val: settings.timedFinishing !== false },
                ].map((it) => (
                  <button key={it.key} onClick={() => updateSettings({ [it.key]: !it.val })} className="flex w-full items-center justify-between rounded-md border border-white/12 bg-black/30 px-3 py-2 text-xs font-semibold cursor-pointer">
                    <span>{it.label}</span>
                    <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${it.val ? 'bg-cyan-300 text-slate-950' : 'bg-white/12 text-white/50'}`}>
                      {it.val && <Check className="h-3 w-3 stroke-[3]" />}
                      {it.val ? 'ON' : 'OFF'}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <button onClick={() => onStart()} className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-white py-2.5 text-xs font-black tracking-[0.18em] text-slate-950 uppercase cursor-pointer">
              <Play className="h-4 w-4 fill-slate-950" /> {t.play}
            </button>
          </div>
        )}
      </main>

      {/* FOOTER BAR */}
      <footer className="pointer-events-auto relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pb-3.5 text-[10px] font-bold tracking-[0.12em] text-white/75 uppercase sm:px-8">
        <div className="flex flex-wrap items-center gap-3.5">
          <button onClick={() => (navTab === 'home' && !modal ? activateTile(focusIdx) : onStart())} className="flex items-center gap-1 hover:text-white cursor-pointer">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] font-black text-slate-950">A</span>
            SELECT
          </button>
          <button onClick={closeToHome} className="flex items-center gap-1 hover:text-white cursor-pointer">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] font-black text-slate-950">B</span>
            BACK
          </button>
          <button onClick={() => (navTab === 'locker' ? setStudioPreview((v) => !v) : onStart())} className="flex items-center gap-1 hover:text-white cursor-pointer">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] font-black text-slate-950">X</span>
            {navTab === 'locker' ? 'TOGGLE PREVIEW' : 'QUICK MATCH'}
          </button>
          <button onClick={() => selectTab(NAV_ORDER[(NAV_ORDER.indexOf(navTab) + 1) % NAV_ORDER.length])} className="hidden items-center gap-1 hover:text-white sm:flex cursor-pointer">
            <span className="rounded bg-white/85 px-1 text-[8px] font-black text-slate-950">LB</span>
            <span className="rounded bg-white/85 px-1 text-[8px] font-black text-slate-950">RB</span>
            NAVIGATE
          </button>
        </div>
        <div className="hidden text-[9.5px] font-semibold tracking-wider text-white/65 lg:block">
          OFFICIAL MATCH BALL • PHYSICS ENGINE APPROVED | RAGDOLL CUSTOMIZATION v2.0
        </div>
      </footer>
    </div>
  );
}
