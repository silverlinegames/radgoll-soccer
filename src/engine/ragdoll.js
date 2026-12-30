import * as THREE from 'three';
import { createFaceTextures, createNumberBadgeTexture, createJerseyFrontTexture } from './textures';
import { createJugadorInstance, applyHeadAccessories } from './glbRig';

function makeLimb(radiusTop, radiusBottom, len, mat) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, len, 12);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildHairMesh(style, colorHex) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72, metalness: 0.04 });

  if (style === 'bacon') {
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.415, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      mat
    );
    crown.position.set(0, 0.04, -0.02);
    crown.castShadow = true;
    group.add(crown);
    for (let i = 0; i < 6; i++) {
      const side = (i - 2.5) / 2.5;
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.3, 5, 8), mat);
      lock.position.set(side * 0.3, 0.32 - Math.abs(side) * 0.05, -0.02 - Math.abs(side) * 0.05);
      lock.rotation.set(Math.PI * 0.44, side * -0.25, side * -0.22);
      lock.castShadow = true;
      group.add(lock);
    }
    const backCurve = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), mat);
    backCurve.scale.set(1.0, 0.62, 0.52);
    backCurve.position.set(0, 0.05, -0.21);
    backCurve.castShadow = true;
    group.add(backCurve);
  } else if (style === 'spiky') {
    for (let i = 0; i < 7; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.32, 6), mat);
      const a = (i / 7) * Math.PI * 2;
      cone.position.set(Math.cos(a) * 0.16, 0.38, Math.sin(a) * 0.16 - 0.04);
      cone.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      cone.castShadow = true;
      group.add(cone);
    }
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.36, 6), mat);
    top.position.set(0, 0.44, 0.02);
    group.add(top);
  } else if (style === 'afro') {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.49, 14, 12), mat);
    puff.position.set(0, 0.22, -0.05);
    puff.castShadow = true;
    group.add(puff);
  } else if (style === 'cap') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      mat
    );
    dome.position.set(0, 0.04, 0);
    dome.castShadow = true;
    group.add(dome);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.05, 14, 1, false, -0.9, 1.8), mat);
    visor.position.set(0, 0.09, 0.23);
    visor.rotation.x = 0.08;
    group.add(visor);
  } else if (style === 'headband') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.048, 8, 22), mat);
    band.rotation.x = Math.PI / 2 + 0.12;
    band.position.set(0, 0.16, 0);
    group.add(band);
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.25, 0.07), mat);
    knot.position.set(0.07, 0.11, -0.4);
    knot.rotation.z = 0.3;
    group.add(knot);
  }
  return group;
}

