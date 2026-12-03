export type GearMode = 'P' | 'R' | 'N' | 'D';

export type CameraMode = 'first' | 'third' | 'top';

export type TurnSignalMode = 'none' | 'left' | 'right' | 'hazard';

export type Language = 'vi' | 'en';

export type LightPhase = 'green' | 'amber' | 'red';

export type SimMode = 'practice' | 'exam';

export type ExamStatus = 'ready' | 'running' | 'passed' | 'failed';

export interface ExamEvent {
  id: number;
  timeSec: number;
  stationId: string;
  delta: number; // 0 for pass/info, negative for deductions
  reasonVi: string;
  reasonEn: string;
  kind: 'pass' | 'deduct' | 'disqualify' | 'info';
}

export interface EmergencyState {
  active: boolean;
  triggeredInRun: boolean;
  hazardActivated: boolean;
  stoppedInTime: boolean;
  remainingSec: number;
  holdSec: number;
}

export interface ExamSnapshot {
  mode: SimMode;
  status: ExamStatus;
  score: number;
  elapsedSec: number;
  maxTimeSec: number;
  currentStepIndex: number;
  completedStations: string[];
  promptVi: string;
  promptEn: string;
  events: ExamEvent[];
  emergency: EmergencyState;
}

export interface WheelContactInfo {
  isInContact: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface VehicleTelemetry {
  speedKmh: number;
  signedSpeedKmh: number;
  rpm: number;
  gear: GearMode;
  steeringAngle: number; // -1 (right) to +1 (left), normalized
  throttle: number; // 0..1
  brake: number; // 0..1
  handbrake: boolean;
  turnSignal: TurnSignalMode;
  signalBlinkOn: boolean;
  slopePitchDeg: number;
  position: { x: number; y: number; z: number };
  headingDeg: number;
  signalPhase: { ns: LightPhase; ew: LightPhase };
  wheelContacts: [
    WheelContactInfo,
    WheelContactInfo,
    WheelContactInfo,
    WheelContactInfo,
  ];
}

export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
}
