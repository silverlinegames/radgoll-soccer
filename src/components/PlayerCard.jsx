'use client';

import React, { useEffect, useState } from 'react';
import { renderGlbPortrait } from '../engine/playerPortrait';
import { assetPath } from '../engine/assetPath';

/**
 * Authentic FC 27 Card Renderer with chest-up REAL 3D jugador3.glb portrait
 * and zero-clipping shield framing across all sizes!
 */
export default function PlayerCard({
  card,
  ovr = 84,
  position = 'ST',
  name = 'RAGDOLL',
  stats = { pac: 85, sho: 84, pas: 78, dri: 83, def: 44, phy: 76 },
  size = 'md', // xs | sm | md | lg
  team = 'red',
  isKeeper = false,
  equipped = {},
  pose = 'bust', // chest-up by default for authentic FC player cards!
  className = '',
}) {
  const [portraitUrl, setPortraitUrl] = useState(null);

  useEffect(() => {
    let active = true;
    renderGlbPortrait({
      team: team === 'blue' ? 'blue' : 'red',
      isKeeper,
      equipped,
      pose,
    }).then((url) => {
      if (active && url) setPortraitUrl(url);
    });
    return () => { active = false; };
  }, [team, isKeeper, equipped?.head, equipped?.beard, equipped?.gear, equipped?.hairColor, pose]);

  const theme = card?.theme || {
    bg: 'linear-gradient(155deg, #f5d87e 0%, #d4a63d 52%, #8e6816 100%)',
    border: '#fff2be',
    accent: '#fff8db',
    text: '#231903',
    subText: '#473307',
    pattern: 'geom',
    glow: 'rgba(245, 208, 92, 0.45)',
  };

  const dims =
    size === 'xs'
      ? 'w-[78px] h-[108px]'
      : size === 'sm'
      ? 'w-[98px] h-[134px]'
      : size === 'lg'
      ? 'w-[196px] h-[270px]'
      : 'w-[154px] h-[214px]';

  const padCls =
    size === 'xs'
      ? 'px-1.5 pb-1.5 pt-1.5'
      : size === 'sm'
      ? 'px-2 pb-2 pt-2'
      : size === 'lg'
      ? 'px-3 pb-4 pt-3'
      : 'px-2.5 pb-3 pt-2.5';

  const ovrSize =
    size === 'xs' ? 'text-[13px]' : size === 'sm' ? 'text-[17px]' : size === 'lg' ? 'text-4xl' : 'text-[27px]';
  const posSize =
    size === 'xs' ? 'text-[6.5px]' : size === 'sm' ? 'text-[8px]' : size === 'lg' ? 'text-xs' : 'text-[10px]';
  const nameSize =
    size === 'xs' ? 'text-[7px]' : size === 'sm' ? 'text-[8.5px]' : size === 'lg' ? 'text-base' : 'text-[11.5px]';
  const statLabel =
    size === 'xs' ? 'text-[4.8px]' : size === 'sm' ? 'text-[5.5px]' : size === 'lg' ? 'text-[8.5px]' : 'text-[6.5px]';
  const statVal =
    size === 'xs' ? 'text-[6px]' : size === 'sm' ? 'text-[7px]' : size === 'lg' ? 'text-sm' : 'text-[10px]';

  const cardSrc = assetPath(card?.image || `/cards/${card?.id || 'bronze_geom'}.png`);

  return (
    <div
      className={`relative shrink-0 select-none transition-transform ${dims} ${className}`}
      style={{
        filter: `drop-shadow(0 8px 18px rgba(0,0,0,0.58)) drop-shadow(0 0 14px ${theme.glow})`,
      }}
    >
      <div
        className="relative h-full w-full overflow-hidden"
        style={{ color: theme.text }}
      >
        {/* Exact Extracted GitHub Card Template Texture */}
        <img
          src={cardSrc}
          alt={card?.nameEn || 'Card Template'}
          className="pointer-events-none absolute inset-0 h-full w-full object-fill select-none"
          draggable={false}
        />

        <div className={`relative flex h-full flex-col justify-between ${padCls}`}>
          {/* Top Row: OVR + Position (upper-left slot) + CHEST-UP 3D jugador3.glb Portrait */}
          <div className="relative flex flex-1 items-start pt-1">
            <div className="z-10 flex flex-col items-center pl-1 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]">
              <span className={`font-display font-black tabular-nums ${ovrSize}`}>{ovr}</span>
              <span className={`mt-0.5 font-extrabold tracking-wider uppercase ${posSize}`} style={{ color: theme.subText }}>
                {position}
              </span>
            </div>

            <div className="pointer-events-none absolute bottom-0 right-1 left-6 top-0.5 flex items-end justify-center overflow-hidden">
              {portraitUrl ? (
                <img
                  src={portraitUrl}
                  alt={name}
                  className="h-[104%] w-full object-contain object-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.48)]"
                />
              ) : (
                <div className="mb-3 h-9 w-9 animate-pulse rounded-full bg-black/20" />
              )}
            </div>
          </div>

          {/* Nameplate & Stats Section aligned cleanly onto GitHub Template Nameplate Zone */}
          <div className="z-10 mx-1.5 pb-1 pt-0.5 text-center">
            <div className={`truncate font-display font-black tracking-wide uppercase leading-none ${nameSize}`}>
              {name}
            </div>

            <div className="mt-0.5 grid grid-cols-6 gap-0.5 text-center leading-tight">
              {[
                ['PAC', stats.pac],
                ['SHO', stats.sho],
                ['PAS', stats.pas],
                ['DRI', stats.dri],
                ['DEF', stats.def],
                ['PHY', stats.phy],
              ].map(([lbl, val]) => (
                <div key={lbl} className="flex flex-col items-center">
                  <span className={`font-bold opacity-80 ${statLabel}`}>{lbl}</span>
                  <span className={`font-display font-black tabular-nums ${statVal}`}>{val}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
