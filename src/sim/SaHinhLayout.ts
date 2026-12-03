export interface Point2D {
  x: number;
  z: number;
}

export interface SpawnPreset {
  id: string;
  number: number;
  labelVi: string;
  labelEn: string;
  x: number;
  y: number;
  z: number;
  headingDeg: number;
}

export interface RectArea {
  x: number; // center X
  z: number; // center Z
  w: number; // width along X
  l: number; // length along Z
}

export interface TrafficLightSpec {
  id: string;
  axis: 'ns' | 'ew';
  x: number;
  z: number;
  rotY: number;
}

/**
 * Master coordinate layout for the standard Vietnam "Sơ đồ thi thực hành trên sân"
 * scaled to 144m (X: -72..+72) x 108m (Z: -54..+54).
 *
 * Orientation:
 *   -Z = North (Top of diagram: Xuất phát -> Dốc cầu)
 *   +Z = South (Bottom of diagram: Tăng tốc độ)
 *   -X = West  (Left of diagram: Vệt bánh xe, Đường vòng quanh co, Đường sắt)
 *   +X = East  (Right of diagram: Xuất phát, Kết thúc, Ghép xe)
 */
export const MAP_WIDTH = 144;
export const MAP_HEIGHT = 108;

/**
 * Raised green islands with concrete curbs, matching the standard Sa Hinh layout.
 * Lower-left quadrant (S-curve islands) is generated procedurally around S_CURVE_B1_POINTS / S_CURVE_C_POINTS.
 */
export const GREEN_ISLANDS: RectArea[] = [
  // Top-right pocket: separates Start straight (Z=-45) from Finish lane (Z=-21)
  { x: 32.0, z: -33.0, w: 52.0, l: 15.0 },
  // Top-right pocket: separates Finish lane (Z=-21) from East arm (Z=0)
  { x: 32.0, z: -11.0, w: 52.0, l: 11.0 },

  // Upper-left quadrant: around Station 4 (B1/B2 Vệt bánh xe & 90° + Hạng C)
  { x: -32.5, z: -37.55, w: 52.0, l: 5.9 },
  { x: -17.25, z: -29.2, w: 21.5, l: 10.8 },
  { x: -46.15, z: -21.7, w: 24.7, l: 15.4 },
  { x: -17.4, z: -16.1, w: 21.2, l: 4.2 },
  { x: -34.0, z: -6.7, w: 49.0, l: 3.0 },

  // Lower-right quadrant: Hạng C bay framing (X: +5.5..+34.5)
  { x: 9.5, z: 22.75, w: 8.0, l: 34.5 },
  { x: 24.0, z: 9.25, w: 21.0, l: 7.5 },
  { x: 31.75, z: 26.5, w: 5.5, l: 27.0 },

  // Lower-right quadrant: Hạng B1/B2 parking bays (X: +42.5..+58)
  { x: 50.25, z: 9.5, w: 15.5, l: 8.0 },
  { x: 46.5, z: 23.0, w: 8.0, l: 9.0 },
  { x: 50.25, z: 36.25, w: 15.5, l: 7.5 },
  { x: 54.25, z: 16.5, w: 7.5, l: 6.0 },
  { x: 54.25, z: 29.5, w: 7.5, l: 6.0 },
];

/**
 * B1/B2 S-Curve centerline points (Station 6: Đường vòng quanh co).
 * Enters from the West arm (Z = +3, X = -14) winding smoothly through the
 * bottom-left quadrant and exiting onto the lower-middle lane (Z = +37, X = -26).
 */
export const S_CURVE_B1_POINTS: Point2D[] = [
  { x: -13.5, z: 4.5 },
  { x: -14.5, z: 12.5 },
  { x: -23.5, z: 17.5 },
  { x: -30.5, z: 23.0 },
  { x: -24.5, z: 30.5 },
  { x: -22.5, z: 38.5 },
];

/**
 * Wider Hạng C S-curve beside B1/B2 (rendered for map completeness).
 */
export const S_CURVE_C_POINTS: Point2D[] = [
  { x: -34.0, z: 4.5 },
  { x: -36.5, z: 13.0 },
  { x: -46.5, z: 18.5 },
  { x: -50.5, z: 26.5 },
  { x: -42.5, z: 33.5 },
  { x: -41.5, z: 39.5 },
];

/**
 * Station 4 (B1/B2): Vệt bánh xe & Đường hẹp vuông góc centerline.
 * Enters from top-left perimeter heading East at Z = -32, makes two 90-degree
 * turns (North/South zig-zag), and exits South into the center corridor.
 */
export const RIGHT_ANGLE_B1_CORRIDOR: Array<{ x1: number; z1: number; x2: number; z2: number; width: number }> = [
  // Wheel-track horizontal entry (Eastbound)
  { x1: -59, z1: -32, x2: -29, z2: -32, width: 4.2 },
  // 90° Left (Northbound)
  { x1: -31, z1: -34, x2: -31, z2: -19, width: 4.2 },
  // 90° Right (Eastbound)
  { x1: -33, z1: -21, x2: -2, z2: -21, width: 4.2 },
  // 90° Right (Southbound into Ngã tư North arm)
  { x1: -4, z1: -23, x2: -4, z2: -9, width: 4.6 },
];

