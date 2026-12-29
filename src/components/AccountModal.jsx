'use client';

import React, { useState } from 'react';
import {
  X,
  User,
  LogIn,
  UserPlus,
  LogOut,
  Trash2,
  Award,
  Check,
  History,
  Sparkles,
} from 'lucide-react';
import {
  LEVEL_MILESTONES,
  computeLevelInfo,
  loadAccountsDb,
  registerAccount,
  loginAccount,
  switchAccountInstant,
  logoutAccount,
  deleteAccount,
  claimLevelReward,
} from '../engine/accounts';
import GlbAvatar from './GlbAvatar';

export default function AccountModal({
  open,
  onClose,
  activeAccount,
  profile,
  settings,
  onAccountChanged,
  onProfileUpdated,
}) {
  const [tab, setTab] = useState('level'); // level | auth | accounts | history
  const [authMode, setAuthMode] = useState('login'); // login | register
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const isEs = settings.lang === 'es';

  if (!open) return null;

  const lvl = computeLevelInfo(profile.xp || 0);
  const accounts = Object.values(loadAccountsDb());
  const claimedSet = new Set(profile.claimedLevels || []);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setStatus('');
    if (authMode === 'register') {
      const res = await registerAccount({
        username,
        email,
        password,
        initialProfile: profile,
      });
      if (!res.ok) { setError(res.error); return; }
      onAccountChanged?.(res.account);
      setStatus(isEs ? '¡Cuenta creada e iniciada!' : 'Account created & signed in!');
      setUsername(''); setEmail(''); setPassword('');
      setTab('level');
    } else {
      const res = await loginAccount({ username, password });
      if (!res.ok) { setError(res.error); return; }
      onAccountChanged?.(res.account);
      setStatus(isEs ? `¡Bienvenido, ${res.account.username}!` : `Welcome back, ${res.account.username}!`);
      setUsername(''); setPassword('');
      setTab('level');
    }
  };

  const handleClaim = (level) => {
    const next = claimLevelReward(profile, level);
    onProfileUpdated?.(next);
  };

  const handleSwitch = (id) => {
    const acc = switchAccountInstant(id);
    if (acc) {
      onAccountChanged?.(acc);
      setTab('level');
    }
  };

  const handleDelete = (id) => {
    deleteAccount(id);
    if (activeAccount?.id === id) onAccountChanged?.(null);
  };

  const handleLogout = () => {
    logoutAccount();
    onAccountChanged?.(null);
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="fc-panel animate-pop-in flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl text-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/12 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <GlbAvatar
              equipped={profile.equipped}
              position={settings.position}
              alt="avatar"
              className="h-10 w-10 rounded-full border-2"
              style={{ borderColor: lvl.rank.color }}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-xl font-black tracking-wide">
                  {activeAccount ? activeAccount.username : (settings.playerName || 'INVITADO')}
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-black tracking-widest text-slate-950 uppercase"
                  style={{ backgroundColor: lvl.rank.color }}
                >
                  {lvl.rank.label}
                </span>
              </div>
              <div className="text-[10.5px] font-semibold text-white/60">
                {activeAccount ? activeAccount.email : (isEs ? 'Modo Invitado • Crea una cuenta para guardar progreso' : 'Guest Mode • Sign up to save your club')}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="rounded-md bg-white/10 p-1.5 hover:bg-white/20 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-white/10 bg-black/25 px-5 py-2 text-[11px] font-bold">
          {[
            { id: 'level', label: isEs ? 'NIVEL & RECOMPENSAS' : 'LEVEL & REWARDS', icon: Award },
            { id: 'auth', label: activeAccount ? (isEs ? 'NUEVA CUENTA' : 'NEW ACCOUNT') : (isEs ? 'INICIAR / CREAR' : 'SIGN IN / UP'), icon: LogIn },
            { id: 'accounts', label: `${isEs ? 'CUENTAS' : 'ACCOUNTS'} (${accounts.length})`, icon: User },
            { id: 'history', label: isEs ? 'HISTORIAL' : 'HISTORY', icon: History },
          ].map((tb) => {
            const Icon = tb.icon;
            return (
              <button
                key={tb.id}
                onClick={() => { setTab(tb.id); setError(''); setStatus(''); }}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition cursor-pointer ${
                  tab === tb.id ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-300/45' : 'text-white/60 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tb.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {status && (
            <div className="mb-3 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200">
              {status}
            </div>
          )}

          {tab === 'level' && (
            <div className="space-y-4">
              {/* Live Level Progress Card */}
              <div className="rounded-xl border border-white/15 bg-gradient-to-r from-[#0e2234] to-[#0a1422] p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold tracking-[0.2em] text-cyan-300 uppercase">
                      {isEs ? 'NIVEL ACTUAL' : 'CURRENT LEVEL'}
                    </div>
                    <div className="font-display text-4xl font-black leading-none">
                      LVL {lvl.level}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-bold tracking-wider text-white/55 uppercase">
                      XP {lvl.into.toLocaleString()} / {lvl.needed.toLocaleString()}
                    </div>
                    <div className="font-display text-lg font-black text-amber-300">
                      {profile.coins.toLocaleString()} RC
                    </div>
                  </div>
                </div>
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-300 transition-[width]"
                    style={{ width: `${Math.max(4, lvl.progress)}%` }}
                  />
                </div>
              </div>

              {/* Claimable Level Rewards */}
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold tracking-[0.16em] text-white/70 uppercase">
                  <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                  {isEs ? 'RECOMPENSAS POR NIVEL' : 'LEVEL MILESTONES'}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {LEVEL_MILESTONES.map((ms) => {
                    const reached = lvl.level >= ms.level;
                    const claimed = claimedSet.has(ms.level);
                    return (
                      <div
                        key={ms.level}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2.5 ${
                          claimed
                            ? 'border-emerald-400/35 bg-emerald-500/10'
                            : reached
                            ? 'border-amber-300/75 bg-amber-400/12'
                            : 'border-white/10 bg-black/30 opacity-65'
                        }`}
                      >
                        <div>
                          <div className="font-display text-sm font-black uppercase">LVL {ms.level}</div>
                          <div className="text-[10.5px] font-semibold text-white/80">
                            {isEs ? ms.labelEs : ms.labelEn}
                          </div>
                        </div>
                        {claimed ? (
                          <span className="flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[9.5px] font-black text-emerald-300">
                            <Check className="h-3 w-3" /> {isEs ? 'RECLAMADO' : 'CLAIMED'}
                          </span>
                        ) : reached ? (
                          <button
                            onClick={() => handleClaim(ms.level)}
                            className="rounded-md bg-amber-400 px-3 py-1 text-[10px] font-black text-slate-950 hover:bg-amber-300 cursor-pointer"
                          >
                            {isEs ? 'RECLAMAR' : 'CLAIM'}
                          </button>
                        ) : (
                          <span className="text-[10px] font-bold text-white/45">
                            {isEs ? 'BLOQUEADO' : 'LOCKED'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'auth' && (
            <form onSubmit={handleAuthSubmit} className="mx-auto max-w-sm space-y-3">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-black/40 p-1">
                <button
                  type="button"
                  onClick={() => { setAuthMode('login'); setError(''); }}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-extrabold cursor-pointer ${
                    authMode === 'login' ? 'bg-white text-slate-950' : 'text-white/60'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" /> {isEs ? 'INICIAR SESIÓN' : 'SIGN IN'}
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMode('register'); setError(''); }}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-extrabold cursor-pointer ${
                    authMode === 'register' ? 'bg-cyan-300 text-slate-950' : 'text-white/60'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" /> {isEs ? 'CREAR CUENTA' : 'SIGN UP'}
                </button>
              </div>

              {error && (
                <div className="rounded-md border border-rose-400/50 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200">
                  {error}
                </div>
              )}

              <div>
                <label className="mb-1 block text-[10px] font-bold tracking-widest text-white/55 uppercase">
                  {isEs ? 'Usuario' : 'Username'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={18}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full rounded-lg border border-white/18 bg-black/40 px-3 py-2 text-sm font-bold text-white outline-none focus:border-cyan-300"
                  placeholder="PRO_STRIKER10"
                />
              </div>

              {authMode === 'register' && (
                <div>
                  <label className="mb-1 block text-[10px] font-bold tracking-widest text-white/55 uppercase">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-white/18 bg-black/40 px-3 py-2 text-sm font-bold text-white outline-none focus:border-cyan-300"
                    placeholder="player@ragdollfc.com"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-[10px] font-bold tracking-widest text-white/55 uppercase">
                  {isEs ? 'Contraseña' : 'Password'}
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-white/18 bg-black/40 px-3 py-2 text-sm font-bold text-white outline-none focus:border-cyan-300"
                  placeholder="••••••"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-cyan-300 py-2.5 text-xs font-black tracking-[0.16em] text-slate-950 uppercase hover:bg-cyan-200 cursor-pointer"
              >
                {authMode === 'register' ? (isEs ? 'CREAR CUENTA' : 'CREATE ACCOUNT') : (isEs ? 'ENTRAR' : 'SIGN IN')}
              </button>
              <p className="text-center text-[10px] text-white/50">
                {isEs ? 'Contraseña protegida con SHA-256 en tu navegador (local).' : 'Password hashed locally with SHA-256.'}
              </p>
            </form>
          )}

          {tab === 'accounts' && (
            <div className="space-y-2">
              {accounts.length === 0 ? (
                <div className="rounded-lg border border-white/12 bg-black/30 p-6 text-center text-xs text-white/60">
                  {isEs ? 'Aún no hay cuentas guardadas. Crea una en la pestaña Iniciar / Crear.' : 'No accounts yet. Create one in Sign In / Up.'}
                </div>
              ) : (
                accounts.map((acc) => {
                  const isActive = activeAccount?.id === acc.id;
                  const accLvl = computeLevelInfo(acc.profile?.xp || 0);
                  return (
                    <div
                      key={acc.id}
                      className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 ${
                        isActive ? 'border-cyan-300 bg-cyan-500/15' : 'border-white/12 bg-black/30'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2 font-display text-base font-black">
                          <span>{acc.username}</span>
                          <span className="text-xs text-cyan-300">LVL {accLvl.level}</span>
                        </div>
                        <div className="text-[10px] text-white/60">
                          {(acc.profile?.coins || 0).toLocaleString()} RC • {acc.profile?.wins || 0}W / {acc.profile?.goals || 0}G
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {isActive ? (
                          <button
                            onClick={handleLogout}
                            className="flex items-center gap-1 rounded bg-white/12 px-2.5 py-1 text-[10px] font-bold hover:bg-white/22 cursor-pointer"
                          >
                            <LogOut className="h-3 w-3" /> {isEs ? 'SALIR' : 'LOGOUT'}
                          </button>
                        ) : (
                          <button
                            onClick={() => handleSwitch(acc.id)}
                            className="rounded bg-cyan-300 px-3 py-1 text-[10px] font-black text-slate-950 cursor-pointer"
                          >
                            {isEs ? 'USAR' : 'SWITCH'}
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(acc.id)}
                          className="rounded bg-rose-500/20 p-1.5 text-rose-300 hover:bg-rose-500/35 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-2">
              {(!profile.matchHistory || profile.matchHistory.length === 0) ? (
                <div className="rounded-lg border border-white/12 bg-black/30 p-6 text-center text-xs text-white/60">
                  {isEs ? 'Juega tu primer partido para ver tu historial y calificaciones.' : 'Play your first match to see your history and grades.'}
                </div>
              ) : (
                profile.matchHistory.map((m, i) => (
                  <div key={i} className="flex items-center justify-between rounded-lg border border-white/12 bg-black/30 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-3">
                      <span className={`rounded px-2 py-0.5 text-[10px] font-black ${
                        m.result === 'W' ? 'bg-emerald-400 text-slate-950' : m.result === 'D' ? 'bg-amber-300 text-slate-950' : 'bg-rose-500 text-white'
                      }`}>
                        {m.result}
                      </span>
                      <span className="font-display text-base font-black tabular-nums">{m.score}</span>
                      <span className="text-[10.5px] text-white/65">{m.goals}G • {m.mode?.toUpperCase()}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] font-bold">
                      <span className="text-cyan-300">{m.grade} ({m.rating})</span>
                      <span className="text-amber-300">+{m.rc} RC</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
