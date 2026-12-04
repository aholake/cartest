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
  ACCEL_ZONE_SPEC,
  GREEN_ISLANDS,
  HILL_RAMP_SPEC,
  PARKING_BAYS,
  RAILWAY_SPEC,
  S_CURVE_B1_POINTS,
  S_CURVE_C_POINTS,
  WHEEL_TRACK_X_RANGE,
  WHEEL_TRACK_Z,
  type Point2D,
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
  'parking_vertical',
  'parking_parallel',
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
  parking_vertical: { vi: '7a. Ô Ghép dọc', en: '7a. Vertical Parking' },
  parking_parallel: { vi: '7b. Ô Ghép ngang', en: '7b. Parallel Parking' },
  railway: { vi: '8. Giao đường sắt', en: '8. Railway' },
  accel: { vi: '9. Tăng tốc độ', en: '9. Speed Shift' },
  finish: { vi: '10. Kết thúc', en: '10. Finish' },
};

const STATION_PROMPTS: Record<string, { vi: string; en: string }> = {
  start: {
    vi: '1. Xuất phát: Bật xi-nhan trái (Q), vào số D (4), nhả phanh tay (Space) & qua vạch',
    en: '1. Start: Turn on left signal (Q), shift to D (4), release handbrake (Space) & cross line',
  },
  pedestrian: {
    vi: '2. Người đi bộ: Dừng xe hoàn toàn trước vạch đỏ (không đè vạch trắng)',
    en: '2. Pedestrian: Stop completely before red line (clear of crosswalk)',
  },
  hill: {
    vi: '3. Khởi hành ngang dốc: Dừng trước vạch trắng ngang dốc (<=50cm), khởi hành trong 30s (<=4000 RPM)',
    en: '3. Hill Start: Stop within 50cm before uphill white line, depart in 30s (<=4000 RPM)',
  },
  wheeltrack: {
    vi: '4. Vệt bánh xe & Vuông góc: Rẽ trái vào cụm Z dưới-phải, căn qua vệt bánh xe vàng',
    en: '4. Wheel Track & 90°: Enter bottom-right Z-corridor, align wheels on yellow rails',
  },
  intersection: {
    vi: '5. Ngã tư: Tuân thủ đèn tín hiệu rồi đi thẳng lên (↑) tới cửa bài 6',
    en: '5. Intersection: Obey traffic light and drive straight North (↑) toward Station 6',
  },
  scurve: {
    vi: '6. Đường vòng quanh co: Qua chữ S rồi rẽ phải (←) tuân đèn đỏ đi thẳng qua Ngã tư',
    en: '6. S-Curve: Exit S-curve right (←), obey traffic light & cross Ngã tư straight West',
  },
  parking_vertical: {
    vi: '7a. Ô Ghép dọc: Lùi gọn vào Ô Ghép dọc bên phải nhánh Tây rồi đi tiếp lên cạnh trên',
    en: '7a. Vertical Parking: Reverse cleanly into Vertical bay, then turn right up west road',
  },
  parking_parallel: {
    vi: '7b. Ô Ghép ngang: Ghép song song vào Ô Ghép ngang, rồi rẽ phải ở ngã 3 → Ngã tư rẽ trái',
    en: '7b. Parallel Parking: Park in Parallel bay, then T-junction right → Ngã tư left',
  },
  railway: {
    vi: '8. Giao đường sắt: Cuối đường rẽ trái (↑), dừng trước vạch đỏ Đường sắt ở cạnh phải',
    en: '8. Railway: Turn left up east road (↑) and stop completely before Railway red line',
  },
  accel: {
    vi: '9. Tăng tốc: Rẽ trái (←) đạt 21–29 km/h qua biển 20 rồi giảm <20 km/h',
    en: '9. Speed Shift: Turn left (←), reach 21–29 km/h past 20 sign, slow <20 km/h',
  },
  finish: {
    vi: '10. Kết thúc: Chạy thẳng hết đường trên → quẹo trái (↓) về vạch Kết thúc (bật xi-nhan phải E)',
    en: '10. Finish: Continue to top-left corner → turn left (↓) back to Finish line (right signal E)',
  },
};

