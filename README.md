# VEX Path Studio

**Live App:** [https://vex-path-studio-740863493559.us-east1.run.app](https://vex-path-studio-740863493559.us-east1.run.app)

An interactive **VEX V5 autonomous spline path planner**, **drivetrain physics engine**, **kinematic velocity profiler**, **live robot simulator**, and **C++ code generator** — built for **Team 29295C** and designed according to **Apple's Human Interface Guidelines (HIG)**. Optional **Google Sign-In** syncs saved routines and drivetrain profiles per user.

Connects directly to two earlier repositories on this profile:
- [`vex-speed-calc`](https://github.com/Gavi-n9930/vex-speed-calc) — shares the exact V5 11W Smart Motor speed, stall torque (`210 / RPM`), and combined pushing-force equations, extended with mass- and traction-bounded acceleration limits.
- [`Simplified-V5-Templatee`](https://github.com/Gavi-n9930/Simplified-V5-Templatee) — exports ready-to-paste `autonomous.cpp` routines targeting `resetOdometry`, `turnToHeading`, `driveDistance`, and `stopDrivetrain` (alongside **LemLib Pure Pursuit** and **JAR-Template / VEXcode** exports).

---

## Physical-to-Digital Twin (Team 29295C)

![Team 29295C VEX V5 Competition Robot](public/robot-29295c.jpg)

The default drivetrain preset and top-down field simulator sprite are modeled directly on the physical **Team 29295C** robot shown above:
- **Drivetrain baseline:** 6 × 600 RPM Blue cartridges geared `36:60` (`360 RPM` wheel speed) on `3.25"` omni wheels, `12.0"` track width (`config.h`), `15.5" × 15.0"` footprint, `14.5 lb` mass, `80%` realistic efficiency, and `μ = 0.85` foam grip.
- **Top-down canvas sprite:** Scaled accurately in field inches with anodized purple outer C-channel rails, four omni-wheel pods with live left/right speed indicators, four red corner wall-ride bumper rollers, twin pneumatic reservoir cylinders, diagonal V5 Brain silhouette, articulated front arm indicator, and alliance-colored `29295C` plate badge.
- **Zero-asset-failure bundling:** The robot reference photo is stored at `public/robot-29295c.jpg` for documentation and imported via Vite (`src/assets/robot-29295c.jpg`, inlined under `assetsInlineLimit`) for reliable offline/Pages rendering.

---

## Key Features

- **12×12 ft Interactive Field Planner** — High-DPI HTML5 `<canvas>` with 6×6 foam tiles, alliance zones, toggleable field elements, velocity-encoded cubic Bézier splines, drag-and-drop waypoints & tangent handles, `2"` grid snapping, swept chassis footprint envelope, and rotated OBB wall-collision detection (`|x| > 72"` or `|y| > 72"`).
- **Live Simulation Playback** — `requestAnimationFrame` transport controls (`0.5×`, `1×`, `2×`, timeline scrubber, Spacebar Play/Pause) respecting `prefers-reduced-motion`, plus Match (`15s`) and Skills (`60s`) budget checks.
- **Drivetrain Physics Workbench** — Live presets (`29295C Physical Robot`, `450 RPM 2.75" Meta`, `600 RPM 2.75" Rush`, `200 RPM 3.25" Simplified V5`) with real-time recalculation of wheel RPM, free/realistic speed, stall torque, pushing force, and acceleration ceilings.
- **Synchronized Telemetry Charts** — Interactive SVG charts for Center/Left/Right wheel velocity vs. time, curvature & centripetal load (`g`) vs. distance, and acceleration & heading vs. time, plus a collapsible data table and CSV export.
- **Multi-Format Code & Project Export** — Generates `Simplified-V5-Templatee` C++, PROS **LemLib** Pure Pursuit (`ASSET` + `.txt` rows), **JAR-Template / VEXcode**, and schema-validated **JSON** project import/export.
- **Full History & Cloud Sync** — Bounded Undo/Redo stack (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`), optional Google Sign-In saving owner-scoped routines and drivetrain profiles in Firestore Enterprise, and a non-destructive reset confirmation modal.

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
├── assets/robot-29295c.jpg     # Bundled Team 29295C photo for Physical Twin card
├── engine/                     # Pure TypeScript robotics kernel (zero DOM deps)
│   ├── types.ts                # Domain types & telemetry contracts
│   ├── drivetrain.ts           # V5 speed, torque, push-force, and traction physics
│   ├── spline.ts               # Cubic Bézier evaluation, compass math, curvature
│   ├── profiler.ts             # 3-pass velocity profiler, wall collision, binary search
│   ├── exporter.ts             # Simplified V5, LemLib, JAR, CSV, JSON exporters
│   ├── presets.ts              # Team 29295C defaults & 4 collision-free routines
│   └── __tests__/              # 19 Vitest unit tests
├── hooks/
│   ├── useHistory.ts           # Undo/Redo state stack
│   └── usePlayback.ts          # Reduced-motion-aware simulation clock
├── components/                 # Sidebar, TabBar, Toolbar, FieldCanvas, Inspector, Drivetrain, Telemetry, Export
└── styles/
    ├── apple-tokens.css        # Verified light/dark Apple HIG semantic tokens
    └── app.css                 # Two-layer Liquid Glass functional chrome & responsive layouts
```

---

## Apple HIG Compliance & Verification

- **Two-Layer Liquid Glass** (`materials.md › Liquid Glass`): translucent glass backdrop blur is restricted strictly to floating navigation/control surfaces (sidebar, top toolbar, compact bottom tab bar, playback capsule). Content cards, charts, forms, and code viewers use opaque semantic surfaces.
- **Automatic Dark Mode** (`dark-mode.md › Best practices`): follows OS `prefers-color-scheme` with zero app-level light/dark toggle and applies subtle brightness softening to the physical robot photo in dark mode.
- **WCAG Contrast Verified**: `apple-design/scripts/contrast.mjs --tokens` passes all 9 token definitions and every light/dark text pair at `≥ 4.5:1` (custom status pills and code viewer pairs verified between `5.62:1` and `16.49:1`).
- **Offline Typography & Icons**: uses the system font stack and custom inline SVG icons with zero external CDN requests.

---

## Local Development

```bash
npm install
npm run dev        # Start local dev server (http://127.0.0.1:5173)
npm test           # Run Vitest unit tests (19 tests)
npm run typecheck  # Strict TypeScript check
npm run build      # Production bundle -> dist/
```

## GitHub Pages Deployment

This repository includes `.github/workflows/ci.yml` (typecheck, tests, build) and `.github/workflows/deploy.yml` (GitHub Pages deployment using `base: './'`). When you are ready to publish:

1. Switch the repository visibility from **Private** to **Public** (Settings → General → Danger Zone).
2. Under **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Trigger the **Deploy to GitHub Pages** workflow (or push to `main`).

---

## License

MIT © 2026 Gavin Heffer-Bodrog
