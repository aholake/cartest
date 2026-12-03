import * as THREE from 'three';
import type { CameraMode, GearMode, TurnSignalMode } from '../types/sim';
import type { VehiclePose } from './VehiclePhysics';

export interface CarModelUpdateState {
  pose: VehiclePose;
  steeringNormalized: number; // -1 (right) .. +1 (left)
  brake: number; // 0..1
  gear: GearMode;
  turnSignal: TurnSignalMode;
  signalBlinkOn: boolean;
  cameraMode: CameraMode;
}

/**
 * Procedural 3D B1 sedan + detailed 1st-person cockpit.
 * Structured behind a clean update/pose API so external .glb models can
 * replace the mesh builders without touching physics or scoring.
 */
export class CarModel {
  readonly root = new THREE.Group();
  readonly chassisGroup = new THREE.Group();
  readonly wheelGroups: THREE.Group[] = [];

  // Cockpit animated parts
  private steeringWheelGroup = new THREE.Group();
  private speedNeedlePivot = new THREE.Group();
  private rpmNeedlePivot = new THREE.Group();
  private dashLeftArrowMat!: THREE.MeshBasicMaterial;
  private dashRightArrowMat!: THREE.MeshBasicMaterial;
  private dashGearCanvas!: HTMLCanvasElement;
  private dashGearCtx!: CanvasRenderingContext2D;
  private dashGearTexture!: THREE.CanvasTexture;
  private lastRenderedGear: GearMode | null = null;

  // Exterior lights
  private brakeLightMat!: THREE.MeshStandardMaterial;
  private reverseLightMat!: THREE.MeshStandardMaterial;
  private leftSignalMat!: THREE.MeshStandardMaterial;
  private rightSignalMat!: THREE.MeshStandardMaterial;

  // Mirror surfaces (populated when mirror render targets are attached)
  readonly leftMirrorMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
  readonly rightMirrorMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
  readonly centerMirrorMat = new THREE.MeshBasicMaterial({ color: 0x334155 });

  // Interior vs exterior visibility helpers
  private interiorGroup = new THREE.Group();
  private rearWindowMesh!: THREE.Mesh;
  private roofMesh!: THREE.Mesh;

  // Driver head local offset inside chassisGroup (LHD, looking along -Z)
  readonly driverEyeLocal = new THREE.Vector3(-0.34, 1.19, 0.36);

  constructor(scene: THREE.Scene) {
    this.root.add(this.chassisGroup);
    this.buildExterior();
    this.buildInteriorCockpit();
    this.buildWheels(scene);
    scene.add(this.root);
  }

