import {
  OVERRIDE_COLORS,
  OVERRIDE_GOALS,
  OVERRIDE_LOADERS,
  OVERRIDE_TAPE_LINES,
} from './fieldLayout.ts';
import {
  findTargetGoalForRobot,
  findTargetLoaderForRobot,
  goalHeightIn,
  isPointInMidfield,
  type CameraStation,
  type ChassisFinish,
  type DriverSimState,
  type EyeHeightPreset,
  type PinHalfColor,
  type PracticeRobotConfig,
  type SimPiece,
  type SimToggleState,
} from './driverSim.ts';

type Vec3 = [number, number, number];

export interface Camera3D {
  pos: Vec3;
  forward: Vec3;
  right: Vec3;
  up: Vec3;
  focal: number;
  cx: number;
  cy: number;
}

export interface ProjectedPt {
  sx: number;
  sy: number;
  depth: number;
  scale: number;
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const FINISH_PALETTE: Record<ChassisFinish, { top: string; side: string; dark: string; trim: string }> = {
  silver: { top: '#d2d6dc', side: '#9ea5b0', dark: '#6d7480', trim: '#f1f5f9' },
  graphite: { top: '#434852', side: '#2f333b', dark: '#1e2127', trim: '#64748b' },
  blue: { top: '#1c7ed6', side: '#145da0', dark: '#0e3f6e', trim: '#74c0fc' },
  red: { top: '#d63333', side: '#a12222', dark: '#6e1616', trim: '#ffa8a8' },
  violet: { top: '#6f42c1', side: '#522f93', dark: '#371e66', trim: '#d0bfff' },
  gold: { top: '#d4a017', side: '#a67a0d', dark: '#6e5008', trim: '#ffe066' },
};

function pinColorHex(color: PinHalfColor | undefined): { main: string; dark: string } {
  if (color === 'red') return { main: OVERRIDE_COLORS.red, dark: OVERRIDE_COLORS.redDark };
  if (color === 'blue') return { main: OVERRIDE_COLORS.blue, dark: OVERRIDE_COLORS.blueDark };
  return { main: OVERRIDE_COLORS.yellow, dark: OVERRIDE_COLORS.yellowDark };
}

/**
 * Builds a strictly fixed outside-the-field human driver's-eye camera (NO FPV).
 * Automatically fits the entire 12×12 ft field perimeter inside the viewport.
 */
export function createStationCamera(
  station: CameraStation,
  eyeHeight: EyeHeightPreset,
  width: number,
  height: number,
): Camera3D {
  const dist = eyeHeight === 'bleacher' ? 152 : eyeHeight === 'tall' ? 166 : 174;
  const z = eyeHeight === 'bleacher' ? 172 : eyeHeight === 'tall' ? 134 : 108;

  const pos: Vec3 =
    station === 'red-station'
      ? [-dist, 0, z]
      : station === 'blue-station'
        ? [dist, 0, z]
        : [0, -dist, z];
  const target: Vec3 = [0, 0, 2];

  const forward = normalize(sub(target, pos));
  const right = normalize(cross(forward, [0, 0, 1]));
  const up = cross(right, forward);

  const bounds: Vec3[] = [
    [-76, -76, 0],
    [76, -76, 0],
    [76, 76, 0],
    [-76, 76, 0],
    [-76, -76, 26],
    [76, -76, 26],
    [76, 76, 26],
    [-76, 76, 26],
  ];

  let minNx = Infinity;
  let maxNx = -Infinity;
  let minNy = Infinity;
  let maxNy = -Infinity;

  for (const b of bounds) {
    const rel = sub(b, pos);
    const depth = dot(rel, forward);
    if (depth <= 1) continue;
    const nx = dot(rel, right) / depth;
    const ny = dot(rel, up) / depth;
    minNx = Math.min(minNx, nx);
    maxNx = Math.max(maxNx, nx);
    minNy = Math.min(minNy, ny);
    maxNy = Math.max(maxNy, ny);
  }

  const spanX = Math.max(0.1, maxNx - minNx);
  const spanY = Math.max(0.1, maxNy - minNy);
  const focal = Math.min((width * 0.9) / spanX, (height * 0.86) / spanY);

  const cx = width / 2 - ((minNx + maxNx) / 2) * focal;
  const cy = height / 2 + ((minNy + maxNy) / 2) * focal;

  return { pos, forward, right, up, focal, cx, cy };
}

export function projectPoint3D(
  cam: Camera3D,
  x: number,
  y: number,
  z: number,
): ProjectedPt | null {
  const rel = sub([x, y, z], cam.pos);
  const depth = dot(rel, cam.forward);
  if (depth <= 4) return null;
  const scale = cam.focal / depth;
  return {
    sx: cam.cx + dot(rel, cam.right) * scale,
    sy: cam.cy - dot(rel, cam.up) * scale,
    depth,
    scale,
  };
}

function drawPoly(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  pts: Vec3[],
  fill?: string,
  stroke?: string,
  lineWidth = 1,
) {
  const projected: ProjectedPt[] = [];
  for (const p of pts) {
    const pr = projectPoint3D(cam, p[0], p[1], p[2]);
    if (!pr) return;
    projected.push(pr);
  }
  ctx.beginPath();
  ctx.moveTo(projected[0].sx, projected[0].sy);
  for (let i = 1; i < projected.length; i++) {
    ctx.lineTo(projected[i].sx, projected[i].sy);
  }
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawBox3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  cornersBottom: Vec3[],
  height: number,
  colors: { top: string; sideA: string; sideB: string; stroke?: string },
) {
  const cornersTop: Vec3[] = cornersBottom.map(([x, y, z]) => [x, y, z + height]);

  const faces: Array<{ depth: number; pts: Vec3[]; fill: string }> = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const pts: Vec3[] = [cornersBottom[i], cornersBottom[j], cornersTop[j], cornersTop[i]];
    const mid: Vec3 = [
      (pts[0][0] + pts[2][0]) / 2,
      (pts[0][1] + pts[2][1]) / 2,
      (pts[0][2] + pts[2][2]) / 2,
    ];
    const d = dot(sub(mid, cam.pos), cam.forward);
    faces.push({ depth: d, pts, fill: i % 2 === 0 ? colors.sideA : colors.sideB });
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) {
    drawPoly(ctx, cam, f.pts, f.fill, colors.stroke, 0.7);
  }
  drawPoly(ctx, cam, cornersTop, colors.top, colors.stroke, 0.8);
}

