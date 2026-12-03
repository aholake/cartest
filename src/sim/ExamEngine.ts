import * as THREE from 'three';
import type {
  EmergencyState,
  ExamEvent,
  ExamSnapshot,
  ExamStatus,
  Language,
  SimMode,
  TurnSignalMode,
} from '../types/sim';
import type { AudioEngine } from './AudioEngine';
import {
  HILL_RAMP_SPEC,
  PARKING_BAYS,
  RAILWAY_SPEC,
  S_CURVE_B1_POINTS,
} from './SaHinhLayout';
import type { TrackSignalState } from './SaHinhTrack';
import type { VehiclePose } from './VehiclePhysics';

export const EXAM_STATION_ORDER = [
  'start',
  'pedestrian',
  'hill',
  'wheeltrack',
  'intersection',
  'scurve',
  'parking',
  'railway',
  'accel',
  'finish',
] as const;

const STATION_NAMES: Record<string, { vi: string; en: string }> = {
  start: { vi: '1. Xuất phát', en: '1. Start' },
  pedestrian: { vi: '2. Người đi bộ', en: '2. Pedestrian' },
  hill: { vi: '3. Khởi hành ngang dốc', en: '3. Hill Start' },
  wheeltrack: { vi: '4. Vệt bánh xe & Vuông góc', en: '4. Wheel Track & 90°' },
  intersection: { vi: '5. Ngã tư đèn tín hiệu', en: '5. Intersection' },
  scurve: { vi: '6. Đường vòng quanh co', en: '6. S-Curve' },
  parking: { vi: '7. Ghép xe vào nơi đỗ', en: '7. Bay Parking' },
  railway: { vi: '8. Đường sắt', en: '8. Railway' },
  accel: { vi: '9. Tăng tốc độ', en: '9. Speed Shift' },
  finish: { vi: '10. Kết thúc', en: '10. Finish' },
};

const STATION_PROMPTS: Record<string, { vi: string; en: string }> = {
  start: {
    vi: '1. Xuất phát: Bật xi-nhan trái (Q), nhả phanh tay (Space) và qua vạch',
    en: '1. Start: Turn on left signal (Q), release handbrake (Space) & cross line',
  },
  pedestrian: {
    vi: '2. Người đi bộ: Dừng xe hoàn toàn trước vạch đỏ (không đè vạch trắng)',
    en: '2. Pedestrian: Stop completely before the red line (clear of crosswalk)',
  },
  hill: {
    vi: '3. Khởi hành ngang dốc: Dừng trước vạch trắng ngang dốc (<=50cm), rồi khởi hành trong 30s (<=4000 RPM)',
    en: '3. Hill Start: Stop within 50cm before uphill white line, then depart in 30s (<=4000 RPM)',
  },
  wheeltrack: {
    vi: '4. Vệt bánh xe & Vuông góc: Căn bánh qua đường ray vàng và rẽ 90° tránh đè vạch',
    en: '4. Wheel Track & 90°: Align wheels on yellow rails and navigate tight 90° turns',
  },
  intersection: {
    vi: '5. Ngã tư: Chú ý đèn tín hiệu xanh/đỏ, qua ngã tư rẽ phải vào Đường vòng quanh co',
    en: '5. Intersection: Obey traffic lights, turn right into the S-Curve course',
  },
  scurve: {
    vi: '6. Đường vòng quanh co: Giữ xe giữa làn chữ S, không để bánh chạm vạch đỏ',
    en: '6. S-Curve: Stay centered inside the winding course without touching red lines',
  },
  parking: {
    vi: '7. Ghép xe vào nơi đỗ: Lùi/đỗ gọn vào một trong hai chuồng vàng Hạng B1 bên phải',
    en: '7. Bay Parking: Park cleanly inside one of the two yellow B1 bays on the right',
  },
  railway: {
    vi: '8. Đường sắt: Đi xuống cạnh trái, dừng xe hoàn toàn trước vạch đỏ đường sắt',
    en: '8. Railway: Head down the west straight and stop completely before the red line',
  },
  accel: {
    vi: '9. Tăng tốc: Đạt 21–29 km/h qua biển 20 rồi giảm xuống dưới 20 km/h trước vạch kết',
    en: '9. Speed Shift: Reach 21–29 km/h past the 20 sign, then slow below 20 km/h',
  },
  finish: {
    vi: '10. Kết thúc: Lên làn Kết thúc, bật xi-nhan phải (E) và qua vạch đích!',
    en: '10. Finish: Enter the Finish lane, turn on right signal (E) & cross the line!',
  },
};