  private buildExterior(): void {
    const paintMat = new THREE.MeshStandardMaterial({
      color: 0xc6242d,
      metalness: 0.45,
      roughness: 0.28,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.2,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      metalness: 0.85,
      roughness: 0.2,
    });
    const glassExteriorMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.2,
      roughness: 0.1,
      transparent: true,
      opacity: 0.82,
    });
    const windshieldMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });

    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    this.reverseLightMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness: 0.2,
    });
    this.leftSignalMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.25,
    });
    this.rightSignalMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.25,
    });

    // Lower body tub
    const lowerBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.74, 0.48, 4.32),
      paintMat,
    );
    lowerBody.position.set(0, 0.46, 0);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    this.chassisGroup.add(lowerBody);

    // Front hood (slightly sloped downward toward -Z for natural 1st-person sightline)
    const hood = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 0.12, 1.32),
      paintMat,
    );
    hood.position.set(0, 0.72, -1.44);
    hood.rotation.x = 0.06;
    hood.castShadow = true;
    this.chassisGroup.add(hood);

    // Front grille & bumper
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.22, 0.08),
      trimMat,
    );
    grille.position.set(0, 0.46, -2.16);
    this.chassisGroup.add(grille);

    const frontBumper = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 0.2, 0.16),
      trimMat,
    );
    frontBumper.position.set(0, 0.29, -2.14);
    this.chassisGroup.add(frontBumper);

    // Rear trunk & bumper
    const trunk = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 0.16, 0.92),
      paintMat,
    );
    trunk.position.set(0, 0.75, 1.66);
    trunk.rotation.x = -0.04;
    trunk.castShadow = true;
    this.chassisGroup.add(trunk);

    const rearBumper = new THREE.Mesh(
      new THREE.BoxGeometry(1.76, 0.22, 0.16),
      trimMat,
    );
    rearBumper.position.set(0, 0.3, 2.14);
    this.chassisGroup.add(rearBumper);

    // Roof
    this.roofMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.08, 1.65),
      paintMat,
    );
    this.roofMesh.position.set(0, 1.36, 0.22);
    this.roofMesh.castShadow = true;
    this.chassisGroup.add(this.roofMesh);

    // Pillars (A, B, C pillars)
    const addPillar = (
      x: number,
      y: number,
      z: number,
      rx: number,
      rz: number,
      len: number,
      thickness = 0.07,
    ) => {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(thickness, len, thickness),
        trimMat,
      );
      p.position.set(x, y, z);
      p.rotation.set(rx, 0, rz);
      p.castShadow = true;
      this.chassisGroup.add(p);
    };

    // A-pillars (front windshield frame)
    addPillar(-0.73, 1.06, -0.68, -0.58, -0.14, 0.76, 0.065);
    addPillar(0.73, 1.06, -0.68, -0.58, 0.14, 0.76, 0.065);
    // B-pillars
    addPillar(-0.76, 1.05, 0.22, 0, -0.1, 0.65, 0.07);
    addPillar(0.76, 1.05, 0.22, 0, 0.1, 0.65, 0.07);
    // C-pillars
    addPillar(-0.73, 1.08, 1.12, 0.62, -0.14, 0.78, 0.08);
    addPillar(0.73, 1.08, 1.12, 0.62, 0.14, 0.78, 0.08);

    // Windshield (transparent for 1st-person clarity)
    const windshield = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.78),
      windshieldMat,
    );
    windshield.position.set(0, 1.06, -0.68);
    windshield.rotation.x = -Math.PI / 2 + 0.98;
    this.chassisGroup.add(windshield);

    // Rear window
    this.rearWindowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.76),
      glassExteriorMat,
    );
    this.rearWindowMesh.position.set(0, 1.09, 1.12);
    this.rearWindowMesh.rotation.x = Math.PI / 2 - 0.96;
    this.chassisGroup.add(this.rearWindowMesh);

    // Headlights
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfef3c7,
      emissiveIntensity: 0.6,
    });
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.14, 0.08),
        headlightMat,
      );
      hl.position.set(side * 0.62, 0.54, -2.14);
      this.chassisGroup.add(hl);

      // Front turn signal
      const fs = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.1, 0.08),
        side < 0 ? this.leftSignalMat : this.rightSignalMat,
      );
      fs.position.set(side * 0.79, 0.53, -2.13);
      this.chassisGroup.add(fs);

      // Rear brake light
      const bl = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.15, 0.08),
        this.brakeLightMat,
      );
      bl.position.set(side * 0.6, 0.62, 2.14);
      this.chassisGroup.add(bl);

      // Rear reverse light
      const rl = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.08, 0.08),
        this.reverseLightMat,
      );
      rl.position.set(side * 0.36, 0.62, 2.14);
      this.chassisGroup.add(rl);

      // Rear turn signal
      const rs = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.12, 0.08),
        side < 0 ? this.leftSignalMat : this.rightSignalMat,
      );
      rs.position.set(side * 0.79, 0.62, 2.13);
      this.chassisGroup.add(rs);
    }

    // Side mirrors (angled toward driver and positioned clear of A-pillars in 1st-person)
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.05, 0.06),
        trimMat,
      );
      stalk.position.set(side * 0.91, 0.91, -0.84);
      this.chassisGroup.add(stalk);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.14, 0.1),
        paintMat,
      );
      housing.position.set(side * 1.04, 0.94, -0.84);
      housing.rotation.y = side < 0 ? 0.28 : -0.44;
      this.chassisGroup.add(housing);

      // Mirror glass facing rear (+Z), angled toward driver eye
      const mirrorGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.21, 0.115),
        side < 0 ? this.leftMirrorMat : this.rightMirrorMat,
      );
      const yaw = side < 0 ? 0.28 : -0.44;
      mirrorGlass.position.set(
        side * 1.04 + Math.sin(yaw) * 0.052,
        0.94,
        -0.84 + Math.cos(yaw) * 0.052,
      );
      mirrorGlass.rotation.y = yaw;
      this.chassisGroup.add(mirrorGlass);
    }

    // License plate trim (VN training car touch)
    const plateMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const rearPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.11),
      plateMat,
    );
    rearPlate.position.set(0, 0.48, 2.165);
    this.chassisGroup.add(rearPlate);

    // Subtle wheel arch darkening
    for (const z of [-1.34, 1.28]) {
      for (const x of [-0.74, 0.74]) {
        const well = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.36, 0.74),
          trimMat,
        );
        well.position.set(x, 0.34, z);
        this.chassisGroup.add(well);
      }
    }

    // Chrome badge on hood/grille
    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16),
      chromeMat,
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.56, -2.18);
    this.chassisGroup.add(badge);
  }

  private buildInteriorCockpit(): void {
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x292524,
      roughness: 0.78,
      metalness: 0.1,
    });
    const panelDarkMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.55,
    });
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.5,
      roughness: 0.35,
    });

    // Main dashboard cowl across cabin width
    const dashMain = new THREE.Mesh(
      new THREE.BoxGeometry(1.48, 0.24, 0.42),
      dashMat,
    );
    dashMain.position.set(0, 0.78, -0.58);
    this.interiorGroup.add(dashMain);

    // Instrument cluster hood above gauges (on driver side x = -0.36)
    const clusterHood = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.14, 0.24),
      dashMat,
    );
    clusterHood.position.set(-0.36, 0.92, -0.52);
    this.interiorGroup.add(clusterHood);

    // Gauge cluster backing plate
    const clusterBack = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.13),
      panelDarkMat,
    );
    clusterBack.position.set(-0.36, 0.89, -0.45);
    clusterBack.rotation.x = -0.15;
    this.interiorGroup.add(clusterBack);

    // Speedometer dial (left) & Tachometer dial (right)
    const speedTex = this.createGaugeTexture('KM/H', [0, 20, 40, 60, 80, 100, 120, 140]);
    const speedDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.052, 32),
      new THREE.MeshBasicMaterial({ map: speedTex }),
    );
    speedDial.position.set(-0.46, 0.895, -0.445);
    speedDial.rotation.x = -0.15;
    this.interiorGroup.add(speedDial);

    this.speedNeedlePivot.position.set(-0.46, 0.895, -0.442);
    this.speedNeedlePivot.rotation.x = -0.15;
    this.speedNeedlePivot.add(this.createNeedleMesh());
    this.interiorGroup.add(this.speedNeedlePivot);

    const rpmTex = this.createGaugeTexture('x1000', [0, 1, 2, 3, 4, 5, 6, 7], 5);
    const rpmDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.052, 32),
      new THREE.MeshBasicMaterial({ map: rpmTex }),
    );
    rpmDial.position.set(-0.26, 0.895, -0.445);
    rpmDial.rotation.x = -0.15;
    this.interiorGroup.add(rpmDial);

    this.rpmNeedlePivot.position.set(-0.26, 0.895, -0.442);
    this.rpmNeedlePivot.rotation.x = -0.15;
    this.rpmNeedlePivot.add(this.createNeedleMesh());
    this.interiorGroup.add(this.rpmNeedlePivot);

    // Center digital gear badge between the two dials
    this.dashGearCanvas = document.createElement('canvas');
    this.dashGearCanvas.width = 64;
    this.dashGearCanvas.height = 64;
    this.dashGearCtx = this.dashGearCanvas.getContext('2d')!;
    this.dashGearTexture = new THREE.CanvasTexture(this.dashGearCanvas);

    const gearDisplay = new THREE.Mesh(
      new THREE.PlaneGeometry(0.055, 0.055),
      new THREE.MeshBasicMaterial({ map: this.dashGearTexture }),
    );
    gearDisplay.position.set(-0.36, 0.885, -0.444);
    gearDisplay.rotation.x = -0.15;
    this.interiorGroup.add(gearDisplay);

    // Turn signal indicator triangles on dashboard
    this.dashLeftArrowMat = new THREE.MeshBasicMaterial({ color: 0x14532d });
    this.dashRightArrowMat = new THREE.MeshBasicMaterial({ color: 0x14532d });
    const leftInd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.022, 0.018),
      this.dashLeftArrowMat,
    );
    leftInd.position.set(-0.4, 0.935, -0.444);
    leftInd.rotation.x = -0.15;
    this.interiorGroup.add(leftInd);

    const rightInd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.022, 0.018),
      this.dashRightArrowMat,
    );
    rightInd.position.set(-0.32, 0.935, -0.444);
    rightInd.rotation.x = -0.15;
    this.interiorGroup.add(rightInd);

    // Center console / AC vents
    const centerScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.14, 0.04),
      panelDarkMat,
    );
    centerScreen.position.set(0.0, 0.87, -0.44);
    centerScreen.rotation.x = -0.12;
    this.interiorGroup.add(centerScreen);

    // Steering column + animated 3-spoke steering wheel
    const column = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.052, 0.22, 16),
      panelDarkMat,
    );
    column.position.set(-0.36, 0.82, -0.34);
    column.rotation.x = Math.PI / 2 - 0.38;
    this.interiorGroup.add(column);

    this.steeringWheelGroup.position.set(-0.36, 0.86, -0.24);
    this.steeringWheelGroup.rotation.x = -0.38;

    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.45,
      metalness: 0.15,
    });
    const wheelRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.019, 14, 36),
      rimMat,
    );
    this.steeringWheelGroup.add(wheelRim);

    // Top 12-o'clock red alignment stripe on steering wheel (super helpful for learners!)
    const topMarker = new THREE.Mesh(
      new THREE.TorusGeometry(0.165, 0.02, 10, 12, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 }),
    );
    topMarker.rotation.z = Math.PI / 2 - 0.07;
    this.steeringWheelGroup.add(topMarker);

    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.035, 20),
      rimMat,
    );
    hub.rotation.x = Math.PI / 2;
    this.steeringWheelGroup.add(hub);

    const emblem = new THREE.Mesh(
      new THREE.CircleGeometry(0.022, 16),
      bezelMat,
    );
    emblem.position.z = 0.02;
    this.steeringWheelGroup.add(emblem);

    // 3 spokes (left, right, bottom)
    const spokeHoriz = new THREE.Mesh(
      new THREE.BoxGeometry(0.31, 0.032, 0.022),
      rimMat,
    );
    this.steeringWheelGroup.add(spokeHoriz);

    const spokeBottom = new THREE.Mesh(
      new THREE.BoxGeometry(0.036, 0.16, 0.022),
      rimMat,
    );
    spokeBottom.position.y = -0.08;
    this.steeringWheelGroup.add(spokeBottom);

    this.interiorGroup.add(this.steeringWheelGroup);

    // Interior center rearview mirror hanging from windshield top
    const mirrorMount = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.06, 0.03),
      panelDarkMat,
    );
    mirrorMount.position.set(0, 1.31, -0.43);
    this.interiorGroup.add(mirrorMount);

    const centerFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.065, 0.025),
      panelDarkMat,
    );
    centerFrame.position.set(0, 1.27, -0.42);
    this.interiorGroup.add(centerFrame);

    const centerMirrorGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.052),
      this.centerMirrorMat,
    );
    centerMirrorGlass.position.set(0, 1.27, -0.406);
    this.interiorGroup.add(centerMirrorGlass);

    // Interior door panels so 1st-person side glance feels enclosed
    for (const side of [-1, 1]) {
      const doorPanel = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.38, 1.25),
        dashMat,
      );
      doorPanel.position.set(side * 0.78, 0.68, -0.05);
      this.interiorGroup.add(doorPanel);
    }

    this.chassisGroup.add(this.interiorGroup);
    this.updateGearDisplay('D');
  }

  private createNeedleMesh(): THREE.Mesh {
    const geom = new THREE.PlaneGeometry(0.004, 0.042);
    geom.translate(0, 0.018, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    return new THREE.Mesh(geom, mat);
  }

  private createGaugeTexture(
    label: string,
    ticks: number[],
    redlineStart?: number,
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(128, 128, 124, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Arc goes from 135 deg to 405 deg (270 deg sweep)
    const startAngle = (135 * Math.PI) / 180;
    const sweep = (270 * Math.PI) / 180;

    ticks.forEach((val, i) => {
      const t = i / (ticks.length - 1);
      const angle = startAngle + t * sweep;
      const isRed = redlineStart !== undefined && val >= redlineStart;

      const x1 = 128 + Math.cos(angle) * 92;
      const y1 = 128 + Math.sin(angle) * 92;
      const x2 = 128 + Math.cos(angle) * 110;
      const y2 = 128 + Math.sin(angle) * 110;

      ctx.strokeStyle = isRed ? '#ef4444' : '#e2e8f0';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      const tx = 128 + Math.cos(angle) * 74;
      const ty = 128 + Math.sin(angle) * 74;
      ctx.fillStyle = isRed ? '#fca5a5' : '#f8fafc';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(val), tx, ty);
    });

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 128, 185);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private updateGearDisplay(gear: GearMode): void {
    if (this.lastRenderedGear === gear) return;
    this.lastRenderedGear = gear;
    const ctx = this.dashGearCtx;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 60, 60);

    ctx.fillStyle =
      gear === 'R' ? '#f87171' : gear === 'D' ? '#4ade80' : '#facc15';
    ctx.font = 'bold 38px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gear, 32, 34);
    this.dashGearTexture.needsUpdate = true;
  }

  private buildWheels(scene: THREE.Scene): void {
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.85,
      metalness: 0.05,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.75,
      roughness: 0.25,
    });

    for (let i = 0; i < 4; i++) {
      const wg = new THREE.Group();

      // Cylinder axis along Y -> rotate Z by 90deg to align with X axle
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.22, 24),
        tireMat,
      );
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wg.add(tire);

      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.23, 16),
        rimMat,
      );
      rim.rotation.z = Math.PI / 2;
      wg.add(rim);

      // Spoke bar so wheel rotation is visibly crisp
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.235, 0.34, 0.05),
        rimMat,
      );
      wg.add(spoke);

      const spoke2 = new THREE.Mesh(
        new THREE.BoxGeometry(0.235, 0.05, 0.34),
        rimMat,
      );
      wg.add(spoke2);

      this.wheelGroups.push(wg);
      scene.add(wg);
    }
  }

  update(state: CarModelUpdateState): void {
    const { pose, steeringNormalized, brake, gear, turnSignal, signalBlinkOn, cameraMode } =
      state;

    // Sync chassis transform
    this.chassisGroup.position.set(
      pose.position.x,
      pose.position.y,
      pose.position.z,
    );
    this.chassisGroup.quaternion.set(
      pose.quaternion.x,
      pose.quaternion.y,
      pose.quaternion.z,
      pose.quaternion.w,
    );

    // Sync 4 wheels
    for (let i = 0; i < 4; i++) {
      const w = pose.wheels[i];
      const wg = this.wheelGroups[i];
      wg.position.set(w.position.x, w.position.y, w.position.z);
      wg.quaternion.set(
        w.quaternion.x,
        w.quaternion.y,
        w.quaternion.z,
        w.quaternion.w,
      );
    }

    // Rotate steering wheel (+1 = left CCW, so positive rotation.z)
    this.steeringWheelGroup.rotation.z = steeringNormalized * (Math.PI * 2.1);

    // Update speedometer needle (0..140 km/h mapped over 270 deg)
    // Gauge zero sits at +135 deg in canvas (+Y down), needle points +Y (up = -90 deg in canvas)
    const speedNorm = Math.min(1, pose.speedKmh / 140);
    this.speedNeedlePivot.rotation.z = (135 * Math.PI) / 180 - speedNorm * ((270 * Math.PI) / 180);

    // Update RPM needle (0..7000 RPM)
    const rpmNorm = Math.min(1, pose.rpm / 7000);
    this.rpmNeedlePivot.rotation.z = (135 * Math.PI) / 180 - rpmNorm * ((270 * Math.PI) / 180);

    // Update dashboard gear
    this.updateGearDisplay(gear);

    // Exterior lights
    this.brakeLightMat.emissiveIntensity = brake > 0.05 ? 2.4 : 0.35;
    this.reverseLightMat.emissiveIntensity = gear === 'R' ? 1.8 : 0.0;

    const leftOn =
      signalBlinkOn && (turnSignal === 'left' || turnSignal === 'hazard');
    const rightOn =
      signalBlinkOn && (turnSignal === 'right' || turnSignal === 'hazard');

    this.leftSignalMat.emissiveIntensity = leftOn ? 2.6 : 0.0;
    this.rightSignalMat.emissiveIntensity = rightOn ? 2.6 : 0.0;
    this.dashLeftArrowMat.color.setHex(leftOn ? 0x4ade80 : 0x14532d);
    this.dashRightArrowMat.color.setHex(rightOn ? 0x4ade80 : 0x14532d);

    // Keep rear glass unobtrusive when in 1st-person so center mirror camera can see clearly
    const isFirst = cameraMode === 'first';
    this.rearWindowMesh.visible = !isFirst;
    this.interiorGroup.visible = true;
  }

  getDriverEyeWorld(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.driverEyeLocal).applyMatrix4(this.chassisGroup.matrixWorld);
  }
}
