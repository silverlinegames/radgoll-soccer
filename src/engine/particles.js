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

    // Shot trajectory preview arc (when charging kick!)
    this.trajPoints = 28;
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.trajPoints * 3), 3));
    this.trajMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.88,
      depthTest: true,
    });
    this.trajLine = new THREE.Line(trajGeo, this.trajMat);
    this.trajLine.visible = false;
    this.trajLine.frustumCulled = false;
    this.scene.add(this.trajLine);

    // Landing marker ring on pitch during trajectory preview
    const ringGeo = new THREE.RingGeometry(0.45, 0.72, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.trajRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
    );
    this.trajRing.visible = false;
    this.scene.add(this.trajRing);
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

  updateTrajectory(visible, startPos, velocity, spin, gravity, magnusStrength, airDrag, sweetSpot = false, hasCurve = false) {
    if (!visible) {
      this.trajLine.visible = false;
      this.trajRing.visible = false;
      return;
    }
    this.trajLine.visible = true;
    const pos = startPos.clone();
    const vel = velocity.clone();
    const sp = spin.clone();
    const dt = 0.048;
    const attr = this.trajLine.geometry.attributes.position;
    let landed = false;
    let landPos = pos.clone();

    for (let i = 0; i < this.trajPoints; i++) {
      attr.setXYZ(i, pos.x, Math.max(0.08, pos.y), pos.z);
      if (!landed) {
        // Exact match to engine's direction-independent FIFA 22 Magnus aerodynamics!
        const horizSpd = Math.hypot(vel.x, vel.z);
        if (horizSpd > 2.5 && sp.lengthSq() > 0.04) {
          const dirX = vel.x / horizSpd;
          const dirZ = vel.z / horizSpd;
          const sideScale = magnusStrength * 0.036;
          vel.x += -dirZ * sp.y * horizSpd * sideScale * dt;
          vel.z += dirX * sp.y * horizSpd * sideScale * dt;
          if (pos.y > 0.72) {
            vel.y -= sp.x * horizSpd * sideScale * 0.55 * dt;
          }
        }
        vel.y += gravity * dt;
        const preSpd = vel.length();
        const quadDrag = typeof airDrag === 'object' ? (airDrag?.quad ?? 0.0028) : 0.0028;
        const linDrag = typeof airDrag === 'object' ? (airDrag?.lin ?? 0.06) : 0.06;
        const spinDrag = typeof airDrag === 'object' ? (airDrag?.spinDrag ?? 0.99) : 0.99;
        vel.multiplyScalar(Math.max(0.5, 1 - (quadDrag * preSpd + linDrag) * dt));
        sp.multiplyScalar(Math.pow(spinDrag, dt * 60));
        pos.addScaledVector(vel, dt);
        if (pos.y <= 0.64 && i > 1) {
          pos.y = 0.14;
          landed = true;
          landPos.copy(pos);
        }
      }
    }
    attr.needsUpdate = true;

    const color = sweetSpot ? 0x1ce5b0 : hasCurve ? 0xc084fc : 0xffffff;
    this.trajMat.color.setHex(color);
    this.trajRing.material.color.setHex(color);

    if (landed) {
      this.trajRing.visible = true;
      this.trajRing.position.set(landPos.x, 0.09, landPos.z);
    } else {
      this.trajRing.visible = false;
    }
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
    this.trajLine.visible = false;
    this.trajRing.visible = false;
  }
}
