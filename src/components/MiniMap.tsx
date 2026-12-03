import { EXAM_STATION_ORDER } from '../sim/ExamEngine';
import {
  ACCEL_ZONE_SPEC,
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
          {language === 'vi'
            ? 'Sơ đồ Sa Hình (Nhấn số để tập)'
            : 'Sa Hinh Map (Click # to practice)'}
        </span>
      </div>

      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        className="w-full rounded-lg bg-slate-800/95 border border-white/10"
      >
        {/* Outer perimeter border */}
        <rect
          x={-66}
          y={-49}
          width={132}
          height={98}
          fill="none"
          stroke="#475569"
          strokeWidth={0.6}
        />

        {/* Top-Right S-curve grass block + curved lanes */}
        <rect x={7.0} y={-39.8} width={49.0} height={33.0} fill="#3f6a34" rx={2.2} />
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
          strokeWidth={4.6}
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

        {/* Admin Building on Bottom-Left */}
        <rect x={-49} y={29.4} width={18} height={5.2} fill="#991b1b" rx={0.8} />

        {/* Hill Ramp (Dốc cầu) on Bottom Straight */}
        <rect
          x={HILL_RAMP_SPEC.startX}
          y={HILL_RAMP_SPEC.z - HILL_RAMP_SPEC.width / 2}
          width={HILL_RAMP_SPEC.endX - HILL_RAMP_SPEC.startX}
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
        <line x1={-30} y1={40.2} x2={-30} y2={47.8} stroke="#22c55e" strokeWidth={1.2} />
        <line x1={-42} y1={40.2} x2={-42} y2={47.8} stroke="#ef4444" strokeWidth={1.2} />

        {/* Railway Crossing on East Straight */}
        <line
          x1={RAILWAY_SPEC.x - 4.2}
          y1={RAILWAY_SPEC.z - 0.55}
          x2={RAILWAY_SPEC.x + 4.2}
          y2={RAILWAY_SPEC.z - 0.55}
          stroke="#e2e8f0"
          strokeWidth={0.55}
        />
        <line
          x1={RAILWAY_SPEC.x - 4.2}
          y1={RAILWAY_SPEC.z + 0.55}
          x2={RAILWAY_SPEC.x + 4.2}
          y2={RAILWAY_SPEC.z + 0.55}
          stroke="#e2e8f0"
          strokeWidth={0.55}
        />

        {/* Top Accel zone markers */}
        <line
          x1={ACCEL_ZONE_SPEC.startX}
          y1={ACCEL_ZONE_SPEC.z - 3.6}
          x2={ACCEL_ZONE_SPEC.startX}
          y2={ACCEL_ZONE_SPEC.z + 3.6}
          stroke="#ef4444"
          strokeWidth={0.7}
        />
        <line
          x1={ACCEL_ZONE_SPEC.endX}
          y1={ACCEL_ZONE_SPEC.z - 3.6}
          x2={ACCEL_ZONE_SPEC.endX}
          y2={ACCEL_ZONE_SPEC.z + 3.6}
          stroke="#ef4444"
          strokeWidth={0.7}
        />

        {/* Parking Bays 7a (Vertical) & 7b (Parallel) */}
        <rect
          x={PARKING_BAYS.vertical.x - PARKING_BAYS.vertical.w / 2}
          y={PARKING_BAYS.vertical.z - PARKING_BAYS.vertical.l / 2}
          width={PARKING_BAYS.vertical.w}
          height={PARKING_BAYS.vertical.l}
          fill="none"
          stroke="#facc15"
          strokeWidth={0.55}
        />
        <rect
          x={PARKING_BAYS.parallel.x - PARKING_BAYS.parallel.w / 2}
          y={PARKING_BAYS.parallel.z - PARKING_BAYS.parallel.l / 2}
          width={PARKING_BAYS.parallel.w}
          height={PARKING_BAYS.parallel.l}
          fill="none"
          stroke="#facc15"
          strokeWidth={0.55}
        />

        {/* Traffic Lights Status Dots */}
        <circle cx={-7.5} cy={-7.5} r={1.6} fill={nsColor} />
        <circle cx={7.5} cy={7.5} r={1.6} fill={nsColor} />
        <circle cx={7.5} cy={-7.5} r={1.6} fill={ewColor} />
        <circle cx={-7.5} cy={7.5} r={1.6} fill={ewColor} />

        {/* Clickable Station Markers */}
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
                fill={isActive ? '#0ea5e9' : isDone ? '#16a34a' : '#0f172a'}
                stroke={isActive ? '#ffffff' : isDone ? '#86efac' : '#94a3b8'}
                strokeWidth={0.7}
              />
              <text
                x={st.x}
                y={st.z + 1.15}
                textAnchor="middle"
                fontSize={st.number.length > 1 ? '2.8' : '3.4'}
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
