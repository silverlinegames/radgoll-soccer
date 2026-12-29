'use client';

import React from 'react';

export default function TacticalRadar({ radar, visible }) {
  if (!visible || !radar) return null;

  return (
    <div className="pointer-events-none fixed bottom-3.5 left-1/2 z-20 hidden -translate-x-1/2 sm:block">
      <div className="relative h-[86px] w-[150px] overflow-hidden rounded-lg border border-white/18 bg-[#0b1220]/58 shadow-[0_8px_24px_rgba(0,0,0,0.42)] backdrop-blur-md">
        <svg viewBox="0 0 150 86" className="h-full w-full">
          {/* Pitch outline */}
          <rect x="4" y="4" width="142" height="78" rx="2" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" />
          {/* Halfway line & center circle */}
          <line x1="75" y1="4" x2="75" y2="82" stroke="rgba(255,255,255,0.35)" strokeWidth="0.9" />
          <circle cx="75" cy="43" r="10.5" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.9" />
          {/* Penalty boxes */}
          <rect x="4" y="23" width="19" height="40" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.9" />
          <rect x="127" y="23" width="19" height="40" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.9" />

          {/* Players */}
          {radar.players.map((pl) => {
            const px = 75 + pl.x * 69;
            const py = 43 + pl.z * 37;
            const isBlue = pl.team === 'blue';
            const fill = pl.isHuman
              ? '#1ce5b0'
              : pl.isKeeper
              ? isBlue
                ? '#7dd3fc'
                : '#fda4af'
              : isBlue
              ? '#2563eb'
              : '#e11d48';
            return (
              <g key={pl.id}>
                {pl.isHuman && (
                  <circle cx={px} cy={py} r="5.2" fill="none" stroke="#ffffff" strokeWidth="1" opacity="0.85" />
                )}
                <circle
                  cx={px}
                  cy={py}
                  r={pl.isHuman ? '3.0' : '2.3'}
                  fill={fill}
                  stroke="rgba(0,0,0,0.65)"
                  strokeWidth="0.6"
                />
              </g>
            );
          })}

          {/* Crisp white ball dot */}
          <circle
            cx={75 + radar.ball.x * 69}
            cy={43 + radar.ball.z * 37}
            r="2.2"
            fill="#ffffff"
            stroke="#050b16"
            strokeWidth="0.7"
          />
        </svg>
      </div>
    </div>
  );
}
