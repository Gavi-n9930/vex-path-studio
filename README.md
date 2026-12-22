# VEX Path Studio

**Live App:** [https://vex-path-studio-740863493559.us-east1.run.app](https://vex-path-studio-740863493559.us-east1.run.app)

An interactive **VEX V5 autonomous spline path planner**, **drivetrain physics engine**, **kinematic velocity profiler**, **live robot simulator**, and **C++ code generator** — designed according to **Apple's Human Interface Guidelines (HIG)** with Liquid Glass floating navigation and borderless grouped surfaces. Optional **Google Sign-In** syncs saved routines and drivetrain profiles per user.

Connects directly to two earlier repositories on this profile:
- [`vex-speed-calc`](https://github.com/Gavi-n9930/vex-speed-calc) — shares the exact V5 11W Smart Motor speed, stall torque (`210 / RPM`), and combined pushing-force equations, extended with mass- and traction-bounded acceleration limits.
- [`Simplified-V5-Templatee`](https://github.com/Gavi-n9930/Simplified-V5-Templatee) — exports ready-to-paste `autonomous.cpp` routines targeting `resetOdometry`, `turnToHeading`, `driveDistance`, and `stopDrivetrain` (alongside **LemLib Pure Pursuit** and **JAR-Template / VEXcode** exports).

---

## Key Features

- **Authentic VEX V5RC Override Field & Freehand Path Drawing** — High-DPI HTML5 `<canvas>` rendering the real 2026–2027 VEX V5RC **Override** field (anti-static gray interlocking foam tiles, checkered GPS perimeter, official white/red/blue tape lines, all 9 Goals, 4 Match Loaders, 4 Wall Toggles, 36 Cups, and 37 Match / 32 Skills Pins). Draw paths directly without moving the robot with automatic straight / 45° / 90° line detection (`Auto-Line`), live alignment guide rays, and Ramer-Douglas-Peucker simplification — or switch to **Edit** to drag waypoints and tangent handles. **S-Curve Calibration** uses a clean blank calibration grid with no game field background.
- **Fixed-Station 3D Driver Practice (Xbox Controller)** — True human Alliance Station 3D perspective view (`Red Station`, `Blue Station`, `Audience`, with `Eye Level` / `Tall` / `Bleacher` heights — no FPV) supporting **Xbox controllers** via the W3C Gamepad API plus keyboard fallback. Includes 5 robot presets led by a detailed **Claw + 3-Stage Cascade** build (articulated dual-jaw claw, 3 telescoping cascade lift stages, V5 Brain & battery, and passive wall-toggle bumpers) alongside **All-Around Stacker**, **Speed Rush Bot**, **Midfield Heavy Tank**, and **X-Drive Holonomic**, plus Drivetrain tab sync, deep build customizations, controller tuning, authentic `<SC2>`–`<SC5>` Pin→Cup→Pin goal stacking & two-half visibility scoring, strictly passive contact-only wall toggles, `<SG6>` possession rules, and `1:45` Match / `1:00` Skills timers.
- **Live Simulation Playback** — `requestAnimationFrame` transport controls (`0.5×`, `1×`, `2×`, timeline scrubber, Spacebar Play/Pause) inside a floating Liquid Glass capsule respecting `prefers-reduced-motion`, plus Match (`15s`) and Skills (`60s`) budget checks.
- **Drivetrain Physics Workbench** — Full-width preset segmented control (`360 RPM · 3.25"`, `450 RPM · 2.75"`, `600 RPM · 2.75"`, `200 RPM · 3.25"`) with real-time recalculation of wheel RPM, free/realistic speed, stall torque, pushing force, and acceleration ceilings.
- **Synchronized Telemetry Charts** — Interactive SVG charts for Center/Left/Right wheel velocity vs. time, curvature & centripetal load (`g`) vs. distance, and acceleration & heading vs. time, plus an alternating-row data table and CSV export.
- **Multi-Format Code & Project Export** — Generates `Simplified-V5-Templatee` C++, PROS **LemLib** Pure Pursuit (`ASSET` + `.txt` rows), **JAR-Template / VEXcode**, and schema-validated **JSON** project import/export.
- **Full History & Cloud Sync** — Bounded Undo/Redo stack (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`), optional Google Sign-In saving owner-scoped routines and drivetrain profiles, and a non-destructive reset confirmation sheet.

---

## Physics & 3-Pass Velocity Profiling

All core robotics modules live under `src/engine/` with zero DOM dependencies:

1. **Kinematics (`drivetrain.ts`)**
   - `gearRatio = drivingTeeth / drivenTeeth`, `wheelRpm = cartridgeRpm × gearRatio`
   - `freeSpeedMps = (wheelRpm × 2πr) / 60`, `realisticSpeed = freeSpeed × efficiency`
   - `motorStallTorque = 210 / cartridgeRpm` (N·m), `wheelTorque = motorStallTorque / gearRatio`
   - `pushForce = (motorCount × wheelTorque) / r`, `aMax = min((pushForce × eff) / m, μg)`
2. **Cubic Bézier Splines (`spline.ts`)**
   - VEX compass convention (`0° = +Y North`, `90° = +X East`, clockwise positive).
   - Catmull-Rom-inspired auto-headings and uniform arc-length resampling (`0.5 in` step) preserving exact waypoint junction indices.
   - Analytical derivatives give exact signed curvature: `κ = (x'y'' − y'x'') / (x'² + y'²)^(3/2)`.
3. **3-Pass Profiler (`profiler.ts`)**
   - **Pass 1 (Pointwise cap):** `v[i] = min(vSeg, vMax / (1 + (W/2)|κ|), sqrt(μg / |κ|))` with hard stops at endpoints, `stopHere` waypoints, and direction reversals.
   - **Pass 2 (Forward accel):** `v[i] = min(v[i], sqrt(v[i−1]² + 2·aMax·ds))`
   - **Pass 3 (Backward decel):** `v[i] = min(v[i], sqrt(v[i+1]² + 2·aMax·ds))`
   - Differential wheel speeds: `ω = v_travel · κ`, `vL = v_lin − ω(W/2)`, `vR = v_lin + ω(W/2)`.

---

## Architecture

```text
server.js                       # Node.js static server for Cloud Run (SPA fallback + /healthz)
firestore.rules                 # Owner-only Firestore security rules (independently audited 4/5)
firebase-blueprint.json         # Data schema blueprint for /routines and /drivetrains
src/
├── firebase.ts                 # Firebase Auth (Google Sign-In) & named Firestore DB client
├── services/cloudStore.ts      # Owner-scoped routine & drivetrain persistence
├── engine/                     # Pure TypeScript robotics kernel (zero DOM deps)
│   ├── types.ts                # Domain types & telemetry contracts
│   ├── drivetrain.ts           # V5 speed, torque, push-force, and traction physics
│   ├── spline.ts               # Cubic Bézier evaluation, compass math, curvature
│   ├── profiler.ts             # 3-pass velocity profiler, wall collision, binary search
│   ├── pathDetect.ts           # Freehand stroke simplification & straight/45°/90° angle snapping
│   ├── fieldLayout.ts          # Authentic 2026–2027 VEX V5RC Override field coordinates & palette
│   ├── driverSim.ts            # Driver Practice physics, robot presets, Xbox tuning & Override scoring
│   ├── practiceRenderer3d.ts   # Fixed-station 3D perspective renderer (no FPV)
│   ├── exporter.ts             # Simplified V5, LemLib, JAR, CSV, JSON exporters
│   ├── presets.ts              # 4 VEX V5 drivetrain presets & 4 Override sample routines
│   └── __tests__/              # 36 Vitest unit tests
├── hooks/
│   ├── useHistory.ts           # Undo/Redo state stack
│   ├── usePlayback.ts          # Reduced-motion-aware simulation clock
│   └── useGamepad.ts           # W3C Gamepad API Xbox controller & keyboard input hook
├── components/                 # Sidebar, TabBar, Toolbar, FieldCanvas, DriverPracticePanel, Inspector, Drivetrain, Telemetry, Export
└── styles/
    ├── apple-tokens.css        # Verified light/dark Apple HIG semantic tokens
    └── app.css                 # Two-layer Liquid Glass functional chrome & borderless grouped lists
```

---

## Apple HIG Design System

- **Two-Layer Liquid Glass** (`materials.md › Liquid Glass`): translucent glass is restricted strictly to floating navigation and transport chrome (inset sidebar, pill-grouped toolbar with scroll-edge fade, compact bottom tab bar, playback capsule). Content surfaces (field canvas, cards, grouped lists, charts, code viewer) remain opaque `--bg-cell` resting borderlessly on `--bg-grouped`.
- **Large Title Hierarchy** (`typography.md`): semantic `34px` bold Large Titles introduce every screen, using the system font stack with zero external CDN requests.
- **Native Control Patterns** (`segmented-controls.md`, `lists-and-tables.md`, `buttons.md`): full-width preset segmented control, inset row separators inside grouped lists, alternating table rows, and one prominent pill CTA per view (`Export C++` or `Copy Code`).
- **Automatic Dark Mode & Verified Contrast** (`dark-mode.md › Best practices`): follows OS `prefers-color-scheme` with no app-level theme switch; `apple-design/scripts/contrast.mjs --tokens` verifies all `9/9` tokens and every light/dark text pair at `≥ 4.5:1`.

---

## Local Development

```bash
npm install
npm run dev        # Start local dev server (http://127.0.0.1:5173)
npm test           # Run Vitest unit tests (36 tests)
npm run typecheck  # Strict TypeScript check
npm run build      # Production bundle -> dist/
npm start          # Serve dist/ via Node.js static server
```

---

## License

Licensed under the [MIT License](./LICENSE) — Copyright © 2026 **Gavin Heffer-Bodrog**.

You are free to use, copy, modify, merge, publish, and distribute this project (including for commercial or personal use) as long as the original copyright and license notice in [`LICENSE`](./LICENSE) are included. The software is provided "as is", without warranty of any kind.

*Disclaimer: VEX, VEX V5, V5RC, and Override are trademarks of Innovation First International, Inc. and the REC Foundation. This is an independent student project and is not affiliated with or endorsed by VEX Robotics or the RECF.*
