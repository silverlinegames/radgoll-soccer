import * as THREE from 'three';
import { assetPath } from './assetPath';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import {
  createNetTexture,
  createJumbotronTexture,
} from './textures';

function createStarrySkyMaterial(skyTex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSkyTex: { value: skyTex },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vDir;
      void main() {
        vUv = uv;
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uSkyTex;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vDir;

      vec3 hash33(vec3 p) {
        p = fract(p * vec3(443.8975, 397.2973, 491.1871));
        p += dot(p, p.yxz + 19.19);
        return fract((p.xxy + p.yxx) * p.zyx);
      }

      vec3 starLayer(vec3 dir, float scale, float density, float sharp) {
        vec3 p = dir * scale;
        vec3 id = floor(p);
        vec3 f = fract(p) - 0.5;
        vec3 h = hash33(id);
        if (h.x > density) return vec3(0.0);

        vec3 offset = (h - 0.5) * 0.62;
        vec3 d = f - offset;
        float dist2 = dot(d, d);
        // Ultra-tight stellar PSF -> pinpoint stars, never fuzzy orbs!
        float core = exp(-dist2 * sharp);
        if (core < 0.002) return vec3(0.0);

        // Power-law astronomical magnitude + subtle realistic atmospheric twinkle
        float mag = pow(fract(h.y * 37.3), 3.6) * 1.45 + 0.06;
        float twinkle = 0.88 + 0.12 * sin(uTime * (1.2 + h.z * 2.6) + h.x * 62.8);

        // Planck-like subtle star color temperature (warm K -> white A -> cool B)
        vec3 col = mix(vec3(1.0, 0.86, 0.72), vec3(0.84, 0.92, 1.0), h.z);
        col = mix(vec3(0.98, 0.99, 1.0), col, 0.45);
        return col * core * mag * twinkle;
      }

      void main() {
        vec3 texCol = texture2D(uSkyTex, vUv).rgb;
        float elev = clamp(vDir.y, 0.0, 1.0);

        // Natural deep midnight gradient preserving real Nano Banana cloud wisps & stadium glow
        vec3 nightBase = texCol * mix(vec3(0.55, 0.62, 0.72), vec3(0.18, 0.24, 0.36), smoothstep(0.04, 0.55, elev));
        vec3 zenithTint = mix(nightBase, vec3(0.015, 0.025, 0.055), smoothstep(0.15, 0.75, elev) * 0.45);

        // Faint photographic Milky Way band diagonally across upper vault
        float galCoord = abs(dot(vDir, normalize(vec3(0.52, 0.42, -0.74))));
        float milkyBand = exp(-galCoord * galCoord * 12.0) * smoothstep(0.08, 0.38, elev);
        float dustNoise = smoothstep(0.02, 0.22, dot(texCol, vec3(0.333)));
        vec3 milkyCol = vec3(0.045, 0.062, 0.105) * milkyBand * (1.0 - dustNoise * 0.45);

        // Pinpoint multi-scale astrophotography stars faded out near bright horizon & behind thick clouds
        float starMask = smoothstep(0.06, 0.32, elev) * (1.0 - smoothstep(0.10, 0.28, dot(texCol, vec3(0.333))));
        vec3 stars = vec3(0.0);
        if (starMask > 0.01) {
          stars += starLayer(vDir, 95.0, 0.09, 2600.0);
          stars += starLayer(vDir + vec3(1.7, 3.1, -2.3), 165.0, 0.11, 3200.0) * 0.72;
          stars += starLayer(vDir + vec3(-4.2, 1.3, 2.9), 260.0, 0.14, 3800.0) * 0.42;
        }

        vec3 finalCol = zenithTint + milkyCol + stars * starMask;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
}

function createMoonMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.75, 0.45, 0.5).normalize() },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 vNormal;
      varying vec3 vPos;
      void main() {
        vec3 n = normalize(vPos);
        // Subtle lunar maria patches
        float maria = sin(n.x * 5.2 + n.y * 3.1) * cos(n.z * 4.7 - n.y * 2.4);
        vec3 albedo = mix(vec3(0.76, 0.79, 0.84), vec3(0.54, 0.57, 0.63), smoothstep(-0.2, 0.45, maria));
        float lit = smoothstep(-0.08, 0.35, dot(n, normalize(vec3(0.75, 0.35, 0.55))));
        vec3 col = albedo * (0.08 + 0.92 * lit);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    fog: false,
  });
}

function createVolumetricBeamMaterial(colorHex = '#cfe8ff') {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        // vUv.y = 1.0 near floodlight top, 0.0 near ground fade-out
        float axial = smoothstep(0.04, 0.55, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float edge = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 2.1);
        float dust = 0.9 + 0.1 * sin(vUv.y * 10.0 - uTime * 0.8 + vUv.x * 6.283);
        float alpha = axial * edge * dust * 0.075;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

const _netQuat = new THREE.Quaternion();
const _netLocalDir = new THREE.Vector3();
const _netLocalPos = new THREE.Vector3();
const _rippleTarget = new THREE.Vector3();

class DeformableNetPanel {
  constructor(mesh, restPositions) {
    this.mesh = mesh;
    this.rest = restPositions;
    this.count = restPositions.length / 3;
    this.vel = new Float32Array(restPositions.length);
  }

  applyImpulse(worldPos, dir, strength = 1.4, radius = 4.8) {
    _netLocalPos.copy(worldPos);
    this.mesh.worldToLocal(_netLocalPos);
    _netLocalDir.copy(dir);
    this.mesh.getWorldQuaternion(_netQuat).invert();
    _netLocalDir.applyQuaternion(_netQuat);

    const posAttr = this.mesh.geometry.attributes.position;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      const dx = posAttr.array[ix] - _netLocalPos.x;
      const dy = posAttr.array[ix + 1] - _netLocalPos.y;
      const dz = posAttr.array[ix + 2] - _netLocalPos.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < radius) {
        const w = (1 - dist / radius) * strength;
        this.vel[ix] += _netLocalDir.x * w * 9.5;
        this.vel[ix + 1] += _netLocalDir.y * w * 7.2;
        this.vel[ix + 2] += _netLocalDir.z * w * 9.5;
      }
    }
  }

  update(dt) {
    const posAttr = this.mesh.geometry.attributes.position;
    let moved = false;
    const k = 44;
    const damp = Math.pow(0.06, Math.min(0.05, dt));
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      for (let c = 0; c < 3; c++) {
        const idx = ix + c;
        const disp = posAttr.array[idx] - this.rest[idx];
        const acc = -k * disp;
        this.vel[idx] = (this.vel[idx] + acc * dt) * damp;
        posAttr.array[idx] += this.vel[idx] * dt;
        if (Math.abs(disp) > 0.002 || Math.abs(this.vel[idx]) > 0.002) moved = true;
      }
    }
    if (moved) posAttr.needsUpdate = true;
  }
}