export class ExamEngine {
  private readonly audio: AudioEngine;
  private readonly sCurveSamples: THREE.Vector2[] = [];

  private mode: SimMode = 'practice';
  private status: ExamStatus = 'running';
  private score = 100;
  private elapsedSec = 0;
  private readonly maxTimeSec = 1080; // 18 minutes
  private currentStepIndex = 0;
  private completedStations: string[] = [];
  private events: ExamEvent[] = [];
  private nextEventId = 1;

  // Per-station state flags
  private startSignalClearedCheckPending = false;
  private pedStopped = false;
  private pedPassedWarned = false;
  private hillStopped = false;
  private hillStopX = 0;
  private hillDepartSec = 0;
  private hillTimePenaltyApplied = false;
  private hillRollbackPenaltyApplied = false;
  private hillRpmPenaltyApplied = false;
  private parkHoldSec = 0;
  private parkCompleted = false;
  private railStopped = false;
  private accelEntered = false;
  private accelMaxSpeed = 0;

  // Cooldowns & global monitors
  private linePenaltyCooldown = 0;
  private wasInsideIntersection = false;
  private intersectionStaySec = 0;
  private intersectionTimeoutPenalty = false;

  // Emergency hazard state
  private emergency: EmergencyState = {
    active: false,
    triggeredInRun: false,
    hazardActivated: false,
    stoppedInTime: false,
    remainingSec: 0,
    holdSec: 0,
  };
  private emergencyRandomStep = 5; // Trigger between step 4..7 in Exam mode

  constructor(audio: AudioEngine) {
    this.audio = audio;

    // Pre-sample S-curve centerline for fast wheel-to-curve distance checks
    const curve = new THREE.CatmullRomCurve3(
      S_CURVE_B1_POINTS.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'catmullrom',
      0.5,
    );
    const pts = curve.getPoints(48);
    for (const p of pts) {
      this.sCurveSamples.push(new THREE.Vector2(p.x, p.z));
    }
  }

  reset(
    mode: SimMode,
    spawnId: string,
    lang: Language,
    voiceEnabled: boolean,
  ): ExamSnapshot {
    this.mode = mode;
    this.status = 'running';
    this.score = 100;
    this.elapsedSec = 0;

    const idx = EXAM_STATION_ORDER.indexOf(
      spawnId as (typeof EXAM_STATION_ORDER)[number],
    );
    this.currentStepIndex = mode === 'exam' ? 0 : Math.max(0, idx);
    this.completedStations = [];
    this.events = [];

    this.startSignalClearedCheckPending = false;
    this.pedStopped = false;
    this.pedPassedWarned = false;
    this.hillStopped = false;
    this.hillStopX = 0;
    this.hillDepartSec = 0;
    this.hillTimePenaltyApplied = false;
    this.hillRollbackPenaltyApplied = false;
    this.hillRpmPenaltyApplied = false;
    this.parkHoldSec = 0;
    this.parkCompleted = false;
    this.railStopped = false;
    this.accelEntered = false;
    this.accelMaxSpeed = 0;

    this.linePenaltyCooldown = 0;
    this.wasInsideIntersection = false;
    this.intersectionStaySec = 0;
    this.intersectionTimeoutPenalty = false;

    this.emergency = {
      active: false,
      triggeredInRun: false,
      hazardActivated: false,
      stoppedInTime: false,
      remainingSec: 0,
      holdSec: 0,
    };
    // Pick random station 4..7 for Exam Mode emergency stop
    this.emergencyRandomStep = 4 + Math.floor(Math.random() * 4);

    const station = EXAM_STATION_ORDER[this.currentStepIndex];
    const prompt = STATION_PROMPTS[station];
    this.pushEvent(
      station,
      0,
      mode === 'exam'
        ? 'Bắt đầu bài thi sát hạch B1 (100 điểm)'
        : `Luyện tập: ${prompt.vi}`,
      mode === 'exam'
        ? 'B1 Practical Exam started (100 points)'
        : `Practice: ${prompt.en}`,
      'info',
    );

    if (voiceEnabled) {
      this.audio.speakCue(
        lang === 'vi' ? prompt.vi : prompt.en,
        lang,
        voiceEnabled,
      );
    }

    return this.getSnapshot();
  }