function makeOrientedRectCorners(
  cx: number,
  cy: number,
  z: number,
  halfW: number,
  halfL: number,
  headingDeg: number,
): Vec3[] {
  const rad = (headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);
  return [
    [cx - rx * halfW - fx * halfL, cy - ry * halfW - fy * halfL, z],
    [cx + rx * halfW - fx * halfL, cy + ry * halfW - fy * halfL, z],
    [cx + rx * halfW + fx * halfL, cy + ry * halfW + fy * halfL, z],
    [cx - rx * halfW + fx * halfL, cy - ry * halfW + fy * halfL, z],
  ];
}

function drawWallSegment(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  nearWall: boolean,
) {
  const wallH = 11.5;
  const segCount = 18;
  if (nearWall) {
    drawPoly(
      ctx,
      cam,
      [
        [x1, y1, 0],
        [x2, y2, 0],
        [x2, y2, wallH],
        [x1, y1, wallH],
      ],
      'rgba(226, 232, 240, 0.16)',
      'rgba(100, 116, 139, 0.55)',
      1.2,
    );
    const pA = projectPoint3D(cam, x1, y1, wallH);
    const pB = projectPoint3D(cam, x2, y2, wallH);
    if (pA && pB) {
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.lineWidth = Math.max(2, pA.scale * 1.1);
      ctx.beginPath();
      ctx.moveTo(pA.sx, pA.sy);
      ctx.lineTo(pB.sx, pB.sy);
      ctx.stroke();
    }
    return;
  }

  drawPoly(
    ctx,
    cam,
    [
      [x1, y1, 0],
      [x2, y2, 0],
      [x2, y2, wallH],
      [x1, y1, wallH],
    ],
    '#cfd4dc',
    '#646a75',
    1,
  );
  for (let i = 0; i < segCount; i++) {
    const t0 = i / segCount;
    const t1 = (i + 1) / segCount;
    const ax = x1 + (x2 - x1) * t0;
    const ay = y1 + (y2 - y1) * t0;
    const bx = x1 + (x2 - x1) * t1;
    const by = y1 + (y2 - y1) * t1;
    drawPoly(
      ctx,
      cam,
      [
        [ax, ay, 8.6],
        [bx, by, 8.6],
        [bx, by, 10.6],
        [ax, ay, 10.6],
      ],
      i % 2 === 0 ? OVERRIDE_COLORS.gpsDark : OVERRIDE_COLORS.gpsLight,
    );
  }
  const pA = projectPoint3D(cam, x1, y1, wallH);
  const pB = projectPoint3D(cam, x2, y2, wallH);
  if (pA && pB) {
    ctx.strokeStyle = '#4f545e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pA.sx, pA.sy);
    ctx.lineTo(pB.sx, pB.sy);
    ctx.stroke();
  }
}

function drawToggle3D(ctx: CanvasRenderingContext2D, cam: Camera3D, toggle: SimToggleState) {
  const halfLen = toggle.lengthIn / 2;
  const halfD = 1.45;
  const hw = toggle.orientation === 'horizontal' ? halfLen : halfD;
  const hl = toggle.orientation === 'horizontal' ? halfD : halfLen;

  // Perimeter mounting brackets on both ends
  drawBox3D(
    ctx,
    cam,
    [
      [toggle.x - hw * 0.94, toggle.y - hl * 0.94, 10.2],
      [toggle.x + hw * 0.94, toggle.y - hl * 0.94, 10.2],
      [toggle.x + hw * 0.94, toggle.y + hl * 0.94, 10.2],
      [toggle.x - hw * 0.94, toggle.y + hl * 0.94, 10.2],
    ],
    1.1,
    { top: '#334155', sideA: '#1e293b', sideB: '#0f172a', stroke: 'rgba(0,0,0,0.4)' },
  );

  // 3-sided triangular prism showing the active face (Red / Yellow / Blue) clearly
  // plus a top bevel strip of the next face so all 3 colors are visually intuitive
  const activeColor =
    toggle.state === 'red'
      ? { top: OVERRIDE_COLORS.redLight, sideA: OVERRIDE_COLORS.red, sideB: OVERRIDE_COLORS.redDark }
      : toggle.state === 'blue'
        ? { top: OVERRIDE_COLORS.blueLight, sideA: OVERRIDE_COLORS.blue, sideB: OVERRIDE_COLORS.blueDark }
        : { top: OVERRIDE_COLORS.yellowLight, sideA: OVERRIDE_COLORS.yellow, sideB: OVERRIDE_COLORS.yellowDark };

  const zLift = 11.4;
  drawBox3D(
    ctx,
    cam,
    [
      [toggle.x - hw, toggle.y - hl, zLift],
      [toggle.x + hw, toggle.y - hl, zLift],
      [toggle.x + hw, toggle.y + hl, zLift],
      [toggle.x - hw, toggle.y + hl, zLift],
    ],
    3.1,
    {
      ...activeColor,
      stroke: toggle.touchingRobot ? '#ffffff' : 'rgba(0,0,0,0.45)',
    },
  );

  // Small center indicator pip showing current state letter (R / Y / B)
  const labelPt = projectPoint3D(cam, toggle.x, toggle.y, zLift + 3.4);
  if (labelPt) {
    ctx.font = '700 9px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = toggle.state === 'yellow' ? '#1c1e22' : '#ffffff';
    ctx.fillText(toggle.state === 'red' ? 'R' : toggle.state === 'blue' ? 'B' : 'Y', labelPt.sx, labelPt.sy);
  }
}