export class ExamEngine {
  private readonly audio: AudioEngine;
  private readonly sCurveSamples: THREE.Vector2[] = [];
  private readonly sCurveCSamples: THREE.Vector2[] = [];

  private mode: SimMode = 'practice';
  private status: ExamStatus = 'running';
  private score = 100;
  private elapsedSec = 0;
  private readonly maxTimeSec = 1080;
  private currentStepIndex = 0;
  private completedStations: string[] = [];
  private events: ExamEvent[] = [];
  private nextEventId = 1;

  private startSignalClearedCheckPending = false;
  private pedStopped = false;
  private pedPassedWarned = false;
  private hillStopped = false;
  private hillStopX = 0;
  private hillDepartSec = 0;
  private hillTimePenaltyApplied = false;
  private hillRollbackPenaltyApplied = false;
  private hillRpmPenaltyApplied = false;
  private wheelTrackPenaltyApplied = false;
  private parkVertHoldSec = 0;
  private parkVertCompleted = false;
  private parkParaHoldSec = 0;
  private parkParaCompleted = false;
  private railStopped = false;
  private accelEntered = false;
  private accelMaxSpeed = 0;

  private linePenaltyCooldown = 0;
  private wasInsideIntersection = false;
  private intersectionStaySec = 0;
  private intersectionTimeoutPenalty = false;
  private resultReported = false;

  private emergency: EmergencyState = {
    active: false,
    triggeredInRun: false,
    hazardActivated: false,
    stoppedInTime: false,
    remainingSec: 0,
    holdSec: 0,
  };
  private emergencyRandomStep = 5;

