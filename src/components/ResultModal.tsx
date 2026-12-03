import { Award, RotateCcw, Wrench, XCircle } from 'lucide-react';
import { EXAM_STATION_ORDER } from '../sim/ExamEngine';
import { useSimStore } from '../store/useSimStore';

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function ResultModal() {
  const { exam, language, startExamMode, switchToPracticeMode } = useSimStore();

  if (exam.status !== 'passed' && exam.status !== 'failed') {
    return null;
  }

  const isVi = language === 'vi';
  const passed = exam.status === 'passed';

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          {passed ? (
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Award className="h-7 w-7" />
            </div>
          ) : (
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
              <XCircle className="h-7 w-7" />
            </div>
          )}

          <div>
            <h2
              className={`text-xl font-black ${
                passed ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {passed
                ? isVi
                  ? 'ĐẠT KỲ THI SÁT HẠCH B1'
                  : 'B1 DRIVING EXAM PASSED'
                : isVi
                  ? 'CHƯA ĐẠT KỲ THI SÁT HẠCH'
                  : 'B1 DRIVING EXAM FAILED'}
            </h2>
            <p className="text-xs text-slate-400">
              {isVi
                ? 'Điểm đạt yêu cầu: tối thiểu 80 / 100 điểm trong 18 phút'
                : 'Pass requirement: at least 80 / 100 points within 18 minutes'}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3 text-center">
            <div className="text-[11px] text-slate-400">
              {isVi ? 'Điểm số' : 'Final Score'}
            </div>
            <div
              className={`mt-0.5 font-mono text-2xl font-black ${
                passed ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {exam.score}/100
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3 text-center">
            <div className="text-[11px] text-slate-400">
              {isVi ? 'Thời gian' : 'Time'}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-black text-white">
              {formatTime(exam.elapsedSec)}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3 text-center">
            <div className="text-[11px] text-slate-400">
              {isVi ? 'Bài đã qua' : 'Stations'}
            </div>
            <div className="mt-0.5 font-mono text-2xl font-black text-sky-400">
              {exam.completedStations.length}/{EXAM_STATION_ORDER.length}
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            {isVi ? 'Nhật ký bài thi' : 'Exam Event Log'}
          </div>
          <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/70 p-2.5">
            {exam.events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span
                  className={
                    ev.kind === 'deduct' || ev.kind === 'disqualify'
                      ? 'text-rose-300'
                      : ev.kind === 'pass'
                        ? 'text-emerald-300'
                        : 'text-slate-300'
                  }
                >
                  {isVi ? ev.reasonVi : ev.reasonEn}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {formatTime(ev.timeSec)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            onClick={switchToPracticeMode}
            className="cursor-pointer flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
          >
            <Wrench className="h-4 w-4" />
            {isVi ? 'Chế độ Luyện tập' : 'Practice Mode'}
          </button>
          <button
            type="button"
            onClick={startExamMode}
            className="cursor-pointer flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
          >
            <RotateCcw className="h-4 w-4" />
            {isVi ? 'Thi lại ngay' : 'Retry Exam'}
          </button>
        </div>
      </div>
    </div>
  );
}
