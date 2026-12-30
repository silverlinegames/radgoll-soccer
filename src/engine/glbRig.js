import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { assetPath } from './assetPath';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Bone indices:
// 0: hips (root)
// 1: spine
// 2: head
// 3: leftUpperArm (+X)
// 4: leftForearm  (+X)
// 5: rightUpperArm (-X)
// 6: rightForearm  (-X)
// 7: leftThigh (+X)
// 8: leftShin  (+X)
// 9: rightThigh (-X)
// 10: rightShin (-X)
// 11: leftFoot (+X)
// 12: rightFoot (-X)

const TARGET_HEIGHT = 4.75;

let cachedPromise = null;
let cachedData = null;

function recolorTextureToTeam(origTex, targetRgb) {
  const img = origTex?.image;
  if (!img || !img.width || !img.height) return origTex;
  const w = Math.min(1024, img.width);
  const h = Math.min(1024, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const [tr, tg, tb] = targetRgb;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    if (r > 72 && r > g * 1.48 && r > b * 1.48) {
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 145;
      const mix = Math.min(1, (r - Math.max(g, b)) / 92);
      d[i] = Math.round(r * (1 - mix) + Math.min(255, tr * lum) * mix);
      d[i + 1] = Math.round(g * (1 - mix) + Math.min(255, tg * lum) * mix);
      d[i + 2] = Math.round(b * (1 - mix) + Math.min(255, tb * lum) * mix);
    }
  }
  ctx.putImageData(imgData, 0, 0);
  const newTex = new THREE.CanvasTexture(canvas);
  newTex.flipY = origTex.flipY;
  newTex.colorSpace = THREE.SRGBColorSpace;
  newTex.anisotropy = 8;
  newTex.needsUpdate = true;
  return newTex;
}

