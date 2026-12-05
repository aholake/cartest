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
  private sideGlassGroup = new THREE.Group();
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

  private createExtrudedXBand(
    shape: THREE.Shape,
    depth: number,
    bevelThickness: number,
    bevelSize: number,
    bevelSegments: number,
    xMax: number,
    material: THREE.Material,
    castShadow = true,
  ): THREE.Mesh {
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevelThickness > 0 && bevelSize > 0,
      bevelThickness,
      bevelSize,
      bevelSegments,
      curveSegments: 16,
    });
    const mesh = new THREE.Mesh(geom, material);
    // Maps shape (x = world Z, y = world Y) and extrusion (+z_local -> -world X)
    mesh.rotation.y = -Math.PI / 2;
    mesh.position.x = xMax;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    return mesh;
  }

  private createAngledBar(
    pA: THREE.Vector3,
    pB: THREE.Vector3,
    widthX: number,
    depthZ: number,
    material: THREE.Material,
    extraLength = 0.03,
  ): THREE.Mesh {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length() + extraLength;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(widthX, len, depthZ),
      material,
    );
    mesh.position.copy(pA).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      dir.clone().normalize(),
    );
    mesh.castShadow = true;
    return mesh;
  }

  private createLicensePlateTexture(text: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 250, 58);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildExterior(): void {
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: 0xc81e2b,
      metalness: 0.52,
      roughness: 0.24,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.62,
      metalness: 0.22,
    });
    const glossBlackMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f17,
      roughness: 0.22,
      metalness: 0.35,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.16,
    });
    const glassExteriorMat = new THREE.MeshStandardMaterial({
      color: 0x0c1524,
      metalness: 0.25,
      roughness: 0.06,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
    });
    const windshieldMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      metalness: 0.1,
      roughness: 0.06,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
    });
    const headLightLensMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfef9c3,
      emissiveIntensity: 0.95,
      roughness: 0.12,
    });

    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.28,
      roughness: 0.18,
    });
    this.reverseLightMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0xffffff,
      emissiveIntensity: 0.0,
      roughness: 0.18,
    });
    this.leftSignalMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.22,
    });
    this.rightSignalMat = new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.0,
      roughness: 0.22,
    });

    // 1. Sculpted Left & Right Bodyside Panels with circular wheel arches
    // Keeps cabin center hollow so interior floor stays clean in 1st-person view.
    const wheelArchR = 0.39;
    const wheelArchCenterY = 0.14;
    const archTheta = Math.asin((0.22 - wheelArchCenterY) / wheelArchR);
    const archStart = Math.PI - archTheta;
    const archEnd = archTheta;

    const sideShape = new THREE.Shape();
    sideShape.moveTo(-2.12, 0.29);
    sideShape.lineTo(-1.72, 0.22);
    sideShape.absarc(-1.34, wheelArchCenterY, wheelArchR, archStart, archEnd, true);
    sideShape.lineTo(0.89, 0.22);
    sideShape.absarc(1.28, wheelArchCenterY, wheelArchR, archStart, archEnd, true);
    sideShape.lineTo(2.04, 0.25);
    sideShape.quadraticCurveTo(2.16, 0.28, 2.16, 0.44);
    sideShape.lineTo(2.13, 0.74);
    sideShape.quadraticCurveTo(2.10, 0.79, 2.00, 0.80);
    sideShape.lineTo(1.28, 0.84);
    sideShape.lineTo(0.45, 0.81);
    sideShape.lineTo(-0.88, 0.77);
    sideShape.quadraticCurveTo(-1.46, 0.75, -2.06, 0.59);
    sideShape.quadraticCurveTo(-2.19, 0.55, -2.19, 0.40);
    sideShape.quadraticCurveTo(-2.18, 0.30, -2.12, 0.29);

    this.chassisGroup.add(
      this.createExtrudedXBand(sideShape, 0.13, 0.03, 0.025, 3, -0.71, paintMat),
    );
    this.chassisGroup.add(
      this.createExtrudedXBand(sideShape, 0.13, 0.03, 0.025, 3, 0.84, paintMat),
    );

    // Lower side skirts & dark wheel-well arch liners
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.065, 1.82),
        trimMat,
      );
      skirt.position.set(side * 0.855, 0.225, -0.03);
      this.chassisGroup.add(skirt);

      for (const wz of [-1.34, 1.28]) {
        const liner = new THREE.Mesh(
          new THREE.CylinderGeometry(0.375, 0.375, 0.28, 18, 1, false, 0, Math.PI),
          trimMat,
        );
        liner.rotation.z = Math.PI / 2;
        liner.rotation.x = Math.PI / 2;
        liner.position.set(side * 0.74, 0.15, wz);
        this.chassisGroup.add(liner);

        // Subtle flared fender lip arch
        const lip = new THREE.Mesh(
          new THREE.TorusGeometry(0.395, 0.018, 8, 20, Math.PI * 0.86),
          paintMat,
        );
        lip.rotation.y = Math.PI / 2;
        lip.rotation.z = Math.PI * 0.07;
        lip.position.set(side * 0.868, 0.145, wz);
        this.chassisGroup.add(lip);
      }

      // Chrome beltline trim & sculpted door handles
      const beltTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.022, 2.10),
        chromeMat,
      );
      beltTrim.position.set(side * 0.855, 0.785, 0.22);
      beltTrim.rotation.x = 0.025;
      this.chassisGroup.add(beltTrim);

      for (const hz of [-0.05, 0.84]) {
        const handle = new THREE.Mesh(
          new THREE.BoxGeometry(0.03, 0.034, 0.17),
          chromeMat,
        );
        handle.position.set(side * 0.875, 0.70, hz);
        this.chassisGroup.add(handle);
      }

      // Vertical door shut lines
      for (const sz of [-0.62, 0.16, 0.96]) {
        const seam = new THREE.Mesh(
          new THREE.BoxGeometry(0.012, 0.48, 0.008),
          trimMat,
        );
        seam.position.set(side * 0.868, 0.51, sz);
        this.chassisGroup.add(seam);
      }
    }

    // 2. Sculpted Front Nose & Sloped Hood (center width)
    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(-2.14, 0.28);
    hoodShape.lineTo(-0.78, 0.27);
    hoodShape.lineTo(-0.78, 0.77);
    hoodShape.quadraticCurveTo(-1.46, 0.74, -2.06, 0.59);
    hoodShape.quadraticCurveTo(-2.21, 0.54, -2.21, 0.39);
    hoodShape.quadraticCurveTo(-2.20, 0.30, -2.14, 0.28);
    this.chassisGroup.add(
      this.createExtrudedXBand(hoodShape, 1.44, 0.03, 0.025, 3, 0.72, paintMat),
    );

    // Raised hood center crease / dome
    const hoodCrease = new THREE.Shape();
    hoodCrease.moveTo(-2.03, 0.59);
    hoodCrease.lineTo(-0.84, 0.76);
    hoodCrease.lineTo(-0.84, 0.79);
    hoodCrease.quadraticCurveTo(-1.46, 0.755, -2.03, 0.61);
    this.chassisGroup.add(
      this.createExtrudedXBand(hoodCrease, 1.02, 0.02, 0.015, 2, 0.51, paintMat, false),
    );

    // 3. Sculpted Rear 3-Box Sedan Trunk Deck & Ducktail Lip
    const trunkShape = new THREE.Shape();
    trunkShape.moveTo(1.22, 0.27);
    trunkShape.lineTo(2.04, 0.25);
    trunkShape.quadraticCurveTo(2.17, 0.28, 2.17, 0.44);
    trunkShape.lineTo(2.15, 0.76);
    trunkShape.quadraticCurveTo(2.13, 0.835, 2.02, 0.83);
    trunkShape.lineTo(1.26, 0.85);
    trunkShape.lineTo(1.22, 0.27);
    this.chassisGroup.add(
      this.createExtrudedXBand(trunkShape, 1.44, 0.03, 0.025, 3, 0.72, paintMat),
    );

    // Subtle integrated rear trunk lip spoiler
    const trunkLip = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.035, 0.08),
      paintMat,
    );
    trunkLip.position.set(0, 0.835, 2.10);
    trunkLip.rotation.x = 0.18;
    this.chassisGroup.add(trunkLip);

    // 4. Front Grille, Chin Splitter, Swept Headlights & Fog Lamps
    const grilleFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.22, 0.06),
      glossBlackMat,
    );
    grilleFrame.position.set(0, 0.46, -2.215);
    this.chassisGroup.add(grilleFrame);

    for (const gy of [0.51, 0.46, 0.41]) {
      const slat = new THREE.Mesh(
        new THREE.BoxGeometry(0.98, 0.018, 0.075),
        chromeMat,
      );
      slat.position.set(0, gy, -2.215);
      this.chassisGroup.add(slat);
    }

    const frontChin = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.06, 0.16),
      trimMat,
    );
    frontChin.position.set(0, 0.255, -2.14);
    this.chassisGroup.add(frontChin);

    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.03, 20),
      chromeMat,
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.56, -2.225);
    this.chassisGroup.add(badge);

    // Front & rear VN plates
    const plateMat = new THREE.MeshBasicMaterial({
      map: this.createLicensePlateTexture('51H-686.88'),
    });
    const frontPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.105),
      plateMat,
    );
    frontPlate.rotation.y = Math.PI;
    frontPlate.position.set(0, 0.345, -2.248);
    this.chassisGroup.add(frontPlate);

    const rearPlate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.11),
      plateMat,
    );
    rearPlate.position.set(0, 0.51, 2.202);
    this.chassisGroup.add(rearPlate);

    // Swept headlights, DRLs, fog lights & wrap-around sedan taillights
    for (const side of [-1, 1]) {
      const hlGroup = new THREE.Group();
      hlGroup.position.set(side * 0.65, 0.54, -2.14);
      hlGroup.rotation.y = -side * 0.24;

      const hlHousing = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.11, 0.12),
        glossBlackMat,
      );
      hlGroup.add(hlHousing);

      const hlProjector = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.075, 0.06),
        headLightLensMat,
      );
      hlProjector.position.set(-side * 0.02, 0.005, -0.04);
      hlGroup.add(hlProjector);

      const frontTurn = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.08, 0.07),
        side < 0 ? this.leftSignalMat : this.rightSignalMat,
      );
      frontTurn.position.set(side * 0.13, -0.005, -0.035);
      hlGroup.add(frontTurn);
      this.chassisGroup.add(hlGroup);

      // Lower bumper fog light bezel
      const fogBezel = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.08, 0.08),
        glossBlackMat,
      );
      fogBezel.position.set(side * 0.68, 0.33, -2.18);
      fogBezel.rotation.y = -side * 0.18;
      this.chassisGroup.add(fogBezel);

      const fogLamp = new THREE.Mesh(
        new THREE.CircleGeometry(0.028, 12),
        headLightLensMat,
      );
      fogLamp.rotation.y = Math.PI - side * 0.18;
      fogLamp.position.set(side * 0.68, 0.33, -2.222);
      this.chassisGroup.add(fogLamp);

      // Wrap-around two-piece LED sedan taillights (flush within rear fascia)
      const tailHousing = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.115, 0.06),
        glossBlackMat,
      );
      tailHousing.position.set(side * 0.57, 0.675, 2.152);
      this.chassisGroup.add(tailHousing);

      const tailOuter = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.09, 0.05),
        this.brakeLightMat,
      );
      tailOuter.position.set(side * 0.60, 0.675, 2.168);
      this.chassisGroup.add(tailOuter);

      const tailInner = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, 0.065, 0.045),
        this.brakeLightMat,
      );
      tailInner.position.set(side * 0.36, 0.68, 2.172);
      this.chassisGroup.add(tailInner);

      const revLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.042, 0.045),
        this.reverseLightMat,
      );
      revLight.position.set(side * 0.39, 0.648, 2.178);
      this.chassisGroup.add(revLight);

      const rearSignal = new THREE.Mesh(
        new THREE.BoxGeometry(0.105, 0.05, 0.05),
        side < 0 ? this.leftSignalMat : this.rightSignalMat,
      );
      rearSignal.position.set(side * 0.72, 0.675, 2.165);
      this.chassisGroup.add(rearSignal);

      // Dual chrome exhaust tips inside rear lower diffuser
      const exhaust = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.09, 14),
        chromeMat,
      );
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(side * 0.56, 0.27, 2.165);
      this.chassisGroup.add(exhaust);
    }

    // Chrome trunk garnish strip + lower black rear diffuser
    const trunkChromeBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.022, 0.04),
      chromeMat,
    );
    trunkChromeBar.position.set(0, 0.725, 2.185);
    this.chassisGroup.add(trunkChromeBar);

    const rearDiffuser = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.095, 0.12),
      trimMat,
    );
    rearDiffuser.position.set(0, 0.285, 2.145);
    this.chassisGroup.add(rearDiffuser);

    // 5. Curved Tapered Sedan Greenhouse (Roof, Pillars, Windshields, Side Glass)
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-0.36, 1.325);
    roofShape.quadraticCurveTo(0.16, 1.335, 0.66, 1.325);
    roofShape.lineTo(0.68, 1.34);
    roofShape.quadraticCurveTo(0.16, 1.395, -0.37, 1.345);
    roofShape.closePath();

    this.roofMesh = this.createExtrudedXBand(
      roofShape,
      1.26,
      0.035,
      0.025,
      4,
      0.63,
      paintMat,
    );
    this.chassisGroup.add(this.roofMesh);

    // Shark-fin roof antenna
    const finShape = new THREE.Shape();
    finShape.moveTo(0.40, 1.36);
    finShape.lineTo(0.56, 1.355);
    finShape.quadraticCurveTo(0.54, 1.43, 0.48, 1.43);
    finShape.lineTo(0.40, 1.36);
    this.chassisGroup.add(
      this.createExtrudedXBand(finShape, 0.034, 0.006, 0.006, 2, 0.017, glossBlackMat, false),
    );

    // Pillars, roof cantrails & flush trapezoidal side windows
    for (const side of [-1, 1]) {
      // A-pillar: kept clear of left & right wing mirrors from driverEyeLocal (-0.34, 1.19, 0.36)
      this.chassisGroup.add(
        this.createAngledBar(
          new THREE.Vector3(side * 0.74, 0.78, -0.92),
          new THREE.Vector3(side * 0.64, 1.345, -0.35),
          0.065,
          0.08,
          glossBlackMat,
        ),
      );

      // Upper roof side cantrail sealing A-pillar -> roof -> C-pillar cleanly
      this.chassisGroup.add(
        this.createAngledBar(
          new THREE.Vector3(side * 0.64, 1.345, -0.35),
          new THREE.Vector3(side * 0.62, 1.345, 0.64),
          0.085,
          0.055,
          paintMat,
        ),
      );

      // B-pillar (slanted inward for realistic sedan tumblehome)
      this.chassisGroup.add(
        this.createAngledBar(
          new THREE.Vector3(side * 0.77, 0.79, 0.16),
          new THREE.Vector3(side * 0.63, 1.34, 0.16),
          0.05,
          0.14,
          glossBlackMat,
        ),
      );

      // Swept body-color C-pillar (classic 3-box notchback silhouette)
      this.chassisGroup.add(
        this.createAngledBar(
          new THREE.Vector3(side * 0.76, 0.81, 1.27),
          new THREE.Vector3(side * 0.62, 1.345, 0.63),
          0.11,
          0.22,
          paintMat,
        ),
      );

      // Flush trapezoidal side window matching A-pillar, roof rail & C-pillar slope
      const sgShape = new THREE.Shape();
      if (side < 0) {
        sgShape.moveTo(-0.84, 0);
        sgShape.lineTo(1.18, 0);
        sgShape.lineTo(0.62, 0.56);
        sgShape.lineTo(-0.34, 0.56);
      } else {
        sgShape.moveTo(-1.18, 0);
        sgShape.lineTo(0.84, 0);
        sgShape.lineTo(0.34, 0.56);
        sgShape.lineTo(-0.62, 0.56);
      }
      sgShape.closePath();

      const sideGlass = new THREE.Mesh(
        new THREE.ShapeGeometry(sgShape),
        glassExteriorMat,
      );
      sideGlass.position.set(side * 0.76, 0.79, 0);
      sideGlass.rotation.order = 'YXZ';
      sideGlass.rotation.y = side < 0 ? -Math.PI / 2 : Math.PI / 2;
      sideGlass.rotation.x = -0.25;
      this.sideGlassGroup.add(sideGlass);
    }
    this.chassisGroup.add(this.sideGlassGroup);

    // Front Windshield (sloped back from cowl z=-0.91 up to roof z=-0.35; transparent in 1st-person)
    const windshield = new THREE.Mesh(
      new THREE.PlaneGeometry(1.28, 0.81),
      windshieldMat,
    );
    windshield.position.set(0, 1.062, -0.63);
    windshield.rotation.order = 'YXZ';
    windshield.rotation.y = Math.PI;
    windshield.rotation.x = -0.785;
    this.chassisGroup.add(windshield);

    // Sloped Rear Window (roof z=+0.64 down to trunk z=+1.28; hidden in 1st-person)
    this.rearWindowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.24, 0.82),
      glassExteriorMat,
    );
    this.rearWindowMesh.position.set(0, 1.092, 0.96);
    this.rearWindowMesh.rotation.order = 'YXZ';
    this.rearWindowMesh.rotation.x = -0.903;
    this.chassisGroup.add(this.rearWindowMesh);

    // 6. Side Mirrors (exact mirror glass anchors preserved for SimEngine mirror cams!)
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.045, 0.055),
        glossBlackMat,
      );
      stalk.position.set(side * 0.91, 0.91, -0.84);
      this.chassisGroup.add(stalk);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.135, 0.105),
        paintMat,
      );
      housing.position.set(side * 1.04, 0.94, -0.84);
      housing.rotation.y = side < 0 ? 0.28 : -0.44;
      this.chassisGroup.add(housing);

      // Slim amber indicator strip along front cap of mirror
      const mirrorSignal = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.02, 0.02),
        side < 0 ? this.leftSignalMat : this.rightSignalMat,
      );
      const yaw = side < 0 ? 0.28 : -0.44;
      mirrorSignal.position.set(
        side * 1.04 - Math.sin(yaw) * 0.052,
        0.94,
        -0.84 - Math.cos(yaw) * 0.052,
      );
      mirrorSignal.rotation.y = yaw;
      this.chassisGroup.add(mirrorSignal);

      // Mirror glass facing rear (+Z), angled toward driver eye
      const mirrorGlass = new THREE.Mesh(
        new THREE.PlaneGeometry(0.21, 0.115),
        side < 0 ? this.leftMirrorMat : this.rightMirrorMat,
      );
      mirrorGlass.position.set(
        side * 1.04 + Math.sin(yaw) * 0.054,
        0.94,
        -0.84 + Math.cos(yaw) * 0.054,
      );
      mirrorGlass.rotation.y = yaw;
      this.chassisGroup.add(mirrorGlass);
    }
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

    // Dark cabin floor pan & center console (keeps cabin clean instead of painted body slab)
    const floorPan = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.06, 2.05),
      panelDarkMat,
    );
    floorPan.position.set(0, 0.28, 0.22);
    this.interiorGroup.add(floorPan);

    const centerTunnel = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 1.38),
      dashMat,
    );
    centerTunnel.position.set(0, 0.43, -0.02);
    this.interiorGroup.add(centerTunnel);

    const shifterStick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.014, 0.14, 10),
      bezelMat,
    );
    shifterStick.position.set(0, 0.60, -0.18);
    this.interiorGroup.add(shifterStick);

    const shifterKnob = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 12, 10),
      panelDarkMat,
    );
    shifterKnob.position.set(0, 0.67, -0.18);
    this.interiorGroup.add(shifterKnob);

    // Front seats & headrests (behind driver eye, framing cabin from exterior view)
    for (const side of [-1, 1]) {
      const seatBack = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.52, 0.12),
        dashMat,
      );
      seatBack.position.set(side * 0.35, 0.66, 0.56);
      seatBack.rotation.x = 0.16;
      this.interiorGroup.add(seatBack);

      const headrest = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, 0.16, 0.09),
        dashMat,
      );
      headrest.position.set(side * 0.35, 0.99, 0.59);
      this.interiorGroup.add(headrest);

      // Interior door panels so 1st-person side glance feels enclosed
      const doorPanel = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.42, 1.48),
        dashMat,
      );
      doorPanel.position.set(side * 0.72, 0.56, 0.16);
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
      roughness: 0.86,
      metalness: 0.05,
    });
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.55,
      metalness: 0.35,
    });
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      metalness: 0.82,
      roughness: 0.2,
    });
    const rotorMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.75,
      roughness: 0.35,
    });
    const caliperMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.3,
      roughness: 0.4,
    });

    for (let i = 0; i < 4; i++) {
      const wg = new THREE.Group();

      // Tire tread + rounded sidewall beads
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.22, 28),
        tireMat,
      );
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      wg.add(tire);

      // Dark inner rim barrel
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.215, 0.215, 0.224, 24),
        barrelMat,
      );
      barrel.rotation.z = Math.PI / 2;
      wg.add(barrel);

      // Brake disc rotor & red caliper
      const rotor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.145, 0.06, 18),
        rotorMat,
      );
      rotor.rotation.z = Math.PI / 2;
      wg.add(rotor);

      const caliper = new THREE.Mesh(
        new THREE.BoxGeometry(0.075, 0.095, 0.065),
        caliperMat,
      );
      caliper.position.set(0, 0.08, -0.105);
      wg.add(caliper);

      // Outer alloy rim lip & 5-spoke design visible from either side
      for (const sideX of [-0.108, 0.108]) {
        const outerRing = new THREE.Mesh(
          new THREE.TorusGeometry(0.205, 0.014, 8, 24),
          alloyMat,
        );
        outerRing.rotation.y = Math.PI / 2;
        outerRing.position.x = sideX;
        wg.add(outerRing);

        const centerCap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.052, 0.052, 0.02, 16),
          alloyMat,
        );
        centerCap.rotation.z = Math.PI / 2;
        centerCap.position.x = sideX;
        wg.add(centerCap);
      }

      for (let s = 0; s < 5; s++) {
        const angle = (s * Math.PI * 2) / 5;
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(0.228, 0.38, 0.032),
          alloyMat,
        );
        spoke.rotation.x = angle;
        wg.add(spoke);
      }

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

    // Keep rear/side glass unobtrusive when in 1st-person so all 3 mirrors see cleanly
    const isFirst = cameraMode === 'first';
    this.rearWindowMesh.visible = !isFirst;
    this.sideGlassGroup.visible = !isFirst;
    this.interiorGroup.visible = true;
  }

  getDriverEyeWorld(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.driverEyeLocal).applyMatrix4(this.chassisGroup.matrixWorld);
  }
}
