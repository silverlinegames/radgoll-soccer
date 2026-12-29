'use client';

import React from 'react';
import { X, Globe, Eye, MousePointer, Radar, Shield, Zap, Check, User, Gauge } from 'lucide-react';

export default function SettingsModal({ open, onClose, settings, updateSettings, t }) {
  if (!open) return null;
  const isEs = settings.lang === 'es';

  const toggles = [
    { key: 'lowGraphics', label: t.lowGraphics || (isEs ? 'Gráficos bajos (Más FPS)' : 'Low Graphics (High FPS)'), val: !!settings.lowGraphics, icon: Gauge },
    { key: 'showNames', label: t.showNames, val: settings.showNames !== false, icon: Eye },
    { key: 'showRadar', label: t.showRadar, val: settings.showRadar !== false, icon: Radar },
    { key: 'showGkUi', label: t.showGkUi, val: settings.showGkUi !== false, icon: Shield },
    { key: 'timedFinishing', label: t.timedFinishing, val: settings.timedFinishing !== false, icon: Zap },
  ];

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#060a14]/65 p-4 backdrop-blur-md">
      <div className="fifa-panel animate-pop-in w-full max-w-sm rounded-xl p-5 text-white">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-xl font-extrabold tracking-[0.14em] uppercase">
            {t.settings}
          </h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-white/12 bg-white/6 text-white/75 transition hover:border-white/30 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* Custom Player Name */}
          <div className="rounded-lg border border-white/10 bg-[#070c17]/75 p-3">
            <label className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-white/85">
              <User className="h-3.5 w-3.5 text-[#1ce5b0]" />
              {isEs ? 'Nombre en Carta y Partido' : 'Card & Match Name'}
            </label>
            <input
              type="text"
              maxLength={16}
              value={settings.playerName || ''}
              onChange={(e) => updateSettings({ playerName: e.target.value })}
              placeholder={isEs ? 'Tu nombre...' : 'Your name...'}
              className="w-full rounded-md border border-white/15 bg-black/45 px-2.5 py-1.5 text-xs font-bold tracking-wide text-white outline-none focus:border-[#1ce5b0]"
            />
          </div>

          {/* Sensitivity */}
          <div className="rounded-lg border border-white/10 bg-[#070c17]/75 p-3">
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-white/85">
              <span className="flex items-center gap-2">
                <MousePointer className="h-3.5 w-3.5 text-[#1ce5b0]" />
                {t.sensitivity}
              </span>
              <span className="font-bold text-[#1ce5b0] tabular-nums">
                {settings.sensitivity.toFixed(1)}×
              </span>
            </div>
            <input
              type="range"
              min="0.4"
              max="2.2"
              step="0.1"
              value={settings.sensitivity}
              onChange={(e) => updateSettings({ sensitivity: parseFloat(e.target.value) })}
              className="w-full accent-[#1ce5b0]"
            />
          </div>

          {toggles.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                onClick={() => updateSettings({ [item.key]: !item.val })}
                className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#070c17]/75 px-3.5 py-2.5 text-xs font-semibold text-white/85 transition hover:border-white/25 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 text-[#1ce5b0]" />
                  {item.label}
                </span>
                <span
                  className={`flex h-5 items-center gap-1 rounded-full px-2.5 text-[10px] font-bold uppercase ${
                    item.val ? 'bg-[#1ce5b0] text-slate-950' : 'bg-white/10 text-white/45'
                  }`}
                >
                  {item.val && <Check className="h-3 w-3 stroke-[3]" />}
                  {item.val ? 'ON' : 'OFF'}
                </span>
              </button>
            );
          })}

          <button
            onClick={() => updateSettings({ lang: isEs ? 'en' : 'es' })}
            className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#070c17]/75 px-3.5 py-2.5 text-xs font-semibold text-white/85 transition hover:border-white/25 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Globe className="h-3.5 w-3.5 text-[#1ce5b0]" />
              {t.language}
            </span>
            <span className="rounded-md bg-white px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-slate-950">
              {isEs ? 'ESPAÑOL' : 'ENGLISH'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
