import * as THREE from 'three';
import {
  ACCEL_ZONE_SPEC,
  GREEN_ISLANDS,
  HILL_RAMP_SPEC,
  INTERSECTION_CENTER,
  MAP_HEIGHT,
  MAP_WIDTH,
  PARKING_BAYS,
  RAILWAY_SPEC,
  S_CURVE_B1_POINTS,
  S_CURVE_C_POINTS,
  TRAFFIC_LIGHTS,
  WHEEL_TRACK_X_RANGE,
  WHEEL_TRACK_Z,
  type Point2D,
} from './SaHinhLayout';
import type { VehiclePhysics } from './VehiclePhysics';

interface TrafficLightVisual {
  axis: 'ns' | 'ew';
  redMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  greenMat: THREE.MeshBasicMaterial;
}

export interface TrackSignalState {
  nsPhase: 'green' | 'amber' | 'red';
  ewPhase: 'green' | 'amber' | 'red';
}

/**
 * Procedural 3D Vietnamese "Sa hình" course matching the 4-quadrant satellite layout:
 *   - Bottom-Left: Admin area, 1. Xuất phát, 2. Người đi bộ, 3. Dốc cầu, 10. Kết thúc
 *   - Bottom-Right: Simplified 4. Vệt bánh xe & Đường vuông góc (Z-corridor)
 *   - Center: 5. Ngã tư có tín hiệu đèn
 *   - Top-Right: 6. Đường vòng quanh co (S-curves)
 *   - Top-Left: Simplified 7a. Ghép dọc (bottom) & 7b. Ghép ngang (top)
 *   - East Straight: 8. Giao đường sắt
 *   - Top Straight: 9. Tăng tốc độ
 */
export class SaHinhTrack {
  readonly group = new THREE.Group();
  private readonly trafficLights: TrafficLightVisual[] = [];
  private readonly railwayLampMats: THREE.MeshBasicMaterial[] = [];
  private elapsedTime = 0;