function buildSkinnedGeometry(srcGeo) {
  const geo = srcGeo.clone();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const minY = bb.min.y;
  const rawH = bb.max.y - bb.min.y;
  const centerX = (bb.min.x + bb.max.x) * 0.5;
  const centerZ = (bb.min.z + bb.max.z) * 0.5;
  const scale = TARGET_HEIGHT / Math.max(0.001, rawH);

  const posAttr = geo.attributes.position;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  // Calibrated anatomical landmarks for jugador3.glb (4.75u tall, A-pose 37.7°)
  const H = TARGET_HEIGHT;
  const waistY = 0.48 * H;
  const chestY = 0.62 * H;
  const neckY = 0.85 * H;
  const shoulderY = 0.76 * H;
  const shoulderX = 0.205 * scale;
  const shoulderZ = -0.045 * scale;
  const elbowX = 0.44 * scale;
  const elbowY = 0.675 * H;
  const elbowZ = -0.015 * scale;
  const crotchY = 0.39 * H;
  const kneeY = 0.24 * H;
  const ankleY = 0.065 * H;
  const hipX = 0.115 * scale;

  const armVecX = elbowX - shoulderX;
  const armVecY = shoulderY - elbowY;
  const armLen = Math.hypot(armVecX, armVecY);
  const armDirX = armVecX / armLen;
  const armDirY = armVecY / armLen;
  const armRestAngle = Math.atan2(armVecY, armVecX);

  for (let i = 0; i < count; i++) {
    const x = (posAttr.getX(i) - centerX) * scale;
    const y = (posAttr.getY(i) - minY) * scale;
    const z = (posAttr.getZ(i) - centerZ) * scale;
    posAttr.setXYZ(i, x, y, z);

    const ax = Math.abs(x);
    const rawAx = ax / scale;
    const yn = y / H;
    let i0 = 0, i1 = 0, i2 = 0, i3 = 0;
    let w0 = 0, w1 = 0, w2 = 0, w3 = 0;

    // Height-adaptive armpit/shoulder boundary so upper chest & traps stay solid!
    const armpitX = 0.168 + smoothstep(0.68, 0.82, yn) * 0.058;

    // 1. A-Pose Arms
    if (rawAx > armpitX && yn > 0.50 && yn < 0.84) {
      const isLeft = x > 0;
      const upperIdx = isLeft ? 3 : 5;
      const foreIdx = isLeft ? 4 : 6;
      const tShoulder = smoothstep((armpitX - 0.012) * scale, (armpitX + 0.072) * scale, ax);
      const sAlong = (ax - shoulderX) * armDirX + (shoulderY - y) * armDirY;
      const tElbow = smoothstep(armLen - 0.22, armLen + 0.22, sAlong);
      const armW = tShoulder;
      const spineW = 1 - armW;
      i0 = 1; w0 = spineW;
      i1 = upperIdx; w1 = armW * (1 - tElbow);
      i2 = foreIdx; w2 = armW * tElbow;
    }
    // 2. Head & Neck
    else if (yn > 0.835 && rawAx < 0.185) {
      const tHead = smoothstep(0.835 * H, 0.875 * H, y);
      i0 = 2; w0 = tHead;
      i1 = 1; w1 = 1 - tHead;
    }
    // 3. Upper Torso / Spine
    else if (y > waistY) {
      const tSpine = smoothstep(waistY, chestY, y);
      i0 = 1; w0 = tSpine;
      i1 = 0; w1 = 1 - tSpine;
    }
    // 4. Pelvis, Shorts, Thighs, Shins & Cleats (with smooth center-seam bridge so crotch NEVER tears!)
    else {
      const isLeft = x >= 0;
      const thighIdx = isLeft ? 7 : 9;
      const shinIdx = isLeft ? 8 : 10;
      const footIdx = isLeft ? 11 : 12;

      const tLegRaw = 1 - smoothstep(crotchY - 0.22, waistY + 0.06, y);
      // In shorts zone (yn > 0.34), vertices near x=0 stay anchored to pelvis/hips cleanly
      const centerBridge = yn > 0.335 ? (1 - smoothstep(0.012 * scale, 0.062 * scale, ax)) : 0;
      const tLeg = tLegRaw * (1 - centerBridge * 0.85);
      const tKnee = 1 - smoothstep(kneeY - 0.15, kneeY + 0.15, y);
      const tAnkle = 1 - smoothstep(ankleY - 0.09, ankleY + 0.08, y);

      const hipW = 1 - tLeg;
      const legBodyW = tLeg * (1 - tKnee);
      const shinW = tLeg * tKnee * (1 - tAnkle);
      const footW = tLeg * tKnee * tAnkle;
      i0 = 0; w0 = hipW;
      i1 = thighIdx; w1 = legBodyW;
      i2 = shinIdx; w2 = shinW;
      i3 = footIdx; w3 = footW;
    }

    const sum = w0 + w1 + w2 + w3 || 1;
    skinIndices[i * 4] = i0;
    skinIndices[i * 4 + 1] = i1;
    skinIndices[i * 4 + 2] = i2;
    skinIndices[i * 4 + 3] = i3;
    skinWeights[i * 4] = w0 / sum;
    skinWeights[i * 4 + 1] = w1 / sum;
    skinWeights[i * 4 + 2] = w2 / sum;
    skinWeights[i * 4 + 3] = w3 / sum;
  }

  posAttr.needsUpdate = true;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  return {
    geometry: geo,
    metrics: {
      H,
      waistY,
      chestY,
      neckY,
      shoulderY,
      shoulderX,
      shoulderZ,
      elbowX,
      elbowY,
      elbowZ,
      crotchY,
      kneeY,
      ankleY,
      hipX,
      armRestAngle,
      elbowRestOffset: 0.16,
    },
  };
}

export function loadJugadorGLB() {
  if (cachedData) return Promise.resolve(cachedData);
  if (cachedPromise) return cachedPromise;

  const loader = new GLTFLoader();
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(assetPath('/draco/'));
  loader.setDRACOLoader(dracoLoader);
  cachedPromise = new Promise((resolve, reject) => {
    const onLoaded = (gltf) => {
      let srcMesh = null;
      gltf.scene.traverse((child) => {
        if (child.isMesh && !srcMesh) srcMesh = child;
      });
      if (!srcMesh) {
        reject(new Error('No mesh found in jugador4.glb'));
        return;
      }
      const { geometry, metrics } = buildSkinnedGeometry(srcMesh.geometry);
      const baseMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
      const origMap = baseMat.map;

      const makeTeamMat = (rgb = null) => {
        const mat = baseMat.clone();
        if (rgb && origMap) mat.map = recolorTextureToTeam(origMap, rgb);
        mat.roughness = 0.72;
        mat.metalness = 0.08;
        mat.envMapIntensity = 0.85;
        mat.skinning = true;
        return mat;
      };

      cachedData = {
        geometry,
        metrics,
        materials: {
          red: makeTeamMat(null),
          blue: makeTeamMat([24, 98, 224]),
          blue_gk: makeTeamMat([12, 168, 108]),
          red_gk: makeTeamMat([228, 138, 16]),
        },
      };
      resolve(cachedData);
    };

    loader.load(assetPath('/models/jugador4.glb'), onLoaded, undefined, reject);
  });

  return cachedPromise;
}

