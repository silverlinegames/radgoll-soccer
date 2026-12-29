'use client';

import React, { useMemo, useState } from 'react';
import {
  Users,
  Copy,
  Check,
  Play,
  LogIn,
  Plus,
  Bot,
  Crown,
  X,
  Wifi,
  Shield,
  ArrowLeft,
} from 'lucide-react';
import {
  ROLE_LABELS,
  buildRoomLineup,
  extractRoomCode,
} from '../engine/multiplayer';

export default function MultiplayerModal({
  open,
  onClose,
  roomState,
  mpStatus,
  localPeerId,
  settings,
  presets,
  teams,
  initialCode = '',
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onPickSlot,
  onToggleReady,
  onUpdateRoomSettings,
  onStartOnlineMatch,
}) {
  const [joinCode, setJoinCode] = useState(initialCode);
  const [copiedType, setCopiedType] = useState(null); // code | link
  const isEs = settings.lang === 'es';

  const lineup = useMemo(() => {
    if (!roomState) return null;
    return buildRoomLineup(roomState.settings?.mode || '8v8', roomState.members || []);
  }, [roomState]);

  if (!open) return null;

  const isHost = roomState && roomState.hostPeerId === localPeerId;
  const localMember = roomState?.members?.find((m) => m.peerId === localPeerId);
  const inRoom = Boolean(roomState && mpStatus.status === 'open');
  const isConnecting = mpStatus.status === 'connecting';

  const copyText = (val, kind) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedType(kind);
    setTimeout(() => setCopiedType(null), 1600);
  };

  const shareUrl =
    typeof window !== 'undefined' && roomState?.roomCode
      ? `${window.location.origin}/?room=${roomState.roomCode}`
      : '';

  const botCount = lineup
    ? [...lineup.blue, ...lineup.red].filter((s) => s.isBot).length
    : 0;
  const humanCount = roomState?.members?.length || 0;

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#040914]/78 p-4 backdrop-blur-md">
      <div className="fc-panel animate-pop-in flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-300/45 bg-cyan-500/15">
              <Wifi className="h-4 w-4 text-cyan-300" />
            </div>
            <div>
              <h2 className="font-display text-xl font-black tracking-[0.12em] uppercase">
                {isEs ? 'SALAS ONLINE • PEERJS' : 'ONLINE ROOMS • PEERJS'}
              </h2>
              <p className="text-[10px] font-semibold tracking-wider text-white/60 uppercase">
                {isEs
                  ? 'Elige equipo y posición • Los lugares libres se rellenan con Bots IA'
                  : 'Pick team & position • Empty slots are auto-filled with AI Bots'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-md border border-white/18 bg-white/8 p-1.5 text-white/80 hover:bg-white/18 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {mpStatus.error && (
            <div className="mb-4 rounded-lg border border-rose-400/50 bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-200">
              {mpStatus.error}
            </div>
          )}

          {!inRoom ? (
            /* SCREEN A: CREATE OR JOIN ROOM */
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Create Room Card */}
              <div className="flex flex-col justify-between rounded-xl border border-cyan-300/35 bg-gradient-to-br from-[#0e2639] to-[#0a1422] p-5">
                <div>
                  <span className="inline-flex items-center gap-1 rounded bg-cyan-400/20 px-2 py-0.5 text-[9.5px] font-black tracking-widest text-cyan-200 uppercase">
                    HOST P2P
                  </span>
                  <h3 className="mt-2 font-display text-2xl font-black tracking-wide uppercase">
                    {isEs ? 'CREAR SALA' : 'CREATE ROOM'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/70">
                    {isEs
                      ? 'Crea una sala privada con código compartible. Elige modo (8v8, 5v5, 3v3, 1v1), invita amigos y juega con bots en los lugares restantes.'
                      : 'Host a private room with a shareable code. Configure match size, invite friends, and fill remaining spots with AI bots.'}
                  </p>
                </div>

                <button
                  onClick={onCreateRoom}
                  disabled={isConnecting}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#1ce5b0] py-3 text-xs font-black tracking-[0.16em] text-slate-950 uppercase shadow-lg transition hover:bg-[#3bf0bf] disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-4 w-4 stroke-[3]" />
                  {isConnecting
                    ? (isEs ? 'CREANDO SALA...' : 'CREATING...')
                    : (isEs ? 'CREAR SALA ONLINE' : 'CREATE ONLINE ROOM')}
                </button>
              </div>

              {/* Join Room Card */}
              <div className="flex flex-col justify-between rounded-xl border border-white/15 bg-black/35 p-5">
                <div>
                  <span className="inline-flex items-center gap-1 rounded bg-white/12 px-2 py-0.5 text-[9.5px] font-black tracking-widest text-white/80 uppercase">
                    GUEST P2P
                  </span>
                  <h3 className="mt-2 font-display text-2xl font-black tracking-wide uppercase">
                    {isEs ? 'UNIRSE A SALA' : 'JOIN ROOM'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-white/70">
                    {isEs
                      ? 'Ingresa el código de 5 letras o pega el enlace de invitación de tu amigo.'
                      : 'Enter the 5-letter room code or paste an invite link from your friend.'}
                  </p>

                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value)}
                    placeholder={isEs ? 'Ej: A7K9P o link de sala' : 'Ex: A7K9P or invite URL'}
                    className="mt-4 w-full rounded-lg border border-white/20 bg-black/50 px-3.5 py-2.5 font-display text-base font-black tracking-[0.14em] text-white uppercase outline-none focus:border-cyan-300"
                  />
                </div>

                <button
                  onClick={() => onJoinRoom(extractRoomCode(joinCode))}
                  disabled={isConnecting || extractRoomCode(joinCode).length < 3}
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-white py-3 text-xs font-black tracking-[0.16em] text-slate-950 uppercase shadow-lg transition hover:bg-cyan-100 disabled:opacity-45 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  {isConnecting
                    ? (isEs ? 'CONECTANDO...' : 'CONNECTING...')
                    : (isEs ? 'ENTRAR A LA SALA' : 'JOIN ROOM')}
                </button>
              </div>
            </div>
          ) : (
            /* SCREEN B: LIVE MULTIPLAYER ROOM WITH TEAM + POSITION PICKER */
            <div className="space-y-4">
              {/* Top Room Info Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-300/35 bg-gradient-to-r from-[#0e2234] to-[#0a1422] px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <div className="text-[9px] font-bold tracking-[0.2em] text-cyan-300 uppercase">
                      {isEs ? 'CÓDIGO DE SALA' : 'ROOM CODE'}
                    </div>
                    <div className="font-display text-2xl font-black tracking-[0.18em] text-white">
                      {roomState.roomCode}
                    </div>
                  </div>

                  <button
                    onClick={() => copyText(roomState.roomCode, 'code')}
                    className="flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-[10px] font-bold hover:bg-white/20 cursor-pointer"
                  >
                    {copiedType === 'code' ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedType === 'code' ? (isEs ? 'COPIADO' : 'COPIED') : (isEs ? 'CÓDIGO' : 'CODE')}
                  </button>

                  <button
                    onClick={() => copyText(shareUrl, 'link')}
                    className="flex items-center gap-1 rounded-md border border-cyan-300/40 bg-cyan-500/15 px-2.5 py-1.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                  >
                    {copiedType === 'link' ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedType === 'link' ? (isEs ? 'LINK COPIADO' : 'LINK COPIED') : (isEs ? 'COPIAR INVITACIÓN' : 'COPY LINK')}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase">
                  <span className="flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-emerald-200">
                    <Users className="h-3.5 w-3.5" />
                    {humanCount} {isEs ? 'JUGADORES' : 'HUMANS'}
                  </span>
                  <span className="flex items-center gap-1 rounded-full border border-white/18 bg-white/8 px-2.5 py-1 text-white/75">
                    <Bot className="h-3.5 w-3.5 text-cyan-300" />
                    {botCount} {isEs ? 'BOTS IA' : 'AI BOTS'}
                  </span>
                  <button
                    onClick={onLeaveRoom}
                    className="flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    <ArrowLeft className="h-3 w-3" />
                    {isEs ? 'SALIR' : 'LEAVE'}
                  </button>
                </div>
              </div>

              {/* Match Settings Row (Host edits; Guests view) */}
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/12 bg-black/30 p-3 sm:grid-cols-3">
                <div>
                  <div className="mb-1 text-[9px] font-bold tracking-widest text-white/55 uppercase">
                    {isEs ? 'FORMATO' : 'MODE'}
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {presets.modes.filter((m) => !m.isPractice).map((m) => (
                      <button
                        key={m.id}
                        disabled={!isHost}
                        onClick={() => onUpdateRoomSettings({ mode: m.id })}
                        className={`rounded border py-1 text-[10.5px] font-black uppercase ${
                          roomState.settings.mode === m.id
                            ? 'border-white bg-white text-slate-950'
                            : 'border-white/15 bg-white/5 text-white/65'
                        } ${isHost ? 'cursor-pointer hover:border-white/40' : 'cursor-default opacity-80'}`}
                      >
                        {m.id.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[9px] font-bold tracking-widest text-white/55 uppercase">
                    {isEs ? 'DURACIÓN' : 'DURATION'}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {presets.durations.map((d) => (
                      <button
                        key={d.id}
                        disabled={!isHost}
                        onClick={() => onUpdateRoomSettings({ duration: d.id })}
                        className={`rounded border py-1 text-[10.5px] font-black ${
                          roomState.settings.duration === d.id
                            ? 'border-cyan-300 bg-cyan-400/25 text-cyan-200'
                            : 'border-white/15 bg-white/5 text-white/65'
                        } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[9px] font-bold tracking-widest text-white/55 uppercase">
                    {isEs ? 'DIFICULTAD BOTS' : 'BOT DIFFICULTY'}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {presets.difficulties.map((d) => (
                      <button
                        key={d.id}
                        disabled={!isHost}
                        onClick={() => onUpdateRoomSettings({ difficulty: d.id })}
                        className={`rounded border py-1 text-[10.5px] font-black uppercase ${
                          roomState.settings.difficulty === d.id
                            ? 'border-amber-300 bg-amber-400/25 text-amber-200'
                            : 'border-white/15 bg-white/5 text-white/65'
                        } ${isHost ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                      >
                        {isEs ? d.labelEs : d.labelEn}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* BLUE vs RED Interactive Formation Slot Grid */}
              {lineup && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {[
                    { key: 'blue', title: isEs ? teams.blue.labelEs : teams.blue.labelEn, border: 'border-blue-400/40', header: 'bg-blue-600/25 text-blue-200', badge: 'bg-blue-500' },
                    { key: 'red', title: isEs ? teams.red.labelEs : teams.red.labelEn, border: 'border-rose-400/40', header: 'bg-rose-600/25 text-rose-200', badge: 'bg-rose-500' },
                  ].map((tm) => (
                    <div key={tm.key} className={`overflow-hidden rounded-xl border ${tm.border} bg-black/35`}>
                      <div className={`flex items-center justify-between px-3.5 py-2 text-xs font-black tracking-widest uppercase ${tm.header}`}>
                        <span className="flex items-center gap-1.5">
                          <Shield className="h-3.5 w-3.5" />
                          {tm.title}
                        </span>
                        <span className="text-[10px] opacity-85">
                          {lineup[tm.key].filter((s) => !s.isBot).length}/{lineup[tm.key].length} {isEs ? 'REAL' : 'HUMAN'}
                        </span>
                      </div>

                      <div className="divide-y divide-white/8 p-1.5">
                        {lineup[tm.key].map((slot) => {
                          const isMe = slot.peerId === localPeerId;
                          const humanMem = slot.peerId
                            ? roomState.members.find((m) => m.peerId === slot.peerId)
                            : null;
                          const roleInfo = ROLE_LABELS[slot.role] || { es: slot.role, en: slot.role, shortEs: slot.role, shortEn: slot.role };
                          const canClaim = slot.isBot || isMe;

                          return (
                            <button
                              key={`${tm.key}_${slot.role}`}
                              disabled={!canClaim}
                              onClick={() => canClaim && onPickSlot(tm.key, slot.role)}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition ${
                                isMe
                                  ? 'border border-cyan-300/70 bg-cyan-500/18'
                                  : slot.isBot
                                  ? 'hover:bg-white/10 cursor-pointer'
                                  : 'bg-white/[0.04] cursor-not-allowed'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className={`flex h-6 w-9 shrink-0 items-center justify-center rounded text-[10px] font-black text-white ${tm.badge}`}>
                                  {isEs ? roleInfo.shortEs : roleInfo.shortEn}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                                    {slot.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" />}
                                    {slot.isBot && <Bot className="h-3.5 w-3.5 shrink-0 text-white/45" />}
                                    <span className="truncate">{slot.name}</span>
                                    {isMe && (
                                      <span className="rounded bg-cyan-300 px-1 py-[0.5px] text-[8.5px] font-black text-slate-950">
                                        {isEs ? 'TÚ' : 'YOU'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[9.5px] font-semibold text-white/55">
                                    {isEs ? roleInfo.es : roleInfo.en}
                                  </div>
                                </div>
                              </div>

                              <div className="shrink-0 text-[9.5px] font-black uppercase">
                                {slot.isBot ? (
                                  <span className="rounded border border-white/18 bg-white/8 px-2 py-0.5 text-white/75">
                                    {isEs ? 'BOT IA • ELEGIR' : 'AI BOT • PICK'}
                                  </span>
                                ) : humanMem?.ready ? (
                                  <span className="rounded bg-emerald-400/20 px-2 py-0.5 text-emerald-300">
                                    {isEs ? 'LISTO' : 'READY'}
                                  </span>
                                ) : (
                                  <span className="rounded bg-amber-400/18 px-2 py-0.5 text-amber-200">
                                    {isEs ? 'EN SALA' : 'IN ROOM'}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Bottom Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/12 pt-3">
                <div className="text-[11px] font-semibold text-white/65">
                  {localMember && (
                    <span>
                      {isEs ? 'Tu selección: ' : 'Your slot: '}
                      <strong className="text-cyan-300 uppercase">
                        {localMember.team === 'blue' ? teams.blue.labelEs : teams.red.labelEs} •{' '}
                        {(ROLE_LABELS[localMember.slotRole]?.[isEs ? 'shortEs' : 'shortEn'] || localMember.slotRole)}
                      </strong>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  {!isHost && (
                    <button
                      onClick={onToggleReady}
                      className={`rounded-lg border px-5 py-2.5 text-xs font-black tracking-[0.14em] uppercase transition cursor-pointer ${
                        localMember?.ready
                          ? 'border-emerald-300 bg-emerald-400 text-slate-950'
                          : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {localMember?.ready ? (isEs ? '✓ LISTO' : '✓ READY') : (isEs ? 'MARCAR LISTO' : 'READY UP')}
                    </button>
                  )}

                  {isHost ? (
                    <button
                      onClick={onStartOnlineMatch}
                      className="flex items-center gap-2 rounded-lg bg-[#1ce5b0] px-7 py-2.5 text-xs font-black tracking-[0.18em] text-slate-950 uppercase shadow-lg transition hover:bg-[#3bf0bf] cursor-pointer"
                    >
                      <Play className="h-4 w-4 fill-slate-950" />
                      {isEs ? 'INICIAR PARTIDO' : 'START MATCH'}
                    </button>
                  ) : (
                    <div className="rounded-lg border border-cyan-300/30 bg-cyan-500/10 px-4 py-2.5 text-[11px] font-bold tracking-wider text-cyan-200 uppercase">
                      {isEs ? 'Esperando al Host...' : 'Waiting for Host...'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