  private readonly asphaltMat: THREE.MeshStandardMaterial;
  private readonly grassMat: THREE.MeshStandardMaterial;
  private readonly curbMat: THREE.MeshStandardMaterial;
  private readonly whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  private readonly yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  private readonly redLineMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  constructor(scene: THREE.Scene, physics: VehiclePhysics) {
    this.asphaltMat = this.createAsphaltMaterial();
    this.grassMat = this.createGrassMaterial();
    this.curbMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.78,
    });

    this.buildBaseGroundAndPerimeter(physics);
    this.buildGreenIslands(physics);
    this.buildSCurveQuadrant(physics);
    this.buildHillRamp(physics);
    this.buildWheelTrackAndZCorridor();
    this.buildIntersectionAndCrosswalks();
    this.buildTrafficLights();
    this.buildParkingBays();
    this.buildRailwayCrossing();
    this.buildAdminArea(physics);
    this.buildGantriesAndRoadMarkings();
    this.buildRoadSigns();
    this.buildSurroundingTrees();

    scene.add(this.group);
  }

  private createAsphaltMaterial(): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#2d333d';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 4200; i++) {
      const x = (i * 89) % 512;
      const y = (i * 173) % 512;
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(32, 24);
    tex.colorSpace = THREE.SRGBColorSpace;

    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.92,
      metalness: 0.02,
    });
  }

  private createGrassMaterial(): THREE.MeshStandardMaterial {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4d7c3f';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = 'rgba(134, 239, 172, 0.16)';
    ctx.lineWidth = 1;
    for (let i = -256; i < 512; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 256, 256);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(0.22, 0.22);
    tex.colorSpace = THREE.SRGBColorSpace;

    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.9,
      metalness: 0.0,
    });
  }

  private buildBaseGroundAndPerimeter(physics: VehiclePhysics): void {
    const outerLawn = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 320),
      new THREE.MeshStandardMaterial({ color: 0x3b5932, roughness: 0.95 }),
    );
    outerLawn.rotation.x = -Math.PI / 2;
    outerLawn.position.y = -0.02;
    outerLawn.receiveShadow = true;
    this.group.add(outerLawn);

    const yardW = MAP_WIDTH + 6;
    const yardH = MAP_HEIGHT + 6;
    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(yardW, yardH),
      this.asphaltMat,
    );
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.receiveShadow = true;
    this.group.add(asphalt);

    // Outer perimeter border line (around X = ±66, Z = ±49)
    const borderX = 66.0;
    const borderZ = 49.0;
    this.addLineRect(0, -borderZ, borderX * 2, 0.18, this.yellowLineMat);
    this.addLineRect(0, borderZ, borderX * 2, 0.18, this.yellowLineMat);
    this.addLineRect(-borderX, 0, 0.18, borderZ * 2, this.yellowLineMat);
    this.addLineRect(borderX, 0, 0.18, borderZ * 2, this.yellowLineMat);

    // Perimeter low safety walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.8,
    });
    const walls: Array<[number, number, number, number]> = [
      [0, -50.2, 134, 0.8],
      [0, 50.2, 134, 0.8],
      [-67.2, 0, 0.8, 101],
      [67.2, 0, 0.8, 101],
    ];
    for (const [x, z, w, l] of walls) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, l), wallMat);
      m.position.set(x, 0.45, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
      physics.addStaticBox({ x: w / 2, y: 0.45, z: l / 2 }, { x, y: 0.45, z });
    }
  }

  private createRoundedRectShape(
    w: number,
    l: number,
    radius: number,
  ): THREE.Shape {
    const r = Math.min(radius, w * 0.42, l * 0.42);
    const hw = w / 2;
    const hl = l / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-hw + r, -hl);
    shape.lineTo(hw - r, -hl);
    shape.quadraticCurveTo(hw, -hl, hw, -hl + r);
    shape.lineTo(hw, hl - r);
    shape.quadraticCurveTo(hw, hl, hw - r, hl);
    shape.lineTo(-hw + r, hl);
    shape.quadraticCurveTo(-hw, hl, -hw, hl - r);
    shape.lineTo(-hw, -hl + r);
    shape.quadraticCurveTo(-hw, -hl, -hw + r, -hl);
    return shape;
  }

  private buildGreenIslands(physics: VehiclePhysics): void {
    const islandHeight = 0.14;
    const curbHeight = 0.12;
    for (const isl of GREEN_ISLANDS) {
      const r = Math.min(2.2, isl.w * 0.32, isl.l * 0.32);

      const curbGeo = new THREE.ExtrudeGeometry(
        this.createRoundedRectShape(isl.w, isl.l, r),
        { depth: curbHeight, bevelEnabled: false, curveSegments: 10 },
      );
      curbGeo.rotateX(-Math.PI / 2);
      const curbMesh = new THREE.Mesh(curbGeo, this.curbMat);
      curbMesh.position.set(isl.x, 0, isl.z);
      curbMesh.receiveShadow = true;
      curbMesh.castShadow = true;
      this.group.add(curbMesh);

      const grassGeo = new THREE.ExtrudeGeometry(
        this.createRoundedRectShape(
          Math.max(0.4, isl.w - 0.32),
          Math.max(0.4, isl.l - 0.32),
          Math.max(0.2, r - 0.16),
        ),
        { depth: islandHeight, bevelEnabled: false, curveSegments: 10 },
      );
      grassGeo.rotateX(-Math.PI / 2);
      const grassMesh = new THREE.Mesh(grassGeo, this.grassMat);
      grassMesh.position.set(isl.x, 0.002, isl.z);
      grassMesh.receiveShadow = true;
      this.group.add(grassMesh);

      physics.addStaticRoundedBox(
        {
          x: Math.max(0.2, isl.w / 2 - 0.04),
          y: 0.068,
          z: Math.max(0.2, isl.l / 2 - 0.04),
        },
        r,
        { x: isl.x, y: 0.068, z: isl.z },
      );
    }
  }

  private buildSCurveQuadrant(physics: VehiclePhysics): void {
    // Top-Right grass lawn block (X: +7.0..+56.0, Z: -39.8..-6.8)
    const blockX = 31.5;
    const blockZ = -23.3;
    const blockW = 49.0;
    const blockL = 33.0;

    const lawnGeo = new THREE.ShapeGeometry(
      this.createRoundedRectShape(blockW, blockL, 2.2),
      10,
    );
    lawnGeo.rotateX(-Math.PI / 2);
    const lawnMesh = new THREE.Mesh(lawnGeo, this.grassMat);
    lawnMesh.position.set(blockX, 0.008, blockZ);
    lawnMesh.receiveShadow = true;
    this.group.add(lawnMesh);

    // Outer perimeter red lines around the S-curve block
    this.addLineRect(blockX, -39.8, blockW - 3.6, 0.18, this.redLineMat, 0.015);
    this.addLineRect(blockX, -6.8, blockW - 3.6, 0.18, this.redLineMat, 0.015);
    this.addLineRect(7.0, blockZ, 0.18, blockL - 3.6, this.redLineMat, 0.015);
    this.addLineRect(56.0, blockZ, 0.18, blockL - 3.6, this.redLineMat, 0.015);

    // Outer curb steps on West and East sides of Top-Right block
    physics.addStaticBox(
      { x: 0.25, y: 0.06, z: blockL / 2 - 1.8 },
      { x: 7.3, y: 0.06, z: blockZ },
    );
    physics.addStaticBox(
      { x: 0.25, y: 0.06, z: blockL / 2 - 1.8 },
      { x: 55.7, y: 0.06, z: blockZ },
    );

    // Smooth S-curve asphalt ribbons & concrete curbs
    this.buildCurvedLane(S_CURVE_B1_POINTS, 4.6, physics);
    this.buildCurvedLane(S_CURVE_C_POINTS, 5.2, physics);
  }

  private buildCurvedLane(
    pts: Point2D[],
    laneWidth: number,
    physics: VehiclePhysics,
  ): void {
    const curve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'catmullrom',
      0.5,
    );

    const steps = 28;
    const sampled = curve.getPoints(steps);
    const halfW = laneWidth / 2;

    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];

    const leftPts: THREE.Vector3[] = [];
    const rightPts: THREE.Vector3[] = [];

    for (let i = 0; i <= steps; i++) {
      const p = sampled[i];
      const tangent = curve.getTangent(i / steps).normalize();
      const nx = -tangent.z;
      const nz = tangent.x;

      const lx = p.x - nx * halfW;
      const lz = p.z - nz * halfW;
      const rx = p.x + nx * halfW;
      const rz = p.z + nz * halfW;

      leftPts.push(new THREE.Vector3(lx, 0.016, lz));
      rightPts.push(new THREE.Vector3(rx, 0.016, rz));

      positions.push(lx, 0.016, lz, rx, 0.016, rz);
      uvs.push(0, i / steps, 1, i / steps);

      if (i < steps) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3),
    );
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const roadMesh = new THREE.Mesh(roadGeo, this.asphaltMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    for (let i = 0; i < steps; i++) {
      this.addSegmentBar(leftPts[i], leftPts[i + 1], 0.18, 0.02, this.redLineMat);
      this.addSegmentBar(rightPts[i], rightPts[i + 1], 0.18, 0.02, this.redLineMat);

      if (i % 2 === 0 && i + 2 <= steps) {
        this.addCurbSegment(leftPts[i], leftPts[i + 2], -0.28, physics);
        this.addCurbSegment(rightPts[i], rightPts[i + 2], 0.28, physics);
      }
    }
  }

  private addSegmentBar(
    a: THREE.Vector3,
    b: THREE.Vector3,
    width: number,
    height: number,
    mat: THREE.Material,
  ): void {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, len + 0.04),
      mat,
    );
    mesh.position.set((a.x + b.x) / 2, a.y + height / 2, (a.z + b.z) / 2);
    mesh.rotation.y = Math.atan2(dx, dz);
    this.group.add(mesh);
  }

  private addCurbSegment(
    a: THREE.Vector3,
    b: THREE.Vector3,
    outwardOffset: number,
    physics: VehiclePhysics,
  ): void {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;

    const nx = -dz / len;
    const nz = dx / len;
    const cx = (a.x + b.x) / 2 + nx * outwardOffset;
    const cz = (a.z + b.z) / 2 + nz * outwardOffset;
    const yaw = Math.atan2(dx, dz);

    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.12, len),
      this.curbMat,
    );
    mesh.position.set(cx, 0.06, cz);
    mesh.rotation.y = yaw;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);

    physics.addStaticBox(
      { x: 0.14, y: 0.06, z: len / 2 },
      { x: cx, y: 0.06, z: cz },
      { x: 0, y: yaw, z: 0 },
    );
  }

  private buildHillRamp(physics: VehiclePhysics): void {
    // Station 3: Dốc cầu along bottom straight (Z = +44), car drives West -> East (+X)
    const { z, width, startX, crestStartX, crestEndX, endX, height, stopLineX } =
      HILL_RAMP_SPEC;

    const upLenX = Math.abs(crestStartX - startX);
    const flatLenX = Math.abs(crestEndX - crestStartX);
    const downLenX = Math.abs(endX - crestEndX);

    const upHyp = Math.hypot(upLenX, height);
    const downHyp = Math.hypot(downLenX, height);
    const upAngle = Math.atan2(height, upLenX);
    const downAngle = Math.atan2(height, downLenX);

    const rampDeckMat = new THREE.MeshStandardMaterial({
      color: 0x3b4252,
      roughness: 0.88,
    });
    const safetyCurbMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.55,
    });

    // Approach ramp rising toward +X -> rotation.z = +upAngle
    this.addStaticDeck(
      physics,
      { x: upHyp, y: 0.28, z: width },
      { x: (startX + crestStartX) / 2, y: height / 2 - 0.14, z },
      { x: 0, y: 0, z: upAngle },
      rampDeckMat,
    );

    // Flat top deck
    this.addStaticDeck(
      physics,
      { x: flatLenX, y: 0.28, z: width },
      { x: (crestStartX + crestEndX) / 2, y: height - 0.14, z },
      { x: 0, y: 0, z: 0 },
      rampDeckMat,
    );

    // Exit ramp descending toward +X -> rotation.z = -downAngle
    this.addStaticDeck(
      physics,
      { x: downHyp, y: 0.28, z: width },
      { x: (crestEndX + endX) / 2, y: height / 2 - 0.14, z },
      { x: 0, y: 0, z: -downAngle },
      rampDeckMat,
    );

    // White horizontal stop line ("vạch dừng ngang dốc") flush on uphill incline
    const slopeT = (stopLineX - startX) / upLenX;
    const stopY = slopeT * height;
    const stopLineGroup = new THREE.Group();
    stopLineGroup.position.set(stopLineX, stopY, z);
    stopLineGroup.rotation.z = upAngle;

    const stopLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, width - 0.6),
      this.whiteLineMat,
    );
    stopLine.rotation.x = -Math.PI / 2;
    stopLine.position.y = 0.015;
    stopLineGroup.add(stopLine);

    for (let dx = -1.4; dx >= -5.2; dx -= 1.8) {
      const dash = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.14),
        this.whiteLineMat,
      );
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(dx, 0.014, 0);
      stopLineGroup.add(dash);
    }
    this.group.add(stopLineGroup);

    // STOP sign right beside the uphill stop line (facing West -X toward driver)
    const stopSignPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 2.1, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }),
    );
    stopSignPost.position.set(stopLineX, stopY + 1.05, z + width / 2 + 0.15);
    this.group.add(stopSignPost);

    const stopCanvas = document.createElement('canvas');
    stopCanvas.width = 128;
    stopCanvas.height = 128;
    const sCtx = stopCanvas.getContext('2d')!;
    sCtx.fillStyle = '#dc2626';
    sCtx.beginPath();
    sCtx.arc(64, 64, 58, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.strokeStyle = '#ffffff';
    sCtx.lineWidth = 8;
    sCtx.stroke();
    sCtx.fillStyle = '#ffffff';
    sCtx.font = 'bold 34px sans-serif';
    sCtx.textAlign = 'center';
    sCtx.textBaseline = 'middle';
    sCtx.fillText('STOP', 64, 66);
    const stopTex = new THREE.CanvasTexture(stopCanvas);
    stopTex.colorSpace = THREE.SRGBColorSpace;

    const stopSignBacking = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.04, 24),
      new THREE.MeshStandardMaterial({ color: 0xdc2626 }),
    );
    stopSignBacking.rotation.z = Math.PI / 2;
    stopSignBacking.position.set(stopLineX, stopY + 2.05, z + width / 2 + 0.15);
    this.group.add(stopSignBacking);

    const stopSignFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 24),
      new THREE.MeshBasicMaterial({ map: stopTex }),
    );
    stopSignFace.rotation.y = -Math.PI / 2;
    stopSignFace.position.set(stopLineX - 0.025, stopY + 2.05, z + width / 2 + 0.15);
    this.group.add(stopSignFace);

    // Side safety curbs and guardrails
    for (const side of [-1, 1]) {
      const curbZ = z + side * (width / 2 - 0.12);
      this.addStaticDeck(
        physics,
        { x: flatLenX, y: 0.2, z: 0.24 },
        { x: (crestStartX + crestEndX) / 2, y: height + 0.08, z: curbZ },
        { x: 0, y: 0, z: 0 },
        safetyCurbMat,
      );

      const railMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.5,
      });
      const upRail = new THREE.Mesh(
        new THREE.BoxGeometry(upHyp, 0.1, 0.1),
        railMat,
      );
      upRail.position.set((startX + crestStartX) / 2, height / 2 + 0.45, curbZ);
      upRail.rotation.z = upAngle;
      this.group.add(upRail);

      const downRail = new THREE.Mesh(
        new THREE.BoxGeometry(downHyp, 0.1, 0.1),
        railMat,
      );
      downRail.position.set((crestEndX + endX) / 2, height / 2 + 0.45, curbZ);
      downRail.rotation.z = -downAngle;
      this.group.add(downRail);
    }
  }

  private addStaticDeck(
    physics: VehiclePhysics,
    size: { x: number; y: number; z: number },
    pos: { x: number; y: number; z: number },
    rot: { x: number; y: number; z: number },
    mat: THREE.Material,
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      mat,
    );
    mesh.position.set(pos.x, pos.y, pos.z);
    mesh.rotation.set(rot.x, rot.y, rot.z);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);

    physics.addStaticBox(
      { x: size.x / 2, y: size.y / 2, z: size.z / 2 },
      pos,
      rot,
    );
  }

  private buildWheelTrackAndZCorridor(): void {
    // Painted red warning edges along simplified Bài 4 Z-corridor
    this.addLineRect(41.5, 13.0, 29.0, 0.14, this.redLineMat, 0.015);
    this.addLineRect(41.5, 18.2, 28.0, 0.14, this.redLineMat, 0.015);
    this.addLineRect(21.5, 22.0, 0.14, 13.0, this.redLineMat, 0.015);
    this.addLineRect(27.5, 25.0, 0.14, 16.0, this.redLineMat, 0.015);
    this.addLineRect(14.5, 28.0, 14.0, 0.14, this.redLineMat, 0.015);
    this.addLineRect(17.5, 33.8, 20.0, 0.14, this.redLineMat, 0.015);

    // Parallel "Vệt bánh xe" yellow guide strips on upper leg (Z = +15.6, X = 31..48)
    const railLen = WHEEL_TRACK_X_RANGE.max - WHEEL_TRACK_X_RANGE.min;
    const railCenterX = (WHEEL_TRACK_X_RANGE.max + WHEEL_TRACK_X_RANGE.min) / 2;
    const halfTrack = 0.78;
    for (const side of [-1, 1]) {
      this.addLineRect(
        railCenterX,
        WHEEL_TRACK_Z + side * halfTrack,
        railLen,
        0.34,
        this.yellowLineMat,
        0.016,
      );
      this.addLineRect(
        railCenterX,
        WHEEL_TRACK_Z + side * (halfTrack - 0.24),
        railLen,
        0.08,
        this.redLineMat,
        0.017,
      );
    }
  }

  private buildIntersectionAndCrosswalks(): void {
    const half = INTERSECTION_CENTER.halfSize;

    // 4 Crosswalks framing the center intersection
    const stripeOffsets = [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6];
    for (const offset of stripeOffsets) {
      this.addLineRect(offset, -half + 1.2, 0.52, 2.4, this.whiteLineMat, 0.015);
      this.addLineRect(offset, half - 1.2, 0.52, 2.4, this.whiteLineMat, 0.015);
      this.addLineRect(-half + 1.2, offset, 2.4, 0.52, this.whiteLineMat, 0.015);
      this.addLineRect(half - 1.2, offset, 2.4, 0.52, this.whiteLineMat, 0.015);
    }

    // Center lane dividers on 4 arms
    this.addLineRect(0, -23.0, 0.12, 28.0, this.yellowLineMat, 0.014);
    this.addLineRect(0, 23.0, 0.12, 28.0, this.yellowLineMat, 0.014);
    this.addLineRect(31.5, 0, 48.0, 0.12, this.yellowLineMat, 0.014);
    this.addLineRect(-31.5, 0, 48.0, 0.12, this.yellowLineMat, 0.014);

    // Red stop lines before intersection crosswalks
    this.addLineRect(-2.8, -half - 0.6, 5.2, 0.24, this.redLineMat, 0.015); // North arm SB
    this.addLineRect(2.8, half + 0.6, 5.2, 0.24, this.redLineMat, 0.015); // South arm NB
    this.addLineRect(half + 0.6, -2.8, 0.24, 5.2, this.redLineMat, 0.015); // East arm WB

    // Station 2: Pedestrian crosswalk on Bottom Straight (X = -6.0, Z = +44)
    for (let dz = -3.4; dz <= 3.4; dz += 1.1) {
      this.addLineRect(-6.0, 44.0 + dz, 2.8, 0.48, this.whiteLineMat, 0.015);
    }
    this.addLineRect(-8.8, 44.0, 0.26, 7.6, this.redLineMat, 0.015);
  }

  private buildTrafficLights(): void {
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.6,
      roughness: 0.4,
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.5,
    });

    for (const spec of TRAFFIC_LIGHTS) {
      const root = new THREE.Group();
      root.position.set(spec.x, 0, spec.z);
      root.rotation.y = spec.rotY;

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.12, 4.4, 12),
        poleMat,
      );
      pole.position.y = 2.2;
      pole.castShadow = true;
      root.add(pole);

      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.12, 0.12),
        poleMat,
      );
      arm.position.set(0.95, 4.25, 0);
      root.add(arm);

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 1.15, 0.34),
        housingMat,
      );
      box.position.set(1.75, 3.85, 0);
      root.add(box);

      const redMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
      const amberMat = new THREE.MeshBasicMaterial({ color: 0x451a03 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x052e16 });

      const addLens = (yOff: number, mat: THREE.MeshBasicMaterial) => {
        for (const zDir of [-1, 1]) {
          const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), mat);
          lens.position.set(1.75, 3.85 + yOff, zDir * 0.175);
          if (zDir < 0) lens.rotation.y = Math.PI;
          root.add(lens);
        }
      };

      addLens(0.32, redMat);
      addLens(0.0, amberMat);
      addLens(-0.32, greenMat);

      this.trafficLights.push({ axis: spec.axis, redMat, amberMat, greenMat });
      this.group.add(root);
    }
  }

  private buildParkingBays(): void {
    // 7a: Ô Ghép dọc (X = -37.75, Z = -11.6, open South toward Z = -6.8)
    const vb = PARKING_BAYS.vertical;
    this.addLineRect(vb.x - vb.w / 2, vb.z, 0.14, vb.l, this.yellowLineMat, 0.015);
    this.addLineRect(vb.x + vb.w / 2, vb.z, 0.14, vb.l, this.yellowLineMat, 0.015);
    this.addLineRect(vb.x, vb.z - vb.l / 2, vb.w, 0.14, this.yellowLineMat, 0.015);
    this.addLineRect(vb.x, vb.z, 0.08, vb.l - 0.6, this.whiteLineMat, 0.014);

    // 7b: Ô Ghép ngang (X = -31.5, Z = -36.2, open North toward Z = -39.8)
    const pb = PARKING_BAYS.parallel;
    this.addLineRect(pb.x - pb.w / 2, pb.z, 0.14, pb.l, this.yellowLineMat, 0.015);
    this.addLineRect(pb.x + pb.w / 2, pb.z, 0.14, pb.l, this.yellowLineMat, 0.015);
    this.addLineRect(pb.x, pb.z + pb.l / 2, pb.w, 0.14, this.yellowLineMat, 0.015);
    this.addLineRect(pb.x, pb.z, pb.w - 0.6, 0.08, this.whiteLineMat, 0.014);
  }

  private buildRailwayCrossing(): void {
    // Station 8 on East straight (X = +60.5, Z = -22.0, car heading North -Z)
    const { x, z, width, stopLineZ } = RAILWAY_SPEC;
    const sleeperMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.9,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.25,
    });

    for (let dx = -width / 2 + 0.3; dx <= width / 2 - 0.3; dx += 0.65) {
      const sleeper = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.03, 1.8),
        sleeperMat,
      );
      sleeper.position.set(x + dx, 0.015, z);
      this.group.add(sleeper);
    }

    for (const dz of [-0.55, 0.55]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(width + 1.5, 0.04, 0.1),
        railMat,
      );
      rail.position.set(x, 0.024, z + dz);
      this.group.add(rail);
    }

    // Red stop line south of tracks (car drives North -Z)
    this.addLineRect(x, stopLineZ, width - 0.6, 0.26, this.redLineMat, 0.015);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 3.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }),
    );
    post.position.set(x + width / 2 + 0.5, 1.55, z + 1.5);
    this.group.add(post);

    for (const side of [-1, 1]) {
      const lampMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.14, 14), lampMat);
      lamp.position.set(x + width / 2 + 0.5 + side * 0.22, 2.75, z + 1.62);
      this.railwayLampMats.push(lampMat);
      this.group.add(lamp);
    }
  }

  private buildAdminArea(physics: VehiclePhysics): void {
    // Red-roofed Admin buildings & parked training cars on Bottom-Left inner pad
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.8,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.65,
    });

    const bldg = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 5.2), wallMat);
    bldg.position.set(-40.0, 1.6, 32.0);
    bldg.castShadow = true;
    bldg.receiveShadow = true;
    this.group.add(bldg);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(18.8, 0.6, 5.8), roofMat);
    roof.position.set(-40.0, 3.5, 32.0);
    roof.castShadow = true;
    this.group.add(roof);

    physics.addStaticBox(
      { x: 9.2, y: 1.8, z: 2.8 },
      { x: -40.0, y: 1.8, z: 32.0 },
    );

    // Decorative parked red training cars along X = -26..-14, Z = 32
    const carMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      metalness: 0.35,
      roughness: 0.4,
    });
    for (let cx = -26; cx <= -14; cx += 3.0) {
      const propCar = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 1.1, 4.0),
        carMat,
      );
      propCar.position.set(cx, 0.55, 32.0);
      propCar.castShadow = true;
      this.group.add(propCar);
      physics.addStaticBox(
        { x: 0.9, y: 0.6, z: 2.05 },
        { x: cx, y: 0.6, z: 32.0 },
      );
    }
  }

  private buildGantriesAndRoadMarkings(): void {
    // 1. XUẤT PHÁT gantry at (X = -30, Z = +44) & Start Line
    this.addGantry(-30.0, 44.0, 8.2, 'XUẤT PHÁT', '#16a34a');
    this.addLineRect(-30.0, 44.0, 0.28, 7.6, this.whiteLineMat, 0.015);

    // 10. KẾT THÚC gantry at (X = -42, Z = +44) & Finish Line
    this.addGantry(-42.0, 44.0, 8.2, 'KẾT THÚC', '#dc2626');
    this.addLineRect(-42.0, 44.0, 0.28, 7.6, this.whiteLineMat, 0.015);

    // Station 9: Acceleration zone start & end red lines on Top straight (Z = -44)
    this.addLineRect(ACCEL_ZONE_SPEC.startX, ACCEL_ZONE_SPEC.z, 0.24, 7.2, this.redLineMat, 0.015);
    this.addLineRect(ACCEL_ZONE_SPEC.endX, ACCEL_ZONE_SPEC.z, 0.24, 7.2, this.redLineMat, 0.015);

    // Straight lane arrows (0 = North -Z, PI/2 = West -X, PI = South +Z, -PI/2 = East +X)
    const arrows: Array<[number, number, number]> = [
      [-18.0, 44.0, -Math.PI / 2], // Start -> Pedestrian (+X)
      [41.0, 44.0, -Math.PI / 2], // After hill -> BR corner (+X)
      [60.5, 34.0, 0], // East straight -> Bài 4 (-Z)
      [51.0, 15.6, Math.PI / 2], // Bài 4 Vệt bánh xe entry (-X)
      [24.5, 22.0, Math.PI], // Bài 4 middle vertical (+Z)
      [14.5, 30.9, Math.PI / 2], // Bài 4 exit (-X)
      [2.8, 20.0, 0], // South arm -> Ngã tư (-Z)
      [2.8, 11.5, 0], // Ngã tư pass 1 straight (-Z)
      [2.8, -22.0, 0], // North arm NB -> Bài 6 (-Z)
      [11.0, -42.2, -Math.PI / 2], // Top straight -> Bài 6 (+X)
      [26.0, -2.8, Math.PI / 2], // East arm upper -> Ngã tư (-X)
      [11.5, -2.8, Math.PI / 2], // Ngã tư pass 2 straight (-X)
      [-18.0, -2.8, Math.PI / 2], // West arm -> 7a Ghép dọc (-X)
      [-47.0, -2.8, Math.PI / 2], // West arm after 7a (-X)
      [-58.5, -22.0, 0], // West straight inner lane NB -> 7b (-Z)
      [-18.0, -42.2, -Math.PI / 2], // From 7b -> Ngã 3 (+X)
      [-2.8, -23.0, Math.PI], // North arm SB -> Ngã tư (+Z)
      [26.0, 2.8, -Math.PI / 2], // East arm lower -> Bài 8 (+X)
      [46.0, 2.8, -Math.PI / 2], // East arm lower -> East straight (+X)
      [60.5, -8.0, 0], // East straight -> Railway (-Z)
      [60.5, -33.0, 0], // East straight past Railway (-Z)
      [32.0, -45.2, Math.PI / 2], // Top straight -> 9 Accel (-X)
      [6.0, -45.5, Math.PI / 2], // Top straight WB past Ngã 3 (-X)
      [-20.0, -45.5, Math.PI / 2], // Top straight WB past 7b (-X)
      [-45.0, -45.5, Math.PI / 2], // Top straight WB -> TL corner (-X)
      [-62.5, -22.0, Math.PI], // West straight outer lane SB -> Finish (+Z)
      [-62.5, 16.0, Math.PI], // West straight SB -> BL corner (+Z)
    ];
    for (const [ax, az, rot] of arrows) {
      this.addPaintedArrow(ax, az, rot);
    }

    // Curved 90-degree turn arrows right before every junction & corner
    const curvedArrows: Array<[number, number, number, 'left' | 'right']> = [
      [59.5, 44.0, -Math.PI / 2, 'left'], // BR corner -> East straight (-Z)
      [60.5, 16.4, 0, 'left'], // East straight -> Bài 4 (-X)
      [25.5, 15.6, Math.PI / 2, 'left'], // Bài 4 upper-left -> middle leg (+Z)
      [24.5, 30.0, Math.PI, 'right'], // Bài 4 bottom corner -> exit leg (-X)
      [4.2, 30.9, Math.PI / 2, 'right'], // Bài 4 exit -> South arm (-Z)
      [2.8, -41.4, 0, 'right'], // North arm top -> Bài 6 approach (+X)
      [17.2, -42.2, -Math.PI / 2, 'right'], // Top straight -> Bài 6 entry (+Z)
      [16.0, -3.6, Math.PI, 'right'], // Bài 6 B1 exit -> East arm (-X)
      [36.0, -3.6, Math.PI, 'right'], // Bài 6 C exit -> East arm (-X)
      [-58.0, -2.8, Math.PI / 2, 'right'], // West arm end -> West straight (-Z)
      [-58.5, -41.4, 0, 'right'], // TL corner -> Top straight (+X to 7b)
      [-3.6, -42.2, -Math.PI / 2, 'right'], // Ngã 3 after 7b -> North arm (+Z)
      [-2.8, -11.6, Math.PI, 'left'], // Ngã tư pass 3 stop -> East arm (+X)
      [59.5, 2.8, -Math.PI / 2, 'left'], // East arm end -> Railway straight (-Z)
      [60.5, -43.2, 0, 'left'], // TR corner -> Top straight (-X to 9 Accel)
      [-61.8, -45.5, Math.PI / 2, 'left'], // TL corner -> West straight (+Z to Finish)
      [-62.5, 43.2, Math.PI, 'left'], // BL corner -> Finish straight (+X)
    ];
    for (const [cx, cz, rot, dir] of curvedArrows) {
      this.addCurvedTurnArrow(cx, cz, rot, dir);
    }

    // Stenciled asphalt station labels at key approach points
    const floorLabels: Array<[number, number, number, string, string]> = [
      [60.5, 25.0, 0, 'BÀI 4', '#facc15'],
      [2.8, 15.8, 0, 'NGÃ TƯ', '#f8fafc'],
      [18.0, -37.2, Math.PI, 'BÀI 6', '#facc15'],
      [-37.75, -7.4, 0, '7A DỌC', '#38bdf8'],
      [-31.5, -39.2, Math.PI, '7B NGANG', '#38bdf8'],
      [-2.8, -15.4, Math.PI, 'RẼ TRÁI', '#facc15'],
      [60.5, -13.0, 0, 'ĐƯỜNG SẮT', '#f87171'],
      [52.0, -44.2, Math.PI / 2, 'TĂNG TỐC', '#f87171'],
      [-62.5, 36.2, Math.PI, 'VỀ ĐÍCH', '#4ade80'],
    ];
    for (const [lx, lz, rot, text, color] of floorLabels) {
      this.addFloorLabel(lx, lz, rot, text, color);
    }
  }

  private addGantry(
    x: number,
    z: number,
    spanZ: number,
    text: string,
    bannerColor: string,
  ): void {
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.4,
      roughness: 0.4,
    });
    for (const dz of [-spanZ / 2, spanZ / 2]) {
      const p = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.14, 4.6, 10),
        pillarMat,
      );
      p.position.set(x, 2.3, z + dz);
      p.castShadow = true;
      this.group.add(p);
    }

    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, spanZ + 0.4),
      pillarMat,
    );
    beam.position.set(x, 4.55, z);
    this.group.add(beam);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bannerColor;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.95, 4.2),
      new THREE.MeshBasicMaterial({ map: tex }),
    );
    sign.position.set(x, 4.2, z);
    this.group.add(sign);
  }

  private addPaintedArrow(x: number, z: number, rotY: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0.015, z);
    g.rotation.y = rotY;

    const shaft = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 2.0),
      this.whiteLineMat,
    );
    shaft.rotation.x = -Math.PI / 2;
    g.add(shaft);

    const triShape = new THREE.Shape();
    triShape.moveTo(-0.55, 0);
    triShape.lineTo(0.55, 0);
    triShape.lineTo(0, 0.95);
    triShape.closePath();
    const headGeo = new THREE.ShapeGeometry(triShape);
    headGeo.rotateX(-Math.PI / 2);
    const head = new THREE.Mesh(headGeo, this.whiteLineMat);
    head.position.set(0, 0, -0.95);
    g.add(head);

    this.group.add(g);
  }

  private addCurvedTurnArrow(
    x: number,
    z: number,
    rotY: number,
    turnDir: 'left' | 'right',
  ): void {
    const hw = 0.2;
    const radius = 1.05;
    const cy = -0.3;
    const headCenterY = cy + radius; // 0.75
    const rInner = radius - hw;
    const rOuter = radius + hw;
    const neckEnd = 1.55;
    const tipX = 2.65;
    const wingHalf = 0.62;
    const arcSegs = 8;

    const rightPts: Array<[number, number]> = [
      [-hw, -1.65],
      [hw, -1.65],
      [hw, cy],
    ];
    for (let i = 1; i <= arcSegs; i++) {
      const a = Math.PI - (i / arcSegs) * (Math.PI / 2);
      rightPts.push([radius + rInner * Math.cos(a), cy + rInner * Math.sin(a)]);
    }
    rightPts.push(
      [neckEnd, headCenterY - hw],
      [neckEnd, headCenterY - wingHalf],
      [tipX, headCenterY],
      [neckEnd, headCenterY + wingHalf],
      [neckEnd, headCenterY + hw],
    );
    for (let i = 0; i <= arcSegs; i++) {
      const a = Math.PI / 2 + (i / arcSegs) * (Math.PI / 2);
      rightPts.push([radius + rOuter * Math.cos(a), cy + rOuter * Math.sin(a)]);
    }

    const pts =
      turnDir === 'right'
        ? rightPts
        : rightPts.map(([px, py]): [number, number] => [-px, py]).reverse();

    const shape = new THREE.Shape();
    pts.forEach(([px, py], idx) => {
      if (idx === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    });
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);

    const mesh = new THREE.Mesh(geo, this.whiteLineMat);
    mesh.position.set(x, 0.017, z);
    mesh.rotation.y = rotY;
    this.group.add(mesh);
  }

  private addFloorLabel(
    x: number,
    z: number,
    rotY: number,
    text: string,
    color: string,
  ): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, 512, 160);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(16, 16, 480, 128, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 84);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const label = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.2), mat);
    label.rotation.x = -Math.PI / 2;

    const grp = new THREE.Group();
    grp.position.set(x, 0.016, z);
    grp.rotation.y = rotY;
    grp.add(label);
    this.group.add(grp);
  }

  private buildRoadSigns(): void {
    const signs: Array<{
      x: number;
      z: number;
      rotY: number;
      shape: 'circle' | 'triangle' | 'rect';
      bg: string;
      fg: string;
      text: string;
    }> = [
      // Pedestrian warning (bottom straight)
      { x: -8.8, z: 48.5, rotY: -Math.PI / 2, shape: 'triangle', bg: '#facc15', fg: '#0f172a', text: 'ĐI BỘ' },
      // Hill climb warning
      { x: 7.0, z: 48.5, rotY: -Math.PI / 2, shape: 'triangle', bg: '#facc15', fg: '#0f172a', text: '10%' },
      // Railway STOP sign (East straight, facing South +Z)
      { x: 65.2, z: -18.2, rotY: 0, shape: 'circle', bg: '#dc2626', fg: '#ffffff', text: 'STOP' },
      // Speed 20 signs on Top acceleration straight (facing East +X)
      { x: ACCEL_ZONE_SPEC.startX, z: -48.5, rotY: Math.PI / 2, shape: 'circle', bg: '#ffffff', fg: '#0f172a', text: '20' },
      { x: ACCEL_ZONE_SPEC.endX, z: -48.5, rotY: Math.PI / 2, shape: 'circle', bg: '#ffffff', fg: '#0f172a', text: '20' },
      // Parking signs (7a & 7b)
      { x: -34.2, z: -6.8, rotY: Math.PI / 2, shape: 'rect', bg: '#1d4ed8', fg: '#ffffff', text: 'P' },
      { x: -41.5, z: -39.5, rotY: -Math.PI / 2, shape: 'rect', bg: '#1d4ed8', fg: '#ffffff', text: 'P' },
    ];

    const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });

    for (const s of signs) {
      const grp = new THREE.Group();
      grp.position.set(s.x, 0, s.z);
      grp.rotation.y = s.rotY;

      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 2.5, 8),
        postMat,
      );
      post.position.y = 1.25;
      grp.add(post);

      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, 128, 128);
      if (s.shape === 'circle') {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(64, 64, 54, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.shape === 'triangle') {
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 12;
        ctx.strokeRect(8, 8, 112, 112);
      }
      ctx.fillStyle = s.fg;
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.text, 64, 66);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.72, 0.05),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      board.position.y = 2.45;
      grp.add(board);
      this.group.add(grp);
    }
  }

  private buildSurroundingTrees(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033 });
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x2f6f3e,
      roughness: 0.85,
    });

    const treeCoords: Array<[number, number]> = [];
    for (let x = -74; x <= 74; x += 18) {
      treeCoords.push([x, -56], [x, 56]);
    }
    for (let z = -44; z <= 44; z += 18) {
      treeCoords.push([-74, z], [74, z]);
    }

    for (const [tx, tz] of treeCoords) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.3, 2.2, 8),
        trunkMat,
      );
      trunk.position.set(tx, 1.1, tz);
      trunk.castShadow = true;
      this.group.add(trunk);

      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(1.75, 4.2, 8),
        leafMat,
      );
      crown.position.set(tx, 3.8, tz);
      crown.castShadow = true;
      this.group.add(crown);
    }
  }

  private addLineRect(
    x: number,
    z: number,
    w: number,
    l: number,
    mat: THREE.Material,
    y = 0.012,
  ): void {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    this.group.add(m);
  }

  update(dt: number): TrackSignalState {
    this.elapsedTime += dt;
    const cycle = this.elapsedTime % 30;

    let nsPhase: 'green' | 'amber' | 'red';
    let ewPhase: 'green' | 'amber' | 'red';

    if (cycle < 12) {
      nsPhase = 'green';
      ewPhase = 'red';
    } else if (cycle < 15) {
      nsPhase = 'amber';
      ewPhase = 'red';
    } else if (cycle < 27) {
      nsPhase = 'red';
      ewPhase = 'green';
    } else {
      nsPhase = 'red';
      ewPhase = 'amber';
    }

    for (const tl of this.trafficLights) {
      const phase = tl.axis === 'ns' ? nsPhase : ewPhase;
      tl.redMat.color.setHex(phase === 'red' ? 0xef4444 : 0x450a0a);
      tl.amberMat.color.setHex(phase === 'amber' ? 0xf59e0b : 0x451a03);
      tl.greenMat.color.setHex(phase === 'green' ? 0x22c55e : 0x052e16);
    }

    const railStep = Math.floor(this.elapsedTime / 0.45) % 2;
    if (this.railwayLampMats.length === 2) {
      this.railwayLampMats[0].color.setHex(railStep === 0 ? 0xef4444 : 0x450a0a);
      this.railwayLampMats[1].color.setHex(railStep === 1 ? 0xef4444 : 0x450a0a);
    }

    return { nsPhase, ewPhase };
  }
}
