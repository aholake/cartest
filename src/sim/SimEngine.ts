import * as THREE from 'three';
import { useSimStore } from '../store/useSimStore';
import type { CameraMode } from '../types/sim';
import { AudioEngine } from './AudioEngine';
import { CarModel } from './CarModel';
import { ExamEngine } from './ExamEngine';
import { InputManager } from './InputManager';
import { SPAWN_PRESETS } from './SaHinhLayout';
import { SaHinhTrack } from './SaHinhTrack';
import { VehiclePhysics, type VehiclePose } from './VehiclePhysics';

export class SimEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly mainCamera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;

  private readonly physics: VehiclePhysics;
  private readonly track: SaHinhTrack;
  private readonly carModel: CarModel;
  private readonly inputManager: InputManager;
  private readonly audioEngine: AudioEngine;
  private readonly examEngine: ExamEngine;

  // Working 1st-person mirrors
  private readonly leftMirrorCam: THREE.PerspectiveCamera;
  private readonly rightMirrorCam: THREE.PerspectiveCamera;
  private readonly centerMirrorCam: THREE.PerspectiveCamera;
  private readonly leftMirrorRT: THREE.WebGLRenderTarget;
  private readonly rightMirrorRT: THREE.WebGLRenderTarget;
  private readonly centerMirrorRT: THREE.WebGLRenderTarget;

  private rafId: number | null = null;
  private lastTimeMs = 0;
  private blinkTimer = 0;
  private signalBlinkOn = false;
  private lastCameraMode: CameraMode = 'first';
  private lastResetCounter = 0;
  private lastExamRestartCounter = 0;
  private lastHazardCounter = 0;
  private frameIndex = 0;

  // Smoothed chase camera state
  private chaseCamPos = new THREE.Vector3();
  private chaseLookAt = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  private readonly onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.mainCamera.aspect = w / h;
    this.mainCamera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  constructor(container: HTMLElement) {
    this.container = container;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x93c5fd);
    this.scene.fog = new THREE.Fog(0xbae6fd, 85, 250);

    this.mainCamera = new THREE.PerspectiveCamera(62, w / h, 0.08, 380);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.85);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(28, 48, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 150;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.physics = new VehiclePhysics();
    this.track = new SaHinhTrack(this.scene, this.physics);
    this.carModel = new CarModel(this.scene);

    // Mirror render targets & cameras (1st-person cockpit)
    this.leftMirrorRT = this.createMirrorRT(192, 112);
    this.rightMirrorRT = this.createMirrorRT(192, 112);
    this.centerMirrorRT = this.createMirrorRT(256, 80);

    this.carModel.leftMirrorMat.map = this.leftMirrorRT.texture;
    this.carModel.leftMirrorMat.color.setHex(0xffffff);
    this.carModel.rightMirrorMat.map = this.rightMirrorRT.texture;
    this.carModel.rightMirrorMat.color.setHex(0xffffff);
    this.carModel.centerMirrorMat.map = this.centerMirrorRT.texture;
    this.carModel.centerMirrorMat.color.setHex(0xffffff);

    this.leftMirrorCam = new THREE.PerspectiveCamera(44, 192 / 112, 0.2, 160);
    this.rightMirrorCam = new THREE.PerspectiveCamera(44, 192 / 112, 0.2, 160);
    this.centerMirrorCam = new THREE.PerspectiveCamera(48, 256 / 80, 0.2, 160);

    this.inputManager = new InputManager();
    this.inputManager.attach();

    this.audioEngine = new AudioEngine();
    this.audioEngine.attach();

    this.examEngine = new ExamEngine(this.audioEngine);

    const store = useSimStore.getState();
    this.lastResetCounter = store.resetCounter;
    this.lastExamRestartCounter = store.examRestartCounter;
    this.lastHazardCounter = store.triggerHazardCounter;
    this.lastCameraMode = store.cameraMode;
    this.spawnAtPreset(store.activeSpawnId);

    const initialExam = this.examEngine.reset(
      store.simMode,
      store.activeSpawnId,
      store.language,
      false,
    );
    store.updateExam(initialExam);

    window.addEventListener('resize', this.onResize);
  }

  private spawnAtPreset(spawnId: string): void {
    const preset =
      SPAWN_PRESETS.find((p) => p.id === spawnId) ?? SPAWN_PRESETS[0];
    this.physics.reset(preset.x, preset.y, preset.z, preset.headingDeg);

    const yawRad = (preset.headingDeg * Math.PI) / 180;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yawRad, 0));
    this.chaseCamPos
      .set(0, 2.55, 6.2)
      .applyQuaternion(q)
      .add(new THREE.Vector3(preset.x, preset.y, preset.z));
    this.chaseLookAt
      .set(0, 1.0, -3.5)
      .applyQuaternion(q)
      .add(new THREE.Vector3(preset.x, preset.y, preset.z));
  }

  private createMirrorRT(width: number, height: number): THREE.WebGLRenderTarget {
    const rt = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    rt.texture.wrapS = THREE.RepeatWrapping;
    rt.texture.repeat.x = -1;
    rt.texture.offset.x = 1;
    return rt;
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTimeMs = performance.now();
    const loop = (now: number) => {
      this.rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
      this.lastTimeMs = now;
      this.tick(dt);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onResize);
    this.inputManager.detach();
    this.audioEngine.detach();
    this.leftMirrorRT.dispose();
    this.rightMirrorRT.dispose();
    this.centerMirrorRT.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private tick(dt: number): void {
    const store = useSimStore.getState();

    // Handle reset / station teleport requests
    if (store.resetCounter !== this.lastResetCounter) {
      this.lastResetCounter = store.resetCounter;
      this.spawnAtPreset(store.activeSpawnId);
    }

    if (store.examRestartCounter !== this.lastExamRestartCounter) {
      this.lastExamRestartCounter = store.examRestartCounter;
      const snap = this.examEngine.reset(
        store.simMode,
        store.activeSpawnId,
        store.language,
        store.voiceEnabled,
      );
      store.updateExam(snap);
    }

    if (store.triggerHazardCounter !== this.lastHazardCounter) {
      this.lastHazardCounter = store.triggerHazardCounter;
      this.examEngine.triggerEmergencyHazard(
        store.language,
        store.soundEnabled,
        store.voiceEnabled,
      );
    }

    // Blink turn signals at ~1.5 Hz
    if (store.turnSignal !== 'none') {
      this.blinkTimer += dt;
      if (this.blinkTimer >= 0.36) {
        this.blinkTimer = 0;
        this.signalBlinkOn = !this.signalBlinkOn;
      }
    } else {
      this.blinkTimer = 0;
      this.signalBlinkOn = false;
    }

    const signals = this.track.update(dt);
    const input = this.inputManager.sample(dt, store.telemetry.speedKmh);
    const pose = this.physics.step(dt, input, store.gear);
    const activeGear = store.gear;

    const examSnap = this.examEngine.update(
      dt,
      pose,
      store.turnSignal,
      signals,
      store.language,
      store.soundEnabled,
      store.voiceEnabled,
      store.emergencyEnabled,
    );

    this.audioEngine.update(
      dt,
      pose.rpm,
      this.signalBlinkOn,
      store.turnSignal !== 'none',
      examSnap.emergency.active && !examSnap.emergency.stoppedInTime,
      store.soundEnabled,
    );

    this.carModel.update({
      pose,
      steeringNormalized: input.steer,
      brake: input.brake,
      gear: activeGear,
      turnSignal: store.turnSignal,
      signalBlinkOn: this.signalBlinkOn,
      cameraMode: store.cameraMode,
    });
    this.carModel.chassisGroup.updateMatrixWorld(true);

    // Keep shadow frustum centered around car
    this.sunLight.position.set(
      pose.position.x + 28,
      pose.position.y + 48,
      pose.position.z + 24,
    );
    this.sunLight.target.position.set(
      pose.position.x,
      pose.position.y,
      pose.position.z,
    );

    this.updateCamera(dt, store.cameraMode, pose);

    if (store.cameraMode === 'first') {
      this.renderMirrors();
    }

    this.renderer.render(this.scene, this.mainCamera);
    this.frameIndex++;

    if (this.frameIndex % 2 === 0) {
      store.updateTelemetry({
        speedKmh: pose.speedKmh,
        signedSpeedKmh: pose.signedSpeedKmh,
        rpm: pose.rpm,
        gear: activeGear,
        steeringAngle: input.steer,
        throttle: input.throttle,
        brake: input.brake,
        handbrake: input.handbrake,
        turnSignal: store.turnSignal,
        signalBlinkOn: this.signalBlinkOn,
        slopePitchDeg: pose.slopePitchDeg,
        position: pose.position,
        headingDeg: pose.headingDeg,
        signalPhase: { ns: signals.nsPhase, ew: signals.ewPhase },
        wheelContacts: pose.wheelContacts,
      });
      store.updateExam(examSnap);
    }
  }

  private updateCamera(dt: number, mode: CameraMode, pose: VehiclePose): void {
    const chassis = this.carModel.chassisGroup;
    const justSwitched = mode !== this.lastCameraMode;
    this.lastCameraMode = mode;

    if (mode === 'first') {
      // Keep horizontal FOV wide enough on narrower windows so both side mirrors stay visible
      const minHorizTan = 1.28;
      const adaptiveFov =
        (2 * Math.atan(minHorizTan / Math.max(0.85, this.mainCamera.aspect)) *
          180) /
        Math.PI;
      const targetFov = Math.min(98, Math.max(80, Math.round(adaptiveFov)));
      if (this.mainCamera.fov !== targetFov) {
        this.mainCamera.fov = targetFov;
        this.mainCamera.updateProjectionMatrix();
      }
      const eyeWorld = this.carModel.getDriverEyeWorld(this.tmpVecA);
      this.mainCamera.position.copy(eyeWorld);

      const lookLocal = this.tmpVecB.set(0.02, 1.04, -12);
      lookLocal.applyMatrix4(chassis.matrixWorld);

      const upWorld = new THREE.Vector3(0, 1, 0).applyQuaternion(
        chassis.quaternion,
      );
      this.mainCamera.up.copy(upWorld);
      this.mainCamera.lookAt(lookLocal);
      return;
    }

    if (mode === 'third') {
      const targetFov = 58;
      if (this.mainCamera.fov !== targetFov) {
        this.mainCamera.fov = targetFov;
        this.mainCamera.updateProjectionMatrix();
      }
      this.mainCamera.up.set(0, 1, 0);

      const desiredPos = this.tmpVecA
        .set(0, 2.55, 6.2)
        .applyQuaternion(chassis.quaternion)
        .add(chassis.position);
      desiredPos.y = Math.max(desiredPos.y, pose.position.y + 1.4);

      const desiredLook = this.tmpVecB
        .set(0, 1.0, -3.5)
        .applyQuaternion(chassis.quaternion)
        .add(chassis.position);

      if (justSwitched) {
        this.chaseCamPos.copy(desiredPos);
        this.chaseLookAt.copy(desiredLook);
      } else {
        const posLerp = 1 - Math.exp(-8.5 * dt);
        const lookLerp = 1 - Math.exp(-11 * dt);
        this.chaseCamPos.lerp(desiredPos, posLerp);
        this.chaseLookAt.lerp(desiredLook, lookLerp);
      }

      this.mainCamera.position.copy(this.chaseCamPos);
      this.mainCamera.lookAt(this.chaseLookAt);
      return;
    }

    const targetFov = 52;
    if (this.mainCamera.fov !== targetFov) {
      this.mainCamera.fov = targetFov;
      this.mainCamera.updateProjectionMatrix();
    }
    this.mainCamera.position.set(
      pose.position.x,
      pose.position.y + 18,
      pose.position.z,
    );
    const forwardVec = this.tmpVecA
      .set(0, 0, -1)
      .applyQuaternion(chassis.quaternion);
    forwardVec.y = 0;
    if (forwardVec.lengthSq() > 0.001) {
      forwardVec.normalize();
      this.mainCamera.up.copy(forwardVec);
    }
    this.mainCamera.lookAt(pose.position.x, pose.position.y, pose.position.z);
  }

  private renderMirrors(): void {
    const chassis = this.carModel.chassisGroup;
    const prevTarget = this.renderer.getRenderTarget();

    const renderOne = (
      cam: THREE.PerspectiveCamera,
      rt: THREE.WebGLRenderTarget,
      localPos: [number, number, number],
      localLook: [number, number, number],
    ) => {
      cam.position
        .set(localPos[0], localPos[1], localPos[2])
        .applyMatrix4(chassis.matrixWorld);
      this.tmpVecB
        .set(localLook[0], localLook[1], localLook[2])
        .applyMatrix4(chassis.matrixWorld);
      cam.up.set(0, 1, 0).applyQuaternion(chassis.quaternion);
      cam.lookAt(this.tmpVecB);
      this.renderer.setRenderTarget(rt);
      this.renderer.render(this.scene, cam);
    };

    const slot = this.frameIndex % 3;
    if (slot === 0) {
      renderOne(
        this.leftMirrorCam,
        this.leftMirrorRT,
        [-1.08, 0.94, -0.78],
        [-1.55, 0.78, 12],
      );
    } else if (slot === 1) {
      renderOne(
        this.rightMirrorCam,
        this.rightMirrorRT,
        [1.08, 0.94, -0.78],
        [1.55, 0.78, 12],
      );
    } else {
      renderOne(
        this.centerMirrorCam,
        this.centerMirrorRT,
        [0, 1.24, -0.35],
        [0, 1.08, 16],
      );
    }

    this.renderer.setRenderTarget(prevTarget);
  }
}
