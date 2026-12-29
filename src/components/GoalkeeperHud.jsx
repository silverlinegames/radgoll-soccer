'use client';

import React from 'react';
import { Shield, AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';

export default function GoalkeeperHud({ gkHud, visible, t }) {
  if (!visible || !gkHud) return null;

  const { status, deltaZ, aligned, threatLevel, shotIncoming, inBox, aimX, aimY, ballSide, ballHeightNorm } = gkHud;
  const quadActive = aimX !== 0 || aimY !== 0;
  const qLabel =
    aimX < 0 && aimY > 0 ? '↖ ARRIBA IZQ'
    : aimX > 0 && aimY > 0 ? '↗ ARRIBA DER'
    : aimX === 0 && aimY < 0 ? '↓ ABAJO'
    : aimX < 0 && aimY < 0 ? '↙ ABAJO IZQ'
    : aimX > 0 && aimY < 0 ? '↘ ABAJO DER'
    : null;

  const statusMap = {
    ready: { label: t.gkReady, tone: 'text-sky-200 border-sky-400/40' },
    covering: { label: t.gkCovering, tone: 'text-[#1ce5b0] border-[#1ce5b0]/55' },
    rushing: { label: t.gkRushing, tone: 'text-amber-300 border-amber-400/55' },
    spread: { label: t.gkSpread, tone: 'text-emerald-300 border-emerald-400/55' },
    diving: { label: t.gkDiving, tone: 'text-slate-950 bg-[#1ce5b0] border-[#1ce5b0]' },
  };
  const st = statusMap[status] || statusMap.ready;

  const dotX = 50 + Math.max(-44, Math.min(44, ballSide * 28));
  const dotY = 100 - Math.round(ballHeightNorm * 82 + 8);

  return (
    <div className="pointer-events-none fixed left-1/2 top-4 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
      {shotIncoming && (
        <div className="flex items-center gap-1.5 rounded-full border border-rose-400/70 bg-rose-600/92 px-3 py-0.5 text-[10px] font-extrabold tracking-[0.16em] text-white uppercase shadow-lg">
          <AlertTriangle className="h-3 w-3" />
          <span>{t.gkIncoming}</span>
        </div>
      )}

      <div className="flex items-center gap-2">
        <div className={`fifa-scorebug flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[10px] font-extrabold tracking-[0.12em] uppercase ${st.tone}`}>
          <Shield className="h-3 w-3" />
          <span>{st.label}</span>
        </div>

        <div
          className={`fifa-scorebug flex items-center gap-1 rounded-md border px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase ${
            inBox ? 'border-cyan-400/50 text-cyan-200' : 'border-amber-400/50 text-amber-200'
          }`}
        >
          <span>{inBox ? (quadActive ? qLabel : 'ÁREA • LT+LS') : 'CAMPO'}</span>
        </div>

        <div
          className={`fifa-scorebug flex items-center gap-1 rounded-md border px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase ${
            aligned ? 'border-[#1ce5b0]/50 text-[#1ce5b0]' : 'border-amber-400/50 text-amber-200'
          }`}
        >
          {!aligned && deltaZ < 0 && <ChevronLeft className="h-3 w-3" />}
          <span>{aligned ? t.gkOptimal : deltaZ < 0 ? t.gkAdjustLeft : t.gkAdjustRight}</span>
          {!aligned && deltaZ > 0 && <ChevronRight className="h-3 w-3" />}
        </div>

        {threatLevel > 0 && (
          <div className="fifa-scorebug relative h-8 w-14 overflow-hidden rounded-md">
            <div className="absolute inset-x-1 bottom-0 top-1 border-x border-t border-white/50" />
            <div className="absolute inset-y-1 left-1/2 w-[1px] bg-white/18" />
            <div
              className={`absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                shotIncoming ? 'bg-rose-500 shadow-[0_0_8px_#f43f5e]' : 'bg-[#1ce5b0] shadow-[0_0_6px_#1ce5b0]'
              }`}
              style={{ left: `${dotX}%`, top: `${dotY}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