function drawGoal3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  goal: (typeof OVERRIDE_GOALS)[number],
  isTargeted: boolean,
  stackedPieces: SimPiece[],
) {
  const h = goalHeightIn(goal.kind);
  const hw = goal.widthIn / 2;

  // Soft shadow on mat
  drawPoly(
    ctx,
    cam,
    [
      [goal.x - hw - 1, goal.y - hw - 1, 0.05],
      [goal.x + hw + 1.4, goal.y - hw - 1, 0.05],
      [goal.x + hw + 1.4, goal.y + hw + 1.4, 0.05],
      [goal.x - hw - 1, goal.y + hw + 1.4, 0.05],
    ],
    'rgba(0, 0, 0, 0.25)',
  );

  const colors =
    goal.kind === 'alliance-red'
      ? { top: '#e03131', sideA: '#c92a2a', sideB: '#991b1b', stroke: 'rgba(0,0,0,0.35)' }
      : goal.kind === 'alliance-blue'
        ? { top: '#1c8ae6', sideA: '#1070c4', sideB: '#0b4f8c', stroke: 'rgba(0,0,0,0.35)' }
        : { top: '#2b2f36', sideA: '#1f2328', sideB: '#16181c', stroke: 'rgba(244,206,22,0.55)' };

  drawBox3D(
    ctx,
    cam,
    [
      [goal.x - hw, goal.y - hw, 0],
      [goal.x + hw, goal.y - hw, 0],
      [goal.x + hw, goal.y + hw, 0],
      [goal.x - hw, goal.y + hw, 0],
    ],
    h,
    colors,
  );

  // Top circular nesting opening
  const topPt = projectPoint3D(cam, goal.x, goal.y, h + 0.05);
  if (topPt) {
    const rPx = Math.max(2.5, (goal.openingDiameterIn / 2) * topPt.scale);
    ctx.beginPath();
    ctx.ellipse(topPt.sx, topPt.sy, rPx, rPx * 0.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0e11';
    ctx.fill();

    // Crisp green target ring when robot is lined up to drop/stack onto this Goal
    if (isTargeted) {
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rPx * 2.25, rPx * 1.55, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#34c759';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  }

  // Draw all stacked Pins & Cups atomically on top of this Goal in ascending stack order!
  for (const sp of stackedPieces) {
    drawPiece3D(ctx, cam, sp);
  }
}

function drawLoader3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  loader: (typeof OVERRIDE_LOADERS)[number],
  remainingPins: number,
  remainingCups: number,
  isTargeted: boolean,
) {
  const isLeft = loader.wall === 'left';
  const x0 = isLeft ? loader.x : loader.x - loader.depthIn;
  const x1 = isLeft ? loader.x + loader.depthIn : loader.x;
  const y0 = loader.y - loader.widthIn / 2;
  const y1 = loader.y + loader.widthIn / 2;
  const trim = loader.alliance === 'red' ? OVERRIDE_COLORS.red : OVERRIDE_COLORS.blue;
  const trimDark = loader.alliance === 'red' ? OVERRIDE_COLORS.redDark : OVERRIDE_COLORS.blueDark;

  // Translucent vertical chute
  drawBox3D(
    ctx,
    cam,
    [
      [x0, y0, 0],
      [x1, y0, 0],
      [x1, y1, 0],
      [x0, y1, 0],
    ],
    22.5,
    { top: trim, sideA: 'rgba(218, 228, 240, 0.52)', sideB: trimDark, stroke: trimDark },
  );

  // Visible queued Match Load pieces inside the chute
  const cx = (x0 + x1) / 2;
  const visibleCount = Math.min(4, Math.ceil((remainingPins + remainingCups) / 5));
  for (let i = 0; i < visibleCount; i++) {
    const zBase = 1.8 + i * 4.6;
    const pt = projectPoint3D(cam, cx, loader.y, zBase);
    if (!pt) continue;
    const r = Math.max(2.2, 1.35 * pt.scale);
    ctx.beginPath();
    ctx.ellipse(pt.sx, pt.sy, r, r * 0.65, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? trim : OVERRIDE_COLORS.yellow;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Green ready ring at the Loader's bottom chute opening when robot is lined up to pull a Match Load
  if (isTargeted && (remainingPins > 0 || remainingCups > 0)) {
    const chuteX = isLeft ? x1 + 1.2 : x0 - 1.2;
    const basePt = projectPoint3D(cam, chuteX, loader.y, 1.2);
    if (basePt) {
      const rPx = Math.max(5, 2.8 * basePt.scale);
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, rPx, rPx * 0.68, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#34c759';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  }
}

function drawPiece3D(ctx: CanvasRenderingContext2D, cam: Camera3D, p: SimPiece) {
  if (p.kind === 'cup') {
    // Realistic two-half Override Cup: 6.48" tall with one opaque dark-gray half and one transparent clear half
    const basePt = projectPoint3D(cam, p.x, p.y, p.z);
    const midPt = projectPoint3D(cam, p.x, p.y, p.z + 3.15);
    const topPt = projectPoint3D(cam, p.x, p.y, p.z + 6.3);
    if (!basePt || !midPt || !topPt) return;

    const r = Math.max(2.7, 1.58 * basePt.scale);
    if (p.z < 0.5) {
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy + 1, r * 1.15, r * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fill();
    }

    const grayUp = p.cupOrientation === 'gray-up';
    const lowerFill = grayUp ? OVERRIDE_COLORS.cupClearFill : OVERRIDE_COLORS.cupGray;
    const upperFill = grayUp ? OVERRIDE_COLORS.cupGray : OVERRIDE_COLORS.cupClearFill;
    const lowerStroke = grayUp ? OVERRIDE_COLORS.cupClearRim : '#1f2328';
    const upperStroke = grayUp ? '#1f2328' : OVERRIDE_COLORS.cupClearRim;

    // Lower half cylinder sleeve
    ctx.beginPath();
    ctx.moveTo(basePt.sx - r, basePt.sy);
    ctx.lineTo(basePt.sx + r, basePt.sy);
    ctx.lineTo(midPt.sx + r * 0.96, midPt.sy);
    ctx.lineTo(midPt.sx - r * 0.96, midPt.sy);
    ctx.closePath();
    ctx.fillStyle = lowerFill;
    ctx.fill();
    ctx.strokeStyle = lowerStroke;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Upper half cylinder sleeve
    ctx.beginPath();
    ctx.moveTo(midPt.sx - r * 0.96, midPt.sy);
    ctx.lineTo(midPt.sx + r * 0.96, midPt.sy);
    ctx.lineTo(topPt.sx + r, topPt.sy);
    ctx.lineTo(topPt.sx - r, topPt.sy);
    ctx.closePath();
    ctx.fillStyle = upperFill;
    ctx.fill();
    ctx.strokeStyle = upperStroke;
    ctx.lineWidth = 0.95;
    ctx.stroke();

    // Top rim ellipse
    ctx.beginPath();
    ctx.ellipse(topPt.sx, topPt.sy, r, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fillStyle = upperFill;
    ctx.fill();
    ctx.strokeStyle = upperStroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    return;
  }

  // Horizontal Pin on floor
  if (p.horizontalAngleDeg !== undefined && !p.heldByRobot && !p.stackedOnGoalId) {
    const rad = (p.horizontalAngleDeg * Math.PI) / 180;
    const ux = Math.sin(rad);
    const uy = Math.cos(rad);
    const pIn = projectPoint3D(cam, p.x - ux * 2.8, p.y - uy * 2.8, p.z + 1.1);
    const pMid = projectPoint3D(cam, p.x, p.y, p.z + 1.2);
    const pOut = projectPoint3D(cam, p.x + ux * 2.8, p.y + uy * 2.8, p.z + 1.1);
    if (!pIn || !pMid || !pOut) return;
    const w = Math.max(2.5, 1.9 * pMid.scale);
    ctx.lineCap = 'round';
    ctx.strokeStyle = OVERRIDE_COLORS.yellow;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(pIn.sx, pIn.sy);
    ctx.lineTo(pMid.sx, pMid.sy);
    ctx.stroke();

    ctx.strokeStyle = p.pinOuterColor === 'red' ? OVERRIDE_COLORS.red : OVERRIDE_COLORS.blue;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(pMid.sx, pMid.sy);
    ctx.lineTo(pOut.sx, pOut.sy);
    ctx.stroke();
    return;
  }

  // Standing / Stacked / Held two-half Pin (6.50" tall: bottom half + center flange + top half)
  const basePt = projectPoint3D(cam, p.x, p.y, p.z);
  const midPt = projectPoint3D(cam, p.x, p.y, p.z + 3.2);
  const tipPt = projectPoint3D(cam, p.x, p.y, p.z + 6.4);
  if (!basePt || !midPt || !tipPt) return;

  const baseR = Math.max(2.4, 1.38 * basePt.scale);
  const topCol = pinColorHex(p.pinColor);
  const botCol = pinColorHex(p.pinBottomColor ?? p.pinColor);

  if (p.z < 0.5) {
    ctx.beginPath();
    ctx.ellipse(basePt.sx, basePt.sy + 1, baseR * 1.15, baseR * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.fill();
  }

  // Lower half of Pin (skip drawing if nested inside Level-1 Goal opening so it looks tucked inside!)
  if (!(p.stackedOnGoalId && p.stackLevel === 1)) {
    ctx.beginPath();
    ctx.moveTo(basePt.sx - baseR * 0.78, basePt.sy);
    ctx.lineTo(basePt.sx + baseR * 0.78, basePt.sy);
    ctx.lineTo(midPt.sx + baseR * 1.04, midPt.sy);
    ctx.lineTo(midPt.sx - baseR * 1.04, midPt.sy);
    ctx.closePath();
    ctx.fillStyle = botCol.main;
    ctx.fill();
    ctx.strokeStyle = botCol.dark;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  // Center flange band
  ctx.beginPath();
  ctx.ellipse(midPt.sx, midPt.sy, baseR * 1.06, baseR * 0.65, 0, 0, Math.PI * 2);
  ctx.fillStyle = topCol.dark;
  ctx.fill();

  // Upper half of Pin
  ctx.beginPath();
  ctx.moveTo(midPt.sx - baseR * 0.95, midPt.sy);
  ctx.lineTo(midPt.sx + baseR * 0.95, midPt.sy);
  ctx.lineTo(tipPt.sx + baseR * 0.42, tipPt.sy);
  ctx.lineTo(tipPt.sx - baseR * 0.42, tipPt.sy);
  ctx.closePath();
  ctx.fillStyle = topCol.main;
  ctx.fill();
  ctx.strokeStyle = topCol.dark;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Rounded tip cap
  ctx.beginPath();
  ctx.arc(tipPt.sx, tipPt.sy, Math.max(1.6, baseR * 0.44), 0, Math.PI * 2);
  ctx.fillStyle = topCol.main;
  ctx.fill();
}

function drawClawAnd3StageCascade(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  state: DriverSimState,
  cfg: PracticeRobotConfig,
  pal: { top: string; side: string; dark: string; trim: string },
) {
  const { robot } = state;
  const halfW = cfg.widthIn / 2;
  const halfL = cfg.lengthIn / 2;
  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);

  const ext = robot.liftHeightIn; // 0 .. 22 in
  const baseZ = 4.9;
  const towerYOffset = halfL * 0.08;

  // Stage 0 (Fixed outer aluminum C-channel mast bolted to chassis)
  const stage0H = 11.2;
  for (const side of [-1, 1] as const) {
    const tx = robot.x + rx * side * (halfW * 0.54) + fx * towerYOffset;
    const ty = robot.y + ry * side * (halfW * 0.54) + fy * towerYOffset;
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(tx, ty, baseZ, 0.65, 0.85, robot.headingDeg),
      stage0H,
      { top: '#e2e8f0', sideA: '#94a3b8', sideB: '#64748b', stroke: 'rgba(15,23,42,0.45)' },
    );
  }
  // Stage 0 top cross-brace
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(
      robot.x + fx * towerYOffset,
      robot.y + fy * towerYOffset,
      baseZ + stage0H - 0.8,
      halfW * 0.56,
      0.55,
      robot.headingDeg,
    ),
    0.9,
    { top: '#cbd5e1', sideA: '#64748b', sideB: '#475569', stroke: 'rgba(15,23,42,0.4)' },
  );

  // Stage 1 (Telescopes 1/3 of total lift extension)
  const s1Z = baseZ + 0.8 + ext * 0.33;
  const s1H = 9.4;
  for (const side of [-1, 1] as const) {
    const tx = robot.x + rx * side * (halfW * 0.42) + fx * (towerYOffset + 0.55);
    const ty = robot.y + ry * side * (halfW * 0.42) + fy * (towerYOffset + 0.55);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(tx, ty, s1Z, 0.55, 0.72, robot.headingDeg),
      s1H,
      { top: '#f1f5f9', sideA: '#cbd5e1', sideB: '#94a3b8', stroke: 'rgba(15,23,42,0.4)' },
    );
  }
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(
      robot.x + fx * (towerYOffset + 0.55),
      robot.y + fy * (towerYOffset + 0.55),
      s1Z + s1H - 0.7,
      halfW * 0.44,
      0.48,
      robot.headingDeg,
    ),
    0.75,
    { top: pal.trim, sideA: '#94a3b8', sideB: '#64748b', stroke: 'rgba(15,23,42,0.35)' },
  );

  // Stage 2 (Telescopes 2/3 of total lift extension)
  const s2Z = baseZ + 1.5 + ext * 0.66;
  const s2H = 8.4;
  for (const side of [-1, 1] as const) {
    const tx = robot.x + rx * side * (halfW * 0.30) + fx * (towerYOffset + 1.1);
    const ty = robot.y + ry * side * (halfW * 0.30) + fy * (towerYOffset + 1.1);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(tx, ty, s2Z, 0.48, 0.62, robot.headingDeg),
      s2H,
      { top: '#ffffff', sideA: '#e2e8f0', sideB: '#94a3b8', stroke: 'rgba(15,23,42,0.4)' },
    );
  }
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(
      robot.x + fx * (towerYOffset + 1.1),
      robot.y + fy * (towerYOffset + 1.1),
      s2Z + s2H - 0.65,
      halfW * 0.32,
      0.42,
      robot.headingDeg,
    ),
    0.7,
    { top: '#e2e8f0', sideA: '#64748b', sideB: '#475569', stroke: 'rgba(15,23,42,0.35)' },
  );

  // Stage 3 (Innermost carriage rails telescoping full extension)
  const s3Z = baseZ + 2.0 + ext;
  const s3H = 6.2;
  for (const side of [-1, 1] as const) {
    const tx = robot.x + rx * side * (halfW * 0.18) + fx * (towerYOffset + 1.65);
    const ty = robot.y + ry * side * (halfW * 0.18) + fy * (towerYOffset + 1.65);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(tx, ty, s3Z, 0.42, 0.54, robot.headingDeg),
      s3H,
      { top: pal.top, sideA: pal.side, sideB: pal.dark, stroke: 'rgba(15,23,42,0.45)' },
    );
  }

  // Cascade continuous chain / rigging line down the center
  const chainBot = projectPoint3D(cam, robot.x + fx * (towerYOffset + 1.65), robot.y + fy * (towerYOffset + 1.65), baseZ);
  const chainTop = projectPoint3D(cam, robot.x + fx * (towerYOffset + 1.65), robot.y + fy * (towerYOffset + 1.65), s3Z + s3H);
  if (chainBot && chainTop) {
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = Math.max(1.4, chainTop.scale * 0.45);
    ctx.beginPath();
    ctx.moveTo(chainBot.sx, chainBot.sy);
    ctx.lineTo(chainTop.sx, chainTop.sy);
    ctx.stroke();
  }

  // Real Dual-Jaw Pneumatic Claw mounted on Stage 3 carriage extending out the front
  const clawZ = 3.2 + ext;
  const wristDist = halfL + 0.6;
  const wristX = robot.x + fx * wristDist;
  const wristY = robot.y + fy * wristDist;

  // Forward boom connecting Stage 3 carriage to claw wrist
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(
      robot.x + fx * (halfL * 0.58),
      robot.y + fy * (halfL * 0.58),
      clawZ + 0.4,
      1.35,
      halfL * 0.48,
      robot.headingDeg,
    ),
    1.1,
    { top: '#475569', sideA: '#334155', sideB: '#1e293b', stroke: 'rgba(0,0,0,0.4)' },
  );

  // Claw wrist manifold & 180° V5 Smart Motor wrist rotator
  const flipRad = (robot.clawFlipAngleDeg * Math.PI) / 180;
  const wristColor = robot.clawFlipped
    ? { top: '#f59e0b', sideA: '#d97706', sideB: '#92400e', stroke: 'rgba(0,0,0,0.45)' }
    : { top: '#cbd5e1', sideA: '#64748b', sideB: '#334155', stroke: 'rgba(0,0,0,0.45)' };
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(wristX, wristY, clawZ, 2.5, 1.15, robot.headingDeg),
    1.8,
    wristColor,
  );
  // Side-mounted V5 Smart Motor housing driving the 180° wrist flip
  const motorX = wristX + rx * 2.15;
  const motorY = wristY + ry * 2.15;
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(motorX, motorY, clawZ + 0.15, 0.9, 1.2, robot.headingDeg),
    1.5,
    { top: '#1e293b', sideA: '#0f172a', sideB: '#020617', stroke: '#22c55e' },
  );

  // Articulated Left & Right Claw Jaws that spread open/close with robot.clawOpen
  // and subtly roll visually during the 180° wrist flip transition
  const flipZOffset = Math.sin(flipRad) * 0.7;
  const jawSpread = 1.65 + robot.clawOpen * 1.95;
  const jawAngle = robot.clawOpen * 22;
  const jawReach = halfL + 3.45;
  for (const side of [-1, 1] as const) {
    const jx = robot.x + fx * jawReach + rx * side * jawSpread;
    const jy = robot.y + fy * jawReach + ry * side * jawSpread;
    const jHeading = robot.headingDeg + side * jawAngle;
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(jx, jy, clawZ + 0.1 + side * flipZOffset, 0.52, 2.45, jHeading),
      1.55,
      { top: '#e2e8f0', sideA: '#94a3b8', sideB: '#475569', stroke: 'rgba(15,23,42,0.45)' },
    );
    // High-grip green rubberized tip pad on inner claw tip
    const tipX = jx + fx * 1.55 - rx * side * 0.42;
    const tipY = jy + fy * 1.55 - ry * side * 0.42;
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(tipX, tipY, clawZ + 0.15, 0.35, 0.95, jHeading),
      1.45,
      { top: '#22c55e', sideA: '#16a34a', sideB: '#15803d', stroke: 'rgba(0,0,0,0.35)' },
    );
  }
}

