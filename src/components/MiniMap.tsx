import { EXAM_STATION_ORDER } from '../sim/ExamEngine';
import {
  GREEN_ISLANDS,
  HILL_RAMP_SPEC,
  MAP_HEIGHT,
  MAP_WIDTH,
  PARKING_BAYS,
  RAILWAY_SPEC,
  S_CURVE_B1_POINTS,
  S_CURVE_C_POINTS,
  SPAWN_PRESETS,
} from '../sim/SaHinhLayout';
import { useSimStore } from '../store/useSimStore';

function pointsToSvgPath(pts: Array<{ x: number; z: number }>): string {
  return pts
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.z.toFixed(1)}`)
    .join(' ');
}

export function MiniMap() {
  const { telemetry, exam, language, jumpToStation } = useSimStore();
  const { position, headingDeg, signalPhase } = telemetry;
  const activeStationId = EXAM_STATION_ORDER[exam.currentStepIndex] ?? 'start';

  const nsColor =
    signalPhase.ns === 'green'
      ? '#22c55e'
      : signalPhase.ns === 'amber'
        ? '#f59e0b'
        : '#ef4444';
  const ewColor =
    signalPhase.ew === 'green'
      ? '#22c55e'
      : signalPhase.ew === 'amber'
        ? '#f59e0b'
        : '#ef4444';

  const pad = 4;
  const vbX = -MAP_WIDTH / 2 - pad;
  const vbY = -MAP_HEIGHT / 2 - pad;
  const vbW = MAP_WIDTH + pad * 2;
  const vbH = MAP_HEIGHT + pad * 2;

  return (
    <div className="pointer-events-auto rounded-xl border border-white/15 bg-slate-950/80 p-2 backdrop-blur-md shadow-xl w-64 sm:w-72">
      <div className="mb-1 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">
        <span>
          {language === 'vi' ? 'Sơ đồ Sa Hình (Nhấn số để tập)' : 'Sa Hinh Map (Click # to practice)'}
        </span>
      </div>

      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        className="w-full rounded-lg bg-slate-800/95 border border-white/10"
      >
        {/* Outer perimeter border */}
        <rect
          x={-MAP_WIDTH / 2 + 2}
          y={-MAP_HEIGHT / 2 + 2}
          width={MAP_WIDTH - 4}
          height={MAP_HEIGHT - 4}
          fill="none"
          stroke="#475569"
          strokeWidth={0.6}
        />

        {/* Lower-left S-curve grass block + curved roads */}
        <rect x={-58.5} y={5.5} width={52.5} height={34.5} fill="#3f6a34" rx={1.5} />
        <path
          d={pointsToSvgPath(S_CURVE_C_POINTS)}
          fill="none"
          stroke="#2d333d"
          strokeWidth={5.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={pointsToSvgPath(S_CURVE_B1_POINTS)}
          fill="none"
          stroke="#2d333d"
          strokeWidth={4.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Raised Green Islands */}
        {GREEN_ISLANDS.map((isl, idx) => (
          <rect
            key={idx}
            x={isl.x - isl.w / 2}
            y={isl.z - isl.l / 2}
            width={isl.w}
            height={isl.l}
            fill="#4d7c3f"
            stroke="#86efac"
            strokeOpacity={0.35}
            strokeWidth={0.4}
            rx={Math.min(2.2, isl.w * 0.32, isl.l * 0.32)}
          />
        ))}

        {/* Hill Ramp (Dốc cầu) */}
        <rect
          x={HILL_RAMP_SPEC.endX}
          y={HILL_RAMP_SPEC.z - HILL_RAMP_SPEC.width / 2}
          width={HILL_RAMP_SPEC.startX - HILL_RAMP_SPEC.endX}
          height={HILL_RAMP_SPEC.width}
          fill="#64748b"
          opacity={0.65}
        />
        <line
          x1={HILL_RAMP_SPEC.stopLineX}
          y1={HILL_RAMP_SPEC.z - 3.6}
          x2={HILL_RAMP_SPEC.stopLineX}
          y2={HILL_RAMP_SPEC.z + 3.6}
          stroke="#ffffff"
          strokeWidth={1.0}
        />

        {/* Start & Finish Lines */}
        <line x1={44} y1={-49} x2={44} y2={-41} stroke="#22c55e" strokeWidth={1.2} />
        <line x1={44} y1={-25} x2={44} y2={-17} stroke="#ef4444" strokeWidth={1.2} />

        {/* Railway Crossing */}
        <line
          x1={RAILWAY_SPEC.x - 4.2}
          y1={RAILWAY_SPEC.z - 0.5}
          x2={RAILWAY_SPEC.x + 4.2}
          y2={RAILWAY_SPEC.z - 0.5}
          stroke="#e2e8f0"
          strokeWidth={0.5}
        />
        <line
          x1={RAILWAY_SPEC.x - 4.2}
          y1={RAILWAY_SPEC.z + 0.5}
          x2={RAILWAY_SPEC.x + 4.2}
          y2={RAILWAY_SPEC.z + 0.5}
          stroke="#e2e8f0"
          strokeWidth={0.5}
        />

        {/* Parking Bays */}
        {[PARKING_BAYS.b1Vertical1, PARKING_BAYS.b1Vertical2].map((b, i) => (
          <rect
            key={i}
            x={b.x - b.w / 2}
            y={b.z - b.l / 2}
            width={b.w}
            height={b.l}
            fill="none"
            stroke="#facc15"
            strokeWidth={0.5}
          />
        ))}

        {/* Traffic Lights Status Dots */}
        <circle cx={-8.5} cy={-8.5} r={1.6} fill={nsColor} />
        <circle cx={8.5} cy={8.5} r={1.6} fill={nsColor} />
        <circle cx={8.5} cy={-8.5} r={1.6} fill={ewColor} />
        <circle cx={-8.5} cy={8.5} r={1.6} fill={ewColor} />

        {/* Clickable Station Markers (1..10) */}
        {SPAWN_PRESETS.map((st) => {
          const isActive = activeStationId === st.id;
          const isDone = exam.completedStations.includes(st.id);
          return (
            <g
              key={st.id}
              onClick={() => jumpToStation(st.id)}
              className="cursor-pointer"
            >
              <title>{language === 'vi' ? st.labelVi : st.labelEn}</title>
              <circle
                cx={st.x}
                cy={st.z}
                r={3.2}
                fill={
                  isActive ? '#0ea5e9' : isDone ? '#16a34a' : '#0f172a'
                }
                stroke={isActive ? '#ffffff' : isDone ? '#86efac' : '#94a3b8'}
                strokeWidth={0.7}
              />
              <text
                x={st.x}
                y={st.z + 1.25}
                textAnchor="middle"
                fontSize="3.6"
                fontWeight="bold"
                fill="#ffffff"
              >
                {st.number}
              </text>
            </g>
          );
        })}

        {/* Live Car Marker */}
        <g transform={`translate(${position.x}, ${position.z}) rotate(${-headingDeg})`}>
          <polygon
            points="0,-3.2 2.1,2.4 0,1.4 -2.1,2.4"
            fill="#ef4444"
            stroke="#ffffff"
            strokeWidth={0.65}
          />
        </g>
      </svg>
    </div>
  );
}