export function createJugadorInstance(data, team, isKeeper = false) {
  const { geometry, metrics, materials } = data;
  const matKey = isKeeper ? `${team}_gk` : team;
  const material = materials[matKey] || materials.red;

  const hips = new THREE.Bone();
  hips.position.set(0, metrics.waistY, 0);

  const spine = new THREE.Bone();
  spine.position.set(0, metrics.chestY - metrics.waistY, 0);
  hips.add(spine);

  const head = new THREE.Bone();
  head.position.set(0, metrics.neckY - metrics.chestY, 0);
  spine.add(head);

  const leftUpperArm = new THREE.Bone();
  leftUpperArm.position.set(metrics.shoulderX, metrics.shoulderY - metrics.chestY, metrics.shoulderZ || 0);
  spine.add(leftUpperArm);

  const leftForearm = new THREE.Bone();
  leftForearm.position.set(
    metrics.elbowX - metrics.shoulderX,
    (metrics.elbowY ?? metrics.shoulderY) - metrics.shoulderY,
    (metrics.elbowZ ?? 0) - (metrics.shoulderZ || 0)
  );
  leftUpperArm.add(leftForearm);

  const rightUpperArm = new THREE.Bone();
  rightUpperArm.position.set(-metrics.shoulderX, metrics.shoulderY - metrics.chestY, metrics.shoulderZ || 0);
  spine.add(rightUpperArm);

  const rightForearm = new THREE.Bone();
  rightForearm.position.set(
    -(metrics.elbowX - metrics.shoulderX),
    (metrics.elbowY ?? metrics.shoulderY) - metrics.shoulderY,
    (metrics.elbowZ ?? 0) - (metrics.shoulderZ || 0)
  );
  rightUpperArm.add(rightForearm);

  const leftThigh = new THREE.Bone();
  leftThigh.position.set(metrics.hipX, metrics.crotchY - metrics.waistY, 0);
  hips.add(leftThigh);

  const leftShin = new THREE.Bone();
  leftShin.position.set(0, metrics.kneeY - metrics.crotchY, 0);
  leftThigh.add(leftShin);

  const leftFoot = new THREE.Bone();
  leftFoot.position.set(0, (metrics.ankleY ?? 0.3) - metrics.kneeY, 0);
  leftShin.add(leftFoot);

  const rightThigh = new THREE.Bone();
  rightThigh.position.set(-metrics.hipX, metrics.crotchY - metrics.waistY, 0);
  hips.add(rightThigh);

  const rightShin = new THREE.Bone();
  rightShin.position.set(0, metrics.kneeY - metrics.crotchY, 0);
  rightThigh.add(rightShin);

  const rightFoot = new THREE.Bone();
  rightFoot.position.set(0, (metrics.ankleY ?? 0.3) - metrics.kneeY, 0);
  rightShin.add(rightFoot);

  const bones = [
    hips,
    spine,
    head,
    leftUpperArm,
    leftForearm,
    rightUpperArm,
    rightForearm,
    leftThigh,
    leftShin,
    rightThigh,
    rightShin,
    leftFoot,
    rightFoot,
  ];

  const skinnedMesh = new THREE.SkinnedMesh(geometry, material);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.add(hips);
  skinnedMesh.bind(skeleton);

  const accessoryMount = new THREE.Group();
  accessoryMount.position.set(0, 0.35, 0.01);
  accessoryMount.scale.setScalar(0.6);
  head.add(accessoryMount);

  const armMount = new THREE.Group();
  armMount.position.set(0.18, -0.06, 0);
  leftUpperArm.add(armMount);

  return {
    mesh: skinnedMesh,
    accessoryMount,
    armMount,
    bones: {
      hips,
      spine,
      head,
      leftUpperArm,
      leftForearm,
      rightUpperArm,
      rightForearm,
      leftThigh,
      leftShin,
      rightThigh,
      rightShin,
      leftFoot,
      rightFoot,
    },
    metrics,
  };
}

