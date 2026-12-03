import * as CANNON from 'cannon-es';
import type { ControlInput, GearMode, WheelContactInfo } from '../types/sim';

export interface VehiclePose {
  position: { x: number; y: number; z: number };
  quaternion: { x: number; y: number; z: number; w: number };
  wheels: Array<{
    position: { x: number; y: number; z: number };
    quaternion: { x: number; y: number; z: number; w: number };
  }>;
  wheelContacts: [
    WheelContactInfo,
    WheelContactInfo,
    WheelContactInfo,
    WheelContactInfo,
  ];
  speedKmh: number;
  signedSpeedKmh: number;
  rpm: number;
  slopePitchDeg: number;
  headingDeg: number;
}

export class VehiclePhysics {
  readonly world: CANNON.World;
  readonly chassisBody: CANNON.Body;
  readonly vehicle: CANNON.RaycastVehicle;

  private readonly groundMaterial: CANNON.Material;
  private readonly chassisMaterial: CANNON.Material;
  private readonly staticBodies: CANNON.Body[] = [];

  private readonly wheelRadius = 0.32;
  private readonly maxSteerRad = 0.56; // ~32 deg front wheel angle
  private visualRpm = 800;

  constructor() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.82, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.defaultContactMaterial.friction = 0.25;
    this.world.defaultContactMaterial.restitution = 0.0;