  private sampleCurvePoints(pts: Point2D[]): THREE.Vector2[] {
    const curve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'catmullrom',
      0.5,
    );
    return curve.getPoints(48).map((p) => new THREE.Vector2(p.x, p.z));
  }

  constructor(audio: AudioEngine) {
    this.audio = audio;
    this.sCurveSamples.push(...this.sampleCurvePoints(S_CURVE_B1_POINTS));
    this.sCurveCSamples.push(...this.sampleCurvePoints(S_CURVE_C_POINTS));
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
    this.resultReported = false;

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
    this.wheelTrackPenaltyApplied = false;
    this.parkVertHoldSec = 0;
    this.parkVertCompleted = false;
    this.parkParaHoldSec = 0;
    this.parkParaCompleted = false;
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
    this.emergencyRandomStep = 4 + Math.floor(Math.random() * 5);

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

    const stationId = EXAM_STATION_ORDER[this.currentStepIndex];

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
      this.reportResultOnce(stationId, 'time_limit', lang);
      return this.getSnapshot();
    }

    if (
      this.mode === 'exam' &&
      emergencyEnabled &&
      !this.emergency.triggeredInRun &&
      this.currentStepIndex === this.emergencyRandomStep &&
      pose.speedKmh > 4
    ) {
      this.triggerEmergencyHazard(lang, soundEnabled, voiceEnabled);
    }

    if (this.emergency.active) {
      this.updateEmergency(dt, pose, turnSignal, soundEnabled);
    }

    this.checkIntersectionSignals(dt, pose, signals, soundEnabled);

    if (
      this.checkCurbMount(pose, stationId, lang, soundEnabled, voiceEnabled)
    ) {
      return this.getSnapshot();
    }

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
      case 'parking_vertical':
        this.stepParkingVertical(dt, pose, lang, soundEnabled, voiceEnabled);
        break;
      case 'parking_parallel':
        this.stepParkingParallel(dt, pose, lang, soundEnabled, voiceEnabled);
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

    if (this.startSignalClearedCheckPending && pose.position.x > -18) {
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

    if (this.mode === 'exam' && this.score < 80 && this.status === 'running') {
      this.status = 'failed';
      this.reportResultOnce(stationId, 'score_below_80', lang);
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
    const inside = Math.abs(x) < 8.2 && Math.abs(z) < 8.2;

    if (inside && !this.wasInsideIntersection) {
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
    if (pose.position.x >= -30.0 && pose.position.z > 39.0) {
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
    if (z < 39.0) return;

    // Stop line at x = -8.8; crosswalk at x = -6.0; car moves East (+X)
    if (x >= -13.2 && x <= -9.6 && pose.speedKmh < 0.8) {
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
    } else if (x > -9.6 && x <= -6.0 && pose.speedKmh < 0.8 && !this.pedStopped) {
      this.pedStopped = true;
      this.deduct(
        'pedestrian',
        5,
        'Dừng xe quá vạch người đi bộ (-5đ)',
        'Stopped past the pedestrian stop line (-5 pts)',
        soundEnabled,
      );
    }

    if (x > -4.5 && !this.pedPassedWarned) {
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
    if (z < 39.0) return;

    const frontBumperX = x + 2.16;
    const stopX = HILL_RAMP_SPEC.stopLineX; // +14.2m on uphill incline

    if (
      x >= HILL_RAMP_SPEC.startX &&
      x <= HILL_RAMP_SPEC.crestEndX &&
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

    if (
      !this.hillStopped &&
      x >= HILL_RAMP_SPEC.startX + 0.5 &&
      x <= HILL_RAMP_SPEC.crestStartX + 1.5 &&
      pose.speedKmh < 0.8
    ) {
      this.hillStopped = true;
      this.hillStopX = x;
      this.hillDepartSec = 0;

      if (frontBumperX > stopX + 0.25) {
        this.deduct(
          'hill',
          5,
          'Dừng xe quá vạch quy định ngang dốc (-5đ)',
          'Stopped past the uphill stop line (-5 pts)',
          soundEnabled,
        );
      } else if (frontBumperX < stopX - 0.65) {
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

    if (this.hillStopped && frontBumperX < stopX + 0.3) {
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
      if (this.hillStopX - x > 0.55 && !this.hillRollbackPenaltyApplied) {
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

    if (x > HILL_RAMP_SPEC.crestEndX + 0.8) {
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

    if (
      !this.wheelTrackPenaltyApplied &&
      x >= WHEEL_TRACK_X_RANGE.min + 1.0 &&
      x <= WHEEL_TRACK_X_RANGE.max - 1.0 &&
      z >= WHEEL_TRACK_Z - 2.2 &&
      z <= WHEEL_TRACK_Z + 2.2
    ) {
      if (Math.abs(z - WHEEL_TRACK_Z) > 0.45) {
        this.wheelTrackPenaltyApplied = true;
        this.deduct(
          'wheeltrack',
          5,
          'Bánh xe đi chệch khỏi vệt bánh xe (-5đ)',
          'Wheels misaligned from wheel-track rails (-5 pts)',
          soundEnabled,
        );
      }
    }

    // Exited Bài 4 onto South arm heading North toward Ngã tư
    if (x >= -1.5 && x <= 6.5 && z >= 8.5 && z <= 28.0) {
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
    // Passed straight North through Ngã tư onto North arm (Z < -9)
    if (z < -9.5 && x >= -1.5 && x <= 6.5) {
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

    if (z >= -39.5 && z <= -7.5 && x >= 10.5 && x <= 31.5) {
      if (this.linePenaltyCooldown <= 0) {
        let maxWheelDist = 0;
        for (const wc of pose.wheelContacts) {
          if (!wc.isInContact) continue;
          const d = this.minDistToSCurve(wc.worldX, wc.worldZ);
          if (d > maxWheelDist) maxWheelDist = d;
        }
        if (maxWheelDist > 2.22) {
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

    // Exited S-curve onto East arm heading West across Ngã tư into West arm (x < -9.5)
    if (x < -9.5 && z >= -6.0 && z <= 5.5) {
      this.advanceStation('scurve', lang, soundEnabled, voiceEnabled);
    }
  }

  private minDistToSCurve(px: number, pz: number): number {
    return this.minDistToSamples(px, pz, this.sCurveSamples);
  }

  private minDistToSamples(
    px: number,
    pz: number,
    samples: THREE.Vector2[],
  ): number {
    let bestSq = Infinity;
    for (const s of samples) {
      const dx = px - s.x;
      const dz = pz - s.y;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestSq) bestSq = dSq;
    }
    return Math.sqrt(bestSq);
  }

  private signedDistRoundedRect(
    px: number,
    pz: number,
    cx: number,
    cz: number,
    w: number,
    l: number,
    radius: number,
  ): number {
    const r = Math.min(radius, w * 0.42, l * 0.42);
    const dx = Math.abs(px - cx) - (w / 2 - r);
    const dz = Math.abs(pz - cz) - (l / 2 - r);
    return (
      Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) +
      Math.min(Math.max(dx, dz), 0) -
      r
    );
  }

  private expectedHillDeckY(x: number): number {
    const { startX, crestStartX, crestEndX, endX, height } = HILL_RAMP_SPEC;
    if (x <= startX || x >= endX) return 0;
    if (x < crestStartX) {
      return ((x - startX) / (crestStartX - startX)) * height;
    }
    if (x <= crestEndX) return height;
    return ((endX - x) / (endX - crestEndX)) * height;
  }

  private isPointOnGreenOrCurb2D(px: number, pz: number): boolean {
    if (Math.abs(px) > 65.85 || Math.abs(pz) > 48.85) {
      return true;
    }

    const onRampBand =
      px >= HILL_RAMP_SPEC.startX - 0.15 &&
      px <= HILL_RAMP_SPEC.endX + 0.15 &&
      Math.abs(pz - HILL_RAMP_SPEC.z) <= HILL_RAMP_SPEC.width / 2 + 0.35;

    if (
      onRampBand &&
      Math.abs(pz - HILL_RAMP_SPEC.z) > HILL_RAMP_SPEC.width / 2 - 0.28
    ) {
      return true;
    }

    for (const isl of GREEN_ISLANDS) {
      const r = Math.min(2.2, isl.w * 0.32, isl.l * 0.32);
      if (
        this.signedDistRoundedRect(px, pz, isl.x, isl.z, isl.w, isl.l, r) <=
        -0.02
      ) {
        return true;
      }
    }

    const sCurveLawnDist = this.signedDistRoundedRect(
      px,
      pz,
      31.5,
      -23.3,
      49.0,
      33.0,
      2.2,
    );
    if (sCurveLawnDist <= -0.1) {
      const distB1 = this.minDistToSamples(px, pz, this.sCurveSamples);
      const distC = this.minDistToSamples(px, pz, this.sCurveCSamples);
      if (distB1 > 2.45 && distC > 2.75) {
        return true;
      }
    }

    return false;
  }

  private isWheelHeightOnCurb(wx: number, wy: number, wz: number): boolean {
    const onRampBand =
      wx >= HILL_RAMP_SPEC.startX - 0.15 &&
      wx <= HILL_RAMP_SPEC.endX + 0.15 &&
      Math.abs(wz - HILL_RAMP_SPEC.z) <= HILL_RAMP_SPEC.width / 2 + 0.35;

    if (onRampBand) {
      return wy > this.expectedHillDeckY(wx) + 0.09;
    }
    return wy > 0.075;
  }

  private checkCurbMount(
    pose: VehiclePose,
    stationId: string,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): boolean {
    const wheelMounted = pose.wheels.some((w) =>
      this.isPointOnGreenOrCurb2D(w.position.x, w.position.z),
    );
    const contactMounted = pose.wheelContacts.some(
      (wc) =>
        wc.isInContact &&
        (this.isPointOnGreenOrCurb2D(wc.worldX, wc.worldZ) ||
          this.isWheelHeightOnCurb(wc.worldX, wc.worldY, wc.worldZ)),
    );
    const bodyOnGreen = this.isPointOnGreenOrCurb2D(
      pose.position.x,
      pose.position.z,
    );

    if (!wheelMounted && !contactMounted && !bodyOnGreen) {
      return false;
    }

    this.score = 0;
    this.status = 'failed';
    this.reportResultOnce(stationId, 'curb_mount', lang);
    this.pushEvent(
      stationId,
      0,
      'Xe leo lên nền xanh (leo lề) — RỚT NGAY LẬP TỨC!',
      'Mounted green island / curb (Leo lề) — FAILED immediately!',
      'disqualify',
    );
    this.audio.playDeductAlert(soundEnabled, true);
    this.audio.speakCue(
      lang === 'vi'
        ? 'Xe leo lên nền xanh! Bạn đã bị đánh rớt.'
        : 'Curb mounted! Exam failed immediately.',
      lang,
      voiceEnabled,
    );
    return true;
  }

  private stepParkingVertical(
    dt: number,
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    const vb = PARKING_BAYS.vertical; // x = -37.75, z = -11.6

    if (z < -7.5 && z > -16.0 && Math.abs(x - vb.x) < 2.2) {
      if (Math.abs(x - vb.x) > 1.05 && this.linePenaltyCooldown <= 0) {
        this.linePenaltyCooldown = 2.6;
        this.deduct(
          'parking_vertical',
          5,
          'Chạm vạch vàng Ô Ghép dọc (-5đ)',
          'Touched Vertical parking bay line (-5 pts)',
          soundEnabled,
        );
      }

      if (
        !this.parkVertCompleted &&
        z <= -9.5 &&
        z >= -14.2 &&
        Math.abs(x - vb.x) < 0.85 &&
        pose.speedKmh < 0.8
      ) {
        this.parkVertHoldSec += dt;
        if (this.parkVertHoldSec >= 0.65) {
          this.parkVertCompleted = true;
          this.pushEvent(
            'parking_vertical',
            0,
            'Ghép dọc đạt! Rẽ phải lên cạnh trên tới Ô Ghép ngang',
            'Vertical parking passed! Continue to Parallel parking',
            'pass',
          );
          this.audio.playPassChime(soundEnabled);
        }
      }
    }

    if (this.parkVertCompleted && z > -6.0 && x < -42.0) {
      this.advanceStation('parking_vertical', lang, soundEnabled, voiceEnabled);
    }
  }

  private isAnyWheelTouchingParallelLines(pose: VehiclePose): boolean {
    const pb = PARKING_BAYS.parallel;
    const halfW = pb.w / 2;
    const halfL = pb.l / 2;
    const leftX = pb.x - halfW;
    const rightX = pb.x + halfW;
    const openNorthZ = pb.z - halfL;
    const southZ = pb.z + halfL;
    // Painted line half-width (0.07m) + tire contact margin (0.07m)
    const pad = 0.14;
    const endCap = 0.08;

    for (let i = 0; i < pose.wheels.length; i++) {
      const contact = pose.wheelContacts[i];
      const wx = contact?.isInContact
        ? contact.worldX
        : pose.wheels[i].position.x;
      const wz = contact?.isInContact
        ? contact.worldZ
        : pose.wheels[i].position.z;

      const onZSpan = wz >= openNorthZ - endCap && wz <= southZ + endCap;
      const touchesLeft = Math.abs(wx - leftX) <= pad && onZSpan;
      const touchesRight = Math.abs(wx - rightX) <= pad && onZSpan;
      const touchesSouth =
        Math.abs(wz - southZ) <= pad &&
        wx >= leftX - endCap &&
        wx <= rightX + endCap;

      if (touchesLeft || touchesRight || touchesSouth) {
        return true;
      }
    }
    return false;
  }

  private stepParkingParallel(
    dt: number,
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    const pb = PARKING_BAYS.parallel; // x = -31.5, z = -36.2

    if (
      this.isAnyWheelTouchingParallelLines(pose) &&
      this.linePenaltyCooldown <= 0
    ) {
      this.linePenaltyCooldown = 2.6;
      this.deduct(
        'parking_parallel',
        5,
        'Chạm vạch vàng Ô Ghép ngang (-5đ)',
        'Touched Parallel parking bay line (-5 pts)',
        soundEnabled,
      );
    }

    if (Math.abs(x - pb.x) < 3.6 && z > -39.5 && z < -33.2) {
      if (
        !this.parkParaCompleted &&
        Math.abs(x - pb.x) < 1.6 &&
        Math.abs(z - pb.z) < 0.85 &&
        pose.speedKmh < 0.8
      ) {
        this.parkParaHoldSec += dt;
        if (this.parkParaHoldSec >= 0.65) {
          this.parkParaCompleted = true;
          this.pushEvent(
            'parking_parallel',
            0,
            'Ghép ngang đạt! Ra ngã 3 rẽ phải → Ngã tư rẽ trái tới Đường sắt',
            'Parallel parking passed! T-junction right → Ngã tư left to Railway',
            'pass',
          );
          this.audio.playPassChime(soundEnabled);
        }
      }
    }

    if (this.parkParaCompleted && x > -20.0) {
      this.advanceStation('parking_parallel', lang, soundEnabled, voiceEnabled);
    }
  }

  private stepRailway(
    pose: VehiclePose,
    lang: Language,
    soundEnabled: boolean,
    voiceEnabled: boolean,
  ): void {
    const { x, z } = pose.position;
    if (x < 55.5 || x > 65.5) return;

    // Car moves North (-Z) on East straight toward stopLineZ (-18.4)
    const stopZ = RAILWAY_SPEC.stopLineZ;
    if (z <= stopZ + 3.6 && z >= stopZ - 0.3 && pose.speedKmh < 0.8) {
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
      z < stopZ - 0.3 &&
      z >= RAILWAY_SPEC.z - 1.0 &&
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

    if (z < RAILWAY_SPEC.z - 1.5) {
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
    if (z > -39.5 || z < -49.0) return;

    // Car moves West (-X) along Top straight from startX (+48) to endX (+16)
    if (x <= ACCEL_ZONE_SPEC.startX && x >= ACCEL_ZONE_SPEC.endX) {
      this.accelEntered = true;
      if (pose.speedKmh > this.accelMaxSpeed) {
        this.accelMaxSpeed = pose.speedKmh;
      }
    }

    if (this.accelEntered && x < ACCEL_ZONE_SPEC.endX - 0.5) {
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
    // Finish line at x = -42.0, z = +44.0 (returning East +X from West straight)
    if (z >= 39.5 && z <= 48.5 && x >= -42.0 && x <= -33.0) {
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
        this.reportResultOnce(
          'finish',
          passed ? 'passed' : 'score_below_80',
          lang,
        );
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
        this.reportResultOnce('finish', 'practice_complete', lang);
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

  private reportResultOnce(
    station: string,
    reason:
      | 'passed'
      | 'practice_complete'
      | 'curb_mount'
      | 'score_below_80'
      | 'time_limit',
    lang: Language,
  ): void {
    if (this.resultReported || typeof window === 'undefined') return;
    this.resultReported = true;

    const payload = {
      mode: this.mode,
      status: this.status,
      score: Math.round(this.score),
      station,
      reason,
      elapsedSec: Math.min(7200, Math.max(0, Math.round(this.elapsedSec))),
      lang,
    };

    void fetch('/api/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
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
