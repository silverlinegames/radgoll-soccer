import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { loadJugadorGLB, createJugadorInstance, applyHeadAccessories } from './glbRig';

const RARITY_COLORS = {
  legendary: { main: '#facc15', glow: '#fef08a', accent: '#f59e0b', bg: '#09070f' },
  epic: { main: '#22d3ee', glow: '#c084fc', accent: '#a855f7', bg: '#070a18' },
  rare: { main: '#38bdf8', glow: '#bae6fd', accent: '#0284c7', bg: '#060c18' },
  common: { main: '#cbd5e1', glow: '#f8fafc', accent: '#64748b', bg: '#060b14' },
};

function createFoilPackTexture(packTitle, colorHex, glowHex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 768;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 512, 768);
  g.addColorStop(0, '#0b1322');
  g.addColorStop(0.38, colorHex);
  g.addColorStop(0.68, '#0f172a');
  g.addColorStop(1, '#050811');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 768);

  // Diagonal holographic foil bands
  ctx.save();
  ctx.translate(256, 384);
  ctx.rotate(-0.38);
  for (let i = -4; i <= 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(-420, i * 68, 840, 28);
  }
  ctx.restore();

  // Outer metallic bevel border
  ctx.strokeStyle = glowHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, 472, 728);

  // Geometric FC diamond emblem
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(256, 170);
  ctx.lineTo(390, 320);
  ctx.lineTo(256, 470);
  ctx.lineTo(122, 320);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText('FC 27', 256, 315);
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillStyle = glowHex;
  ctx.fillText('RAGDOLL SOCCER', 256, 355);

  // Pack name banner at bottom
  ctx.fillStyle = 'rgba(4,8,16,0.78)';
  ctx.fillRect(42, 560, 428, 120);
  ctx.strokeStyle = glowHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 560, 428, 120);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText((packTitle || 'PACK').toUpperCase().slice(0, 18), 256, 628);
  ctx.fillStyle = glowHex;
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText('WALKOUT EDITION', 256, 660);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export class PackOpening3DScene {
  constructor(container, { rarity = 'gold', packName = 'PACK', team = 'red', isKeeper = false, equipped = {} } = {}) {
    this.container = container;
    this.rarity = rarity;
    this.stage = 'sealed';
    this.disposed = false;
    this.time = 0;
    this.stageTime = 0;

    const pal = RARITY_COLORS[rarity] || RARITY_COLORS.rare;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(pal.bg);
    this.scene.fog = new THREE.FogExp2(pal.bg, 0.028);

    this.camera = new THREE.PerspectiveCamera(50, w / h, 0.1, 160);
    this.camera.position.set(0, 2.6, 11.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    container.appendChild(this.renderer.domElement);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.72, 0.55, 0.65);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Dramatic Stadium Tunnel Lights
    this.scene.add(new THREE.HemisphereLight('#dbeafe', '#090d16', 0.9));
    const keyLight = new THREE.DirectionalLight('#ffffff', 2.4);
    keyLight.position.set(4, 9, 8);
    this.scene.add(keyLight);

    const rimA = new THREE.PointLight(pal.main, 35, 38, 1.5);
    rimA.position.set(-5.5, 4.5, -3);
    this.scene.add(rimA);

    const rimB = new THREE.PointLight(pal.glow, 35, 38, 1.5);
    rimB.position.set(5.5, 4.5, -3);
    this.scene.add(rimB);

    // Reflective obsidian arena floor + radial glow ring
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(45, 48),
      new THREE.MeshStandardMaterial({ color: '#08101c', roughness: 0.18, metalness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 2.95, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.main).multiplyScalar(2.4), side: THREE.DoubleSide, toneMapped: false })
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = 0.02;
    this.scene.add(stageRing);
    this.stageRing = stageRing;

    // Sweeping Volumetric 3D Tunnel Laser Cones
    this.beams = [];
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 22, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? pal.main : pal.glow,
          transparent: true,
          opacity: 0.16,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      cone.position.set(side * (4.5 + idx * 2.8), 8.5, -5 - idx * 3.5);
      cone.rotation.z = side * 0.36;
      cone.rotation.x = 0.18;
      this.scene.add(cone);
      this.beams.push({ mesh: cone, baseZ: side * 0.36, phase: i * 1.1 });
    }

    // Tunnel Neon Floor Gates (scroll backward for hyperspeed tunnel motion!)
    this.tunnelGates = [];
    for (let i = 0; i < 8; i++) {
      const gate = new THREE.Mesh(
        new THREE.TorusGeometry(4.8, 0.06, 6, 4),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(i % 2 === 0 ? pal.main : pal.glow).multiplyScalar(2.2),
          transparent: true,
          opacity: 0.65,
          toneMapped: false,
        })
      );
      gate.rotation.z = Math.PI / 4;
      gate.position.set(0, 2.8, -i * 6.5);
      this.scene.add(gate);
      this.tunnelGates.push(gate);
    }

    // 3D Foil Pack Box (Stage: sealed)
    this.packGroup = new THREE.Group();
    this.packGroup.position.set(0, 2.6, 0);
    const packTex = createFoilPackTexture(packName, pal.accent, pal.glow);
    this.packTex = packTex;
    const foilMat = new THREE.MeshStandardMaterial({
      map: packTex,
      roughness: 0.22,
      metalness: 0.72,
      emissive: new THREE.Color(pal.accent),
      emissiveIntensity: 0.18,
    });
    const sideMat = new THREE.MeshStandardMaterial({
      color: pal.main,
      roughness: 0.2,
      metalness: 0.9,
      emissive: new THREE.Color(pal.main),
      emissiveIntensity: 0.35,
    });
    this.packMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 3.45, 0.42),
      [sideMat, sideMat, sideMat, sideMat, foilMat, foilMat]
    );
    this.packGroup.add(this.packMesh);

    // Orbiting Halo Rings around sealed pack
    this.orbitRingA = new THREE.Mesh(
      new THREE.TorusGeometry(2.4, 0.045, 8, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.glow).multiplyScalar(2.6), toneMapped: false })
    );
    this.packGroup.add(this.orbitRingA);

    this.orbitRingB = new THREE.Mesh(
      new THREE.TorusGeometry(2.85, 0.035, 8, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(pal.main).multiplyScalar(2.4), toneMapped: false })
    );
    this.orbitRingB.rotation.x = Math.PI / 3;
    this.packGroup.add(this.orbitRingB);
    this.scene.add(this.packGroup);

    // Expanding Shockwave Ring on Burst
    this.shockwave = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.85, 48),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(pal.glow).multiplyScalar(3.0),
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    this.shockwave.position.set(0, 2.5, 0);
    this.scene.add(this.shockwave);

    // 3D Particle System (180 glowing sparks & confetti)
    const count = 180;
    const pGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(count * 3);
    this.particleData = [];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.5 + Math.random() * 8;
      posArr[i * 3] = Math.cos(a) * r;
      posArr[i * 3 + 1] = Math.random() * 8;
      posArr[i * 3 + 2] = (Math.random() - 0.5) * 16;
      this.particleData.push({
        vx: (Math.random() - 0.5) * 3,
        vy: 1 + Math.random() * 3,
        vz: (Math.random() - 0.5) * 3,
      });
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    this.points = new THREE.Points(
      pGeo,
      new THREE.PointsMaterial({
        color: pal.glow,
        size: 0.16,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.points);

    // Real 3D Walkout Hero (jugador2.glb!) performing SIUUU on stage!
    this.heroGroup = new THREE.Group();
    this.heroGroup.position.set(-1.65, 0, 0.4);
    this.heroGroup.visible = false;
    this.scene.add(this.heroGroup);
    this.heroInst = null;

    loadJugadorGLB()
      .then((data) => {
        if (this.disposed) return;
        const inst = createJugadorInstance(data, team === 'blue' ? 'blue' : 'red', isKeeper);
        inst.bones.leftUpperArm.rotation.order = 'XYZ';
        inst.bones.rightUpperArm.rotation.order = 'XYZ';
        inst.bones.leftForearm.rotation.order = 'XYZ';
        inst.bones.rightForearm.rotation.order = 'XYZ';
        inst.bones.hips.rotation.order = 'YXZ';
        applyHeadAccessories(inst, equipped);
        this.heroInst = inst;
        this.heroGroup.add(inst.mesh);
      })
      .catch(() => {});

    this._onResize = () => {
      if (this.disposed) return;
      const nw = this.container.clientWidth || window.innerWidth;
      const nh = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = nw / nh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(nw, nh);
      this.composer.setSize(nw, nh);
      this.bloomPass.resolution.set(nw, nh);
    };
    window.addEventListener('resize', this._onResize);

    this.lastTime = performance.now();
    this.loop();
  }

  setStage(nextStage) {
    if (this.stage === nextStage) return;
    this.stage = nextStage;
    this.stageTime = 0;

    if (nextStage === 'tunnel') {
      this.packGroup.visible = false;
      this.explodeParticles(1.6);
    }
    if (nextStage === 'walkout') {
      this.heroGroup.visible = true;
      this.explodeParticles(1.2);
    }
    if (nextStage === 'summary') {
      this.packGroup.visible = false;
      this.heroGroup.visible = false;
    }
  }

  explodeParticles(mult = 1) {
    const attr = this.points.geometry.attributes.position;
    for (let i = 0; i < this.particleData.length; i++) {
      attr.setXYZ(i, (Math.random() - 0.5) * 0.6, 2.4 + (Math.random() - 0.5) * 0.6, 0);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI - Math.PI / 2;
      const spd = (6 + Math.random() * 14) * mult;
      this.particleData[i].vx = Math.cos(theta) * Math.cos(phi) * spd;
      this.particleData[i].vy = Math.sin(phi) * spd + 3.5;
      this.particleData[i].vz = Math.sin(theta) * Math.cos(phi) * spd;
    }
    attr.needsUpdate = true;
  }

  animateHeroWalkout(t) {
    if (!this.heroInst) return;
    const { bones, metrics } = this.heroInst;
    const armRest = metrics?.armRestAngle || 0;
    const p = Math.min(1, t / 2.2);
    // Iconic 3D SIUUU Walkout Pose -> wide jump spin -> heroic chest-out power landing!
    if (p < 0.32) {
      const q = p / 0.32;
      const s = Math.sin(q * Math.PI * 4);
      this.heroGroup.position.set(-1.65, Math.abs(s) * 0.14, 4.2 - q * 3.8);
      bones.hips.rotation.set(0.08, 0.25, 0);
      bones.spine.rotation.set(0.18, 0, 0);
      bones.leftThigh.rotation.set(-s * 0.65, 0, 0);
      bones.rightThigh.rotation.set(s * 0.65, 0, 0);
      bones.leftShin.rotation.x = Math.max(0.1, s * 0.7);
      bones.rightShin.rotation.x = Math.max(0.1, -s * 0.7);
      bones.leftUpperArm.rotation.set(s * 0.6, 0, -1.35 + armRest);
      bones.rightUpperArm.rotation.set(-s * 0.6, 0, 1.35 - armRest);
    } else if (p < 0.56) {
      const q = (p - 0.32) / 0.24;
      const hop = Math.sin(q * Math.PI);
      this.heroGroup.position.set(-1.65, hop * 1.4, 0.4);
      bones.hips.rotation.set(-0.1 * hop, 0.25 + q * Math.PI, 0);
      bones.spine.rotation.set(-0.12, 0, 0);
      bones.leftUpperArm.rotation.set(-0.4, 0, -0.4 + armRest);
      bones.rightUpperArm.rotation.set(-0.4, 0, 0.4 - armRest);
      bones.leftThigh.rotation.set(-0.5 * hop, 0, -0.15);
      bones.rightThigh.rotation.set(-0.5 * hop, 0, 0.15);
    } else {
      const q = Math.min(1, (p - 0.56) / 0.25);
      this.heroGroup.position.set(-1.65, 0, 0.4);
      bones.hips.rotation.set(0.12 * q, 0.25 + Math.PI, 0);
      bones.spine.rotation.set(-0.24 * q, 0, 0);
      bones.head.rotation.set(-0.18 * q, 0, 0);
      bones.leftThigh.rotation.set(-0.18, 0, -0.42 * q);
      bones.rightThigh.rotation.set(-0.18, 0, 0.42 * q);
      bones.leftShin.rotation.x = 0.32 * q;
      bones.rightShin.rotation.x = 0.32 * q;
      bones.leftUpperArm.rotation.set(0.68 * q, 0, -0.45 + armRest);
      bones.rightUpperArm.rotation.set(0.68 * q, 0, 0.45 - armRest);
    }
  }

  loop = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.time += dt;
    this.stageTime += dt;

    // Sweep laser cones
    for (const b of this.beams) {
      b.mesh.rotation.z = b.baseZ + Math.sin(this.time * 1.4 + b.phase) * 0.22;
    }

    // Tunnel chevrons zoom smoothly forward in tunnel/teaser stages
    const gateSpeed = this.stage === 'tunnel' ? 28 : this.stage === 'teaser' ? 14 : 4;
    for (const g of this.tunnelGates) {
      g.position.z += dt * gateSpeed;
      if (g.position.z > 8) g.position.z -= 52;
    }

    // Update 3D particles
    const attr = this.points.geometry.attributes.position;
    for (let i = 0; i < this.particleData.length; i++) {
      const pd = this.particleData[i];
      let x = attr.getX(i) + pd.vx * dt;
      let y = attr.getY(i) + pd.vy * dt;
      let z = attr.getZ(i) + pd.vz * dt;
      if (this.stage === 'tunnel' || this.stage === 'walkout') {
        pd.vy -= 6.5 * dt;
        if (y < 0.05) {
          y = 0.05;
          pd.vy = Math.abs(pd.vy) * 0.45;
          pd.vx *= 0.85;
          pd.vz *= 0.85;
        }
      } else if (y > 9) {
        y = 0.2;
      }
      attr.setXYZ(i, x, y, z);
    }
    attr.needsUpdate = true;

    // Stage-specific 3D choreography & dynamic camera motion graphics!
    if (this.stage === 'sealed') {
      const shake = Math.max(0, (this.stageTime - 0.35) * 0.14);
      this.packGroup.position.set(
        Math.sin(this.time * 42) * shake,
        2.55 + Math.sin(this.time * 2.8) * 0.14,
        Math.cos(this.time * 36) * shake
      );
      this.packGroup.rotation.y = Math.sin(this.time * 1.6) * 0.34 + this.stageTime * 0.7;
      this.orbitRingA.rotation.x = this.time * 2.2;
      this.orbitRingA.rotation.y = this.time * 1.8;
      this.orbitRingB.rotation.y = -this.time * 2.6;
      const zoom = Math.max(7.2, 11.4 - this.stageTime * 2.1);
      this.camera.position.set(Math.sin(this.time * 0.7) * 1.2, 2.75, zoom);
      this.camera.lookAt(0, 2.55, 0);
    } else if (this.stage === 'tunnel') {
      // Shockwave expands violently!
      const swScale = 1 + this.stageTime * 18;
      this.shockwave.scale.set(swScale, swScale, 1);
      this.shockwave.material.opacity = Math.max(0, 1 - this.stageTime * 1.4);
      this.camera.position.set(
        Math.sin(this.stageTime * 12) * 0.18,
        2.6,
        10.5 - Math.min(7.5, this.stageTime * 5.8)
      );
      this.camera.lookAt(0, 2.7, -20);
    } else if (this.stage === 'teaser') {
      this.shockwave.material.opacity = 0;
      this.camera.position.set(Math.sin(this.stageTime * 1.1) * 2.4, 2.4, 8.8);
      this.camera.lookAt(0, 2.5, -6);
    } else if (this.stage === 'walkout') {
      this.animateHeroWalkout(this.stageTime);
      const swoop = Math.min(1, this.stageTime / 1.4);
      this.camera.position.set(-0.4 + Math.sin(this.stageTime * 0.75) * 1.4, 2.55 - swoop * 0.2, 8.2 - swoop * 1.6);
      this.camera.lookAt(-0.4, 2.25, 0);
    } else {
      // Summary background orbit
      this.camera.position.set(Math.sin(this.time * 0.35) * 4, 3.4, 11);
      this.camera.lookAt(0, 2.2, 0);
    }

    this.stageRing.rotation.z = this.time * 0.6;
    this.composer.render();
  };

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.packTex?.dispose?.();
    this.scene.traverse((obj) => {
      if (obj.isMesh || obj.isPoints) {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m?.dispose?.());
        else obj.material?.dispose?.();
      }
    });
    this.composer?.dispose?.();
    this.renderer?.dispose?.();
    if (this.renderer?.domElement?.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