function drawRobot3D(
  ctx: CanvasRenderingContext2D,
  cam: Camera3D,
  state: DriverSimState,
  cfg: PracticeRobotConfig,
) {
  const { robot } = state;
  const halfW = cfg.widthIn / 2;
  const halfL = cfg.lengthIn / 2;
  const pal = FINISH_PALETTE[cfg.finish];
  const plateColor = cfg.alliance === 'red' ? '#dc2626' : '#1d4ed8';

  // Soft floor shadow + subtle alliance ground halo
  drawPoly(
    ctx,
    cam,
    makeOrientedRectCorners(robot.x + 0.9, robot.y - 0.9, 0.08, halfW + 1.0, halfL + 1.0, robot.headingDeg),
    'rgba(0, 0, 0, 0.32)',
  );

  const centerFloor = projectPoint3D(cam, robot.x, robot.y, 0.12);
  if (centerFloor) {
    const r = Math.max(10, Math.hypot(halfW, halfL) * 0.95 * centerFloor.scale);
    ctx.beginPath();
    ctx.ellipse(centerFloor.sx, centerFloor.sy, r, r * 0.68, 0, 0, Math.PI * 2);
    ctx.strokeStyle = cfg.alliance === 'red' ? 'rgba(239, 68, 68, 0.45)' : 'rgba(59, 130, 246, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Main extruded chassis deck
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(robot.x, robot.y, 1.0, halfW, halfL, robot.headingDeg),
    3.8,
    { top: pal.top, sideA: pal.side, sideB: pal.dark, stroke: 'rgba(0,0,0,0.45)' },
  );

  // Recessed electronics bay
  drawPoly(
    ctx,
    cam,
    makeOrientedRectCorners(robot.x, robot.y, 4.9, halfW * 0.7, halfL * 0.68, robot.headingDeg),
    '#1f2329',
    pal.trim,
    0.85,
  );

  const rad = (robot.headingDeg * Math.PI) / 180;
  const fx = Math.sin(rad);
  const fy = Math.cos(rad);
  const rx = Math.cos(rad);
  const ry = -Math.sin(rad);

  // V5 Brain screen & Battery pack on rear deck for detailed competition look
  const brainX = robot.x - fx * (halfL * 0.32) - rx * (halfW * 0.22);
  const brainY = robot.y - fy * (halfL * 0.32) - ry * (halfW * 0.22);
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(brainX, brainY, 4.9, 1.9, 1.5, robot.headingDeg),
    1.1,
    { top: '#0ea5e9', sideA: '#1e293b', sideB: '#0f172a', stroke: '#38bdf8' },
  );
  const battX = robot.x - fx * (halfL * 0.32) + rx * (halfW * 0.25);
  const battY = robot.y - fy * (halfL * 0.32) + ry * (halfW * 0.25);
  drawBox3D(
    ctx,
    cam,
    makeOrientedRectCorners(battX, battY, 4.9, 1.4, 2.2, robot.headingDeg),
    1.2,
    { top: '#334155', sideA: '#1f2937', sideB: '#111827', stroke: 'rgba(255,255,255,0.2)' },
  );

  // 4 visible wheel pods (angled 45° for x-drive)
  const wheelHeading = (side: -1 | 1, front: -1 | 1) =>
    cfg.driveBase === 'x-drive' ? robot.headingDeg + side * front * 45 : robot.headingDeg;
  const wheelColor =
    cfg.wheelSetup === 'high-grip'
      ? '#16a34a'
      : cfg.wheelSetup === 'traction-mid'
        ? '#111827'
        : '#334155';

  for (const side of [-1, 1] as const) {
    for (const front of [-1, 1] as const) {
      const wx = robot.x + rx * side * (halfW - 0.5) + fx * front * (halfL * 0.56);
      const wy = robot.y + ry * side * (halfW - 0.5) + fy * front * (halfL * 0.56);
      drawBox3D(
        ctx,
        cam,
        makeOrientedRectCorners(wx, wy, 0.2, 1.15, 1.85, wheelHeading(side, front)),
        3.1,
        { top: wheelColor, sideA: '#1e293b', sideB: '#0f172a', stroke: 'rgba(255,255,255,0.2)' },
      );
    }
  }

  // Front & rear alliance license plates
  for (const sign of [-1, 1] as const) {
    const px = robot.x + fx * sign * (halfL + 0.15);
    const py = robot.y + fy * sign * (halfL + 0.15);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(px, py, 2.2, 2.8, 0.35, robot.headingDeg),
      2.2,
      { top: plateColor, sideA: plateColor, sideB: plateColor, stroke: '#ffffff' },
    );
  }

  // Mechanism attachments
  if (cfg.mechanism === 'claw-cascade') {
    drawClawAnd3StageCascade(ctx, cam, state, cfg, pal);
  } else if (cfg.mechanism === 'stacker') {
    const towerH = 9.5 + robot.liftHeightIn * 0.8;
    for (const side of [-1, 1] as const) {
      const tx = robot.x + rx * side * (halfW * 0.56) + fx * (halfL * 0.15);
      const ty = robot.y + ry * side * (halfW * 0.56) + fy * (halfL * 0.15);
      drawBox3D(
        ctx,
        cam,
        makeOrientedRectCorners(tx, ty, 4.8, 0.85, 0.9, robot.headingDeg),
        towerH,
        { top: '#e2e8f0', sideA: '#94a3b8', sideB: '#64748b', stroke: 'rgba(0,0,0,0.35)' },
      );
    }
    const carX = robot.x + fx * (halfL * 0.65);
    const carY = robot.y + fy * (halfL * 0.65);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(carX, carY, 4.2 + robot.liftHeightIn, halfW * 0.62, 1.0, robot.headingDeg),
      1.3,
      { top: pal.trim, sideA: '#475569', sideB: '#334155', stroke: 'rgba(0,0,0,0.4)' },
    );
  } else if (cfg.mechanism === 'toggle-arm') {
    const armX = robot.x + fx * (halfL + 2.4);
    const armY = robot.y + fy * (halfL + 2.4);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(armX, armY, 6.2, halfW * 0.88, 1.1, robot.headingDeg),
      1.4,
      { top: OVERRIDE_COLORS.yellow, sideA: OVERRIDE_COLORS.yellowDark, sideB: '#854d0e', stroke: 'rgba(0,0,0,0.35)' },
    );
  } else {
    const wedgeX = robot.x + fx * (halfL + 1.4);
    const wedgeY = robot.y + fy * (halfL + 1.4);
    drawBox3D(
      ctx,
      cam,
      makeOrientedRectCorners(wedgeX, wedgeY, 0.4, halfW * 0.96, 1.8, robot.headingDeg),
      2.6,
      { top: '#64748b', sideA: '#475569', sideB: '#1e293b', stroke: 'rgba(255,255,255,0.22)' },
    );
  }

  // Forward heading pointer chevron on top deck
  const pBackL = projectPoint3D(cam, robot.x - rx * 2.2 - fx * 0.8, robot.y - ry * 2.2 - fy * 0.8, 5.15);
  const pTip = projectPoint3D(cam, robot.x + fx * 3.8, robot.y + fy * 3.8, 5.15);
  const pBackR = projectPoint3D(cam, robot.x + rx * 2.2 - fx * 0.8, robot.y + ry * 2.2 - fy * 0.8, 5.15);
  if (pBackL && pTip && pBackR) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pBackL.sx, pBackL.sy);
    ctx.lineTo(pTip.sx, pTip.sy);
    ctx.lineTo(pBackR.sx, pBackR.sy);
    ctx.stroke();
  }
}