export function applyHeadAccessories(glbRig, equipped = {}) {
  if (!glbRig?.accessoryMount) return;
  const mount = glbRig.accessoryMount;
  while (mount.children.length > 0) mount.remove(mount.children[0]);
  if (glbRig.armMount) {
    while (glbRig.armMount.children.length > 0) glbRig.armMount.remove(glbRig.armMount.children[0]);
  }

  const headId = equipped?.head || '';
  const beardId = equipped?.beard || '';
  const gearId = equipped?.gear || '';
  const hairCol = equipped?.hairColor || '#27272a';
  const hairMat = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.78, metalness: 0.04 });

  // --- 1. 3D HAIRSTYLES (calibrated to jugador3.glb head coordinates) ---
  if (headId === 'hair_spiky') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.415, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), hairMat);
    cap.position.set(0, 0.12, -0.03);
    mount.add(cap);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.34, 6), hairMat);
      spike.position.set(Math.cos(a) * 0.19, 0.48, Math.sin(a) * 0.19 - 0.02);
      spike.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
      mount.add(spike);
    }
    const centerSpike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.38, 6), hairMat);
    centerSpike.position.set(0, 0.56, 0.03);
    mount.add(centerSpike);
  } else if (headId === 'hair_fade') {
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.24, 0.52), hairMat);
    top.position.set(0, 0.44, 0.01);
    top.rotation.x = -0.08;
    mount.add(top);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.41, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.38), hairMat);
    dome.position.set(0, 0.24, -0.02);
    mount.add(dome);
  } else if (headId === 'hair_curtains' || headId === 'hair_bacon') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.425, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat);
    crown.position.set(0, 0.16, -0.03);
    mount.add(crown);
    [-1, 1].forEach((side) => {
      for (let k = 0; k < 3; k++) {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 5, 8), hairMat);
        lock.position.set(side * (0.14 + k * 0.11), 0.35 - k * 0.04, 0.12 - k * 0.14);
        lock.rotation.set(0.32, 0, side * 0.22);
        mount.add(lock);
      }
    });
  } else if (headId === 'hair_afro') {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.56, 18, 14), hairMat);
    puff.position.set(0, 0.3, -0.06);
    mount.add(puff);
  } else if (headId === 'hair_dreads') {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), hairMat);
    crown.position.set(0, 0.16, -0.04);
    mount.add(crown);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 11) * Math.PI * 1.45 + Math.PI * 0.28;
      const dread = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.58, 7), hairMat);
      dread.position.set(Math.sin(ang) * 0.36, 0.18, -Math.cos(ang) * 0.34 - 0.08);
      dread.rotation.set(-0.22, 0, -Math.sin(ang) * 0.24);
      mount.add(dread);
    }
  } else if (headId === 'hair_mohawk') {
    for (let i = 0; i < 6; i++) {
      const t = (i - 2.5) / 2.5;
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), hairMat);
      fin.position.set(0, 0.52 - Math.abs(t) * 0.08, t * -0.22);
      fin.rotation.x = t * -0.35;
      mount.add(fin);
    }
  } else if (headId === 'hair_ponytail') {
    const sleek = new THREE.Mesh(new THREE.SphereGeometry(0.415, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), hairMat);
    sleek.position.set(0, 0.15, -0.03);
    mount.add(sleek);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hairMat);
    bun.position.set(0, 0.34, -0.44);
    mount.add(bun);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 8), hairMat);
    tail.position.set(0, 0.1, -0.48);
    tail.rotation.x = Math.PI + 0.18;
    mount.add(tail);
  } else if (headId === 'hat_cap_red') {
    const mat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), mat);
    dome.position.set(0, 0.14, -0.02);
    mount.add(dome);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.045, 0.42), mat);
    brim.position.set(0, 0.16, 0.4);
    brim.rotation.x = 0.08;
    mount.add(brim);
  } else if (headId === 'hat_beanie') {
    const mat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.47, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), mat);
    dome.scale.set(1.0, 1.15, 1.0);
    dome.position.set(0, 0.14, -0.03);
    mount.add(dome);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.085, 8, 22), mat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0.14, -0.02);
    mount.add(cuff);
  } else if (headId === 'hat_cowboy') {
    const mat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.72 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.05, 18), mat);
    brim.scale.set(1.0, 1, 1.16);
    brim.position.set(0, 0.18, 0);
    mount.add(brim);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.34, 14), mat);
    top.position.set(0, 0.36, 0);
    mount.add(top);
  } else if (headId === 'hat_crown') {
    const mat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.85, roughness: 0.2 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.41, 0.2, 8), mat);
    band.position.set(0, 0.3, 0);
    mount.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), mat);
      spike.position.set(Math.cos(a) * 0.4, 0.48, Math.sin(a) * 0.4);
      mount.add(spike);
    }
  }

  // --- 2. 3D BEARDS & FACIAL HAIR ---
  if (beardId === 'beard_stubble') {
    const jaw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.39, 0.34, 0.14, 16, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
      hairMat
    );
    jaw.position.set(0, -0.32, 0.08);
    mount.add(jaw);
  } else if (beardId === 'beard_goatee') {
    const chin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.14), hairMat);
    chin.position.set(0, -0.35, 0.4);
    mount.add(chin);
    const stache = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.055, 0.1), hairMat);
    stache.position.set(0, -0.21, 0.43);
    mount.add(stache);
  } else if (beardId === 'beard_mustache') {
    [-1, 1].forEach((side) => {
      const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.12, 4, 8), hairMat);
      wing.position.set(side * 0.09, -0.2, 0.45);
      wing.rotation.set(0, side * -0.25, side * 1.28);
      mount.add(wing);
    });
  } else if (beardId === 'beard_full') {
    const jaw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.41, 0.31, 0.24, 16, 1, false, -Math.PI * 0.46, Math.PI * 0.92),
      hairMat
    );
    jaw.position.set(0, -0.33, 0.09);
    mount.add(jaw);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), hairMat);
    chin.scale.set(1.05, 0.9, 0.72);
    chin.position.set(0, -0.4, 0.35);
    mount.add(chin);
  } else if (beardId === 'beard_viking') {
    const jaw = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.28, 0.28, 16, 1, false, -Math.PI * 0.46, Math.PI * 0.92),
      hairMat
    );
    jaw.position.set(0, -0.34, 0.1);
    mount.add(jaw);
    const longBeard = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.46, 8), hairMat);
    longBeard.rotation.x = Math.PI - 0.12;
    longBeard.position.set(0, -0.52, 0.38);
    mount.add(longBeard);
  }

  // --- 3. 3D GEAR & PRO ACCESSORIES ---
  if (gearId === 'gear_glasses') {
    const frame = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.3, metalness: 0.5 });
    const lens = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.1, metalness: 0.7, transparent: true, opacity: 0.72 });
    [-0.17, 0.17].forEach((x) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.04), lens);
      l.position.set(x, -0.02, 0.46);
      mount.add(l);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.19, 0.02), frame);
      r.position.set(x, -0.02, 0.45);
      mount.add(r);
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.04), frame);
    bridge.position.set(0, 0.0, 0.46);
    mount.add(bridge);
  } else if (gearId === 'gear_headband') {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.055, 8, 22),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 })
    );
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.15, 0);
    mount.add(band);
  } else if (gearId === 'gear_mask') {
    const carbon = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.32, metalness: 0.65 });
    const trim = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.25, metalness: 0.5 });
    const mask = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.4, 0.22, 16, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
      carbon
    );
    mask.position.set(0, -0.03, 0.08);
    mount.add(mask);
    const noseBridge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.08), trim);
    noseBridge.position.set(0, -0.04, 0.46);
    mount.add(noseBridge);
  } else if (gearId === 'gear_captain' && glbRig.armMount) {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.22, 14),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.35, metalness: 0.25 })
    );
    band.rotation.z = Math.PI / 2 - 0.64;
    glbRig.armMount.add(band);
  } else if (gearId === 'gear_headset') {
    const body = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.4, metalness: 0.4 });
    const neon = new THREE.MeshBasicMaterial({ color: '#84cc16' });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.055, 8, 20, Math.PI), body);
    arch.position.set(0, 0.08, 0);
    mount.add(arch);
    [-0.47, 0.47].forEach((x) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12), body);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(x, -0.02, 0);
      mount.add(cup);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 6, 14), neon);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(x + Math.sign(x) * 0.065, -0.02, 0);
      mount.add(ring);
    });
  } else if (gearId === 'gear_visor') {
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.66, 0.18, 0.14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.8, 2.0), toneMapped: false })
    );
    visor.position.set(0, -0.01, 0.43);
    mount.add(visor);
  }
}
