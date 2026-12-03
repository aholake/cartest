# VN Sa Hình B1 — 3D Driving Simulator

A 3D browser driving test simulator modeled after Vietnam's Class B automatic (`B1`) **Sa Hình** practical exam, built with **Three.js**, **cannon-es**, **React**, **TypeScript**, and **Tailwind CSS**.

**Live Demo:** [cartest.frog.io.vn](https://cartest.frog.io.vn)

---

## Screenshots

| 1st-Person Cabin View (Start Line) | 3rd-Person Chase View (Hill Start) |
| :---: | :---: |
| ![1st-Person Cabin View](docs/screenshots/cabin-start.png) | ![3rd-Person Hill Start](docs/screenshots/hill-start.png) |

| Intersection, Floor Markings & About Menu | Top-Down Camera View |
| :---: | :---: |
| ![Intersection and About Menu](docs/screenshots/intersection-about.png) | ![Top-Down View](docs/screenshots/top-view.png) |

---

## Features

- **Realistic 4-Quadrant Sa Hình Layout:** Scaled `144m × 108m` driving yard featuring rounded concrete curbs, painted directional straight & curved 90° turn arrows, stenciled station floor labels, traffic lights, railway crossing, speed-shift zone, and vertical/parallel parking bays.
- **3 Camera Views & Live Cockpit Mirrors:** Switch anytime (`C`) between **1st-person Cabin** (with live left, right, and center rearview mirrors rendered via WebGL render targets), **3rd-person Chase**, and **Top-down** views.
- **Interactive Mini-Map:** Live vehicle heading & signal phases with clickable station pins to jump straight to any obstacle in Practice Mode.
- **B1 Automatic Transmission & Physics (`cannon-es`):** `P · R · N · D` gearbox (`1–4`), handbrake (`Space`), uphill slope physics, and synthesized engine/turn-signal/alert audio (`Web Audio API`) plus bilingual (`VI` / `EN`) speech cues.
- **100-Point Automated Exam & Instant Fail Detection:**
  - Full **Exam Mode (`Thi sát hạch`)** with 18-minute countdown (`80/100` pass threshold) and **Practice Mode (`Luyện tập`)**.
  - **Immediate Fail on Curb Mount (`leo lề / leo lên nền xanh`):** Mounting any green island, S-curve grass lawn, ramp curb, or yard border fails the run immediately.
  - **Random Emergency Hazard (`Tình huống khẩn cấp`):** Randomly triggers in Exam Mode (`3.8s` window to brake to a stop and hold hazard lights `H` for `2.2s`).

---

## Exam Course Sequence

1. **Xuất phát (`Start Line`)** — Start in `P`, turn on left signal (`Q`), shift to `D` (`4`), release handbrake (`Space`), cross the line, and cancel the indicator.
2. **Dừng xe nhường đường cho người đi bộ (`Pedestrian Stop`)** — Stop cleanly before the red line clear of the crosswalk.
3. **Dừng xe và khởi hành ngang dốc (`Hill Start`)** — Stop within `50 cm` before the uphill white line, hold rollback `<= 50 cm`, and depart within `30s` under `4000 RPM`.
4. **Qua vệt bánh xe và đường hẹp vuông góc (`Wheel Track & 90° Corridor`)** — Align wheels over the yellow rails and navigate the 90° Z-corridor.
5. **Qua ngã tư có tín hiệu điều khiển giao thông (`Signalized Intersection`)** — Obey traffic lights (crossed multiple times along the full loop).
6. **Đường vòng quanh co (`S-Curve`)** — Weave through the S-curve without touching boundary lines or mounting the lawn.
7. **7a. Ghép xe dọc vào nơi đỗ (`Vertical Parking`)** — Reverse cleanly inside the vertical bay without touching yellow lines.
8. **7b. Ghép xe ngang vào nơi đỗ (`Parallel Parking`)** — Park cleanly inside the parallel bay before exiting toward the T-junction.
9. **Tạm dừng ở chỗ có đường sắt chạy qua (`Railway Crossing`)** — Stop completely before the railway red stop line.
10. **Thay đổi số trên đường thẳng (`Speed & Gear Shift`)** — Reach `21–29 km/h` inside the acceleration zone and slow below `20 km/h` past the end marker.
11. **Kết thúc (`Finish Line`)** — Turn on the right signal (`E`) and cross the finish line.

---

## Controls

| Key | Action |
| :--- | :--- |
| `W` / `↑` | Throttle (forward in `D`, reverse in `R`) |
| `S` / `↓` | Brake only |
| `A` / `D` or `←` / `→` | Steer left / right |
| `1` · `2` · `3` · `4` | Select gear `P` · `R` (Reverse) · `N` · `D` |
| `Space` | Toggle handbrake |
| `Q` / `E` / `H` | Left signal / Right signal / Hazard lights |
| `C` | Switch camera (`Cabin` / `3rd-person` / `Top-down`) |
| `R` | Reset car to Start or active station |

On-screen touch/mouse buttons for steering, signals, handbrake, `P · R · N · D` shifter, brake, and gas pedals are also included in the HUD.

---

## Tech Stack

- **UI & State:** React 19, TypeScript, Tailwind CSS v4, Zustand, Lucide Icons
- **3D & Physics:** Three.js (`WebGL`), `cannon-es` (`RaycastVehicle`)
- **Tooling & Hosting:** Vite, Cloudflare Workers (`wrangler`)

---

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Typecheck and build production bundle to `dist/` |
| `npm run preview` | Preview Worker locally via `wrangler dev` |
| `npm run deploy` | Build and deploy to Cloudflare Workers (`wrangler deploy`) |

---

## Project Structure

```text
src/
├── components/
│   ├── CanvasView.tsx    # WebGL viewport container
│   ├── ExamPanel.tsx     # Score, timer, prompts, emergency & event feed
│   ├── HudOverlay.tsx    # Controls, camera/mode switchers, gauges, About menu
│   ├── MiniMap.tsx       # Interactive SVG track map & station selector
│   └── ResultModal.tsx   # Pass/fail exam summary & retry modal
├── i18n/labels.ts        # Bilingual (Vietnamese / English) UI strings
├── sim/
│   ├── AudioEngine.ts    # Procedural Web Audio cues & speech synthesis
│   ├── CarModel.ts       # 3D sedan mesh, steering wheel, lights & mirrors
│   ├── ExamEngine.ts     # Automated 100-pt station & curb-mount evaluator
│   ├── InputManager.ts   # Keyboard & HUD pedal/steering input sampling
│   ├── SaHinhLayout.ts   # Yard coordinates, islands, bays & spawn presets
│   ├── SaHinhTrack.ts    # Procedural 3D track, ramps, signs & road arrows
│   ├── SimEngine.ts      # Main render/physics/mirror loop
│   └── VehiclePhysics.ts # cannon-es RaycastVehicle & P/R/N/D drivetrain
├── store/useSimStore.ts  # Zustand global simulator state
└── types/sim.ts          # Shared TypeScript simulation interfaces
```

---

## Author

**Loc Vo** · Open Source · [github.com/aholake/cartest](https://github.com/aholake/cartest)