/**
 * Station 3: Dốc cầu (Slope ramp) along top straight (X: +8 -> -24, Z = -45).
 */
export const HILL_RAMP_SPEC = {
  z: -45,
  width: 7.4,
  startX: 8.5, // Foot of hill (East side)
  crestStartX: -0.5,
  crestEndX: -6.5,
  endX: -15.5, // Foot of hill (West side)
  height: 1.45,
  stopLineX: 1.8, // Stop line painted on the uphill incline ("ngang dốc")
};

/**
 * Station 7: Parking bays (Ghép xe vào nơi đỗ).
 */
export const PARKING_BAYS = {
  // B1/B2 Perpendicular bay #1 (upper right pocket, opening West into bay corridor)
  b1Vertical1: { x: 47.0, z: 16.0, w: 5.4, l: 2.8, entryDir: 'west' as const },
  // B1/B2 Perpendicular bay #2 (lower right pocket, opening West)
  b1Vertical2: { x: 47.0, z: 30.0, w: 5.4, l: 2.8, entryDir: 'west' as const },
  // Hạng C bay (center-right)
  cBay: { x: 22.0, z: 22.0, w: 3.8, l: 8.5 },
};

/**
 * Station 5: 4-way signalized intersection centered at (0, 0).
 */
export const INTERSECTION_CENTER = { x: 0, z: 0, halfSize: 9.0 };

export const TRAFFIC_LIGHTS: TrafficLightSpec[] = [
  // Controls Northbound & Southbound arms
  { id: 'tl-north', axis: 'ns', x: -8.6, z: -9.2, rotY: 0 },
  { id: 'tl-south', axis: 'ns', x: 8.6, z: 9.2, rotY: Math.PI },
  // Controls Eastbound & Westbound arms
  { id: 'tl-east', axis: 'ew', x: 9.2, z: -8.6, rotY: -Math.PI / 2 },
  { id: 'tl-west', axis: 'ew', x: -9.2, z: 8.6, rotY: Math.PI / 2 },
];

/**
 * Station 8: Railway crossing on the West perimeter straight.
 */
export const RAILWAY_SPEC = {
  x: -63.0,
  z: 22.0,
  width: 8.4,
};

/**
 * Quick-jump spawn presets matching every numbered station on the diagram.
 * Heading convention (local -Z forward):
 *   0° = North (-Z), 90° = West (-X), 180° = South (+Z), 270° = East (+X).
 */
export const SPAWN_PRESETS: SpawnPreset[] = [
  {
    id: 'start',
    number: 1,
    labelVi: '1. Xuất phát',
    labelEn: '1. Start Line',
    x: 49.5,
    y: 0.72,
    z: -45,
    headingDeg: 90, // Facing West (-X) toward XUẤT PHÁT gantry
  },
  {
    id: 'pedestrian',
    number: 2,
    labelVi: '2. Người đi bộ',
    labelEn: '2. Pedestrian Stop',
    x: 28,
    y: 0.72,
    z: -45,
    headingDeg: 90,
  },
  {
    id: 'hill',
    number: 3,
    labelVi: '3. Khởi hành ngang dốc',
    labelEn: '3. Hill Start',
    x: 13,
    y: 0.72,
    z: -45,
    headingDeg: 90,
  },
  {
    id: 'wheeltrack',
    number: 4,
    labelVi: '4. Vệt bánh xe & Vuông góc',
    labelEn: '4. Wheel Track & 90°',
    x: -63,
    y: 0.72,
    z: -38,
    headingDeg: 180, // Facing South (+Z) before turning into B1/B2 lane
  },
  {
    id: 'intersection',
    number: 5,
    labelVi: '5. Ngã tư đèn tín hiệu',
    labelEn: '5. Traffic Lights',
    x: -2.2,
    y: 0.72,
    z: -16,
    headingDeg: 180, // Approaching intersection Southbound
  },
  {
    id: 'scurve',
    number: 6,
    labelVi: '6. Đường vòng quanh co',
    labelEn: '6. S-Curve',
    x: -13.5,
    y: 0.72,
    z: 2.0,
    headingDeg: 180, // Entering B1/B2 S-curve Southbound
  },
  {
    id: 'parking',
    number: 7,
    labelVi: '7. Ghép xe vào nơi đỗ',
    labelEn: '7. Bay Parking',
    x: 37.5,
    y: 0.72,
    z: 24.0,
    headingDeg: 0, // Facing North inside B1/B2 parking corridor
  },
  {
    id: 'railway',
    number: 8,
    labelVi: '8. Đường sắt',
    labelEn: '8. Railway Crossing',
    x: -63.0,
    y: 0.72,
    z: 10.0,
    headingDeg: 180, // Heading South toward railway
  },
  {
    id: 'accel',
    number: 9,
    labelVi: '9. Tăng tốc đường thẳng',
    labelEn: '9. Speed & Gear Shift',
    x: -36.0,
    y: 0.72,
    z: 45.5,
    headingDeg: 270, // Heading East (+X) along acceleration straight
  },
  {
    id: 'finish',
    number: 10,
    labelVi: '10. Về đích (Kết thúc)',
    labelEn: '10. Finish Line',
    x: 16.0,
    y: 0.72,
    z: -21.0,
    headingDeg: 270, // Heading East toward Kết thúc line
  },
];
