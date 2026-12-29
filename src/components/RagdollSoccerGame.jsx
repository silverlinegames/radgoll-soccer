'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import configData from '../data/config.json';
import teamsData from '../data/teams.json';
import presetsData from '../data/presets.json';
import i18nData from '../data/i18n.json';
import { RagdollSoccerEngine } from '../engine/engine';
import {
  DEFAULT_PROFILE,
  loadProfile,
  computeMatchReward,
  openPack,
} from '../engine/progression';
import {
  loadAccountsDb,
  getActiveAccountId,
  persistProfileToActiveAccount,
  computeLevelInfo,
} from '../engine/accounts';
import LobbyOverlay from './LobbyOverlay';
import GameHud from './GameHud';
import MultiplayerModal from './MultiplayerModal';
import { PeerRoomManager, extractRoomCode } from '../engine/multiplayer';
import SettingsModal from './SettingsModal';
import AccountModal from './AccountModal';

export default function RagdollSoccerGame() {
  const containerRef = useRef(null);
  const engineRef = useRef(null);
  const mpRoomRef = useRef(null);
  const settingsRef = useRef(null);
  const menuPadHandlerRef = useRef(null);

  const [roomState, setRoomState] = useState(null);
  const [mpStatus, setMpStatus] = useState({ status: 'idle', error: '', roomCode: '', role: null });
  const [mpOpen, setMpOpen] = useState(false);
  const [mpInitialCode, setMpInitialCode] = useState('');
  const prevPhaseRef = useRef('lobby');
  const matchCountersRef = useRef({ goals: 0, assists: 0, saves: 0, passes: 0, tackles: 0, shotsOnTarget: 0, maxShot: 0 });
  const modeRef = useRef('8v8');

  const [profile, setProfile] = useState(DEFAULT_PROFILE);
  const profileRef = useRef(DEFAULT_PROFILE);
  const [activeAccount, setActiveAccount] = useState(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [levelUpToast, setLevelUpToast] = useState(null);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    const activeId = getActiveAccountId();
    if (activeId) {
      const db = loadAccountsDb();
      if (db[activeId]) {
        const merged = { ...DEFAULT_PROFILE, ...(db[activeId].profile || {}) };
        profileRef.current = merged;
        setActiveAccount(db[activeId]);
        setProfile(merged);
        const resolvedName = (merged.displayName || db[activeId].username || '').trim();
        if (resolvedName) {
          setSettings((prev) => {
            const next = { ...prev, playerName: resolvedName };
            engineRef.current?.updateSettings(next);
            return next;
          });
        }
        return;
      }
    }
    const loaded = loadProfile();
    profileRef.current = loaded;
    setProfile(loaded);
    if (loaded.displayName) {
      setSettings((prev) => {
        const next = { ...prev, playerName: loaded.displayName };
        engineRef.current?.updateSettings(next);
        return next;
      });
    }
  }, []);

  const updateProfile = useCallback((next) => {
    profileRef.current = next;
    setProfile(next);
    persistProfileToActiveAccount(next);
  }, []);

  const handleOpenPack = useCallback((packId) => {
    const current = profileRef.current;
    const result = openPack(packId, current);
    if (!result) return null;
    profileRef.current = result.updatedProfile;
    setProfile(result.updatedProfile);
    persistProfileToActiveAccount(result.updatedProfile);
    return result;
  }, []);

  const handleEquipReward = useCallback((rw) => {
    const prev = profileRef.current;
    let next = prev;
    if (rw.kind === 'card') {
      next = { ...prev, activeCardId: rw.id };
    } else if (rw.category) {
      next = { ...prev, equipped: { ...prev.equipped, [rw.category]: rw.id } };
    }
    profileRef.current = next;
    setProfile(next);
    persistProfileToActiveAccount(next);
  }, []);

  const handleAccountChanged = useCallback((acc) => {
    setActiveAccount(acc);
    if (acc?.profile) {
      const merged = { ...DEFAULT_PROFILE, ...acc.profile };
      profileRef.current = merged;
      setProfile(merged);
      const resolvedName = (merged.displayName || acc.username || '').trim();
      if (resolvedName) {
        setSettings((prev) => {
          const next = { ...prev, playerName: resolvedName };
          engineRef.current?.updateSettings(next);
          return next;
        });
      }
    }
  }, []);

  const handleLockerStateChange = useCallback((state) => {
    engineRef.current?.setLockerState?.(state);
  }, []);

  const handleRotateHero = useCallback((delta) => {
    engineRef.current?.rotateHero?.(delta);
  }, []);

  const [settings, setSettings] = useState({
    team: 'red',
    position: 'center',
    mode: '8v8',
    difficulty: 'normal',
    duration: 180,
    playerName: 'PRO_PLAYER99',
    hairStyle: 'spiky',
    hairColor: '#5c3a21',
    skinTone: '#f2c1a0',
    sensitivity: 1.0,
    lowGraphics: false,
    showTrajectory: false,
    showNames: true,
    showRadar: true,
    showGkUi: true,
    timedFinishing: true,
    cameraMode: 'follow',
    lang: 'es',
  });

  const [muted, setMuted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lastReward, setLastReward] = useState(null);
  const [hud, setHud] = useState({
    phase: 'lobby',
    isPractice: false,
    playerName: 'PRO_PLAYER99',
    playerTeam: 'red',
    positionShort: 'ST',
    score: { blue: 0, red: 0 },
    matchMinute: 0,
    timeLeftSec: 180,
    currentHalf: 1,
    totalHalves: 1,
    halfDuration: 180,
    halftimeLeftSec: 0,
    lastGoalInfo: null,
    celebrationLabel: null,
    replayProgress: 0,
    isCharging: false,
    chargePower: 0,
    chargeType: null,
    stamina: 1,
    isSprinting: false,
    isRagdoll: false,
    curve: 0,
    curveLatched: false,
    pointerLocked: false,
    mouseLookEnabled: false,
    shiftLock: true,
    cameraMode: 'follow',
    gamepadConnected: false,
    lastInputDevice: 'keyboard',
    tags: [],
    kickGauge: null,
    reticle: null,
  });

  useEffect(() => {
    if (!containerRef.current) return;
    const engine = new RagdollSoccerEngine(containerRef.current, {
      onHud: (snapshot) => {
        const prevPhase = prevPhaseRef.current;
        if (snapshot.lastShotSpeed > matchCountersRef.current.maxShot) {
          matchCountersRef.current.maxShot = snapshot.lastShotSpeed;
        }
        if (snapshot.matchStats) {
          matchCountersRef.current.goals = snapshot.matchStats.goals || 0;
          matchCountersRef.current.assists = snapshot.matchStats.assists || 0;
          matchCountersRef.current.saves = snapshot.matchStats.saves || 0;
          matchCountersRef.current.passes = snapshot.matchStats.passes || 0;
          matchCountersRef.current.tackles = snapshot.matchStats.tackles || 0;
          matchCountersRef.current.shotsOnTarget = snapshot.matchStats.shotsOnTarget || 0;
        }
        if (snapshot.phase === 'fulltime' && prevPhase !== 'fulltime' && !snapshot.isPractice) {
          const myScore = snapshot.playerTeam === 'blue' ? snapshot.score.blue : snapshot.score.red;
          const oppScore = snapshot.playerTeam === 'blue' ? snapshot.score.red : snapshot.score.blue;
          const won = myScore > oppScore;
          const draw = myScore === oppScore;
          const mc = matchCountersRef.current;
          const reward = computeMatchReward({
            won,
            draw,
            goals: mc.goals,
            assists: mc.assists,
            saves: mc.saves,
            passes: mc.passes,
            tackles: mc.tackles,
            shotSpeed: mc.maxShot,
          });
          setLastReward(reward);
          setProfile((prev) => {
            const oldLvl = computeLevelInfo(prev.xp || 0).level;
            const entry = {
              result: won ? 'W' : draw ? 'D' : 'L',
              score: `${myScore}-${oppScore}`,
              goals: mc.goals,
              assists: mc.assists,
              mode: modeRef.current,
              grade: reward.grade,
              rating: reward.rating,
              rc: reward.totalRc,
              at: Date.now(),
            };
            const next = {
              ...prev,
              xp: (prev.xp || 0) + reward.xpEarned,
              coins: (prev.coins || 0) + reward.totalRc,
              matches: (prev.matches || 0) + 1,
              wins: (prev.wins || 0) + (won ? 1 : 0),
              draws: (prev.draws || 0) + (draw ? 1 : 0),
              losses: (prev.losses || 0) + (!won && !draw ? 1 : 0),
              goals: (prev.goals || 0) + mc.goals,
              assists: (prev.assists || 0) + mc.assists,
              saves: (prev.saves || 0) + mc.saves,
              passes: (prev.passes || 0) + mc.passes,
              tackles: (prev.tackles || 0) + mc.tackles,
              shotsOnTarget: (prev.shotsOnTarget || 0) + mc.shotsOnTarget,
              ratingSum: (prev.ratingSum || 0) + reward.rating,
              matchHistory: [entry, ...(prev.matchHistory || [])].slice(0, 15),
            };
            const newLvl = computeLevelInfo(next.xp).level;
            if (newLvl > oldLvl) {
              setLevelUpToast(newLvl);
              setTimeout(() => setLevelUpToast(null), 4000);
            }
            persistProfileToActiveAccount(next);
            return next;
          });
        }
        prevPhaseRef.current = snapshot.phase;
        setHud(snapshot);
      },
      onMenuPad: (action) => menuPadHandlerRef.current?.(action),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    modeRef.current = settings.mode;
  }, [settings.mode]);

  const updateSettings = (partial) => {
    if (typeof partial.playerName === 'string') {
      const cleanName = partial.playerName;
      setProfile((prev) => {
        const nextProf = { ...prev, displayName: cleanName };
        profileRef.current = nextProf;
        persistProfileToActiveAccount(nextProf);
        return nextProf;
      });
    }
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.updateSettings(next);
      return next;
    });
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  };

  const effectivePlayerName = (
    settings.playerName?.trim() ||
    profile?.displayName?.trim() ||
    activeAccount?.username?.trim() ||
    'Jugador10'
  );

  const handleStartMatch = (overrides = {}) => {
    matchCountersRef.current = { goals: 0, assists: 0, saves: 0, passes: 0, tackles: 0, shotsOnTarget: 0, maxShot: 0 };
    setLastReward(null);
    const merged = { ...settings, playerName: effectivePlayerName, ...overrides };
    if (Object.keys(overrides).length > 0) setSettings(merged);
    engineRef.current?.setLockerState?.({ studioMode: false, equipped: profile.equipped });
    engineRef.current?.startMatch(merged);
  };

  settingsRef.current = settings;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const code = extractRoomCode(window.location.search);
    if (code) {
      setMpInitialCode(code);
      setMpOpen(true);
    }

    const mgr = new PeerRoomManager();
    mpRoomRef.current = mgr;
    mgr.onRoomState = (st) => setRoomState(st ? { ...st } : null);
    mgr.onStatusChange = (st) => setMpStatus({ ...st });
    mgr.onRemoteInput = (peerId, pkt) => engineRef.current?.handleRemoteInput(peerId, pkt);
    mgr.onRemoteAction = (peerId, pkt) => engineRef.current?.handleRemoteAction(peerId, pkt);
    mgr.onSnapshot = (snap) => engineRef.current?.applyMultiplayerSnapshot(snap);
    mgr.onGameEvent = (ev) => engineRef.current?.applyMultiplayerEvent(ev);
    mgr.onMatchStart = (payload) => {
      setMpOpen(false);
      matchCountersRef.current = { goals: 0, assists: 0, saves: 0, passes: 0, tackles: 0, shotsOnTarget: 0, maxShot: 0 };
      setLastReward(null);
      const curProf = profileRef.current;
      const curSet = settingsRef.current || {};
      engineRef.current?.setLockerState?.({ studioMode: false, equipped: curProf?.equipped });
      engineRef.current?.startMatch({
        ...curSet,
        ...payload.settings,
        multiplayer: {
          role: mgr.role,
          roomCode: payload.roomCode,
          localPeerId: mgr.localPeerId,
          lineup: payload.lineup,
          roomManager: mgr,
        },
      });
    };
    mgr.onReturnRoom = () => {
      engineRef.current?.returnToLobby();
      setMpOpen(true);
    };

    return () => {
      mgr.disconnect();
      mpRoomRef.current = null;
    };
  }, []);

  const getLocalPlayerDescriptor = () => ({
    name: effectivePlayerName,
    equipped: profile?.equipped || {},
    skinTone: settings.skinTone,
    hairStyle: settings.hairStyle,
    hairColor: settings.hairColor,
  });

  const handleCreateRoom = () => {
    mpRoomRef.current?.createRoom(getLocalPlayerDescriptor(), {
      mode: settings.mode === 'practice' ? '8v8' : (settings.mode || '8v8'),
      difficulty: settings.difficulty || 'normal',
      duration: settings.duration || 180,
    });
  };

  const handleJoinRoom = (rawCode) => {
    mpRoomRef.current?.joinRoom(rawCode, getLocalPlayerDescriptor());
  };

  const handleLeaveRoom = () => {
    mpRoomRef.current?.disconnect();
    setRoomState(null);
    setMpStatus({ status: 'idle', error: '', roomCode: '', role: null });
  };

  const handleReturnLobby = () => {
    setSettingsOpen(false);
    if (mpRoomRef.current?.role === 'host' && engineRef.current?.mpRole === 'host') {
      mpRoomRef.current.returnToRoom();
      return;
    }
    if (mpRoomRef.current?.role === 'client') {
      handleLeaveRoom();
    }
    engineRef.current?.returnToLobby();
  };

  const t = i18nData[settings.lang] || i18nData.es;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Fullscreen Three.js Canvas */}
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {hud.phase === 'lobby' ? (
        <LobbyOverlay
          settings={settings}
          profile={profile}
          activeAccount={activeAccount}
          gamepadConnected={hud.gamepadConnected}
          updateSettings={updateSettings}
          onUpdateProfile={updateProfile}
          onOpenPack={handleOpenPack}
          onEquipReward={handleEquipReward}
          onOpenAccount={() => setAccountOpen(true)}
          onLockerStateChange={handleLockerStateChange}
          onRotateHero={handleRotateHero}
          onStart={handleStartMatch}
          onOpenMultiplayer={() => setMpOpen(true)}
          mpStatus={mpStatus}
          mpMemberCount={roomState?.members?.length || 0}
          registerMenuPad={(fn) => { menuPadHandlerRef.current = fn; }}
          presets={presetsData}
          teams={teamsData}
          t={t}
        />
      ) : (
        <GameHud
          hud={hud}
          settings={{ ...settings, playerName: effectivePlayerName }}
          profile={profile}
          activeAccount={activeAccount}
          lastReward={lastReward}
          muted={muted}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onToggleCamera={() => engineRef.current?.toggleCameraMode()}
          onEmote={() => engineRef.current?.triggerEmote()}
          onRespawnBall={() => engineRef.current?.respawnBall()}
          onReturnLobby={handleReturnLobby}
          onRematch={() => handleStartMatch()}
          onStartSecondHalf={() => engineRef.current?.startSecondHalf()}
          onSkipReplay={() => engineRef.current?.skipReplay()}
          onToggleShiftLock={() => engineRef.current?.toggleShiftLock()}
          presets={presetsData}
          config={configData}
          t={t}
        />
      )}

      {/* Level-Up Celebration Toast */}
      {levelUpToast && (
        <div className="animate-pop-in pointer-events-none fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full border-2 border-amber-300 bg-gradient-to-r from-amber-500/95 to-yellow-400/95 px-6 py-2 font-display text-xl font-black tracking-[0.18em] text-slate-950 shadow-[0_0_40px_rgba(250,204,21,0.7)] uppercase">
          ★ {settings.lang === 'es' ? `¡SUBISTE A LVL ${levelUpToast}!` : `LEVEL UP • LVL ${levelUpToast}!`}
        </div>
      )}

      <MultiplayerModal
        open={mpOpen}
        onClose={() => setMpOpen(false)}
        roomState={roomState}
        mpStatus={mpStatus}
        localPeerId={mpRoomRef.current?.localPeerId || ''}
        settings={settings}
        presets={presetsData}
        teams={teamsData}
        initialCode={mpInitialCode}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onPickSlot={(team, role) => mpRoomRef.current?.pickSlot(team, role)}
        onToggleReady={() => mpRoomRef.current?.toggleReady()}
        onUpdateRoomSettings={(partial) => mpRoomRef.current?.updateRoomSettings(partial)}
        onStartOnlineMatch={() => mpRoomRef.current?.startMatch()}
      />

      <AccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        activeAccount={activeAccount}
        profile={profile}
        settings={settings}
        onAccountChanged={handleAccountChanged}
        onProfileUpdated={updateProfile}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        updateSettings={updateSettings}
        t={t}
      />
    </main>
  );
}
