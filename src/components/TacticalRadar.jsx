'use client';

import React from 'react';

export default function TacticalRadar({ radar, visible, gamepadConnected = false, cameraMode = 'follow' }) {
  if (!visible || !radar) return null;

  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-20 hidden -translate-x-1/2 flex-col items-center gap-1 sm:flex">
      <div className="relative h-[88px] w-[156px] overflow-hidden rounded-md border border-white/22 bg-[#0b131f]/58 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md">
        <svg viewBox="0 0 156 88" className="h-full w-full">
          {/* Pitch outline */}
          <rect x="5" y="5" width="146" height="78" rx="1.5" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1" />
          {/* Halfway line & center circle */}
          <line x1="78" y1="5" x2="78" y2="83" stroke="rgba(255,255,255,0.36)" strokeWidth="0.9" />
          <circle cx="78" cy="44" r="11" fill="none" stroke="rgba(255,255,255,0.36)" strokeWidth="0.9" />
          {/* Penalty boxes */}
          <rect x="5" y="24" width="20" height="40" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.9" />
          <rect x="131" y="24" width="20" height="40" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.9" />

          {/* Players */}
          {radar.players.map((pl) => {
            const px = 78 + pl.x * 71;
            const py = 44 + pl.z * 37;
            const isBlue = pl.team === 'blue';
            const fill = pl.isHuman
              ? '#ffffff'
              : pl.isKeeper
              ? isBlue
                ? '#7dd3fc'
                : '#fda4af'
              : isBlue
              ? '#2563eb'
              : '#dc2626';
            return (
              <g key={pl.id}>
                {pl.isHuman && (
                  <circle cx={px} cy={py} r="5.5" fill="none" stroke="#1ce5b0" strokeWidth="1.2" opacity="0.95" />
                )}
                <circle
                  cx={px}
                  cy={py}
                  r={pl.isHuman ? '2.9' : '2.4'}
                  fill={fill}
                  stroke="rgba(0,0,0,0.75)"
                  strokeWidth="0.6"
                />
              </g>
            );
          })}

          {/* Crisp white ball dot */}
          <circle
            cx={78 + radar.ball.x * 71}
            cy={44 + radar.ball.z * 37}
            r="2.4"
            fill="#ffffff"
            stroke="#050b16"
            strokeWidth="0.8"
          />
        </svg>
      </div>

      {/* Subtle mini status dots under radar matching EA FC broadcast */}
      <div className="flex items-center gap-2 text-[8.5px] font-bold tracking-widest text-white/60 uppercase">
        <span className={`h-1.5 w-1.5 rounded-full ${gamepadConnected ? 'bg-emerald-400' : 'bg-white/40'}`} />
        <span>{cameraMode === 'follow' ? 'PRO' : cameraMode === 'fifa' ? 'FIFA' : 'TV'}</span>
        <span className="h-[1px] w-4 bg-white/30" />
        <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
      </div>
    </div>
  );
}