    this.groundMaterial = new CANNON.Material('ground');
    this.chassisMaterial = new CANNON.Material('chassis');
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.groundMaterial, this.chassisMaterial, {
        friction: 0.2,
        restitution: 0.0,
      }),
    );

    // Flat infinite ground plane
    const groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: this.groundMaterial,
    });
    groundBody.addShape(new CANNON.Plane());
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);

    // Sedan chassis (~4.35m x 1.72m, low center of mass for stability)
    this.chassisBody = new CANNON.Body({
      mass: 1350,
      material: this.chassisMaterial,
      angularDamping: 0.35,
      linearDamping: 0.04,
    });

    // Main lower body collider lifted above ground clearance
    this.chassisBody.addShape(
      new CANNON.Box(new CANNON.Vec3(0.84, 0.34, 2.12)),
      new CANNON.Vec3(0, 0.42, 0),
    );
    // Cabin upper collider
    this.chassisBody.addShape(
      new CANNON.Box(new CANNON.Vec3(0.72, 0.28, 1.05)),
      new CANNON.Vec3(0, 0.96, 0.15),
    );

    this.chassisBody.position.set(0, 0.7, 0);

    // Local -Z is forward, +X is right, +Y is up
    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const wheelOptions = {
      radius: this.wheelRadius,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 38,
      suspensionRestLength: 0.34,
      frictionSlip: 3.4,
      dampingRelaxation: 3.2,
      dampingCompression: 4.6,
      maxSuspensionForce: 100000,
      rollInfluence: 0.04,
      axleLocal: new CANNON.Vec3(1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(),
      maxSuspensionTravel: 0.28,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    const trackHalf = 0.78;
    const frontZ = -1.34;
    const rearZ = 1.28;
    const mountY = 0.22;

    // 0: Front Left, 1: Front Right, 2: Rear Left, 3: Rear Right
    const positions: Array<[number, number, number, boolean]> = [
      [-trackHalf, mountY, frontZ, true],
      [trackHalf, mountY, frontZ, true],
      [-trackHalf, mountY, rearZ, false],
      [trackHalf, mountY, rearZ, false],
    ];

    for (const [x, y, z, isFront] of positions) {
      this.vehicle.addWheel({
        ...wheelOptions,
        isFrontWheel: isFront,
        chassisConnectionPointLocal: new CANNON.Vec3(x, y, z),
      });
    }

    this.vehicle.addToWorld(this.world);
  }

  addStaticBox(
    halfExtents: { x: number; y: number; z: number },
    position: { x: number; y: number; z: number },
    eulerRad?: { x: number; y: number; z: number },
  ): CANNON.Body {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: this.groundMaterial,
    });
    body.addShape(
      new CANNON.Box(
        new CANNON.Vec3(halfExtents.x, halfExtents.y, halfExtents.z),
      ),
    );
    body.position.set(position.x, position.y, position.z);
    if (eulerRad) {
      body.quaternion.setFromEuler(eulerRad.x, eulerRad.y, eulerRad.z);
    }
    this.world.addBody(body);
    this.staticBodies.push(body);
    return body;
  }

  /**
   * Adds a static rounded-rectangle collider (2 overlapping boxes + 4 corner cylinders)
   * matching rounded-corner green islands so turns feel smooth without sharp corner snags.
   */
  addStaticRoundedBox(
    halfExtents: { x: number; y: number; z: number },
    cornerRadius: number,
    position: { x: number; y: number; z: number },
  ): CANNON.Body {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: this.groundMaterial,
    });
    const r = Math.min(cornerRadius, halfExtents.x * 0.85, halfExtents.z * 0.85);
    const hx = halfExtents.x;
    const hy = halfExtents.y;
    const hz = halfExtents.z;

    if (r <= 0.15) {
      body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    } else {
      body.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, Math.max(0.1, hz - r))));
      body.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.1, hx - r), hy, hz)));
      const cyl = new CANNON.Cylinder(r, r, hy * 2, 12);
      const cx = hx - r;
      const cz = hz - r;
      body.addShape(cyl, new CANNON.Vec3(-cx, 0, -cz));
      body.addShape(cyl, new CANNON.Vec3(cx, 0, -cz));
      body.addShape(cyl, new CANNON.Vec3(-cx, 0, cz));
      body.addShape(cyl, new CANNON.Vec3(cx, 0, cz));
    }

    body.position.set(position.x, position.y, position.z);
    this.world.addBody(body);
    this.staticBodies.push(body);
    return body;
  }

  clearStaticBoxes(): void {
    for (const body of this.staticBodies) {
      this.world.removeBody(body);
    }
    this.staticBodies.length = 0;
  }

  reset(x = 0, y = 0.75, z = 0, headingDeg = 0): void {
    this.chassisBody.position.set(x, y, z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    const yawRad = (headingDeg * Math.PI) / 180;
    this.chassisBody.quaternion.setFromEuler(0, yawRad, 0);

    for (let i = 0; i < 4; i++) {
      this.vehicle.applyEngineForce(0, i);
      this.vehicle.setBrake(0, i);
      this.vehicle.setSteeringValue(0, i);
    }
    this.visualRpm = 800;
  }

  step(dt: number, input: ControlInput, gear: GearMode): VehiclePose {
    // Compute signed forward speed along local -Z
    const forwardWorld = new CANNON.Vec3(0, 0, -1);
    this.chassisBody.quaternion.vmult(forwardWorld, forwardWorld);
    const forwardSpeedMs = this.chassisBody.velocity.dot(forwardWorld);
    const signedSpeedKmh = forwardSpeedMs * 3.6;
    const speedKmh = Math.abs(signedSpeedKmh);

    // Speed-sensitive steering limit to keep higher speeds stable while keeping
    // full lock available for tight Sa hình corners and parking
    const speedFactor = Math.max(0.45, 1 - speedKmh / 95);
    const steerAngle = input.steer * this.maxSteerRad * speedFactor;
    this.vehicle.setSteeringValue(steerAngle, 0);
    this.vehicle.setSteeringValue(steerAngle, 1);

    // B1 Automatic Transmission Logic (P / R / N / D)
    let engineForce = 0;
    let frontBrake = 0;
    let rearBrake = 0;

    const maxDriveForce = 2600;
    const maxReverseForce = 1850;
    const maxServiceBrake = 75;

    if (gear === 'P') {
      // Park pawl locks drivetrain
      frontBrake = 110;
      rearBrake = 110;
    } else if (gear === 'N') {
      // Neutral: free rolling unless braked
      frontBrake = input.brake * maxServiceBrake;
      rearBrake = input.brake * maxServiceBrake;
    } else if (gear === 'D') {
      if (input.brake > 0.05) {
        frontBrake = input.brake * maxServiceBrake;
        rearBrake = input.brake * maxServiceBrake;
      } else if (!input.handbrake) {
        // Automatic idle creep up to ~7.5 km/h on flat ground
        const creepFactor = Math.max(0, 1 - Math.max(0, signedSpeedKmh) / 7.5);
        const creepForce = 420 * creepFactor;

        // Throttle force tapering near top speed (~55 km/h)
        const topSpeedLimit = Math.max(0, 1 - Math.max(0, signedSpeedKmh) / 56);
        const throttleForce = input.throttle * maxDriveForce * topSpeedLimit;
        engineForce = creepForce + throttleForce;
      }
    } else if (gear === 'R') {
      if (input.brake > 0.05) {
        frontBrake = input.brake * maxServiceBrake;
        rearBrake = input.brake * maxServiceBrake;
      } else if (!input.handbrake) {
        const revSpeed = Math.max(0, -signedSpeedKmh);
        const creepFactor = Math.max(0, 1 - revSpeed / 6.0);
        const creepForce = -360 * creepFactor;
        const revLimit = Math.max(0, 1 - revSpeed / 22);
        const throttleForce = -input.throttle * maxReverseForce * revLimit;
        engineForce = creepForce + throttleForce;
      }
    }

    // Handbrake applies strong rear lock + light front drag
    if (input.handbrake) {
      rearBrake = Math.max(rearBrake, 95);
      frontBrake = Math.max(frontBrake, 28);
      if (gear === 'D' || gear === 'R') {
        engineForce *= 0.25;
      }
    }

    // Front-wheel drive (standard B1 sedan like Vios/Accent)
    this.vehicle.applyEngineForce(engineForce, 0);
    this.vehicle.applyEngineForce(engineForce, 1);
    this.vehicle.applyEngineForce(0, 2);
    this.vehicle.applyEngineForce(0, 3);

    this.vehicle.setBrake(frontBrake, 0);
    this.vehicle.setBrake(frontBrake, 1);
    this.vehicle.setBrake(rearBrake, 2);
    this.vehicle.setBrake(rearBrake, 3);

    // Fixed physics sub-step
    this.world.step(1 / 60, dt, 4);

    // Sync wheel transforms right after step (required by cannon-es)
    for (let i = 0; i < 4; i++) {
      this.vehicle.updateWheelTransform(i);
    }

    // Update simulated RPM for cockpit tachometer & audio
    let targetRpm = 780;
    if (gear === 'P' || gear === 'N') {
      targetRpm = 780 + input.throttle * 3400;
    } else {
      // Simulate 4-speed AT shift bands
      const gearRatioRpm =
        speedKmh < 16
          ? 820 + speedKmh * 135
          : speedKmh < 32
            ? 1450 + (speedKmh - 16) * 115
            : 1700 + (speedKmh - 32) * 95;
      targetRpm = Math.min(5800, gearRatioRpm + input.throttle * 1150);
    }
    this.visualRpm += (targetRpm - this.visualRpm) * Math.min(1, dt * 8);

    // Slope pitch and compass heading
    const slopePitchDeg = Math.asin(Math.max(-1, Math.min(1, forwardWorld.y))) * (180 / Math.PI);
    const headingRad = Math.atan2(-forwardWorld.x, -forwardWorld.z);
    const headingDeg = ((headingRad * 180) / Math.PI + 360) % 360;

    const wheels = this.vehicle.wheelInfos.map((_, idx) => {
      const wt = this.vehicle.getWheelTransformWorld(idx);
      return {
        position: { x: wt.position.x, y: wt.position.y, z: wt.position.z },
        quaternion: {
          x: wt.quaternion.x,
          y: wt.quaternion.y,
          z: wt.quaternion.z,
          w: wt.quaternion.w,
        },
      };
    });

    const wheelContacts = this.vehicle.wheelInfos.map((wi) => ({
      isInContact: wi.isInContact,
      worldX: wi.raycastResult.hitPointWorld.x,
      worldY: wi.raycastResult.hitPointWorld.y,
      worldZ: wi.raycastResult.hitPointWorld.z,
    })) as VehiclePose['wheelContacts'];

    return {
      position: {
        x: this.chassisBody.position.x,
        y: this.chassisBody.position.y,
        z: this.chassisBody.position.z,
      },
      quaternion: {
        x: this.chassisBody.quaternion.x,
        y: this.chassisBody.quaternion.y,
        z: this.chassisBody.quaternion.z,
        w: this.chassisBody.quaternion.w,
      },
      wheels,
      wheelContacts,
      speedKmh,
      signedSpeedKmh,
      rpm: this.visualRpm,
      slopePitchDeg,
      headingDeg,
    };
  }
}
