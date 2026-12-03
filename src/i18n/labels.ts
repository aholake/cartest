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
      { key: 'W / ↑', desc: 'Đạp ga' },
      { key: 'S / ↓', desc: 'Đạp phanh' },
      { key: 'A / D hoặc ← / →', desc: 'Đánh lái' },
      { key: '1 · 2 · 3 · 4', desc: 'Chuyển số P · R (Lùi) · N · D' },
      { key: 'Space', desc: 'Kéo / Nhả phanh tay' },
      { key: 'Q / E / H', desc: 'Xi-nhan trái / phải / Khẩn cấp' },
      { key: 'C', desc: 'Đổi góc nhìn (Cabin / Ngoài / Trên)' },
      { key: 'R', desc: 'Đưa xe về vị trí xuất phát' },
    ],
    b1Hint: 'Chạy tiến (số 4/D) hoặc chạy lùi (nhấn phím 2 về số R, nhả phanh tay Space, nhấn W để lùi nhanh hoặc S để phanh).',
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
      { key: 'W / ↑', desc: 'Throttle' },
      { key: 'S / ↓', desc: 'Brake' },
      { key: 'A / D or ← / →', desc: 'Steer left / right' },
      { key: '1 · 2 · 3 · 4', desc: 'Shift P · R (Reverse) · N · D' },
      { key: 'Space', desc: 'Toggle handbrake' },
      { key: 'Q / E / H', desc: 'Left / Right / Hazard lights' },
      { key: 'C', desc: 'Switch camera (1st / 3rd / Top)' },
      { key: 'R', desc: 'Reset to start position' },
    ],
    b1Hint: 'To reverse: press 2 (or click R), release handbrake (Space), and press W to reverse faster or S to brake.',
    releaseHandbrakePrompt: 'Handbrake engaged — Press Space or click here to start moving',
  },
};
