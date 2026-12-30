import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import configData from '../data/config.json';
import teamsData from '../data/teams.json';
import presetsData from '../data/presets.json';
import { buildStadium } from './stadium';
import { createSoccerBallTexture } from './textures';
import { RagdollPlayer } from './ragdoll';
import { ParticleSystem } from './particles';
import { sound } from './sound';
import { loadJugadorGLB } from './glbRig';
import { assetPath } from './assetPath';

const _segAb = new THREE.Vector3();
const _segAp = new THREE.Vector3();

function closestPointOnSegment(p, a, b, out = new THREE.Vector3()) {
  _segAb.subVectors(b, a);
  _segAp.subVectors(p, a);
  const t = THREE.MathUtils.clamp(_segAp.dot(_segAb) / Math.max(0.0001, _segAb.lengthSq()), 0, 1);
  return out.copy(a).addScaledVector(_segAb, t);
}

export class RagdollSoccerEngine {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.basePitch = { ...configData.pitch };
    this.config = { ...configData, pitch: { ...configData.pitch } };
    this.teams = teamsData;
    this.presets = presetsData;

    this.phase = 'lobby'; // lobby | kickoff | playing | goal | halftime | fulltime
    this.settings = {
      team: 'blue',
      position: 'center', // left | center | right | gk
      mode: '8v8',
      difficulty: 'normal',
      duration: 180,
      playerName: 'Jugador10',
      hairStyle: 'bacon',
      hairColor: '#3b2416',
      skinTone: '#f2c1a0',
      sensitivity: 1.0,
      lowGraphics: false,
      showTrajectory: false,
      showNames: true,
      showRadar: true,
      showGkUi: true,
      timedFinishing: true,
      cameraMode: 'follow', // follow | fifa | broadcast
      lang: 'es',
    };

    // Match state
    this.score = { blue: 0, red: 0 };
    this.totalHalves = 1;
    this.currentHalf = 1;
    this.halfDuration = this.settings.duration;
    this.matchTimeLeft = this.settings.duration;
    this.matchElapsed = 0;
    this.kickoffTimer = 0;
    this.halftimeTimer = 0;
    this.goalTimer = 0;
    this.lastGoalInfo = null;
    this.lastTouchPlayer = null;
    this.prevTouchPlayer = null;
    this.prevTouchTeam = null;
    this.lastPassTime = -10;
    this.lastTouchTime = -10;
    this.matchStats = { goals: 0, assists: 0, saves: 0, passes: 0, tackles: 0, shotsOnTarget: 0 };
    this.ballCarrier = null; // TRUE sticky ball possession!
    this.stealCooldown = 0;
    this.skillToast = null; // { label, expires }
    this.timedWindow = null; // { shotParams, timer, total, result }
    this.timedBadge = null; // { label, color, expires }
    this.kickShotType = 'normal'; // normal | finesse | chip | lowDriven | cross | powerShot
    this.lastShotSpeed = 0;
    this.hitStopTimer = 0;
    this.shakeIntensity = 0;
    this.skillIndex = 0;
    this.bufferedAction = null; // First-time pass/shot input buffer!
    this._lastSprintTap = -10;
    this._lastKnockOn = -10;

    // Input & Gamepad state
    this.keys = new Set();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.pointerLocked = false;
    this.isDraggingCam = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.camYaw = Math.PI / 2;
    this.camPitch = 0.14;
    this.shiftLock = true;
    this.mouseLookEnabled = false;
    this.manualCurve = 0;
    this.curveLatched = false; // Tap LB (or Q/E) to latch & freely dial curve without holding!
    this.lastManualCamTime = -10;
    this.aimLateralInput = 0;
    this.lastAimPoint = null;
    this.shotSpeedTimer = 0;

    // Goalkeeper 5-zone dive aim: { x: -1 | 0 | 1, y: -1 | +1 }
    this.gkAim = { x: 0, y: 0 };
    this._gkDoveOnHold = false;
    this.gkInBox = false;
    this.gamepadContainActive = false;
    this.lockerStudioMode = false;
    this.heroManualYaw = 0;
    this.equipped = {};
    this.goalFxStyle = 'fx_confetti';
    this.pedestalGroup = null;

    // Online P2P Multiplayer (PeerJS host-authoritative rooms)
    this.mpRole = null; // null | 'host' | 'client'
    this.mpRoom = null;
    this.mpRoomCode = '';
    this.mpLocalPeerId = '';
    this.remoteInputs = new Map();
    this.remoteActionQueue = [];
    this._mpInputAccum = 0;
    this._mpSnapAccum = 0;
    this._mpNetBall = null;
    this._mpNetPlayers = new Map();

    // Goal Replay ring buffer (~4.0s at 30Hz snapshots for zero overhead & silky smooth slow-mo playback!)
    this._replayBuffer = [];
    this._replayRecordAccum = 0;
    this._replayFrames = [];
    this._replayIndex = 0;
    this._replayMaxFrames = 120;
    this._replayGoalSide = 1;
    this.replayProgress = 0;
    this.celebrationLabel = null;

    // Gamepad menu navigation hook (called when lobby is active!)
    this.lobbyPadPrev = [];
    this.lobbyPadMoveCooldown = 0;

    // Pre-allocated AI cache (rebuilt once per physics tick instead of 16x per tick!)
    this._aiBlueField = [];
    this._aiRedField = [];
    this._aiAllActive = [];

    // Gamepad state
    this.gamepadConnected = false;
    this.gamepadName = '';
    this.prevPadButtons = [];
    this.padSkillCooldown = 0;
    this.lastInputDevice = 'keyboard'; // keyboard | gamepad

    // Three.js core setup
    this.scene = new THREE.Scene();
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(this.config.camera.fovBase, w / h, 0.3, 1250);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    container.appendChild(this.renderer.domElement);

    // Subtle realistic stadium bloom (floodlight towers, moon, volumetric mist, LED & Wembley Arch!)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.52, 0.9);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Build stadium (passes renderer for PMREM sky environment reflections!)
    this._stadiumPitchKey = `${this.config.pitch.length}x${this.config.pitch.width}`;
    this.stadium = buildStadium(this.scene, this.config, this.teams, this.renderer, { lowGraphics: !!this.settings.lowGraphics });
    this.particles = new ParticleSystem(this.scene);
    this.applyGraphicsSettings();

