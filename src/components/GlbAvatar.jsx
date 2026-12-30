'use client';

import React, { useEffect, useState } from 'react';
import { getKitAppearance, renderGlbPortrait } from '../engine/playerPortrait';

/**
 * Circular avatar rendered directly from the real jugador3.glb 3D model!
 */
export default function GlbAvatar({
  equipped = {},
  position = 'center',
  alt = 'player',
  className = '',
  style,
}) {
  const { team, isKeeper } = getKitAppearance(equipped, position);
  const [url, setUrl] = useState(null);

  useEffect(() => {
    let active = true;
    renderGlbPortrait({ team, isKeeper, equipped, pose: 'bust' }).then((dataUrl) => {
      if (active && dataUrl) setUrl(dataUrl);
    });
    return () => { active = false; };
  }, [team, isKeeper, equipped?.head, equipped?.beard, equipped?.gear, equipped?.hairColor]);

  if (!url) {
    return (
      <div
        className={`animate-pulse rounded-full bg-slate-800/80 ${className}`}
        style={style}
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      className={`bg-gradient-to-b from-slate-700 to-slate-900 object-cover object-top ${className}`}
      style={style}
    />
  );
}
