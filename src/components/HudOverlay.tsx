import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  ClipboardCheck,
  Code2,
  ExternalLink,
  HelpCircle,
  Info,
  Languages,
  Map as MapIcon,
  MessageSquare,
  RotateCcw,
  Siren,
  User,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { LABELS } from '../i18n/labels';
import { SPAWN_PRESETS } from '../sim/SaHinhLayout';
import { useSimStore } from '../store/useSimStore';
import type { CameraMode, GearMode } from '../types/sim';
import { ExamPanel } from './ExamPanel';
import { MiniMap } from './MiniMap';
import { ResultModal } from './ResultModal';

const GEARS: GearMode[] = ['P', 'R', 'N', 'D'];
const CAMERAS: CameraMode[] = ['first', 'third', 'top'];

export function HudOverlay() {
  const {
    language,
    cameraMode,
    gear,
    handbrake,
    turnSignal,
    telemetry,
    activeSpawnId,
    simMode,
    soundEnabled,
    voiceEnabled,
    showHelp,
    showMiniMap,
    toggleLanguage,
    setCameraMode,
    setGear,
    toggleHandbrake,
    toggleTurnSignal,
    setVirtualPedal,
    triggerReset,
    jumpToStation,
    startExamMode,
    switchToPracticeMode,
    triggerManualHazard,
    setShowHelp,
    setShowMiniMap,
    toggleSound,
    toggleVoice,
  } = useSimStore();

  const [showAbout, setShowAbout] = useState(false);
  const t = LABELS[language];

  const leftActive =
    telemetry.signalBlinkOn &&
    (turnSignal === 'left' || turnSignal === 'hazard');
  const rightActive =
    telemetry.signalBlinkOn &&
    (turnSignal === 'right' || turnSignal === 'hazard');

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4">
      {/* Top Group: Toolbar + MiniMap / ExamPanel / Controls (kept near top so windshield & mirrors stay clear) */}
      <div className="flex flex-col gap-2">
        {/* Top Bar */}
        <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="rounded-xl border border-white/15 bg-slate-950/75 px-3.5 py-2 backdrop-blur-md shadow-lg">
            <div className="text-sm font-bold tracking-wide text-white sm:text-base">
              {t.title}
            </div>
            <div className="text-[11px] font-medium text-emerald-400">
              {t.phaseTag}
            </div>
          </div>

          {/* Mode Switcher: Practice vs Exam */}
          <div className="flex items-center rounded-xl border border-white/15 bg-slate-950/80 p-1 backdrop-blur-md shadow-lg">
            <button
              type="button"
              onClick={switchToPracticeMode}
              className={`cursor-pointer flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                simMode === 'practice'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              {language === 'vi' ? 'Luyện tập' : 'Practice'}
            </button>
            <button
              type="button"
              onClick={startExamMode}
              className={`cursor-pointer flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                simMode === 'exam'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              {language === 'vi' ? 'Thi sát hạch' : 'Exam Mode'}
            </button>
          </div>

          {/* Station Quick-Jump Selector (Practice Mode) */}
          {simMode === 'practice' && (
            <>
              <select
                aria-label="Select station"
                value={activeSpawnId}
                onChange={(e) => jumpToStation(e.target.value)}
                className="cursor-pointer rounded-xl border border-white/15 bg-slate-950/80 px-3 py-2 text-xs font-semibold text-sky-300 backdrop-blur-md shadow-lg outline-none hover:border-sky-400/50"
              >
                {SPAWN_PRESETS.map((st) => (
                  <option key={st.id} value={st.id} className="bg-slate-900 text-white">
                    {language === 'vi' ? st.labelVi : st.labelEn}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={triggerManualHazard}
                title={
                  language === 'vi'
                    ? 'Kích hoạt thử tình huống khẩn cấp'
                    : 'Trigger test emergency hazard'
                }
                className="cursor-pointer flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-950/80 px-2.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-900/90 backdrop-blur-md"
              >
                <Siren className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">
                  {language === 'vi' ? 'Thử Khẩn cấp' : 'Test Hazard'}
                </span>
              </button>
            </>
          )}
        </div>

        {/* Camera Switcher & Actions */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/75 p-1.5 backdrop-blur-md shadow-lg">
          <Camera className="mx-1.5 h-4 w-4 text-slate-400" />
          {CAMERAS.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setCameraMode(mode)}
              className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                cameraMode === mode
                  ? 'bg-sky-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              {t.cameras[mode]}
            </button>
          ))}

          <div className="mx-1 h-5 w-px bg-white/15" />

          <button
            type="button"
            onClick={triggerReset}
            title={t.resetCar}
            className="cursor-pointer flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{t.resetCar}</span>
          </button>

          <button
            type="button"
            onClick={toggleLanguage}
            className="cursor-pointer flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-white/20"
          >
            <Languages className="h-3.5 w-3.5" />
            {language.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
            className={`cursor-pointer rounded-lg p-1.5 transition ${
              soundEnabled
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:bg-white/10'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleVoice}
            title={voiceEnabled ? 'Mute Voice Cues' : 'Enable Voice Cues'}
            className={`cursor-pointer rounded-lg p-1.5 transition ${
              voiceEnabled
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-slate-400 hover:bg-white/10'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowMiniMap(!showMiniMap)}
            title="Toggle Mini-Map"
            className={`cursor-pointer rounded-lg p-1.5 transition ${
              showMiniMap
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <MapIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showHelp;
              setShowHelp(next);
              if (next) setShowAbout(false);
            }}
            title={t.controlsTitle}
            className={`cursor-pointer rounded-lg p-1.5 transition ${
              showHelp
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !showAbout;
              setShowAbout(next);
              if (next && showHelp) setShowHelp(false);
            }}
            title={language === 'vi' ? 'Thông tin dự án' : 'About'}
            className={`cursor-pointer flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
              showAbout
                ? 'bg-violet-500/25 text-violet-200'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Info className="h-4 w-4" />
            <span>About</span>
          </button>
        </div>
      </div>

      {/* Middle Row: MiniMap (left), Exam Panel (center), Controls / About Card (right) */}
      <div className="flex items-start justify-between gap-3">
        <div className="shrink-0">{showMiniMap && <MiniMap />}</div>
        <div className="flex-1 flex justify-center">
          <ExamPanel />
        </div>
        <div className="shrink-0">
          {showAbout && (
            <div className="pointer-events-auto w-64 rounded-xl border border-white/15 bg-slate-950/85 p-3.5 text-xs text-slate-200 backdrop-blur-md shadow-xl">
              <div className="mb-2 flex items-center justify-between font-bold text-white">
                <span className="flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 text-violet-400" />
                  <span>About</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAbout(false)}
                  className="cursor-pointer text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-2.5">
                <div>
                  <div className="font-semibold text-white">{t.title}</div>
                  <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    <Code2 className="h-3 w-3" />
                    <span>Open Source</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-2.5 py-2 text-slate-200">
                  <User className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span>
                    Developed by <strong className="text-white">Loc Vo</strong>
                  </span>
                </div>

                <a
                  href="https://github.com/aholake/cartest"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 font-medium text-sky-300 transition hover:border-sky-400/50 hover:bg-sky-500/15 hover:text-sky-200"
                >
                  <span className="truncate">github.com/aholake/cartest</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </div>
          )}
          {showHelp && (
          <div className="pointer-events-auto rounded-xl border border-white/15 bg-slate-950/80 p-3 text-xs text-slate-200 backdrop-blur-md shadow-xl max-w-xs">
            <div className="mb-1.5 flex items-center justify-between font-bold text-white">
              <span>{t.controlsTitle}</span>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="cursor-pointer text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="space-y-1">
              {t.controlsList.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3"
                >
                  <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                    {item.key}
                  </kbd>
                  <span className="text-right text-slate-300">{item.desc}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 border-t border-white/10 pt-2 text-[11px] leading-relaxed text-amber-200/90">
              {t.b1Hint}
            </p>
          </div>
          )}
        </div>
      </div>
      </div>

      <ResultModal />

      {/* Bottom HUD Cluster */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* Bottom Left: Signals + Touch Steer */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/80 p-2 backdrop-blur-md">
            <button
              type="button"
              onClick={() => toggleTurnSignal('left')}
              title={t.signalLeft}
              className={`cursor-pointer flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                leftActive
                  ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.8)]'
                  : turnSignal === 'left'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <ArrowLeft className="h-4 w-4" /> Q
            </button>

            <button
              type="button"
              onClick={() => toggleTurnSignal('hazard')}
              title={t.hazard}
              className={`cursor-pointer flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                turnSignal === 'hazard' && telemetry.signalBlinkOn
                  ? 'bg-amber-500 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.8)]'
                  : turnSignal === 'hazard'
                    ? 'bg-amber-950 text-amber-300 border border-amber-500/40'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <AlertTriangle className="h-4 w-4" /> H
            </button>

            <button
              type="button"
              onClick={() => toggleTurnSignal('right')}
              title={t.signalRight}
              className={`cursor-pointer flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                rightActive
                  ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.8)]'
                  : turnSignal === 'right'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
              }`}
            >
              E <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* Virtual Steer Buttons (for mouse/touch + Autoplay highlight) */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={() => setVirtualPedal('steerLeft', true)}
              onPointerUp={() => setVirtualPedal('steerLeft', false)}
              onPointerLeave={() => setVirtualPedal('steerLeft', false)}
              className={`cursor-pointer rounded-xl border px-4 py-2.5 text-xs font-bold backdrop-blur-md transition ${
                telemetry.steeringAngle > 0.18
                  ? 'border-sky-300 bg-sky-500 text-slate-950'
                  : 'border-white/15 bg-slate-950/80 text-slate-200 active:bg-sky-500 active:text-slate-950'
              }`}
            >
              ◀ {t.steerLeft}
            </button>
            <button
              type="button"
              onPointerDown={() => setVirtualPedal('steerRight', true)}
              onPointerUp={() => setVirtualPedal('steerRight', false)}
              onPointerLeave={() => setVirtualPedal('steerRight', false)}
              className={`cursor-pointer rounded-xl border px-4 py-2.5 text-xs font-bold backdrop-blur-md transition ${
                telemetry.steeringAngle < -0.18
                  ? 'border-sky-300 bg-sky-500 text-slate-950'
                  : 'border-white/15 bg-slate-950/80 text-slate-200 active:bg-sky-500 active:text-slate-950'
              }`}
            >
              {t.steerRight} ▶
            </button>
          </div>
        </div>

        {/* Bottom Center: Digital Speedometer & Telemetry */}
        <div className="flex flex-col items-center gap-2">
          {gear === 'P' && telemetry.speedKmh < 1 && (
            <button
              type="button"
              onClick={() => setGear('D')}
              className="pointer-events-auto cursor-pointer rounded-full border border-amber-300/60 bg-amber-500/95 px-3.5 py-1 text-[11px] font-bold text-slate-950 shadow-lg backdrop-blur-md hover:bg-amber-400"
            >
              {language === 'vi'
                ? 'Đang ở số P — Nhấn phím 4 (hoặc bấm vào đây) để vào số D'
                : 'In Park (P) — Press 4 (or click here) to shift to D'}
            </button>
          )}
          {handbrake && gear !== 'P' && telemetry.speedKmh < 1 && (
            <button
              type="button"
              onClick={toggleHandbrake}
              className="pointer-events-auto cursor-pointer rounded-full border border-rose-400/50 bg-rose-600/90 px-3.5 py-1 text-[11px] font-bold text-white shadow-lg backdrop-blur-md hover:bg-rose-500 animate-pulse"
            >
              🅿 {t.releaseHandbrakePrompt}
            </button>
          )}
          <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-slate-950/80 px-5 py-2.5 backdrop-blur-md shadow-xl">
          <div className="text-center">
            <div className="font-mono text-3xl font-black leading-none text-white tabular-nums">
              {Math.round(telemetry.speedKmh)}
            </div>
            <div className="mt-0.5 text-[10px] font-bold tracking-widest text-slate-400">
              {t.speedUnit}
            </div>
          </div>

          <div className="h-9 w-px bg-white/15" />

          <div className="w-28 space-y-1">
            <div className="flex justify-between text-[10px] font-semibold text-slate-300">
              <span>RPM</span>
              <span className="font-mono tabular-nums">
                {Math.round(telemetry.rpm)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-75 ${
                  telemetry.rpm > 4500 ? 'bg-rose-500' : 'bg-sky-400'
                }`}
                style={{
                  width: `${Math.min(100, (telemetry.rpm / 6500) * 100)}%`,
                }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>{t.slope}</span>
              <span className="font-mono tabular-nums text-amber-300">
                {telemetry.slopePitchDeg.toFixed(1)}°
              </span>
            </div>
          </div>
          </div>
        </div>

        {/* Bottom Right: B1 Gear Selector (P/R/N/D), Handbrake, Pedals */}
        <div className="pointer-events-auto flex items-end gap-2.5">
          {/* Handbrake & Gear Shifter */}
          <div className="flex flex-col gap-2 rounded-xl border border-white/15 bg-slate-950/80 p-2 backdrop-blur-md">
            <button
              type="button"
              onClick={toggleHandbrake}
              className={`cursor-pointer flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                handbrake
                  ? 'bg-rose-600 text-white shadow-[0_0_10px_rgba(225,29,72,0.7)]'
                  : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
              }`}
            >
              <span>
                🅿 {t.handbrake} {handbrake ? `· ${t.handbrakeOn}` : ''}
              </span>
              <kbd className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[9px] text-white/80">
                Space
              </kbd>
            </button>

            <div className="grid grid-cols-4 gap-1">
              {GEARS.map((g, idx) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGear(g)}
                  className={`cursor-pointer flex flex-col items-center rounded-lg px-2.5 py-1 font-mono leading-tight transition ${
                    gear === g
                      ? g === 'R'
                        ? 'bg-rose-500 text-white shadow'
                        : g === 'D'
                          ? 'bg-emerald-500 text-slate-950 shadow'
                          : 'bg-amber-400 text-slate-950 shadow'
                      : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                  }`}
                >
                  <span className="text-sm font-black">{g}</span>
                  <span
                    className={`text-[9px] font-bold ${
                      gear === g ? 'opacity-80' : 'text-slate-500'
                    }`}
                  >
                    {idx + 1}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Virtual Brake & Gas Pedals */}
          <div className="flex items-end gap-1.5 rounded-xl border border-white/15 bg-slate-950/80 p-2 backdrop-blur-md">
            <button
              type="button"
              onPointerDown={() => setVirtualPedal('brake', true)}
              onPointerUp={() => setVirtualPedal('brake', false)}
              onPointerLeave={() => setVirtualPedal('brake', false)}
              className={`cursor-pointer flex h-14 w-14 flex-col items-center justify-center rounded-lg border text-xs font-bold transition ${
                telemetry.brake > 0.1
                  ? 'border-rose-400 bg-rose-600 text-white'
                  : 'border-white/10 bg-slate-800 text-slate-200'
              }`}
            >
              <span>{t.brake}</span>
              <span className="text-[10px] opacity-70">S / ↓</span>
            </button>

            <button
              type="button"
              onPointerDown={() => setVirtualPedal('throttle', true)}
              onPointerUp={() => setVirtualPedal('throttle', false)}
              onPointerLeave={() => setVirtualPedal('throttle', false)}
              className={`cursor-pointer flex h-16 w-14 flex-col items-center justify-center rounded-lg border text-xs font-bold transition ${
                telemetry.throttle > 0.1
                  ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                  : 'border-white/10 bg-slate-800 text-slate-200'
              }`}
            >
              <span>{t.gas}</span>
              <span className="text-[10px] opacity-70">W / ↑</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
