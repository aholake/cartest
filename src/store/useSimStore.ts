import { create } from 'zustand';
import type {
  CameraMode,
  GearMode,
  Language,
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
  activeSpawnId: string;
  showHelp: boolean;
  showMiniMap: boolean;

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
  triggerReset: () => void;
  jumpToStation: (spawnId: string) => void;
  setShowHelp: (show: boolean) => void;
  setShowMiniMap: (show: boolean) => void;
}

const GEAR_ORDER: GearMode[] = ['P', 'R', 'N', 'D'];

const INITIAL_TELEMETRY: VehicleTelemetry = {
  speedKmh: 0,
  signedSpeedKmh: 0,
  rpm: 800,
  gear: 'D',
  steeringAngle: 0,
  throttle: 0,
  brake: 0,
  handbrake: true,
  turnSignal: 'none',
  signalBlinkOn: false,
  slopePitchDeg: 0,
  position: { x: 49.5, y: 0.72, z: -45 },
  headingDeg: 90,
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
  gear: 'D',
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
  activeSpawnId: 'start',
  showHelp: false,
  showMiniMap: true,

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
  triggerReset: () =>
    set((s) => ({ handbrake: true, resetCounter: s.resetCounter + 1 })),
  jumpToStation: (activeSpawnId) =>
    set((s) => ({
      activeSpawnId,
      handbrake: true,
      resetCounter: s.resetCounter + 1,
    })),
  setShowHelp: (showHelp) => set({ showHelp }),
  setShowMiniMap: (showMiniMap) => set({ showMiniMap }),
}));