  triggerEmergencyHazard(
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    if (this.status !== 'running' || this.emergency.active) return;
    this.emergency = {
      active: true,
      triggeredInRun: true,
      hazardActivated: false,
      stoppedInTime: false,
      remainingSec: 3.8,
      holdSec: 0,
    };
    this.pushEvent(
      'hazard',
      0,
      'TÌNH HUỐNG KHẨN CẤP! Phanh dừng & bật đèn (H)!',
      'EMERGENCY! Stop car & press Hazard (H)!',
      'info',
    );
    this.audio.playDeductAlert(soundEnabled, true);
    this.audio.speakCue(
      lang === 'vi'
        ? 'Tình huống nguy hiểm! Dừng xe và bật đèn khẩn cấp!'
        : 'Emergency hazard! Stop and turn on hazard lights!',
      lang,
      voiceEnabled,
    );
  }

  update(
    dt: number,
    pose: VehiclePose,
    turnSignal: TurnSignalMode,
    signals: TrackSignalState,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
    emergencyEnabled: boolean,
  ): ExamSnapshot {
    if (this.status !== 'running') {
      return this.getSnapshot();
    }

    this.elapsedSec += dt;
    if (this.linePenaltyCooldown > 0) {
      this.linePenaltyCooldown = Math.max(0, this.linePenaltyCooldown - dt);
    }

    // Time limit check in Exam Mode (18 minutes)
    if (this.mode === 'exam' && this.elapsedSec >= this.maxTimeSec) {
      this.deduct(
        'time',
        25,
        'Hết thời gian làm bài 18 phút!',
        'Exceeded 18-minute exam time limit!',
        soundEnabled,
        true,
      );
      this.status = 'failed';
      return this.getSnapshot();
    }

    // Emergency hazard auto-trigger in Exam Mode
    if (
      this.mode === 'exam' &&
      emergencyEnabled &&
      !this.emergency.triggeredInRun &&
      this.currentStepIndex === this.emergencyRandomStep &&
      pose.speedKmh > 4
    ) {
      this.triggerEmergencyHazard(lang, soundEnabled, voiceEnabled);
    }

    // Update active emergency hazard check
    if (this.emergency.active) {
      this.updateEmergency(dt, pose, turnSignal, soundEnabled);
    }

    // Global Red Light & Intersection Monitor
    this.checkIntersectionSignals(dt, pose, signals, soundEnabled);

    // Current station logic
    const stationId = EXAM_STATION_ORDER[this.currentStepIndex];
    switch (stationId) {
      case 'start':
        this.stepStart(pose, turnSignal, lang, soundEnabled, voiceEnabled);
        break;
      case 'pedestrian':
        this.stepPedestrian(pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'hill':
        this.stepHill(dt, pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'wheeltrack':
        this.stepWheelTrack(pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'intersection':
        this.stepIntersection(pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'scurve':
        this.stepSCurve(pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'parking':
        this.stepParking(dt, pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'railway':
        this.stepRailway(pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'accel':
        this.stepAccel(pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'finish':
        this.stepFinish(pose, turnSignal, lang, soundEnabled, voiceEnabled);
        break;
      default:
        break;
    }

    // Late left-signal reminder after Start
    if (this.startSignalClearedCheckPending && pose.position.x < 33) {
      this.startSignalClearedCheckPending = false;
      if (turnSignal === 'left') {
        this.deduct(
          'start',
          5,
          'Quên tắt xi-nhan trái sau khi xuất phát (-5đ)',
          'Forgot to cancel left signal after Start (-5 pts)',
          soundEnabled,
        );
      }
    }

    // Automatic disqualification if score drops below 80 in Exam Mode
    if (this.mode === 'exam' && this.score < 80 && this.status === 'running') {
      this.status = 'failed';
      this.pushEvent(
        stationId,
        0,
        'Điểm dưới 80 — Không đạt kỳ thi!',
        'Score below 80 — Exam failed!',
        'disqualify',
      );
      this.audio.playDeductAlert(soundEnabled, true);
    }

    return this.getSnapshot();
  }

  private updateEmergency(
    dt: number,
    pose: VehiclePose,
    turnSignal: TurnSignalMode,
    soundEnabled: boolean,
  ): void {
    const isStopped = pose.speedKmh < 0.8;
    const hasHazard = turnSignal === 'hazard';

    if (hasHazard) {
      this.emergency.hazardActivated = true;
    }
    if (isStopped && hasHazard) {
      this.emergency.stoppedInTime = true;
      this.emergency.holdSec += dt;
      if (this.emergency.holdSec >= 2.2) {
        this.emergency.active = false;
        this.pushEvent(
          'hazard',
          0,
          'Xử lý tình huống khẩn cấp đạt! Tắt đèn (H) & đi tiếp',
          'Emergency handled cleanly! Turn off Hazard (H) & continue',
          'pass',
        );
        this.audio.playPassChime(soundEnabled);
      }
      return;
    }

    this.emergency.remainingSec -= dt;
    if (this.emergency.remainingSec <= 0) {
      this.emergency.active = false;
      this.deduct(
        'hazard',
        10,
        'Không dừng xe & bật đèn khẩn cấp kịp thời (-10đ)',
        'Failed to stop & activate hazard in time (-10 pts)',
        soundEnabled,
        true,
      );
    }
  }

  private checkIntersectionSignals(
    dt: number,
    pose: VehiclePose,
    signals: TrackSignalState,
    soundEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    const inside = Math.abs(x) < 8.6 && Math.abs(z) < 8.6;

    if (inside && !this.wasInsideIntersection) {
      // Determine which arm we entered from
      const enteredNS = Math.abs(z) >= Math.abs(x);
      const phase = enteredNS ? signals.nsPhase : signals.ewPhase;
      if (phase === 'red') {
        this.deduct(
          'intersection',
          10,
          'Vượt đèn đỏ tại ngã tư (-10đ)',
          'Ran a red light at intersection (-10 pts)',
          soundEnabled,
          true,
        );
      }
      this.intersectionStaySec = 0;
      this.intersectionTimeoutPenalty = false;
    }

    if (inside) {
      this.intersectionStaySec += dt;
      if (
        this.intersectionStaySec > 20 &&
        !this.intersectionTimeoutPenalty
      ) {
        this.intersectionTimeoutPenalty = true;
        this.deduct(
          'intersection',
          5,
          'Quá 20 giây chưa qua khỏi ngã tư (-5đ)',
          'Took over 20s inside intersection (-5 pts)',
          soundEnabled,
        );
      }
    }

    this.wasInsideIntersection = inside;
  }

  private stepStart(
    pose: VehiclePose,
    turnSignal: TurnSignalMode,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    if (pose.position.x <= 44.0 && pose.position.z < -39) {
      if (turnSignal !== 'left') {
        this.deduct(
          'start',
          5,
          'Không bật xi-nhan trái khi xuất phát (-5đ)',
          'Missing left turn signal at Start (-5 pts)',
          soundEnabled,
        );
      } else {
        this.startSignalClearedCheckPending = true;
      }
      this.advanceStation('start', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepPedestrian(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    if (z > -39) return;

    // Stop line at x = 24.6; crosswalk x = 22.0
    if (x >= 23.8 && x <= 28.8 && pose.speedKmh < 0.8) {
      if (!this.pedStopped) {
        this.pedStopped = true;
        this.pushEvent(
          'pedestrian',
          0,
          'Dừng nhường đường người đi bộ đạt',
          'Pedestrian stop achieved',
          'pass',
        );
        this.audio.playPassChime(soundEnabled);
      }
    } else if (x >= 21.2 && x < 23.8 && pose.speedKmh < 0.8 && !this.pedStopped) {
      this.pedStopped = true;
      this.deduct(
        'pedestrian',
        5,
        'Dừng xe quá vạch người đi bộ (-5đ)',
        'Stopped past the pedestrian stop line (-5 pts)',
        soundEnabled,
      );
    }

    if (x < 20.8 && !this.pedPassedWarned) {
      this.pedPassedWarned = true;
      if (!this.pedStopped) {
        this.deduct(
          'pedestrian',
          5,
          'Không dừng xe nhường đường người đi bộ (-5đ)',
          'Did not stop at pedestrian crossing (-5 pts)',
          soundEnabled,
        );
      }
      this.advanceStation('pedestrian', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepHill(
    dt: number,
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    if (z > -39) return;

    const frontBumperX = x - 2.16;
    const stopX = HILL_RAMP_SPEC.stopLineX; // 1.8m on uphill incline

    // Engine speed limit check (< 4000 RPM) while on the hill course
    if (
      x <= HILL_RAMP_SPEC.startX &&
      x >= HILL_RAMP_SPEC.crestEndX &&
      pose.rpm > 4000 &&
      !this.hillRpmPenaltyApplied
    ) {
      this.hillRpmPenaltyApplied = true;
      this.deduct(
        'hill',
        5,
        'Tốc độ động cơ vượt quá 4000 vòng/phút (-5đ)',
        'Engine exceeded 4000 RPM on hill (-5 pts)',
        soundEnabled,
      );
    }

    // Check stop on uphill slope relative to the white stop line
    if (
      !this.hillStopped &&
      x <= HILL_RAMP_SPEC.startX - 0.5 &&
      x >= HILL_RAMP_SPEC.crestStartX - 1.5 &&
      pose.speedKmh < 0.8
    ) {
      this.hillStopped = true;
      this.hillStopX = x;
      this.hillDepartSec = 0;

      if (frontBumperX < stopX - 0.25) {
        this.deduct(
          'hill',
          5,
          'Dừng xe quá vạch quy định ngang dốc (-5đ)',
          'Stopped past the uphill stop line (-5 pts)',
          soundEnabled,
        );
      } else if (frontBumperX > stopX + 0.65) {
        this.deduct(
          'hill',
          5,
          'Dừng xe chưa đến vạch quy định (>50cm) (-5đ)',
          'Stopped >50cm short of uphill stop line (-5 pts)',
          soundEnabled,
        );
      } else {
        this.pushEvent(
          'hill',
          0,
          'Dừng ngang dốc đạt (<=50cm) — Khởi hành trong 30s!',
          'Uphill stop achieved (<=50cm) — Depart within 30s!',
          'pass',
        );
        this.audio.playPassChime(soundEnabled);
      }
    }

    if (this.hillStopped && frontBumperX > stopX - 0.3) {
      this.hillDepartSec += dt;
      if (this.hillDepartSec > 30 && !this.hillTimePenaltyApplied) {
        this.hillTimePenaltyApplied = true;
        this.deduct(
          'hill',
          5,
          'Quá 30 giây chưa khởi hành qua vị trí dừng (-5đ)',
          'Exceeded 30s to cross uphill stop line (-5 pts)',
          soundEnabled,
          true,
        );
      }
      if (x - this.hillStopX > 0.55 && !this.hillRollbackPenaltyApplied) {
        this.hillRollbackPenaltyApplied = true;
        this.deduct(
          'hill',
          25,
          'Xe tụt dốc quá 50cm (-25đ)',
          'Vehicle rolled backward > 50cm on hill (-25 pts)',
          soundEnabled,
          true,
        );
      }
    }

    if (x < HILL_RAMP_SPEC.crestEndX - 0.8) {
      if (!this.hillStopped) {
        this.deduct(
          'hill',
          25,
          'Không dừng xe tại vạch ngang dốc (-25đ)',
          'Failed to stop at uphill stop line (-25 pts)',
          soundEnabled,
          true,
        );
      }
      this.advanceStation('hill', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepWheelTrack(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;

    // Parallel wheel-track rails at z = -32, x = -53..-37
    if (
      x >= -52.5 &&
      x <= -37.5 &&
      z >= -34.2 &&
      z <= -29.8 &&
      this.linePenaltyCooldown <= 0
    ) {
      if (Math.abs(z - -32.0) > 0.45) {
        this.linePenaltyCooldown = 2.6;
        this.deduct(
          'wheeltrack',
          5,
          'Bánh xe đi chệch khỏi vệt bánh xe (-5đ)',
          'Wheels misaligned from wheel-track rails (-5 pts)',
          soundEnabled,
        );
      }
    }

    // Exit gate heading South into North arm of Ngã tư
    if (x >= -8.5 && x <= 1.0 && z >= -14.5 && z <= -8.8) {
      this.advanceStation('wheeltrack', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepIntersection(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    // Exited intersection onto West arm (toward S-curve) or South arm
    if (
      (x < -9.8 && z >= -5.5 && z <= 6.5) ||
      (z > 9.8 && x >= -6.5 && x <= 6.5)
    ) {
      this.advanceStation('intersection', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepSCurve(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;

    if (z >= 6.5 && z <= 37.5 && x >= -35 && x <= -9) {
      if (this.linePenaltyCooldown <= 0) {
        let maxWheelDist = 0;
        for (const wc of pose.wheelContacts) {
          if (!wc.isInContact) continue;
          const d = this.minDistToSCurve(wc.worldX, wc.worldZ);
          if (d > maxWheelDist) maxWheelDist = d;
        }
        // B1/B2 S-curve half-width is 2.2m
        if (maxWheelDist > 2.12) {
          this.linePenaltyCooldown = 2.6;
          this.deduct(
            'scurve',
            5,
            'Bánh xe đè vạch Đường vòng quanh co (-5đ)',
            'Wheel touched S-curve boundary line (-5 pts)',
            soundEnabled,
          );
        }
      }
    }

    if (z > 38.2 && x >= -33 && x <= -12) {
      this.advanceStation('scurve', lang, soundEnabled, voiceEnabled);
    }
  }

  private minDistToSCurve(px: number, pz: number): number {
    let bestSq = Infinity;
    for (const s of this.sCurveSamples) {
      const dx = px - s.x;
      const dz = pz - s.y;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) bestSq = dSq;
    }
    return Math.sqrt(bestSq);
  }

  private stepParking(
    dt: number,
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    const bays = [PARKING_BAYS.b1Vertical1, PARKING_BAYS.b1Vertical2];

    for (const bay of bays) {
      const inDepth = x > bay.x - 2.3 && x < bay.x + 2.5;
      const dz = Math.abs(z - bay.z);

      if (inDepth && dz < 1.8) {
        if (dz > 1.05 && this.linePenaltyCooldown <= 0) {
          this.linePenaltyCooldown = 2.6;
          this.deduct(
            'parking',
            5,
            'Chạm vạch vàng chuồng đỗ xe (-5đ)',
            'Touched parking bay boundary line (-5 pts)',
            soundEnabled,
          );
        }

        if (!this.parkCompleted && x > bay.x - 1.5 && dz < 0.78 && pose.speedKmh < 0.8) {
          this.parkHoldSec += dt;
          if (this.parkHoldSec >= 0.65) {
            this.parkCompleted = true;
            this.pushEvent(
              'parking',
              0,
              'Ghép xe đúng vị trí! Lái ra khỏi chuồng tới Đường sắt',
              'Parked cleanly! Exit the bay toward Railway Crossing',
              'pass',
            );
            this.audio.playPassChime(soundEnabled);
            this.audio.speakCue(
              lang === 'vi'
                ? 'Bài thi ghép xe hoàn thành. Tiếp tục tới đường sắt.'
                : 'Parking complete. Continue to railway crossing.',
              lang,
              voiceEnabled,
            );
          }
        }
      }
    }

    if (this.parkCompleted && (x < 33.5 || z > 40.5)) {
      this.advanceStation('parking', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepRailway(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    if (x > -57 || x < -69) return;

    const stopLineZ = RAILWAY_SPEC.z - 3.6; // 18.4
    if (z >= stopLineZ - 3.6 && z <= stopLineZ + 0.3 && pose.speedKmh < 0.8) {
      if (!this.railStopped) {
        this.railStopped = true;
        this.pushEvent(
          'railway',
          0,
          'Dừng xe trước đường sắt đạt',
          'Railway crossing stop achieved',
          'pass',
        );
        this.audio.playPassChime(soundEnabled);
      }
    } else if (
      z > stopLineZ + 0.3 &&
      z <= RAILWAY_SPEC.z + 1.0 &&
      pose.speedKmh < 0.8 &&
      !this.railStopped
    ) {
      this.railStopped = true;
      this.deduct(
        'railway',
        5,
        'Dừng xe quá vạch đường sắt (-5đ)',
        'Stopped past the railway stop line (-5 pts)',
        soundEnabled,
      );
    }

    if (z > RAILWAY_SPEC.z + 1.5) {
      if (!this.railStopped) {
        this.deduct(
          'railway',
          5,
          'Không dừng xe tại nơi có đường sắt (-5đ)',
          'Did not stop before railway crossing (-5 pts)',
          soundEnabled,
        );
      }
      this.advanceStation('railway', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepAccel(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    if (z < 43.5 || z > 51.0) return;

    if (x >= -24 && x <= 26) {
      this.accelEntered = true;
      if (pose.speedKmh > this.accelMaxSpeed) {
        this.accelMaxSpeed = pose.speedKmh;
      }
    }

    if (this.accelEntered && x > 26.5) {
      if (this.accelMaxSpeed < 20) {
        this.deduct(
          'accel',
          5,
          'Chưa đạt tốc độ trên 20 km/h (-5đ)',
          'Failed to exceed 20 km/h in speed zone (-5 pts)',
          soundEnabled,
        );
      } else if (this.accelMaxSpeed > 30) {
        this.deduct(
          'accel',
          5,
          'Vượt quá 30 km/h trong đoạn tăng tốc (-5đ)',
          'Exceeded 30 km/h in speed zone (-5 pts)',
          soundEnabled,
        );
      }

      if (pose.speedKmh > 21) {
        this.deduct(
          'accel',
          5,
          'Chưa giảm tốc độ xuống dưới 20 km/h (-5đ)',
          'Did not slow below 20 km/h before end marker (-5 pts)',
          soundEnabled,
        );
      }

      this.advanceStation('accel', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepFinish(
    pose: VehiclePose,
    turnSignal: TurnSignalMode,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    if (z >= -25.5 && z <= -16.5 && x >= 44.0) {
      if (turnSignal !== 'right') {
        this.deduct(
          'finish',
          5,
          'Không bật xi-nhan phải khi qua vạch Kết thúc (-5đ)',
          'Missing right turn signal at Finish (-5 pts)',
          soundEnabled,
        );
      }
      if (!this.completedStations.includes('finish')) {
        this.completedStations.push('finish');
      }

      if (this.mode === 'exam') {
        this.status = this.score >= 80 ? 'passed' : 'failed';
        const passed = this.status === 'passed';
        this.pushEvent(
          'finish',
          0,
          passed
            ? `Chúc mừng! Bạn đã ĐẠT kỳ thi (${this.score}/100)`
            : `Chưa đạt kỳ thi (${this.score}/100)`,
          passed
            ? `Congratulations! Exam PASSED (${this.score}/100)`
            : `Exam FAILED (${this.score}/100)`,
          passed ? 'pass' : 'disqualify',
        );
        if (passed) {
          this.audio.playPassChime(soundEnabled);
        } else {
          this.audio.playDeductAlert(soundEnabled, true);
        }
        this.audio.speakCue(
          passed
            ? lang === 'vi'
              ? 'Chúc mừng bạn đã thi đạt!'
              : 'Congratulations, you passed the exam!'
            : lang === 'vi'
              ? 'Rất tiếc, bạn chưa đạt kỳ thi.'
              : 'Sorry, you did not pass the exam.',
          lang,
          voiceEnabled,
        );
      } else {
        this.status = 'passed';
        this.pushEvent(
          'finish',
          0,
          `Hoàn thành vòng luyện tập (${this.score}/100)`,
          `Practice loop complete (${this.score}/100)`,
          'pass',
        );
        this.audio.playPassChime(soundEnabled);
      }
    }
  }

  private advanceStation(
    completedId: string,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    if (!this.completedStations.includes(completedId)) {
      this.completedStations.push(completedId);
    }
    this.audio.playPassChime(soundEnabled);

    if (this.currentStepIndex < EXAM_STATION_ORDER.length - 1) {
      this.currentStepIndex += 1;
      const nextId = EXAM_STATION_ORDER[this.currentStepIndex];
      const prompt = STATION_PROMPTS[nextId];
      const completedName = STATION_NAMES[completedId] ?? {
        vi: completedId,
        en: completedId,
      };
      this.pushEvent(
        completedId,
        0,
        `Qua bài: ${completedName.vi}`,
        `Cleared: ${completedName.en}`,
        'pass',
      );
      this.audio.speakCue(
        lang === 'vi' ? prompt.vi : prompt.en,
        lang,
        voiceEnabled,
      );
    }
  }

  private deduct(
    stationId: string,
    points: number,
    reasonVi: string,
    reasonEn: string,
    soundEnabled: boolean,
    severe = false,
  ): void {
    this.score = Math.max(0, this.score - points);
    this.pushEvent(
      stationId,
      -points,
      reasonVi,
      reasonEn,
      severe && points >= 25 ? 'disqualify' : 'deduct',
    );
    this.audio.playDeductAlert(soundEnabled, severe);
  }

  private pushEvent(
    stationId: string,
    delta: number,
    reasonVi: string,
    reasonEn: string,
    kind: ExamEvent['kind'],
  ): void {
    this.events.unshift({
      id: this.nextEventId++,
      timeSec: this.elapsedSec,
      stationId,
      delta,
      reasonVi,
      reasonEn,
      kind,
    });
    if (this.events.length > 24) {
      this.events.length = 24;
    }
  }

  getSnapshot(): ExamSnapshot {
    const stationId = EXAM_STATION_ORDER[this.currentStepIndex];
    const prompt = STATION_PROMPTS[stationId];
    return {
      mode: this.mode,
      status: this.status,
      score: this.score,
      elapsedSec: this.elapsedSec,
      maxTimeSec: this.maxTimeSec,
      currentStepIndex: this.currentStepIndex,
      completedStations: [...this.completedStations],
      promptVi: prompt.vi,
      promptEn: prompt.en,
      events: [...this.events],
      emergency: { ...this.emergency },
    };
  }
}
