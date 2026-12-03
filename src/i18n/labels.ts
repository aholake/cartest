import type { CameraMode, Language } from '../types/sim';

interface Labels {
  title: string;
  phaseTag: string;
  cameras: Record<CameraMode, string>;
  resetCar: string;
  handbrake: string;
  handbrakeOn: string;
  speedUnit: string;
  slope: string;
  signalLeft: string;
  signalRight: string;
  hazard: string;
  gas: string;
  brake: string;
  steerLeft: string;
  steerRight: string;
  controlsTitle: string;
  controlsList: Array<{ key: string; desc: string }>;
  b1Hint: string;
  releaseHandbrakePrompt: string;
}

export const LABELS: Record<Language, Labels> = {
  vi: {
    title: 'Mô Phỏng Lái Xe Sa Hình B1',
    phaseTag: 'Giai đoạn 3 · Chấm điểm & Thi sát hạch 100 điểm',
    cameras: {
      first: 'Góc nhìn 1 (Cabin)',
      third: 'Góc nhìn 3 (Theo xe)',
      top: 'Từ trên xuống',
    },
    resetCar: 'Đặt lại xe (R)',
    handbrake: 'Phanh tay',
    handbrakeOn: 'ĐANG KÉO',
    speedUnit: 'KM/H',
    slope: 'Độ dốc',
    signalLeft: 'Xi-nhan trái',
    signalRight: 'Xi-nhan phải',
    hazard: 'Khẩn cấp',
    gas: 'Ga',
    brake: 'Phanh',
    steerLeft: 'Trái',
    steerRight: 'Phải',
    controlsTitle: 'Phím điều khiển',
    controlsList: [
      { key: 'W / ↑', desc: 'Đạp ga (tiến ở D, lùi ở R)' },
      { key: 'S / ↓', desc: 'Đạp phanh' },
      { key: 'A / D hoặc ← / →', desc: 'Đánh lái' },
      { key: '1 · 2 · 3 · 4', desc: 'Chọn số P · R (Lùi) · N · D' },
      { key: 'Space', desc: 'Kéo / Nhả phanh tay' },
      { key: 'Q / E / H', desc: 'Xi-nhan trái / phải / Khẩn cấp' },
      { key: 'C', desc: 'Đổi góc nhìn (Cabin / Ngoài / Trên)' },
      { key: 'R', desc: 'Đưa xe về vị trí xuất phát' },
    ],
    b1Hint: 'Nhấn 1–4 để chọn P·R·N·D (phím 2 để lùi R), S/↓ chỉ dùng để phanh.',
    releaseHandbrakePrompt: 'Phanh tay đang kéo — Nhấn Space hoặc bấm vào đây để xuất phát',
  },
  en: {
    title: 'Vietnam B1 Driving Simulator',
    phaseTag: 'Phase 3 · 100-Point Exam & Scoring',
    cameras: {
      first: '1st View (Cockpit)',
      third: '3rd View (Chase)',
      top: 'Top-Down',
    },
    resetCar: 'Reset Car (R)',
    handbrake: 'Handbrake',
    handbrakeOn: 'ENGAGED',
    speedUnit: 'KM/H',
    slope: 'Slope',
    signalLeft: 'Left Signal',
    signalRight: 'Right Signal',
    hazard: 'Hazard',
    gas: 'Gas',
    brake: 'Brake',
    steerLeft: 'Left',
    steerRight: 'Right',
    controlsTitle: 'Controls',
    controlsList: [
      { key: 'W / ↑', desc: 'Throttle (forward in D, reverse in R)' },
      { key: 'S / ↓', desc: 'Brake only' },
      { key: 'A / D or ← / →', desc: 'Steer left / right' },
      { key: '1 · 2 · 3 · 4', desc: 'Select gear P · R (Reverse) · N · D' },
      { key: 'Space', desc: 'Toggle handbrake' },
      { key: 'Q / E / H', desc: 'Left / Right / Hazard lights' },
      { key: 'C', desc: 'Switch camera (1st / 3rd / Top)' },
      { key: 'R', desc: 'Reset to start position' },
    ],
    b1Hint: 'Use keys 1–4 for P·R·N·D (press 2 for Reverse R). S/↓ is brake only.',
    releaseHandbrakePrompt: 'Handbrake engaged — Press Space or click here to start moving',
  },
};