export function renderDriverPracticeFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: DriverSimState,
  robotCfg: PracticeRobotConfig,
  station: CameraStation,
  eyeHeight: EyeHeightPreset,
  isDark: boolean,
) {
  const cam = createStationCamera(station, eyeHeight, width, height);

  // 1. Clean Apple studio arena backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  if (isDark) {
    bg.addColorStop(0, '#0c0d10');
    bg.addColorStop(1, '#1a1d24');
  } else {
    bg.addColorStop(0, '#e9edf3');
    bg.addColorStop(1, '#d8dde6');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Floor apron shadows for Red/Blue driver stations outside field walls
  drawPoly(
    ctx,
    cam,
    [
      [-92, -74, -0.2],
      [-72, -74, -0.2],
      [-72, 74, -0.2],
      [-92, 74, -0.2],
    ],
    'rgba(220, 38, 38, 0.16)',
  );
  drawPoly(
    ctx,
    cam,
    [
      [72, -74, -0.2],
      [92, -74, -0.2],
      [92, 74, -0.2],
      [72, 74, -0.2],
    ],
    'rgba(29, 78, 216, 0.16)',
  );

  // 2. 6×6 VEX Anti-Static Gray Foam Mat
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const x0 = -72 + c * 24;
      const y0 = -72 + r * 24;
      drawPoly(
        ctx,
        cam,
        [
          [x0, y0, 0],
          [x0 + 24, y0, 0],
          [x0 + 24, y0 + 24, 0],
          [x0, y0 + 24, 0],
        ],
        (r + c) % 2 === 0 ? OVERRIDE_COLORS.tileA : OVERRIDE_COLORS.tileB,
        OVERRIDE_COLORS.tileSeam,
        0.9,
      );
    }
  }

  // Highlight Midfield softly when the robot is inside it
  if (isPointInMidfield(state.robot.x, state.robot.y)) {
    drawPoly(
      ctx,
      cam,
      [
        [0, 24, 0.03],
        [24, 0, 0.03],
        [0, -24, 0.03],
        [-24, 0, 0.03],
      ],
      robotCfg.alliance === 'red'
        ? 'rgba(220, 38, 38, 0.18)'
        : 'rgba(16, 133, 230, 0.20)',
    );
  }

  // Official Override tape lines projected in 3D
  for (const seg of OVERRIDE_TAPE_LINES) {
    if (seg.points.length < 2) continue;
    const drawStrip = () => {
      ctx.beginPath();
      let started = false;
      for (const [tx, ty] of seg.points) {
        const pr = projectPoint3D(cam, tx, ty, 0.06);
        if (!pr) return false;
        if (!started) {
          ctx.moveTo(pr.sx, pr.sy);
          started = true;
        } else {
          ctx.lineTo(pr.sx, pr.sy);
        }
      }
      if (seg.closed) ctx.closePath();
      return true;
    };
    const pSample = projectPoint3D(cam, seg.points[0][0], seg.points[0][1], 0.06);
    const lw = Math.max(1.8, (pSample ? pSample.scale : 2) * seg.widthIn * 0.95);
    if (drawStrip()) {
      ctx.strokeStyle =
        seg.color === 'red'
          ? OVERRIDE_COLORS.tapeRed
          : seg.color === 'blue'
            ? OVERRIDE_COLORS.tapeBlue
            : OVERRIDE_COLORS.tapeWhite;
      ctx.lineWidth = lw;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      ctx.stroke();
    }
  }

  // 3. Far & side perimeter walls (drawn behind field contents)
  const walls: Array<{ id: string; x1: number; y1: number; x2: number; y2: number; near: boolean }> = [
    { id: 'north', x1: -72, y1: 72, x2: 72, y2: 72, near: false },
    { id: 'south', x1: -72, y1: -72, x2: 72, y2: -72, near: station === 'audience' },
    { id: 'west', x1: -72, y1: -72, x2: -72, y2: 72, near: station === 'red-station' },
    { id: 'east', x1: 72, y1: -72, x2: 72, y2: 72, near: station === 'blue-station' },
  ];
  for (const w of walls) {
    if (!w.near) drawWallSegment(ctx, cam, w.x1, w.y1, w.x2, w.y2, false);
  }

  // Check if robot is holding a piece and lined up with a Goal, or lined up with a Match Loader
  const holdingPiece = Boolean(state.robot.heldPinId || state.robot.heldCupId);
  const targetGoal = holdingPiece ? findTargetGoalForRobot(state.robot, robotCfg) : null;
  const canLoadMore = !state.robot.heldPinId || !state.robot.heldCupId;
  const targetLoader = canLoadMore ? findTargetLoaderForRobot(state.robot, robotCfg, state.timerMode) : null;

  // Pre-group stacked pieces per goal in ascending stackLevel order for atomic Goal+Stack rendering
  const stackedByGoal = new Map<string, SimPiece[]>();
  for (const piece of state.pieces) {
    if (!piece.stackedOnGoalId || piece.heldByRobot) continue;
    const arr = stackedByGoal.get(piece.stackedOnGoalId);
    if (arr) arr.push(piece);
    else stackedByGoal.set(piece.stackedOnGoalId, [piece]);
  }
  for (const arr of stackedByGoal.values()) {
    arr.sort((a, b) => a.stackLevel - b.stackLevel);
  }

  // 4. Depth-sorted 3D drawables (Goals+Stacks, Loaders, Toggles, Floor/Held Pieces, Robot)
  const drawables: Array<{ depth: number; draw: () => void }> = [];
  const depthOf = (x: number, y: number, z: number) => dot(sub([x, y, z], cam.pos), cam.forward);

  for (const goal of OVERRIDE_GOALS) {
    const isTargeted = targetGoal?.id === goal.id;
    const stack = stackedByGoal.get(goal.id) ?? [];
    drawables.push({
      depth: depthOf(goal.x, goal.y, 2.5),
      draw: () => drawGoal3D(ctx, cam, goal, isTargeted, stack),
    });
  }
  for (const loader of OVERRIDE_LOADERS) {
    const isRed = loader.alliance === 'red';
    const remPins = isRed ? state.loaderSupply.redPins : state.loaderSupply.bluePins;
    const remCups = isRed ? state.loaderSupply.redCups : state.loaderSupply.blueCups;
    const isTargeted = targetLoader?.id === loader.id;
    drawables.push({
      depth: depthOf(loader.x, loader.y, 8),
      draw: () => drawLoader3D(ctx, cam, loader, remPins, remCups, isTargeted),
    });
  }
  for (const toggle of state.toggles) {
    drawables.push({
      depth: depthOf(toggle.x, toggle.y, 12),
      draw: () => drawToggle3D(ctx, cam, toggle),
    });
  }
  for (const piece of state.pieces) {
    // Stacked pieces are already drawn atomically on top of their Goal in drawGoal3D!
    if (piece.stackedOnGoalId && !piece.heldByRobot) continue;

    let sortDepth: number;
    if (piece.heldByRobot) {
      // Draw bottom held piece first and top held piece on top, respecting 180° claw flip
      const isTopHeld = state.robot.clawFlipped ? piece.kind === 'cup' : piece.kind === 'pin';
      sortDepth = depthOf(state.robot.x, state.robot.y, 2.5) - 1.2 - (isTopHeld ? 0.25 : 0);
    } else if (piece.restingOnCupId) {
      // Starting standing Pin nested on top of a floor Cup draws cleanly AFTER the Cup
      sortDepth = depthOf(piece.x, piece.y, 1.5) - 0.35;
    } else {
      sortDepth = depthOf(piece.x, piece.y, piece.z + 1.5);
    }
    drawables.push({
      depth: sortDepth,
      draw: () => drawPiece3D(ctx, cam, piece),
    });
  }
  drawables.push({
    depth: depthOf(state.robot.x, state.robot.y, 2.5),
    draw: () => drawRobot3D(ctx, cam, state, robotCfg),
  });

  drawables.sort((a, b) => b.depth - a.depth);
  for (const item of drawables) {
    item.draw();
  }

  // 5. Near translucent polycarbonate wall (closest to human driver)
  for (const w of walls) {
    if (w.near) drawWallSegment(ctx, cam, w.x1, w.y1, w.x2, w.y2, true);
  }

  // 6. Subtle corner station badge confirming fixed human perspective (no FPV)
  const badgeLabel =
    station === 'red-station'
      ? 'Red Driver Station · Fixed View'
      : station === 'blue-station'
        ? 'Blue Driver Station · Fixed View'
        : 'Audience View · Fixed View';
  ctx.font = '600 11px -apple-system, BlinkMacSystemFont, sans-serif';
  const bw = ctx.measureText(badgeLabel).width + 20;
  ctx.fillStyle = isDark ? 'rgba(28, 28, 30, 0.78)' : 'rgba(255, 255, 255, 0.82)';
  ctx.beginPath();
  ctx.roundRect(12, 12, bw, 24, 999);
  ctx.fill();
  ctx.fillStyle = isDark ? '#f2f2f7' : '#1d1d1f';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, 22, 24.5);
}