function createPitchMarkingsTexture(pitchConfig) {
  const width = 2048;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  const totalL = pitchConfig.length + pitchConfig.boundaryPadding * 2;
  const totalW = pitchConfig.width + pitchConfig.boundaryPadding * 2;
  const padX = (pitchConfig.boundaryPadding / totalL) * width;
  const padY = (pitchConfig.boundaryPadding / totalW) * height;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const scaleX = innerW / pitchConfig.length;
  const scaleY = innerH / pitchConfig.width;

  // Soft natural mowed lawn variation (subtle enough that tiling never shows!)
  const stripeCount = 18;
  const stripeW = innerW / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(220, 255, 200, 0.055)' : 'rgba(6, 22, 12, 0.06)';
    ctx.fillRect(padX + i * stripeW, padY, stripeW + 1, innerH);
  }
  // Subtle organic wear around goalmouths & center circle for realism
  [
    [padX + 26, height / 2, 110],
    [width - padX - 26, height / 2, 110],
    [width / 2, height / 2, 130],
  ].forEach(([cx, cy, r]) => {
    const grd = ctx.createRadialGradient(cx, cy, 8, cx, cy, r);
    grd.addColorStop(0, 'rgba(64, 58, 34, 0.075)');
    grd.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  });

  // Crisp realistic chalk-white lines slightly weathered
  ctx.strokeStyle = 'rgba(248, 250, 246, 0.94)';
  ctx.fillStyle = 'rgba(248, 250, 246, 0.94)';
  ctx.lineWidth = 5.6;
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
  ctx.arc(width / 2, height / 2, 8, 0, Math.PI * 2);
  ctx.fill();

  const penD = pitchConfig.penaltyBoxDepth * scaleX;
  const penW = pitchConfig.penaltyBoxWidth * scaleY;
  const gAreaD = pitchConfig.goalAreaDepth * scaleX;
  const gAreaW = pitchConfig.goalAreaWidth * scaleY;
  const spotDist = pitchConfig.penaltySpotDist * scaleX;
  const arcR = pitchConfig.centerCircleRadius * scaleX;

  // Left box
  ctx.strokeRect(padX, height / 2 - penW / 2, penD, penW);
  ctx.strokeRect(padX, height / 2 - gAreaW / 2, gAreaD, gAreaW);
  ctx.beginPath();
  ctx.arc(padX + spotDist, height / 2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(padX + spotDist, height / 2, arcR, -0.7, 0.7);
  ctx.stroke();

  // Right box
  ctx.strokeRect(width - padX - penD, height / 2 - penW / 2, penD, penW);
  ctx.strokeRect(width - padX - gAreaD, height / 2 - gAreaW / 2, gAreaD, gAreaW);
  ctx.beginPath();
  ctx.arc(width - padX - spotDist, height / 2, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(width - padX - spotDist, height / 2, arcR, Math.PI - 0.7, Math.PI + 0.7);
  ctx.stroke();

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

export function buildStadium(scene, config, teamsConfig, renderer, options = {}) {
  const pitch = config.pitch;
  const halfL = pitch.length / 2;
  const halfW = pitch.width / 2;
  const lowGraphics = !!options.lowGraphics;

  const stadiumGroup = new THREE.Group();
  const netPanels = [];
  const cornerFlags = [];
  const adTextures = [];
  const goalPostSegments = [];
  const wallRipples = [];

  const texLoader = new THREE.TextureLoader();

  // 1. PHOTOREALISTIC STARRY NIGHT SKY DOME (Nano Banana Clouds + Procedural Pinpoint Stars + Crescent Moon!)
  const skyTex = texLoader.load(assetPath('/textures/sky_fc_night.jpg'));
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyGeo = new THREE.SphereGeometry(780, 48, 32);
  const skyMat = createStarrySkyMaterial(skyTex);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.rotation.y = Math.PI * 0.55;
  stadiumGroup.add(skyMesh);

  // Subtle natural shaded crescent/textured Moon high above horizon
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(11, 24, 18),
    createMoonMaterial()
  );
  moonMesh.position.set(-290, 315, -430);
  stadiumGroup.add(moonMesh);

  // Subtle PMREM environment lighting matching starry night stadium!
  if (renderer && !scene.environment) {
    try {
      const envScene = new THREE.Scene();
      const envSky = new THREE.Mesh(new THREE.SphereGeometry(40, 16, 12), new THREE.MeshBasicMaterial({ color: '#0c1c30', side: THREE.BackSide }));
      envScene.add(envSky);
      const envLampA = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), new THREE.MeshBasicMaterial({ color: '#e6f4ff' }));
      envLampA.position.set(18, 16, 16);
      envScene.add(envLampA);
      const envLampB = new THREE.Mesh(new THREE.SphereGeometry(4, 10, 8), new THREE.MeshBasicMaterial({ color: '#8bd8ff' }));
      envLampB.position.set(-18, 14, -14);
      envScene.add(envLampB);
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(envScene, 0.06).texture;
      scene.environmentIntensity = 0.65;
      pmrem.dispose();
    } catch {
      // Ignore
    }
  }

  // Deep starry-night atmospheric stadium fog
  scene.fog = new THREE.FogExp2('#071220', 0.00145);

  // Load Nano Banana PBR concrete facade + normal map!
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() || 16;
  const facadeTex = texLoader.load(assetPath('/textures/concrete_facade.jpg'));
  facadeTex.colorSpace = THREE.SRGBColorSpace;
  facadeTex.wrapS = THREE.RepeatWrapping;
  facadeTex.wrapT = THREE.RepeatWrapping;
  facadeTex.repeat.set(6, 2);
  facadeTex.anisotropy = Math.min(12, maxAniso);

  const facadeNormal = texLoader.load(assetPath('/textures/concrete_pbr_normal.jpg'));
  facadeNormal.wrapS = THREE.RepeatWrapping;
  facadeNormal.wrapT = THREE.RepeatWrapping;
  facadeNormal.repeat.set(6, 2);
  facadeNormal.anisotropy = Math.min(12, maxAniso);

  const concreteMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    normalMap: facadeNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: '#94a3b8',
    roughness: 0.76,
    metalness: 0.16,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    normalMap: facadeNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: '#334155',
    roughness: 0.68,
    metalness: 0.28,
  });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#16202e', roughness: 0.3, metalness: 0.88 });
  const whiteSteelMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.26, metalness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.45 });
  const voltGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.5, 2.4) });

  // Outer ground plaza
  const outerGround = new THREE.Mesh(
    new THREE.CircleGeometry(780, 48),
    new THREE.MeshStandardMaterial({ color: '#2b472b', roughness: 0.98 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.25;
  outerGround.receiveShadow = true;
  stadiumGroup.add(outerGround);

  const apronW = pitch.length + pitch.boundaryPadding * 2 + 54;
  const apronD = pitch.width + pitch.boundaryPadding * 2 + 54;
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronW, apronD), darkConcreteMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.06;
  apron.receiveShadow = true;
  stadiumGroup.add(apron);

  // Distant atmospheric city skyline
  const bPalette = ['#64748b', '#94a3b8', '#475569', '#7c8b9c'];
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2 + Math.random() * 0.1;
    const dist = 360 + Math.random() * 145;
    const bh = 42 + Math.random() * 115;
    const bw = 22 + Math.random() * 28;
    const bd = 22 + Math.random() * 28;
    const bMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, bd),
      new THREE.MeshStandardMaterial({ color: bPalette[i % bPalette.length], roughness: 0.72, metalness: 0.2 })
    );
    bMesh.position.set(Math.cos(a) * dist, bh / 2 - 2, Math.sin(a) * dist);
    bMesh.rotation.y = Math.random() * Math.PI;
    stadiumGroup.add(bMesh);
  }

  // 2. FULL PBR GRASS TURF (Nano Banana Albedo + Normal + Roughness) + 3D SHORT BLADES!
  const grassAlbedo = texLoader.load(assetPath('/textures/grass_pbr_albedo.jpg'));
  grassAlbedo.colorSpace = THREE.SRGBColorSpace;
  grassAlbedo.wrapS = THREE.RepeatWrapping;
  grassAlbedo.wrapT = THREE.RepeatWrapping;
  grassAlbedo.repeat.set(22, 14);
  grassAlbedo.anisotropy = maxAniso;

  const grassNormal = texLoader.load(assetPath('/textures/grass_pbr_normal.jpg'));
  grassNormal.wrapS = THREE.RepeatWrapping;
  grassNormal.wrapT = THREE.RepeatWrapping;
  grassNormal.repeat.set(22, 14);
  grassNormal.anisotropy = maxAniso;

  // Seamless tiling with low repeat variance so mowing lines look organic
  const grassRoughness = texLoader.load(assetPath('/textures/grass_pbr_roughness.jpg'));
  grassRoughness.wrapS = THREE.RepeatWrapping;
  grassRoughness.wrapT = THREE.RepeatWrapping;
  grassRoughness.repeat.set(16, 10);
  grassRoughness.anisotropy = maxAniso;

  const pitchW = pitch.length + pitch.boundaryPadding * 2;
  const pitchD = pitch.width + pitch.boundaryPadding * 2;

  const apronTurf = new THREE.Mesh(
    new THREE.PlaneGeometry(pitchW + 18, pitchD + 18),
    new THREE.MeshStandardMaterial({ color: '#143820', normalMap: grassNormal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.94 })
  );
  apronTurf.rotation.x = -Math.PI / 2;
  apronTurf.position.y = -0.025;
  apronTurf.receiveShadow = true;
  stadiumGroup.add(apronTurf);

  const pitchMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(pitchW, pitchD),
    new THREE.MeshStandardMaterial({
      map: grassAlbedo,
      normalMap: grassNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: grassRoughness,
      roughness: 0.78,
      metalness: 0.06,
      color: '#d4eed9',
    })
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.receiveShadow = true;
  stadiumGroup.add(pitchMesh);

  // LIGHT-ONLY PLANAR REFLECTIONS (Strict luminance threshold: reflects ONLY bright stadium lights & LED halos, ZERO mirror/glass player or sky reflections!)
  const wetReflector = new Reflector(new THREE.PlaneGeometry(pitchW + 46, pitchD + 46), {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    color: 0xffffff,
    shader: {
      name: 'LightOnlyPlanarReflector',
      uniforms: {
        color: { value: new THREE.Color(0xffffff) },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        uHalfPitch: { value: new THREE.Vector2(halfL, halfW) },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform vec2 uHalfPitch;
        varying vec4 vUv;
        varying vec3 vWorldPos;
        void main() {
          vec2 projUv = vUv.xy / max(0.0001, vUv.w);
          vec2 o1 = vec2(0.005, 0.005);
          vec2 o2 = vec2(0.011, 0.011);
          // Wide soft 9-tap blur so floodlight & LED reflections bloom softly across turf micro-texture
          vec3 refl = (
            texture2D(tDiffuse, projUv).rgb * 0.24 +
            texture2D(tDiffuse, projUv + vec2(o1.x, 0.0)).rgb * 0.12 +
            texture2D(tDiffuse, projUv - vec2(o1.x, 0.0)).rgb * 0.12 +
            texture2D(tDiffuse, projUv + vec2(0.0, o1.y)).rgb * 0.12 +
            texture2D(tDiffuse, projUv - vec2(0.0, o1.y)).rgb * 0.12 +
            texture2D(tDiffuse, projUv + vec2(o2.x, o2.y)).rgb * 0.07 +
            texture2D(tDiffuse, projUv + vec2(-o2.x, o2.y)).rgb * 0.07 +
            texture2D(tDiffuse, projUv + vec2(o2.x, -o2.y)).rgb * 0.07 +
            texture2D(tDiffuse, projUv + vec2(-o2.x, -o2.y)).rgb * 0.07
          ) * color;

          // STRICT LIGHT-ONLY THRESHOLD: anything darker than floodlight bulbs / glowing LEDs contributes 0!
          float lum = dot(refl, vec3(0.2126, 0.7152, 0.0722));
          float lightOnly = smoothstep(0.66, 1.38, lum);
          if (lightOnly < 0.005) discard;
          vec3 lightSpec = max(refl - vec3(0.45), vec3(0.0)) * lightOnly;

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - clamp(abs(V.y), 0.0, 1.0), 1.9);
          float outX = smoothstep(uHalfPitch.x - 0.5, uHalfPitch.x + 2.5, abs(vWorldPos.x));
          float outZ = smoothstep(uHalfPitch.y - 0.5, uHalfPitch.y + 2.5, abs(vWorldPos.z));
          float onApron = max(outX, outZ);

          float specWeight = mix(0.07 + 0.14 * fresnel, 0.16 + 0.24 * fresnel, onApron);
          gl_FragColor = vec4(lightSpec * specWeight, 1.0);
        }
      `,
    },
  });
  wetReflector.rotation.x = -Math.PI / 2;
  wetReflector.position.y = 0.006;
  wetReflector.material.transparent = true;
  wetReflector.material.depthWrite = false;
  wetReflector.material.blending = THREE.AdditiveBlending;
  wetReflector.visible = !lowGraphics;
  stadiumGroup.add(wetReflector);

  // 3D grass blades removed per user request — relying on crisp Nano Banana PBR grass maps!

  // Crisp chalk markings overlay plane (zero texture stretch!)
  const markingsTex = createPitchMarkingsTexture(pitch);
  const markingsPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(pitchW, pitchD),
    new THREE.MeshStandardMaterial({
      map: markingsTex,
      transparent: true,
      roughness: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  markingsPlane.rotation.x = -Math.PI / 2;
  markingsPlane.position.y = 0.012;
  markingsPlane.receiveShadow = true;
  stadiumGroup.add(markingsPlane);

  // Invisible wall impact ripples
  const rippleGeo = new THREE.RingGeometry(0.35, 0.65, 28);
  for (let i = 0; i < 8; i++) {
    const rMesh = new THREE.Mesh(
      rippleGeo,
      new THREE.MeshBasicMaterial({
        color: '#d9f94e',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    rMesh.visible = false;
    stadiumGroup.add(rMesh);
    wallRipples.push({ mesh: rMesh, life: 0, maxLife: 0.42 });
  }

  // 3. PRO GOALS WITH DEFORMABLE DIAMOND NETS
  const postMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.2, metalness: 0.6 });
  const netTex = createNetTexture();
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const buildGoal = (side) => {
    const goalGroup = new THREE.Group();
    const gx = side * halfL;
    const gw = pitch.goalWidth;
    const gh = pitch.goalHeight;
    const gd = pitch.goalDepth;
    const pr = pitch.postRadius;

    [-gw / 2, gw / 2].forEach((zOff) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, gh, 16), postMat);
      post.position.set(gx, gh / 2, zOff);
      post.castShadow = true;
      goalGroup.add(post);

      goalPostSegments.push({ a: new THREE.Vector3(gx, 0, zOff), b: new THREE.Vector3(gx, gh, zOff), r: pr });

      const baseSide = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.6, pr * 0.6, gd, 10), postMat);
      baseSide.rotation.z = Math.PI / 2;
      baseSide.position.set(gx + side * (gd / 2), pr * 0.6, zOff);
      goalGroup.add(baseSide);

      const topSupport = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.6, pr * 0.6, gd * 0.9, 10), postMat);
      topSupport.rotation.z = Math.PI / 2;
      topSupport.position.set(gx + side * (gd * 0.45), gh - 0.04, zOff);
      goalGroup.add(topSupport);

      const rearPole = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.54, pr * 0.54, gh, 10), postMat);
      rearPole.position.set(gx + side * gd, gh / 2, zOff);
      goalGroup.add(rearPole);
    });

    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, gw + pr * 2, 16), postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(gx, gh, 0);
    crossbar.castShadow = true;
    goalGroup.add(crossbar);
    goalPostSegments.push({ a: new THREE.Vector3(gx, gh, -gw / 2), b: new THREE.Vector3(gx, gh, gw / 2), r: pr });

    const rearBar = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.6, pr * 0.6, gw, 10), postMat);
    rearBar.rotation.x = Math.PI / 2;
    rearBar.position.set(gx + side * gd, pr * 0.6, 0);
    goalGroup.add(rearBar);

    const rearTopBar = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.6, pr * 0.6, gw, 10), postMat);
    rearTopBar.rotation.x = Math.PI / 2;
    rearTopBar.position.set(gx + side * gd, gh - 0.04, 0);
    goalGroup.add(rearTopBar);

    const backGeo = new THREE.PlaneGeometry(gw, gh, 16, 8);
    const backNet = new THREE.Mesh(backGeo, netMat);
    backNet.position.set(gx + side * gd, gh / 2, 0);
    backNet.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
    goalGroup.add(backNet);
    netPanels.push(new DeformableNetPanel(backNet, new Float32Array(backGeo.attributes.position.array)));

    const topGeo = new THREE.PlaneGeometry(gd, gw, 6, 14);
    const topNet = new THREE.Mesh(topGeo, netMat);
    topNet.position.set(gx + side * (gd / 2), gh, 0);
    topNet.rotation.x = Math.PI / 2;
    goalGroup.add(topNet);
    netPanels.push(new DeformableNetPanel(topNet, new Float32Array(topGeo.attributes.position.array)));

    [-1, 1].forEach((zDir) => {
      const sideGeo = new THREE.PlaneGeometry(gd, gh, 6, 8);
      const sideNet = new THREE.Mesh(sideGeo, netMat);
      sideNet.position.set(gx + side * (gd / 2), gh / 2, zDir * (gw / 2));
      goalGroup.add(sideNet);
      netPanels.push(new DeformableNetPanel(sideNet, new Float32Array(sideGeo.attributes.position.array)));
    });

    stadiumGroup.add(goalGroup);
  };
  buildGoal(-1);
  buildGoal(1);

  // Corner flags
  const poleMat = new THREE.MeshStandardMaterial({ color: '#d9f94e', roughness: 0.3 });
  const flagMat = new THREE.MeshStandardMaterial({ color: '#f02d47', side: THREE.DoubleSide, roughness: 0.65 });
  [
    [-halfL, -halfW],
    [-halfL, halfW],
    [halfL, -halfW],
    [halfL, halfW],
  ].forEach(([cx, cz]) => {
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), poleMat);
    pole.position.y = 1.2;
    pole.castShadow = true;
    group.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.56, 5, 2), flagMat);
    cloth.position.set(0.48, 2.1, 0);
    group.add(cloth);
    stadiumGroup.add(group);
    cornerFlags.push({ mesh: cloth, rest: new Float32Array(cloth.geometry.attributes.position.array) });
  });

  // 4. NANO BANANA LED PERIMETER BOARDS
  const ledTexBase = texLoader.load(assetPath('/textures/adboard_led.jpg'));
  ledTexBase.colorSpace = THREE.SRGBColorSpace;
  ledTexBase.wrapS = THREE.RepeatWrapping;
  ledTexBase.wrapT = THREE.ClampToEdgeWrapping;
  ledTexBase.anisotropy = 12;

  const boardH = 1.85;
  const boardOffsetX = halfL + pitch.boundaryPadding - 0.8;
  const boardOffsetZ = halfW + pitch.boundaryPadding - 0.8;

  const makeBoard = (w, x, z, rotY, repeatX = 4) => {
    const tex = ledTexBase.clone();
    tex.needsUpdate = true;
    tex.repeat.set(repeatX, 1);
    adTextures.push(tex);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(w, boardH, 0.45),
      [
        steelMat, steelMat, steelMat, steelMat,
        new THREE.MeshStandardMaterial({
          map: tex,
          emissive: '#ffffff',
          emissiveMap: tex,
          emissiveIntensity: 0.42,
          roughness: 0.25,
          metalness: 0.2,
        }),
        steelMat,
      ]
    );
    board.position.set(x, boardH / 2, z);
    board.rotation.y = rotY;
    stadiumGroup.add(board);
  };

  makeBoard(boardOffsetX * 2, 0, -boardOffsetZ, 0, 5);
  makeBoard(boardOffsetX * 2, 0, boardOffsetZ, Math.PI, 5);
  makeBoard(boardOffsetZ * 2, -boardOffsetX, 0, Math.PI / 2, 3);
  makeBoard(boardOffsetZ * 2, boardOffsetX, 0, -Math.PI / 2, 3);

  // 5. EPIC 3-TIER ENCLOSED CHAMPIONSHIP STADIUM + WEMBLEY ARCH!
  const crowdTorsoPositions = [];
  const crowdTorsoColors = [];
  const crowdHeadPositions = [];
  const crowdHeadColors = [];
  const crowdPhases = [];
  const skinPalette = ['#f2c1a0', '#e0a980', '#c98e64', '#9e623f', '#73452c'];

  const buildStand = (x, z, rotY, width, mainColor, accentColor) => {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    group.rotation.y = rotY;

    const lowerRows = 9;
    const upperRows = 8;
    const topRows = 6;
    const rowDepth = 1.85;
    const rowHeight = 1.05;
    const seatMat = new THREE.MeshStandardMaterial({ color: mainColor, roughness: 0.65 });
    const seatDarkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.72 });

    const populateTier = (rows, yOffset, zOffset, spacing, skipRate) => {
      for (let r = 0; r < rows; r++) {
        const h = rowHeight * (r + 1);
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(width, h, rowDepth),
          r % 4 === 1 ? seatDarkMat : seatMat
        );
        step.position.set(0, yOffset + h / 2, zOffset + r * rowDepth);
        step.receiveShadow = true;
        group.add(step);

        const count = Math.floor(width / spacing);
        for (let s = 0; s < count; s++) {
          if (Math.random() < skipRate) continue;
          const lx = -width / 2 + 2 + s * spacing;
          if (Math.abs(lx % 34) < 1.8) continue;
          const local = new THREE.Vector3(lx, yOffset + h, zOffset + r * rowDepth);
          const worldT = local.clone().add(new THREE.Vector3(0, 0.72, 0)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(group.position);
          const worldH = local.clone().add(new THREE.Vector3(0, 1.48, 0)).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(group.position);
          const jacketPalette = [mainColor, mainColor, accentColor, '#e2e8f0', '#1e293b', '#0f172a', '#d9f94e'];
          crowdTorsoPositions.push(worldT);
          crowdTorsoColors.push(new THREE.Color(jacketPalette[Math.floor(Math.random() * jacketPalette.length)]));
          crowdHeadPositions.push(worldH);
          crowdHeadColors.push(new THREE.Color(skinPalette[Math.floor(Math.random() * skinPalette.length)]));
          crowdPhases.push(Math.random() * Math.PI * 2);
        }
      }
    };

    populateTier(lowerRows, 0, 0, 4.2, 0.28);

    // Tier 2 LED halo ring
    const y2 = lowerRows * rowHeight + 1.4;
    const z2 = lowerRows * rowDepth + 2.4;
    const halo1 = new THREE.Mesh(
      new THREE.BoxGeometry(width, 1.15, 0.35),
      new THREE.MeshBasicMaterial({ color: accentColor })
    );
    halo1.position.set(0, y2, z2 - 1.2);
    group.add(halo1);
    const slab1 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 2.8, 3.6), concreteMat);
    slab1.position.set(0, y2 - 0.8, z2 + 0.6);
    group.add(slab1);

    populateTier(upperRows, y2 + 0.6, z2 + 2.0, 5.2, 0.36);

    // Tier 3 VIP skyboxes + illuminated volt ribbon!
    const y3 = y2 + 0.6 + upperRows * rowHeight + 2.0;
    const z3 = z2 + 2.0 + upperRows * rowDepth + 2.6;
    const skybox = new THREE.Mesh(new THREE.BoxGeometry(width, 3.6, 3.8), glassMat);
    skybox.position.set(0, y3 + 0.8, z3 + 0.4);
    group.add(skybox);
    const halo2 = new THREE.Mesh(new THREE.BoxGeometry(width, 0.65, 0.35), voltGlowMat);
    halo2.position.set(0, y3 - 1.1, z3 - 1.2);
    group.add(halo2);

    populateTier(topRows, y3 + 2.4, z3 + 2.4, 6.2, 0.44);

    // Outer architectural stadium facade wall (Nano Banana concrete!)
    const backWallH = y3 + 2.4 + topRows * rowHeight + 4.8;
    const backZ = z3 + 2.4 + topRows * rowDepth + 1.2;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(width + 2, backWallH, 1.8), concreteMat);
    backWall.position.set(0, backWallH / 2, backZ);
    group.add(backWall);

    // Sweeping cantilevered steel roof canopy
    const roofDepth = backZ + 12;
    const roofY = backWallH + 3.8;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 5, 1.1, roofDepth), whiteSteelMat);
    roof.position.set(0, roofY, backZ / 2 - 4.5);
    roof.rotation.x = 0.06;
    roof.castShadow = true;
    group.add(roof);

    // Glowing roof halo light strip (triggers crisp subtle bloom!)
    const roofLamp = new THREE.Mesh(
      new THREE.BoxGeometry(width - 12, 0.35, 1.2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.9, 2.1), toneMapped: false })
    );
    roofLamp.position.set(0, roofY - 0.8, 0.5);
    group.add(roofLamp);

    // Massive diagonal steel roof ribs
    const ribs = 9;
    for (let i = 0; i < ribs; i++) {
      const rx = -width / 2 + (i / (ribs - 1)) * width;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.4, roofDepth - 2), steelMat);
      beam.position.set(rx, roofY - 0.75, backZ / 2 - 4);
      beam.rotation.x = 0.06;
      group.add(beam);

      const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, roofY + 2, 10), steelMat);
      pylon.position.set(rx, (roofY + 2) / 2, backZ + 0.2);
      group.add(pylon);
    }

    stadiumGroup.add(group);
  };

  buildStand(0, -boardOffsetZ - 5.2, Math.PI, pitch.length + 28, '#13429c', '#38bdf8');
  buildStand(0, boardOffsetZ + 5.2, 0, pitch.length + 28, '#8c1726', '#fb7185');
  buildStand(-boardOffsetX - 5.2, 0, -Math.PI / 2, pitch.width + 28, '#1550b8', '#60a5fa');
  buildStand(boardOffsetX + 5.2, 0, Math.PI / 2, pitch.width + 28, '#a61c2e', '#f87171');

  // 6. ICONIC SOARING WEMBLEY-STYLE ILLUMINATED STEEL ARCH OVER THE STADIUM!
  const archSpan = pitch.length + 95;
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-archSpan / 2, 0, -boardOffsetZ - 38),
    new THREE.Vector3(-archSpan * 0.28, 128, -boardOffsetZ * 0.35),
    new THREE.Vector3(0, 162, 0),
    new THREE.Vector3(archSpan * 0.28, 128, boardOffsetZ * 0.35),
    new THREE.Vector3(archSpan / 2, 0, boardOffsetZ + 38),
  ]);
  const archMesh = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 64, 2.6, 12, false), whiteSteelMat);
  stadiumGroup.add(archMesh);

  // Subtle glowing cyan-teal LED spine along the Wembley arch!
  const archGlow = new THREE.Mesh(
    new THREE.TubeGeometry(archCurve, 64, 0.72, 8, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 1.65, 1.65), toneMapped: false })
  );
  archGlow.position.y = -1.6;
  stadiumGroup.add(archGlow);

  // HDR Floodlight Lamps + Atmospheric Shader-Based Volumetric Light Shafts!
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.5, 2.7), toneMapped: false });
  const volBeamMat = createVolumetricBeamMaterial('#b9ddff');
  const volBeams = [];

  const buildFloodlight = (cx, cz) => {
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    group.lookAt(0, 0, 0);

    const pylon = new THREE.Mesh(new THREE.CylinderGeometry(12, 15, 42, 14), darkConcreteMat);
    pylon.position.set(0, 21, -8);
    group.add(pylon);

    const poleH = 82;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.85, poleH, 10), steelMat);
    pole.position.y = poleH / 2;
    pole.rotation.x = 0.06;
    group.add(pole);

    const head = new THREE.Group();
    head.position.set(0, poleH - 1, 2.5);
    head.rotation.x = 0.42;
    head.add(new THREE.Mesh(new THREE.BoxGeometry(18, 9.5, 1.4), steelMat));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        const bulb = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.0), lampGlowMat);
        bulb.position.set(-6.8 + c * 2.7, -2.5 + r * 2.5, 0.78);
        head.add(bulb);
      }
    }

    // Soft Volumetric Spotlight Shaft fading out smoothly from floodlight head into stadium air!
    const beamLen = 84;
    const beamGeo = new THREE.CylinderGeometry(7.0, 26, beamLen, 24, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    const beam = new THREE.Mesh(beamGeo, volBeamMat);
    beam.position.set(0, 0, 1.4);
    beam.rotation.x = -Math.PI / 2 + 0.18;
    beam.visible = !lowGraphics;
    head.add(beam);
    volBeams.push(beam);

    group.add(head);
    stadiumGroup.add(group);
  };

  buildFloodlight(-boardOffsetX - 10, -boardOffsetZ - 10);
  buildFloodlight(boardOffsetX + 10, -boardOffsetZ - 10);
  buildFloodlight(-boardOffsetX - 10, boardOffsetZ + 10);
  buildFloodlight(boardOffsetX + 10, boardOffsetZ + 10);

  // Giant Dual Jumbotrons suspended high above both goals!
  const jumboTex = createJumbotronTexture(teamsConfig.blue.labelEs, teamsConfig.red.labelEs);
  const jumboMat = new THREE.MeshBasicMaterial({ map: jumboTex });
  [-1, 1].forEach((side) => {
    const sg = new THREE.Group();
    sg.position.set(side * (boardOffsetX + 42), 54, 0);
    sg.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
    sg.add(new THREE.Mesh(new THREE.BoxGeometry(38, 15, 2.2), steelMat));
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(35.5, 13.0), jumboMat);
    disp.position.z = 1.18;
    sg.add(disp);
    stadiumGroup.add(sg);
  });

  // Instanced cheering spectators
  const torsoGeo = new THREE.BoxGeometry(0.88, 1.0, 0.56);
  const torsoMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const torsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, crowdTorsoPositions.length);
  torsoMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const headGeo = new THREE.SphereGeometry(0.32, 6, 5);
  const headMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  const headMesh = new THREE.InstancedMesh(headGeo, headMat, crowdHeadPositions.length);
  headMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const dummy = new THREE.Object3D();
  crowdTorsoPositions.forEach((pos, idx) => {
    dummy.position.copy(pos);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 0.92 + Math.random() * 0.2, 1);
    dummy.updateMatrix();
    torsoMesh.setMatrixAt(idx, dummy.matrix);
    torsoMesh.setColorAt(idx, crowdTorsoColors[idx]);

    dummy.position.copy(crowdHeadPositions[idx]);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    headMesh.setMatrixAt(idx, dummy.matrix);
    headMesh.setColorAt(idx, crowdHeadColors[idx]);
  });
  torsoMesh.instanceMatrix.needsUpdate = true;
  if (torsoMesh.instanceColor) torsoMesh.instanceColor.needsUpdate = true;
  headMesh.instanceMatrix.needsUpdate = true;
  if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
  stadiumGroup.add(torsoMesh);
  stadiumGroup.add(headMesh);

  // Team glass dugouts
  [-22, 22].forEach((bx, idx) => {
    const dugout = new THREE.Group();
    dugout.position.set(bx, 0, -boardOffsetZ + 3.2);
    const benchColor = idx === 0 ? '#1677ff' : '#f02d47';
    const base = new THREE.Mesh(new THREE.BoxGeometry(14, 0.7, 2.2), new THREE.MeshStandardMaterial({ color: benchColor }));
    base.position.y = 0.55;
    dugout.add(base);
    const glassBack = new THREE.Mesh(new THREE.BoxGeometry(14.4, 2.8, 0.16), glassMat);
    glassBack.position.set(0, 2.0, -1.0);
    dugout.add(glassBack);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.22, 2.6), whiteSteelMat);
    roof.position.set(0, 3.4, 0);
    dugout.add(roof);
    stadiumGroup.add(dugout);
  });

  // 8. REALISTIC NIGHT-STADIUM DIRECTIONAL LIGHTING + RAZOR-SHARP DYNAMIC SHADOWS!
  const hemiLight = new THREE.HemisphereLight('#4676a8', '#09190e', 0.62);
  stadiumGroup.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#edf5ff', 3.25);
  sunLight.position.set(78, 114, 84);
  sunLight.castShadow = !lowGraphics;
  // Crisp 2048x2048 dynamic shadow map tracking player/ball tightly (high FPS + sharp shadows!)
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 18;
  sunLight.shadow.camera.far = 360;
  const sc = 68;
  sunLight.shadow.camera.left = -sc;
  sunLight.shadow.camera.right = sc;
  sunLight.shadow.camera.top = sc;
  sunLight.shadow.camera.bottom = -sc;
  sunLight.shadow.bias = -0.0002;
  sunLight.shadow.normalBias = 0.032;
  stadiumGroup.add(sunLight);
  stadiumGroup.add(sunLight.target);

  // Cool starry-night & floodlight tower rim separation
  const rimLight = new THREE.DirectionalLight('#38bdf8', 1.2);
  rimLight.position.set(-98, 54, -90);
  stadiumGroup.add(rimLight);

  // Subtle warm-white opposite tower fill light
  const fillLight = new THREE.DirectionalLight('#dbeafe', 0.42);
  fillLight.position.set(-72, 46, 112);
  stadiumGroup.add(fillLight);

  scene.add(stadiumGroup);

  const sunOffset = new THREE.Vector3(74, 110, 80);

  let crowdExcitement = 0;
  let crowdAnimAccum = 0;

  return {
    netPanels,
    goalPostSegments,
    setLowGraphics(low) {
      const isLow = !!low;
      wetReflector.visible = !isLow;
      sunLight.castShadow = !isLow;
      volBeams.forEach((b) => { b.visible = !isLow; });
    },
    dispose() {
      scene.remove(stadiumGroup);
      try { wetReflector.dispose?.(); } catch {}
      stadiumGroup.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m && typeof m.dispose === 'function') m.dispose();
          });
        }
      });
    },
    setCrowdExcitement(val) {
      crowdExcitement = Math.max(crowdExcitement, val);
    },
    applyNetImpulse(worldPos, dir, strength = 1.6) {
      netPanels.forEach((p) => p.applyImpulse(worldPos, dir, strength));
    },
    spawnWallRipple(pos, normal) {
      const slot = wallRipples.find((w) => w.life <= 0) || wallRipples[0];
      slot.life = slot.maxLife;
      slot.mesh.visible = true;
      slot.mesh.position.copy(pos).addScaledVector(normal, 0.12);
      _rippleTarget.copy(slot.mesh.position).add(normal);
      slot.mesh.lookAt(_rippleTarget);
      slot.mesh.scale.set(0.6, 0.6, 1);
      slot.mesh.material.opacity = 0.72;
    },
    setShadowFocus(fx, fz) {
      sunLight.target.position.set(fx, 0, fz);
      sunLight.position.set(fx + sunOffset.x, sunOffset.y, fz + sunOffset.z);
    },
    update(dt, time) {
      skyMat.uniforms.uTime.value = time;
      volBeamMat.uniforms.uTime.value = time;
      for (const panel of netPanels) panel.update(dt);

      for (const f of cornerFlags) {
        const attr = f.mesh.geometry.attributes.position;
        for (let i = 0; i < attr.count; i++) {
          const rx = f.rest[i * 3];
          const u = (rx + 0.475) / 0.95;
          attr.setZ(i, Math.sin(time * 5.6 - u * 4.4) * 0.12 * u);
        }
        attr.needsUpdate = true;
      }

      for (const tex of adTextures) {
        tex.offset.x = (tex.offset.x + dt * 0.035) % 1;
      }

      for (const w of wallRipples) {
        if (w.life <= 0) continue;
        w.life -= dt;
        if (w.life <= 0) {
          w.mesh.visible = false;
        } else {
          const t = 1 - w.life / w.maxLife;
          const sc = 0.6 + t * 4.0;
          w.mesh.scale.set(sc, sc, 1);
          w.mesh.material.opacity = (1 - t) * 0.62;
        }
      }

      // FPS optimization: throttle calm crowd updates to ~15Hz (full speed during goal celebrations!)
      crowdExcitement = Math.max(0, crowdExcitement - dt * 0.38);
      crowdAnimAccum += dt;
      if (crowdExcitement > 0.05 || crowdAnimAccum >= 0.066) {
        crowdAnimAccum = 0;
        const bounceAmp = 0.08 + crowdExcitement * 0.7;
        const bounceFreq = 2.4 + crowdExcitement * 8.2;
        for (let i = 0; i < crowdTorsoPositions.length; i++) {
          const tPos = crowdTorsoPositions[i];
          const hPos = crowdHeadPositions[i];
          const phase = crowdPhases[i];
          const jump = Math.abs(Math.sin(time * bounceFreq + phase)) * bounceAmp;

          dummy.position.set(tPos.x, tPos.y + jump, tPos.z);
          dummy.rotation.set(0, 0, Math.sin(time * 3 + phase) * crowdExcitement * 0.14);
          dummy.scale.set(1, 0.94 + Math.sin(phase) * 0.08, 1);
          dummy.updateMatrix();
          torsoMesh.setMatrixAt(i, dummy.matrix);

          dummy.position.set(hPos.x, hPos.y + jump, hPos.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          headMesh.setMatrixAt(i, dummy.matrix);
        }
        torsoMesh.instanceMatrix.needsUpdate = true;
        headMesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