export class RagdollPlayer {
  constructor(options) {
    const {
      id,
      name,
      team,
      teamConfig,
      isHuman = false,
      isKeeper = false,
      number = 10,
      skinColor = '#f2c1a0',
      hairStyle = 'bald',
      hairColor = '#3b2416',
      spawnPos,
      config,
    } = options;

    this.id = id;
    this.name = name;
    this.team = team;
    this.teamConfig = teamConfig;
    this.isHuman = isHuman;
    this.isKeeper = isKeeper;
    this.number = number;
    this.config = config;

    // Physics state
    this.pos = spawnPos.clone();
    this.prevPos = spawnPos.clone();
    this.visualPos = spawnPos.clone();
    this.homePos = spawnPos.clone();
    this.vel = new THREE.Vector3();
    this.yaw = team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
    this.targetYaw = this.yaw;
    this.onGround = true;

    // Gameplay state
    this.stamina = config.player.sprintMax;
    this.isSprinting = false;
    this.wasSprinting = false;
    this.explosiveTimer = 0;
    this.explosiveCooldown = 0;
    this.isJockeying = false;
    this.isShielding = false;
    this.isAgileDribble = false;
    this.isGkSpread = false;
    this.isGkCovering = false;
    this.isSliding = false;
    this.slideTimer = 0;
    this.slideCooldown = 0;
    this.slideDir = new THREE.Vector3(1, 0, 0);

    this.pokeCooldown = 0;
    this.pokeAnimTimer = 0;

    this.skillCooldown = 0;
    this.skillTimer = 0;
    this.skillDuration = 0.65;
    this.skillType = null;
    this.skillReleasedBall = false;

    this.acrobatTimer = 0;
    this.acrobatDuration = 0.7;
    this.acrobatType = null; // bicycle | scorpion | header
    this.pendingAcrobat = null;
    this.isLobbyHero = false;

    this.kickAnimTimer = 0;
    this.passAnimTimer = 0;
    this.kickCharge = 0;
    this.kickIsLob = false;
    this.kickShotType = 'normal';
    this.passOpts = null;
    this.isCharging = false;
    this.kickCurve = 0;
    this.kickHeightAdjust = 0.45;

    this.passCallTimer = 0;
    this.emoteTimer = 0;
    this.celebType = null; // cel_plop | cel_siu | cel_flip | cel_slide
    this.celebDuration = 2.4;

    // Keeper dive animation
    this.pokeAnimTimer = 0;
    this.acrobatTimer = 0;
    this.acrobatType = null;
    this.diveTimer = 0;
    this.diveDuration = 0.58;
    this.diveDir = 0;
    this.diveHeight = 0;

    // Ragdoll knockdown + smooth get-up transition!
    this.isRagdoll = false;
    this.ragdollTimer = 0;
    this.getUpTimer = 0;
    this.ragdollSpin = new THREE.Vector3();
    this.ragdollTilt = new THREE.Euler();

    // Secondary spring kinematics & smooth gait blend
    this.stridePhase = Math.random() * Math.PI * 2;
    this.animSpeedRatio = 0;
    this.animSpinY = 0;
    this.headSpringX = 0;
    this.headSpringZ = 0;
    this.headVelX = 0;
    this.headVelZ = 0;
    this.torsoTiltX = 0;
    this.torsoTiltZ = 0;
    this.prevVel = new THREE.Vector3();
    this.blinkTimer = 1.6 + Math.random() * 3.0;
    this.expression = 'normal';

    // AI state
    this.aiDecisionTimer = Math.random() * 0.25;
    this.aiRole = isKeeper ? 'keeper' : 'field';

    // Build SLIM, athletic 3D rig (inspired by Ragdoll Soccer silhouettes!)
    this.root = new THREE.Group();
    this.root.position.copy(this.pos);

    const primaryCol = isKeeper ? teamConfig.keeperPrimary : teamConfig.primary;
    const secondaryCol = isKeeper ? teamConfig.keeperSecondary : teamConfig.secondary;
    const shortsCol = isKeeper ? teamConfig.keeperShorts : teamConfig.shorts;

    const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62 });
    const jerseyMat = new THREE.MeshStandardMaterial({ color: primaryCol, roughness: 0.56 });
    const frontBadgeMat = new THREE.MeshStandardMaterial({
      map: createJerseyFrontTexture(primaryCol, secondaryCol, teamConfig.accent),
      roughness: 0.54,
    });
    const backBadgeMat = new THREE.MeshStandardMaterial({
      map: createNumberBadgeTexture(number, primaryCol, teamConfig.accent),
      roughness: 0.54,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: secondaryCol, roughness: 0.48 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: shortsCol, roughness: 0.58 });
    const sockMat = new THREE.MeshStandardMaterial({ color: teamConfig.socks, roughness: 0.64 });
    const sockTrimMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.58 });
    const cleatMat = new THREE.MeshStandardMaterial({ color: teamConfig.cleats, roughness: 0.28, metalness: 0.3 });
    const accentMat = new THREE.MeshStandardMaterial({ color: teamConfig.cleatAccent, roughness: 0.32 });

    // Hip pivot (center of mass for realistic ragdoll flips)
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.y = 1.44;
    this.root.add(this.bodyPivot);

    // Slim tapered pelvis/shorts
    this.pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.215, 0.28, 12), shortsMat);
    this.pelvis.scale.set(1.18, 1, 0.8);
    this.pelvis.castShadow = true;
    this.bodyPivot.add(this.pelvis);

    // Torso pivot (slender V-taper athletic jersey!)
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.y = 0.14;
    this.bodyPivot.add(this.torsoPivot);

    const torsoMats = [jerseyMat, jerseyMat, jerseyMat, jerseyMat, frontBadgeMat, backBadgeMat];
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.26), torsoMats);
    this.torso.position.y = 0.4;
    this.torso.castShadow = true;
    this.torso.receiveShadow = true;
    this.torsoPivot.add(this.torso);

    // Slightly rounded slim waist cylinder for natural bend
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.165, 0.22, 10), jerseyMat);
    waist.scale.set(1.15, 1, 0.76);
    waist.position.y = 0.04;
    this.torsoPivot.add(waist);

    // Sleek shoulder rounding
    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.34, 6, 10), jerseyMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.y = 0.73;
    shoulders.castShadow = true;
    this.torsoPivot.add(shoulders);

    // Athletic V-neck collar trim
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.155, 0.08, 12), trimMat);
    collar.position.y = 0.82;
    this.torsoPivot.add(collar);

    // Slim neck + crisp expressive cartoon head
    this.headPivot = new THREE.Group();
    this.headPivot.position.y = 0.86;
    this.torsoPivot.add(this.headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 0.19, 10), skinMat);
    neck.position.y = 0.09;
    this.headPivot.add(neck);

    this.faceTextures = createFaceTextures(skinColor);
    const headBase = new THREE.Mesh(new THREE.SphereGeometry(0.4, 22, 18), skinMat);
    headBase.position.y = 0.48;
    headBase.scale.set(1.03, 0.99, 0.95);
    headBase.castShadow = true;
    this.headPivot.add(headBase);

    const faceGeo = new THREE.SphereGeometry(0.408, 18, 14, -Math.PI * 0.34, Math.PI * 0.68, Math.PI * 0.2, Math.PI * 0.58);
    this.faceMat = new THREE.MeshStandardMaterial({
      map: this.faceTextures.normal,
      roughness: 0.58,
    });
    const facePatch = new THREE.Mesh(faceGeo, this.faceMat);
    facePatch.rotation.y = Math.PI / 2;
    facePatch.position.y = 0.48;
    facePatch.scale.set(1.03, 0.99, 0.95);
    this.headPivot.add(facePatch);

    const hair = buildHairMesh(hairStyle, hairColor);
    hair.position.y = 0.48;
    this.headPivot.add(hair);

    // Slender, agile arms
    const buildArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.295, 0.72, 0);

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.086, 0.072, 0.25, 10), jerseyMat);
      sleeve.position.y = -0.1;
      sleeve.castShadow = true;
      shoulder.add(sleeve);

      const upper = makeLimb(0.058, 0.05, 0.42, skinMat);
      upper.position.y = -0.28;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.y = -0.49;
      shoulder.add(elbow);

      const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skinMat);
      elbow.add(elbowJoint);

      const lower = makeLimb(0.048, 0.04, 0.41, skinMat);
      lower.position.y = -0.2;
      elbow.add(lower);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), isKeeper ? accentMat : skinMat);
      hand.scale.set(0.85, 1.05, 0.7);
      hand.position.y = -0.43;
      elbow.add(hand);

      this.torsoPivot.add(shoulder);
      return { shoulder, elbow };
    };

    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);

    // Long slender athletic legs!
    const buildLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.135, -0.08, 0);

      const shortLeg = makeLimb(0.105, 0.088, 0.36, shortsMat);
      shortLeg.position.y = -0.17;
      hip.add(shortLeg);

      const thigh = makeLimb(0.074, 0.062, 0.44, skinMat);
      thigh.position.y = -0.42;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.y = -0.64;
      hip.add(knee);

      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.064, 8, 8), skinMat);
      knee.add(kneeJoint);

      const sock = makeLimb(0.068, 0.054, 0.62, sockMat);
      sock.position.y = -0.31;
      knee.add(sock);

      // White cuff stripe at top of sock
      const cuff = makeLimb(0.071, 0.069, 0.06, sockTrimMat);
      cuff.position.y = -0.07;
      knee.add(cuff);

      // Sleek modern football boot
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.105, 0.36), cleatMat);
      shoe.position.set(0, -0.65, 0.09);
      shoe.castShadow = true;
      knee.add(shoe);

      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), cleatMat);
      toe.scale.set(1, 0.68, 1.3);
      toe.position.set(0, -0.66, 0.25);
      knee.add(toe);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.152, 0.038, 0.18), accentMat);
      stripe.position.set(0, -0.64, 0.12);
      knee.add(stripe);

      this.bodyPivot.add(hip);
      return { hip, knee };
    };

    this.leftLeg = buildLeg(-1);
    this.rightLeg = buildLeg(1);

    // Controlled player indicator ring scaled for larger 4.05m GLB players!
    const ringGeo = new THREE.RingGeometry(0.95, 1.22, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: team === 'blue' ? '#38bdf8' : '#fb7185',
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      })
    );
    this.ring.position.y = 0.045;
    this.ring.visible = isHuman;
    this.root.add(this.ring);

    // Contact shadow
    const shadowGeo = new THREE.CircleGeometry(0.95, 22);
    shadowGeo.rotateX(-Math.PI / 2);
    this.contactShadow = new THREE.Mesh(
      shadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x041206, transparent: true, opacity: 0.34, depthWrite: false })
    );
    this.contactShadow.position.y = 0.025;
    this.root.add(this.contactShadow);

    // Optional GLB rigged model (replaces procedural body once loaded from /models/jugador3.glb!)
    this.glbRig = null;
    this.glbPivot = new THREE.Group();
    this.glbPivot.visible = false;
    this.root.add(this.glbPivot);
  }

  attachGlbModel(glbData) {
    if (this.glbRig || !glbData) return;
    const inst = createJugadorInstance(glbData, this.team, this.isKeeper);
    // CRITICAL: XYZ order lets Rz drop arms down from T-pose FIRST,
    // and THEN Rx swings the dropped arm cleanly FORWARD/BACKWARD like a real runner!
    inst.bones.leftUpperArm.rotation.order = 'XYZ';
    inst.bones.rightUpperArm.rotation.order = 'XYZ';
    inst.bones.leftForearm.rotation.order = 'XYZ';
    inst.bones.rightForearm.rotation.order = 'XYZ';
    inst.bones.hips.rotation.order = 'YXZ';
    this.glbRig = inst;
    if (this.pendingAccessories) applyHeadAccessories(inst, this.pendingAccessories);
    this.glbPivot.add(inst.mesh);
    this.glbPivot.visible = true;
    this.bodyPivot.visible = false;
  }

  setAccessories(equipped) {
    this.pendingAccessories = equipped;
    if (this.glbRig) applyHeadAccessories(this.glbRig, equipped);
  }

  setControlled(active) {
    this.isHuman = active;
    this.ring.visible = active;
  }

  getForwardVector(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  getHeadWorldPos(out = new THREE.Vector3()) {
    if (this.glbRig) {
      this.glbRig.bones.head.getWorldPosition(out);
      out.y += 1.48;
      return out;
    }
    this.headPivot.getWorldPosition(out);
    out.y += 1.0;
    return out;
  }

  setExpression(expr) {
    if (this.expression === expr) return;
    this.expression = expr;
    this.faceMat.map = this.faceTextures[expr] || this.faceTextures.normal;
    this.faceMat.needsUpdate = true;
  }

  triggerCelebration(type = 'cel_siu', duration = 2.5) {
    this.celebType = type || 'cel_siu';
    this.celebDuration = duration;
    this.emoteTimer = duration;
    this.setExpression('happy');
  }

  triggerAcrobat(type = 'bicycle', duration = 0.72) {
    this.acrobatType = type;
    this.acrobatDuration = duration;
    this.acrobatTimer = duration;
    this.setExpression('determined');
  }

  triggerDive(dirSign, heightSign = 0) {
    this.diveHeight = heightSign;
    this.diveDuration = heightSign > 0 ? 0.72 : 0.56;
    this.diveTimer = this.diveDuration;
    this.diveDir = dirSign;
    this.setExpression('determined');
  }

  triggerRagdoll(impulseVec, duration = null) {
    if (this.isRagdoll && this.ragdollTimer > 0.32) {
      this.vel.addScaledVector(impulseVec, 0.55);
      this.ragdollSpin.add(new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14));
      return;
    }
    this.isRagdoll = true;
    this.getUpTimer = 0;
    this.isCharging = false;
    this.isSliding = false;
    this.kickCharge = 0;
    this.ragdollTimer = duration ?? this.config.player.ragdollDuration;
    this.vel.add(impulseVec);
    this.vel.y = Math.max(this.vel.y, 4.8 + Math.random() * 2.8);
    this.onGround = false;

    const sideAxis = new THREE.Vector3(impulseVec.z, 0, -impulseVec.x).normalize();
    this.ragdollSpin.set(
      (sideAxis.x || 1) * (8.5 + Math.random() * 6.5),
      (Math.random() - 0.5) * 10,
      (sideAxis.z || 0.5) * (8.5 + Math.random() * 6.5)
    );
    this.ragdollTilt.set((Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.5);
    this.setExpression('ko');
  }

  reset(spawnPos) {
    this.pos.copy(spawnPos);
    this.prevPos.copy(spawnPos);
    this.visualPos.copy(spawnPos);
    this.homePos.copy(spawnPos);
    this.vel.set(0, 0, 0);
    this.yaw = this.team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
    this.targetYaw = this.yaw;
    this.isRagdoll = false;
    this.ragdollTimer = 0;
    this.getUpTimer = 0;
    this.isSliding = false;
    this.slideTimer = 0;
    this.pokeAnimTimer = 0;
    this.acrobatTimer = 0;
    this.acrobatType = null;
    this.diveTimer = 0;
    this.isCharging = false;
    this.isJockeying = false;
    this.isShielding = false;
    this.isAgileDribble = false;
    this.animSpeedRatio = 0;
    this.animSpinY = 0;
    this.kickCharge = 0;
    this.kickAnimTimer = 0;
    this.passAnimTimer = 0;
    this.passCallTimer = 0;
    this.emoteTimer = 0;
    this.celebType = null; // cel_plop | cel_siu | cel_flip | cel_slide
    this.celebDuration = 2.4;
    this.stamina = this.config.player.sprintMax;
    this.bodyPivot.position.set(0, 1.44, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.setExpression('normal');
  }

  updateVisuals(dt, time) {
    const vx = this.visualPos ? this.visualPos.x : this.pos.x;
    const vy = this.visualPos ? this.visualPos.y : this.pos.y;
    const vz = this.visualPos ? this.visualPos.z : this.pos.z;
    this.root.position.set(vx, 0, vz);
    this.root.rotation.y = this.yaw;

    const heightScale = Math.max(0.42, 1 - vy * 0.14);
    this.contactShadow.scale.set(heightScale, 1, heightScale);
    this.contactShadow.material.opacity = Math.max(0.08, 0.34 - vy * 0.06);

    if (this.ring.visible) {
      const pulse = 1 + Math.sin(time * 5.0) * 0.05;
      this.ring.scale.set(pulse, 1, pulse);
    }

    if (this.pokeAnimTimer > 0) this.pokeAnimTimer = Math.max(0, this.pokeAnimTimer - dt);
    if (this.kickAnimTimer > 0) this.kickAnimTimer = Math.max(0, this.kickAnimTimer - dt);
    if (this.passAnimTimer > 0) this.passAnimTimer = Math.max(0, this.passAnimTimer - dt);
    if (this.skillTimer > 0) this.skillTimer = Math.max(0, this.skillTimer - dt);
    if (this.acrobatTimer > 0) this.acrobatTimer = Math.max(0, this.acrobatTimer - dt);
    if (this.emoteTimer > 0) this.emoteTimer = Math.max(0, this.emoteTimer - dt);
    if (this.diveTimer > 0) this.diveTimer = Math.max(0, this.diveTimer - dt);

    // Expressive face states
    if (this.isRagdoll) {
      this.setExpression('ko');
    } else if (this.emoteTimer > 0) {
      this.setExpression('happy');
    } else if (this.isCharging || this.isSliding || this.kickAnimTimer > 0.08 || this.diveTimer > 0) {
      this.setExpression('determined');
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.setExpression('blink');
        if (this.blinkTimer <= -0.13) {
          this.setExpression('normal');
          this.blinkTimer = 2.2 + Math.random() * 3.2;
        }
      } else if (this.expression !== 'normal' && this.expression !== 'blink') {
        this.setExpression('normal');
      }
    }

    // Secondary inertia for head & torso lean
    const accX = (this.vel.x - this.prevVel.x) / Math.max(0.008, dt);
    const accZ = (this.vel.z - this.prevVel.z) / Math.max(0.008, dt);
    this.prevVel.copy(this.vel);

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const localAccFwd = accX * sinY + accZ * cosY;
    const localAccSide = accX * cosY - accZ * sinY;

    const springK = 62;
    const springD = 8.4;
    this.headVelX += (-springK * this.headSpringX - springD * this.headVelX - localAccFwd * 0.009) * dt;
    this.headVelZ += (-springK * this.headSpringZ - springD * this.headVelZ + localAccSide * 0.009) * dt;
    this.headSpringX = THREE.MathUtils.clamp(this.headSpringX + this.headVelX * dt, -0.28, 0.28);
    this.headSpringZ = THREE.MathUtils.clamp(this.headSpringZ + this.headVelZ * dt, -0.26, 0.26);

    // Use GLB SkinnedMesh animations if loaded!
    if (this.glbRig) {
      this.updateGlbAnimations(dt, time, localAccSide);
      return;
    }

    // 1. FULL LIMP RAGDOLL
    if (this.isRagdoll) {
      this.ragdollTimer -= dt;
      this.ragdollTilt.x += this.ragdollSpin.x * dt;
      this.ragdollTilt.y += this.ragdollSpin.y * dt;
      this.ragdollTilt.z += this.ragdollSpin.z * dt;
      this.ragdollSpin.multiplyScalar(Math.pow(0.28, dt));

      const targetH = this.pos.y > 0.22 ? 1.05 + this.pos.y : 0.45;
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, targetH, dt * 14);
      this.bodyPivot.rotation.set(this.ragdollTilt.x, this.ragdollTilt.y, this.ragdollTilt.z);

      const flail = Math.sin(time * 22 + this.id.length);
      this.torsoPivot.rotation.set(flail * 0.24, 0, Math.cos(time * 18) * 0.24);
      this.headPivot.rotation.set(flail * 0.3, Math.sin(time * 14) * 0.22, Math.cos(time * 22) * 0.28);
      this.leftArm.shoulder.rotation.set(-2.1 + flail * 0.85, 0, -0.75 - Math.abs(flail) * 0.45);
      this.rightArm.shoulder.rotation.set(-1.85 - flail * 0.85, 0, 0.75 + Math.abs(flail) * 0.45);
      this.leftArm.elbow.rotation.x = -0.45 - Math.abs(flail) * 0.55;
      this.rightArm.elbow.rotation.x = -0.45 - Math.abs(Math.cos(time * 18)) * 0.55;
      this.leftLeg.hip.rotation.set(flail * 0.8, 0, -0.22);
      this.rightLeg.hip.rotation.set(-flail * 0.8, 0, 0.22);
      this.leftLeg.knee.rotation.x = 0.5 + Math.abs(flail) * 0.65;
      this.rightLeg.knee.rotation.x = 0.5 + Math.abs(Math.cos(time * 17)) * 0.65;

      if (this.ragdollTimer <= 0) {
        this.isRagdoll = false;
        this.getUpTimer = this.config.player.getUpDuration || 0.42;
        this.setExpression('normal');
      }
      return;
    }

    // 2. SMOOTH GET-UP RECOVERY
    if (this.getUpTimer > 0) {
      this.getUpTimer = Math.max(0, this.getUpTimer - dt);
      const t = 1 - this.getUpTimer / (this.config.player.getUpDuration || 0.42);
      const ease = t * t * (3 - 2 * t);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(0.62, 1.44, ease);
      this.bodyPivot.rotation.set(
        THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, dt * 12),
        THREE.MathUtils.lerp(this.bodyPivot.rotation.y, 0, dt * 12),
        THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, dt * 12)
      );
      this.torsoPivot.rotation.set(THREE.MathUtils.lerp(0.85, 0, ease), 0, 0);
      this.leftLeg.hip.rotation.set(THREE.MathUtils.lerp(-0.9, 0, ease), 0, 0);
      this.rightLeg.hip.rotation.set(THREE.MathUtils.lerp(-0.6, 0, ease), 0, 0);
      this.leftLeg.knee.rotation.x = THREE.MathUtils.lerp(1.4, 0.1, ease);
      this.rightLeg.knee.rotation.x = THREE.MathUtils.lerp(1.1, 0.1, ease);
      return;
    }

    // 3. GOALKEEPER DIVE
    if (this.diveTimer > 0) {
      const dur = this.diveDuration || 0.58;
      const d = Math.sin((this.diveTimer / dur) * Math.PI);
      const isHigh = (this.diveHeight || 0) > 0;
      this.bodyPivot.position.y = THREE.MathUtils.lerp(
        this.bodyPivot.position.y,
        (isHigh ? 1.44 + this.pos.y : 0.92 + this.pos.y) + d * (isHigh ? 0.55 : 0.25),
        dt * 16
      );
      this.bodyPivot.rotation.set(0, 0, THREE.MathUtils.lerp(this.bodyPivot.rotation.z, this.diveDir * (isHigh ? 1.15 : 1.4) * d, dt * 16));
      this.leftArm.shoulder.rotation.set(-2.6, 0, -0.35);
      this.rightArm.shoulder.rotation.set(-2.6, 0, 0.35);
      this.leftArm.elbow.rotation.x = -0.25;
      this.rightArm.elbow.rotation.x = -0.25;
      this.leftLeg.hip.rotation.set(0.25, 0, -0.15);
      this.rightLeg.hip.rotation.set(-0.25, 0, 0.15);
      return;
    }

    // 3b. FC 27 GOALKEEPER 1V1 SPREAD / CROUCH ("ACHICAR")
    if (this.isGkSpread) {
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 1.05, dt * 16);
      this.bodyPivot.rotation.set(0.14, 0, 0);
      this.torsoPivot.rotation.set(0.24, 0, 0);
      this.headPivot.rotation.set(-0.2, 0, 0);
      this.leftArm.shoulder.rotation.set(-0.45, 0, -0.92);
      this.rightArm.shoulder.rotation.set(-0.45, 0, 0.92);
      this.leftLeg.hip.rotation.set(-0.55, 0, -0.42);
      this.rightLeg.hip.rotation.set(-0.55, 0, 0.42);
      this.leftLeg.knee.rotation.x = 1.05;
      this.rightLeg.knee.rotation.x = 1.05;
      return;
    }

    // 4. ATHLETIC SLIDE TACKLE
    if (this.isSliding) {
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.5, dt * 16);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -1.26, dt * 16);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0.24, dt * 14);
      this.bodyPivot.rotation.y = THREE.MathUtils.lerp(this.bodyPivot.rotation.y, 0, dt * 12);
      this.torsoPivot.rotation.set(0.32, 0, 0);
      this.headPivot.rotation.set(0.62, 0, 0);
      this.rightLeg.hip.rotation.set(-0.36, 0, 0.05);
      this.rightLeg.knee.rotation.x = 0.06;
      this.leftLeg.hip.rotation.set(0.45, 0, -0.25);
      this.leftLeg.knee.rotation.x = 1.5;
      this.leftArm.shoulder.rotation.set(0.75, 0, -0.82);
      this.rightArm.shoulder.rotation.set(-0.55, 0, 0.96);
      this.leftArm.elbow.rotation.x = -0.7;
      this.rightArm.elbow.rotation.x = -0.8;
      return;
    }

    // 5. ATHLETIC RUN / IDLE / PASS / SHOOT / SKILL ANIMATIONS
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const speedRatio = Math.min(1.25, horizSpeed / this.config.player.sprintSpeed);

    if (horizSpeed > 0.5 && this.onGround) {
      this.stridePhase += dt * (5.6 + speedRatio * 10.6);
    } else if (this.onGround) {
      this.stridePhase += dt * 2.1;
    }

    const s = Math.sin(this.stridePhase);
    const c = Math.cos(this.stridePhase);

    // Subtle stride bounce (athletic running cadence!)
    const bob = this.onGround && horizSpeed > 0.5 ? Math.abs(c) * 0.125 * speedRatio : Math.sin(time * 2.6) * 0.024;
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 1.44 + this.pos.y + bob, dt * 18);

    // Forward sprint lean + curve banking!
    const leanFwd = this.onGround ? speedRatio * 0.29 : 0.12;
    this.torsoTiltX = THREE.MathUtils.lerp(this.torsoTiltX, leanFwd, dt * 12);
    this.torsoTiltZ = THREE.MathUtils.lerp(this.torsoTiltZ, THREE.MathUtils.clamp(-localAccSide * 0.0085, -0.24, 0.24), dt * 9);

    // Roulette 360 spin
    const spinY = this.skillTimer > 0 && this.skillType === 'roulette'
      ? ((0.55 - this.skillTimer) / 0.55) * Math.PI * 2
      : 0;

    // Slight torso twist on shot follow-through!
    let shotTwist = 0;
    if (this.isCharging) shotTwist = -0.32 * this.kickCharge;
    else if (this.kickAnimTimer > 0) shotTwist = 0.44 * Math.sin((this.kickAnimTimer / 0.32) * Math.PI);

    this.bodyPivot.rotation.set(
      THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, dt * 12),
      spinY,
      THREE.MathUtils.lerp(this.bodyPivot.rotation.z, this.torsoTiltZ * 0.45, dt * 10)
    );

    this.torsoPivot.rotation.set(
      this.torsoTiltX + (this.isCharging ? -0.14 * this.kickCharge : this.kickAnimTimer > 0 ? 0.18 : 0),
      s * 0.17 * speedRatio + shotTwist,
      this.torsoTiltZ * 0.65
    );

    this.headPivot.rotation.set(
      this.headSpringX * 0.85 - this.torsoTiltX * 0.52,
      -s * 0.1 * speedRatio - shotTwist * 0.6,
      this.headSpringZ * 0.85
    );

    // Realistic leg biomechanics (drive forward, crisp knee flexion on recovery)
    let lLegX = s * 0.94 * speedRatio;
    let rLegX = -s * 0.94 * speedRatio;
    let lKneeX = Math.max(0.06, -c * 0.95) * speedRatio + 0.06;
    let rKneeX = Math.max(0.06, c * 0.95) * speedRatio + 0.06;

    // Stepover foot weave
    let lHipZ = -0.02;
    let rHipZ = 0.02;
    if (this.skillTimer > 0 && this.skillType === 'stepover') {
      lHipZ = -Math.abs(Math.sin(time * 24)) * 0.28;
      rHipZ = Math.abs(Math.cos(time * 24)) * 0.28;
    }

    if (this.isCharging) {
      // Plant left foot, pull right leg far back!
      rLegX = 0.68 + this.kickCharge * 0.98;
      rKneeX = 0.72 + this.kickCharge * 0.62;
      lLegX = -0.34;
      lKneeX = 0.26;
    } else if (this.kickAnimTimer > 0) {
      // Whip right leg through cleanly!
      const k = this.kickAnimTimer / 0.32;
      rLegX = -1.48 * Math.sin(k * Math.PI);
      rKneeX = 0.14;
      lLegX = 0.28;
      lKneeX = 0.32;
    } else if (this.passAnimTimer > 0) {
      // Smooth inside-foot pass!
      const k = this.passAnimTimer / 0.24;
      rLegX = -0.92 * Math.sin(k * Math.PI);
      rKneeX = 0.22;
      rHipZ = 0.32 * Math.sin(k * Math.PI);
    } else if (this.pokeAnimTimer > 0) {
      rLegX = -1.08;
      rKneeX = 0.08;
    } else if (!this.onGround) {
      lLegX = -0.4;
      lKneeX = 0.82;
      rLegX = 0.32;
      rKneeX = 0.92;
    } else if (horizSpeed < 0.5 && this.isKeeper) {
      // Athletic goalkeeper ready crouch
      lLegX = -0.22;
      rLegX = -0.22;
      lKneeX = 0.42;
      rKneeX = 0.42;
      lHipZ = -0.14;
      rHipZ = 0.14;
    }

    this.leftLeg.hip.rotation.x = THREE.MathUtils.lerp(this.leftLeg.hip.rotation.x, lLegX, dt * 18);
    this.rightLeg.hip.rotation.x = THREE.MathUtils.lerp(this.rightLeg.hip.rotation.x, rLegX, dt * 18);
    this.leftLeg.hip.rotation.z = THREE.MathUtils.lerp(this.leftLeg.hip.rotation.z, lHipZ, dt * 16);
    this.rightLeg.hip.rotation.z = THREE.MathUtils.lerp(this.rightLeg.hip.rotation.z, rHipZ, dt * 16);
    this.leftLeg.knee.rotation.x = THREE.MathUtils.lerp(this.leftLeg.knee.rotation.x, lKneeX, dt * 18);
    this.rightLeg.knee.rotation.x = THREE.MathUtils.lerp(this.rightLeg.knee.rotation.x, rKneeX, dt * 18);

    // Athletic bent-arm running motion!
    let lArmX = -s * 0.92 * speedRatio - 0.1;
    let rArmX = s * 0.92 * speedRatio - 0.1;
    let lArmZ = -0.16 - speedRatio * 0.18;
    let rArmZ = 0.16 + speedRatio * 0.18;
    let lElbowX = -0.42 - speedRatio * 0.82;
    let rElbowX = -0.42 - speedRatio * 0.82;

    if (this.emoteTimer > 0) {
      lArmX = -2.65 + Math.sin(time * 16) * 0.32;
      rArmX = -2.65 - Math.sin(time * 16) * 0.32;
      lArmZ = -0.4;
      rArmZ = 0.4;
      lElbowX = -0.3;
      rElbowX = -0.3;
    } else if (this.isCharging || this.kickAnimTimer > 0) {
      lArmX = -0.78;
      rArmX = 0.42;
      lArmZ = -0.82;
      rArmZ = 0.68;
      lElbowX = -0.58;
      rElbowX = -0.52;
    } else if (this.isKeeper) {
      lArmZ = -0.6;
      rArmZ = 0.6;
      lArmX = -0.55;
      rArmX = -0.55;
      lElbowX = -0.9;
      rElbowX = -0.9;
    } else if (this.passCallTimer > 0) {
      rArmX = -2.68;
      rArmZ = 0.22;
      rElbowX = -0.22;
    }

    this.leftArm.shoulder.rotation.set(
      THREE.MathUtils.lerp(this.leftArm.shoulder.rotation.x, lArmX, dt * 15),
      0,
      THREE.MathUtils.lerp(this.leftArm.shoulder.rotation.z, lArmZ, dt * 15)
    );
    this.rightArm.shoulder.rotation.set(
      THREE.MathUtils.lerp(this.rightArm.shoulder.rotation.x, rArmX, dt * 15),
      0,
      THREE.MathUtils.lerp(this.rightArm.shoulder.rotation.z, rArmZ, dt * 15)
    );
    this.leftArm.elbow.rotation.x = THREE.MathUtils.lerp(this.leftArm.elbow.rotation.x, lElbowX, dt * 14);
    this.rightArm.elbow.rotation.x = THREE.MathUtils.lerp(this.rightArm.elbow.rotation.x, rElbowX, dt * 14);
  }

  updateGlbAnimations(dt, time, localAccSide) {
    const { bones, metrics } = this.glbRig;
    const lerp = THREE.MathUtils.lerp;
    const expLerp = (a, b, rate) => lerp(a, b, 1 - Math.exp(-rate * dt));
    const hipBaseY = metrics.waistY;
    const armRest = metrics.armRestAngle || 0;
    const elbowRest = metrics.elbowRestOffset || 0;
    const lAZ = (tz) => tz + armRest;
    const rAZ = (tz) => tz - armRest;
    const lEY = (ty) => Math.min(0.08, ty + elbowRest);
    const rEY = (ty) => Math.max(-0.08, ty - elbowRest);
    const vy = this.visualPos ? this.visualPos.y : this.pos.y;

    // 0. HERO LOBBY POSE (foot resting cleanly on top of the match ball — matching EA FC menu!)
    if (this.isLobbyHero) {
      const breathe = Math.sin(time * 2.1) * 0.022;
      this.glbPivot.position.y = 0;
      bones.hips.position.y = hipBaseY + breathe * 0.5;
      bones.hips.rotation.set(-0.03, 0.06, -0.03);
      bones.spine.rotation.set(0.03 + breathe, -0.05, 0.02);
      bones.head.rotation.set(-0.04 + breathe * 0.5, Math.sin(time * 0.6) * 0.1, -0.02);
      // Left leg firmly planted on turf
      bones.leftThigh.rotation.set(0.03, 0, -0.06);
      bones.leftShin.rotation.x = 0.06;
      if (bones.leftFoot) bones.leftFoot.rotation.x = -0.03;
      // Right leg lifted cleanly onto the top of the 0.57-radius soccer ball
      bones.rightThigh.rotation.set(-1.55, 0, 0.06);
      bones.rightShin.rotation.x = 0.68;
      if (bones.rightFoot) bones.rightFoot.rotation.x = 0.16;
      // Relaxed confident athletic arms
      bones.leftUpperArm.rotation.set(0.04, 0, lAZ(-1.22 + breathe));
      bones.rightUpperArm.rotation.set(-0.08, 0, rAZ(1.18 - breathe));
      bones.leftForearm.rotation.y = lEY(-0.24);
      bones.rightForearm.rotation.y = rEY(0.32);
      return;
    }

    // 0b. ACROBATIC FINISHES: CHILENA (BICYCLE) / ESCORPIÓN / CABEZAZO!
    if (this.acrobatTimer > 0) {
      const p = Math.min(1, 1 - this.acrobatTimer / (this.acrobatDuration || 0.72));
      const arc = Math.sin(p * Math.PI);
      if (this.acrobatType === 'bicycle') {
        const flip = -2.35 * arc;
        const strike = p > 0.3 && p < 0.72 ? Math.sin(((p - 0.3) / 0.42) * Math.PI) : 0;
        this.glbPivot.position.y = this.pos.y + 0.95 * arc;
        bones.hips.position.y = hipBaseY + 0.35 * arc;
        bones.hips.rotation.set(flip, Math.sin(p * Math.PI) * 0.35, 0.28 * arc);
        bones.spine.rotation.set(-0.32 * arc, 0.25 * strike, 0);
        bones.head.rotation.set(0.45 * arc, 0, 0);
        bones.rightThigh.rotation.set(-1.95 * strike - 0.4 * arc, 0, 0.22);
        bones.rightShin.rotation.x = 0.18 + 0.4 * (1 - strike);
        bones.leftThigh.rotation.set(-0.95 * arc + 0.45 * strike, 0, -0.24);
        bones.leftShin.rotation.x = 1.25 * arc;
        if (bones.leftFoot) bones.leftFoot.rotation.x = 0.4 * arc;
        if (bones.rightFoot) bones.rightFoot.rotation.x = 0.55 * strike;
        bones.leftUpperArm.rotation.set(-0.35, 0, lAZ(-0.45));
        bones.rightUpperArm.rotation.set(0.45, 0, rAZ(0.55));
        bones.leftForearm.rotation.y = lEY(-0.35);
        bones.rightForearm.rotation.y = rEY(0.35);
        return;
      }
      if (this.acrobatType === 'scorpion') {
        const whip = Math.sin(p * Math.PI);
        this.glbPivot.position.y = this.pos.y + 0.88 * whip;
        bones.hips.position.y = hipBaseY + 0.18 * whip;
        bones.hips.rotation.set(1.52 * whip, 0, 0.12 * Math.sin(p * Math.PI * 2));
        bones.spine.rotation.set(-0.72 * whip, 0, 0);
        bones.head.rotation.set(-0.45 * whip, 0, 0);
        bones.leftThigh.rotation.set(1.22 * whip, 0, -0.18);
        bones.rightThigh.rotation.set(1.42 * whip, 0, 0.18);
        bones.leftShin.rotation.x = 1.72 * whip;
        bones.rightShin.rotation.x = 1.85 * whip;
        if (bones.leftFoot) bones.leftFoot.rotation.x = 0.45 * whip;
        if (bones.rightFoot) bones.rightFoot.rotation.x = 0.45 * whip;
        bones.leftUpperArm.rotation.set(-1.1 * whip, 0, lAZ(-0.7));
        bones.rightUpperArm.rotation.set(-1.1 * whip, 0, rAZ(0.7));
        bones.leftForearm.rotation.y = lEY(-0.4);
        bones.rightForearm.rotation.y = rEY(0.4);
        return;
      }
      if (this.acrobatType === 'header') {
        const snap = p < 0.38 ? -p / 0.38 : Math.min(1, (p - 0.38) / 0.25) * 1.45 - 0.35;
        this.glbPivot.position.y = this.pos.y + 0.55 * arc;
        bones.hips.position.y = hipBaseY + 0.12 * arc;
        bones.hips.rotation.set(0.32 * snap, 0, 0);
        bones.spine.rotation.set(0.58 * snap, 0, 0);
        bones.head.rotation.set(0.56 * snap, 0, 0);
        bones.leftThigh.rotation.set(-0.55 * arc, 0, -0.14);
        bones.rightThigh.rotation.set(0.45 * arc, 0, 0.14);
        bones.leftShin.rotation.x = 1.05 * arc;
        bones.rightShin.rotation.x = 1.15 * arc;
        if (bones.leftFoot) bones.leftFoot.rotation.x = 0.35 * arc;
        if (bones.rightFoot) bones.rightFoot.rotation.x = 0.35 * arc;
        bones.leftUpperArm.rotation.set(0.25, 0, lAZ(-0.58));
        bones.rightUpperArm.rotation.set(0.25, 0, rAZ(0.58));
        bones.leftForearm.rotation.y = lEY(-0.6);
        bones.rightForearm.rotation.y = rEY(0.6);
        return;
      }
    }

    // 0c. CHOREOGRAPHED FIFA GOAL CELEBRATIONS (cel_siu | cel_flip | cel_slide | cel_plop)!
    if (this.emoteTimer > 0 && this.celebType) {
      const p = Math.min(1, 1 - this.emoteTimer / (this.celebDuration || 3.4));
      if (this.celebType === 'cel_siu') {
        if (p < 0.28) {
          const s = Math.sin((p / 0.28) * Math.PI * 3.5);
          this.glbPivot.position.y = vy + Math.abs(s) * 0.18;
          bones.hips.position.y = hipBaseY;
          bones.hips.rotation.set(0.08, 0, Math.sin(p * 18) * 0.08);
          bones.spine.rotation.set(0.24, s * 0.15, 0);
          bones.head.rotation.set(-0.15, 0, 0);
          bones.leftThigh.rotation.set(-s * 0.85, 0, 0);
          bones.rightThigh.rotation.set(s * 0.85, 0, 0);
          bones.leftShin.rotation.x = Math.max(0.08, s * 0.9);
          bones.rightShin.rotation.x = Math.max(0.08, -s * 0.9);
          bones.leftUpperArm.rotation.set(-0.7 + s * 0.6, 0, lAZ(-0.95));
          bones.rightUpperArm.rotation.set(-0.7 - s * 0.6, 0, rAZ(0.95));
          bones.leftForearm.rotation.y = lEY(-0.8);
          bones.rightForearm.rotation.y = rEY(0.8);
        } else if (p < 0.5) {
          const q = (p - 0.28) / 0.22;
          const hop = Math.sin(q * Math.PI);
          this.glbPivot.position.y = vy + hop * 2.05;
          bones.hips.position.y = hipBaseY;
          bones.hips.rotation.set(-0.16 * hop, q * Math.PI, 0);
          bones.spine.rotation.set(-0.14, 0, 0);
          bones.leftUpperArm.rotation.set(-0.55, 0, lAZ(-0.35));
          bones.rightUpperArm.rotation.set(-0.55, 0, rAZ(0.35));
          bones.leftForearm.rotation.y = lEY(-0.95);
          bones.rightForearm.rotation.y = rEY(0.95);
          bones.leftThigh.rotation.set(-0.62 * hop, 0, -0.18);
          bones.rightThigh.rotation.set(-0.62 * hop, 0, 0.18);
          bones.leftShin.rotation.x = 0.95 * hop;
          bones.rightShin.rotation.x = 0.95 * hop;
        } else {
          const k = Math.min(1, (p - 0.5) / 0.16);
          const breath = Math.sin((p - 0.5) * 14) * 0.04;
          this.glbPivot.position.y = vy;
          bones.hips.position.y = lerp(hipBaseY, hipBaseY - 0.38, k);
          bones.hips.rotation.set(0.16 * k, Math.PI, 0);
          bones.spine.rotation.set(-0.32 * k + breath, 0, 0);
          bones.head.rotation.set(-0.34 * k, Math.sin(time * 4) * 0.08, 0);
          bones.leftThigh.rotation.set(-0.24, 0, -0.58 * k);
          bones.rightThigh.rotation.set(-0.24, 0, 0.58 * k);
          bones.leftShin.rotation.x = 0.44 * k;
          bones.rightShin.rotation.x = 0.44 * k;
          bones.leftUpperArm.rotation.set(0.78 * k, 0, lAZ(-0.38 + breath));
          bones.rightUpperArm.rotation.set(0.78 * k, 0, rAZ(0.38 - breath));
          bones.leftForearm.rotation.y = lEY(-0.12);
          bones.rightForearm.rotation.y = rEY(0.12);
        }
        return;
      }
      if (this.celebType === 'cel_flip') {
        if (p < 0.2) {
          const s = Math.sin((p / 0.2) * Math.PI * 2);
          this.glbPivot.position.y = vy;
          bones.hips.position.y = hipBaseY - 0.25 * (p / 0.2);
          bones.spine.rotation.set(0.32, 0, 0);
          bones.leftUpperArm.rotation.set(0.6, 0, lAZ(-1.1));
          bones.rightUpperArm.rotation.set(0.6, 0, rAZ(1.1));
          bones.leftThigh.rotation.set(-0.5, 0, 0);
          bones.rightThigh.rotation.set(-0.5 + s * 0.15, 0, 0);
          bones.leftShin.rotation.x = 0.85;
          bones.rightShin.rotation.x = 0.85;
        } else if (p < 0.62) {
          const q = (p - 0.2) / 0.42;
          const arc = Math.sin(q * Math.PI);
          this.glbPivot.position.y = vy + arc * 3.1;
          bones.hips.position.y = hipBaseY;
          bones.hips.rotation.set(-q * Math.PI * 2, 0, 0);
          bones.spine.rotation.set(0.58 * arc, 0, 0);
          bones.leftThigh.rotation.set(-1.55 * arc, 0, -0.18);
          bones.rightThigh.rotation.set(-1.55 * arc, 0, 0.18);
          bones.leftShin.rotation.x = 1.85 * arc;
          bones.rightShin.rotation.x = 1.85 * arc;
          bones.leftUpperArm.rotation.set(-0.6, 0, lAZ(-0.75));
          bones.rightUpperArm.rotation.set(-0.6, 0, rAZ(0.75));
        } else {
          const q = Math.min(1, (p - 0.62) / 0.2);
          const pump = Math.sin((p - 0.62) * 16) * 0.12;
          this.glbPivot.position.y = vy;
          bones.hips.position.y = hipBaseY - 0.12 * (1 - q);
          bones.hips.rotation.set(0, 0, 0);
          bones.spine.rotation.set(-0.22 * q, 0, 0);
          bones.head.rotation.set(-0.24 * q, 0, 0);
          bones.leftUpperArm.rotation.set(-0.35, 0, lAZ(0.85 * q + pump));
          bones.rightUpperArm.rotation.set(-0.35, 0, rAZ(-0.85 * q - pump));
          bones.leftThigh.rotation.set(-0.08, 0, -0.2);
          bones.rightThigh.rotation.set(-0.08, 0, 0.2);
          bones.leftShin.rotation.x = 0.14;
          bones.rightShin.rotation.x = 0.14;
        }
        return;
      }
      if (this.celebType === 'cel_slide') {
        if (p < 0.76) {
          const pump = Math.sin(time * 14) * 0.34;
          this.glbPivot.position.y = lerp(this.glbPivot.position.y, 0, dt * 16);
          bones.hips.position.y = lerp(bones.hips.position.y, 0.82, dt * 14);
          bones.hips.rotation.set(lerp(bones.hips.rotation.x, -0.32, dt * 12), Math.sin(p * 4) * 0.12, 0);
          bones.spine.rotation.set(-0.38, pump * 0.38, 0);
          bones.head.rotation.set(-0.25, Math.sin(time * 5) * 0.16, 0);
          bones.leftThigh.rotation.set(0.36, 0, -0.28);
          bones.rightThigh.rotation.set(0.36, 0, 0.28);
          bones.leftShin.rotation.x = 2.05;
          bones.rightShin.rotation.x = 2.05;
          bones.leftUpperArm.rotation.set(0.42, 0, lAZ(-0.35));
          bones.rightUpperArm.rotation.set(-1.15 + pump, 0, rAZ(0.24));
          bones.rightForearm.rotation.y = rEY(0.85);
        } else {
          const q = (p - 0.76) / 0.24;
          this.glbPivot.position.y = vy + Math.sin(q * Math.PI) * 0.45;
          bones.hips.position.y = lerp(0.82, hipBaseY, q);
          bones.hips.rotation.set(lerp(-0.32, 0, q), 0, 0);
          bones.spine.rotation.set(-0.18, 0, 0);
          bones.leftThigh.rotation.set(0, 0, -0.14);
          bones.rightThigh.rotation.set(0, 0, 0.14);
          bones.leftShin.rotation.x = 0.08;
          bones.rightShin.rotation.x = 0.08;
          bones.leftUpperArm.rotation.set(-0.2, 0, lAZ(-0.75));
          bones.rightUpperArm.rotation.set(-1.55, 0, rAZ(0.35));
        }
        return;
      }
      if (this.celebType === 'cel_plop') {
        const flop = Math.sin(p * Math.PI * 2.5);
        this.glbPivot.position.y = p < 0.42 ? vy + Math.sin((p / 0.42) * Math.PI) * 1.9 : 0;
        bones.hips.position.y = p < 0.42 ? hipBaseY : 0.72;
        bones.hips.rotation.set(p < 0.42 ? flop * 0.9 : -1.48, p * Math.PI * 2.8, flop * 0.38);
        bones.leftUpperArm.rotation.set(-0.6, 0, lAZ(0.85 + flop * 0.45));
        bones.rightUpperArm.rotation.set(-0.6, 0, rAZ(-0.85 - flop * 0.45));
        bones.leftThigh.rotation.set(flop * 0.55, 0, -0.28);
        bones.rightThigh.rotation.set(-flop * 0.55, 0, 0.28);
        return;
      }
    }

    // 1. FULL LIMP RAGDOLL TUMBLE
    if (this.isRagdoll) {
      this.ragdollTimer -= dt;
      this.ragdollTilt.x += this.ragdollSpin.x * dt;
      this.ragdollTilt.y += this.ragdollSpin.y * dt;
      this.ragdollTilt.z += this.ragdollSpin.z * dt;
      this.ragdollSpin.multiplyScalar(Math.pow(0.28, dt));

      const targetH = this.pos.y > 0.2 ? this.pos.y + 0.95 : 0.48;
      this.glbPivot.position.y = lerp(this.glbPivot.position.y, targetH - hipBaseY, dt * 14);
      bones.hips.position.y = hipBaseY;
      bones.hips.rotation.set(this.ragdollTilt.x, this.ragdollTilt.y, this.ragdollTilt.z);

      const flail = Math.sin(time * 22 + this.id.length);
      bones.spine.rotation.set(flail * 0.22, 0, Math.cos(time * 18) * 0.22);
      bones.head.rotation.set(flail * 0.28, Math.sin(time * 14) * 0.2, Math.cos(time * 22) * 0.24);

      bones.leftUpperArm.rotation.set(flail * 0.85, 0, lAZ(-0.35 + flail * 0.55));
      bones.rightUpperArm.rotation.set(-flail * 0.85, 0, rAZ(0.35 - flail * 0.55));
      bones.leftForearm.rotation.set(0, lEY(-0.6 - Math.abs(flail) * 0.5), 0);
      bones.rightForearm.rotation.set(0, rEY(0.6 + Math.abs(flail) * 0.5), 0);

      bones.leftThigh.rotation.set(flail * 0.85, 0, -0.18);
      bones.rightThigh.rotation.set(-flail * 0.85, 0, 0.18);
      bones.leftShin.rotation.set(0.55 + Math.abs(flail) * 0.65, 0, 0);
      bones.rightShin.rotation.set(0.55 + Math.abs(Math.cos(time * 17)) * 0.65, 0, 0);
      if (bones.leftFoot) bones.leftFoot.rotation.x = flail * 0.35;
      if (bones.rightFoot) bones.rightFoot.rotation.x = -flail * 0.35;

      if (this.ragdollTimer <= 0) {
        this.isRagdoll = false;
        this.getUpTimer = this.config.player.getUpDuration || 0.44;
      }
      return;
    }

    // 2. SMOOTH GET-UP RECOVERY
    if (this.getUpTimer > 0) {
      this.getUpTimer = Math.max(0, this.getUpTimer - dt);
      const t = 1 - this.getUpTimer / (this.config.player.getUpDuration || 0.44);
      const ease = t * t * (3 - 2 * t);
      this.glbPivot.position.y = lerp(this.glbPivot.position.y, 0, dt * 14);
      bones.hips.position.y = lerp(0.75, hipBaseY, ease);
      bones.hips.rotation.set(lerp(bones.hips.rotation.x, 0, dt * 12), lerp(bones.hips.rotation.y, 0, dt * 12), lerp(bones.hips.rotation.z, 0, dt * 12));
      bones.spine.rotation.set(lerp(0.72, 0, ease), 0, 0);
      bones.leftUpperArm.rotation.set(-0.35, 0, lAZ(-1.2));
      bones.rightUpperArm.rotation.set(-0.35, 0, rAZ(1.2));
      bones.leftThigh.rotation.set(lerp(-0.85, 0, ease), 0, 0);
      bones.rightThigh.rotation.set(lerp(-0.55, 0, ease), 0, 0);
      bones.leftShin.rotation.set(lerp(1.25, 0.08, ease), 0, 0);
      bones.rightShin.rotation.set(lerp(1.0, 0.08, ease), 0, 0);
      if (bones.leftFoot) bones.leftFoot.rotation.x = 0;
      if (bones.rightFoot) bones.rightFoot.rotation.x = 0;
      return;
    }

    // 3. GOALKEEPER DIVE (pure lateral/diagonal stretch without spinning character!)
    if (this.diveTimer > 0) {
      const dur = this.diveDuration || 0.58;
      const d = Math.sin((this.diveTimer / dur) * Math.PI);
      const isHigh = (this.diveHeight || 0) > 0;
      const isLow = (this.diveHeight || 0) < 0;
      const rollAngle = isHigh ? 1.18 : isLow ? 1.48 : 1.36;
      const sideRoll = this.diveDir * rollAngle * d;
      this.glbPivot.position.y = lerp(this.glbPivot.position.y, vy + (isHigh ? 0.25 * d : 0.08 * d), dt * 18);
      bones.hips.position.y = lerp(bones.hips.position.y, isHigh ? hipBaseY * 1.02 : hipBaseY * 0.66, dt * 18);
      bones.hips.rotation.set(0, 0, lerp(bones.hips.rotation.z, sideRoll, dt * 18));
      bones.spine.rotation.set(-0.08 * d, 0, this.diveDir * 0.18 * d);
      bones.head.rotation.set(-0.14 * d, 0, -this.diveDir * 0.22 * d);
      bones.leftUpperArm.rotation.set(-2.45 * d, 0, lAZ(-0.22 - this.diveDir * 0.2));
      bones.rightUpperArm.rotation.set(-2.45 * d, 0, rAZ(0.22 - this.diveDir * 0.2));
      bones.leftForearm.rotation.set(0, lEY(-0.15), 0);
      bones.rightForearm.rotation.set(0, rEY(0.15), 0);
      bones.leftThigh.rotation.set(0.22 * d, 0, -0.14);
      bones.rightThigh.rotation.set(-0.18 * d, 0, 0.14);
      bones.leftShin.rotation.x = isHigh ? 0.35 * d : 0.22 * d;
      bones.rightShin.rotation.x = isHigh ? 0.28 * d : 0.22 * d;
      if (bones.leftFoot) bones.leftFoot.rotation.x = 0.25 * d;
      if (bones.rightFoot) bones.rightFoot.rotation.x = 0.25 * d;
      return;
    }

    // 3b. FC 27 GOALKEEPER 1V1 SPREAD / CROUCH ("ACHICAR")
    if (this.isGkSpread) {
      this.glbPivot.position.y = lerp(this.glbPivot.position.y, vy, dt * 16);
      bones.hips.position.y = lerp(bones.hips.position.y, hipBaseY - 0.52, dt * 16);
      bones.hips.rotation.set(0.14, 0, 0);
      bones.spine.rotation.set(0.28, 0, 0);
      bones.head.rotation.set(-0.22, 0, 0);
      bones.leftUpperArm.rotation.set(-0.32, 0, lAZ(-0.58));
      bones.rightUpperArm.rotation.set(-0.32, 0, rAZ(0.58));
      bones.leftForearm.rotation.set(0, lEY(-0.25), 0);
      bones.rightForearm.rotation.set(0, rEY(0.25), 0);
      bones.leftThigh.rotation.set(-0.62, 0, -0.52);
      bones.rightThigh.rotation.set(-0.62, 0, 0.52);
      bones.leftShin.rotation.set(1.12, 0, 0);
      bones.rightShin.rotation.set(1.12, 0, 0);
      return;
    }

    // 4. ATHLETIC SLIDE TACKLE
    if (this.isSliding) {
      this.glbPivot.position.y = lerp(this.glbPivot.position.y, 0, dt * 16);
      bones.hips.position.y = lerp(bones.hips.position.y, 0.55, dt * 16);
      bones.hips.rotation.set(lerp(bones.hips.rotation.x, -1.2, dt * 16), 0, lerp(bones.hips.rotation.z, 0.22, dt * 14));
      bones.spine.rotation.set(0.32, 0, 0);
      bones.head.rotation.set(0.55, 0, 0);
      bones.rightThigh.rotation.set(-0.42, 0, 0.04);
      bones.rightShin.rotation.set(0.08, 0, 0);
      bones.leftThigh.rotation.set(0.32, 0, -0.18);
      bones.leftShin.rotation.set(1.38, 0, 0);
      if (bones.rightFoot) bones.rightFoot.rotation.x = 0.4;
      bones.leftUpperArm.rotation.set(0.45, 0, lAZ(-0.78));
      bones.rightUpperArm.rotation.set(-0.45, 0, rAZ(0.85));
      return;
    }

    // 5. NATURAL, FLUID ATHLETIC WALK / JOG / SPRINT / DRIBBLE / KICK / SKILL ANIMATIONS
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    const rawSpeedRatio = Math.min(1.2, horizSpeed / this.config.player.sprintSpeed);
    this.animSpeedRatio = expLerp(this.animSpeedRatio, rawSpeedRatio, 12.0);
    const sr = this.animSpeedRatio;
    const gaitWeight = THREE.MathUtils.clamp((sr - 0.015) / 0.16, 0, 1);
    const isMoving = sr > 0.03;

    if (sr > 0.018 && this.onGround) {
      const cadenceMult = this.isAgileDribble ? 1.24 : 1.0;
      this.stridePhase += dt * (4.4 + sr * 7.6) * cadenceMult;
    }

    const s = Math.sin(this.stridePhase);
    const c = Math.cos(this.stridePhase);
    const c2 = Math.cos(this.stridePhase * 2);
    const breath = Math.sin(time * 2.2 + this.id.length);
    const idleShift = Math.sin(time * 1.35 + this.id.length);

    // Subtle athletic center-of-mass bounce (keeps cleats riding cleanly on turf, never sinking through floor)
    const spreadDip = Math.abs(s) * (0.018 + sr * 0.042);
    const runBob = (-c2 * (0.02 + sr * 0.06) - spreadDip) * gaitWeight;
    const idleBob = breath * 0.018 * (1 - gaitWeight);
    const bob = this.onGround ? runBob + idleBob : 0;

    const leanFwd = this.onGround
      ? (this.explosiveTimer > 0
          ? 0.34
          : this.isAgileDribble
          ? 0.22 + sr * 0.1
          : this.isShielding
          ? 0.24
          : this.isJockeying
          ? 0.18
          : 0.06 + sr * 0.22)
      : 0.1;
    this.torsoTiltX = expLerp(this.torsoTiltX, leanFwd, 12);
    this.torsoTiltZ = expLerp(
      this.torsoTiltZ,
      THREE.MathUtils.clamp(-localAccSide * 0.011 + (1 - gaitWeight) * idleShift * 0.02, -0.26, 0.26),
      11
    );

    // Fluid Skill Move choreographies (Stepover | Roulette | Elastico | Rainbow | Croqueta)
    let targetSpinY = 0;
    let bodySwayZ = 0;
    let crouchY = this.isAgileDribble
      ? -0.12
      : this.isJockeying
      ? -0.14
      : this.isShielding
      ? -0.13
      : lerp(-0.04, -0.04 - sr * 0.05, gaitWeight);
    let extraHopY = 0;
    const skDur = this.skillDuration || 0.65;
    const skProg = this.skillTimer > 0 ? Math.min(1, 1 - this.skillTimer / skDur) : 0;

    if (this.skillTimer > 0) {
      const env = Math.sin(skProg * Math.PI);
      if (this.skillType === 'roulette') {
        const ease = skProg < 0.5 ? 2 * skProg * skProg : 1 - Math.pow(-2 * skProg + 2, 2) / 2;
        targetSpinY = ease * Math.PI * 2;
        crouchY = -0.16 * env;
        bodySwayZ = Math.sin(skProg * Math.PI * 2) * 0.18;
        extraHopY = 0.14 * env;
      } else if (this.skillType === 'stepover') {
        bodySwayZ = Math.sin(skProg * Math.PI * 4) * 0.34 * env;
        crouchY = -0.18 * env;
        extraHopY = Math.abs(Math.sin(skProg * Math.PI * 2)) * 0.1;
      } else if (this.skillType === 'elastico') {
        bodySwayZ = Math.sin(skProg * Math.PI * 2) * 0.38 * env;
        crouchY = -0.16 * env;
        extraHopY = 0.14 * env;
      } else if (this.skillType === 'croqueta') {
        bodySwayZ = Math.sin(skProg * Math.PI) * 0.32;
        crouchY = -0.14 * env;
        extraHopY = 0.09 * env;
      } else if (this.skillType === 'rainbow') {
        crouchY = skProg < 0.4 ? -0.22 * (skProg / 0.4) : 0;
        extraHopY = skProg >= 0.4 ? 0.68 * Math.sin(((skProg - 0.4) / 0.6) * Math.PI) : 0;
      }
    }

    // Smooth spin wrap when exiting roulette
    this.animSpinY = this.skillTimer > 0 && this.skillType === 'roulette'
      ? targetSpinY
      : expLerp(this.animSpinY, 0, 18);

    this.glbPivot.position.y = expLerp(this.glbPivot.position.y, vy + extraHopY, 24);
    bones.hips.position.y = expLerp(bones.hips.position.y, hipBaseY + bob + crouchY, 20);

    let shotTwist = 0;
    if (this.isCharging) {
      shotTwist = this.kickShotType === 'powerShot' ? -0.56 * this.kickCharge : -0.4 * this.kickCharge;
    } else if (this.kickAnimTimer > 0) {
      shotTwist = 0.48 * Math.sin((this.kickAnimTimer / 0.36) * Math.PI);
    } else if (this.passAnimTimer > 0) {
      shotTwist = 0.24 * Math.sin((this.passAnimTimer / 0.24) * Math.PI);
    }

    const moveAmp = THREE.MathUtils.clamp(sr * 1.1, 0, 1) * gaitWeight;
    const hipTwist = s * 0.1 * moveAmp;
    const hipList = s * 0.04 * moveAmp + idleShift * 0.02 * (1 - gaitWeight);

    bones.hips.rotation.set(
      expLerp(
        bones.hips.rotation.x,
        this.kickAnimTimer > 0
          ? -0.1 * Math.sin((this.kickAnimTimer / 0.36) * Math.PI)
          : this.skillType === 'rainbow' && this.skillTimer > 0
          ? 0.2 * Math.sin(skProg * Math.PI)
          : 0,
        16
      ),
      this.animSpinY + hipTwist,
      expLerp(bones.hips.rotation.z, this.torsoTiltZ * 0.42 + bodySwayZ * 0.45 + hipList, 15)
    );
    bones.spine.rotation.set(
      this.torsoTiltX + (this.isCharging ? -0.22 * this.kickCharge : this.kickAnimTimer > 0 ? 0.2 * Math.sin((this.kickAnimTimer / 0.36) * Math.PI) : this.skillTimer > 0 ? 0.14 : breath * 0.018),
      (-s * 0.14 * moveAmp) + shotTwist + bodySwayZ * 0.35,
      this.torsoTiltZ * 0.45 - bodySwayZ * 0.32 - hipList * 0.45
    );
    bones.head.rotation.set(
      this.headSpringX * 0.75 - this.torsoTiltX * 0.48 + breath * 0.012,
      (s * 0.07 * moveAmp + Math.sin(time * 0.9 + this.id.length) * 0.045 * (1 - gaitWeight)) - shotTwist * 0.45,
      this.headSpringZ * 0.75 - bodySwayZ * 0.22
    );

    // CLEAN ANATOMICAL 4-PHASE GAIT (calibrated for jugador3.glb — zero chest/shorts clipping)
    const thighFwdScale = this.isAgileDribble ? 0.28 + sr * 0.36 : 0.3 + sr * 0.48;
    const thighBackScale = this.isAgileDribble ? 0.2 + sr * 0.28 : 0.24 + sr * 0.38;
    const lSwing = -s; // >0 forward leg drive, <0 rear push-off
    const rSwing = s;
    const runLThighX = (lSwing > 0 ? -lSwing * thighFwdScale : -lSwing * thighBackScale) * Math.min(1, 0.35 + sr * 0.85);
    const runRThighX = (rSwing > 0 ? -rSwing * thighFwdScale : -rSwing * thighBackScale) * Math.min(1, 0.35 + sr * 0.85);

    // Balanced athletic standing stance (clean leg separation, zero thigh rub)
    const idleLThighX = -0.08 + idleShift * 0.025;
    const idleRThighX = -0.02 - idleShift * 0.025;
    const idleLShinX = 0.16 - idleShift * 0.03;
    const idleRShinX = 0.14 + idleShift * 0.03;

    const kneeFlex = (swing, cosVal) => {
      const stanceCushion = Math.max(0, cosVal) * (0.14 + sr * 0.12);
      const recoveryFold = Math.max(0, -swing) * (0.34 + sr * 0.56);
      const forwardDrive = Math.max(0, -cosVal) * (0.28 + sr * 0.38);
      return THREE.MathUtils.clamp(0.1 + stanceCushion + recoveryFold + forwardDrive, 0.08, 1.24);
    };

    let lThighX = lerp(idleLThighX, runLThighX, gaitWeight);
    let rThighX = lerp(idleRThighX, runRThighX, gaitWeight);
    let lShinX = lerp(idleLShinX, kneeFlex(lSwing, c), gaitWeight);
    let rShinX = lerp(idleRShinX, kneeFlex(rSwing, -c), gaitWeight);
    let lThighZ = lerp(-0.08, (this.isAgileDribble ? -0.14 - Math.max(0, c) * 0.09 : -0.06), gaitWeight);
    let rThighZ = lerp(0.08, (this.isAgileDribble ? 0.14 + Math.max(0, -c) * 0.09 : 0.06), gaitWeight);

    if (this.isShielding && isMoving) {
      lThighZ = -0.18;
      rThighZ = 0.18;
      lShinX += 0.16;
      rShinX += 0.16;
    }

    if (this.skillTimer > 0) {
      if (this.skillType === 'stepover') {
        const leftActive = skProg < 0.5;
        if (leftActive) {
          const ph = skProg * 2 * Math.PI;
          lThighX = -0.78 * Math.sin(ph) - 0.14;
          lThighZ = -0.48 * Math.sin(ph) - 0.14;
          lShinX = 0.56 + 0.34 * Math.sin(ph * 2);
          rThighX = 0.16;
          rShinX = 0.32;
        } else {
          const ph = (skProg - 0.5) * 2 * Math.PI;
          rThighX = -0.78 * Math.sin(ph) - 0.14;
          rThighZ = 0.48 * Math.sin(ph) + 0.14;
          rShinX = 0.56 + 0.34 * Math.sin(ph * 2);
          lThighX = 0.16;
          lShinX = 0.32;
        }
      } else if (this.skillType === 'roulette') {
        if (skProg < 0.5) {
          rThighX = -0.68 * Math.sin(skProg * Math.PI * 2);
          rShinX = 0.86;
          rThighZ = 0.18;
          lThighX = 0.18;
          lShinX = 0.36;
        } else {
          lThighX = -0.74 * Math.sin((skProg - 0.5) * Math.PI * 2);
          lShinX = 0.42;
          lThighZ = -0.18;
          rThighX = 0.18;
          rShinX = 0.34;
        }
      } else if (this.skillType === 'elastico') {
        const snap = Math.sin(skProg * Math.PI * 2);
        rThighX = -0.64 - 0.24 * Math.abs(snap);
        rThighZ = 0.52 * snap + 0.12;
        rShinX = 0.38 + 0.42 * Math.max(0, -snap);
        lThighX = 0.2;
        lShinX = 0.38;
      } else if (this.skillType === 'croqueta') {
        const hop = Math.sin(skProg * Math.PI);
        lThighX = -0.48 * hop;
        lThighZ = -0.32 * hop - 0.08;
        rThighX = -0.38 * hop;
        rThighZ = 0.38 * hop + 0.08;
        lShinX = 0.46 * hop;
        rShinX = 0.54 * hop;
      } else if (this.skillType === 'rainbow') {
        const k = Math.sin(skProg * Math.PI);
        rThighX = 1.02 * k;
        rShinX = 1.38 * k;
        lThighX = -0.56 * k;
        lShinX = 0.54 * k;
      }
    }

    if (this.isCharging) {
      const pwrMult = this.kickShotType === 'powerShot' ? 1.22 : 1.0;
      rThighX = 0.42 + this.kickCharge * 0.56 * pwrMult;
      rShinX = 0.58 + this.kickCharge * 0.48 * pwrMult;
      lThighX = -0.28 - (this.kickShotType === 'powerShot' ? 0.12 : 0);
      lShinX = 0.34;
      lThighZ = -0.1;
    } else if (this.kickAnimTimer > 0) {
      const k = Math.sin((this.kickAnimTimer / 0.36) * Math.PI);
      rThighX = -1.02 * k;
      rShinX = 0.16 + 0.14 * k;
      lThighX = 0.24 * k;
      lShinX = 0.32;
    } else if (this.passAnimTimer > 0) {
      const k = Math.sin((this.passAnimTimer / 0.24) * Math.PI);
      rThighX = -0.74 * k;
      rShinX = 0.26;
      rThighZ = 0.24 * k;
    } else if (this.pokeAnimTimer > 0) {
      const k = Math.sin((this.pokeAnimTimer / 0.22) * Math.PI);
      rThighX = -0.88 * k;
      rShinX = 0.16;
    } else if (!this.onGround) {
      lThighX = -0.36;
      lShinX = 0.68;
      rThighX = 0.26;
      rShinX = 0.72;
    } else if (!isMoving && this.isKeeper) {
      lThighX = -0.2;
      rThighX = -0.2;
      lShinX = 0.4;
      rShinX = 0.4;
      lThighZ = -0.16;
      rThighZ = 0.16;
    }

    bones.leftThigh.rotation.set(
      expLerp(bones.leftThigh.rotation.x, lThighX, 19),
      0,
      expLerp(bones.leftThigh.rotation.z, lThighZ, 17)
    );
    bones.rightThigh.rotation.set(
      expLerp(bones.rightThigh.rotation.x, rThighX, 19),
      0,
      expLerp(bones.rightThigh.rotation.z, rThighZ, 17)
    );
    bones.leftShin.rotation.x = expLerp(bones.leftShin.rotation.x, lShinX, 19);
    bones.rightShin.rotation.x = expLerp(bones.rightShin.rotation.x, rShinX, 19);

    // Dynamic ankle push-off & kicking toe-point flexion!
    let lFootX = isMoving ? lerp(0.03, (lSwing < 0 ? 0.28 * sr : -0.14 * sr), gaitWeight) : 0;
    let rFootX = isMoving ? lerp(0.03, (rSwing < 0 ? 0.28 * sr : -0.14 * sr), gaitWeight) : 0;
    if (this.kickAnimTimer > 0) rFootX = 0.42 * Math.sin((this.kickAnimTimer / 0.36) * Math.PI);
    else if (this.passAnimTimer > 0) rFootX = 0.26 * Math.sin((this.passAnimTimer / 0.24) * Math.PI);
    else if (!this.onGround) { lFootX = 0.22; rFootX = 0.22; }
    if (bones.leftFoot) bones.leftFoot.rotation.x = expLerp(bones.leftFoot.rotation.x, lFootX, 20);
    if (bones.rightFoot) bones.rightFoot.rotation.x = expLerp(bones.rightFoot.rotation.x, rFootX, 20);

    // Contralateral natural athletic arm swing cleanly separated from ribs!
    const armAmp = Math.min(1, sr * 1.4) * gaitWeight;
    const armSwing = (0.48 + sr * 0.62) * armAmp;
    const swingCenter = lerp(-0.04, -0.12 - sr * 0.14, gaitWeight);
    let lArmZ = -1.18 + sr * 0.06 + (this.isAgileDribble ? 0.14 : 0) + Math.max(0, -s) * 0.05 * armAmp;
    let rArmZ = 1.18 - sr * 0.06 - (this.isAgileDribble ? 0.14 : 0) - Math.max(0, s) * 0.05 * armAmp;
    let lArmX = lerp(-0.04 + breath * 0.02, swingCenter - s * armSwing, gaitWeight);
    let rArmX = lerp(-0.04 - breath * 0.02, swingCenter + s * armSwing, gaitWeight);
    let lElbowY = lerp(-0.28, -0.42 - sr * 0.78 - Math.max(0, s) * 0.28 * armAmp, gaitWeight);
    let rElbowY = lerp(0.28, 0.42 + sr * 0.78 + Math.max(0, -s) * 0.28 * armAmp, gaitWeight);
    const lArmY = lerp(0.03, -0.06 - Math.max(0, s) * 0.18 * armAmp, gaitWeight);
    const rArmY = lerp(-0.03, 0.06 + Math.max(0, -s) * 0.18 * armAmp, gaitWeight);

    if (this.emoteTimer > 0) {
      lArmZ = 0.92 + Math.sin(time * 16) * 0.28;
      rArmZ = -0.92 - Math.sin(time * 16) * 0.28;
      lArmX = -0.2;
      rArmX = -0.2;
      lElbowY = -0.25;
      rElbowY = 0.25;
    } else if (this.skillTimer > 0) {
      lArmZ = -0.88 + bodySwayZ * 0.32;
      rArmZ = 0.88 + bodySwayZ * 0.32;
      lArmX = -0.32 + Math.sin(skProg * Math.PI * 2) * 0.42;
      rArmX = -0.32 - Math.sin(skProg * Math.PI * 2) * 0.42;
      lElbowY = -0.85;
      rElbowY = 0.85;
    } else if (this.isShielding) {
      lArmZ = -0.92;
      rArmZ = 0.96;
      lArmX = 0.28;
      rArmX = -0.22;
      lElbowY = -0.78;
      rElbowY = 0.62;
    } else if (this.isCharging) {
      lArmZ = -0.86;
      rArmZ = 0.92;
      lArmX = -0.68 * this.kickCharge;
      rArmX = 0.44 * this.kickCharge;
      lElbowY = -0.78;
      rElbowY = 0.68;
    } else if (this.kickAnimTimer > 0) {
      lArmZ = -0.84;
      rArmZ = 0.9;
      lArmX = 0.42;
      rArmX = -0.58;
      lElbowY = -0.72;
      rElbowY = 0.64;
    } else if (this.passAnimTimer > 0) {
      lArmZ = -1.04;
      rArmZ = 1.04;
      lArmX = -0.28;
      rArmX = 0.22;
      lElbowY = -0.62;
      rElbowY = 0.56;
    } else if (this.isKeeper) {
      lArmZ = -1.02;
      rArmZ = 1.02;
      lArmX = -0.48;
      rArmX = -0.48;
      lElbowY = -0.82;
      rElbowY = 0.82;
    } else if (this.passCallTimer > 0) {
      rArmZ = 0.45;
      rArmX = -2.45;
      rElbowY = 0.15;
    }

    if (this.emoteTimer <= 0 && this.passCallTimer <= 0) {
      lArmZ = Math.min(-0.74, lArmZ);
      rArmZ = Math.max(0.74, rArmZ);
    }

    bones.leftUpperArm.rotation.set(
      expLerp(bones.leftUpperArm.rotation.x, lArmX, 18),
      expLerp(bones.leftUpperArm.rotation.y, lArmY, 16),
      expLerp(bones.leftUpperArm.rotation.z, lAZ(lArmZ), 17)
    );
    bones.rightUpperArm.rotation.set(
      expLerp(bones.rightUpperArm.rotation.x, rArmX, 18),
      expLerp(bones.rightUpperArm.rotation.y, rArmY, 16),
      expLerp(bones.rightUpperArm.rotation.z, rAZ(rArmZ), 17)
    );
    bones.leftForearm.rotation.y = expLerp(bones.leftForearm.rotation.y, lEY(lElbowY), 18);
    bones.rightForearm.rotation.y = expLerp(bones.rightForearm.rotation.y, rEY(rElbowY), 18);
  }

  dispose(scene) {
    scene.remove(this.root);
  }
}
