import * as THREE from 'three';
import {
  GREEN_ISLANDS,
  HILL_RAMP_SPEC,
  INTERSECTION_CENTER,
  MAP_HEIGHT,
  MAP_WIDTH,
  PARKING_BAYS,
  RAILWAY_SPEC,
  RIGHT_ANGLE_B1_CORRIDOR,
  S_CURVE_B1_POINTS,
  S_CURVE_C_POINTS,
  TRAFFIC_LIGHTS,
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
 * Procedural 3D Vietnamese "Sa hình" driving test course scaled directly
 * from the standard BGTVT circuit diagram (144m x 108m).
 */
export class SaHinhTrack {
  readonly group = new THREE.Group();
  private readonly trafficLights: TrafficLightVisual[] = [];
  private readonly railwayLampMats: THREE.MeshBasicMaterial[] = [];
  private elapsedTime = 0;

  // Shared materials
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
    this.buildWheelTrackAndRightAngle();
    this.buildIntersectionAndCrosswalks();
    this.buildTrafficLights();
    this.buildParkingBays();
    this.buildRailwayCrossing();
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

    // Subtle cross-hatch reminiscent of the diagram's green grass islands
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
    // Outer countryside lawn
    const outerLawn = new THREE.Mesh(
      new THREE.PlaneGeometry(360, 320),
      new THREE.MeshStandardMaterial({ color: 0x3b5932, roughness: 0.95 }),
    );
    outerLawn.rotation.x = -Math.PI / 2;
    outerLawn.position.y = -0.02;
    outerLawn.receiveShadow = true;
    this.group.add(outerLawn);

    // Main asphalt test ground (144m x 108m + outer shoulder)
    const yardW = MAP_WIDTH + 6;
    const yardH = MAP_HEIGHT + 6;
    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(yardW, yardH),
      this.asphaltMat,
    );
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.receiveShadow = true;
    this.group.add(asphalt);

    // Outer perimeter border lines (yellow/white outer edge)
    const halfW = MAP_WIDTH / 2 - 2.0;
    const halfH = MAP_HEIGHT / 2 - 2.0;
    this.addLineRect(0, -halfH, halfW * 2, 0.18, this.yellowLineMat);
    this.addLineRect(0, halfH, halfW * 2, 0.18, this.yellowLineMat);
    this.addLineRect(-halfW, 0, 0.18, halfH * 2, this.yellowLineMat);
    this.addLineRect(halfW, 0, 0.18, halfH * 2, this.yellowLineMat);

    // Low perimeter safety wall outside the outer road (X = ±71, Z = ±53)
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.8,
    });
    const walls: Array<[number, number, number, number]> = [
      [0, -53.5, MAP_WIDTH + 2, 0.8],
      [0, 53.5, MAP_WIDTH + 2, 0.8],
      [-71.5, 0, 0.8, MAP_HEIGHT + 2],
      [71.5, 0, 0.8, MAP_HEIGHT + 2],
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

  private createRoundedRectShape(w: number, l: number, radius: number): THREE.Shape {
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

      // Outer concrete rounded curb frame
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

      // Inner rounded grass cap slightly higher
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

      // Tall invisible rounded-box physics collider so wheels/bumper never climb onto grass
      physics.addStaticRoundedBox(
        {
          x: Math.max(0.2, isl.w / 2 - 0.06),
          y: 0.45,
          z: Math.max(0.2, isl.l / 2 - 0.06),
        },
        r,
        { x: isl.x, y: 0.45, z: isl.z },
      );
    }

    // Triangular median island at bottom center (X = -0.3, Z = +39.2) leaving clear right turn lane
    const triShape = new THREE.Shape();
    triShape.moveTo(-2.1, 0);
    triShape.lineTo(2.1, 0);
    triShape.lineTo(0, 3.6);
    triShape.closePath();

    const triGeo = new THREE.ExtrudeGeometry(triShape, {
      depth: 0.14,
      bevelEnabled: false,
    });
    triGeo.rotateX(-Math.PI / 2);
    const triMesh = new THREE.Mesh(triGeo, this.grassMat);
    triMesh.position.set(-0.3, 0.0, 40.3);
    triMesh.receiveShadow = true;
    this.group.add(triMesh);

    physics.addStaticBox(
      { x: 1.0, y: 0.45, z: 1.0 },
      { x: -0.3, y: 0.45, z: 39.0 },
    );
  }

  private buildSCurveQuadrant(physics: VehiclePhysics): void {
    // Lower-left grass lawn base (X: -58.5..-6.0, Z: +5.5..+40.0) with rounded corners
    const blockX = -32.25;
    const blockZ = 22.75;
    const blockW = 52.5;
    const blockL = 34.5;

    const lawnGeo = new THREE.ShapeGeometry(
      this.createRoundedRectShape(blockW, blockL, 2.0),
      10,
    );
    lawnGeo.rotateX(-Math.PI / 2);
    const lawnMesh = new THREE.Mesh(lawnGeo, this.grassMat);
    lawnMesh.position.set(blockX, 0.008, blockZ);
    lawnMesh.receiveShadow = true;
    this.group.add(lawnMesh);

    // Outer perimeter red lines around the S-curve block
    this.addLineRect(blockX, 5.5, blockW - 3.6, 0.18, this.redLineMat, 0.015);
    this.addLineRect(blockX, 40.0, blockW - 3.6, 0.18, this.redLineMat, 0.015);
    this.addLineRect(-58.5, blockZ, 0.18, blockL - 3.6, this.redLineMat, 0.015);
    this.addLineRect(-6.0, blockZ, 0.18, blockL - 3.6, this.redLineMat, 0.015);

    // Non-climbable outer static curbs on East and West walls of S-curve block
    physics.addStaticBox(
      { x: 0.25, y: 0.45, z: blockL / 2 - 1.8 },
      { x: -6.3, y: 0.45, z: blockZ },
    );
    physics.addStaticBox(
      { x: 0.25, y: 0.45, z: blockL / 2 - 1.8 },
      { x: -58.2, y: 0.45, z: blockZ },
    );

    // Build smooth asphalt ribbons & curb segments for B1/B2 and Hạng C S-curves
    this.buildCurvedLane(S_CURVE_B1_POINTS, 4.4, physics);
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
      // Right normal in XZ plane: (-tangent.z, 0, tangent.x)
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

    // Visual red edge strips & low curb blocks along both sides of the curve
    for (let i = 0; i < steps; i++) {
      this.addSegmentBar(leftPts[i], leftPts[i + 1], 0.18, 0.02, this.redLineMat);
      this.addSegmentBar(rightPts[i], rightPts[i + 1], 0.18, 0.02, this.redLineMat);

      // Place curb collider boxes slightly outside the painted red lines (every 2 segments)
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
      { x: 0.14, y: 0.45, z: len / 2 },
      { x: cx, y: 0.45, z: cz },
      { x: 0, y: yaw, z: 0 },
    );
  }

  private buildHillRamp(physics: VehiclePhysics): void {
    // Station 3: Dốc cầu along top straight (Z = -45), car drives East -> West (-X)
    const { z, width, startX, crestStartX, crestEndX, endX, height, stopLineX } =
      HILL_RAMP_SPEC;

    const upLenX = Math.abs(startX - crestStartX);
    const flatLenX = Math.abs(crestStartX - crestEndX);
    const downLenX = Math.abs(crestEndX - endX);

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

    // Approach ramp (rises from East startX toward West crestStartX -> +Z rotation)
    this.addStaticDeck(
      physics,
      { x: upHyp, y: 0.28, z: width },
      { x: (startX + crestStartX) / 2, y: height / 2 - 0.14, z },
      { x: 0, y: 0, z: -upAngle },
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

    // Exit ramp (descends from West crestEndX down to endX)
    this.addStaticDeck(
      physics,
      { x: downHyp, y: 0.28, z: width },
      { x: (crestEndX + endX) / 2, y: height / 2 - 0.14, z },
      { x: 0, y: 0, z: downAngle },
      rampDeckMat,
    );

    // White horizontal stop line ("vạch dừng ngang dốc") painted flush on the uphill incline
    const slopeT = (startX - stopLineX) / upLenX;
    const stopY = slopeT * height;
    const stopLineGroup = new THREE.Group();
    stopLineGroup.position.set(stopLineX, stopY, z);
    stopLineGroup.rotation.z = -upAngle;

    const stopLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, width - 0.6),
      this.whiteLineMat,
    );
    stopLine.rotation.x = -Math.PI / 2;
    stopLine.position.y = 0.015;
    stopLineGroup.add(stopLine);

    // Subtle dashed center line leading up the incline to the stop line
    for (let dx = 1.2; dx <= 5.2; dx += 1.8) {
      const dash = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.14),
        this.whiteLineMat,
      );
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(dx, 0.014, 0);
      stopLineGroup.add(dash);
    }
    this.group.add(stopLineGroup);

    // STOP sign pole right beside the uphill stop line (like official VN Dốc cầu)
    const stopPostMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
    const stopSignPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 2.1, 8),
      stopPostMat,
    );
    stopSignPost.position.set(stopLineX, stopY + 1.05, z - width / 2 - 0.15);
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
    stopSignBacking.position.set(stopLineX, stopY + 2.05, z - width / 2 - 0.15);
    this.group.add(stopSignBacking);

    const stopSignFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 24),
      new THREE.MeshBasicMaterial({ map: stopTex }),
    );
    stopSignFace.rotation.y = Math.PI / 2;
    stopSignFace.position.set(stopLineX + 0.025, stopY + 2.05, z - width / 2 - 0.15);
    this.group.add(stopSignFace);

    // Yellow safety curbs along top deck edges & red/white side guardrails along ramp
    for (const side of [-1, 1]) {
      const curbZ = z + side * (width / 2 - 0.12);
      this.addStaticDeck(
        physics,
        { x: flatLenX, y: 0.2, z: 0.24 },
        {
          x: (crestStartX + crestEndX) / 2,
          y: height + 0.08,
          z: curbZ,
        },
        { x: 0, y: 0, z: 0 },
        safetyCurbMat,
      );

      // Sloped side rail along uphill and downhill flanks
      const railMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.5,
      });
      const upRail = new THREE.Mesh(
        new THREE.BoxGeometry(upHyp, 0.1, 0.1),
        railMat,
      );
      upRail.position.set((startX + crestStartX) / 2, height / 2 + 0.45, curbZ);
      upRail.rotation.z = -upAngle;
      this.group.add(upRail);

      const downRail = new THREE.Mesh(
        new THREE.BoxGeometry(downHyp, 0.1, 0.1),
        railMat,
      );
      downRail.position.set((crestEndX + endX) / 2, height / 2 + 0.45, curbZ);
      downRail.rotation.z = downAngle;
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

  private buildWheelTrackAndRightAngle(): void {
    // Draw painted boundary lines for Station 4 B1/B2 corridor
    for (const seg of RIGHT_ANGLE_B1_CORRIDOR) {
      const isHoriz = Math.abs(seg.x2 - seg.x1) >= Math.abs(seg.z2 - seg.z1);
      const cx = (seg.x1 + seg.x2) / 2;
      const cz = (seg.z1 + seg.z2) / 2;
      const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
      if (isHoriz) {
        this.addLineRect(cx, cz - seg.width / 2, len, 0.14, this.redLineMat, 0.015);
        this.addLineRect(cx, cz + seg.width / 2, len, 0.14, this.redLineMat, 0.015);
      } else {
        this.addLineRect(cx - seg.width / 2, cz, 0.14, len, this.redLineMat, 0.015);
        this.addLineRect(cx + seg.width / 2, cz, 0.14, len, this.redLineMat, 0.015);
      }
    }

    // Parallel "Vệt bánh xe" wheel-track guide strips (1.56m track spacing)
    // Placed on the B1/B2 horizontal entry (Z = -32, X = -53..-37)
    const wheelTrackCenterZ = -32.0;
    const halfTrack = 0.78;
    const railLen = 16.0;
    const railCenterX = -45.0;

    // Outer yellow/red guide box + twin wheel-track pressure strips
    for (const side of [-1, 1]) {
      // Sensor rail where right-side wheels (or both sides) align cleanly
      this.addLineRect(
        railCenterX,
        wheelTrackCenterZ + side * halfTrack,
        railLen,
        0.34,
        this.yellowLineMat,
        0.016,
      );
      // Inner red warning edge inside wheel rail
      this.addLineRect(
        railCenterX,
        wheelTrackCenterZ + side * (halfTrack - 0.24),
        railLen,
        0.08,
        this.redLineMat,
        0.017,
      );
    }

    // Hạng C wheel-track visual strips (Z = -11, X = -52..-18)
    for (const side of [-1, 1]) {
      this.addLineRect(-35, -11 + side * 0.95, 28, 0.36, this.yellowLineMat, 0.016);
    }
  }

  private buildIntersectionAndCrosswalks(): void {
    const { halfSize } = INTERSECTION_CENTER;

    // 4 Crosswalks framing the center intersection
    const stripePositions = [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6];
    for (const offset of stripePositions) {
      // North & South crosswalks
      this.addLineRect(offset, -halfSize + 1.2, 0.52, 2.4, this.whiteLineMat, 0.015);
      this.addLineRect(offset, halfSize - 1.2, 0.52, 2.4, this.whiteLineMat, 0.015);
      // West & East crosswalks
      this.addLineRect(-halfSize + 1.2, offset, 2.4, 0.52, this.whiteLineMat, 0.015);
      this.addLineRect(halfSize - 1.2, offset, 2.4, 0.52, this.whiteLineMat, 0.015);
    }

    // Stop lines before each crosswalk
    this.addLineRect(-2.5, -halfSize - 0.6, 5.2, 0.24, this.redLineMat, 0.015); // North entry
    this.addLineRect(2.5, halfSize + 0.6, 5.2, 0.24, this.redLineMat, 0.015); // South entry
    this.addLineRect(halfSize + 0.6, -2.5, 0.24, 5.2, this.redLineMat, 0.015); // East entry
    this.addLineRect(-halfSize - 0.6, 2.5, 0.24, 5.2, this.redLineMat, 0.015); // West exit/entry

    // Station 2: Pedestrian crosswalk on Top Straight (X = +22, Z = -45)
    for (let dz = -3.4; dz <= 3.4; dz += 1.1) {
      this.addLineRect(22.0, -45.0 + dz, 2.8, 0.48, this.whiteLineMat, 0.015);
    }
    this.addLineRect(24.6, -45.0, 0.26, 7.6, this.redLineMat, 0.015);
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

      // Vertical post + overhead arm toward road center
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.12, 4.4, 12),
        poleMat,
      );
      pole.position.y = 2.2;
      pole.castShadow = true;
      root.add(pole);

      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.12, 0.12),
        poleMat,
      );
      arm.position.set(1.0, 4.25, 0);
      root.add(arm);

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 1.15, 0.34),
        housingMat,
      );
      box.position.set(1.85, 3.85, 0);
      root.add(box);

      const redMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
      const amberMat = new THREE.MeshBasicMaterial({ color: 0x451a03 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x052e16 });

      const addLens = (yOff: number, mat: THREE.MeshBasicMaterial) => {
        for (const zDir of [-1, 1]) {
          const lens = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16), mat);
          lens.position.set(1.85, 3.85 + yOff, zDir * 0.175);
          if (zDir < 0) lens.rotation.y = Math.PI;
          root.add(lens);
        }
      };

      addLens(0.32, redMat);
      addLens(0.0, amberMat);
      addLens(-0.32, greenMat);

      this.trafficLights.push({
        axis: spec.axis,
        redMat,
        amberMat,
        greenMat,
      });

      this.group.add(root);
    }
  }

  private buildParkingBays(): void {
    const drawBox = (
      cx: number,
      cz: number,
      w: number,
      l: number,
      openSide: 'west' | 'south',
    ) => {
      if (openSide !== 'west') {
        this.addLineRect(cx - w / 2, cz, 0.14, l, this.yellowLineMat, 0.015);
      }
      this.addLineRect(cx + w / 2, cz, 0.14, l, this.yellowLineMat, 0.015);
      this.addLineRect(cx, cz - l / 2, w, 0.14, this.yellowLineMat, 0.015);
      if (openSide !== 'south') {
        this.addLineRect(cx, cz + l / 2, w, 0.14, this.yellowLineMat, 0.015);
      }
      // Dashed alignment centerline inside bay
      this.addLineRect(cx, cz, w - 0.6, 0.08, this.whiteLineMat, 0.014);
    };

    const { b1Vertical1, b1Vertical2, cBay } = PARKING_BAYS;
    drawBox(b1Vertical1.x, b1Vertical1.z, b1Vertical1.w, b1Vertical1.l, 'west');
    drawBox(b1Vertical2.x, b1Vertical2.z, b1Vertical2.w, b1Vertical2.l, 'west');
    drawBox(cBay.x, cBay.z, cBay.w, cBay.l, 'south');
  }

  private buildRailwayCrossing(): void {
    const { x, z, width } = RAILWAY_SPEC;
    const sleeperMat = new THREE.MeshStandardMaterial({
      color: 0x451a03,
      roughness: 0.9,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.85,
      roughness: 0.25,
    });

    // Timber sleepers across the West road
    for (let dx = -width / 2 + 0.3; dx <= width / 2 - 0.3; dx += 0.65) {
      const sleeper = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.03, 1.8),
        sleeperMat,
      );
      sleeper.position.set(x + dx, 0.015, z);
      this.group.add(sleeper);
    }

    // Twin steel rails
    for (const dz of [-0.55, 0.55]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(width + 1.5, 0.04, 0.1),
        railMat,
      );
      rail.position.set(x, 0.024, z + dz);
      this.group.add(rail);
    }

    // Red stop line before railway (car drives South +Z, so stop line is at z - 3.6)
    this.addLineRect(x, z - 3.6, width - 0.6, 0.26, this.redLineMat, 0.015);

    // Railway warning post with two alternating red flashing beacons
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 3.1, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }),
    );
    post.position.set(x - width / 2 - 0.6, 1.55, z - 1.5);
    this.group.add(post);

    for (const side of [-1, 1]) {
      const lampMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.14, 14), lampMat);
      lamp.position.set(x - width / 2 - 0.6 + side * 0.22, 2.75, z - 1.4);
      this.railwayLampMats.push(lampMat);
      this.group.add(lamp);
    }
  }

  private buildGantriesAndRoadMarkings(): void {
    // 1. XUẤT PHÁT gantry at (X = +44, Z = -45) & Start Line
    this.addGantry(44, -45, 8.2, 'XUẤT PHÁT', '#16a34a');
    this.addLineRect(44, -45, 0.28, 7.6, this.whiteLineMat, 0.015);

    // 10. KẾT THÚC gantry at (X = +44, Z = -21) & Finish Line
    this.addGantry(44, -21, 7.6, 'KẾT THÚC', '#dc2626');
    this.addLineRect(44, -21, 0.28, 7.0, this.whiteLineMat, 0.015);

    // Two-way divider line on top straight & bottom straight
    // Bottom straight (Z = +44.2) separates Westbound return from Eastbound 50m acceleration
    this.addLineRect(-2, 44.2, 114, 0.18, this.redLineMat, 0.015);

    // Acceleration zone start/end lines (Station 9)
    this.addLineRect(-24, 47.0, 0.24, 4.6, this.redLineMat, 0.015);
    this.addLineRect(26, 47.0, 0.24, 4.6, this.redLineMat, 0.015);

    // Painted directional arrows on major lanes
    const arrows: Array<[number, number, number]> = [
      [35, -45, Math.PI / 2], // Start -> West
      [15, -45, Math.PI / 2], // Before hill -> West
      [-35, -45, Math.PI / 2], // After hill -> West
      [-63, -25, Math.PI], // Top-left -> South
      [-63, 14, Math.PI], // Before railway -> South
      [-15, 47.0, -Math.PI / 2], // Accel straight -> East
      [15, 47.0, -Math.PI / 2], // Accel straight -> East
      [62, 18, 0], // East straight -> North
      [62, -14, 0], // East straight -> North
      [30, -21, -Math.PI / 2], // Finish straight -> East
      [2.5, 22, 0], // Center-South arm -> North
      [-2.5, -16, Math.PI], // Center-North arm -> South
    ];
    for (const [ax, az, rot] of arrows) {
      this.addPaintedArrow(ax, az, rot);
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
      // Pedestrian warning
      { x: 24.5, z: -49.5, rotY: Math.PI / 2, shape: 'triangle', bg: '#facc15', fg: '#0f172a', text: 'ĐI BỘ' },
      // Hill climb warning
      { x: 9.0, z: -49.5, rotY: Math.PI / 2, shape: 'triangle', bg: '#facc15', fg: '#0f172a', text: '10%' },
      // Railway STOP sign
      { x: -67.5, z: 18.0, rotY: 0, shape: 'circle', bg: '#dc2626', fg: '#ffffff', text: 'STOP' },
      // Speed 20 signs on acceleration straight
      { x: -24.0, z: 50.0, rotY: -Math.PI / 2, shape: 'circle', bg: '#ffffff', fg: '#0f172a', text: '20' },
      { x: 26.0, z: 50.0, rotY: -Math.PI / 2, shape: 'circle', bg: '#ffffff', fg: '#0f172a', text: '20' },
      // Parking signs
      { x: 42.5, z: 13.0, rotY: -Math.PI / 2, shape: 'rect', bg: '#1d4ed8', fg: '#ffffff', text: 'P' },
      { x: 42.5, z: 27.0, rotY: -Math.PI / 2, shape: 'rect', bg: '#1d4ed8', fg: '#ffffff', text: 'P' },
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
    for (let x = -78; x <= 78; x += 18) {
      treeCoords.push([x, -60], [x, 60]);
    }
    for (let z = -48; z <= 48; z += 18) {
      treeCoords.push([-78, z], [78, z]);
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

  /**
   * Advances animated track elements (traffic lights & railway beacons).
   * Cycle: 12s NS-Green/EW-Red -> 3s NS-Amber/EW-Red -> 12s NS-Red/EW-Green -> 3s NS-Red/EW-Amber
   */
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

    // Alternate railway red crossing lamps every 0.45s
    const railStep = Math.floor(this.elapsedTime / 0.45) % 2;
    if (this.railwayLampMats.length === 2) {
      this.railwayLampMats[0].color.setHex(railStep === 0 ? 0xef4444 : 0x450a0a);
      this.railwayLampMats[1].color.setHex(railStep === 1 ? 0xef4444 : 0x450a0a);
    }

    return { nsPhase, ewPhase };
  }
}
