import * as THREE from 'three';
import { loadJugadorGLB, createJugadorInstance, applyHeadAccessories } from './glbRig';

const portraitCache = new Map();
const pendingCache = new Map();

let sharedRenderer = null;
let sharedScene = null;
let sharedCamera = null;
let renderQueue = Promise.resolve();

export function getKitAppearance(equipped = {}, position = 'center') {
  if (equipped?.kits === 'kit_emerald_pro') {
    return { team: 'blue', isKeeper: true };
  }
  if (equipped?.kits === 'kit_blue_away') {
    return { team: 'blue', isKeeper: position === 'gk' };
  }
  return { team: 'red', isKeeper: position === 'gk' };
}

function getSharedContext() {
  if (!sharedRenderer) {
    const size = 384;
    sharedRenderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    sharedRenderer.setSize(size, size);
    sharedRenderer.setPixelRatio(1);
    sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    sharedRenderer.toneMappingExposure = 1.18;
    sharedRenderer.setClearColor(0x000000, 0);

    sharedScene = new THREE.Scene();

    // Clean studio 3-point lighting so the real jugador2.glb kit pops vividly
    const hemi = new THREE.HemisphereLight('#e6f4ff', '#2a3548', 1.25);
    sharedScene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffffff', 2.5);
    keyLight.position.set(3.5, 5.2, 5.8);
    sharedScene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#67e8f9', 1.45);
    rimLight.position.set(-4.2, 3.8, -3.5);
    sharedScene.add(rimLight);

    const warmFill = new THREE.DirectionalLight('#ffe4b5', 0.7);
    warmFill.position.set(-3.0, 1.5, 4.0);
    sharedScene.add(warmFill);

    sharedCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  }
  return { renderer: sharedRenderer, scene: sharedScene, camera: sharedCamera };
}

function disposeTempAccessories(mount) {
  if (!mount) return;
  mount.traverse((child) => {
    if (child.isMesh) {
      child.geometry?.dispose?.();
      if (Array.isArray(child.material)) {
        child.material.forEach((m) => m?.dispose?.());
      } else {
        child.material?.dispose?.();
      }
    }
  });
}

/**
 * Renders a REAL transparent PNG portrait directly from the loaded jugador2.glb 3D model!
 * Uses a singleton offscreen WebGLRenderer + serialized queue and caches every DataURL.
 */
export function renderGlbPortrait({
  team = 'red',
  isKeeper = false,
  equipped = {},
  pose = 'full', // 'bust' (head+shoulders for avatar) | 'full' (full body hero pose for cards)
} = {}) {
  if (typeof window === 'undefined') return Promise.resolve(null);

  const safeTeam = team === 'blue' ? 'blue' : 'red';
  const head = equipped?.head || '';
  const beard = equipped?.beard || '';
  const gear = equipped?.gear || '';
  const hairColor = equipped?.hairColor || '';
  const key = `${safeTeam}|${isKeeper ? 1 : 0}|${head}|${beard}|${gear}|${hairColor}|${pose}`;

  if (portraitCache.has(key)) return Promise.resolve(portraitCache.get(key));
  if (pendingCache.has(key)) return pendingCache.get(key);

  const task = new Promise((resolve) => {
    renderQueue = renderQueue.then(async () => {
      try {
        if (portraitCache.has(key)) {
          resolve(portraitCache.get(key));
          return;
        }

        const data = await loadJugadorGLB();
        const { renderer, scene, camera } = getSharedContext();

        const inst = createJugadorInstance(data, safeTeam, isKeeper);
        applyHeadAccessories(inst, equipped);
        const { bones, metrics } = inst;
        const armRest = metrics?.armRestAngle || 0;
        const elbowRest = metrics?.elbowRestOffset || 0;

        // Natural arm drop from bind pose (matching ragdoll.js XYZ order)
        bones.leftUpperArm.rotation.order = 'XYZ';
        bones.rightUpperArm.rotation.order = 'XYZ';
        bones.leftForearm.rotation.order = 'XYZ';
        bones.rightForearm.rotation.order = 'XYZ';
        bones.hips.rotation.order = 'YXZ';

        if (pose === 'full') {
          // Confident heroic angled stance showing full kit, wristbands, knee pads & red cleats
          bones.hips.rotation.set(0, 0.28, 0);
          bones.spine.rotation.set(-0.04, -0.1, 0);
          bones.head.rotation.set(-0.05, -0.14, 0);
          bones.leftUpperArm.rotation.set(-0.18, 0, -0.95 + armRest);
          bones.rightUpperArm.rotation.set(0.14, 0, 1.05 - armRest);
          bones.leftForearm.rotation.set(0, -0.55 + elbowRest, 0);
          bones.rightForearm.rotation.set(0, 0.48 - elbowRest, 0);
          bones.leftThigh.rotation.set(-0.08, 0, -0.08);
          bones.rightThigh.rotation.set(0.08, 0, 0.08);
          bones.leftShin.rotation.x = 0.14;
          bones.rightShin.rotation.x = 0.1;
          camera.fov = 32;
          camera.updateProjectionMatrix();
          camera.position.set(0.18, 2.62, 9.2);
          camera.lookAt(0, 2.42, 0);
        } else {
          // Crisp chest-up FIFA card / avatar framing for jugador3.glb!
          bones.hips.rotation.set(0, 0.16, 0);
          bones.spine.rotation.set(0.02, -0.06, 0);
          bones.head.rotation.set(-0.03, -0.1, 0.02);
          bones.leftUpperArm.rotation.set(0.05, 0, -1.26 + armRest);
          bones.rightUpperArm.rotation.set(0.05, 0, 1.26 - armRest);
          bones.leftForearm.rotation.set(0, -0.24 + elbowRest, 0);
          bones.rightForearm.rotation.set(0, 0.24 - elbowRest, 0);
          camera.fov = 30;
          camera.updateProjectionMatrix();
          camera.position.set(0.05, 4.04, 3.65);
          camera.lookAt(0, 3.96, 0);
        }

        scene.add(inst.mesh);
        inst.mesh.updateMatrixWorld(true);

        renderer.render(scene, camera);
        const url = renderer.domElement.toDataURL('image/png');

        scene.remove(inst.mesh);
        disposeTempAccessories(inst.accessoryMount);
        disposeTempAccessories(inst.armMount);
        inst.mesh.skeleton?.dispose?.();

        portraitCache.set(key, url);
        pendingCache.delete(key);
        resolve(url);
      } catch (err) {
        pendingCache.delete(key);
        console.warn('Could not render GLB portrait:', err);
        resolve(null);
      }
    });
  });

  pendingCache.set(key, task);
  return task;
}

export function getCachedGlbPortrait(key) {
  return portraitCache.get(key) || null;
}