    // Build Official FC Ragdoll Soccer Match Ball (Nano Banana UV texture!)
    const ballR = this.config.ball.radius;
    const ballTexFallback = createSoccerBallTexture();
    const ballLoader = new THREE.TextureLoader();
    const officialBallTex = ballLoader.load(assetPath('/textures/official_ball.jpg'));
    officialBallTex.colorSpace = THREE.SRGBColorSpace;
    officialBallTex.anisotropy = 8;
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(ballR, 36, 26),
      new THREE.MeshStandardMaterial({
        map: officialBallTex || ballTexFallback,
        roughness: 0.24,
        metalness: 0.1,
      })
    );
    this.ballMesh.castShadow = true;
    this.ballMesh.receiveShadow = true;
    this.scene.add(this.ballMesh);

    const bShadowGeo = new THREE.CircleGeometry(ballR * 1.18, 20);
    bShadowGeo.rotateX(-Math.PI / 2);
    this.ballShadow = new THREE.Mesh(
      bShadowGeo,
      new THREE.MeshBasicMaterial({ color: 0x041206, transparent: true, opacity: 0.36, depthWrite: false })
    );
    this.ballShadow.position.y = 0.028;
    this.scene.add(this.ballShadow);

    this.ball = {
      pos: new THREE.Vector3(0, ballR + 0.15, 0),
      prevPos: new THREE.Vector3(0, ballR + 0.15, 0),
      visualPos: new THREE.Vector3(0, ballR + 0.15, 0),
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      radius: ballR,
    };

    this.players = [];
    this.humanPlayer = null;
    this.lobbyHero = null;
    this.lobbyBall = null;
    this.glbData = null;

    // Load custom player GLB from GitHub repo asynchronously and attach to all players + lobby hero!
    loadJugadorGLB()
      .then((data) => {
        if (this.disposed) return;
        this.glbData = data;
        this.players.forEach((p) => p.attachGlbModel(data));
        if (this.lobbyHero) this.lobbyHero.attachGlbModel(data);
      })
      .catch(() => {});

    // Reusable temp vectors
    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._tmpV3 = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
    this._camLookPos = new THREE.Vector3(0, 2, 0);
    this._camDesired = new THREE.Vector3();
    this._camSmoothY = 0;
    this._prevGoalCut = -1;
    this._prevReplayCut = -1;
    this._proj = new THREE.Vector3();

    this.rafId = null;
    this.lastFrameTime = performance.now();
    this.accumulator = 0;
    this.simTime = 0;
    this.hudEmitTimer = 0;
    this.disposed = false;

    // Spawn live 8v8 demo match on Lobby!
    this.spawnDemoTeams();
    this.bindEvents();
    this.loop();
  }

  updateSettings(partial) {
    const prevTeam = this.settings.team;
    const prevLow = !!this.settings.lowGraphics;
    this.settings = { ...this.settings, ...partial };
    if (partial.playerName && this.humanPlayer) {
      this.humanPlayer.name = partial.playerName.trim() || this.humanPlayer.name;
    }
    if (typeof partial.lowGraphics === 'boolean' && partial.lowGraphics !== prevLow) {
      this.applyGraphicsSettings();
    }
    if (this.phase === 'lobby' && partial.team && partial.team !== prevTeam) {
      this.spawnLobbyHero();
    }
    this.emitHud();
  }

  applyGraphicsSettings() {
    const low = !!this.settings.lowGraphics;
    const dpr = low ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer?.setPixelRatio(dpr);
    if (this.renderer) {
      this.renderer.shadowMap.enabled = !low;
    }
    this.stadium?.setLowGraphics?.(low);
  }

  applyPitchScaleForMode(modeId) {
    const is8v8 = modeId === '8v8';
    this.config.pitch = is8v8
      ? {
          ...this.basePitch,
          length: 356,
          width: 220,
          goalWidth: 26,
          goalHeight: 8.2,
          goalDepth: 7.8,
          boundaryPadding: 18.0,
          penaltyBoxDepth: 45,
          penaltyBoxWidth: 92,
          goalAreaDepth: 18,
          goalAreaWidth: 48,
          centerCircleRadius: 26,
          penaltySpotDist: 31,
        }
      : { ...this.basePitch };

    const key = `${this.config.pitch.length}x${this.config.pitch.width}`;
    if (key !== this._stadiumPitchKey) {
      this._stadiumPitchKey = key;
      this.stadium?.dispose?.();
      this.stadium = buildStadium(this.scene, this.config, this.teams, this.renderer, { lowGraphics: !!this.settings.lowGraphics });
    }
  }

  setMuted(muted) {
    sound.setMuted(muted);
  }

  toggleCameraMode() {
    // All players (including Goalkeeper!) share the exact same Pro / FIFA / TV cameras
    const order = ['follow', 'fifa', 'broadcast'];
    const idx = order.indexOf(this.settings.cameraMode);
    const nextIdx = idx < 0 ? 0 : (idx + 1) % order.length;
    this.settings.cameraMode = order[nextIdx];
    this.emitHud();
  }

  isPlayerInOwnBox(p) {
    if (!p) return false;
    const halfL = this.config.pitch.length / 2;
    const boxD = this.config.pitch.penaltyBoxDepth;
    const boxHalfW = this.config.pitch.penaltyBoxWidth / 2;
    const inDepth = p.team === 'blue' ? p.pos.x <= -halfL + boxD : p.pos.x >= halfL - boxD;
    return inDepth && Math.abs(p.pos.z) <= boxHalfW;
  }

  toggleShiftLock() {
    this.shiftLock = !this.shiftLock;
    this.mouseLookEnabled = !this.mouseLookEnabled;
    if (!this.mouseLookEnabled && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    } else if (this.mouseLookEnabled) {
      this.requestPointerLock();
    }
    this.emitHud();
  }

  triggerEmote(explicitType = null) {
    const p = this.humanPlayer;
    if (!p) return;
    const cel = explicitType || this.equipped?.celebrations || 'cel_siu';
    p.triggerCelebration(cel, 2.4);
    if (p.onGround && !p.isRagdoll && (cel === 'cel_siu' || cel === 'cel_flip')) {
      p.vel.y = cel === 'cel_flip' ? 9.5 : 8.2;
      p.onGround = false;
    }
    this.particles.emit(p.pos, 14, { color: ['#22d3ee', '#facc15', '#ffffff'], speed: 6, upSpeed: 6, size: 0.16 });
  }

  recordReplayFrame() {
    const frame = {
      bx: this.ball.pos.x,
      by: this.ball.pos.y,
      bz: this.ball.pos.z,
      bvx: this.ball.vel.x,
      bvz: this.ball.vel.z,
      players: this.players.map((pl) => ({
        x: pl.pos.x,
        y: pl.pos.y,
        z: pl.pos.z,
        yaw: pl.yaw,
        vx: pl.vel.x,
        vz: pl.vel.z,
        onGround: pl.onGround,
        isCharging: pl.isCharging,
        kickCharge: pl.kickCharge,
        kickShotType: pl.kickShotType,
        kickAnimTimer: pl.kickAnimTimer,
        passAnimTimer: pl.passAnimTimer,
        isSliding: pl.isSliding,
        acrobatTimer: pl.acrobatTimer,
        acrobatType: pl.acrobatType,
        acrobatDuration: pl.acrobatDuration,
        skillTimer: pl.skillTimer,
        skillType: pl.skillType,
        skillDuration: pl.skillDuration,
        diveTimer: pl.diveTimer,
        diveDir: pl.diveDir,
      })),
    };
    this._replayBuffer.push(frame);
    if (this._replayBuffer.length > this._replayMaxFrames) {
      this._replayBuffer.shift();
    }
  }

  startGoalReplay() {
    if (!this._replayBuffer.length) {
      this.endGoalOrReplay();
      return;
    }
    this._replayFrames = this._replayBuffer.slice();
    this._replayIndex = 0;
    this.replayProgress = 0;
    this._prevGoalCut = -1;
    this._prevReplayCut = -1;
    // CRITICAL: clear any post-goal celebration/ragdoll state so the scorer plays the real kick/run!
    for (const pl of this.players) {
      pl.emoteTimer = 0;
      pl.celebType = null;
      pl.isRagdoll = false;
      pl.getUpTimer = 0;
      pl.isCharging = false;
      pl.kickCharge = 0;
    }
    this.phase = 'replay';
    this.emitHud();
  }

  updateReplayFrame(frameDt) {
    // Smooth render-rate slow-motion replay (~0.62x speed) with linear frame interpolation (ZERO camera shake!)
    this._replayIndex += frameDt * 18.5;
    const i0 = Math.floor(this._replayIndex);
    if (i0 >= this._replayFrames.length) {
      this.endGoalOrReplay();
      return;
    }
    const i1 = Math.min(this._replayFrames.length - 1, i0 + 1);
    const frac = this._replayIndex - i0;
    this.replayProgress = Math.min(1, this._replayIndex / Math.max(1, this._replayFrames.length - 1));

    const f0 = this._replayFrames[i0];
    const f1 = this._replayFrames[i1];
    this.ball.pos.set(
      THREE.MathUtils.lerp(f0.bx, f1.bx, frac),
      THREE.MathUtils.lerp(f0.by, f1.by, frac),
      THREE.MathUtils.lerp(f0.bz, f1.bz, frac)
    );
    this.ball.prevPos.copy(this.ball.pos);
    this.ball.visualPos.copy(this.ball.pos);
    this.ball.vel.set(
      THREE.MathUtils.lerp(f0.bvx, f1.bvx, frac),
      0,
      THREE.MathUtils.lerp(f0.bvz, f1.bvz, frac)
    );
    this.updateBallVisuals();

    for (let i = 0; i < this.players.length && i < f0.players.length; i++) {
      const pl = this.players[i];
      const pf0 = f0.players[i];
      const pf1 = f1.players[i] || pf0;
      pl.emoteTimer = 0;
      pl.celebType = null;
      pl.isRagdoll = false;
      pl.getUpTimer = 0;

      pl.pos.set(
        THREE.MathUtils.lerp(pf0.x, pf1.x, frac),
        THREE.MathUtils.lerp(pf0.y, pf1.y, frac),
        THREE.MathUtils.lerp(pf0.z, pf1.z, frac)
      );
      pl.prevPos.copy(pl.pos);
      pl.visualPos.copy(pl.pos);

      let yDiff = pf1.yaw - pf0.yaw;
      while (yDiff > Math.PI) yDiff -= Math.PI * 2;
      while (yDiff < -Math.PI) yDiff += Math.PI * 2;
      pl.yaw = pf0.yaw + yDiff * frac;

      pl.vel.set(
        THREE.MathUtils.lerp(pf0.vx, pf1.vx, frac),
        0,
        THREE.MathUtils.lerp(pf0.vz, pf1.vz, frac)
      );
      pl.onGround = pf0.onGround !== undefined ? pf0.onGround : pf0.y < 0.1;
      pl.isCharging = !!pf0.isCharging;
      pl.kickCharge = pf0.kickCharge || 0;
      pl.kickShotType = pf0.kickShotType || 'normal';
      pl.isSliding = !!pf0.isSliding;

      const blendAction = (a, b) => (a > 0 && b > 0 ? THREE.MathUtils.lerp(a, b, frac) : b > a ? b : a);
      pl.kickAnimTimer = blendAction(pf0.kickAnimTimer || 0, pf1.kickAnimTimer || 0);
      pl.passAnimTimer = blendAction(pf0.passAnimTimer || 0, pf1.passAnimTimer || 0);
      pl.acrobatTimer = blendAction(pf0.acrobatTimer || 0, pf1.acrobatTimer || 0);
      if (pl.acrobatTimer > 0) {
        pl.acrobatType = pf1.acrobatType || pf0.acrobatType;
        pl.acrobatDuration = pf1.acrobatDuration || pf0.acrobatDuration || 0.72;
      }
      pl.skillTimer = blendAction(pf0.skillTimer || 0, pf1.skillTimer || 0);
      if (pl.skillTimer > 0) {
        pl.skillType = pf1.skillType || pf0.skillType;
        pl.skillDuration = pf1.skillDuration || pf0.skillDuration || 0.65;
      }
      pl.diveTimer = blendAction(pf0.diveTimer || 0, pf1.diveTimer || 0);
      if (pl.diveTimer > 0) pl.diveDir = pf0.diveDir || 1;

      pl.updateVisuals(frameDt * 0.62, this.simTime);
    }
  }

  skipReplay() {
    if (this.phase === 'replay') {
      this.endGoalOrReplay();
    } else if (this.phase === 'goal' && this.goalTimer < this.config.celebration.duration - 1.0) {
      this.startGoalReplay();
    }
  }

  endGoalOrReplay() {
    this._replayFrames = [];
    this._replayBuffer = [];
    this.replayProgress = 0;
    this.celebrationLabel = null;
    if (this.matchTimeLeft <= 0 && !this.isPractice) {
      if (this.currentHalf < this.totalHalves) {
        this.startHalftime();
      } else {
        this.finishMatch();
      }
    } else {
      this.resetKickoff();
      this.phase = this.isPractice ? 'playing' : 'kickoff';
      this.kickoffTimer = this.isPractice ? 0 : 1.3;
      this.lastGoalInfo = null;
      sound.playWhistle('short');
      if (this.mpRole === 'host') {
        this.mpRoom?.broadcastEvent('kickoff', { score: { ...this.score } });
      }
      this.emitHud();
    }
  }

  startHalftime() {
    this.phase = 'halftime';
    this.halftimeTimer = 6.0;
    this.lastGoalInfo = null;
    sound.playWhistle('short');
    if (this.mpRole === 'host') {
      this.mpRoom?.broadcastEvent('halftime', { score: { ...this.score } });
    }
    this.emitHud();
  }

  startSecondHalf() {
    if (this.phase !== 'halftime') return;
    if (this.mpRole === 'client') return;
    this.currentHalf = 2;
    this.matchTimeLeft = this.halfDuration;
    this.resetKickoff();
    this.phase = 'kickoff';
    this.kickoffTimer = 1.4;
    this.lastGoalInfo = null;
    sound.playWhistle('short');
    if (this.mpRole === 'host') {
      this.mpRoom?.broadcastEvent('kickoff2', { score: { ...this.score }, half: 2, matchTimeLeft: this.matchTimeLeft });
    }
    this.emitHud();
  }

  respawnBall() {
    this.ball.pos.set(0, 1.4, 0);
    this.ball.prevPos.copy(this.ball.pos);
    this.ball.visualPos.copy(this.ball.pos);
    this.ball.vel.set(0, 0, 0);
    this.ball.spin.set(0, 0, 0);
    this.particles.reset();
    sound.playBounce(0.6);
  }

  requestPointerLock() {
    if (this.phase === 'lobby' || this.phase === 'fulltime' || this.settings.cameraMode !== 'follow') return;
    sound.init();
    if (this.renderer.domElement.requestPointerLock) {
      try {
        const res = this.renderer.domElement.requestPointerLock();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      } catch {
        // Ignore in embedded webview
      }
    }
  }

  clearPlayers() {
    for (const p of this.players) p.dispose(this.scene);
    this.players = [];
    this.humanPlayer = null;
    // Keep cached GLB model so restarts attach instantaneously without re-fetching 4.3MB!
    if (!this.glbData) {
      loadJugadorGLB()
        .then((data) => {
          if (this.disposed) return;
          this.glbData = data;
          this.players.forEach((p) => p.attachGlbModel(data));
        })
        .catch(() => {});
    }
  }

  getFormationPositions(team, perTeam, hasKeeper) {
    const dir = team === 'blue' ? -1 : 1;
    const halfL = this.config.pitch.length / 2;
    const out = [];

    if (perTeam === 1) {
      out.push({ pos: new THREE.Vector3(dir * 26, 0, 0), isKeeper: false, role: 'center' });
      if (hasKeeper) out.push({ pos: new THREE.Vector3(dir * (halfL - 6.0), 0, 0), isKeeper: true, role: 'gk' });
    } else if (perTeam === 3) {
      out.push({ pos: new THREE.Vector3(dir * 26, 0, 0), isKeeper: false, role: 'center' });
      out.push({ pos: new THREE.Vector3(dir * 70, 0, -34), isKeeper: false, role: 'left' });
      out.push({ pos: new THREE.Vector3(dir * (halfL - 6.0), 0, 0), isKeeper: true, role: 'gk' });
    } else if (perTeam === 5) {
      out.push({ pos: new THREE.Vector3(dir * 24, 0, 0), isKeeper: false, role: 'center' });
      out.push({ pos: new THREE.Vector3(dir * 54, 0, -44), isKeeper: false, role: 'left' });
      out.push({ pos: new THREE.Vector3(dir * 54, 0, 44), isKeeper: false, role: 'right' });
      out.push({ pos: new THREE.Vector3(dir * 96, 0, 0), isKeeper: false, role: 'cb' });
      out.push({ pos: new THREE.Vector3(dir * (halfL - 6.0), 0, 0), isKeeper: true, role: 'gk' });
    } else {
      // EPIC 8v8 FORMATION scaled cleanly to pitch dimensions!
      const halfW = this.config.pitch.width / 2;
      const sx = halfL / 145;
      const sz = halfW / 90;
      const zSign = team === 'blue' ? -1 : 1;
      out.push({ pos: new THREE.Vector3(dir * 24 * sx, 0, 0), isKeeper: false, role: 'center' });                 // ST / DC
      out.push({ pos: new THREE.Vector3(dir * 32 * sx, 0, zSign * 52 * sz), isKeeper: false, role: 'left' });    // LW / EI
      out.push({ pos: new THREE.Vector3(dir * 32 * sx, 0, -zSign * 52 * sz), isKeeper: false, role: 'right' });  // RW / ED
      out.push({ pos: new THREE.Vector3(dir * 68 * sx, 0, zSign * 28 * sz), isKeeper: false, role: 'cm_l' });    // CM L
      out.push({ pos: new THREE.Vector3(dir * 68 * sx, 0, -zSign * 28 * sz), isKeeper: false, role: 'cm_r' });   // CM R
      out.push({ pos: new THREE.Vector3(dir * 104 * sx, 0, zSign * 36 * sz), isKeeper: false, role: 'cb_l' });   // CB L
      out.push({ pos: new THREE.Vector3(dir * 104 * sx, 0, -zSign * 36 * sz), isKeeper: false, role: 'cb_r' });  // CB R
      out.push({ pos: new THREE.Vector3(dir * (halfL - 6.0), 0, 0), isKeeper: true, role: 'gk' });               // GK
    }
    return out;
  }

  setLockerState({ studioMode = false, equipped = null, kitTeam = null } = {}) {
    this.lockerStudioMode = !!studioMode;
    if (equipped) {
      this.equipped = equipped;
      this.goalFxStyle = equipped.goalFx || 'fx_confetti';
      this.lobbyHero?.setAccessories(equipped);
      this.humanPlayer?.setAccessories(equipped);
    }
    if (kitTeam && kitTeam !== this._lastLobbyKit && this.phase === 'lobby') {
      this._lastLobbyKit = kitTeam;
      this.spawnLobbyHero(kitTeam);
    }
    if (this.pedestalGroup) this.pedestalGroup.visible = this.lockerStudioMode;
  }

  rotateHero(deltaYaw) {
    this.heroManualYaw += deltaYaw;
  }

  clearLobbyHero() {
    if (this.lobbyHero) {
      this.lobbyHero.dispose(this.scene);
      this.lobbyHero = null;
    }
    if (this.lobbyBall) {
      this.scene.remove(this.lobbyBall);
      this.lobbyBall = null;
    }
    if (this.pedestalGroup) {
      this.scene.remove(this.pedestalGroup);
      this.pedestalGroup = null;
    }
  }

  spawnLobbyHero(forceTeam = null) {
    this.clearLobbyHero();
    const heroTeam = forceTeam || this.settings.team || 'red';
    const tc = this.teams[heroTeam] || this.teams.red;
    const isGk = this.settings.position === 'gk';
    const hero = new RagdollPlayer({
      id: 'lobby_hero',
      name: this.settings.playerName || 'PRO_PLAYER99',
      team: heroTeam,
      teamConfig: tc,
      isHuman: false,
      isKeeper: isGk,
      number: isGk ? 1 : 9,
      skinColor: this.settings.skinTone,
      hairStyle: this.settings.hairStyle,
      hairColor: this.settings.hairColor,
      spawnPos: new THREE.Vector3(24, 0, 26),
      config: this.config,
    });
    hero.isLobbyHero = true;
    hero.ring.visible = false;
    hero.yaw = -0.34 + this.heroManualYaw;
    hero.targetYaw = hero.yaw;
    if (this.equipped) hero.setAccessories(this.equipped);
    if (this.glbData) hero.attachGlbModel(this.glbData);
    this.scene.add(hero.root);
    this.lobbyHero = hero;

    // Glowing FC27 metallic circular studio pedestal
    const ped = new THREE.Group();
    ped.position.set(24, 0.02, 26);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(2.65, 2.85, 0.14, 36),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.25, metalness: 0.85 })
    );
    ped.add(base);
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.45, 0.06, 8, 48),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.8, 2.0), toneMapped: false })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.09;
    ped.add(glowRing);
    ped.visible = this.lockerStudioMode;
    this.scene.add(ped);
    this.pedestalGroup = ped;

    // Official match ball directly under the hero's lifted right foot!
    const ballR = this.config.ball.radius;
    const lBall = new THREE.Mesh(
      new THREE.SphereGeometry(ballR, 32, 24),
      this.ballMesh.material
    );
    lBall.castShadow = true;
    lBall.receiveShadow = true;
    lBall.position.set(23.26, ballR + 0.01, 27.17);
    this.scene.add(lBall);
    this.lobbyBall = lBall;
  }

  spawnDemoTeams() {
    this.clearPlayers();
    this.spawnLobbyHero();
    ['blue', 'red'].forEach((team) => {
      const tc = this.teams[team];
      const spots = this.getFormationPositions(team, 8, true);
      spots.forEach((spot, idx) => {
        const p = new RagdollPlayer({
          id: `${team}_demo_${idx}`,
          name: tc.botNames[idx % tc.botNames.length],
          team,
          teamConfig: tc,
          isHuman: false,
          isKeeper: spot.isKeeper,
          number: spot.isKeeper ? 1 : [10, 9, 11, 8, 7, 4, 5][idx % 7],
          skinColor: this.teams.skinTones[(idx + (team === 'red' ? 2 : 0)) % this.teams.skinTones.length],
          hairStyle: this.presets.hairs[(idx * 2 + (team === 'red' ? 1 : 0)) % this.presets.hairs.length].id,
          hairColor: this.presets.hairColors[(idx + (team === 'red' ? 3 : 0)) % this.presets.hairColors.length],
          spawnPos: spot.pos,
          config: this.config,
        });
        if (this.glbData) p.attachGlbModel(this.glbData);
        this.scene.add(p.root);
        this.players.push(p);
      });
    });
    this.resetBallCenter();
  }

  startMatch(overrides = {}) {
    sound.init();
    const mp = overrides.multiplayer || null;
    const cleanOverrides = { ...overrides };
    delete cleanOverrides.multiplayer;

    this.settings = { ...this.settings, ...cleanOverrides };
    this.mpRole = mp ? mp.role : null;
    this.mpRoom = mp ? mp.roomManager : null;
    this.mpRoomCode = mp ? (mp.roomCode || '') : '';
    this.mpLocalPeerId = mp ? (mp.localPeerId || '') : '';
    this.remoteInputs.clear();
    this.remoteActionQueue = [];
    this._mpInputAccum = 0;
    this._mpSnapAccum = 0;
    this._mpNetBall = null;
    this._mpNetPlayers.clear();

    this.clearLobbyHero();
    this.clearPlayers();
    this.particles.reset();

    const modeObj = this.presets.modes.find((m) => m.id === this.settings.mode) || this.presets.modes[0];
    this.applyPitchScaleForMode(modeObj.id);
    this.isPractice = !!modeObj.isPractice;
    this.score = { blue: 0, red: 0 };
    this.totalHalves = modeObj.id === '8v8' ? 2 : 1;
    this.currentHalf = 1;
    this.halfDuration = this.totalHalves === 2 ? Math.max(30, Math.round(this.settings.duration / 2)) : this.settings.duration;
    this.matchTimeLeft = this.halfDuration;
    this.matchElapsed = 0;
    this.halftimeTimer = 0;
    this.lastGoalInfo = null;
    this.lastTouchPlayer = null;
    this.prevTouchPlayer = null;
    this.prevTouchTeam = null;
    this.lastPassTime = -10;
    this.lastTouchTime = -10;
    this.matchStats = { goals: 0, assists: 0, saves: 0, passes: 0, tackles: 0, shotsOnTarget: 0 };
    this.manualCurve = 0;

    if (mp?.lineup) {
      for (const t of ['blue', 'red']) {
        const mine = mp.lineup[t]?.find((s) => s.peerId && s.peerId === this.mpLocalPeerId);
        if (mine) {
          this.settings.team = t;
          this.settings.position = mine.role || 'center';
          break;
        }
      }
    }

    const teamsToSpawn = ['blue', 'red'];
    teamsToSpawn.forEach((team) => {
      const tc = this.teams[team];
      const isPlayerTeam = team === this.settings.team;
      let spots = this.getFormationPositions(team, modeObj.perTeam, modeObj.hasKeeper);
      if (this.isPractice && !isPlayerTeam) {
        const dir = team === 'blue' ? -1 : 1;
        spots = [{ pos: new THREE.Vector3(dir * (this.config.pitch.length / 2 - 6.0), 0, 0), isKeeper: true, role: 'gk' }];
      } else if (this.isPractice && isPlayerTeam) {
        const dir = team === 'blue' ? -1 : 1;
        const wantGk = this.settings.position === 'gk';
        const zSign = team === 'blue' ? -1 : 1;
        const zOff = this.settings.position === 'left' ? zSign * 36 : this.settings.position === 'right' ? -zSign * 36 : 0;
        spots = [{ pos: new THREE.Vector3(wantGk ? dir * (this.config.pitch.length / 2 - 6.0) : dir * 18, 0, zOff), isKeeper: wantGk, role: this.settings.position }];
      }

      // Pick the exact locked human slot matching the user's chosen Position / Side (no player switching!)
      let humanSpotIdx = 0;
      if (isPlayerTeam) {
        const desiredPos = this.settings.position || 'center';
        const exact = spots.findIndex((s) => s.role === desiredPos);
        if (exact >= 0) humanSpotIdx = exact;
        else if (desiredPos === 'gk') {
          const gkIdx = spots.findIndex((s) => s.isKeeper);
          if (gkIdx >= 0) humanSpotIdx = gkIdx;
        }
      }

      spots.forEach((spot, idx) => {
        const slot = mp?.lineup?.[team]?.[idx] || null;
        const makeHuman = slot ? (slot.peerId === this.mpLocalPeerId) : (isPlayerTeam && idx === humanSpotIdx);
        const isRemoteHuman = !!(slot && !slot.isBot && slot.peerId !== this.mpLocalPeerId);
        const p = new RagdollPlayer({
          id: slot ? slot.id : (makeHuman ? 'human' : `${team}_${idx}`),
          name: slot ? slot.name : (makeHuman ? (this.settings.playerName.trim() || 'Jugador10') : tc.botNames[idx % tc.botNames.length]),
          team,
          teamConfig: tc,
          isHuman: makeHuman,
          isKeeper: slot ? slot.isKeeper : spot.isKeeper,
          number: slot ? slot.number : (spot.isKeeper ? 1 : makeHuman ? (this.settings.position === 'left' ? 11 : this.settings.position === 'right' ? 7 : 9) : [9, 11, 7, 8, 10, 4, 5][idx % 7]),
          skinColor: slot?.skinTone || (makeHuman
            ? this.settings.skinTone
            : this.teams.skinTones[(idx + (team === 'red' ? 3 : 1)) % this.teams.skinTones.length]),
          hairStyle: slot?.hairStyle || (makeHuman
            ? this.settings.hairStyle
            : this.presets.hairs[(idx * 2 + (team === 'red' ? 1 : 0)) % this.presets.hairs.length].id),
          hairColor: slot?.hairColor || (makeHuman
            ? this.settings.hairColor
            : this.presets.hairColors[(idx + (team === 'red' ? 2 : 0)) % this.presets.hairColors.length]),
          spawnPos: spot.pos,
          config: this.config,
        });
        p.peerId = slot?.peerId || null;
        p.isRemoteHuman = isRemoteHuman;
        p.isBot = slot ? !!slot.isBot : !makeHuman;
        p.slotRole = slot?.role || spot.role;
        if (this.glbData) p.attachGlbModel(this.glbData);
        if (slot?.equipped) p.setAccessories?.(slot.equipped);
        else if (makeHuman && this.equipped) p.setAccessories?.(this.equipped);
        this.scene.add(p.root);
        this.players.push(p);
        if (makeHuman) this.humanPlayer = p;
      });
    });

    this.camYaw = this.settings.team === 'blue' ? Math.PI / 2 : -Math.PI / 2;
    this.camPitch = 0.14;
    this.mouseLookEnabled = false;
    this.curveLatched = false;
    this.manualCurve = 0;
    this.gkAim = { x: 0, y: 0 };
    this._gkDoveOnHold = false;
    if (this.settings.cameraMode === 'first') {
      this.settings.cameraMode = 'follow';
    }
    this._camSmoothY = 0;
    this._camLookPos.set(0, 2, 0);
    this.bufferedAction = null;
    this.lastManualCamTime = -10;
    this.lastShotSpeed = 0;
    this.shotSpeedTimer = 0;

    this.resetKickoff();
    this.phase = this.isPractice ? 'playing' : 'kickoff';
    this.kickoffTimer = this.isPractice ? 0 : 1.4;
    if (!this.isPractice) sound.playWhistle('short');
    this.emitHud();
  }

  returnToLobby() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.mpRole = null;
    this.mpRoom = null;
    this.mpRoomCode = '';
    this.mpLocalPeerId = '';
    this.remoteInputs.clear();
    this.remoteActionQueue = [];
    this._mpNetBall = null;
    this._mpNetPlayers.clear();
    this.phase = 'lobby';
    this.score = { blue: 0, red: 0 };
    this.currentHalf = 1;
    this.totalHalves = 1;
    this.halftimeTimer = 0;
    this.lastGoalInfo = null;
    this.particles.reset();
    this.applyPitchScaleForMode('5v5');
    this.spawnDemoTeams();
    this.emitHud();
  }

  // --- ONLINE P2P MULTIPLAYER SYNC HELPERS ---

  _mpDispatch(action, localFn, payload = {}) {
    if (this.mpRole === 'client') {
      this.mpRoom?.sendAction(action, payload);
      return;
    }
    localFn?.();
  }

  handleRemoteInput(peerId, pkt) {
    if (this.mpRole !== 'host' || !peerId) return;
    this.remoteInputs.set(peerId, { ...pkt, ts: this.simTime });
  }

  handleRemoteAction(peerId, pkt) {
    if (this.mpRole !== 'host' || !peerId || !pkt?.a) return;
    this.remoteActionQueue.push({ peerId, a: pkt.a, d: pkt.d || {} });
  }

  executeRemoteAction(p, a, d = {}) {
    if (!p) return;
    switch (a) {
      case 'skipReplay':
        this.skipReplay();
        break;
      case 'jump':
        this.doJump(p);
        if (d.gkCatch) p.gkCatchWindow = 0.5;
        break;
      case 'gkDive':
        this.doKeeperDive(p, d.x ?? null, d.y ?? 0, true);
        break;
      case 'gkClear':
        this.doKeeperClear(p);
        break;
      case 'gkPunt':
        this.doKeeperPunt(p);
        break;
      case 'pass':
        this.doGroundPass(p, !!d.through, !!d.driven, !!d.lobbed, d.power ?? null);
        break;
      case 'passStart':
        this.startPassCharge(p, !!d.through, !!d.driven, !!d.lobbed);
        break;
      case 'passRelease':
        this.releasePass(p);
        break;
      case 'fakeShot':
        this.doFakeShot(p);
        break;
      case 'callPass':
        this.callForBall(p);
        break;
      case 'kickStart':
        this.startKickCharge(p, !!d.isLob, d.shotType || null);
        break;
      case 'kickRelease':
        this.releaseKick(p);
        break;
      case 'kickCancel':
        this.cancelKickCharge(p);
        break;
      case 'acrobat':
        this.executeAcrobaticShot(p, d.type || 'bicycle');
        break;
      case 'poke':
        this.doPoke(p);
        break;
      case 'tackle':
        this.doSlideTackle(p);
        break;
      case 'skill':
        this.doSkillMove(p, d.skill || null);
        break;
      case 'knockOn':
        this.doKnockOn(p);
        break;
      case 'timed':
        this.resolveTimedFinishing(p);
        break;
      case 'emote': {
        if (!p.isRagdoll) {
          p.emoteTimer = 1.4;
          p.celebType = d.type || 'cel_siu';
          sound.playPassCall();
        }
        break;
      }
      default:
        break;
    }
  }

  buildClientInputPacket() {
    const p = this.humanPlayer;
    if (!p) return null;
    const gp = this.getActiveGamepad();
    const move = this.getHumanMoveDir(p);
    const sp =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      !!(gp && (gp.buttons[7]?.value > 0.25 || gp.buttons[7]?.pressed));
    const lt = this.keys.has('KeyR') || !!(gp && (gp.buttons[6]?.value > 0.3 || gp.buttons[6]?.pressed));
    const rb = this.keys.has('KeyF') || !!(gp && gp.buttons[5]?.pressed);
    const lb = this.keys.has('KeyE') || !!(gp && gp.buttons[4]?.pressed);
    const gks = (this.keys.has('KeyX') || !!(gp && gp.buttons[2]?.pressed)) && p.isKeeper && this.isPlayerInOwnBox(p);
    let lat = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) lat -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) lat += 1;
    if (gp && Math.abs(gp.axes[0]) > 0.16) lat = gp.axes[0];
    return {
      mx: +move.x.toFixed(3),
      mz: +move.z.toFixed(3),
      sp: sp ? 1 : 0,
      lt: lt ? 1 : 0,
      rb: rb ? 1 : 0,
      lb: lb ? 1 : 0,
      gks: gks ? 1 : 0,
      cy: +this.camYaw.toFixed(3),
      cp: +this.camPitch.toFixed(3),
      lat: +lat.toFixed(3),
      mc: +this.manualCurve.toFixed(2),
      cl: this.curveLatched ? 1 : 0,
    };
  }

  applyMultiplayerSnapshot(snap) {
    if (this.mpRole !== 'client' || !snap || snap.t !== 'snap') return;
    if (snap.ph && snap.ph !== this.phase) {
      if (snap.ph === 'playing' && this.phase === 'kickoff') sound.playWhistle('short');
      this.phase = snap.ph;
    }
    if (snap.sc) this.score = { blue: snap.sc[0], red: snap.sc[1] };
    if (typeof snap.tm === 'number') this.matchTimeLeft = snap.tm;
    if (typeof snap.gt === 'number') this.goalTimer = snap.gt;
    if (typeof snap.ch === 'number') this.currentHalf = snap.ch;
    if (typeof snap.th === 'number') this.totalHalves = snap.th;
    if (typeof snap.hd === 'number') this.halfDuration = snap.hd;
    if (typeof snap.ht === 'number') this.halftimeTimer = snap.ht;

    if (snap.b) {
      this._mpNetBall = {
        x: snap.b[0],
        y: snap.b[1],
        z: snap.b[2],
        vx: snap.b[3],
        vy: snap.b[4],
        vz: snap.b[5],
        carrierId: snap.bc || null,
      };
      this.ballCarrier = snap.bc ? (this.players.find((pl) => pl.id === snap.bc) || null) : null;
    }

    if (Array.isArray(snap.p)) {
      for (const arr of snap.p) {
        const id = arr[0];
        this._mpNetPlayers.set(id, {
          x: arr[1],
          y: arr[2],
          z: arr[3],
          yaw: arr[4],
          vx: arr[5],
          vz: arr[6],
          flags: arr[7] || 0,
          charge: arr[8] || 0,
          shotType: arr[9] || 'normal',
          celeb: arr[10] || null,
        });
      }
    }
  }

  applyMultiplayerEvent(pkt) {
    if (this.mpRole !== 'client' || !pkt || pkt.t !== 'ev') return;
    const d = pkt.d || {};
    if (pkt.k === 'goal') {
      if (d.score) this.score = d.score;
      this.lastGoalInfo = d.info || this.lastGoalInfo;
      this.celebrationLabel = d.celebrationLabel || 'SIUUU!';
      this.phase = 'goal';
      this.goalTimer = this.config.celebration.duration;
      this.stadium.setCrowdExcitement(1.0);
      const tc = this.teams[d.scoringTeam || 'blue'];
      this.particles.emitGoalConfetti((d.goalSide || 1) * (this.config.pitch.length / 2), this.config.pitch.width, [tc.primary, tc.accent]);
      sound.playWhistle('goal');
      sound.playGoalHorn();
      this.shakeIntensity = 0.48;
      this.emitHud();
    } else if (pkt.k === 'kickoff') {
      this.phase = 'kickoff';
      this.kickoffTimer = 1.3;
      this.lastGoalInfo = null;
      this.celebrationLabel = null;
      this.particles.reset();
      sound.playWhistle('short');
      this.emitHud();
    } else if (pkt.k === 'halftime') {
      if (d.score) this.score = d.score;
      this.phase = 'halftime';
      this.halftimeTimer = 6.0;
      this.lastGoalInfo = null;
      sound.playWhistle('short');
      this.emitHud();
    } else if (pkt.k === 'kickoff2') {
      if (d.score) this.score = d.score;
      this.currentHalf = 2;
      this.matchTimeLeft = d.matchTimeLeft || this.halfDuration;
      this.phase = 'kickoff';
      this.kickoffTimer = 1.4;
      this.lastGoalInfo = null;
      sound.playWhistle('short');
      this.emitHud();
    } else if (pkt.k === 'fulltime') {
      if (d.score) this.score = d.score;
      this.finishMatch();
    } else if (pkt.k === 'toast' && d.label) {
      this.skillToast = { label: d.label, expires: this.simTime + 1.3 };
    }
  }

  emitHostSnapshot() {
    if (this.mpRole !== 'host' || !this.mpRoom) return;
    const b = this.ball;
    const snap = {
      t: 'snap',
      ph: this.phase,
      sc: [this.score.blue, this.score.red],
      tm: +this.matchTimeLeft.toFixed(1),
      gt: +this.goalTimer.toFixed(2),
      ch: this.currentHalf,
      th: this.totalHalves,
      hd: this.halfDuration,
      ht: +this.halftimeTimer.toFixed(1),
      bc: this.ballCarrier?.id || null,
      b: [
        +b.pos.x.toFixed(2),
        +b.pos.y.toFixed(2),
        +b.pos.z.toFixed(2),
        +b.vel.x.toFixed(1),
        +b.vel.y.toFixed(1),
        +b.vel.z.toFixed(1),
      ],
      p: this.players.map((pl) => {
        const flags =
          (pl.isCharging ? 1 : 0) |
          (pl.isRagdoll ? 2 : 0) |
          (pl.isSliding ? 4 : 0) |
          (pl.isGkSpread ? 8 : 0) |
          (pl.kickAnimTimer > 0 ? 16 : 0) |
          (pl.passAnimTimer > 0 ? 32 : 0) |
          (pl.diveTimer > 0 ? 64 : 0) |
          (pl.skillTimer > 0 ? 128 : 0) |
          (pl.emoteTimer > 0 ? 256 : 0);
        return [
          pl.id,
          +pl.pos.x.toFixed(2),
          +pl.pos.y.toFixed(2),
          +pl.pos.z.toFixed(2),
          +pl.yaw.toFixed(3),
          +pl.vel.x.toFixed(1),
          +pl.vel.z.toFixed(1),
          flags,
          pl.isCharging ? +pl.kickCharge.toFixed(2) : 0,
          pl.isCharging ? (pl.kickShotType || 'normal') : 'normal',
          pl.emoteTimer > 0 ? (pl.celebType || 'cel_siu') : null,
        ];
      }),
    };
    this.mpRoom.broadcastSnapshot(snap);
  }

  resetBallCenter() {
    this.ballCarrier = null;
    this.stealCooldown = 0;
    this.bufferedAction = null;
    this.ball.pos.set(0, this.ball.radius + 0.14, 0);
    this.ball.prevPos.copy(this.ball.pos);
    this.ball.visualPos.copy(this.ball.pos);
    this.ball.vel.set(0, 0, 0);
    this.ball.spin.set(0, 0, 0);
  }

  resetKickoff() {
    this.resetBallCenter();
    this.players.forEach((p) => p.reset(p.homePos));
    this.particles.trailHistory = [];
    if (this.humanPlayer) this.humanPlayer.root.visible = true;
  }

  switchControlledPlayer() {
    // Player switching disabled — player stays locked to their chosen side / goalkeeper role!
    return;
  }

  bindEvents() {
    this._onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer?.setSize(w, h);
      this.bloomPass?.resolution?.set(w, h);
    };

    this._onGamepadConnected = (e) => {
      this.gamepadConnected = true;
      this.gamepadName = e.gamepad?.id || 'Controller';
      this.lastInputDevice = 'gamepad';
      this.emitHud();
    };

    this._onGamepadDisconnected = () => {
      this.gamepadConnected = false;
      this.gamepadName = '';
      this.lastInputDevice = 'keyboard';
      this.emitHud();
    };

    this._onKeyDown = (e) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      const code = e.code;
      this.keys.add(code);
      this.lastInputDevice = 'keyboard';

      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        e.preventDefault();
      }
      if (this.phase === 'replay') {
        if ((code === 'Space' || code === 'Enter') && !e.repeat) {
          this._mpDispatch('skipReplay', () => this.skipReplay());
        }
        return;
      }
      if (this.phase === 'halftime') {
        if ((code === 'Space' || code === 'Enter') && !e.repeat) {
          this.startSecondHalf();
        }
        return;
      }
      if (this.phase !== 'playing' && this.phase !== 'kickoff') return;
      const p = this.humanPlayer;
      if (!p) return;

      if (code === 'KeyL' && !e.repeat) this.toggleShiftLock();
      if (code === 'KeyV' && !e.repeat) this.toggleCameraMode();
      // Ragdoll Soccer Roblox movement: Space is strictly Jump / Header (never accidental shot!)
      if (code === 'Space' && !e.repeat) {
        if (p.isKeeper && this.isPlayerInOwnBox(p) && this.ballCarrier !== p) {
          if (this.gkAim.x !== 0 || this.gkAim.y !== 0) {
            const ax = this.gkAim.x;
            const ay = this.gkAim.y;
            this._mpDispatch('gkDive', () => this.doKeeperDive(p, ax, ay, true), { x: ax, y: ay });
          } else {
            this._mpDispatch('jump', () => { this.doJump(p); p.gkCatchWindow = 0.5; }, { gkCatch: true });
          }
        } else {
          this._mpDispatch('jump', () => this.doJump(p));
        }
      }
      if (code === 'KeyJ' && !e.repeat) {
        if (p.isKeeper && this.isPlayerInOwnBox(p) && this.ballCarrier !== p) {
          if (this.gkAim.x !== 0 || this.gkAim.y !== 0) {
            const ax = this.gkAim.x;
            const ay = this.gkAim.y;
            this._mpDispatch('gkDive', () => this.doKeeperDive(p, ax, ay, true), { x: ax, y: ay });
          } else {
            this._mpDispatch('jump', () => { this.doJump(p); p.gkCatchWindow = 0.5; }, { gkCatch: true });
          }
        } else if (p.isCharging && p.kickShotType !== 'pass' && p.kickShotType !== 'through') {
          // FIFA 22 Fake Shot (B -> A / Click -> J): cancels shot with slick cut feint!
          this._mpDispatch('fakeShot', () => this.doFakeShot(p));
        } else if (this.ballCarrier && this.ballCarrier.team === p.team && this.ballCarrier !== p) {
          this._mpDispatch('callPass', () => this.callForBall(p));
        } else {
          const driven = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
          this._mpDispatch('passStart', () => this.startPassCharge(p, false, driven, false), { through: false, driven, lobbed: false });
        }
      }
      if (code === 'KeyU' && !e.repeat) {
        const driven = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        const lobbed = e.altKey;
        this._mpDispatch('passStart', () => this.startPassCharge(p, true, driven, lobbed), { through: true, driven, lobbed });
      }
      if (code === 'KeyC' && !e.repeat) {
        if (p.isKeeper && this.isPlayerInOwnBox(p)) {
          if (this.ballCarrier === p) this._mpDispatch('gkPunt', () => this.doKeeperPunt(p));
          else this._mpDispatch('gkClear', () => this.doKeeperClear(p));
        } else {
          this._mpDispatch('kickStart', () => this.startKickCharge(p, true, 'cross'), { isLob: true, shotType: 'cross' });
        }
      }
      if (code === 'KeyP' && !e.repeat) {
        if (this.timedWindow && this.settings.timedFinishing) {
          this._mpDispatch('timed', () => this.resolveTimedFinishing());
        } else {
          this._mpDispatch('kickStart', () => this.startKickCharge(p, false, 'powerShot'), { isLob: false, shotType: 'powerShot' });
        }
      }
      if (code === 'KeyR' && p.isCharging) this._mpDispatch('kickCancel', () => this.cancelKickCharge(p));
      if (code === 'KeyF' && !e.repeat) {
        if (p.isKeeper && this.isPlayerInOwnBox(p)) {
          p.isGkSpread = true;
        } else if (this.ballCarrier !== p) {
          this._mpDispatch('poke', () => this.doPoke(p));
        }
      }
      // Double-tap Shift while possessing ball = FIFA Heavy Knock-On Touch!
      if ((code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat && this.ballCarrier === p && !p.isKeeper) {
        if (this.simTime - this._lastSprintTap < 0.28) {
          this._mpDispatch('knockOn', () => this.doKnockOn(p));
        }
        this._lastSprintTap = this.simTime;
      }
      // FC 27 Goalkeeper manual dive with arrows inside own box!
      if (p.isKeeper && this.isPlayerInOwnBox(p)) {
        if (code === 'ArrowLeft' && !e.repeat) {
          this.gkAim = { x: -1, y: (this.keys.has('ArrowUp') || this.keys.has('KeyW')) ? 1 : -1 };
          const ay = this.gkAim.y;
          this._mpDispatch('gkDive', () => this.doKeeperDive(p, -1, ay, true), { x: -1, y: ay });
        }
        if (code === 'ArrowRight' && !e.repeat) {
          this.gkAim = { x: 1, y: (this.keys.has('ArrowUp') || this.keys.has('KeyW')) ? 1 : -1 };
          const ay = this.gkAim.y;
          this._mpDispatch('gkDive', () => this.doKeeperDive(p, 1, ay, true), { x: 1, y: ay });
        }
        if (code === 'ArrowDown' && !e.repeat) {
          this.gkAim = { x: 0, y: -1 };
          this._mpDispatch('gkDive', () => this.doKeeperDive(p, 0, -1, true), { x: 0, y: -1 });
        }
        if (code === 'ArrowUp' && !e.repeat && (this.keys.has('ArrowLeft') || this.keys.has('ArrowRight'))) {
          const sx = this.keys.has('ArrowLeft') ? -1 : 1;
          this.gkAim = { x: sx, y: 1 };
          this._mpDispatch('gkDive', () => this.doKeeperDive(p, sx, 1, true), { x: sx, y: 1 });
        }
      }
      // Slide tackle strictly on explicit X tap (or GK crouch spread inside box)
      if (code === 'KeyX' && !e.repeat) {
        if (p.isKeeper && this.isPlayerInOwnBox(p)) {
          p.isGkSpread = true;
        } else if (this.ballCarrier !== p) {
          this._mpDispatch('tackle', () => this.doSlideTackle(p));
        }
      }
      // Q toggles/latches curve mode cleanly on keyboard (or adjusts left curve gently)
      if (code === 'KeyQ' && !e.repeat && !p.isKeeper) {
        this.curveLatched = !this.curveLatched;
      }
      if (code === 'KeyG' && !e.repeat && !p.isKeeper) this._mpDispatch('callPass', () => this.callForBall(p));
      if (code === 'KeyZ' && !e.repeat) this._mpDispatch('skill', () => this.doSkillMove(p));
      if (code === 'Digit1' && !e.repeat) this._mpDispatch('skill', () => this.doSkillMove(p, 'stepover'), { skill: 'stepover' });
      if (code === 'Digit2' && !e.repeat) this._mpDispatch('skill', () => this.doSkillMove(p, 'roulette'), { skill: 'roulette' });
      if (code === 'Digit3' && !e.repeat) this._mpDispatch('skill', () => this.doSkillMove(p, 'elastico'), { skill: 'elastico' });
      if (code === 'Digit4' && !e.repeat) this._mpDispatch('skill', () => this.doSkillMove(p, 'rainbow'), { skill: 'rainbow' });
      if (code === 'Digit5' && !e.repeat) this._mpDispatch('acrobat', () => this.executeAcrobaticShot(p, 'bicycle'), { type: 'bicycle' });
      if (code === 'Digit6' && !e.repeat) this._mpDispatch('acrobat', () => this.executeAcrobaticShot(p, 'scorpion'), { type: 'scorpion' });
      if (code === 'KeyT') this._mpDispatch('emote', () => this.triggerEmote());
    };

    this._onKeyUp = (e) => {
      const code = e.code;
      this.keys.delete(code);
      const p = this.humanPlayer;
      if (this.mpRole === 'client') {
        if ((code === 'KeyJ' || code === 'KeyU') && p?.isCharging && (p.kickShotType === 'pass' || p.kickShotType === 'through')) {
          this.mpRoom?.sendAction('passRelease');
        } else if ((code === 'Space' || code === 'KeyC' || code === 'KeyP') && p?.isCharging) {
          this.mpRoom?.sendAction('kickRelease');
        }
        return;
      }
      if ((code === 'KeyJ' || code === 'KeyU') && p?.isCharging && (p.kickShotType === 'pass' || p.kickShotType === 'through')) {
        this.releasePass(p);
      }
      if (code === 'Space' && p?.isCharging && !p.kickIsLob) {
        this.releaseKick(p);
      }
      if (code === 'KeyC' && p?.isCharging && p.kickIsLob) {
        this.releaseKick(p);
      }
      if (code === 'KeyP' && p?.isCharging && p.kickShotType === 'powerShot') {
        this.releaseKick(p);
      }
    };

    this._onMouseDown = (e) => {
      if (e.target !== this.renderer.domElement) return;
      sound.init();
      this.lastInputDevice = 'keyboard';
      if (this.phase === 'lobby' || this.phase === 'fulltime') return;

      // Left-Click ALWAYS responds immediately on first click (never swallowed by pointerLock!)
      if (e.button === 0) {
        this.mouseDownLeft = true;
        if (this.humanPlayer && this.phase === 'playing') {
          const hp = this.humanPlayer;
          // 2nd tap during FIFA 22 Timed Finishing window!
          if (this.timedWindow && this.settings.timedFinishing) {
            this._mpDispatch('timed', () => this.resolveTimedFinishing());
            return;
          }
          if (hp.isKeeper && this.ballCarrier === hp) {
            this._mpDispatch('gkPunt', () => this.doKeeperPunt(hp));
            return;
          }
          const isChip = e.altKey;
          const isPower = (e.ctrlKey || this.keys.has('ControlLeft') || this.keys.has('ControlRight')) && !isChip;
          const isFlair = this.keys.has('KeyR');
          const isFinesse = !isChip && !isPower && (this.curveLatched || this.keys.has('KeyQ') || this.keys.has('KeyE') || Math.abs(this.manualCurve) > 0.14);
          const distToBall = hp.pos.distanceTo(this.ball.pos);
          // Pre-ball or on-ball Acrobatic shots (R+Click = Bicycle, Q/E+R+Click = Scorpion) & Aerial Headers BEFORE touching ball!
          if (isFlair && distToBall < 26.0) {
            const acroType = isFinesse ? 'scorpion' : 'bicycle';
            this._mpDispatch('acrobat', () => this.executeAcrobaticShot(hp, acroType), { type: acroType });
            return;
          }
          if (!isChip && !isPower && this.ballCarrier !== hp && this.ball.pos.y > 1.2 && distToBall < 24.0) {
            this._mpDispatch('acrobat', () => this.executeAcrobaticShot(hp, 'header'), { type: 'header' });
            return;
          }
          const isLowDriven = e.shiftKey && !isChip && !isFinesse && !isPower;
          const shotType = isPower ? 'powerShot' : isChip ? 'chip' : isLowDriven ? 'lowDriven' : isFinesse ? 'finesse' : 'normal';
          this._mpDispatch('kickStart', () => this.startKickCharge(hp, isChip, shotType), { isLob: isChip, shotType });
        }
      } else if (e.button === 2) {
        this.mouseDownRight = true;
        if (this.humanPlayer && this.phase === 'playing') {
          const hp = this.humanPlayer;
          if (hp.isCharging && hp.kickShotType !== 'pass' && hp.kickShotType !== 'through') {
            // FIFA 22 Fake Shot (B -> A / Left -> Right click)
            this._mpDispatch('fakeShot', () => this.doFakeShot(hp));
          } else {
            const driven = e.shiftKey || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
            this._mpDispatch('passStart', () => this.startPassCharge(hp, false, driven, false), { through: false, driven, lobbed: false });
          }
        }
      } else if (e.button === 1) {
        this.isDraggingCam = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    };

    this._onMouseUp = (e) => {
      if (e.button === 0) {
        this.mouseDownLeft = false;
        if (this.mpRole === 'client') {
          if (this.humanPlayer?.isCharging || this.phase === 'playing') {
            this.mpRoom?.sendAction('kickRelease');
          }
          return;
        }
        if (this.humanPlayer?.isCharging && !this.humanPlayer.kickIsLob && this.humanPlayer.kickShotType !== 'pass' && this.humanPlayer.kickShotType !== 'through') {
          this.releaseKick(this.humanPlayer);
        }
      } else if (e.button === 2) {
        this.mouseDownRight = false;
        if (this.mpRole === 'client') {
          if (this.humanPlayer?.isCharging && (this.humanPlayer.kickShotType === 'pass' || this.humanPlayer.kickShotType === 'through')) {
            this.mpRoom?.sendAction('passRelease');
          }
          return;
        }
        if (this.humanPlayer?.isCharging && (this.humanPlayer.kickShotType === 'pass' || this.humanPlayer.kickShotType === 'through')) {
          this.releasePass(this.humanPlayer);
        }
      } else if (e.button === 1) {
        this.isDraggingCam = false;
      }
    };

    this._onMouseMove = (e) => {
      if (this.phase === 'lobby' || this.settings.cameraMode !== 'follow') return;
      const sens = this.config.camera.mouseSensitivity * this.settings.sensitivity;
      // Camera ONLY orbits on explicit Mouse-Look (L toggle / pointerLock) OR Middle-Mouse drag.
      // Never auto-spins or hijacks vertical aim when the cursor rests off-center!
      if (this.pointerLocked || this.mouseLookEnabled) {
        this.camYaw -= e.movementX * sens;
        this.camPitch = THREE.MathUtils.clamp(
          this.camPitch + e.movementY * sens * 0.72,
          this.config.camera.pitchMin,
          this.config.camera.pitchMax
        );
        this.lastManualCamTime = this.simTime;
      } else if (this.isDraggingCam) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.camYaw -= dx * sens * 1.45;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens * 0.85, this.config.camera.pitchMin, this.config.camera.pitchMax);
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.lastManualCamTime = this.simTime;
      }
    };

    this._onWheel = (e) => {
      if (this.phase !== 'playing') return;
      // Gentle, latched curve control — release wheel and your curve stays set!
      this.curveLatched = true;
      this.manualCurve = THREE.MathUtils.clamp(this.manualCurve + (e.deltaY > 0 ? 0.1 : -0.1), -1, 1);
      if (this.humanPlayer) this.humanPlayer.kickCurve = this.manualCurve;
    };

    this._onContextMenu = (e) => {
      if (e.target === this.renderer.domElement) e.preventDefault();
    };

    this._onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.emitHud();
    };

    window.addEventListener('resize', this._onResize);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    this.renderer.domElement.addEventListener('mousedown', this._onMouseDown);
    this.renderer.domElement.addEventListener('contextmenu', this._onContextMenu);
    document.addEventListener('pointerlockchange', this._onPointerLockChange);
  }

  // --- GAMEPAD POLLING (Xbox / PlayStation / Generic) ---

  getActiveGamepad() {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    for (const gp of pads) {
      if (gp && gp.connected) return gp;
    }
    return null;
  }

  pollGamepad(dt) {
    const gp = this.getActiveGamepad();
    if (!gp) {
      if (this.gamepadConnected) {
        this.gamepadConnected = false;
        this.emitHud();
      }
      return;
    }

    if (!this.gamepadConnected) {
      this.gamepadConnected = true;
      this.gamepadName = gp.id || 'Controller';
      this.lastInputDevice = 'gamepad';
      this.emitHud();
    }

    const pressed = (idx) => !!gp.buttons[idx]?.pressed;
    const justPressed = (idx) => pressed(idx) && !this.prevPadButtons[idx];
    const justReleased = (idx) => !pressed(idx) && !!this.prevPadButtons[idx];

    // GAMEPAD MENU NAVIGATION (works cleanly on Lobby & Fulltime screens!)
    if (this.phase === 'lobby' || this.phase === 'fulltime') {
      const lx = gp.axes[0] ?? 0;
      const ly = gp.axes[1] ?? 0;
      const rx = gp.axes[2] ?? 0;
      // RS rotates the 3D hero player 360° on the Locker pedestal!
      if (this.phase === 'lobby' && Math.abs(rx) > 0.14) {
        this.heroManualYaw += rx * dt * 2.8;
      }
      if (this.lobbyPadMoveCooldown > 0) this.lobbyPadMoveCooldown -= dt;
      const emitNav = (action) => this.callbacks.onMenuPad?.(action);
      if (justPressed(12) || (ly < -0.58 && this.lobbyPadMoveCooldown <= 0)) { emitNav('up'); this.lobbyPadMoveCooldown = 0.22; }
      if (justPressed(13) || (ly > 0.58 && this.lobbyPadMoveCooldown <= 0)) { emitNav('down'); this.lobbyPadMoveCooldown = 0.22; }
      if (justPressed(14) || (lx < -0.58 && this.lobbyPadMoveCooldown <= 0)) { emitNav('left'); this.lobbyPadMoveCooldown = 0.22; }
      if (justPressed(15) || (lx > 0.58 && this.lobbyPadMoveCooldown <= 0)) { emitNav('right'); this.lobbyPadMoveCooldown = 0.22; }
      if (justPressed(0)) emitNav('confirm'); // A / X
      if (justPressed(1)) emitNav('back');    // B / Circle
      if (justPressed(2)) emitNav('quick');   // X / Square
      if (justPressed(4)) emitNav('prevTab'); // LB / L1
      if (justPressed(5)) emitNav('nextTab'); // RB / R1
      this.prevPadButtons = gp.buttons.map((b) => b.pressed);
      return;
    }

    const p = this.humanPlayer;
    if (this.phase === 'replay') {
      if (justPressed(0) || justPressed(1) || justPressed(2)) {
        this.skipReplay();
      }
      this.prevPadButtons = gp.buttons.map((b) => b.pressed);
      return;
    }
    if (!p || this.phase !== 'playing') {
      this.prevPadButtons = gp.buttons.map((b) => b.pressed);
      return;
    }

    // SWAPPED LB / RB per user request:
    // - LB (buttons[4]): Finesse Effect / Curve Latch + Driven Pass + Teammate Contain!
    // - RB (buttons[5]): Chip Shot + Lobbed Through Ball + Skill Move Modifier (RB + RS)!
    const lbHeld = pressed(4); // L1 / LB: Curve/Finesse & Driven & Contain
    const rbHeld = pressed(5); // R1 / RB: Chip & Lob & Skills
    const ltHeld = pressed(6) || (gp.buttons[6]?.value ?? 0) > 0.35; // L2 / LT: Shield / Jockey / GK Aim / Flair
    const aHeld = pressed(0);  // A / X: Active Contain when defending

    const ownsBall = this.ballCarrier === p;
    const looseClose = !this.ballCarrier && p.pos.distanceTo(this.ball.pos) < this.config.player.kickReach + 1.1;
    const hasPossession = ownsBall || looseClose;
    const teamHasBall = !!(this.ballCarrier && this.ballCarrier.team === p.team && !ownsBall);
    const inOwnBox = p.isKeeper && this.isPlayerInOwnBox(p);
    this.gkInBox = inOwnBox;
    this.gamepadContainActive = !hasPossession && !teamHasBall && !p.isKeeper && aHeld;

    if (Math.abs(gp.axes[0]) > 0.22 || Math.abs(gp.axes[1]) > 0.22 || gp.buttons.some((b) => b.pressed)) {
      this.lastInputDevice = 'gamepad';
    }

    const rx = gp.axes[2] ?? 0;
    const ry = gp.axes[3] ?? 0;
    const rsMag = Math.hypot(rx, ry);
    if (this.padSkillCooldown > 0) this.padSkillCooldown -= dt;

    // --- GOALKEEPER INSIDE OWN PENALTY BOX ---
    // Controls:
    // - LT + Left Stick: Aim dive (up-left, up-right, down, down-left, down-right) & release LT or tap A to dive!
    // - X (hold): Crouch / Achicar 1v1
    // - A (without LT aim): Saltar (Jump + catch reach)
    // - B: Despejar (Clear / Punt upfield)
    // - RS: Camera look
    // Outside own box: automatically falls through to normal outfield player controls!
    if (inOwnBox) {
      const lx = gp.axes[0] ?? 0;
      const ly = gp.axes[1] ?? 0;
      const lsMag = Math.hypot(lx, ly);

      // Right Stick rotates camera normally (same as player)
      if (rsMag > 0.14 && this.settings.cameraMode === 'follow') {
        this.camYaw -= rx * dt * 2.6 * this.settings.sensitivity;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + ry * dt * 1.8, this.config.camera.pitchMin, this.config.camera.pitchMax);
        this.lastManualCamTime = this.simTime;
      }

      if (ltHeld) {
        if (lsMag > 0.25) {
          if (Math.abs(lx) <= 0.34 && ly > 0.28) {
            this.gkAim = { x: 0, y: -1 }; // Abajo
          } else if (Math.abs(lx) <= 0.34 && ly < -0.28) {
            this.gkAim = { x: 0, y: 1 }; // Arriba centro
          } else {
            this.gkAim = {
              x: lx < 0 ? -1 : 1,
              y: ly < -0.2 ? 1 : -1, // Arriba Izq/Der vs Abajo Izq/Der
            };
          }
        } else {
          this.gkAim = { x: 0, y: 0 };
        }
      }

      // Release LT while aiming a direction triggers the dive if A wasn't already pressed!
      if (justReleased(6)) {
        if (!this._gkDoveOnHold && (this.gkAim.x !== 0 || this.gkAim.y !== 0) && !ownsBall) {
          const ax = this.gkAim.x;
          const ay = this.gkAim.y;
          this._mpDispatch('gkDive', () => this.doKeeperDive(p, ax, ay, true), { x: ax, y: ay });
        }
        this.gkAim = { x: 0, y: 0 };
        this._gkDoveOnHold = false;
      }

      // X / Square (2): Crouch & Spread ("achicar" 1v1!)
      p.isGkSpread = pressed(2) && !ownsBall;

      // A / Cross (0): With LT aim -> Dive that way! Without LT aim -> Jump (or Pass if possessing)
      if (justPressed(0)) {
        if (ownsBall) {
          this._mpDispatch('pass', () => this.doGroundPass(p, false, lbHeld), { through: false, driven: lbHeld, lobbed: false });
        } else if (ltHeld && (this.gkAim.x !== 0 || this.gkAim.y !== 0)) {
          const ax = this.gkAim.x;
          const ay = this.gkAim.y;
          this._mpDispatch('gkDive', () => this.doKeeperDive(p, ax, ay, true), { x: ax, y: ay });
          this._gkDoveOnHold = true;
        } else {
          this._mpDispatch('jump', () => { this.doJump(p); p.gkCatchWindow = 0.5; }, { gkCatch: true });
        }
      }

      // B / Circle (1): Despejar (Punt if holding ball, instant clear if loose/close!)
      if (justPressed(1)) {
        if (ownsBall) this._mpDispatch('gkPunt', () => this.doKeeperPunt(p));
        else this._mpDispatch('gkClear', () => this.doKeeperClear(p));
      }

      // View (8): Cycle Pro / FIFA / TV Camera (identical to player!)
      if (justPressed(8)) this.toggleCameraMode();
      if (justPressed(12)) this._mpDispatch('jump', () => { this.doJump(p); p.gkCatchWindow = 0.45; }, { gkCatch: true });
      if (justPressed(13)) this._mpDispatch('emote', () => this.triggerEmote());

      this.prevPadButtons = gp.buttons.map((b) => b.pressed);
      return;
    }

    // Left box -> clear any stale GK aim
    if (this.gkAim.x !== 0 || this.gkAim.y !== 0) {
      this.gkAim = { x: 0, y: 0 };
      this._gkDoveOnHold = false;
    }

    // --- OUTFIELD (or GOALKEEPER OUTSIDE OWN PENALTY BOX = NORMAL CONTROLS!) ---
    const rtHeld = pressed(7) || (gp.buttons[7]?.value ?? 0) > 0.35;
    if (rtHeld && hasPossession && rsMag > 0.65 && this.simTime - this._lastKnockOn > 0.55) {
      // FIFA Knock-On: flick Right Stick while holding Sprint RT!
      const move = this.getHumanMoveDir(p);
      this._mpDispatch('knockOn', () => this.doKnockOn(p, move.lengthSq() > 0.05 ? move : null));
      this._lastKnockOn = this.simTime;
    } else if ((this.settings.cameraMode !== 'follow' || rbHeld) && rsMag > 0.62) {
      if (this.padSkillCooldown <= 0) {
        let skill = 'stepover';
        if (Math.abs(ry) > Math.abs(rx)) skill = ry < 0 ? 'rainbow' : 'roulette';
        else if (Math.abs(rx) > 0.68 && Math.abs(ry) > 0.35) skill = 'elastico';
        else if (Math.abs(rx) > 0.62 && Math.abs(ry) <= 0.35) skill = 'croqueta';
        else skill = 'stepover';
        this._mpDispatch('skill', () => this.doSkillMove(p, skill), { skill });
        this.padSkillCooldown = 0.45;
      }
    } else if (this.settings.cameraMode === 'follow' && !rbHeld && !this.curveLatched) {
      if (Math.abs(rx) > 0.12) {
        this.camYaw -= rx * dt * 2.8 * this.settings.sensitivity;
        this.lastManualCamTime = this.simTime;
      }
      if (Math.abs(ry) > 0.12) {
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + ry * dt * 1.9, this.config.camera.pitchMin, this.config.camera.pitchMax);
        this.lastManualCamTime = this.simTime;
      }
    }

    // D-Pad Left/Right quick Skill Moves
    if (justPressed(14)) this._mpDispatch('skill', () => this.doSkillMove(p, 'stepover'), { skill: 'stepover' });
    if (justPressed(15)) this._mpDispatch('skill', () => this.doSkillMove(p, 'elastico'), { skill: 'elastico' });

    // LB / L1 (4): LATCHED CURVE / EFFECT! Tap LB to toggle curve-aiming mode, steer gently with RS/LS,
    // RELEASE LB whenever you want and the curve STAYS locked with full freedom until you shoot!
    if (justPressed(4) && hasPossession) {
      this.curveLatched = !this.curveLatched;
      if (!this.curveLatched) this.manualCurve = 0;
    }
    if (this.curveLatched) {
      // Gentle, high-freedom curve dial using Right Stick X (preferred) or Left Stick X while holding LB
      const dial = Math.abs(rx) > 0.1 ? rx : lbHeld && Math.abs(gp.axes[0] ?? 0) > 0.14 ? gp.axes[0] : 0;
      if (dial !== 0) {
        this.manualCurve = THREE.MathUtils.clamp(this.manualCurve + dial * dt * 1.05, -1, 1);
      }
      p.kickCurve = this.manualCurve;
    } else if (!this.keys.has('KeyQ') && !this.keys.has('KeyE')) {
      p.kickCurve = this.manualCurve;
    }

    // B / Circle (1):
    // - WITH BALL OR INCOMING AERIAL BALL: Shoot (LB/Curve=Finesse, RB=Chip, LT=Bicycle, LT+LB=Scorpion, Airborne=Header!)
    // - TEAMMATE HAS BALL: Request pass!
    // - DEFENDING: Stand Tackle / Poke
    if (justPressed(1)) {
      const distB = p.pos.distanceTo(this.ball.pos);
      if (this.timedWindow && this.settings.timedFinishing) {
        this._mpDispatch('timed', () => this.resolveTimedFinishing());
      } else if (ltHeld && distB < 26.0 && !teamHasBall) {
        const acro = lbHeld ? 'scorpion' : 'bicycle';
        this._mpDispatch('acrobat', () => this.executeAcrobaticShot(p, acro), { type: acro });
      } else if (!ownsBall && !teamHasBall && this.ball.pos.y > 1.2 && distB < 24.0) {
        this._mpDispatch('acrobat', () => this.executeAcrobaticShot(p, 'header'), { type: 'header' });
      } else if (hasPossession) {
        const isPower = rbHeld && lbHeld;
        const isFinesse = !isPower && (this.curveLatched || lbHeld || Math.abs(this.manualCurve) > 0.14);
        const shotType = isPower ? 'powerShot' : rbHeld ? 'chip' : isFinesse ? 'finesse' : 'normal';
        this._mpDispatch('kickStart', () => this.startKickCharge(p, rbHeld && !lbHeld, shotType), { isLob: rbHeld && !lbHeld, shotType });
      } else if (teamHasBall) {
        this._mpDispatch('callPass', () => this.callForBall(p));
      } else {
        this._mpDispatch('poke', () => this.doPoke(p));
      }
    }
    if (justReleased(1) && ((p.isCharging && p.kickShotType !== 'pass' && p.kickShotType !== 'through') || this.mpRole === 'client')) {
      this._mpDispatch('kickRelease', () => this.releaseKick(p));
    }

    // A / Cross (0):
    // - WITH BALL: Manual Charged Pass (LB+A = Driven Pass!) / Fake Shot (while charging Shot)
    // - TEAMMATE HAS BALL: Request Pass immediately!
    // - DEFENDING: Hold A = Active Contain + tap = Stand Tackle
    if (justPressed(0)) {
      if (p.isCharging && p.kickShotType !== 'pass' && p.kickShotType !== 'through') {
        this._mpDispatch('fakeShot', () => this.doFakeShot(p));
      } else if (hasPossession) {
        this._mpDispatch('passStart', () => this.startPassCharge(p, false, lbHeld, false), { through: false, driven: lbHeld, lobbed: false });
      } else if (teamHasBall) {
        this._mpDispatch('callPass', () => this.callForBall(p));
      } else {
        this._mpDispatch('poke', () => this.doPoke(p));
      }
    }
    if (justReleased(0) && (p.isCharging && p.kickShotType === 'pass' || this.mpRole === 'client' && p.kickShotType === 'pass')) {
      this._mpDispatch('passRelease', () => this.releasePass(p));
    }

    // X / Square (2):
    // - WITH BALL: Manual Cross
    // - DEFENDING: Slide Tackle
    if (justPressed(2)) {
      if (p.isCharging && p.kickShotType !== 'pass' && p.kickShotType !== 'through') {
        this._mpDispatch('fakeShot', () => this.doFakeShot(p));
      } else if (hasPossession) {
        this._mpDispatch('kickStart', () => this.startKickCharge(p, true, 'cross'), { isLob: true, shotType: 'cross' });
      } else if (!teamHasBall) {
        this._mpDispatch('tackle', () => this.doSlideTackle(p));
      }
    }
    if (justReleased(2) && (p.isCharging && p.kickIsLob)) {
      this._mpDispatch('kickRelease', () => this.releaseKick(p));
    }

    // Y / Triangle (3):
    // - WITH BALL: Manual Charged Through Ball (RB+Y = Lobbed, LB+Y = Driven)
    // - TEAMMATE HAS BALL or DEFENDING: Call for Pass
    if (justPressed(3)) {
      if (hasPossession) this._mpDispatch('passStart', () => this.startPassCharge(p, true, lbHeld, rbHeld), { through: true, driven: lbHeld, lobbed: rbHeld });
      else this._mpDispatch('callPass', () => this.callForBall(p));
    }
    if (justReleased(3) && (p.isCharging && p.kickShotType === 'through' || this.mpRole === 'client' && p.kickShotType === 'through')) {
      this._mpDispatch('passRelease', () => this.releasePass(p));
    }

    // LT / L2 (6): Cancel shot charge (also Jockey/Shield held in stepPhysics!)
    if (justPressed(6) && p.isCharging) this._mpDispatch('kickCancel', () => this.cancelKickCharge(p));

    // D-Pad Up (12): Jump / Header | D-Pad Down (13): Emote
    if (justPressed(12)) this._mpDispatch('jump', () => this.doJump(p));
    if (justPressed(13)) this._mpDispatch('emote', () => this.triggerEmote());

    // View/Share (8): Cycle Camera | R3 (11): Toggle Mouse-Look
    if (justPressed(8)) this.toggleCameraMode();
    if (justPressed(11) && !p.isKeeper) this.toggleShiftLock();

    this.prevPadButtons = gp.buttons.map((b) => b.pressed);
  }

  // --- PLAYER ACTIONS (FIFA STYLE) ---

  getManualAimDirection(p) {
    if (p.isRemoteHuman) {
      const ri = this.remoteInputs.get(p.peerId);
      if (ri && (Math.abs(ri.mx || 0) > 0.1 || Math.abs(ri.mz || 0) > 0.1)) {
        return new THREE.Vector3(ri.mx, 0, ri.mz).normalize();
      }
      if (ri && typeof ri.cy === 'number') {
        return new THREE.Vector3(Math.sin(ri.cy), 0, Math.cos(ri.cy)).normalize();
      }
      return p.getForwardVector();
    }
    if (!p.isHuman) return p.getForwardVector();
    // Skill-based MANUAL aim: uses directional stick / WASD if pressed, otherwise exact camera look!
    const move = this.getHumanMoveDir(p);
    if (move.lengthSq() > 0.06) return move.clone().normalize();
    if (this.settings.cameraMode === 'follow') {
      return new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)).normalize();
    }
    return p.getForwardVector();
  }

  getAimDirection(p) {
    if (p.isRemoteHuman) {
      const ri = this.remoteInputs.get(p.peerId);
      if (ri && typeof ri.cy === 'number') {
        return new THREE.Vector3(Math.sin(ri.cy), 0, Math.cos(ri.cy)).normalize();
      }
      return p.getForwardVector();
    }
    if (!p.isHuman) return p.getForwardVector();
    if (this.settings.cameraMode === 'follow') {
      return new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)).normalize();
    }
    const move = this.getHumanMoveDir(p);
    if (move.lengthSq() > 0.05) return move.clone().normalize();
    return p.getForwardVector();
  }

  doKeeperDive(p, sideSign = null, heightSign = 0, tryCatch = false) {
    if (p.isRagdoll || p.diveTimer > 0) return;
    const speed = this.config.player.gkDiveSpeed || 34;

    // Lock keeper facing squarely toward the incoming play/ball — NEVER spin/turn around when diving!
    const faceYaw = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
    p.yaw = faceYaw;
    p.targetYaw = faceYaw;

    // Straight "abajo" dive/smother right at low shots in front of keeper!
    if (sideSign === 0 && heightSign < 0) {
      const fwd = p.getForwardVector(this._tmpV1);
      p.vel.x = fwd.x * 16;
      p.vel.z = fwd.z * 16;
      p.vel.y = 2.0;
      p.onGround = false;
      p.isGkSpread = true;
      p.gkCatchWindow = tryCatch ? 0.55 : 0;
      p.triggerDive(0, -1);
      sound.playSlide();
      return;
    }

    // Straight "arriba" high leap without lateral offset
    if (sideSign === 0 && heightSign > 0) {
      p.vel.x *= 0.25;
      p.vel.z *= 0.25;
      p.vel.y = 16.8;
      p.onGround = false;
      p.gkCatchWindow = tryCatch ? 0.65 : 0;
      p.triggerDive(0, 1);
      sound.playSlide();
      return;
    }

    const move = this.getHumanMoveDir(p);
    let diveDir;
    if (sideSign !== null && sideSign !== 0) {
      // Lateral dive perpendicular to view/goal plane (Left = screen-left, Right = screen-right!)
      const refFwd = (p.isHuman && this.settings.cameraMode === 'follow')
        ? new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw)).normalize()
        : new THREE.Vector3(Math.sin(faceYaw), 0, Math.cos(faceYaw)).normalize();
      const right = new THREE.Vector3(-refFwd.z, 0, refFwd.x);
      diveDir = right.multiplyScalar(sideSign).normalize();
    } else if (move.lengthSq() > 0.05) {
      diveDir = move.clone().normalize();
    } else {
      diveDir = new THREE.Vector3(0, 0, Math.sign(this.ball.pos.z - p.pos.z) || 1);
    }

    const isHigh = heightSign > 0;
    const isLow = heightSign < 0;
    const latSpeed = isHigh ? speed * 1.05 : speed;
    p.vel.x = diveDir.x * latSpeed;
    p.vel.z = diveDir.z * latSpeed;
    // High dive (Up-Left / Up-Right) launches genuinely upward to reach top-90 corners!
    p.vel.y = isLow ? 3.2 : isHigh ? 16.5 : 9.2;
    p.onGround = false;
    p.gkCatchWindow = tryCatch ? (isHigh ? 0.72 : 0.56) : 0;

    // Exact model-space left(+X)/right(-X) body roll sign: hips.rotation.z < 0 leans toward +X (model left)!
    const dotLeft = diveDir.x * Math.cos(p.yaw) - diveDir.z * Math.sin(p.yaw);
    const tiltSign = dotLeft >= 0 ? -1 : 1;
    p.triggerDive(tiltSign, heightSign);
    sound.playSlide();
  }

  doKeeperClear(p) {
    if (p.isRagdoll) return;
    p.pokeAnimTimer = 0.28;
    const dist = p.pos.distanceTo(this.ball.pos);
    if (dist <= this.config.player.kickReach + 2.2) {
      const attackDir = p.team === 'blue' ? 1 : -1;
      const aim = this.getAimDirection(p);
      const launch = new THREE.Vector3(attackDir * 0.88 + aim.x * 0.25, 0, aim.z * 0.55).normalize();
      const power = 76;
      this.ball.vel.set(launch.x * power, 21, launch.z * power);
      this.ball.spin.set(-4, 0, 0);
      if (this.ballCarrier && this.ballCarrier !== p && p.isHuman) {
        this.matchStats.saves++;
      }
      this.ballCarrier = null;
      this.stealCooldown = 0.3;
      p.kickLockTimer = 0.32;
      this.recordTouch(p);
      p.kickAnimTimer = 0.36;
      sound.playKick(0.9, true, true);
      this.particles.emit(this.ball.pos, 16, { color: ['#d9f94e', '#ffffff'], speed: 9, upSpeed: 6, size: 0.16 });
    }
  }

  doKeeperPunt(p) {
    if (p.isRagdoll) return;
    const attackDir = p.team === 'blue' ? 1 : -1;
    const aim = this.getAimDirection(p);
    const launch = new THREE.Vector3(attackDir * 0.92 + aim.x * 0.25, 0, aim.z * 0.5).normalize();
    const power = 78;
    this.ball.vel.set(launch.x * power, 24, launch.z * power);
    this.ball.spin.set(-4, 0, 0);
    if (this.ballCarrier === p) this.ballCarrier = null;
    this.stealCooldown = 0.35;
    this.recordTouch(p);
    p.kickAnimTimer = 0.36;
    sound.playKick(0.85, true, true);
    this.particles.emit(this.ball.pos, 14, { color: ['#d9f94e', '#ffffff'], speed: 8, upSpeed: 6, size: 0.16 });
  }

  recordTouch(p, isPass = false) {
    if (!p) return;
    if (this.lastTouchPlayer && this.lastTouchPlayer !== p) {
      if (this.lastTouchPlayer.team === p.team && this.simTime - this.lastTouchTime < 7.5) {
        this.prevTouchPlayer = this.lastTouchPlayer;
        this.prevTouchTeam = this.lastTouchPlayer.team;
        if (this.lastTouchPlayer.isHuman && !p.isHuman && this.simTime - this.lastPassTime < 4.5) {
          this.matchStats.passes++;
        }
      } else if (this.lastTouchPlayer.team !== p.team) {
        this.prevTouchPlayer = null;
        this.prevTouchTeam = null;
      }
    }
    this.lastTouchPlayer = p;
    this.lastTouchTime = this.simTime;
    if (isPass) this.lastPassTime = this.simTime;
  }

  doFakeShot(p) {
    if (!p.isCharging) return;
    p.isCharging = false;
    p.kickCharge = 0;
    this.kickShotType = 'normal';
    sound.updateChargeTone(false);
    // Crisp directional cut feint (FIFA 22 B -> A)!
    const move = p.isHuman ? this.getHumanMoveDir(p) : p.getForwardVector();
    const cutDir = move.lengthSq() > 0.04 ? move.normalize() : p.getForwardVector();
    p.vel.copy(cutDir).multiplyScalar(this.config.player.sprintSpeed * 0.92);
    p.targetYaw = Math.atan2(cutDir.x, cutDir.z);
    this.skillToast = { label: this.settings.lang === 'es' ? '¡AMAGUE!' : 'FAKE SHOT!', expires: this.simTime + 0.85 };
    sound.playSkillMove();
    this.particles.emit(p.pos, 9, { color: ['#d9f94e', '#ffffff'], speed: 5, upSpeed: 3, size: 0.13 });
  }

  resolveTimedFinishing() {
    if (!this.timedWindow) return;
    const tw = this.timedWindow;
    const elapsed = tw.total - tw.timer;
    const kCfg = this.config.kick;
    const isGreen = elapsed >= kCfg.timedWindowMin && elapsed <= kCfg.timedWindowMax;
    const isEarly = elapsed < kCfg.timedWindowMin;
    this.timedWindow = null;

    if (isGreen) {
      // GREEN TIMED FINISH: +18% velocity rocket + extra spin!
      this.ball.vel.multiplyScalar(kCfg.timedGreenBonus);
      this.ball.spin.multiplyScalar(1.22);
      this.lastShotSpeed = Math.min(148, Math.round(this.ball.vel.length() * 1.6));
      this.shotSpeedTimer = 2.6;
      this.timedBadge = { label: this.settings.lang === 'es' ? '¡VERDE!' : 'GREEN!', color: '#1ce5b0', expires: this.simTime + 1.05 };
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.36);
      this.hitStopTimer = 0.032;
      sound.playKick(1.0, true, false);
    } else if (isEarly) {
      this.timedBadge = { label: this.settings.lang === 'es' ? 'BIEN' : 'GOOD', color: '#facc15', expires: this.simTime + 0.9 };
    } else {
      // RED LATE: slower & slight off-axis mishit
      this.ball.vel.multiplyScalar(kCfg.timedRedPenalty);
      this.ball.vel.z += (Math.random() - 0.5) * 11;
      this.timedBadge = { label: this.settings.lang === 'es' ? '¡TARDE!' : 'LATE!', color: '#ef4444', expires: this.simTime + 0.95 };
    }
    this.emitHud();
  }

  startPassCharge(p, isThrough = false, isDriven = false, isLobbed = false) {
    if (!p || p.isRagdoll || p.isSliding) return;
    const distToBall = p.pos.distanceTo(this.ball.pos);
    if (distToBall > this.config.player.passReach + 1.8) {
      if (this.ballCarrier && this.ballCarrier.team === p.team && this.ballCarrier !== p) {
        this.callForBall(p);
      } else if (p.isHuman && distToBall <= this.config.player.passReach + 9.0) {
        this.bufferedAction = {
          type: 'pass',
          isThrough,
          isDriven,
          isLobbed,
          powerNorm: 0.42,
          expires: this.simTime + 0.36,
        };
      } else {
        this.callForBall(p);
      }
      return;
    }
    p.isCharging = true;
    p.kickIsLob = !!isLobbed;
    p.kickShotType = isThrough ? 'through' : 'pass';
    this.kickShotType = p.kickShotType;
    p.passOpts = { isThrough: !!isThrough, isDriven: !!isDriven, isLobbed: !!isLobbed };
    p.kickCharge = 0.24;
    p.kickCurve = this.manualCurve;
  }

  releasePass(p) {
    if (!p || !p.isCharging || (p.kickShotType !== 'pass' && p.kickShotType !== 'through')) return;
    const opts = p.passOpts || {};
    const powerNorm = p.kickCharge;
    p.isCharging = false;
    p.kickCharge = 0;
    p.passOpts = null;
    sound.updateChargeTone(false);
    this.doGroundPass(p, !!opts.isThrough, !!opts.isDriven, !!opts.isLobbed, powerNorm);
  }

  computePassVector(p, powerNorm = 0.42, isThrough = false, isDriven = false, isLobbed = false) {
    const aimDir = this.getManualAimDirection(p);
    const kc = this.config.kick;
    const passDir = aimDir.clone();

    // Subtle 4-degree laser precision assist ONLY if player aimed nearly dead-on a teammate (zero auto-lock!)
    let bestAligned = null;
    let bestDot = 0.992;
    for (const mate of this.players) {
      if (mate === p || mate.team !== p.team) continue;
      const toM = mate.pos.clone().sub(this.ball.pos).setY(0);
      const d = toM.length();
      if (d < 4 || d > 135) continue;
      const dir = toM.divideScalar(d);
      const dot = dir.dot(aimDir);
      if (dot > bestDot) {
        bestDot = dot;
        bestAligned = dir;
      }
    }
    if (bestAligned) {
      passDir.lerp(bestAligned, 0.45).normalize();
    }

    const baseMin = isThrough ? 30 : kc.passMinPower || 28;
    const baseMax = (isThrough ? 72 : kc.passMaxPower || 68) * (isDriven ? 1.18 : 1.0);
    const targetSpeed = THREE.MathUtils.lerp(baseMin, baseMax, THREE.MathUtils.clamp(powerNorm, 0.15, 1));
    const lift = isLobbed ? THREE.MathUtils.lerp(13.5, 23.0, powerNorm) : isThrough ? 0.95 : 0.22;
    const curveSpin = -this.manualCurve * 12;

    return {
      vel: new THREE.Vector3(passDir.x * targetSpeed, lift, passDir.z * targetSpeed),
      spin: new THREE.Vector3(isLobbed ? -6.5 : -1.8, curveSpin, 0),
      passDir,
      targetSpeed,
    };
  }

  doGroundPass(p, isThrough = false, isDriven = false, isLobbed = false, powerOverride = null) {
    if (p.isRagdoll || p.isSliding) return;
    const distToBall = p.pos.distanceTo(this.ball.pos);
    if (distToBall > this.config.player.passReach + 1.8) {
      if (this.ballCarrier && this.ballCarrier.team === p.team && this.ballCarrier !== p) {
        this.callForBall(p);
      } else if (p.isHuman && distToBall <= this.config.player.passReach + 9.0) {
        // First-time FIFA pass buffer: executes crisp one-touch manual pass the instant player reaches ball!
        this.bufferedAction = {
          type: 'pass',
          isThrough,
          isDriven,
          isLobbed,
          powerNorm: powerOverride ?? 0.45,
          expires: this.simTime + 0.36,
        };
      } else {
        this.callForBall(p);
      }
      return;
    }

    const powerNorm = powerOverride ?? (isDriven ? 0.78 : isThrough ? 0.56 : 0.42);
    const { vel, spin, passDir } = this.computePassVector(p, powerNorm, isThrough, isDriven, isLobbed);
    p.targetYaw = Math.atan2(passDir.x, passDir.z);

    this.ball.vel.copy(vel);
    if (this.ballCarrier === p) this.ballCarrier = null;
    p.kickLockTimer = 0.34;
    this.stealCooldown = 0.08;
    this.ball.spin.copy(spin);
    this.recordTouch(p, true);
    p.passAnimTimer = 0.24;
    p.isCharging = false;
    if (p.isHuman) {
      this.manualCurve = 0;
      this.curveLatched = false;
    }
    sound.playKick(isDriven ? 0.62 : isLobbed ? 0.58 : 0.4 + powerNorm * 0.22, isDriven, isLobbed);
    this.particles.emit(this.ball.pos, 7, { color: ['#1ce5b0', '#e2e8f0'], speed: 4.5, upSpeed: 2.2, size: 0.11 });
  }

  startKickCharge(p, isLob = false, shotType = null) {
    if (p.isRagdoll || p.isSliding) return;
    p.isCharging = true;
    p.kickIsLob = isLob;
    p.kickShotType = shotType || (isLob ? 'cross' : 'normal');
    this.kickShotType = p.kickShotType;
    p.kickCharge = 0.1;
    p.kickCurve = this.manualCurve;
    p.kickHeightAdjust = isLob ? 0.82 : THREE.MathUtils.clamp(0.42 - this.camPitch * 0.35, 0.18, 0.78);
  }

  cancelKickCharge(p) {
    if (!p.isCharging) return;
    p.isCharging = false;
    p.kickCharge = 0;
    this.bufferedAction = null;
    sound.updateChargeTone(false);
    this.particles.emit(p.pos, 5, { color: '#e2e8f0', speed: 3, upSpeed: 2, size: 0.12 });
  }

  computeKickVector(p, powerNorm, isLob, curveVal, heightNorm) {
    const kc = this.config.kick;
    const inSweet = powerNorm >= kc.sweetSpotMin && powerNorm <= kc.sweetSpotMax;
    const attackDir = p.team === 'blue' ? 1 : -1;
    const halfL = this.config.pitch.length / 2;
    const goalW = this.config.pitch.goalWidth;
    const goalH = this.config.pitch.goalHeight;
    const g = Math.abs(this.config.physics.gravity);
    const sideScale = this.config.ball.magnusStrength * 0.036;

    const shotType = p.kickShotType || (isLob ? 'cross' : 'normal');

    // 0. FIFA 23 POWER SHOT ("TIRO POTENTE" — LB+RB+B / Ctrl+Click / P):
    // Deliberate wind-up -> purely MANUAL aim (no goal auto-lock!), blistering 108 velocity & heavy topspin dip!
    if (shotType === 'powerShot') {
      const aimDir = this.getAimDirection(p);
      const latAngle = -this.aimLateralInput * 0.24;
      const cosA = Math.cos(latAngle);
      const sinA = Math.sin(latAngle);
      const hDir = new THREE.Vector3(aimDir.x * cosA - aimDir.z * sinA, 0, aimDir.x * sinA + aimDir.z * cosA).normalize();
      const totalPower = (kc.powerShotSpeed || 108) * (0.78 + powerNorm * 0.25);
      const vy = p.isHuman && this.settings.cameraMode === 'follow'
        ? THREE.MathUtils.clamp((0.26 - this.camPitch) * 14.5 + powerNorm * 4.2, 2.2, 13.5)
        : THREE.MathUtils.lerp(3.2, 10.5, powerNorm);
      const topspin = kc.powerShotTopspin || 16;
      const aimTarget = this.ball.pos.clone().addScaledVector(hDir, 38);
      aimTarget.y = THREE.MathUtils.clamp(vy * 0.32, 0.9, goalH * 1.15);
      return {
        vel: new THREE.Vector3(hDir.x * totalPower, vy, hDir.z * totalPower),
        spin: new THREE.Vector3(topspin, -curveVal * 12, 0),
        inSweet: true,
        totalPower,
        targetPoint: aimTarget,
      };
    }

    // 1. CHIP SHOT (LB + B / Alt + Click): high delicate loft over rushing keeper!
    if (shotType === 'chip') {
      const goalCenter = new THREE.Vector3(attackDir * halfL, 0, 0);
      const horiz = goalCenter.sub(this.ball.pos);
      horiz.y = 0;
      const distG = Math.max(8, horiz.length());
      const hDir = horiz.divideScalar(distG);
      const power = THREE.MathUtils.lerp(kc.chipPowerMin || 34, kc.chipPowerMax || 56, powerNorm);
      const flightT = THREE.MathUtils.clamp(distG / Math.max(24, power), 0.75, 1.55);
      const vy = THREE.MathUtils.clamp((goalH * 0.7 + 0.5 * g * flightT * flightT) / flightT, 18, 34);
      return {
        vel: new THREE.Vector3(hDir.x * power, vy, hDir.z * power),
        spin: new THREE.Vector3(-8.5, 0, 0),
        inSweet,
        totalPower: power,
      };
    }

    // 2. MANUAL AIMED CROSS (isLob):
    // Fires strictly in your aimed stick/camera direction — zero automatic teammate lock-on!
    if (isLob) {
      const aimDir = this.getManualAimDirection(p);
      const dist = THREE.MathUtils.lerp(28, 72, THREE.MathUtils.clamp(powerNorm, 0.1, 1));
      const speed = THREE.MathUtils.lerp(32, 62, THREE.MathUtils.clamp(powerNorm, 0.1, 1));
      const vy = THREE.MathUtils.lerp(kc.crossMinLift || 13.5, kc.crossMaxLift || 25.0, THREE.MathUtils.clamp(powerNorm, 0.1, 1));
      const target = this.ball.pos.clone().addScaledVector(aimDir, dist);
      target.y = 2.2;
      const curlSign = curveVal !== 0 ? -Math.sign(curveVal) * Math.min(1, Math.abs(curveVal)) : 0;
      const spin = new THREE.Vector3(-4.2, curlSign * (kc.finesseCurveSpin * 0.8), 0);
      const vel = new THREE.Vector3(aimDir.x * speed, vy, aimDir.z * speed);
      return { vel, spin, inSweet, totalPower: vel.length(), targetPoint: target };
    }

    // 2. REVERSE-ENGINEERED FIFA 22 ASSISTED SHOT:
    // Auto-locks onto the opponent goal frame!
    // YOUR Left/Right input picks the exact CORNER inside the posts.
    // YOUR Power Bar picks SPEED + HEIGHT (low roller -> mid strike -> top-bins under crossbar!).
    const goalCenter = new THREE.Vector3(attackDir * halfL, 0, 0);
    const toGoal = goalCenter.clone().sub(this.ball.pos);
    toGoal.y = 0;
    const distGoal = Math.max(6, toGoal.length());
    const goalDir = toGoal.clone().divideScalar(distGoal);
    const aimDir = this.getAimDirection(p);
    const goalAlign = aimDir.dot(goalDir);

    // Velocity strictly scales explosively with Power Bar! (Low Driven keeps shot flat & rocket-fast!)
    const isLowDriven = shotType === 'lowDriven';
    const isFinesseShot = shotType === 'finesse' || Math.abs(curveVal) > 0.18;
    const totalPower = isLowDriven
      ? (kc.lowDrivenPower || 98) * (0.78 + powerNorm * 0.25)
      : THREE.MathUtils.lerp(kc.driveMinPower, kc.driveMaxPower, powerNorm) * (inSweet ? kc.sweetSpotBonus : 1);
    const topspin = isLowDriven ? 6.5 : kc.driveTopspin * (0.45 + powerNorm * 0.65);

    // Default manual direction if facing completely backwards away from goal
    if (p.isHuman && goalAlign < -0.25) {
      const targetY = THREE.MathUtils.lerp(kc.driveMinLift, kc.driveMaxLift, Math.max(0.2, powerNorm * 0.75));
      return {
        vel: new THREE.Vector3(aimDir.x * totalPower, targetY, aimDir.z * totalPower),
        spin: new THREE.Vector3(topspin, -curveVal * (kc.finesseCurveSpin || 28), 0),
        inSweet,
        totalPower,
      };
    }

    // Compute exact CORNER placement from your lateral input (-1 left post, 0 open corner, +1 right post)!
    const oppKeeper = this.players.find((o) => o.team !== p.team && o.isKeeper);
    let cornerNorm = 0;
    if (Math.abs(this.aimLateralInput) > 0.14) {
      // Explicit left/right corner selection! (converted to world Z based on attacking side)
      cornerNorm = THREE.MathUtils.clamp(this.aimLateralInput * 0.92 * attackDir, -0.92, 0.92);
    } else if (oppKeeper) {
      // Smart FIFA neutral shot: automatically places toward the more open side away from GK!
      cornerNorm = oppKeeper.pos.z >= 0 ? -0.68 : 0.68;
    }

    // Height directly mapped to Power Bar + Camera Pitch!
    // Aiming camera DOWN (camPitch > 0.22) automatically hits LOW DRIVEN bullets hugging the turf!
    const camLowBias = p.isHuman && this.settings.cameraMode === 'follow' && this.camPitch > 0.22;
    const camPitchAdjust = p.isHuman && this.settings.cameraMode === 'follow'
      ? THREE.MathUtils.clamp((0.14 - this.camPitch) * 0.85, -0.55, 0.35)
      : 0;
    let targetHeight;
    if (isLowDriven || camLowBias) {
      targetHeight = THREE.MathUtils.lerp(0.55, 1.32, powerNorm);
    } else if (powerNorm < 0.28) {
      targetHeight = THREE.MathUtils.lerp(0.75, 1.85, powerNorm / 0.28);
    } else if (powerNorm <= kc.sweetSpotMax) {
      targetHeight = THREE.MathUtils.lerp(1.85, goalH * 0.84, (powerNorm - 0.28) / (kc.sweetSpotMax - 0.28));
    } else {
      targetHeight = THREE.MathUtils.lerp(goalH * 0.84, goalH * 1.12, (powerNorm - kc.sweetSpotMax) / (1 - kc.sweetSpotMax));
    }
    targetHeight = THREE.MathUtils.clamp(targetHeight + camPitchAdjust * goalH * 0.45, 0.55, goalH * 1.15);

    // Finesse curl offset: iteratively compensate initial aim Z using the EXACT Magnus+drag model
    // so curved shots start outside the post and ALWAYS bend cleanly into the chosen corner!
    const isFinesse = isFinesseShot;
    const rawCurve = curveVal || (isFinesseShot ? Math.sign(this.ball.pos.z || 1) * attackDir * 0.85 : 0);
    const curlSpin = -rawCurve * (kc.finesseCurveSpin || 28) * (0.68 + powerNorm * 0.36);
    const desiredCornerZ = cornerNorm * (goalW * 0.44);
    let targetZ = desiredCornerZ;

    if (isFinesse && Math.abs(curlSpin) > 0.5) {
      const bcDragQ = this.config.ball.airDragQuad ?? 0.0028;
      const bcDragL = this.config.ball.airDragLin ?? 0.06;
      const bcSpinDrag = Math.pow(this.config.ball.spinDrag ?? 0.99, 60 * 0.02);
      const goalX = attackDir * halfL;
      // 3 fast ballistic iterations (~60 steps total, negligible cost, exact corner bend!)
      for (let iter = 0; iter < 3; iter++) {
        const dx0 = goalX - this.ball.pos.x;
        const dz0 = targetZ - this.ball.pos.z;
        const d0 = Math.max(4, Math.hypot(dx0, dz0));
        let sx = this.ball.pos.x;
        let sy = this.ball.pos.y;
        let sz = this.ball.pos.z;
        let vx = (dx0 / d0) * totalPower;
        let vz = (dz0 / d0) * totalPower;
        let spY = curlSpin;
        let reached = false;
        const sDt = 0.02;
        for (let step = 0; step < 120; step++) {
          const hs = Math.hypot(vx, vz);
          if (hs > 2.5) {
            vx += -(vz / hs) * spY * hs * sideScale * sDt;
            vz += (vx / hs) * spY * hs * sideScale * sDt;
          }
          const df = Math.max(0.5, 1 - (bcDragQ * hs + bcDragL) * sDt);
          vx *= df;
          vz *= df;
          spY *= bcSpinDrag;
          sx += vx * sDt;
          sz += vz * sDt;
          void sy;
          if ((attackDir === 1 && sx >= goalX) || (attackDir === -1 && sx <= goalX)) {
            reached = true;
            break;
          }
        }
        if (reached) {
          targetZ = THREE.MathUtils.clamp(targetZ + (desiredCornerZ - sz) * 0.9, -goalW * 1.15, goalW * 1.15);
        }
      }
    }

    const flightT = THREE.MathUtils.clamp(
      Math.hypot(distGoal, targetZ - this.ball.pos.z) / Math.max(36, totalPower * 0.9),
      0.22,
      1.85
    );
    const targetPoint = new THREE.Vector3(attackDir * halfL, targetHeight, targetZ);
    const horiz = targetPoint.clone().sub(this.ball.pos);
    horiz.y = 0;
    const hDist = Math.max(4, horiz.length());
    const hDir = horiz.divideScalar(hDist);

    // Exact ballistic vertical launch velocity compensating for gravity, topspin Magnus AND air drag!
    const gEff = g + topspin * totalPower * sideScale * 0.55;
    const vy = THREE.MathUtils.clamp(
      ((targetHeight - this.ball.pos.y + 0.5 * gEff * flightT * flightT) / flightT) * 1.05,
      kc.driveMinLift * 0.72,
      30
    );

    const vel = new THREE.Vector3(hDir.x * totalPower, vy, hDir.z * totalPower);
    const spin = new THREE.Vector3(topspin, curlSpin, 0);
    return { vel, spin, inSweet, totalPower, targetPoint: new THREE.Vector3(attackDir * halfL, targetHeight, desiredCornerZ) };
  }

  releaseKick(p) {
    if (!p.isCharging) return;
    if (p.kickShotType === 'pass' || p.kickShotType === 'through') {
      this.releasePass(p);
      return;
    }
    const powerNorm = p.kickCharge;
    const isLob = p.kickIsLob;
    const curveVal = p.kickCurve;
    const heightNorm = p.kickHeightAdjust;
    p.isCharging = false;
    p.kickCharge = 0;
    sound.updateChargeTone(false);

    if (p.isHuman) {
      this.manualCurve = 0;
      this.curveLatched = false;
    }

    const distToBall = p.pos.distanceTo(this.ball.pos);
    const reach = this.config.player.kickReach + 1.1;
    if (distToBall > reach) {
      if (p.isHuman && distToBall <= reach + 6.5 && (!this.ballCarrier || this.ballCarrier.team !== p.team)) {
        // First-time FIFA volley / shot buffer!
        this.bufferedAction = {
          type: 'shoot',
          powerNorm: Math.max(0.45, powerNorm),
          isLob,
          curveVal,
          heightNorm,
          shotType: p.kickShotType,
          expires: this.simTime + 0.32,
        };
      } else {
        sound.playBounce(0.2);
      }
      return;
    }

    this.executeKick(p, powerNorm, isLob, curveVal, heightNorm);
  }

  executeAcrobaticShot(p, type = 'bicycle') {
    if (!p || p.isRagdoll || p.isSliding) return;
    const dist = p.pos.distanceTo(this.ball.pos);
    // Allow triggering Header / Bicycle / Scorpion BEFORE possessing the ball while ball is flying toward you!
    if (dist > this.config.player.kickReach + 3.1) {
      if (dist <= 26.0 && this.ballCarrier !== p) {
        p.pendingAcrobat = { type, expires: this.simTime + 0.72 };
        const toB = this.ball.pos.clone().sub(p.pos).setY(0);
        if (toB.lengthSq() > 0.1) {
          toB.normalize();
          p.vel.x = THREE.MathUtils.lerp(p.vel.x, toB.x * 16, 0.55);
          p.vel.z = THREE.MathUtils.lerp(p.vel.z, toB.z * 16, 0.55);
        }
        if (p.onGround) {
          p.vel.y = type === 'header' ? 9.2 : 8.2;
          p.onGround = false;
        }
        p.triggerAcrobat(type, 0.72);
        sound.playSkillMove();
      }
      return;
    }
    p.pendingAcrobat = null;

    const isEs = this.settings.lang === 'es';
    const attackDir = p.team === 'blue' ? 1 : -1;
    const halfL = this.config.pitch.length / 2;
    const goalW = this.config.pitch.goalWidth;
    const goalH = this.config.pitch.goalHeight;
    const g = Math.abs(this.config.physics.gravity);

    // Self-lift ball slightly when executing a flair bicycle/scorpion from close feet!
    if (this.ballCarrier === p && (type === 'bicycle' || type === 'scorpion')) {
      this.ball.pos.y = Math.max(this.ball.pos.y, 2.35);
    }
    this.ballCarrier = null;
    this.stealCooldown = 0.34;
    this.lastTouchPlayer = p;

    const oppKeeper = this.players.find((o) => o.team !== p.team && o.isKeeper);
    let cornerNorm = Math.abs(this.aimLateralInput) > 0.14
      ? THREE.MathUtils.clamp(this.aimLateralInput * 0.9 * attackDir, -0.9, 0.9)
      : oppKeeper
      ? (oppKeeper.pos.z >= 0 ? -0.74 : 0.74)
      : (Math.random() > 0.5 ? 0.65 : -0.65);

    const targetZ = cornerNorm * (goalW * 0.44);
    const targetH = type === 'header' ? goalH * 0.38 : goalH * 0.76;
    const target = new THREE.Vector3(attackDir * halfL, targetH, targetZ);
    const horiz = target.clone().sub(this.ball.pos);
    horiz.y = 0;
    const hDist = Math.max(6, horiz.length());
    const hDir = horiz.divideScalar(hDist);

    const power = type === 'bicycle' ? 88 : type === 'scorpion' ? 84 : 72;
    const flightT = THREE.MathUtils.clamp(hDist / (power * 0.92), 0.25, 1.45);
    const vy = THREE.MathUtils.clamp(
      (targetH - this.ball.pos.y + 0.5 * g * flightT * flightT) / flightT,
      type === 'header' ? 1.5 : 5.5,
      26
    );
    const topspin = type === 'header' ? 14 : type === 'bicycle' ? 12 : -4;
    const sideSpin = type === 'scorpion' ? -Math.sign(this.ball.pos.z || 1) * attackDir * 24 : 0;

    this.ball.vel.set(hDir.x * power, vy, hDir.z * power);
    this.ball.spin.set(topspin, sideSpin, 0);
    this.recordTouch(p);
    if (p.isHuman) this.matchStats.shotsOnTarget++;
    this.lastShotSpeed = Math.min(152, Math.round(this.ball.vel.length() * 1.62));
    this.shotSpeedTimer = 3.0;

    if (p.onGround) {
      p.vel.y = type === 'header' ? 11.5 : 10.2;
      p.onGround = false;
    }
    p.triggerAcrobat(type, type === 'header' ? 0.52 : 0.78);
    sound.playKick(1.0, true, type === 'scorpion');
    sound.swellCrowd(0.95, 2.6);

    const toastLabel =
      type === 'bicycle'
        ? (isEs ? '¡CHILENA!' : 'BICYCLE KICK!')
        : type === 'scorpion'
        ? (isEs ? '¡ESCORPIÓN!' : 'SCORPION KICK!')
        : (isEs ? '¡CABEZAZO!' : 'POWER HEADER!');
    this.skillToast = { label: toastLabel, expires: this.simTime + 1.5 };
    this.particles.emit(this.ball.pos, 26, {
      color: type === 'scorpion' ? ['#22d3ee', '#ffffff', '#1ce5b0'] : ['#facc15', '#ffffff', '#1ce5b0'],
      speed: 12,
      upSpeed: 8,
      size: 0.22,
    });
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.52);
    this.hitStopTimer = 0.048;
    this.emitHud();
  }

  executeKick(p, powerNorm, isLob, curveVal, heightNorm) {
    const shotType = p.kickShotType || (isLob ? 'cross' : 'normal');
    const isPowerShot = shotType === 'powerShot';
    p.kickAnimTimer = isPowerShot ? 0.42 : 0.34;
    const { vel, spin, inSweet, totalPower, targetPoint } = this.computeKickVector(p, powerNorm, isLob, curveVal, heightNorm);
    this.ball.vel.copy(vel);
    this.ball.spin.copy(spin);
    if (targetPoint) this.lastAimPoint = targetPoint.clone();
    this.ballCarrier = null;
    p.kickLockTimer = 0.34;
    this.stealCooldown = 0.08;
    this.recordTouch(p);
    if (p.isHuman && !isLob) this.matchStats.shotsOnTarget++;
    this.lastShotSpeed = Math.min(isPowerShot ? 185 : 148, Math.round(vel.length() * (isPowerShot ? 1.65 : 1.6)));
    this.shotSpeedTimer = isPowerShot ? 3.2 : 2.6;

    // Open FIFA 22 Timed Finishing window on outfield shots!
    if (p.isHuman && !isLob && !isPowerShot && this.settings.timedFinishing) {
      this.timedWindow = { timer: 0.36, total: 0.36 };
    } else {
      this.timedWindow = null;
    }

    if (isPowerShot) {
      sound.playPowerShotBoom();
      sound.swellCrowd(0.95, 2.2);
      this.skillToast = { label: this.settings.lang === 'es' ? '¡TIRO POTENTE!' : 'POWER SHOT!', expires: this.simTime + 1.25 };
      this.particles.emit(this.ball.pos, 28, {
        color: ['#facc15', '#ffffff', '#f97316'],
        speed: 14,
        upSpeed: 7,
        size: 0.24,
      });
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.62);
      this.hitStopTimer = 0.055;
      return;
    }

    sound.playKick(powerNorm, inSweet, isLob);
    this.particles.emit(this.ball.pos, inSweet ? 22 : 11, {
      color: inSweet ? ['#d9f94e', '#ffffff', '#38bdf8'] : ['#5cb85c', '#e2e8f0'],
      speed: inSweet ? 10 : 6,
      upSpeed: 6,
      size: inSweet ? 0.2 : 0.13,
    });

    if (inSweet) {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.36);
      this.hitStopTimer = 0.032;
    } else {
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.12 * powerNorm);
    }

    if (totalPower > 42) sound.swellCrowd(0.45, 1.4);
  }

  doPoke(p) {
    if (p.isRagdoll || p.isSliding || p.pokeCooldown > 0) return;
    p.pokeCooldown = this.config.player.pokeCooldown;
    p.pokeAnimTimer = 0.22;
    p.isCharging = false;
    const fwd = p.getForwardVector(this._tmpV1);
    p.vel.addScaledVector(fwd, 5.8);

    const dist = p.pos.distanceTo(this.ball.pos);
    if (dist <= this.config.player.pokeReach) {
      // Active Skill Move dodges & counters reckless tackles!
      if (this.ballCarrier && this.ballCarrier.team !== p.team && this.ballCarrier.skillTimer > 0) {
        p.pokeCooldown = 0.75;
        p.vel.addScaledVector(fwd, -7.5);
        sound.playSkillMove();
        this.particles.emit(this.ballCarrier.pos.clone().setY(1.2), 10, { color: ['#d9f94e', '#38bdf8'], speed: 6, upSpeed: 4, size: 0.14 });
        return;
      }
      this.ball.vel.copy(fwd).multiplyScalar(this.config.player.pokePower);
      this.ball.vel.y = 3.5;
      this.lastTouchPlayer = p;
      sound.playKick(0.35, false, false);
      this.particles.emit(this.ball.pos, 7, { color: ['#a3e635', '#ffffff'], speed: 5, upSpeed: 4, size: 0.11 });
    } else {
      // Whiff penalty rewards disciplined tackling instead of spamming
      p.pokeCooldown = 0.62;
    }
  }

  doSlideTackle(p) {
    if (p.isRagdoll || p.isSliding || p.slideCooldown > 0 || !p.onGround) return;
    p.isCharging = false;
    p.isSliding = true;
    p.slideTimer = this.config.player.tackleDuration;
    p.slideCooldown = this.config.player.tackleCooldown;
    const move = p.isHuman ? this.getHumanMoveDir(p) : new THREE.Vector3();
    const dir = move.lengthSq() > 0.02 ? move.normalize() : this.getAimDirection(p);
    p.slideDir.copy(dir);
    p.yaw = Math.atan2(dir.x, dir.z);
    p.vel.x = dir.x * this.config.player.tackleSpeed;
    p.vel.z = dir.z * this.config.player.tackleSpeed;
    sound.playSlide();
    this.particles.emit(p.pos, 14, { color: ['#4ade80', '#785a32', '#bbf7d0'], speed: 6, upSpeed: 4.5, size: 0.15 });
  }

  doJump(p) {
    if (p.isRagdoll || p.isSliding || !p.onGround) return;
    p.vel.y = this.config.player.jumpVelocity;
    p.onGround = false;
    this.particles.emit(p.pos, 6, { color: '#86efac', speed: 3.2, upSpeed: 1.8, size: 0.11 });
  }

  callForBall(p) {
    p.passCallTimer = 3.5;
    sound.playPassCall();
  }

  doKnockOn(p, explicitDir = null) {
    if (!p || p.isRagdoll || p.isSliding || this.ballCarrier !== p) return;
    const move = explicitDir || this.getAimDirection(p);
    const dir = move.clone().setY(0);
    if (dir.lengthSq() < 0.04) dir.copy(p.getForwardVector(this._tmpV1));
    else dir.normalize();

    const spd = Math.max(this.config.player.knockOnSpeed || 40, Math.hypot(p.vel.x, p.vel.z) + 15);
    this.ballCarrier = null;
    p.kickLockTimer = 0.24;
    this.stealCooldown = 0.16;
    this.ball.vel.set(dir.x * spd, 0.45, dir.z * spd);
    this.ball.spin.set(5.5, 0, 0);
    p.targetYaw = Math.atan2(dir.x, dir.z);
    p.explosiveTimer = 0.65;
    p.passAnimTimer = 0.2;
    sound.playKick(0.45, false, false);
    this.particles.emit(this.ball.pos, 8, { color: ['#1ce5b0', '#d9f94e'], speed: 5, upSpeed: 2, size: 0.12 });
    if (p.isHuman) {
      this.skillToast = { label: this.settings.lang === 'es' ? '¡AUTOPASE!' : 'KNOCK-ON!', expires: this.simTime + 0.9 };
    }
  }

  doSkillMove(p, explicitSkill = null) {
    if (p.isRagdoll || p.isSliding || p.skillCooldown > 0) return;
    const moves = this.presets.skillMoves;
    const skillObj = explicitSkill
      ? moves.find((m) => m.id === explicitSkill) || moves[0]
      : moves[this.skillIndex % moves.length];
    if (!explicitSkill) this.skillIndex++;
    const skill = skillObj.id;

    p.skillType = skill;
    p.skillDuration = skill === 'roulette' ? 0.62 : skill === 'stepover' ? 0.68 : skill === 'elastico' ? 0.52 : skill === 'croqueta' ? 0.46 : 0.6;
    p.skillTimer = p.skillDuration;
    p.skillCooldown = this.config.player.skillCooldown;
    p.skillReleasedBall = false;
    sound.playSkillMove();

    if (p.isHuman) {
      const isEs = this.settings.lang === 'es';
      this.skillToast = { label: isEs ? skillObj.labelEs : skillObj.labelEn, expires: this.simTime + 1.15 };
    }

    const fwd = p.getForwardVector(this._tmpV1);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    if (skill === 'stepover') {
      p.vel.addScaledVector(fwd, 9.5);
      this.particles.emit(p.pos, 12, { color: ['#d9f94e', '#38bdf8'], speed: 6, upSpeed: 3.5, size: 0.14 });
    } else if (skill === 'roulette') {
      p.vel.addScaledVector(fwd, 13.5);
      this.particles.emit(p.pos, 14, { color: ['#d9f94e', '#ffffff'], speed: 7, upSpeed: 4, size: 0.15 });
    } else if (skill === 'elastico') {
      p.vel.addScaledVector(fwd, 14.5).addScaledVector(right, 7.5);
      this.particles.emit(p.pos, 14, { color: ['#38bdf8', '#d9f94e'], speed: 7.5, upSpeed: 4, size: 0.15 });
    } else if (skill === 'croqueta') {
      p.vel.addScaledVector(fwd, 10.5).addScaledVector(right, 10.5);
      this.particles.emit(p.pos, 12, { color: ['#22d3ee', '#ffffff'], speed: 7, upSpeed: 3, size: 0.14 });
    } else if (skill === 'rainbow') {
      p.vel.addScaledVector(fwd, 7.5);
      this.particles.emit(p.pos, 14, { color: ['#d9f94e', '#f02d47', '#ffffff'], speed: 7, upSpeed: 6, size: 0.16 });
    }
  }

  getHumanMoveDir(p) {
    const move = new THREE.Vector3();
    let f = 0;
    let r = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) f += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) f -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) r += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) r -= 1;

    const gp = this.getActiveGamepad();
    if (gp) {
      if (Math.abs(gp.axes[0]) > 0.15) r += gp.axes[0];
      if (Math.abs(gp.axes[1]) > 0.15) f -= gp.axes[1];
    }

    if (this.settings.cameraMode === 'follow') {
      const fwd = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      move.addScaledVector(fwd, f).addScaledVector(right, r);
    } else {
      // Broadcast / FIFA Dynamic side-camera movement: W=upfield(-Z), D=right(+X)!
      move.set(r, 0, -f);
    }

    if (move.lengthSq() > 1) move.normalize();
    void p;
    return move;
  }

  // --- SIMULATION STEP ---

  stepPhysics(dt) {
    this.pollGamepad(dt);

    // CLIENT (Guest) mode in Online P2P Multiplayer: send local inputs & smooth-sync from Host snapshots
    if (this.mpRole === 'client') {
      this._mpInputAccum += dt;
      if (this._mpInputAccum >= 0.03) {
        this._mpInputAccum = 0;
        const pkt = this.buildClientInputPacket();
        if (pkt) this.mpRoom?.sendInput(pkt);
      }

      if (this.phase === 'playing' && !this.isPractice) {
        this.matchTimeLeft = Math.max(0, this.matchTimeLeft - dt);
        this.matchElapsed += dt;
      }

      this.ball.prevPos.copy(this.ball.pos);
      if (this._mpNetBall) {
        const nb = this._mpNetBall;
        const lerpF = Math.min(1, dt * 19);
        const jumpSq = (this.ball.pos.x - nb.x) ** 2 + (this.ball.pos.z - nb.z) ** 2;
        if (jumpSq > 144) this.ball.pos.set(nb.x, nb.y, nb.z);
        else {
          this.ball.pos.x = THREE.MathUtils.lerp(this.ball.pos.x, nb.x, lerpF);
          this.ball.pos.y = THREE.MathUtils.lerp(this.ball.pos.y, nb.y, lerpF);
          this.ball.pos.z = THREE.MathUtils.lerp(this.ball.pos.z, nb.z, lerpF);
        }
        this.ball.vel.set(nb.vx, nb.vy, nb.vz);
      }

      const hp = this.humanPlayer;
      if (hp && this.phase === 'playing' && this.settings.cameraMode === 'follow' && this.simTime - this.lastManualCamTime > 0.65 && !this.isDraggingCam && !this.mouseLookEnabled) {
        const moveDir = this.getHumanMoveDir(hp);
        let desiredCamYaw = this.camYaw;
        if (this.ballCarrier === hp) {
          const attackDir = hp.team === 'blue' ? 1 : -1;
          const goalYaw = Math.atan2(attackDir * (this.config.pitch.length / 2) - hp.pos.x, -hp.pos.z);
          desiredCamYaw = moveDir.lengthSq() > 0.08 ? hp.yaw : goalYaw;
          let gDiff = goalYaw - desiredCamYaw;
          while (gDiff > Math.PI) gDiff -= Math.PI * 2;
          while (gDiff < -Math.PI) gDiff += Math.PI * 2;
          desiredCamYaw += gDiff * 0.32;
        } else {
          desiredCamYaw = Math.atan2(this.ball.pos.x - hp.pos.x, this.ball.pos.z - hp.pos.z);
        }
        let cDiff = desiredCamYaw - this.camYaw;
        while (cDiff > Math.PI) cDiff -= Math.PI * 2;
        while (cDiff < -Math.PI) cDiff += Math.PI * 2;
        this.camYaw += cDiff * Math.min(1, dt * (this.ballCarrier === hp ? 2.6 : 3.2));
      }

      const pLerp = Math.min(1, dt * 18);
      for (const pl of this.players) {
        pl.prevPos.copy(pl.pos);
        const np = this._mpNetPlayers.get(pl.id);
        if (np) {
          const dSq = (pl.pos.x - np.x) ** 2 + (pl.pos.z - np.z) ** 2;
          if (dSq > 144) pl.pos.set(np.x, np.y, np.z);
          else {
            pl.pos.x = THREE.MathUtils.lerp(pl.pos.x, np.x, pLerp);
            pl.pos.y = THREE.MathUtils.lerp(pl.pos.y, np.y, pLerp);
            pl.pos.z = THREE.MathUtils.lerp(pl.pos.z, np.z, pLerp);
          }
          let dy = np.yaw - pl.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          pl.yaw += dy * Math.min(1, dt * 18);
          pl.vel.set(np.vx, 0, np.vz);
          pl.isCharging = !!(np.flags & 1);
          pl.isRagdoll = !!(np.flags & 2);
          pl.isSliding = !!(np.flags & 4);
          pl.isGkSpread = !!(np.flags & 8);
          if (np.flags & 16 && pl.kickAnimTimer <= 0) pl.kickAnimTimer = 0.24;
          if (np.flags & 32 && pl.passAnimTimer <= 0) pl.passAnimTimer = 0.2;
          if (np.flags & 64 && pl.diveTimer <= 0) pl.diveTimer = 0.35;
          if (np.flags & 128 && pl.skillTimer <= 0) pl.skillTimer = 0.35;
          if (np.flags & 256 && pl.emoteTimer <= 0) {
            pl.emoteTimer = 1.2;
            pl.celebType = np.celeb || 'cel_siu';
          }
          pl.kickCharge = np.charge || 0;
          pl.kickShotType = np.shotType || 'normal';
        }
        pl.visualPos.copy(pl.pos);
        pl.updateVisuals(dt, this.simTime);
      }

      this.particles.updateTrajectory(false, this.ball.pos, this.ball.vel, this.ball.spin, this.config.physics.gravity, this.config.ball.magnusStrength, { quad: this.config.ball.airDragQuad, lin: this.config.ball.airDragLin, spinDrag: this.config.ball.spinDrag });
      this.particles.updateTrail(this.ball.pos, this.ball.vel, this.ball.spin, dt);
      return;
    }

    // HOST: flush incoming remote human action events!
    if (this.mpRole === 'host' && this.remoteActionQueue.length > 0) {
      const q = this.remoteActionQueue.splice(0, this.remoteActionQueue.length);
      for (const item of q) {
        const rp = this.players.find((pl) => pl.peerId === item.peerId);
        if (rp) this.executeRemoteAction(rp, item.a, item.d);
      }
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      return;
    }

    if (this.phase === 'replay') {
      return;
    }

    // Snapshot previous physics positions for smooth sub-tick render interpolation (zero sprint stutter!)
    this.ball.prevPos.copy(this.ball.pos);
    for (let i = 0; i < this.players.length; i++) {
      this.players[i].prevPos.copy(this.players[i].pos);
    }

    if (this.phase === 'halftime') {
      this.halftimeTimer -= dt;
      if (this.halftimeTimer <= 0 && this.mpRole !== 'client') {
        this.startSecondHalf();
        return;
      }
      this.players.forEach((p) => {
        p.visualPos.copy(p.pos);
        p.updateVisuals(dt, this.simTime);
      });
      this.ball.visualPos.copy(this.ball.pos);
      this.updateBallVisuals();
      if (this.mpRole === 'host') {
        this._mpSnapAccum += dt;
        if (this._mpSnapAccum >= 0.08) {
          this._mpSnapAccum = 0;
          this.emitHostSnapshot();
        }
      }
      return;
    }

    if (this.phase === 'kickoff') {
      this.kickoffTimer -= dt;
      if (this.kickoffTimer <= 0) {
        this.phase = 'playing';
        if (this.mpRole === 'host') this.emitHostSnapshot();
        this.emitHud();
      }
      if (this.mpRole === 'host') {
        this._mpSnapAccum += dt;
        if (this._mpSnapAccum >= 0.05) {
          this._mpSnapAccum = 0;
          this.emitHostSnapshot();
        }
      }
      this.players.forEach((p) => {
        p.visualPos.copy(p.pos);
        p.updateVisuals(dt, this.simTime);
      });
      this.ball.visualPos.copy(this.ball.pos);
      this.updateBallVisuals();
      return;
    }

    if (this.phase === 'goal') {
      this.goalTimer -= dt;
      this.updateBallPhysics(dt);
      const dur = Math.max(0.1, this.config.celebration.duration);
      const prog = THREE.MathUtils.clamp(1 - this.goalTimer / dur, 0, 1);
      const scorer = this.lastTouchPlayer;
      const fxPalette =
        this.goalFxStyle === 'fx_cyan_wave' ? ['#22d3ee', '#2dd4bf', '#ffffff']
        : this.goalFxStyle === 'fx_gold_fire' ? ['#facc15', '#fb923c', '#ffffff']
        : this.goalFxStyle === 'fx_galaxy' ? ['#c084fc', '#38bdf8', '#facc15']
        : null;

      // Ambient goal confetti trail behind celebrating hero!
      if (scorer && prog < 0.72 && Math.random() < 0.45) {
        this.particles.emit(
          scorer.pos.clone().setY(scorer.pos.y + 1.8),
          3,
          { color: fxPalette || ['#facc15', '#22d3ee', '#ffffff'], speed: 7, upSpeed: 6, size: 0.16 }
        );
      }

      // Pick 2 closest teammates to sprint toward the scorer & join the celebration!
      const matesNear = [];
      if (scorer) {
        for (const m of this.players) {
          if (m !== scorer && m.team === scorer.team && !m.isKeeper && !m.isRagdoll) {
            matesNear.push({ p: m, d: m.pos.distanceToSquared(scorer.pos) });
          }
        }
        matesNear.sort((a, b) => a.d - b.d);
      }
      const hypeMate1 = matesNear[0]?.p;
      const hypeMate2 = matesNear[1]?.p;

      this.players.forEach((p) => {
        let celebMove = this._tmpV3.set(0, 0, 0);
        let celebSprint = false;

        if (p === scorer) {
          if (p.emoteTimer <= 0.08) {
            const cel = p.isHuman ? (this.equipped?.celebrations || 'cel_siu') : ['cel_siu', 'cel_flip', 'cel_slide', 'cel_plop'][p.id.length % 4];
            p.triggerCelebration(cel, dur);
          }
          // Authentic FIFA celebration run-up / turf knee slide momentum!
          if ((p.celebType === 'cel_siu' && prog < 0.28) || (p.celebType === 'cel_slide' && prog < 0.58) || (p.celebType === 'cel_flip' && prog < 0.2)) {
            const fwd = p.getForwardVector(this._tmpV1);
            celebMove.copy(fwd);
            celebSprint = p.celebType === 'cel_slide' ? prog < 0.35 : true;
            if (p.celebType === 'cel_slide' && prog > 0.15 && Math.random() < 0.5) {
              this.particles.emit(p.pos, 2, { color: ['#4ade80', '#ffffff'], speed: 4, upSpeed: 2, size: 0.11 });
            }
          }
        } else if ((p === hypeMate1 || p === hypeMate2) && scorer) {
          const offsetZ = p === hypeMate1 ? 4.2 : -4.2;
          const dx = scorer.pos.x - p.pos.x;
          const dz = scorer.pos.z + offsetZ - p.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 2.4) {
            celebMove.set(dx / dist, 0, dz / dist);
            celebSprint = dist > 5;
            p.targetYaw = Math.atan2(dx, dz);
          } else {
            p.targetYaw = Math.atan2(scorer.pos.x - p.pos.x, scorer.pos.z - p.pos.z);
            if (!p.isRagdoll && p.onGround && p.emoteTimer <= 0.1) {
              p.vel.y = 8.4 + Math.random() * 2.0;
              p.onGround = false;
              p.triggerCelebration('cel_siu', 1.8);
            }
          }
        } else if (p.team === this.lastGoalInfo?.team && !p.isRagdoll && p.onGround && Math.random() < 0.025) {
          p.vel.y = 7.2 + Math.random() * 2.0;
          p.onGround = false;
          p.triggerCelebration('cel_siu', 1.8);
        }
        this.updatePlayerMotion(p, celebMove, celebSprint, dt);
        p.visualPos.copy(p.pos);
        p.updateVisuals(dt, this.simTime);
      });
      this.ball.visualPos.copy(this.ball.pos);
      if (this.goalTimer <= 0) {
        if (this.mpRole === 'host') this.endGoalOrReplay();
        else this.startGoalReplay();
      }
      if (this.mpRole === 'host') {
        this._mpSnapAccum += dt;
        if (this._mpSnapAccum >= 0.041) {
          this._mpSnapAccum = 0;
          this.emitHostSnapshot();
        }
      }
      return;
    }

    if (this.phase === 'playing' && !this.isPractice) {
      this.matchTimeLeft = Math.max(0, this.matchTimeLeft - dt);
      this.matchElapsed += dt;
      if (this.matchTimeLeft <= 0) {
        if (this.currentHalf < this.totalHalves) {
          this.startHalftime();
        } else {
          this.finishMatch();
        }
        return;
      }
    }

    // Record Goal Replay buffer at ~30Hz while playing!
    if (this.phase === 'playing') {
      this._replayRecordAccum += dt;
      if (this._replayRecordAccum >= 0.033) {
        this._replayRecordAccum = 0;
        this.recordReplayFrame();
      }
    }

    // Advance Timed Finishing window & badge timers
    if (this.timedWindow) {
      this.timedWindow.timer -= dt;
      if (this.timedWindow.timer <= 0) this.timedWindow = null;
    }
    if (this.timedBadge && this.simTime > this.timedBadge.expires) this.timedBadge = null;
    if (this.shotSpeedTimer > 0) this.shotSpeedTimer = Math.max(0, this.shotSpeedTimer - dt);

    // Decrement global timers ONCE per physics tick (fixes 16x bug that let defenders block every shot!)
    if (this.stealCooldown > 0) this.stealCooldown = Math.max(0, this.stealCooldown - dt);
    if (this.skillToast && this.simTime > this.skillToast.expires) this.skillToast = null;

    // Precompute sorted team arrays ONCE per tick instead of 16x per tick inside computeAI!
    this._aiBlueField.length = 0;
    this._aiRedField.length = 0;
    this._aiAllActive.length = 0;
    const bx = this.ball.pos.x;
    const bz = this.ball.pos.z;
    for (let i = 0; i < this.players.length; i++) {
      const pl = this.players[i];
      if (pl.isRagdoll) continue;
      this._aiAllActive.push(pl);
      if (!pl.isKeeper) {
        if (pl.team === 'blue') this._aiBlueField.push(pl);
        else this._aiRedField.push(pl);
      }
    }
    const sortByBall = (a, b) => ((a.pos.x - bx) ** 2 + (a.pos.z - bz) ** 2) - ((b.pos.x - bx) ** 2 + (b.pos.z - bz) ** 2);
    this._aiBlueField.sort(sortByBall);
    this._aiRedField.sort(sortByBall);

    const gp = this.getActiveGamepad();
    const ltHeld = this.keys.has('KeyR') || !!(gp && (gp.buttons[6]?.value > 0.3 || gp.buttons[6]?.pressed));
    const lbHeld = this.keys.has('KeyE') || !!(gp && gp.buttons[4]?.pressed);
    const rbHeld = this.keys.has('KeyF') || !!(gp && gp.buttons[5]?.pressed);
    const yHeld = this.keys.has('KeyG') || !!(gp && gp.buttons[3]?.pressed);
    const qHeld = this.keys.has('KeyQ') || !!(gp && gp.buttons[11]?.pressed);
    this.teammateContainActive = !!(this.humanPlayer && !this.humanPlayer.isKeeper && this.ballCarrier !== this.humanPlayer && lbHeld && this.phase === 'playing');

    for (const p of this.players) {
      if (p.slideCooldown > 0) p.slideCooldown = Math.max(0, p.slideCooldown - dt);
      if (p.pokeCooldown > 0) p.pokeCooldown = Math.max(0, p.pokeCooldown - dt);
      if (p.skillCooldown > 0) p.skillCooldown = Math.max(0, p.skillCooldown - dt);
      if (p.passCallTimer > 0) p.passCallTimer = Math.max(0, p.passCallTimer - dt);
      if (p.kickLockTimer > 0) p.kickLockTimer = Math.max(0, p.kickLockTimer - dt);
      if (p.gkCatchWindow > 0) p.gkCatchWindow = Math.max(0, p.gkCatchWindow - dt);
      if (p.explosiveTimer > 0) p.explosiveTimer = Math.max(0, p.explosiveTimer - dt);
      if (p.explosiveCooldown > 0) p.explosiveCooldown = Math.max(0, p.explosiveCooldown - dt);

      let moveDir = this._tmpV3.set(0, 0, 0);
      let wantsSprint = false;

      if (p.isHuman && this.phase === 'playing') {
        moveDir = this.getHumanMoveDir(p);
        wantsSprint =
          this.keys.has('ShiftLeft') ||
          this.keys.has('ShiftRight') ||
          !!(gp && (gp.buttons[7]?.value > 0.25 || gp.buttons[7]?.pressed));

        // Reset stance modifiers FIRST so active contain & GK spread never get wiped!
        p.isJockeying = false;
        p.isShielding = false;
        p.isAgileDribble = false;
        if (!p.isKeeper || !this.isPlayerInOwnBox(p) || !gp) {
          p.isGkSpread = false;
        }
        p.isGkCovering = false;

        // FIFA 22 Active Contain (Hold A while defending): automatically shadows & closes down ball carrier!
        if (this.gamepadContainActive && !p.isKeeper) {
          const dX = this.ball.pos.x - p.pos.x;
          const dZ = this.ball.pos.z - p.pos.z;
          const d = Math.hypot(dX, dZ);
          if (d > 2.1) {
            moveDir.set(dX / d, 0, dZ / d);
            wantsSprint = d > 9;
          }
          p.isJockeying = d <= 7;
        }

        if (p.isKeeper && this.isPlayerInOwnBox(p)) {
          const ownGoalX = (p.team === 'blue' ? -1 : 1) * (this.config.pitch.length / 2);
          // Holding LT on gamepad (or R on keyboard) stops Left-Stick movement so LS aims GK dive!
          if (ltHeld) {
            if (this.keys.has('KeyR') && !gp) p.isGkSpread = true;
            moveDir.set(0, 0, 0);
            wantsSprint = false;
          } else if (p.isGkSpread) {
            // Crouching ("achicar" X): slight slow edge speed instead of full sprint
            moveDir.multiplyScalar(0.55);
            wantsSprint = false;
          }
          // Hold Y/G -> Rush Out toward ball
          if (yHeld && this.ballCarrier !== p) {
            const dxB = this.ball.pos.x - p.pos.x;
            const dzB = this.ball.pos.z - p.pos.z;
            const lenB = Math.hypot(dxB, dzB);
            if (lenB > 1.2) {
              moveDir.set(dxB / lenB, 0, dzB / lenB);
              wantsSprint = true;
            }
          }
          // Hold R3/Q -> Auto-cover bisector angle
          if (qHeld && this.ballCarrier !== p) {
            p.isGkCovering = true;
            const attackDir = p.team === 'blue' ? 1 : -1;
            const targetX = ownGoalX + attackDir * 6.5;
            const targetZ = THREE.MathUtils.clamp(this.ball.pos.z * 0.42, -this.config.pitch.goalWidth * 0.44, this.config.pitch.goalWidth * 0.44);
            const ox = targetX - p.pos.x;
            const oz = targetZ - p.pos.z;
            const oLen = Math.hypot(ox, oz);
            if (oLen > 0.6) {
              moveDir.set(ox / oLen, 0, oz / oLen);
              wantsSprint = oLen > 4;
            } else {
              moveDir.set(0, 0, 0);
            }
          }
        } else {
          // Outfield (or GK outside own box!): FIFA Shield (LT/R) / R1 Agile Dribble (RB/F with ball) / Jockey
          if (ltHeld && !p.isCharging) {
            if (this.ballCarrier === p) p.isShielding = true;
            else p.isJockeying = true;
          } else if (rbHeld && this.ballCarrier === p && !p.isCharging) {
            p.isAgileDribble = true;
          }
        }

        // Gentle keyboard curve control (Q/E latch & dial slowly — never snaps off on release!)
        if (this.keys.has('KeyQ') && !p.isKeeper && this.curveLatched) {
          this.manualCurve = THREE.MathUtils.clamp(this.manualCurve - dt * 0.72, -1, 1);
          p.kickCurve = this.manualCurve;
        }
        if (this.keys.has('KeyE') && !p.isKeeper && this.ballCarrier === p) {
          this.curveLatched = true;
          this.manualCurve = THREE.MathUtils.clamp(this.manualCurve + dt * 0.72, -1, 1);
          p.kickCurve = this.manualCurve;
        }

        if (p.pendingAcrobat && this.simTime > p.pendingAcrobat.expires) {
          p.pendingAcrobat = null;
        }

        if (p.isCharging) {
          const isPassType = p.kickShotType === 'pass' || p.kickShotType === 'through';
          const cDur = isPassType
            ? 0.52
            : p.kickShotType === 'powerShot'
            ? (this.config.kick.powerShotChargeTime || 1.05)
            : this.config.kick.chargeTime;
          p.kickCharge = Math.min(1, p.kickCharge + dt / cDur);
          p.kickCurve = this.manualCurve;
          p.kickHeightAdjust = THREE.MathUtils.clamp(
            (p.kickIsLob ? 0.8 : 0.44) - this.camPitch * 0.5,
            0.14,
            0.96
          );
          const inSweet = !isPassType && p.kickCharge >= this.config.kick.sweetSpotMin && p.kickCharge <= this.config.kick.sweetSpotMax;
          sound.updateChargeTone(true, p.kickCharge, inSweet);
        }

        // Track lateral aiming input (A/D or LS X) for FIFA corner placement!
        let lat = 0;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) lat -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) lat += 1;
        if (gp && Math.abs(gp.axes[0]) > 0.16) lat = gp.axes[0];
        this.aimLateralInput = THREE.MathUtils.lerp(this.aimLateralInput, lat, Math.min(1, dt * 10));

        // TRUE FIFA 22 PRO CAMERA DIRECTION & AUTO-FOLLOW:
        // Goalkeepers inside box keep facing the ball (never spin sideways while strafing or diving!).
        if (p.diveTimer > 0) {
          p.targetYaw = p.yaw;
        } else if (p.isKeeper && this.isPlayerInOwnBox(p) && this.ballCarrier !== p && !yHeld) {
          p.targetYaw = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
        } else if (moveDir.lengthSq() > 0.04 && !p.isCharging) {
          p.targetYaw = Math.atan2(moveDir.x, moveDir.z);
        } else if (this.settings.cameraMode === 'follow' && p.isCharging) {
          if (p.kickShotType === 'pass' || p.kickShotType === 'through' || p.kickShotType === 'cross') {
            const mAim = this.getManualAimDirection(p);
            p.targetYaw = Math.atan2(mAim.x, mAim.z);
          } else if (p.kickShotType === 'powerShot') {
            p.targetYaw = this.camYaw;
          } else {
            // While aiming a normal/finesse shot, face cleanly toward the opponent goal mouth!
            const attackDir = p.team === 'blue' ? 1 : -1;
            p.targetYaw = Math.atan2(attackDir * (this.config.pitch.length / 2) - p.pos.x, -p.pos.z);
          }
        }

        // Smooth FIFA Pro Camera tracking behind player (IDENTICAL for outfield & goalkeeper!)
        if (this.settings.cameraMode === 'follow' && this.simTime - this.lastManualCamTime > 0.65 && !this.isDraggingCam && !this.mouseLookEnabled) {
          let desiredCamYaw = this.camYaw;
          if (this.ballCarrier === p) {
            // Attacking with the ball: blend player heading + slight attacking goal sightline bias
            const attackDir = p.team === 'blue' ? 1 : -1;
            const goalYaw = Math.atan2(attackDir * (this.config.pitch.length / 2) - p.pos.x, -p.pos.z);
            desiredCamYaw = moveDir.lengthSq() > 0.08 ? p.yaw : goalYaw;
            let gDiff = goalYaw - desiredCamYaw;
            while (gDiff > Math.PI) gDiff -= Math.PI * 2;
            while (gDiff < -Math.PI) gDiff += Math.PI * 2;
            desiredCamYaw += gDiff * 0.32;
          } else {
            // Off the ball: keep play framed naturally toward the ball!
            const ballYaw = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
            desiredCamYaw = ballYaw;
          }
          let cDiff = desiredCamYaw - this.camYaw;
          while (cDiff > Math.PI) cDiff -= Math.PI * 2;
          while (cDiff < -Math.PI) cDiff += Math.PI * 2;
          const damp = this.ballCarrier === p ? 2.6 : 3.2;
          this.camYaw += cDiff * Math.min(1, dt * damp);
        }
      } else if (p.isRemoteHuman && this.phase === 'playing') {
        const ri = this.remoteInputs.get(p.peerId);
        if (ri) {
          moveDir.set(ri.mx || 0, 0, ri.mz || 0);
          if (moveDir.lengthSq() > 1) moveDir.normalize();
          wantsSprint = !!ri.sp;
          p.isJockeying = !!(ri.lt && this.ballCarrier !== p && !(p.isKeeper && this.isPlayerInOwnBox(p)));
          p.isShielding = !!(ri.lt && this.ballCarrier === p && !p.isCharging);
          p.isAgileDribble = !!(ri.rb && this.ballCarrier === p && !p.isCharging);
          p.isGkSpread = !!ri.gks;
          if (p.isCharging) {
            const cDur = p.kickShotType === 'powerShot'
              ? (this.config.kick.powerShotChargeTime || 1.05)
              : this.config.kick.chargeTime;
            p.kickCharge = Math.min(1, p.kickCharge + dt / cDur);
            p.kickCurve = ri.mc || 0;
            p.kickHeightAdjust = THREE.MathUtils.clamp((p.kickIsLob ? 0.8 : 0.44) - (ri.cp || 0.14) * 0.5, 0.14, 0.96);
          }
          if (moveDir.lengthSq() > 0.04 && !p.isCharging) {
            p.targetYaw = Math.atan2(moveDir.x, moveDir.z);
          } else if (p.isCharging && typeof ri.cy === 'number') {
            p.targetYaw = ri.cy;
          }
        }
      } else {
        const ai = this.computeAI(p, dt);
        moveDir = ai.moveDir;
        wantsSprint = ai.sprint;
      }

      this.updatePlayerMotion(p, moveDir, wantsSprint, dt);
      this.handlePlayerBallInteraction(p, dt);
      p.updateVisuals(dt, this.simTime);
    }

    this.handlePlayerCollisions();
    this.updateBallPhysics(dt);

    if (this.mpRole === 'host') {
      this._mpSnapAccum += dt;
      if (this._mpSnapAccum >= 0.041) {
        this._mpSnapAccum = 0;
        this.emitHostSnapshot();
      }
    }

    this.lastAimPoint = null;
    const hp = this.humanPlayer;
    if (hp && this.phase === 'playing') {
      const dragCfg = {
        quad: this.config.ball.airDragQuad,
        lin: this.config.ball.airDragLin,
        spinDrag: this.config.ball.spinDrag,
        rollingDecel: this.config.ball.rollingDecel,
      };
      if (hp.isCharging) {
        if (hp.kickShotType === 'pass' || hp.kickShotType === 'through') {
          const opts = hp.passOpts || {};
          const pv = this.computePassVector(hp, hp.kickCharge, !!opts.isThrough, !!opts.isDriven, !!opts.isLobbed);
          this.particles.updateTrajectory(hp.kickShotType, this.ball.pos, pv.vel, pv.spin, this.config.physics.gravity, this.config.ball.magnusStrength, dragCfg);
        } else {
          const kv = this.computeKickVector(hp, hp.kickCharge, hp.kickIsLob, hp.kickCurve, hp.kickHeightAdjust);
          if (kv.targetPoint) this.lastAimPoint = kv.targetPoint.clone();
          const modeKey = hp.kickShotType === 'finesse' ? 'finesse' : hp.kickShotType === 'powerShot' ? 'powerShot' : hp.kickIsLob ? 'cross' : 'shot';
          this.particles.updateTrajectory(modeKey, this.ball.pos, kv.vel, kv.spin, this.config.physics.gravity, this.config.ball.magnusStrength, dragCfg);
        }
      } else if ((this.curveLatched || Math.abs(this.manualCurve) > 0.14) && (this.ballCarrier === hp || hp.pos.distanceTo(this.ball.pos) < this.config.player.kickReach + 2.6)) {
        // Live curl preview arc whenever Curve Effect is dialed/latched!
        const kv = this.computeKickVector(hp, 0.62, false, this.manualCurve, 0.45);
        this.particles.updateTrajectory('finesse', this.ball.pos, kv.vel, kv.spin, this.config.physics.gravity, this.config.ball.magnusStrength, dragCfg);
      } else {
        this.particles.updateTrajectory(false);
      }
    } else {
      this.particles.updateTrajectory(false);
    }
    this.particles.updateTrail(this.ball.pos, this.ball.vel, this.ball.spin, dt);
  }

  finishMatch() {
    this.phase = 'fulltime';
    sound.playWhistle('fulltime');
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    if (this.mpRole === 'host') {
      this.mpRoom?.broadcastEvent('fulltime', { score: { ...this.score } });
    }
    this.emitHud();
  }

  updatePlayerMotion(p, moveDir, wantsSprint, dt) {
    const cfg = this.config.player;
    const gravity = this.config.physics.gravity;

    if (p.isRagdoll) {
      p.vel.y += gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y <= 0) {
        p.pos.y = 0;
        if (Math.abs(p.vel.y) > 3.5) {
          p.vel.y = -p.vel.y * 0.4;
          sound.playBounce(Math.abs(p.vel.y) / 14);
          this.particles.emit(p.pos, 5, { color: '#4ade80', speed: 3, upSpeed: 2, size: 0.11 });
        } else {
          p.vel.y = 0;
        }
        p.vel.x *= Math.pow(0.08, dt);
        p.vel.z *= Math.pow(0.08, dt);
      }
      this.clampPlayerToArena(p);
      return;
    }

    if (p.isSliding) {
      p.slideTimer -= dt;
      p.vel.x *= Math.pow(0.18, dt);
      p.vel.z *= Math.pow(0.18, dt);
      p.pos.addScaledVector(p.vel, dt);
      if (Math.random() < 0.45) {
        this.particles.emit(p.pos, 2, { color: ['#4ade80', '#927248'], speed: 3.2, upSpeed: 2.2, size: 0.12 });
      }
      if (p.slideTimer <= 0) p.isSliding = false;
      this.clampPlayerToArena(p);
      return;
    }

    // Pure Goalkeeper dive arc: preserve launch trajectory & keep facing fixed without spinning!
    if (p.diveTimer > 0) {
      p.vel.y += gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y <= 0) {
        p.pos.y = 0;
        p.vel.y = 0;
        p.onGround = true;
        p.vel.x *= Math.pow(0.05, dt);
        p.vel.z *= Math.pow(0.05, dt);
      } else {
        p.onGround = false;
        p.vel.x *= Math.pow(0.84, dt);
        p.vel.z *= Math.pow(0.84, dt);
      }
      this.clampPlayerToArena(p);
      return;
    }

    const moving = moveDir.lengthSq() > 0.04;
    if (wantsSprint && moving && p.stamina > 2 && !p.isCharging && !p.isShielding) {
      // FIFA 22 EXPLOSIVE SPRINT burst when accelerating from jog/standstill!
      if (!p.wasSprinting && p.explosiveCooldown <= 0 && !p.isJockeying) {
        p.explosiveTimer = cfg.explosiveBurstDuration || 0.42;
        p.explosiveCooldown = cfg.explosiveBurstCooldown || 1.6;
        if (p.isHuman) this.particles.emit(p.pos, 6, { color: ['#d9f94e', '#4ade80'], speed: 4.5, upSpeed: 2.2, size: 0.12 });
      }
      p.isSprinting = true;
      p.stamina = Math.max(0, p.stamina - cfg.sprintDrainPerSec * dt);
    } else {
      p.isSprinting = false;
      p.stamina = Math.min(cfg.sprintMax, p.stamina + cfg.sprintRegenPerSec * dt);
      // RT with no direction = instant FIFA 22 ball stop / brake!
      if (wantsSprint && !moving && p.onGround) {
        p.vel.x *= Math.pow(0.02, dt);
        p.vel.z *= Math.pow(0.02, dt);
      }
    }
    p.wasSprinting = p.isSprinting;

    const diffObj = this.presets.difficulties.find((d) => d.id === this.settings.difficulty) || this.presets.difficulties[1];
    let baseSpd = p.isSprinting ? cfg.sprintSpeed : cfg.walkSpeed;
    if (p.isJockeying) baseSpd = p.isSprinting ? (cfg.sprintJockeySpeed || 22) : (cfg.jockeySpeed || 14.5);
    else if (p.isShielding) baseSpd = cfg.strafeDribbleSpeed || 12.8;
    else if (p.isAgileDribble) baseSpd = cfg.agileDribbleSpeed || 18.8;
    else if (p.explosiveTimer > 0) baseSpd *= cfg.explosiveBurstMult || 1.18;
    const chargeSlow = p.isCharging ? (p.kickShotType === 'powerShot' ? 0.42 : 0.68) : 1;
    const maxSpd = baseSpd * (p.isHuman ? 1 : diffObj.speedMult) * chargeSlow;

    // Fluid HyperMotion responsiveness: snappy startup & crisp agile cuts without icy/stiff drag!
    const curSpd = Math.hypot(p.vel.x, p.vel.z);
    let turnDot = 1;
    if (moving && curSpd > 4.5) {
      turnDot = (p.vel.x * moveDir.x + p.vel.z * moveDir.z) / curSpd;
    }
    const isSharpCut = moving && curSpd > 8 && turnDot < -0.15;
    const groundRate = moving
      ? (p.isAgileDribble ? 15.5 : isSharpCut ? 8.2 : p.explosiveTimer > 0 ? 14.0 : 10.6)
      : (p.isJockeying || p.isAgileDribble ? 14.0 : 11.8);
    const rate = p.onGround ? groundRate : 3.2;
    const blend = 1 - Math.exp(-rate * dt);
    p.vel.x = THREE.MathUtils.lerp(p.vel.x, moveDir.x * maxSpd, blend);
    p.vel.z = THREE.MathUtils.lerp(p.vel.z, moveDir.z * maxSpd, blend);

    if (!p.onGround || p.vel.y > 0) p.vel.y += gravity * dt;

    p.pos.addScaledVector(p.vel, dt);
    if (p.pos.y <= 0) {
      p.pos.y = 0;
      p.vel.y = 0;
      p.onGround = true;
    }

    // Carve yaw organically along actual velocity + desired heading so legs never skate sideways!
    let desiredYaw = p.targetYaw;
    if (moving && curSpd > 5.0 && !p.isCharging && !p.isJockeying && !p.isShielding) {
      const vxNorm = p.vel.x / curSpd;
      const vzNorm = p.vel.z / curSpd;
      const velYaw = Math.atan2(vxNorm * 0.42 + moveDir.x * 0.58, vzNorm * 0.42 + moveDir.z * 0.58);
      desiredYaw = velYaw;
    }
    let diff = desiredYaw - p.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const yawRate = (cfg.turnSpeed || 13.5) * (p.isAgileDribble ? 1.45 : this.ballCarrier === p ? 1.15 : 1.0);
    p.yaw += diff * (1 - Math.exp(-yawRate * dt));

    if (p.isHuman && moving && p.onGround && Math.hypot(p.vel.x, p.vel.z) > 4) {
      sound.playFootstep(p.isSprinting);
    }

    this.clampPlayerToArena(p);
  }

  clampPlayerToArena(p) {
    // Allow players cleanly into the goal mouth up to the back net — NO invisible wall inside goal!
    const halfL = this.config.pitch.length / 2;
    const halfW = this.config.pitch.width / 2;
    const inGoalZ = Math.abs(p.pos.z) < this.config.pitch.goalWidth / 2 - 0.8;
    const maxX = inGoalZ ? halfL + this.config.pitch.goalDepth - 0.9 : halfL - 0.55;
    const maxZ = halfW - 0.55;
    p.pos.x = THREE.MathUtils.clamp(p.pos.x, -maxX, maxX);
    p.pos.z = THREE.MathUtils.clamp(p.pos.z, -maxZ, maxZ);
  }

  handlePlayerBallInteraction(p) {
    if (p.isRagdoll) {
      if (this.ballCarrier === p) this.ballCarrier = null;
      return;
    }
    // Kicker/passer cannot instantly re-trap their own shot or pass!
    if ((p.kickLockTimer || 0) > 0) return;

    const dx = this.ball.pos.x - p.pos.x;
    const dz = this.ball.pos.z - p.pos.z;
    const horizDist = Math.hypot(dx, dz);
    const dy = this.ball.pos.y - p.pos.y;
    const ballSpd = this.ball.vel.length();

    // Slide tackle knocks ball away from carrier cleanly!
    if (p.isSliding && horizDist < this.config.player.tackleHitRadius + 0.5 && this.ball.pos.y < 2.4 && this.stealCooldown <= 0) {
      this.ballCarrier = null;
      this.stealCooldown = 0.25;
      p.kickLockTimer = 0.3;
      this.ball.vel.x = p.slideDir.x * 38;
      this.ball.vel.z = p.slideDir.z * 38;
      this.ball.vel.y = 4.6;
      this.ball.spin.set(-2, 0, 0);
      this.lastTouchPlayer = p;
      sound.playKick(0.62, false, false);
      this.particles.emit(this.ball.pos, 10, { color: ['#bbf7d0', '#ffffff'], speed: 7, upSpeed: 4, size: 0.14 });
      return;
    }

    // Pre-timed aerial Header / Bicycle / Scorpion contact BEFORE ball hits the turf!
    if (p.pendingAcrobat && this.simTime <= p.pendingAcrobat.expires && this.ballCarrier !== p) {
      if (horizDist < this.config.player.kickReach + 2.9 && Math.abs(dy) < 4.5) {
        const aType = p.pendingAcrobat.type;
        p.pendingAcrobat = null;
        this.executeAcrobaticShot(p, aType);
        return;
      }
    }

    // Aerial header / volley (only when ball is truly airborne & not possessed!)
    if (!this.ballCarrier && !p.onGround && horizDist < 2.35 && this.ball.pos.y > 1.45 && dy > 0.6 && dy < 4.1 && p !== this.lastTouchPlayer) {
      const fwd = this.getAimDirection(p);
      this.ball.vel.x = fwd.x * 48 + p.vel.x * 0.4;
      this.ball.vel.z = fwd.z * 48 + p.vel.z * 0.4;
      this.ball.vel.y = 5.2;
      this.ball.spin.set(5.5, 0, 0);
      this.lastTouchPlayer = p;
      p.kickLockTimer = 0.3;
      sound.playKick(0.76, false, false);
      this.particles.emit(this.ball.pos, 12, { color: ['#ffffff', '#d9f94e'], speed: 7, upSpeed: 4, size: 0.16 });
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
      return;
    }

    // Goalkeeper save / catch! (Expanded vertical reach when diving upward for top-corner shots!)
    const gkReach = (this.config.player.gkSaveReach || 4.0) + (p.diveTimer > 0 ? 0.85 : 0);
    const gkHeightReach = p.diveTimer > 0 && (p.diveHeight || 0) > 0 ? 5.8 : 4.2;
    if (p.isKeeper && this.ballCarrier !== p && horizDist < gkReach && dy > -1.2 && dy < gkHeightReach && ballSpd > 8) {
      const wasOppShot = this.lastTouchPlayer && this.lastTouchPlayer.team !== p.team;
      // If GK pressed A (catch window active), cleanly CATCH the ball!
      if ((p.gkCatchWindow || 0) > 0) {
        this.ballCarrier = p;
        this.recordTouch(p);
        if (p.isHuman && wasOppShot) this.matchStats.saves++;
        this.ball.vel.set(0, 0, 0);
        this.stealCooldown = 0.45;
        p.gkCatchWindow = 0;
        sound.playBounce(0.6);
        sound.swellCrowd(0.75, 1.8);
        this.skillToast = { label: this.settings.lang === 'es' ? '¡ATAJADA!' : 'CLEAN CATCH!', expires: this.simTime + 1.1 };
        this.particles.emit(this.ball.pos, 14, { color: ['#22d3ee', '#ffffff'], speed: 6, upSpeed: 4, size: 0.15 });
        return;
      }
      const normal = this._tmpV1.set(dx, 0.35, dz).normalize();
      const saveSpd = Math.max(24, ballSpd * 0.62);
      this.ballCarrier = null;
      this.stealCooldown = 0.22;
      p.kickLockTimer = 0.3;
      this.ball.vel.copy(normal).multiplyScalar(saveSpd);
      this.ball.vel.y = Math.max(5.5, this.ball.vel.y * 0.4);
      this.recordTouch(p);
      if (p.isHuman && wasOppShot) this.matchStats.saves++;
      if (!p.isHuman || p.diveTimer <= 0) p.triggerDive(Math.sign(dz) || 1);
      sound.playKick(0.7, false, true);
      sound.swellCrowd(0.65, 1.6);
      this.particles.emit(this.ball.pos, 14, { color: ['#d9f94e', '#ffffff'], speed: 8, upSpeed: 5, size: 0.16 });
      return;
    }

    // TRUE STICKY POSSESSION:
    // Tighter radius & real fast-shot immunity so defenders DON'T vacuum-block shots, passes or crosses!
    if (horizDist < 2.25 && this.ball.pos.y < 2.15 && this.stealCooldown <= 0) {
      if (!this.ballCarrier) {
        if (ballSpd > 38 && p.team !== this.lastTouchPlayer?.team) {
          // Only deflect when literally colliding straight into body (< 1.15u)!
          if (horizDist < 1.15 && this.ball.pos.y < 1.75) {
            const normal = this._tmpV1.set(dx, 0.25, dz).normalize();
            this.ball.vel.copy(normal).multiplyScalar(ballSpd * 0.46);
            this.ball.vel.y = 4.2;
            this.recordTouch(p);
            p.kickLockTimer = 0.25;
            this.stealCooldown = 0.16;
            sound.playBounce(0.7);
            this.particles.emit(this.ball.pos, 8, { color: ['#ffffff', '#22d3ee'], speed: 5.5, upSpeed: 3.5, size: 0.12 });
          }
          return;
        }
        // Skillful First Touch! Sprinting into a fast incoming pass (>24u) pushes a heavy touch ahead;
        // slowing down or holding Shield/Agile Dribble cushions cleanly dead at your feet!
        if (ballSpd > 24 && p.isSprinting && !p.isShielding && !p.isAgileDribble && !p.isKeeper && !(p.isHuman && this.bufferedAction && this.simTime <= this.bufferedAction.expires)) {
          const touchDir = Math.hypot(p.vel.x, p.vel.z) > 1.2
            ? this._tmpV1.set(p.vel.x, 0, p.vel.z).normalize()
            : p.getForwardVector(this._tmpV1);
          this.ball.vel.set(touchDir.x * 21, 0.55, touchDir.z * 21);
          this.ball.spin.set(3.5, 0, 0);
          this.recordTouch(p);
          p.kickLockTimer = 0.2;
          this.stealCooldown = 0.12;
          sound.playBounce(0.45);
          this.particles.emit(this.ball.pos, 5, { color: ['#d9f94e', '#ffffff'], speed: 4, upSpeed: 2, size: 0.1 });
          return;
        }
        // Clean FIFA first-touch control!
        this.ballCarrier = p;
        this.recordTouch(p);
        this.stealCooldown = 0.2;
        if (p.isHuman && this.bufferedAction && this.simTime <= this.bufferedAction.expires) {
          const act = this.bufferedAction;
          this.bufferedAction = null;
          if (act.type === 'pass') {
            this.doGroundPass(p, act.isThrough, act.isDriven, act.isLobbed, act.powerNorm ?? null);
          } else if (act.type === 'shoot') {
            p.kickShotType = act.shotType || 'normal';
            this.executeKick(p, act.powerNorm, act.isLob, act.curveVal, act.heightNorm);
          }
        }
      } else if (this.ballCarrier !== p && this.ballCarrier.team !== p.team) {
        // Active Skill Moves create genuine ankle-breaker separation against careless steals!
        if (this.ballCarrier.skillTimer > 0.12) return;
        // Shielding (L2) & Agile Dribbling (R1) protect the ball tightly against careless lunges!
        const stealReach = (this.ballCarrier.isShielding || this.ballCarrier.isAgileDribble) ? 1.25 : 1.72;
        if (horizDist < stealReach && !this.ballCarrier.isSliding) {
          this.ballCarrier = p;
          this.recordTouch(p);
          if (p.isHuman) this.matchStats.tackles++;
          this.stealCooldown = 0.48;
          sound.playBounce(0.42);
          this.particles.emit(this.ball.pos, 6, { color: ['#ffffff', '#38bdf8'], speed: 4, upSpeed: 2, size: 0.11 });
        }
      }
    }
  }

  handlePlayerCollisions() {
    for (let i = 0; i < this.players.length; i++) {
      const a = this.players[i];
      for (let j = i + 1; j < this.players.length; j++) {
        const b = this.players[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dist = Math.hypot(dx, dz);
        const minDist = this.config.player.radius * 2;

        if (dist < minDist && dist > 0.001 && Math.abs(a.pos.y - b.pos.y) < 1.8) {
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.5;
          a.pos.x -= nx * overlap;
          a.pos.z -= nz * overlap;
          b.pos.x += nx * overlap;
          b.pos.z += nz * overlap;

          if (a.isSliding && !b.isRagdoll && a.team !== b.team) {
            b.triggerRagdoll(new THREE.Vector3(a.slideDir.x * 14, 7.2, a.slideDir.z * 14));
            sound.playRagdollBonk(0.95);
            this.particles.emit(b.pos.clone().setY(1.2), 14, { color: ['#ffffff', '#facc15'], speed: 7, upSpeed: 6, size: 0.14 });
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
            this.hitStopTimer = 0.04;
          } else if (b.isSliding && !a.isRagdoll && a.team !== b.team) {
            a.triggerRagdoll(new THREE.Vector3(b.slideDir.x * 14, 7.2, b.slideDir.z * 14));
            sound.playRagdollBonk(0.95);
            this.particles.emit(a.pos.clone().setY(1.2), 14, { color: ['#ffffff', '#facc15'], speed: 7, upSpeed: 6, size: 0.14 });
            this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
            this.hitStopTimer = 0.04;
          } else if (!a.isRagdoll && !b.isRagdoll) {
            const relSpd = Math.hypot(a.vel.x - b.vel.x, a.vel.z - b.vel.z);
            if (relSpd > 22) {
              const push = new THREE.Vector3(nx * 7, 4.4, nz * 7);
              b.triggerRagdoll(push, 0.85);
              a.triggerRagdoll(push.clone().negate().setY(4), 0.72);
              sound.playRagdollBonk(0.7);
            }
          }
        }
      }
    }
  }

  updateBallPhysics(dt) {
    const b = this.ball;
    const bc = this.config.ball;
    const p = this.config.pitch;
    const halfL = p.length / 2;
    const halfW = p.width / 2;

    // IF POSSESSED: keep ball firmly glued right in front of carrier + choreographed skill dances!
    if (this.ballCarrier && this.phase === 'playing') {
      const c = this.ballCarrier;
      if (c.isRagdoll || c.isSliding) {
        this.ballCarrier = null;
      } else {
        const fwd = c.getForwardVector(this._tmpV1);
        const right = this._tmpV2.set(-fwd.z, 0, fwd.x);
        const moveSpd = Math.hypot(c.vel.x, c.vel.z);
        // AUTHENTIC FIFA FOOTFALL DRIBBLE TOUCHES:
        // Ball rolls crisply ahead of alternating feet (calibrated to jugador3.glb & 0.57u ball!)
        const touchPulse = moveSpd > 1.8
          ? Math.abs(Math.sin(c.stridePhase * (c.isAgileDribble ? 1.24 : 1.0))) * (c.isSprinting ? 0.78 : c.isAgileDribble ? 0.2 : 0.38)
          : 0;
        let fwdOff = (c.isShielding ? 1.58 : c.isAgileDribble ? 1.68 : c.isSprinting ? 2.22 : 1.92) + touchPulse;
        let sideOff = moveSpd > 1.8
          ? Math.sin(c.stridePhase * (c.isAgileDribble ? 1.24 : 1.0)) * (c.isAgileDribble ? 0.38 : c.isShielding ? 0.14 : 0.24)
          : 0.08;
        let yOff = b.radius;

        if (c.skillTimer > 0) {
          const skDur = c.skillDuration || 0.65;
          const skProg = Math.min(1, 1 - c.skillTimer / skDur);
          if (c.skillType === 'stepover') {
            fwdOff = 2.05;
            sideOff = Math.sin(skProg * Math.PI * 2) * 0.45;
          } else if (c.skillType === 'roulette') {
            fwdOff = 1.42 + skProg * 0.92;
            sideOff = Math.sin(skProg * Math.PI * 2) * 0.65;
          } else if (c.skillType === 'elastico') {
            fwdOff = 2.0;
            sideOff = Math.sin(skProg * Math.PI * 2) * 1.45;
          } else if (c.skillType === 'croqueta') {
            fwdOff = 1.62 + skProg * 0.45;
            sideOff = -0.82 + skProg * 1.72;
          } else if (c.skillType === 'rainbow') {
            if (skProg < 0.42) {
              fwdOff = -0.58;
              sideOff = 0;
              yOff = b.radius + 0.16;
            } else {
              this.ballCarrier = null;
              this.stealCooldown = 0.48;
              b.vel.copy(fwd).multiplyScalar(28 + Math.hypot(c.vel.x, c.vel.z) * 0.4);
              b.vel.y = 19.5;
              b.spin.set(-14, 0, 0);
              c.vel.y = 7.2;
              c.onGround = false;
              this.particles.emit(b.pos, 16, { color: ['#d9f94e', '#38bdf8', '#f02d47'], speed: 8, upSpeed: 8, size: 0.16 });
              this.updateBallVisuals();
              return;
            }
          }
        }

        const targetPos = this._tmpV3.copy(c.pos).addScaledVector(fwd, fwdOff).addScaledVector(right, sideOff);
        targetPos.y = yOff;
        // Allow carrying the ball straight across the goal line into the net (NO invisible wall!)
        const inGoalMouthZ = Math.abs(targetPos.z) < p.goalWidth / 2 - b.radius * 0.35;
        const maxCarryX = inGoalMouthZ ? halfL + p.goalDepth - b.radius : halfL - b.radius;
        targetPos.x = THREE.MathUtils.clamp(targetPos.x, -maxCarryX, maxCarryX);
        targetPos.z = THREE.MathUtils.clamp(targetPos.z, -halfW + b.radius, halfW - b.radius);

        // Smooth momentum-driven dribble catchup (fast crisp lock on R1 Agile / L2 Shield, natural rolling lag on sprint!)
        const prevBx = b.pos.x;
        const prevBz = b.pos.z;
        const catchRate = c.isAgileDribble ? 28 : c.isShielding ? 26 : c.isSprinting ? 14 : 20;
        b.pos.lerp(targetPos, 1 - Math.exp(-catchRate * dt));
        b.vel.set((b.pos.x - prevBx) / Math.max(0.005, dt), 0, (b.pos.z - prevBz) / Math.max(0.005, dt));
        b.spin.set(0, 0, 0);
        // Goal ONLY when entire ball crosses goal line (halfL + ball.radius) -> ball continues rolling into net!
        if (Math.abs(b.pos.x) >= halfL + b.radius && inGoalMouthZ && b.pos.y < p.goalHeight) {
          this.ballCarrier = null;
          b.vel.set(c.vel.x || Math.sign(b.pos.x) * 16, 1.2, c.vel.z);
          if (this.phase === 'playing') {
            const scoringSide = b.pos.x > 0 ? 1 : -1;
            this.onGoalScored(scoringSide === 1 ? 'blue' : 'red', scoringSide);
          }
        }
        this.updateBallVisuals();
        return;
      }
    }

    // Direction-independent FIFA Magnus aerodynamics:
    // b.spin.y = side curl (finesse bends left/right)
    // b.spin.x = topspin (>0 dips ball downward cleanly under crossbar) / backspin (<0 floats pass/cross)
    const horizSpd = Math.hypot(b.vel.x, b.vel.z);
    if (horizSpd > 2.5 && b.spin.lengthSq() > 0.04) {
      const dirX = b.vel.x / horizSpd;
      const dirZ = b.vel.z / horizSpd;
      const sideScale = bc.magnusStrength * 0.036;
      // Perpendicular horizontal curl: (-dirZ, 0, dirX)
      b.vel.x += -dirZ * b.spin.y * horizSpd * sideScale * dt;
      b.vel.z += dirX * b.spin.y * horizSpd * sideScale * dt;
      // True vertical topspin dip / backspin lift when airborne
      if (b.pos.y > b.radius + 0.08) {
        b.vel.y -= b.spin.x * horizSpd * sideScale * 0.55 * dt;
      }
    }

    // FIFA 22 TRUE BALL PHYSICS: quadratic aerodynamic air drag + rolling friction + spin-bounce transfer!
    const preSpd = b.vel.length();
    b.vel.y += this.config.physics.gravity * dt;

    if (b.pos.y > b.radius + 0.06) {
      const quadDrag = bc.airDragQuad ?? 0.0042;
      const linDrag = bc.airDragLin ?? 0.16;
      const dragFactor = Math.max(0.5, 1 - (quadDrag * preSpd + linDrag) * dt);
      b.vel.multiplyScalar(dragFactor);
    }
    b.spin.multiplyScalar(Math.pow(bc.spinDrag, dt * 60));

    const spd = b.vel.length();
    if (spd > bc.maxSpeed) b.vel.multiplyScalar(bc.maxSpeed / spd);

    const prevBallX = b.pos.x;
    b.pos.addScaledVector(b.vel, dt);

    if (b.pos.y < b.radius) {
      b.pos.y = b.radius;
      if (Math.abs(b.vel.y) > 1.8) {
        sound.playBounce(Math.abs(b.vel.y) / 16);
        if (Math.abs(b.vel.y) > 6.5) {
          this.particles.emit(new THREE.Vector3(b.pos.x, 0.1, b.pos.z), 5, { color: '#4ade80', speed: 3, upSpeed: 2.5, size: 0.1 });
        }
        // Topspin makes ball skip forward faster off turf; backspin checks up!
        const hSpdNow = Math.hypot(b.vel.x, b.vel.z);
        if (hSpdNow > 1 && Math.abs(b.spin.x) > 0.5) {
          const skip = b.spin.x * (bc.bounceSpinTransfer ?? 0.22);
          b.vel.x += (b.vel.x / hSpdNow) * skip;
          b.vel.z += (b.vel.z / hSpdNow) * skip;
          b.spin.x *= 0.45;
        }
        b.vel.y = -b.vel.y * bc.restitution;
      } else {
        b.vel.y = 0;
      }
      // Realistic turf rolling deceleration
      const rollSpd = Math.hypot(b.vel.x, b.vel.z);
      if (rollSpd > 0.05) {
        const drop = (bc.rollingDecel ?? 11.5) * dt;
        const scale = Math.max(0, rollSpd - drop) / rollSpd;
        b.vel.x *= scale * Math.pow(bc.groundFriction, dt * 60);
        b.vel.z *= scale * Math.pow(bc.groundFriction, dt * 60);
      } else {
        b.vel.x = 0;
        b.vel.z = 0;
      }
    }

    // Ragdoll headshot knockdown (Power Shots blast blockers with heavier radius & impulse!)
    if (spd > 21) {
      const hitRadius = spd > 82 ? 1.55 : 1.15;
      const ragDur = spd > 82 ? 1.35 : 1.0;
      for (const pl of this.players) {
        if (pl.isRagdoll || pl === this.lastTouchPlayer) continue;
        const d = pl.pos.distanceTo(b.pos);
        if (d < hitRadius && b.pos.y > 0.5 && b.pos.y < 3.2) {
          pl.triggerRagdoll(b.vel.clone().multiplyScalar(spd > 82 ? 0.55 : 0.45).setY(spd > 82 ? 8.2 : 6.2), ragDur);
          b.vel.multiplyScalar(spd > 82 ? 0.65 : -0.42);
          sound.playRagdollBonk(1.0);
          this.particles.emit(b.pos, spd > 82 ? 18 : 10, { color: ['#fbbf24', '#ffffff', '#f97316'], speed: 7, upSpeed: 5, size: 0.16 });
        }
      }
    }

    // Goalposts & crossbars
    for (const seg of this.stadium.goalPostSegments) {
      const cp = closestPointOnSegment(b.pos, seg.a, seg.b, this._tmpV2);
      const diff = this._tmpV3.subVectors(b.pos, cp);
      const dist = diff.length();
      const minD = b.radius + seg.r;
      if (dist < minD && dist > 0.0001) {
        diff.divideScalar(dist);
        b.pos.copy(cp).addScaledVector(diff, minD);
        const vn = b.vel.dot(diff);
        if (vn < 0) {
          b.vel.addScaledVector(diff, -(1 + bc.postRestitution) * vn);
          sound.playPostClang(Math.min(1, Math.abs(vn) / 14));
          this.particles.emit(cp, 14, { color: ['#ffffff', '#fef08a'], speed: 8, upSpeed: 5, size: 0.13 });
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
        }
      }
    }

    // Goal mouth check vs INVISIBLE PITCH WALLS:
    // - Inside the goal frame: ZERO invisible wall on the goal line; ball only scores when the ENTIRE ball
    //   crosses halfL + b.radius, and keeps traveling cleanly until physically impacting the deformable net!
    const goalHalfW = p.goalWidth / 2 - p.postRadius * 0.5;
    const goalInnerH = p.goalHeight - p.postRadius * 0.5;
    const alreadyInsideGoal = Math.abs(prevBallX) > halfL;
    const enteringGoalMouth = Math.abs(b.pos.z) < goalHalfW && b.pos.y < goalInnerH;

    if ((alreadyInsideGoal || enteringGoalMouth) && Math.abs(b.pos.x) >= halfL - b.radius) {
      const scoringSide = (alreadyInsideGoal ? prevBallX : b.pos.x) > 0 ? 1 : -1;
      const backNetX = scoringSide * (halfL + p.goalDepth - b.radius);
      const sideNetZ = p.goalWidth / 2 - b.radius;
      const topNetY = p.goalHeight - b.radius;

      // Collide physically with Back Net, Side Nets, and Top Net (triggering visible deformable ripple!)
      if ((scoringSide === 1 && b.pos.x >= backNetX) || (scoringSide === -1 && b.pos.x <= backNetX)) {
        b.pos.x = backNetX;
        const imp = Math.min(3.6, Math.max(0.9, b.vel.length() / 11));
        this.stadium.applyNetImpulse(b.pos, b.vel.clone().normalize(), imp);
        if (Math.abs(b.vel.x) > 4) sound.playBounce(0.45);
        b.vel.x *= -0.18;
        b.vel.z *= 0.42;
        b.vel.y *= 0.45;
      }
      if (Math.abs(b.pos.z) >= sideNetZ) {
        const sSign = Math.sign(b.pos.z);
        b.pos.z = sSign * sideNetZ;
        const imp = Math.min(3.0, Math.max(0.8, b.vel.length() / 12));
        this.stadium.applyNetImpulse(b.pos, this._tmpV1.set(0, 0, sSign), imp);
        if (Math.abs(b.vel.z) > 4) sound.playBounce(0.4);
        b.vel.z *= -0.25;
        b.vel.x *= 0.72;
      }
      if (b.pos.y >= topNetY) {
        b.pos.y = topNetY;
        const imp = Math.min(2.8, Math.max(0.8, b.vel.length() / 12));
        this.stadium.applyNetImpulse(b.pos, this._tmpV1.set(0, 1, 0), imp);
        b.vel.y *= -0.25;
        b.vel.x *= 0.72;
      }

      // GOAL ONLY WHEN THE WHOLE BALL CROSSES THE GOAL LINE (|x| >= halfL + ball.radius)!
      if (Math.abs(b.pos.x) >= halfL + b.radius) {
        if (this.phase === 'playing' && this.mpRole !== 'client') {
          const scoringTeam = scoringSide === 1 ? 'blue' : 'red';
          this.onGoalScored(scoringTeam, scoringSide);
        } else if (this.phase === 'lobby' && (Math.abs(b.pos.x) >= halfL + p.goalDepth - b.radius - 0.35 || b.vel.length() < 4)) {
          this.stadium.setCrowdExcitement(0.8);
          this.resetBallCenter();
        }
      }
    } else {
      // INVISIBLE BOUNDARY WALLS ON ±halfL AND ±halfW (strictly outside goal mouth!)
      const wallX = halfL - b.radius;
      const wallZ = halfW - b.radius;
      const wallRest = bc.wallRestitution ?? 0.72;

      if (Math.abs(b.pos.z) > wallZ) {
        const sign = Math.sign(b.pos.z);
        b.pos.z = sign * wallZ;
        if (Math.abs(b.vel.z) > 3.5) {
          this.stadium.spawnWallRipple(this._tmpV1.set(b.pos.x, b.pos.y, sign * halfW), this._tmpV2.set(0, 0, -sign));
          sound.playBounce(Math.min(0.85, Math.abs(b.vel.z) / 22));
        }
        b.vel.z *= -wallRest;
      }

      if (Math.abs(b.pos.x) > wallX) {
        const sign = Math.sign(b.pos.x);
        b.pos.x = sign * wallX;
        if (Math.abs(b.vel.x) > 3.5) {
          this.stadium.spawnWallRipple(this._tmpV1.set(sign * halfL, b.pos.y, b.pos.z), this._tmpV2.set(-sign, 0, 0));
          sound.playBounce(Math.min(0.85, Math.abs(b.vel.x) / 22));
        }
        b.vel.x *= -wallRest;
      }
    }

    this.updateBallVisuals();
  }

  onGoalScored(scoringTeam, goalSide) {
    if (!this.isPractice) this.score[scoringTeam]++;
    const scorer = this.lastTouchPlayer;
    const isOwnGoal = scorer && scorer.team !== scoringTeam;
    if (!isOwnGoal && !this.isPractice) {
      if (scorer?.isHuman) this.matchStats.goals++;
      if (this.prevTouchPlayer?.isHuman && this.prevTouchTeam === scoringTeam && this.prevTouchPlayer !== scorer) {
        this.matchStats.assists++;
      }
    }
    this.lastGoalInfo = {
      team: scoringTeam,
      scorerName: scorer ? scorer.name : scoringTeam.toUpperCase(),
      scorerIsHuman: !!scorer?.isHuman,
      scorerTeam: scorer?.team || scoringTeam,
      scorerIsKeeper: !!scorer?.isKeeper,
      scorerNumber: scorer?.number || 9,
      scorerRole: scorer?.isKeeper
        ? (this.settings.lang === 'es' ? 'POR' : 'GK')
        : scorer?.slotRole === 'left'
        ? (this.settings.lang === 'es' ? 'EI' : 'LW')
        : scorer?.slotRole === 'right'
        ? (this.settings.lang === 'es' ? 'ED' : 'RW')
        : scorer?.slotRole?.startsWith('cm')
        ? (this.settings.lang === 'es' ? 'MC' : 'CM')
        : scorer?.slotRole?.startsWith('cb')
        ? (this.settings.lang === 'es' ? 'DFC' : 'CB')
        : (this.settings.lang === 'es' ? 'DC' : 'ST'),
      isOwnGoal,
      speedKmh: Math.min(185, Math.max(48, this.lastShotSpeed || Math.round(this.ball.vel.length() * 1.6))),
    };
    this.phase = 'goal';
    this.goalTimer = this.config.celebration.duration;
    this._replayGoalSide = goalSide;
    this._prevGoalCut = -1;
    this.bufferedAction = null;
    // Trigger authentic equipped FIFA celebration on the scorer!
    if (scorer && !scorer.isRagdoll) {
      const cel = scorer.isHuman
        ? (this.equipped?.celebrations || 'cel_siu')
        : ['cel_siu', 'cel_flip', 'cel_slide', 'cel_plop'][scorer.id.length % 4];
      scorer.triggerCelebration(cel, this.config.celebration.duration);
      const celNames = {
        cel_siu: 'SIUUU!',
        cel_flip: this.settings.lang === 'es' ? '¡VOLTERETA!' : 'BACKFLIP!',
        cel_slide: this.settings.lang === 'es' ? '¡DESLIZADA!' : 'KNEE SLIDE!',
        cel_plop: 'RAGDOLL PLOP!',
      };
      this.celebrationLabel = celNames[cel] || 'SIUUU!';
      // Point scorer diagonally toward corner flag/crowd for cinematic broadcast framing!
      const crowdZ = Math.sign(scorer.pos.z || 1) * 0.65;
      scorer.targetYaw = Math.atan2(goalSide * 0.75, crowdZ);
    }
    this.stadium.setCrowdExcitement(1.0);
    const tc = this.teams[scoringTeam];
    const useCustomFx = !!scorer?.isHuman;
    const fxPalette = !useCustomFx
      ? [tc.primary, tc.accent]
      : this.goalFxStyle === 'fx_cyan_wave' ? ['#22d3ee', '#2dd4bf', '#ffffff']
      : this.goalFxStyle === 'fx_gold_fire' ? ['#facc15', '#fb923c', '#ffffff']
      : this.goalFxStyle === 'fx_galaxy' ? ['#c084fc', '#38bdf8', '#facc15']
      : [tc.primary, tc.accent];
    this.particles.emitGoalConfetti(goalSide * (this.config.pitch.length / 2), this.config.pitch.width, fxPalette);
    sound.playWhistle('goal');
    sound.playGoalHorn();
    this.shakeIntensity = 0.48;
    if (this.mpRole === 'host') {
      this.mpRoom?.broadcastEvent('goal', {
        scoringTeam,
        goalSide,
        score: { ...this.score },
        info: this.lastGoalInfo,
        celebrationLabel: this.celebrationLabel,
      });
    }
    this.emitHud();
  }

  updateBallVisuals() {
    const bp = this.ball.visualPos || this.ball.pos;
    this.ballMesh.position.copy(bp);
    this.ballMesh.rotation.z -= this.ball.vel.x * 0.032;
    this.ballMesh.rotation.x += this.ball.vel.z * 0.032;
    this.ballMesh.rotation.y += this.ball.spin.y * 0.025;

    const s = Math.max(0.4, 1 - bp.y * 0.07);
    this.ballShadow.position.set(bp.x, 0.03, bp.z);
    this.ballShadow.scale.set(s, 1, s);
    this.ballShadow.material.opacity = Math.max(0.08, 0.36 - bp.y * 0.03);
  }

  // --- SMART TACTICAL FOOTBALL 8 AI (ANTI-BUNCHING!) ---

  computeAI(p, dt) {
    const move = new THREE.Vector3();
    let sprint = false;
    if (p.isRagdoll || p.isSliding) return { moveDir: move, sprint };

    const diffObj = this.presets.difficulties.find((d) => d.id === this.settings.difficulty) || this.presets.difficulties[1];
    const attackDir = p.team === 'blue' ? 1 : -1;
    const halfL = this.config.pitch.length / 2;
    const halfW = this.config.pitch.width / 2;
    const ownGoalX = -attackDir * halfL;
    const oppGoal = new THREE.Vector3(attackDir * halfL, 2.2, (Math.random() - 0.5) * 8.5);
    const distBall = p.pos.distanceTo(this.ball.pos);

    // Goalkeeper smart angle positioning
    if (p.isKeeper) {
      const targetX = ownGoalX + attackDir * 5.2;
      const clampedZ = THREE.MathUtils.clamp(this.ball.pos.z * 0.55, -this.config.pitch.goalWidth * 0.44, this.config.pitch.goalWidth * 0.44);
      const target = new THREE.Vector3(targetX, 0, clampedZ);
      const toTarget = target.sub(p.pos);
      toTarget.y = 0;
      if (toTarget.length() > 0.6) {
        move.copy(toTarget.normalize());
        sprint = Math.abs(this.ball.pos.x - ownGoalX) < 52;
      }
      p.targetYaw = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);

      if (distBall < 3.4 && Math.abs(this.ball.pos.x - ownGoalX) < 22) {
        const clearDir = new THREE.Vector3(attackDir, 0, (Math.random() - 0.5) * 0.7).normalize();
        this.ball.vel.copy(clearDir).multiplyScalar(36);
        this.ball.vel.y = 10.5;
        this.lastTouchPlayer = p;
        p.kickAnimTimer = 0.32;
        sound.playKick(0.75, false, true);
      }
      return { moveDir: move, sprint };
    }

    // GUARANTEED PASS when the HUMAN (or open teammate) calls ¡PÁSALA!
    const caller = this.players.find((o) => o !== p && o.team === p.team && o.passCallTimer > 0);
    if ((this.ballCarrier === p || (distBall < 3.6 && !this.ballCarrier)) && caller && (caller.isHuman || p.aiDecisionTimer <= 0)) {
      const lead = caller.pos.clone().addScaledVector(caller.vel, 0.35);
      const delta = lead.sub(this.ball.pos);
      delta.y = 0;
      const passDist = Math.max(6, delta.length());
      const rollA = this.config.ball.rollingDecel ?? 6.2;
      const idealT = THREE.MathUtils.clamp(passDist / 52, 0.26, 1.05);
      const solvedV = THREE.MathUtils.clamp(passDist / idealT + 0.5 * rollA * idealT + 3.5, 36, 76);
      this.ball.vel.copy(delta.divideScalar(passDist)).multiplyScalar(solvedV);
      this.ball.vel.y = passDist > 50 ? THREE.MathUtils.clamp(passDist * 0.14, 4, 13) : 0.35;
      if (this.ballCarrier === p) this.ballCarrier = null;
      p.kickLockTimer = 0.42;
      this.stealCooldown = 0.08;
      this.recordTouch(p, true);
      p.passAnimTimer = 0.24;
      p.aiDecisionTimer = 0.55;
      p.aiCarryTime = 0;
      caller.passCallTimer = 0;
      sound.playKick(0.55, false, passDist > 50);
      return { moveDir: move, sprint };
    }

    // FULL-TEAM TACTICAL ROLES using pre-sorted team arrays (zero per-player filter/sort allocations!)
    const teammates = p.team === 'blue' ? this._aiBlueField : this._aiRedField;
    const rank = teammates.indexOf(p);
    const humanContain = this.teammateContainActive && this.humanPlayer?.team === p.team && !p.isHuman && teammates.find((o) => !o.isHuman) === p;
    const isPrimaryChaser = (rank === 0 && !p.isHuman) || humanContain;
    const isSupport = rank === 1 && !p.isHuman;
    const teamPossession = (this.ballCarrier?.team === p.team) || (!this.ballCarrier && this.lastTouchPlayer?.team === p.team);
    const carrierIsOpp = this.ballCarrier && this.ballCarrier.team !== p.team;

    p.aiDecisionTimer -= dt;
    if (this.ballCarrier === p) p.aiCarryTime = (p.aiCarryTime || 0) + dt;
    else p.aiCarryTime = 0;

    if (this.ballCarrier === p || (isPrimaryChaser && distBall < 3.0 && !carrierIsOpp)) {
      const oppGk = this.players.find((o) => o.team !== p.team && o.isKeeper);
      const cornerZ = oppGk
        ? (oppGk.pos.z >= 0 ? -this.config.pitch.goalWidth * 0.34 : this.config.pitch.goalWidth * 0.34)
        : (Math.random() > 0.5 ? 1 : -1) * (this.config.pitch.goalWidth * 0.3);
      const targetGoal = new THREE.Vector3(attackDir * halfL, 2.0, cornerZ);

      // Find nearest pressing opponent + check whether direct shot lane is blocked
      let oppDist = 999;
      let nearestOpp = null;
      let shotLaneBlocked = false;
      const toGoalVec = targetGoal.clone().sub(this.ball.pos);
      toGoalVec.y = 0;
      const distGoal = Math.max(1, toGoalVec.length());
      const goalDir = toGoalVec.clone().divideScalar(distGoal);

      for (let i = 0; i < this._aiAllActive.length; i++) {
        const o = this._aiAllActive[i];
        if (o.team === p.team) continue;
        const od = o.pos.distanceTo(p.pos);
        if (od < oppDist) {
          oppDist = od;
          nearestOpp = o;
        }
        if (!o.isKeeper) {
          const rel = o.pos.clone().sub(this.ball.pos);
          rel.y = 0;
          const proj = rel.dot(goalDir);
          if (proj > 1.5 && proj < Math.min(distGoal - 3, 24)) {
            const perp = rel.clone().addScaledVector(goalDir, -proj).length();
            if (perp < 2.6) shotLaneBlocked = true;
          }
        }
      }

      // ALWAYS drive purposefully upfield toward goal & angle away from nearest defender!
      const driveDir = goalDir.clone();
      if (nearestOpp && oppDist < 17) {
        const awayX = p.pos.x - nearestOpp.pos.x;
        const awayZ = p.pos.z - nearestOpp.pos.z;
        const awayLen = Math.max(0.5, Math.hypot(awayX, awayZ));
        const avoidWeight = (17 - oppDist) / 17;
        // Steer cleanly sideways/forward away from incoming tackle without turning backwards!
        driveDir.z += (awayZ / awayLen) * avoidWeight * 0.95;
        driveDir.x += Math.max(0, (awayX / awayLen) * attackDir) * attackDir * avoidWeight * 0.35;
        driveDir.normalize();
      }
      move.copy(driveDir);
      p.targetYaw = Math.atan2(move.x, move.z);
      sprint = oppDist > 9.5 || distGoal > 48;

      const alignedWithGoal = (targetGoal.x - p.pos.x) * attackDir > 3;
      const decentAngle = Math.abs(p.pos.z) < 48 && (distGoal < 46 || Math.abs(p.pos.z) < 36);

      if (p.aiDecisionTimer <= 0 && (this.ballCarrier === p || distBall < 3.0)) {
        // 1. REALISTIC SMART SHOOTING (inside box on sight OR clean mid/long-range opportunity!)
        const inBox = distGoal < 42 && alignedWithGoal && Math.abs(p.pos.z) < 42;
        const goodMidShot = distGoal < 78 && alignedWithGoal && decentAngle && !shotLaneBlocked;
        const wantShot =
          (inBox && (!shotLaneBlocked || oppDist < 12) && Math.random() < 0.86) ||
          (goodMidShot && Math.random() < (distGoal < 56 ? 0.62 : 0.44));

        if (wantShot) {
          const aimSpread = (1 - diffObj.shootAccuracy) * 4.2;
          const shotTarget = new THREE.Vector3(
            attackDir * halfL,
            2.0,
            THREE.MathUtils.clamp(cornerZ + (Math.random() - 0.5) * aimSpread, -this.config.pitch.goalWidth * 0.42, this.config.pitch.goalWidth * 0.42)
          );
          const aim = shotTarget.sub(this.ball.pos);
          aim.y = 0;
          const shotDist = Math.max(6, aim.length());
          aim.divideScalar(shotDist);
          const pwr = THREE.MathUtils.clamp(58 + shotDist * 0.34 + Math.random() * 14 * diffObj.speedMult, 58, 88);
          const lift = shotDist > 52 ? 7.2 + Math.random() * 3.8 : 3.2 + Math.random() * 4.8;
          this.ball.vel.set(aim.x * pwr, lift, aim.z * pwr);
          this.ball.spin.set(9.5, (Math.random() - 0.5) * 16, 0);
          if (this.ballCarrier === p) this.ballCarrier = null;
          p.kickLockTimer = 0.38;
          this.stealCooldown = 0.08;
          this.recordTouch(p);
          this.lastShotSpeed = Math.min(144, Math.round(this.ball.vel.length() * 1.6));
          this.shotSpeedTimer = 2.4;
          p.kickAnimTimer = 0.34;
          p.aiDecisionTimer = 0.7 + Math.random() * 0.35;
          p.aiCarryTime = 0;
          sound.playKick(0.82, true, false);
          return { moveDir: move, sprint };
        }

        // 2. PROGRESSIVE PASS (only when pressed OR spotting a genuinely better open forward run — never endless ping-pong!)
        const minHoldMet = (p.aiCarryTime || 0) > 0.38;
        const underPressure = oppDist < 13.5;
        let bestTarget = null;
        let bestScore = -999;

        if (minHoldMet || underPressure) {
          for (const mate of this.players) {
            if (mate === p || mate.team !== p.team || mate.isKeeper || mate.isRagdoll) continue;
            const d = mate.pos.distanceTo(p.pos);
            if (d < 14 || d > 98) continue;
            const adv = (mate.pos.x - p.pos.x) * attackDir;
            // Avoid backwards ping-pong passes unless urgently pressed!
            if (adv < -6 && oppDist >= 9.5) continue;

            // Check passing lane & nearest defender to receiver
            const passDir = mate.pos.clone().sub(p.pos).setY(0).normalize();
            let lanePenalty = 0;
            let nearDef = 99;
            for (let k = 0; k < this._aiAllActive.length; k++) {
              const o = this._aiAllActive[k];
              if (o.team === p.team) continue;
              const od = o.pos.distanceTo(mate.pos);
              if (od < nearDef) nearDef = od;
              const rel = o.pos.clone().sub(p.pos).setY(0);
              const proj = rel.dot(passDir);
              if (proj > 2 && proj < d - 3) {
                const perp = rel.clone().addScaledVector(passDir, -proj).length();
                if (perp < 4.5) lanePenalty += (4.5 - perp) * 3.5;
              }
            }
            const goalBonus = (halfL - Math.abs(mate.pos.x)) < 48 && Math.abs(mate.pos.z) < 42 ? 12 : 0;
            const score = adv * 0.85 + Math.min(26, nearDef) * 0.9 - Math.abs(d - 34) * 0.22 - lanePenalty + goalBonus + (mate.isHuman ? 7 : 0);
            if (score > bestScore) {
              bestScore = score;
              bestTarget = mate;
            }
          }
        }

        const shouldPass = bestTarget && ((underPressure && bestScore > 8) || bestScore > 26);
        if (shouldPass) {
          const lead = bestTarget.pos.clone().addScaledVector(bestTarget.vel, 0.42);
          lead.x += attackDir * 5.5;
          const delta = lead.sub(this.ball.pos);
          delta.y = 0;
          const d = Math.max(8, delta.length());
          const idealT = THREE.MathUtils.clamp(d / 46, 0.3, 1.05);
          const solvedV = d / idealT + 0.5 * (this.config.ball.rollingDecel ?? 6.2) * idealT + 2.5;
          this.ball.vel.copy(delta.divideScalar(d)).multiplyScalar(THREE.MathUtils.clamp(solvedV, 34, 68));
          this.ball.vel.y = THREE.MathUtils.clamp(d * 0.03, 0.3, 2.2);
          if (this.ballCarrier === p) this.ballCarrier = null;
          p.kickLockTimer = 0.36;
          this.stealCooldown = 0.08;
          this.recordTouch(p, true);
          p.passAnimTimer = 0.24;
          p.aiDecisionTimer = 0.65 + Math.random() * 0.25;
          p.aiCarryTime = 0;
          sound.playKick(0.52, false, false);
        } else if (oppDist < 10.5 && p.skillCooldown <= 0 && Math.random() < 0.45) {
          // Beat the defender on the dribble instead of passing blindly!
          this.doSkillMove(p, Math.random() < 0.5 ? 'croqueta' : 'elastico');
          p.aiDecisionTimer = 0.55;
        } else {
          p.aiDecisionTimer = 0.26;
        }
      }
      return { moveDir: move, sprint };
    }

    if (isPrimaryChaser) {
      const toBall = new THREE.Vector3(this.ball.pos.x - p.pos.x, 0, this.ball.pos.z - p.pos.z);
      const len = toBall.length();
      if (len > 0.6) {
        move.copy(toBall.divideScalar(len));
        p.targetYaw = Math.atan2(move.x, move.z);
        sprint = len > 7;
      }
      if (carrierIsOpp && distBall > 2.8 && distBall < 5.8 && Math.random() < diffObj.tackleChance * dt * 0.35) {
        this.doSlideTackle(p);
      }
      return { moveDir: move, sprint };
    }

    // NON-CHASERS: ENTIRE TEAM SHIFTS, PRESSES, COVERS & MAKES REAL RUNS!
    const ballRatioX = this.ball.pos.x / halfL;
    // FIXED depth calculation: > -40 = attacker/midfielder, <= -55 = defender relative to OWN goal!
    const depthFromOwn = p.homePos.x * attackDir;
    const isAttacker = depthFromOwn > -40;
    const isDefender = depthFromOwn < -58;
    const seed = (p.id?.charCodeAt(p.id.length - 1) || 1) * 1.7;
    const swayZ = Math.sin(this.simTime * 0.95 + seed) * 10;
    const surgeX = Math.cos(this.simTime * 0.7 + seed) * 8;

    let anchorX;
    let anchorZ;

    if (isSupport && teamPossession) {
      // 2nd closest attacks into open passing lane ahead!
      anchorX = THREE.MathUtils.clamp(this.ball.pos.x + attackDir * 30, -halfL + 18, halfL - 18);
      const sideSign = p.pos.z >= this.ball.pos.z ? 1 : -1;
      anchorZ = THREE.MathUtils.clamp(this.ball.pos.z + sideSign * 26, -halfW + 12, halfW - 12);
    } else if (isSupport && !teamPossession) {
      // 2nd closest drops between ball & own goal (covering shadow!)
      anchorX = THREE.MathUtils.clamp(this.ball.pos.x - attackDir * 22, -halfL + 16, halfL - 16);
      anchorZ = THREE.MathUtils.clamp(this.ball.pos.z * 0.72 + (ownGoalX > 0 ? 0 : 0), -halfW + 14, halfW - 14);
    } else {
      // Compact living team block shifting continuously with ball + attacking runs!
      anchorX = p.homePos.x + ballRatioX * (isDefender ? 48 : 66) + surgeX;
      if (teamPossession) anchorX += attackDir * (isAttacker ? 34 : isDefender ? 16 : 24);
      else anchorX -= attackDir * (isDefender ? 24 : 18);
      anchorX = THREE.MathUtils.clamp(anchorX, -halfL + 16, halfL - 16);

      anchorZ = p.homePos.z * 0.78 + this.ball.pos.z * (isDefender ? 0.36 : 0.28) + swayZ;
      anchorZ = THREE.MathUtils.clamp(anchorZ, -halfW + 10, halfW - 10);
    }

    const desired = new THREE.Vector3(anchorX - p.pos.x, 0, anchorZ - p.pos.z);
    const dLen = desired.length();
    // Low deadzone so bots ALWAYS stay active and fluidly jog/sprint into position!
    if (dLen > 1.6) {
      move.copy(desired.divideScalar(dLen));
      sprint = dLen > 18 || (isSupport && !teamPossession && dLen > 10);
    }

    const sep = new THREE.Vector3();
    for (const mate of this.players) {
      if (mate === p || mate.team !== p.team || mate.isKeeper) continue;
      const diff = p.pos.clone().sub(mate.pos);
      diff.y = 0;
      const d = diff.length();
      if (d < 18 && d > 0.01) {
        sep.addScaledVector(diff.normalize(), (18 - d) / 18);
      }
    }
    if (distBall < 12 && !isSupport) {
      const awayBall = p.pos.clone().sub(this.ball.pos);
      awayBall.y = 0;
      if (awayBall.lengthSq() > 0.01) {
        sep.addScaledVector(awayBall.normalize(), (12 - distBall) / 10);
      }
    }

    if (sep.lengthSq() > 0.01) {
      move.addScaledVector(sep, 0.95);
      if (move.lengthSq() > 1) move.normalize();
    }

    if (!p.aiMoveVec) p.aiMoveVec = new THREE.Vector3();
    p.aiMoveVec.lerp(move, Math.min(1, dt * 6.0));
    if (p.aiMoveVec.lengthSq() < 0.01) p.aiMoveVec.set(0, 0, 0);

    if (p.aiMoveVec.lengthSq() > 0.04) {
      p.targetYaw = Math.atan2(p.aiMoveVec.x, p.aiMoveVec.z);
    } else {
      p.targetYaw = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
    }

    return { moveDir: p.aiMoveVec, sprint };
  }

  // --- CAMERA (Follow | FIFA Dynamic | Broadcast TV) ---

  updateCamera(dt) {
    // LOBBY CAMERA: framed exactly like EA FC reference — 3D hero standing right with foot on ball, stadium floodlights glowing behind!
    if (this.phase === 'lobby') {
      const swayX = Math.sin(this.simTime * 0.28) * 0.55;
      const swayY = Math.cos(this.simTime * 0.2) * 0.16;
      this._camDesired.set(19.6 + swayX, 3.85 + swayY, 35.4);
      this._camTarget.set(20.6, 2.55, 24.5);
      this.camera.position.lerp(this._camDesired, dt * 3.5);
      this.camera.lookAt(this._camTarget);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 44, dt * 3);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'replay') {
      // Silky 2-cut EA FC Broadcast Replay Camera (ZERO jitter via render-rate interpolation + exp damping!)
      const bp = this.ball.visualPos || this.ball.pos;
      const goalSide = this._replayGoalSide || 1;
      const shooter = this.lastTouchPlayer;
      const cut = this.replayProgress < 0.45 ? 0 : 1;
      const posAlpha = 1 - Math.exp(-9.0 * dt);
      const lookAlpha = 1 - Math.exp(-14.0 * dt);

      if (cut === 0) {
        // Cut 1: Sweeping low broadcast camera behind/beside the attacking build-up
        const anchor = shooter ? (shooter.visualPos || shooter.pos) : bp;
        const sideSign = anchor.z >= 0 ? -1 : 1;
        this._camDesired.set(
          anchor.x - goalSide * 14.5,
          4.9 + (0.45 - this.replayProgress) * 3.5,
          anchor.z + sideSign * 11.5
        );
        this._camTarget.set(
          anchor.x * 0.45 + bp.x * 0.55,
          Math.max(1.5, bp.y + 0.7),
          anchor.z * 0.45 + bp.z * 0.55
        );
      } else {
        // Cut 2: Dramatic Reverse Inside-Goal Net Cam as the ball crashes home!
        const halfL = this.config.pitch.length / 2;
        const netCamX = goalSide * (halfL + 4.8);
        const sideOffset = THREE.MathUtils.clamp(-bp.z * 0.35 + (this.replayProgress - 0.45) * 6, -9.5, 9.5);
        this._camDesired.set(netCamX, 2.9, sideOffset);
        this._camTarget.set(bp.x, Math.max(1.2, bp.y + 0.6), bp.z);
      }

      if (this._prevReplayCut !== cut) {
        this._prevReplayCut = cut;
        this.camera.position.copy(this._camDesired);
        this._camLookPos.copy(this._camTarget);
      } else {
        this.camera.position.lerp(this._camDesired, posAlpha);
        this._camLookPos.lerp(this._camTarget, lookAlpha);
      }
      this.camera.lookAt(this._camLookPos);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, cut === 0 ? 44 : 52, 1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'goal' && this.lastTouchPlayer) {
      // Dynamic 3-Cut EA FC Goal Celebration Camera (keep ball crashing into net visible right at start!)
      const sc = this.lastTouchPlayer;
      const sp = sc.visualPos || sc.pos;
      const bp = this.ball.visualPos || this.ball.pos;
      const dur = Math.max(0.1, this.config.celebration.duration);
      const prog = THREE.MathUtils.clamp(1 - this.goalTimer / dur, 0, 1);
      const cut = prog < 0.14 ? -1 : prog < 0.36 ? 0 : prog < 0.72 ? 1 : 2;
      const fwdX = Math.sin(sc.yaw);
      const fwdZ = Math.cos(sc.yaw);
      const rightX = -fwdZ;
      const rightZ = fwdX;

      if (cut === -1) {
        // Initial beat: follow ball slamming and rippling the back net!
        const goalSide = this._replayGoalSide || 1;
        this._camDesired.set(
          bp.x - goalSide * 15,
          Math.max(4.5, bp.y + 3.2),
          bp.z + Math.sign(bp.z || 1) * 11
        );
        this._camTarget.set(bp.x, Math.max(1.5, bp.y), bp.z);
      } else if (cut === 0) {
        // Cut 1: Tight low front-hero tracking shot sprinting ahead of scorer!
        this._camDesired.set(
          sp.x + fwdX * 7.2 + rightX * 2.4,
          sp.y + 2.35,
          sp.z + fwdZ * 7.2 + rightZ * 2.4
        );
        this._camTarget.set(sp.x, sp.y + 2.5, sp.z);
      } else if (cut === 1) {
        // Cut 2: Fast heroic 3/4 wraparound orbit close-up capturing celebration + rushing teammates!
        const ang = (prog - 0.28) * 3.4 + 0.6;
        this._camDesired.set(
          sp.x + Math.cos(sc.yaw + ang) * 8.4,
          sp.y + 3.2 + Math.sin(ang * 0.6) * 0.8,
          sp.z + Math.sin(sc.yaw + ang) * 8.4
        );
        this._camTarget.set(sp.x, sp.y + 2.35, sp.z);
      } else {
        // Cut 3: Sweeping wide stadium roar crane rising toward floodlights!
        const goalSide = this._replayGoalSide || 1;
        this._camDesired.set(
          sp.x - goalSide * 14.5,
          7.2 + (prog - 0.68) * 8.5,
          sp.z + Math.sign(sp.z || 1) * 12.5
        );
        this._camTarget.set(sp.x, sp.y + 2.1, sp.z);
      }

      if (this._prevGoalCut !== cut) {
        this._prevGoalCut = cut;
        this.camera.position.copy(this._camDesired);
        this._camLookPos.copy(this._camTarget);
      } else {
        this.camera.position.lerp(this._camDesired, 1 - Math.exp(-7.5 * dt));
        this._camLookPos.lerp(this._camTarget, 1 - Math.exp(-11 * dt));
      }
      this.camera.lookAt(this._camLookPos);
      const targetCelebFov = cut === 0 ? 40 : cut === 1 ? 44 : 52;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetCelebFov, 1 - Math.exp(-6 * dt));
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'fulltime' || this.phase === 'halftime') {
      const a = this.simTime * 0.16;
      this._camDesired.set(Math.cos(a) * 135, 48, Math.sin(a) * 105);
      this._camTarget.set(0, 3.0, 0);
      this.camera.position.lerp(this._camDesired, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(this._camTarget);
      return;
    }

    if (this.humanPlayer) this.humanPlayer.root.visible = true;

    const bp = this.ball.visualPos || this.ball.pos;

    if (this.settings.cameraMode === 'broadcast') {
      this._camDesired.set(bp.x * 0.62, 62, 118);
      this._camTarget.set(bp.x * 0.78, 2.5, bp.z * 0.55);
      this.camera.position.lerp(this._camDesired, 1 - Math.exp(-6.5 * dt));
      this._camLookPos.lerp(this._camTarget, 1 - Math.exp(-10 * dt));
      this.camera.lookAt(this._camLookPos);
      return;
    }

    if (this.settings.cameraMode === 'fifa') {
      const p = this.humanPlayer;
      const pp = p ? (p.visualPos || p.pos) : bp;
      const focusX = p ? pp.x * 0.35 + bp.x * 0.65 : bp.x;
      const focusZ = p ? pp.z * 0.35 + bp.z * 0.65 : bp.z;
      this._camDesired.set(focusX * 0.78, 32, focusZ * 0.55 + 62);
      this._camTarget.set(focusX, 2.2, focusZ);
      this.camera.position.lerp(this._camDesired, 1 - Math.exp(-7.5 * dt));
      this._camLookPos.lerp(this._camTarget, 1 - Math.exp(-12 * dt));
      this.camera.lookAt(this._camLookPos);
      return;
    }

    // TRUE FIFA Pro Camera (IDENTICAL for all positions including Goalkeeper, ZERO sprint tremble!)
    const p = this.humanPlayer;
    if (!p) return;

    const pp = p.visualPos || p.pos;
    const cfg = this.config.camera;
    const kc = this.config.kick;
    const isPowerCharge = p.isCharging && p.kickShotType === 'powerShot';
    const dist = isPowerCharge ? (kc.powerShotZoomDist || 11.8) : cfg.defaultDistance;
    const backX = -Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const backZ = -Math.cos(this.camYaw) * Math.cos(this.camPitch);
    const attackDir = p.team === 'blue' ? 1 : -1;
    const inFinalThird = (pp.x * attackDir > this.config.pitch.length * 0.2);
    const finalThirdBoost = inFinalThird ? (cfg.finalThirdElev || 2.8) : 0;

    // Stabilize vertical tracking separately so footstep/sprint jitter NEVER shakes camera Y!
    this._camSmoothY = THREE.MathUtils.lerp(this._camSmoothY, pp.y, 1 - Math.exp(-10 * dt));
    const camY = Math.max(
      2.2,
      this._camSmoothY + cfg.defaultHeight + finalThirdBoost + Math.max(-0.18, this.camPitch) * dist * 0.58
    );

    const desiredX = pp.x + backX * dist;
    const desiredZ = pp.z + backZ * dist;
    this._camDesired.set(desiredX, camY, desiredZ);

    if (this.shakeIntensity > 0.005) {
      this._camDesired.x += (Math.random() - 0.5) * this.shakeIntensity;
      this._camDesired.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    }

    const lookY = THREE.MathUtils.clamp(2.75 - this.camPitch * 5.2, 1.3, 4.9);
    const lookAheadX = Math.sin(this.camYaw) * 14;
    const lookAheadZ = Math.cos(this.camYaw) * 14;
    this._camTarget.set(pp.x + lookAheadX, this._camSmoothY + lookY, pp.z + lookAheadZ);

    // Frame-rate-independent exponential smoothing eliminates all sprint/60Hz camera tremble!
    const posRate = isPowerCharge ? 15.0 : Math.max(12.5, cfg.smoothFactor);
    this.camera.position.lerp(this._camDesired, 1 - Math.exp(-posRate * dt));
    this._camLookPos.lerp(this._camTarget, 1 - Math.exp(-18.0 * dt));
    this.camera.lookAt(this._camLookPos);

    const targetFov = isPowerCharge
      ? (kc.powerShotZoomFov || 46)
      : p.isSprinting
      ? cfg.fovSprint
      : p.isCharging
      ? cfg.fovKick
      : cfg.fovBase;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-7.5 * dt));
    this.camera.updateProjectionMatrix();
  }

  projectToScreen(worldPos) {
    this._proj.copy(worldPos).project(this.camera);
    if (this._proj.z > 1 || this._proj.z < -1) return null;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (this._proj.x * 0.5 + 0.5) * w,
      y: (-this._proj.y * 0.5 + 0.5) * h,
    };
  }

  buildHudSnapshot() {
    const p = this.humanPlayer;
    const duration = Math.max(1, this.settings.duration);
    const matchMinute = Math.min(90, Math.floor(((duration - this.matchTimeLeft) / duration) * 90));

    const tags = [];
    if (this.settings.showNames && this.phase !== 'lobby') {
      for (const pl of this.players) {
        if (pl.isHuman && pl.passCallTimer <= 0) continue;
        // Skip very distant nameplates in 8v8 to avoid visual clutter
        if (!pl.isHuman && pl.passCallTimer <= 0 && p && pl.pos.distanceTo(p.pos) > 58 && this.settings.cameraMode === 'follow') continue;
        const head = pl.getHeadWorldPos(this._tmpV1);
        const scr = this.projectToScreen(head);
        if (scr) {
          tags.push({
            id: pl.id,
            name: pl.name,
            team: pl.team,
            isHuman: pl.isHuman,
            x: scr.x,
            y: scr.y,
            callingPass: pl.passCallTimer > 0,
          });
        }
      }
    }

    let kickGauge = null;
    if (p && p.isCharging) {
      const anchor = p.pos.clone().add(new THREE.Vector3(0, 5.1, 0));
      const scr = this.projectToScreen(anchor);
      if (scr) {
        kickGauge = {
          x: scr.x,
          y: scr.y,
          power: p.kickCharge,
          height: p.kickHeightAdjust,
          curve: p.kickCurve,
          isLob: p.kickIsLob,
          shotType: p.kickShotType || (p.kickIsLob ? 'cross' : 'normal'),
          inSweet: p.kickCharge >= this.config.kick.sweetSpotMin && p.kickCharge <= this.config.kick.sweetSpotMax,
        };
      }
    }

    let reticle = null;
    if (p && this.phase === 'playing' && this.lastAimPoint && p.isCharging) {
      reticle = this.projectToScreen(this.lastAimPoint);
    }

    // FC 27 Goalkeeper HUD telemetry (positioning angle bisector + threat warning!)
    let gkHud = null;
    if (p?.isKeeper && this.phase === 'playing') {
      const ownGoalX = (p.team === 'blue' ? -1 : 1) * (this.config.pitch.length / 2);
      const optZ = THREE.MathUtils.clamp(this.ball.pos.z * 0.42, -this.config.pitch.goalWidth * 0.42, this.config.pitch.goalWidth * 0.42);
      const deltaZ = optZ - p.pos.z;
      const distFromGoal = Math.abs(this.ball.pos.x - ownGoalX);
      const threatLevel = distFromGoal < 65 ? 1 : distFromGoal < 115 ? 0.5 : 0;
      const ballSpeed = this.ball.vel.length();
      const shotIncoming = ballSpeed > 26 && Math.sign(this.ball.vel.x) === Math.sign(ownGoalX - this.ball.pos.x);
      let status = 'ready';
      if (p.diveTimer > 0) status = 'diving';
      else if (p.isGkSpread) status = 'spread';
      else if (p.isSprinting && this.keys.has('KeyG')) status = 'rushing';
      else if (Math.abs(deltaZ) < 2.2) status = 'covering';
      gkHud = {
        status,
        deltaZ,
        aligned: Math.abs(deltaZ) < 2.2,
        threatLevel,
        shotIncoming,
        inBox: this.isPlayerInOwnBox(p),
        aimX: this.gkAim.x,
        aimY: this.gkAim.y,
        ballSide: Math.sign(this.ball.pos.z - p.pos.z),
        ballHeightNorm: THREE.MathUtils.clamp(this.ball.pos.y / this.config.pitch.goalHeight, 0, 1),
      };
    }

    // Tactical Pitch Radar snapshot (all players + ball normalized -1..1)
    const halfL = this.config.pitch.length / 2;
    const halfW = this.config.pitch.width / 2;
    const radar = this.phase !== 'lobby' ? {
      players: this.players.map((pl) => ({
        id: pl.id,
        x: pl.pos.x / halfL,
        z: pl.pos.z / halfW,
        team: pl.team,
        isHuman: pl.isHuman,
        isKeeper: pl.isKeeper,
        yaw: pl.yaw,
      })),
      ball: { x: this.ball.pos.x / halfL, z: this.ball.pos.z / halfW },
    } : null;

    const posObj = this.presets.positions.find((ps) => ps.id === this.settings.position) || this.presets.positions[1];

    return {
      phase: this.phase,
      isPractice: this.isPractice,
      isHumanKeeper: !!p?.isKeeper,
      playerName: p?.name || this.settings.playerName,
      playerTeam: p?.team || this.settings.team,
      playerNumber: p?.number || 9,
      modeLabel: (this.settings.mode || '8v8').toUpperCase(),
      positionShort: this.settings.lang === 'es' ? posObj.shortEs : posObj.shortEn,
      score: { ...this.score },
      matchMinute,
      timeLeftSec: Math.ceil(this.matchTimeLeft),
      currentHalf: this.currentHalf,
      totalHalves: this.totalHalves,
      halfDuration: this.halfDuration,
      halftimeLeftSec: Math.max(0, Math.ceil(this.halftimeTimer)),
      lastGoalInfo: this.lastGoalInfo,
      celebrationLabel: this.celebrationLabel,
      replayProgress: this.replayProgress,
      lastShotSpeed: this.shotSpeedTimer > 0 ? this.lastShotSpeed : 0,
      skillToast: this.skillToast?.label || null,
      timedBadge: this.timedBadge ? { label: this.timedBadge.label, color: this.timedBadge.color } : null,
      timedActive: this.timedWindow ? (1 - this.timedWindow.timer / this.timedWindow.total) : null,
      hasPossession: this.ballCarrier === p,
      isCharging: !!p?.isCharging,
      chargePower: p?.isCharging ? p.kickCharge : 0,
      chargeType: p?.isCharging ? (p.kickShotType || (p.kickIsLob ? 'cross' : 'normal')) : null,
      isExplosive: (p?.explosiveTimer || 0) > 0,
      isJockeying: !!p?.isJockeying,
      isShielding: !!p?.isShielding,
      isAgileDribble: !!p?.isAgileDribble,
      stamina: p ? p.stamina / this.config.player.sprintMax : 1,
      isSprinting: !!p?.isSprinting,
      isRagdoll: !!p?.isRagdoll,
      curve: this.manualCurve,
      curveLatched: this.curveLatched,
      pointerLocked: this.pointerLocked,
      mouseLookEnabled: this.mouseLookEnabled,
      shiftLock: this.shiftLock,
      cameraMode: this.settings.cameraMode,
      gamepadConnected: this.gamepadConnected,
      lastInputDevice: this.lastInputDevice,
      tags,
      kickGauge,
      reticle,
      gkHud,
      radar,
      mpRole: this.mpRole,
      mpRoomCode: this.mpRoomCode,
      matchStats: { ...this.matchStats },
    };
  }

  emitHud() {
    this.callbacks.onHud?.(this.buildHudSnapshot());
  }

  loop = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    let frameDt = Math.min(this.config.physics.maxFrameDt, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.phase === 'goal' && this.goalTimer > this.config.celebration.duration - this.config.celebration.slowMoTime) {
      frameDt *= this.config.celebration.slowMoScale;
    }

    this.simTime += frameDt;
    this.accumulator += frameDt;
    const fixedDt = this.config.physics.fixedDt;

    while (this.accumulator >= fixedDt) {
      this.stepPhysics(fixedDt);
      this.accumulator -= fixedDt;
    }

    if (this.phase === 'replay') {
      this.updateReplayFrame(frameDt);
    } else if (this.phase === 'playing' || this.phase === 'goal' || this.phase === 'kickoff') {
      const renderAlpha = THREE.MathUtils.clamp(this.accumulator / fixedDt, 0, 1);
      this.ball.visualPos.lerpVectors(this.ball.prevPos, this.ball.pos, renderAlpha);
      this.updateBallVisuals();
      for (let i = 0; i < this.players.length; i++) {
        const pl = this.players[i];
        pl.visualPos.lerpVectors(pl.prevPos, pl.pos, renderAlpha);
        pl.root.position.set(pl.visualPos.x, 0, pl.visualPos.z);
        const hScale = Math.max(0.42, 1 - pl.visualPos.y * 0.14);
        pl.contactShadow.scale.set(hScale, 1, hScale);
        pl.contactShadow.material.opacity = Math.max(0.08, 0.34 - pl.visualPos.y * 0.06);
      }
    }

    this.stadium.update(frameDt, this.simTime);
    if (this.lobbyHero && this.phase === 'lobby') {
      this.lobbyHero.yaw = -0.34 + this.heroManualYaw;
      this.lobbyHero.updateVisuals(frameDt, this.simTime);
      this.stadium.setShadowFocus?.(this.lobbyHero.pos.x, this.lobbyHero.pos.z);
    } else if (this.humanPlayer && this.phase === 'playing') {
      this.stadium.setShadowFocus?.(this.humanPlayer.pos.x, this.humanPlayer.pos.z);
    } else {
      this.stadium.setShadowFocus?.(this.ball.pos.x, this.ball.pos.z);
    }
    this.particles.update(frameDt);
    this.updateCamera(frameDt);
    if (this.composer && !this.settings.lowGraphics) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitTimer += frameDt;
    if (this.hudEmitTimer >= 0.03) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  };

  dispose() {
    this.disposed = true;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('gamepadconnected', this._onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('wheel', this._onWheel);
    this.renderer.domElement.removeEventListener('mousedown', this._onMouseDown);
    this.renderer.domElement.removeEventListener('contextmenu', this._onContextMenu);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    sound.updateChargeTone(false);
    this.composer?.dispose?.();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
