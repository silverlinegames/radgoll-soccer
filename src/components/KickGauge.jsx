'use client';

import React from 'react';

export default function KickGauge({ gauge, t, config }) {
  if (!gauge) return null;
  const { x, y, power, isLob, shotType, inSweet } = gauge;
  const powerPct = Math.min(100, Math.round(power * 100));
  const sweetMin = (config?.kick?.sweetSpotMin ?? 0.58) * 100;
  const sweetMax = (config?.kick?.sweetSpotMax ?? 0.8) * 100;

  const labelText =
    shotType === 'powerShot'
      ? t.powerShot || 'POWER SHOT'
      : shotType === 'finesse'
      ? t.finesse
      : shotType === 'chip'
      ? t.chip
      : shotType === 'lowDriven'
      ? t.lowDriven
      : shotType === 'through'
      ? t.through || 'THROUGH'
      : shotType === 'pass'
      ? t.pass || 'PASS'
      : isLob
      ? t.lob
      : t.drive;

  return (
    <div
      className="pointer-events-none fixed z-30 flex flex-col items-center gap-1"
      style={{
        left: `${x}px`,
        top: `${y}px`,
        transform: 'translate(-50%, -100%)',
      }}
    >
      {/* Compact shot modifier badge */}
      <span
        className={`rounded-sm px-1.5 py-[1px] text-[9px] font-extrabold tracking-[0.14em] uppercase shadow ${
          shotType === 'powerShot'
            ? 'bg-gradient-to-r from-amber-300 via-yellow-200 to-fuchsia-400 text-slate-950'
            : shotType === 'finesse'
            ? 'bg-fuchsia-400 text-slate-950'
            : shotType === 'pass' || shotType === 'through'
            ? 'bg-[#1ce5b0] text-slate-950'
            : shotType === 'chip' || isLob
            ? 'bg-sky-400 text-slate-950'
            : inSweet
            ? 'bg-[#1ce5b0] text-slate-950'
            : 'bg-slate-950/85 text-white/90'
        }`}
      >
        {labelText}
      </span>

      {/* Authentic FIFA 22 Slim Horizontal 4-Bar Power Gauge */}
      <div className="relative h-2 w-24 overflow-hidden rounded-full border border-white/55 bg-slate-950/88 shadow-lg">
        {/* Sweet-spot subtle tick */}
        <div
          className="pointer-events-none absolute inset-y-0 border-x border-white/40"
          style={{ left: `${sweetMin}%`, width: `${sweetMax - sweetMin}%` }}
        />
        {/* Active FIFA gradient power bar */}
        <div
          className="fifa-power-grad h-full transition-[width] duration-75"
          style={{ width: `${powerPct}%` }}
        />
        {/* Classic FIFA 4-bar segment dividers */}
        {[25, 50, 75].map((tick) => (
          <div
            key={tick}
            className="pointer-events-none absolute inset-y-0 w-[1px] bg-slate-950/75"
            style={{ left: `${tick}%` }}
          />
        ))}
      </div>
    </div>
  );
}
