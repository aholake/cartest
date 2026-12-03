import { AlertOctagon, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function ExamPanel() {
  const { exam, language } = useSimStore();
  const isVi = language === 'vi';

  const displaySec =
    exam.mode === 'exam'
      ? Math.max(0, exam.maxTimeSec - exam.elapsedSec)
      : exam.elapsedSec;

  const scoreGood = exam.score >= 80;
  const recentEvents = exam.events.slice(0, 3);

  return (
    <div className="flex flex-col items-center gap-2">
      {/* Emergency Hazard Urgent Banner */}
      {exam.emergency.active && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border-2 border-rose-400 bg-rose-700/95 px-4 py-2 text-white shadow-[0_0_25px_rgba(244,63,94,0.85)] animate-pulse backdrop-blur-md">
          <AlertOctagon className="h-6 w-6 shrink-0 text-amber-300" />
          <div className="text-xs sm:text-sm font-black tracking-wide">
            {isVi
              ? 'TÌNH HUỐNG KHẨN CẤP! Đạp phanh dừng & bật đèn (H)!'
              : 'EMERGENCY! Stop car & press Hazard (H)!'}
          </div>
          <div className="rounded-lg bg-slate-950/70 px-2 py-0.5 font-mono text-sm font-black text-amber-300 tabular-nums">
            {exam.emergency.stoppedInTime
              ? isVi
                ? 'ĐANG GIỮ...'
                : 'HOLDING...'
              : `${Math.max(0, exam.emergency.remainingSec).toFixed(1)}s`}
          </div>
        </div>
      )}

      {/* Score + Timer + Active Prompt Pill */}
      <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-slate-950/80 px-4 py-2 backdrop-blur-md shadow-xl max-w-xl">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {isVi ? 'Điểm' : 'Score'}
          </span>
          <span
            className={`font-mono text-xl font-black tabular-nums ${
              scoreGood ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {exam.score}
          </span>
          <span className="text-[10px] text-slate-500">/100</span>
        </div>

        <div className="h-5 w-px bg-white/15" />

        <div className="flex items-center gap-1 text-xs font-mono font-bold text-slate-200 tabular-nums">
          <Clock className="h-3.5 w-3.5 text-sky-400" />
          <span>{formatTime(displaySec)}</span>
        </div>

        <div className="h-5 w-px bg-white/15" />

        <div className="text-xs font-semibold text-amber-200">
          {isVi ? exam.promptVi : exam.promptEn}
        </div>
      </div>

      {/* Recent Event Feed */}
      {recentEvents.length > 0 && (
        <div className="flex flex-col items-center gap-1">
          {recentEvents.map((ev) => (
            <div
              key={ev.id}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-md ${
                ev.kind === 'deduct' || ev.kind === 'disqualify'
                  ? 'border-rose-500/40 bg-rose-950/80 text-rose-200'
                  : ev.kind === 'pass'
                    ? 'border-emerald-500/40 bg-emerald-950/80 text-emerald-200'
                    : 'border-white/10 bg-slate-950/70 text-slate-300'
              }`}
            >
              {ev.kind === 'pass' ? (
                <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
              ) : ev.kind === 'deduct' || ev.kind === 'disqualify' ? (
                <ShieldAlert className="h-3 w-3 shrink-0 text-rose-400" />
              ) : null}
              <span>{isVi ? ev.reasonVi : ev.reasonEn}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
