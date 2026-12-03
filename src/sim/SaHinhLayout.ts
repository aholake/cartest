export interface Point2D {
  x: number;
  z: number;
}

export interface SpawnPreset {
  id: string;
  number: string;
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
 * Master coordinate layout (144m x 108m, X: -72..+72, Z: -54..+54)
 * matching the real-world 4-quadrant satellite layout & user diagrams:
 *   - Bottom-Left: Admin area, 1. Xuất phát (→), 2. Người đi bộ, 3. Dốc cầu, 10. Kết thúc
 *   - Bottom-Right: Simplified 4. Vệt bánh xe & Đường vuông góc (Z-corridor)
 *   - Center: 5. Ngã tư có tín hiệu đèn
 *   - Top-Right: 6. Đường vòng quanh co (S-curves)
 *   - Top-Left: Simplified 7a. Ghép dọc (bottom) & 7b. Ghép ngang (top)
 *   - East Perimeter: 8. Giao đường sắt (↑)
 *   - Top Straight: 9. Tăng tốc độ (←) -> Top-Left -> West edge (↓) -> Finish
 */
export const MAP_WIDTH = 144;
export const MAP_HEIGHT = 108;

/**
 * Raised green islands with rounded corners and anti-climb concrete curbs.
 * Top-Right (6. Đường vòng quanh co) is built separately as a curved grass block.
 */
export const GREEN_ISLANDS: RectArea[] = [
  // Top-Left Quadrant (Khu 7): leaves 7a Ghép dọc (-40.5..-35.0, Z:-16.5..-6.8)
  // and 7b Ghép ngang (-40.5..-22.5, Z:-39.8..-32.5) cleanly open
  { x: -48.0, z: -23.3, w: 15.0, l: 33.0 }, // TL-LeftWall (X:-55.5..-40.5)
  { x: -31.5, z: -24.5, w: 18.0, l: 16.0 }, // TL-CenterCore (X:-40.5..-22.5, Z:-32.5..-16.5)
  { x: -21.0, z: -19.65, w: 28.0, l: 25.7 }, // TL-RightWall (X:-35.0..-7.0, Z:-32.5..-6.8)
  { x: -14.75, z: -36.15, w: 15.5, l: 7.3 }, // TL-TopRight (X:-22.5..-7.0, Z:-39.8..-32.5)

  // Bottom-Right Quadrant (Simplified Bài 4 Z-corridor per user diagram)
  { x: 31.5, z: 9.9, w: 49.0, l: 6.2 }, // BR-TopBar (X:+7..+56, Z:+6.8..+13.0)
  { x: 14.25, z: 20.5, w: 14.5, l: 15.0 }, // BR-LeftBlock (X:+7..+21.5, Z:+13.0..+28.0)
  { x: 41.75, z: 26.0, w: 28.5, l: 15.6 }, // BR-RightBlock (X:+27.5..+56, Z:+18.2..+33.8)
  { x: 31.5, z: 36.8, w: 49.0, l: 6.0 }, // BR-BottomBar (X:+7..+56, Z:+33.8..+39.8)

  // Bottom-Left Quadrant: green oval above Admin buildings & Start/Finish straight
  { x: -30.5, z: 13.4, w: 47.0, l: 13.2 }, // BL-Oval (X:-54..-7, Z:+6.8..+20.0)
];

/**
 * Station 6 (Top-Right): Đường vòng quanh co (S-Curve B1/B2 & C).
 * Enters from Top straight (Z = -39.8) heading South, exits onto East arm (Z = -3.0).
 */
export const S_CURVE_B1_POINTS: Point2D[] = [
  { x: 18.0, z: -39.8 },
  { x: 17.5, z: -33.0 },
  { x: 26.5, z: -27.5 },
  { x: 25.5, z: -20.5 },
  { x: 15.5, z: -15.5 },
  { x: 16.0, z: -7.5 },
];

export const S_CURVE_C_POINTS: Point2D[] = [
  { x: 36.5, z: -39.8 },
  { x: 36.0, z: -32.5 },
  { x: 47.0, z: -26.5 },
  { x: 46.0, z: -19.0 },
  { x: 35.5, z: -14.0 },
  { x: 36.0, z: -7.5 },
];

/**
 * Station 4 (Bottom-Right): Vệt bánh xe & Đường hẹp vuông góc (simplified Z-corridor).
 */
export const WHEEL_TRACK_Z = 15.6;
export const WHEEL_TRACK_X_RANGE = { min: 31.0, max: 48.0 };

/**
 * Station 3: Dốc cầu (Slope ramp) along bottom straight (Z = +44.0), heading East (+X).
 */
export const HILL_RAMP_SPEC = {
  z: 44.0,
  width: 7.4,
  startX: 7.5, // Foot of uphill slope (West side)
  crestStartX: 16.5,
  crestEndX: 22.5,
  endX: 31.5, // Foot of downhill slope (East side)
  height: 1.45,
  stopLineX: 14.2, // Wide white stop line on the uphill incline ("ngang dốc")
};

/**
 * Station 7a & 7b: Parking bays in Top-Left quadrant.
 */
export const PARKING_BAYS = {
  // 7a: Ô Ghép dọc (opening South onto West arm Z = -6.8)
  vertical: { x: -37.75, z: -11.6, w: 3.2, l: 6.2 },
  // 7b: Ô Ghép ngang (parallel to Top straight Z = -39.8)
  parallel: { x: -31.5, z: -36.2, w: 6.8, l: 2.8 },
};

/**
 * Station 5: 4-way signalized intersection centered at (0, 0).
 */
export const INTERSECTION_CENTER = { x: 0, z: 0, halfSize: 8.5 };

export const TRAFFIC_LIGHTS: TrafficLightSpec[] = [
  { id: 'tl-north', axis: 'ns', x: -7.5, z: -8.0, rotY: 0 },
  { id: 'tl-south', axis: 'ns', x: 7.5, z: 8.0, rotY: Math.PI },
  { id: 'tl-east', axis: 'ew', x: 8.0, z: -7.5, rotY: -Math.PI / 2 },
  { id: 'tl-west', axis: 'ew', x: -8.0, z: 7.5, rotY: Math.PI / 2 },
];

/**
 * Station 8: Railway crossing on the East perimeter straight (heading North ↑).
 */
export const RAILWAY_SPEC = {
  x: 60.5,
  z: -22.0,
  width: 8.4,
  stopLineZ: -18.4,
};

/**
 * Station 9: Acceleration & Gear Shift on Top-Right straight (heading West ←).
 */
export const ACCEL_ZONE_SPEC = {
  z: -44.0,
  startX: 48.0,
  endX: 16.0,
};

/**
 * Heading convention (local -Z forward):
 *   0° = North (-Z), 90° = West (-X), 180° = South (+Z), 270° = East (+X).
 */
export const SPAWN_PRESETS: SpawnPreset[] = [
  {
    id: 'start',
    number: '1',
    labelVi: '1. Xuất phát',
    labelEn: '1. Start Line',
    x: -36.0,
    y: 0.72,
    z: 44.0,
    headingDeg: 270, // Facing East (+X) toward XUẤT PHÁT gantry at -30
  },
  {
    id: 'pedestrian',
    number: '2',
    labelVi: '2. Người đi bộ',
    labelEn: '2. Pedestrian Stop',
    x: -16.0,
    y: 0.72,
    z: 44.0,
    headingDeg: 270,
  },
  {
    id: 'hill',
    number: '3',
    labelVi: '3. Khởi hành ngang dốc',
    labelEn: '3. Hill Start',
    x: 2.5,
    y: 0.72,
    z: 44.0,
    headingDeg: 270,
  },
  {
    id: 'wheeltrack',
    number: '4',
    labelVi: '4. Vệt bánh xe & Vuông góc',
    labelEn: '4. Wheel Track & 90°',
    x: 56.0,
    y: 0.72,
    z: 15.6,
    headingDeg: 90, // Facing West (-X) into Bottom-Right Z-corridor
  },
  {
    id: 'intersection',
    number: '5',
    labelVi: '5. Ngã tư đèn tín hiệu',
    labelEn: '5. Traffic Lights',
    x: 2.8,
    y: 0.72,
    z: 14.0,
    headingDeg: 0, // Facing North (-Z) approaching Ngã tư
  },
  {
    id: 'scurve',
    number: '6',
    labelVi: '6. Đường vòng quanh co',
    labelEn: '6. S-Curve',
    x: 18.0,
    y: 0.72,
    z: -42.5,
    headingDeg: 180, // Facing South (+Z) into Top-Right S-curve
  },
  {
    id: 'parking_vertical',
    number: '7a',
    labelVi: '7a. Ô Ghép dọc',
    labelEn: '7a. Vertical Parking',
    x: -28.0,
    y: 0.72,
    z: -2.8,
    headingDeg: 90, // Facing West (-X) past Ô Ghép dọc
  },
  {
    id: 'parking_parallel',
    number: '7b',
    labelVi: '7b. Ô Ghép ngang',
    labelEn: '7b. Parallel Parking',
    x: -46.0,
    y: 0.72,
    z: -44.0,
    headingDeg: 270, // Facing East (+X) approaching Ô Ghép ngang
  },
  {
    id: 'railway',
    number: '8',
    labelVi: '8. Giao đường sắt',
    labelEn: '8. Railway Crossing',
    x: 60.5,
    y: 0.72,
    z: -8.0,
    headingDeg: 0, // Facing North (-Z) toward Railway stop line
  },
  {
    id: 'accel',
    number: '9',
    labelVi: '9. Tăng tốc đường thẳng',
    labelEn: '9. Speed & Gear Shift',
    x: 54.0,
    y: 0.72,
    z: -44.0,
    headingDeg: 90, // Facing West (-X) along Top acceleration straight
  },
  {
    id: 'finish',
    number: '10',
    labelVi: '10. Về đích (Kết thúc)',
    labelEn: '10. Finish Line',
    x: -54.0,
    y: 0.72,
    z: 44.0,
    headingDeg: 270, // Facing East (+X) toward KẾT THÚC line
  },
];
