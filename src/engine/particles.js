import * as THREE from 'three';

export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.confetti = [];

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.maxParticles = 280;
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);

    this.dummy = new THREE.Object3D();
    this.tempColor = new THREE.Color();

    // Ball glowing trail ribbon
    this.trailLength = 26;
    this.trailPositions = new Float32Array(this.trailLength * 2 * 3);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    const indices = [];
    for (let i = 0; i < this.trailLength - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    this.trailGeo.setIndex(indices);
    this.trailMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailHistory = [];
    this.scene.add(this.trailMesh);

    // Sleek EA FC / Pro Tactical Ground Aiming Ribbon + Target Ring (curve / pass / cross)
    this.aimSegments = 28;
    this.aimPositions = new Float32Array(this.aimSegments * 2 * 3);
    this.aimGeo = new THREE.BufferGeometry();
    this.aimGeo.setAttribute('position', new THREE.BufferAttribute(this.aimPositions, 3));
    const aimIndices = [];
    for (let i = 0; i < this.aimSegments - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      aimIndices.push(a, b, c, b, d, c);
    }
    this.aimGeo.setIndex(aimIndices);
    this.aimMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.aimMesh = new THREE.Mesh(this.aimGeo, this.aimMat);
    this.aimMesh.frustumCulled = false;
    this.aimMesh.visible = false;
    this.scene.add(this.aimMesh);

    const ringGeo = new THREE.RingGeometry(0.42, 0.68, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.aimRingMat = new THREE.MeshBasicMaterial({
      color: 0xe879f9,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.aimTargetRing = new THREE.Mesh(ringGeo, this.aimRingMat);
    this.aimTargetRing.visible = false;
    this.scene.add(this.aimTargetRing);
  }

  emit(pos, count = 8, options = {}) {
    const {
      color = 0x5cb85c,
      speed = 6,
      upSpeed = 4.5,
      size = 0.14,
      life = 0.55,
      spread = 1,
      gravity = -18,
      isConfetti = false,
    } = options;

    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.75) * speed * spread;
      const c = Array.isArray(color)
        ? color[Math.floor(Math.random() * color.length)]
        : color;
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 0.35,
        y: pos.y + (Math.random() - 0.5) * 0.25,
        z: pos.z + (Math.random() - 0.5) * 0.35,
        vx: Math.cos(ang) * spd,
        vy: upSpeed * (0.55 + Math.random() * 0.7),
        vz: Math.sin(ang) * spd,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        vrx: (Math.random() - 0.5) * (isConfetti ? 12 : 8),
        vry: (Math.random() - 0.5) * (isConfetti ? 12 : 8),
        size: size * (0.65 + Math.random() * 0.7),
        life: life * (0.75 + Math.random() * 0.5),
        maxLife: life,
        gravity,
        isConfetti,
        color: c,
      });
    }
  }

  emitGoalConfetti(goalX, pitchWidth, teamColors) {
    const colors = [teamColors[0], teamColors[1], '#facc15', '#ffffff', '#38bdf8'];
    [-1, 1].forEach((side) => {
      const origin = new THREE.Vector3(goalX * 0.92, 1.5, side * (pitchWidth * 0.28));
      this.emit(origin, 55, {
        color: colors,
        speed: 14,
        upSpeed: 19,
        size: 0.26,
        life: 2.6,
        spread: 1.1,
        gravity: -7.5,
        isConfetti: true,
      });
    });
  }

  updateTrajectory(mode, startPos, vel, spin, gravity = -24.5, magnusStrength = 0.78, dragCfg = null) {
    if (!mode || !startPos || !vel || (Math.hypot(vel.x, vel.z) < 0.5 && Math.abs(vel.y) < 0.5)) {
      this.aimMesh.visible = false;
      this.aimTargetRing.visible = false;
      return;
    }

    const col =
      mode === 'finesse' ? 0xe879f9
      : mode === 'powerShot' ? 0xfacc15
      : mode === 'cross' ? 0x38bdf8
      : (mode === 'pass' || mode === 'through') ? 0x1ce5b0
      : 0x67e8f9;
    this.aimMat.color.setHex(col);
    this.aimRingMat.color.setHex(col);

    const N = this.aimSegments;
    const isGroundGuide = mode === 'pass' || mode === 'through';
    const dtStep = isGroundGuide ? 0.022 : mode === 'cross' ? 0.036 : 0.026;
    const dragQ = dragCfg?.quad ?? 0.0028;
    const dragL = dragCfg?.lin ?? 0.06;
    const spinD = Math.pow(dragCfg?.spinDrag ?? 0.99, 60 * dtStep);
    const sideScale = magnusStrength * 0.036;
    const rollA = dragCfg?.rollingDecel ?? 6.2;

    let sx = startPos.x;
    let sy = Math.max(0.18, startPos.y);
    let sz = startPos.z;
    let vx = vel.x;
    let vy = vel.y;
    let vz = vel.z;
    let spX = spin?.x || 0;
    let spY = spin?.y || 0;

    const pts = [];
    for (let i = 0; i < N; i++) {
      pts.push({ x: sx, y: isGroundGuide ? 0.08 : Math.max(0.08, Math.min(4.2, sy * 0.48 + 0.08)), z: sz });
      const hs = Math.hypot(vx, vz);
      if (hs > 0.5) {
        vx += -(vz / hs) * spY * hs * sideScale * dtStep;
        vz += (vx / hs) * spY * hs * sideScale * dtStep;
      }
      if (isGroundGuide || sy <= 0.65) {
        if (hs > 0.2) {
          const decel = Math.max(0, 1 - (rollA * dtStep) / hs);
          vx *= decel;
          vz *= decel;
        }
        sy = 0.25;
      } else {
        const df = Math.max(0.5, 1 - (dragQ * hs + dragL) * dtStep);
        vx *= df;
        vz *= df;
        vy += (gravity - spX * hs * sideScale * 0.55) * dtStep;
        sy += vy * dtStep;
        if (sy < 0.25) sy = 0.25;
      }
      spY *= spinD;
      sx += vx * dtStep;
      sz += vz * dtStep;
    }

    const posAttr = this.aimGeo.attributes.position;
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      const next = pts[Math.min(N - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, tz) || 1;
      tx /= tLen;
      tz /= tLen;
      const px = -tz;
      const pz = tx;
      const t = i / (N - 1);
      // Taper cleanly and flair slightly into an arrowhead tip at end
      const halfW = t > 0.88 ? 0.32 * (1 - (t - 0.88) / 0.12) + 0.04 : 0.1 + t * 0.08;
      const idx = i * 6;
      posAttr.array[idx] = p.x + px * halfW;
      posAttr.array[idx + 1] = p.y;
      posAttr.array[idx + 2] = p.z + pz * halfW;
      posAttr.array[idx + 3] = p.x - px * halfW;
      posAttr.array[idx + 4] = p.y;
      posAttr.array[idx + 5] = p.z - pz * halfW;
    }
    posAttr.needsUpdate = true;
    this.aimMesh.visible = true;

    const endPt = pts[N - 1];
    this.aimTargetRing.position.set(endPt.x, 0.09, endPt.z);
    this.aimTargetRing.visible = true;
  }

  updateTrail(ballPos, ballVel, ballSpin, dt) {
    const speed = ballVel.length();
    const spinMag = Math.abs(ballSpin.y);
    const active = speed > 13.5;

    if (active) {
      this.trailHistory.unshift(ballPos.clone());
      if (this.trailHistory.length > this.trailLength) this.trailHistory.pop();
    } else if (this.trailHistory.length > 0) {
      this.trailHistory.pop();
    }

    if (this.trailHistory.length < 2) {
      this.trailMesh.visible = false;
      return;
    }
    this.trailMesh.visible = true;

    // Color trail dynamically by shot speed / curve!
    if (spinMag > 4.5) {
      this.trailMat.color.setHex(0xd946ef); // vivid magenta curve
    } else if (speed > 31) {
      this.trailMat.color.setHex(0xfbbf24); // golden power shot
    } else {
      this.trailMat.color.setHex(0x38bdf8); // cyan drive
    }
    this.trailMat.opacity = Math.min(0.58, (speed - 11) / 36);

    const posAttr = this.trailGeo.attributes.position;
    for (let i = 0; i < this.trailLength; i++) {
      const p = this.trailHistory[Math.min(i, this.trailHistory.length - 1)];
      const t = 1 - i / (this.trailLength - 1);
      const halfW = 0.36 * t;
      const idx = i * 6;
      posAttr.array[idx] = p.x;
      posAttr.array[idx + 1] = p.y + halfW;
      posAttr.array[idx + 2] = p.z;
      posAttr.array[idx + 3] = p.x;
      posAttr.array[idx + 4] = Math.max(0.05, p.y - halfW);
      posAttr.array[idx + 5] = p.z;
    }
    posAttr.needsUpdate = true;
    void dt;
  }

  update(dt) {
    let alive = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      if (p.isConfetti) {
        p.vx *= 0.965;
        p.vz *= 0.965;
        p.vy = Math.max(-4.2, p.vy);
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.35;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;

      const s = p.size * Math.min(1, (p.life / p.maxLife) * 2.2);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, 0);
      this.dummy.scale.set(s, p.isConfetti ? s * 0.2 : s, p.isConfetti ? s * 1.4 : s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(alive, this.dummy.matrix);
      this.tempColor.set(p.color);
      this.mesh.setColorAt(alive, this.tempColor);
      alive++;
    }
    this.mesh.count = alive;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  reset() {
    this.particles = [];
    this.trailHistory = [];
    this.mesh.count = 0;
    this.trailMesh.visible = false;
    this.aimMesh.visible = false;
    this.aimTargetRing.visible = false;
  }
}
