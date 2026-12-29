import * as THREE from 'three';

export function createPitchTexture(pitchConfig) {
  const width = 2048;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const totalL = pitchConfig.length + pitchConfig.boundaryPadding * 2;
  const totalW = pitchConfig.width + pitchConfig.boundaryPadding * 2;
  const padX = (pitchConfig.boundaryPadding / totalL) * width;
  const padY = (pitchConfig.boundaryPadding / totalW) * height;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  // Darker realistic surrounding pitch apron turf (artificial track / run-off border)
  ctx.fillStyle = '#265c30';
  ctx.fillRect(0, 0, width, height);

  // Subtle dark-green technical border framing the playable Football 8 pitch
  ctx.fillStyle = '#2b6a35';
  ctx.fillRect(padX * 0.5, padY * 0.5, width - padX, height - padY);

  // Playable pitch alternating mowed stripes (deep lush natural broadcast greens)
  const stripeCount = 18;
  const stripeW = innerW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3a843d' : '#2f7233';
    ctx.fillRect(padX + i * stripeW, padY, stripeW + 1, innerH);
  }

  // Subtle cross-mowed sheen bands (looks like pro European stadium turf!)
  const crossCount = 12;
  const crossH = innerH / crossCount;
  for (let j = 0; j < crossCount; j++) {
    ctx.fillStyle = j % 2 === 0 ? 'rgba(220, 255, 200, 0.032)' : 'rgba(10, 35, 14, 0.032)';
    ctx.fillRect(padX, padY + j * crossH, innerW, crossH);
  }

  // Organic fine grass blade micro-noise (gives rich realistic depth up close)
  for (let i = 0; i < 85000; i++) {
    const gx = Math.random() * width;
    const gy = Math.random() * height;
    const light = Math.random() > 0.48;
    ctx.fillStyle = light ? 'rgba(155, 224, 118, 0.11)' : 'rgba(18, 52, 20, 0.14)';
    ctx.fillRect(gx, gy, 1.5, 2.2);
  }

  // Subtle realistic soil/turf wear inside goal mouths, penalty spots & center circle
  const drawScuff = (cx, cy, rx, ry, alpha = 0.2) => {
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, Math.max(rx, ry));
    grad.addColorStop(0, `rgba(116, 102, 58, ${alpha})`);
    grad.addColorStop(0.65, `rgba(92, 92, 48, ${alpha * 0.45})`);
    grad.addColorStop(1, 'rgba(92, 92, 48, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  };
  drawScuff(padX + 26, height / 2, 48, 105, 0.22);
  drawScuff(width - padX - 26, height / 2, 48, 105, 0.22);
  drawScuff(width / 2, height / 2, 52, 52, 0.08);

  // Subtle natural stadium shadow vignette
  const vignette = ctx.createRadialGradient(width / 2, height / 2, innerH * 0.3, width / 2, height / 2, width * 0.65);
  vignette.addColorStop(0, 'rgba(255, 252, 225, 0.05)');
  vignette.addColorStop(1, 'rgba(6, 24, 10, 0.26)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // Crisp realistic chalk-white pitch markings
  const scaleX = innerW / pitchConfig.length;
  const scaleY = innerH / pitchConfig.width;
  ctx.strokeStyle = 'rgba(246, 249, 244, 0.93)';
  ctx.fillStyle = 'rgba(246, 249, 244, 0.93)';
  ctx.lineWidth = 6.2;
  ctx.lineJoin = 'miter';

  // Touchlines & goal lines
  ctx.strokeRect(padX, padY, innerW, innerH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(width / 2, padY);
  ctx.lineTo(width / 2, height - padY);
  ctx.stroke();

  // Center circle & spot
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, pitchConfig.centerCircleRadius * scaleX, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 8.5, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes & goal areas
  const penD = pitchConfig.penaltyBoxDepth * scaleX;
  const penW = pitchConfig.penaltyBoxWidth * scaleY;
  const gAreaD = pitchConfig.goalAreaDepth * scaleX;
  const gAreaW = pitchConfig.goalAreaWidth * scaleY;
  const spotDist = pitchConfig.penaltySpotDist * scaleX;
  const arcR = pitchConfig.centerCircleRadius * scaleX;

  // Left side
  ctx.strokeRect(padX, height / 2 - penW / 2, penD, penW);
  ctx.strokeRect(padX, height / 2 - gAreaW / 2, gAreaD, gAreaW);
  ctx.beginPath();
  ctx.arc(padX + spotDist, height / 2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + spotDist, height / 2, arcR, -0.72, 0.72);
  ctx.stroke();

  // Right side
  ctx.strokeRect(width - padX - penD, height / 2 - penW / 2, penD, penW);
  ctx.strokeRect(width - padX - gAreaD, height / 2 - gAreaW / 2, gAreaD, gAreaW);
  ctx.beginPath();
  ctx.arc(width - padX - spotDist, height / 2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - padX - spotDist, height / 2, arcR, Math.PI - 0.72, Math.PI + 0.72);
  ctx.stroke();

  // Technical area dashed boxes on bottom sideline
  ctx.save();
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(240, 245, 240, 0.6)';
  ctx.strokeRect(width / 2 - 220, height - padY + 12, 140, 42);
  ctx.strokeRect(width / 2 + 80, height - padY + 12, 140, 42);
  ctx.restore();

  // Corner arcs
  const cR = 24;
  [
    [padX, padY, 0, Math.PI / 2],
    [width - padX, padY, Math.PI / 2, Math.PI],
    [width - padX, height - padY, Math.PI, Math.PI * 1.5],
    [padX, height - padY, Math.PI * 1.5, Math.PI * 2],
  ].forEach(([cx, cy, a0, a1]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, cR, a0, a1);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  return tex;
}

export function createFineGrassTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Rich natural turf base
  ctx.fillStyle = '#327834';
  ctx.fillRect(0, 0, size, size);

  // Subtle organic thatch patches
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 6 + Math.random() * 14;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(66, 138, 52, 0.12)' : 'rgba(28, 72, 28, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-fine short individual grass blades (tiled densely for razor-sharp close-up!)
  const palette = ['#2a6a2a', '#357f33', '#3e8d39', '#4a9e3f', '#255c27', '#54a943', '#30742e'];
  ctx.lineWidth = 1.15;
  ctx.lineCap = 'round';
  for (let i = 0; i < 28000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 3 + Math.random() * 4.5;
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.15;
    ctx.strokeStyle = palette[i % palette.length];
    ctx.globalAlpha = 0.65 + Math.random() * 0.35;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Tiny sunlit tip speckles for that crisp trimmed stadium velvet sheen
  for (let i = 0; i < 9500; i++) {
    ctx.fillStyle = Math.random() > 0.35 ? 'rgba(155, 224, 102, 0.22)' : 'rgba(18, 48, 18, 0.26)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.2, 1.2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 16;
  return tex;
}

export function createGrassBumpTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#787878';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 36000; i++) {
    const v = 55 + Math.floor(Math.random() * 165);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.2, 2.5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 22);
  tex.anisotropy = 16;
  return tex;
}

export function createConcreteTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#9aa5b1';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 7000; i++) {
    const v = 135 + Math.floor(Math.random() * 42);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  // Subtle panel seams
  ctx.strokeStyle = 'rgba(70,80,92,0.22)';
  ctx.lineWidth = 2;
  for (let y = 0; y < size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

export function createSoccerBallTexture() {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Subtle leather grain
  for (let i = 0; i < 8000; i++) {
    const v = 236 + Math.floor(Math.random() * 19);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * width, Math.random() * height, 2, 2);
  }

  // Modern pro match-ball panel pattern (ultra clear spin readability!)
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
  ctx.lineWidth = 3;
  const r = 44;
  const hStep = r * 1.72;
  const vStep = r * 1.48;
  for (let row = -1; row < height / vStep + 2; row++) {
    for (let col = -1; col < width / hStep + 2; col++) {
      const cx = col * hStep + (row % 2 === 0 ? 0 : hStep * 0.5);
      const cy = row * vStep;
      const isDark = (row + col) % 3 === 0 || (Math.abs(row - 3) === 1 && col % 2 === 0);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k + Math.PI / 6;
        const px = cx + Math.cos(ang) * r * (isDark ? 0.62 : 0.96);
        const py = cy + Math.sin(ang) * r * (isDark ? 0.62 : 0.96);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      if (isDark) {
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r * 0.7);
        grad.addColorStop(0, '#1e293b');
        grad.addColorStop(1, '#090d16');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(100,116,139,0.34)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }
  }

  // Subtle gold/sky aerodynamic seam accent
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 7;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.5);
  ctx.bezierCurveTo(width * 0.25, height * 0.16, width * 0.75, height * 0.84, width, height * 0.5);
  ctx.stroke();
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createFaceTextures(skinColor = '#f2c1a0') {
  const expressions = ['normal', 'blink', 'determined', 'surprised', 'happy', 'ko'];
  const map = {};
  expressions.forEach((expr) => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = skinColor;
    ctx.fillRect(0, 0, size, size);

    // Subtle rosy cheeks
    ctx.fillStyle = 'rgba(235, 110, 110, 0.2)';
    ctx.beginPath();
    ctx.ellipse(68, 152, 22, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(188, 152, 22, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawEye = (cx, cy) => {
      if (expr === 'blink') {
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 18, cy + 4);
        ctx.quadraticCurveTo(cx, cy + 12, cx + 18, cy + 4);
        ctx.stroke();
      } else if (expr === 'ko') {
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 14, cy - 14);
        ctx.lineTo(cx + 14, cy + 14);
        ctx.moveTo(cx + 14, cy - 14);
        ctx.lineTo(cx - 14, cy + 14);
        ctx.stroke();
      } else if (expr === 'happy') {
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy + 8, 16, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else {
        const rx = expr === 'surprised' ? 20 : 17;
        const ry = expr === 'surprised' ? 24 : 21;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 3;
        ctx.stroke();

        const pr = expr === 'surprised' ? 9 : 12.5;
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 1, pr, pr * 1.16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx - 4, cy - 5.5, 5, 0, Math.PI * 2);
        ctx.arc(cx + 5, cy + 5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    drawEye(88, 118);
    drawEye(168, 118);

    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 6.2;
    ctx.lineCap = 'round';
    if (expr === 'determined') {
      ctx.beginPath();
      ctx.moveTo(64, 78);
      ctx.lineTo(108, 92);
      ctx.moveTo(192, 78);
      ctx.lineTo(148, 92);
      ctx.stroke();
    } else if (expr === 'surprised') {
      ctx.beginPath();
      ctx.arc(88, 86, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(168, 86, 18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else if (expr === 'normal' || expr === 'happy') {
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(72, 86);
      ctx.quadraticCurveTo(88, 80, 104, 86);
      ctx.moveTo(152, 86);
      ctx.quadraticCurveTo(168, 80, 184, 86);
      ctx.stroke();
    }

    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 5.8;
    ctx.lineCap = 'round';
    if (expr === 'surprised') {
      ctx.fillStyle = '#9f1239';
      ctx.beginPath();
      ctx.ellipse(128, 174, 14, 19, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (expr === 'ko') {
      ctx.beginPath();
      ctx.moveTo(106, 176);
      ctx.bezierCurveTo(116, 166, 140, 186, 150, 172);
      ctx.stroke();
    } else if (expr === 'happy') {
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.arc(128, 160, 25, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(108, 162, 40, 8);
    } else if (expr === 'determined') {
      ctx.beginPath();
      ctx.moveTo(108, 172);
      ctx.quadraticCurveTo(128, 164, 148, 174);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(128, 158, 18, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    map[expr] = tex;
  });
  return map;
}

export function createNetTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(250, 252, 255, 0.78)';
  ctx.lineWidth = 3;
  // Realistic hexagonal/diamond mesh net
  const step = 24;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 3);
  return tex;
}

export function createAdBoardTexture(primaryColor = '#1560d4', accentColor = '#60c5ff') {
  const width = 1024;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, '#0a1222');
  grad.addColorStop(0.24, primaryColor);
  grad.addColorStop(0.5, '#0a1222');
  grad.addColorStop(0.76, primaryColor);
  grad.addColorStop(1, '#0a1222');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.24;
  for (let x = -60; x < width + 60; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, height);
    ctx.lineTo(x + 34, 0);
    ctx.lineTo(x + 58, 0);
    ctx.lineTo(x + 24, height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 38px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RAGDOLL ARENA 8v8  •  PRO FOOTBALL', width / 2, height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 12;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export function createJumbotronTexture(blueLabel = 'AZUL', redLabel = 'ROJO') {
  const width = 512;
  const height = 192;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#07111f';
  ctx.fillRect(0, 0, width, height);

  const gBlue = ctx.createLinearGradient(0, 0, width / 2, 0);
  gBlue.addColorStop(0, '#1d4ed8');
  gBlue.addColorStop(1, '#0ea5e9');
  ctx.fillStyle = gBlue;
  ctx.fillRect(16, 20, 210, 88);

  const gRed = ctx.createLinearGradient(width / 2, 0, width, 0);
  gRed.addColorStop(0, '#fb7185');
  gRed.addColorStop(1, '#b91c1c');
  ctx.fillStyle = gRed;
  ctx.fillRect(width - 226, 20, 210, 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(blueLabel, 121, 64);
  ctx.fillText(redLabel, width - 121, 64);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 32px Inter, system-ui, sans-serif';
  ctx.fillText('VS', width / 2, 64);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 24px Inter, system-ui, sans-serif';
  ctx.fillText('ESTADIO RAGDOLL • FÚTBOL 8', width / 2, 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNumberBadgeTexture(num, bgColor = '#1560d4', accent = '#ffffff') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, size, size);
  // Subtle shoulder/chest stripe
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.14;
  ctx.fillRect(0, 0, size, 16);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), size / 2, size / 2 + 5);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createJerseyFrontTexture(bgColor = '#1560d4', trimColor = '#0c3a85', accentColor = '#60c5ff') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, size, size);

  // Diagonal athletic sash sheen
  ctx.fillStyle = trimColor;
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.lineTo(128, 18);
  ctx.lineTo(128, 52);
  ctx.lineTo(0, 128);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Club crest badge
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(88, 36, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.arc(88, 36, 8, 0, Math.PI * 2);
  ctx.fill();

  // Sponsor subtle bar
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '900 16px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RAGDOLL', size / 2, 76);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
