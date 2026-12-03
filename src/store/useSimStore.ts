import { create } from 'zustand';
import type {
  CameraMode,
  ExamSnapshot,
  GearMode,
  Language,
  SimMode,
  TurnSignalMode,
  VehicleTelemetry,
} from '../types/sim';

interface VirtualPedals {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
}

interface SimStoreState {
  language: Language;
  cameraMode: CameraMode;
  gear: GearMode;
  handbrake: boolean;
  turnSignal: TurnSignalMode;
  telemetry: VehicleTelemetry;
  virtualPedals: VirtualPedals;
  resetCounter: number;
  examRestartCounter: number;
  triggerHazardCounter: number;
  activeSpawnId: string;
  showHelp: boolean;
  showMiniMap: boolean;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  emergencyEnabled: boolean;
  simMode: SimMode;
  exam: ExamSnapshot;

  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => void;
  setGear: (gear: GearMode) => void;
  shiftGear: (dir: 1 | -1) => void;
  toggleHandbrake: () => void;
  setHandbrake: (engaged: boolean) => void;
  toggleTurnSignal: (dir: 'left' | 'right' | 'hazard') => void;
  setTurnSignal: (mode: TurnSignalMode) => void;
  setVirtualPedal: (key: keyof VirtualPedals, active: boolean) => void;
  updateTelemetry: (telemetry: VehicleTelemetry) => void;
  updateExam: (exam: ExamSnapshot) => void;
  triggerReset: () => void;
  jumpToStation: (spawnId: string) => void;
  startExamMode: () => void;
  switchToPracticeMode: () => void;
  triggerManualHazard: () => void;
  setShowHelp: (show: boolean) => void;
  setShowMiniMap: (show: boolean) => void;
  toggleSound: () => void;
  toggleVoice: () => void;
  toggleEmergencyEnabled: () => void;
}

const GEAR_ORDER: GearMode[] = ['P', 'R', 'N', 'D'];

export const INITIAL_EXAM: ExamSnapshot = {
  mode: 'practice',
  status: 'running',
  score: 100,
  elapsedSec: 0,
  maxTimeSec: 1080,
  currentStepIndex: 0,
  completedStations: [],
  promptVi: '1. Xuất phát: Bật xi-nhan trái (Q), vào số D (4), nhả phanh tay (Space) & qua vạch',
  promptEn: '1. Start: Turn on left signal (Q), shift to D (4), release handbrake (Space) & cross line',
  events: [],
  emergency: {
    active: false,
    triggeredInRun: false,
    hazardActivated: false,
    stoppedInTime: false,
    remainingSec: 0,
    holdSec: 0,
  },
};

const INITIAL_TELEMETRY: VehicleTelemetry = {
  speedKmh: 0,
  signedSpeedKmh: 0,
  rpm: 800,
  gear: 'P',
  steeringAngle: 0,
  throttle: 0,
  brake: 0,
  handbrake: true,
  turnSignal: 'none',
  signalBlinkOn: false,
  slopePitchDeg: 0,
  position: { x: -36.0, y: 0.72, z: 44.0 },
  headingDeg: 270,
  signalPhase: { ns: 'green', ew: 'red' },
  wheelContacts: [
    { isInContact: true, worldX: 0, worldY: 0, worldZ: 0 },
    { isInContact: true, worldX: 0, worldY: 0, worldZ: 0 },
    { isInContact: true, worldX: 0, worldY: 0, worldZ: 0 },
    { isInContact: true, worldX: 0, worldY: 0, worldZ: 0 },
  ],
};

export const useSimStore = create<SimStoreState>((set) => ({
  language: 'vi',
  cameraMode: 'first',
  gear: 'P',
  handbrake: true,
  turnSignal: 'none',
  telemetry: INITIAL_TELEMETRY,
  virtualPedals: {
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
  },
  resetCounter: 0,
  examRestartCounter: 0,
  triggerHazardCounter: 0,
  activeSpawnId: 'start',
  showHelp: false,
  showMiniMap: true,
  soundEnabled: true,
  voiceEnabled: true,
  emergencyEnabled: true,
  simMode: 'practice',
  exam: INITIAL_EXAM,

  setLanguage: (language) => set({ language }),
  toggleLanguage: () =>
    set((s) => ({ language: s.language === 'vi' ? 'en' : 'vi' })),

  setCameraMode: (cameraMode) => set({ cameraMode }),
  cycleCameraMode: () =>
    set((s) => {
      const order: CameraMode[] = ['first', 'third', 'top'];
      const next = order[(order.indexOf(s.cameraMode) + 1) % order.length];
      return { cameraMode: next };
    }),

  setGear: (gear) => set({ gear }),
  shiftGear: (dir) =>
    set((s) => {
      const idx = GEAR_ORDER.indexOf(s.gear);
      const nextIdx = Math.max(0, Math.min(GEAR_ORDER.length - 1, idx + dir));
      return { gear: GEAR_ORDER[nextIdx] };
    }),

  toggleHandbrake: () => set((s) => ({ handbrake: !s.handbrake })),
  setHandbrake: (handbrake) => set({ handbrake }),

  toggleTurnSignal: (dir) =>
    set((s) => ({
      turnSignal: s.turnSignal === dir ? 'none' : dir,
    })),
  setTurnSignal: (turnSignal) => set({ turnSignal }),

  setVirtualPedal: (key, active) =>
    set((s) => ({
      virtualPedals: { ...s.virtualPedals, [key]: active },
    })),

  updateTelemetry: (telemetry) => set({ telemetry }),
  updateExam: (exam) => set({ exam }),

  triggerReset: () =>
    set((s) => ({
      gear: s.activeSpawnId === 'start' ? 'P' : s.gear,
      handbrake: true,
      turnSignal: 'none',
      resetCounter: s.resetCounter + 1,
      examRestartCounter:
        s.simMode === 'exam' || s.exam.status !== 'running'
          ? s.examRestartCounter + 1
          : s.examRestartCounter,
    })),

  jumpToStation: (activeSpawnId) =>
    set((s) => ({
      simMode: 'practice',
      activeSpawnId,
      gear: activeSpawnId === 'start' ? 'P' : 'D',
      handbrake: true,
      turnSignal: 'none',
      resetCounter: s.resetCounter + 1,
      examRestartCounter: s.examRestartCounter + 1,
    })),

  startExamMode: () =>
    set((s) => ({
      simMode: 'exam',
      activeSpawnId: 'start',
      gear: 'P',
      handbrake: true,
      turnSignal: 'none',
      resetCounter: s.resetCounter + 1,
      examRestartCounter: s.examRestartCounter + 1,
    })),

  switchToPracticeMode: () =>
    set((s) => ({
      simMode: 'practice',
      gear: s.activeSpawnId === 'start' ? 'P' : 'D',
      handbrake: true,
      turnSignal: 'none',
      resetCounter: s.resetCounter + 1,
      examRestartCounter: s.examRestartCounter + 1,
    })),

  triggerManualHazard: () =>
    set((s) => ({ triggerHazardCounter: s.triggerHazardCounter + 1 })),

  setShowHelp: (showHelp) => set({ showHelp }),
  setShowMiniMap: (showMiniMap) => set({ showMiniMap }),
  toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
  toggleVoice: () => set((s) => ({ voiceEnabled: !s.voiceEnabled })),
  toggleEmergencyEnabled: () =>
    set((s) => ({ emergencyEnabled: !s.emergencyEnabled })),
}));
