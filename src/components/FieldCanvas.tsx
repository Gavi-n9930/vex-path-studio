import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircleIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  WarningIcon,
} from './Icons.tsx';
import { FIELD_HALF_IN, FIELD_SIZE_IN } from '../engine/drivetrain.ts';
import {
  OVERRIDE_COLORS,
  OVERRIDE_CUPS,
  OVERRIDE_GOALS,
  OVERRIDE_LOADERS,
  OVERRIDE_PINS,
  OVERRIDE_TAPE_LINES,
  OVERRIDE_TOGGLES,
  type FieldCup,
  type FieldGoal,
  type FieldLoader,
  type FieldPin,
  type FieldToggle,
} from '../engine/fieldLayout.ts';
import {
  detectPathFromStroke,
  detectedPathToWaypoints,
  snapPointFromAnchor,
  type DetectedPath,
  type SnapKind,
} from '../engine/pathDetect.ts';
import { sampleAtTime } from '../engine/profiler.ts';
import {
  compassToUnitVec,
  getSegmentBezierPoints,
  resolveWaypoints,
  vecToCompassDeg,
  type Vec2,
} from '../engine/spline.ts';
import type {
  AllianceColor,
  DrivetrainConfig,
  RoutineMode,
  TrajectoryResult,
  Waypoint,
} from '../engine/types.ts';
import type { CanvasTool } from './Toolbar.tsx';

interface FieldCanvasProps {
  waypoints: Waypoint[];
  selectedWaypointId: string | null;
  onSelectWaypoint: (id: string) => void;
  onMoveWaypoint: (id: string, x: number, y: number, recordHistory: boolean) => void;
  onMoveHandle: (
    id: string,
    side: 'in' | 'out',
    headingDeg: number,
    lengthIn: number,
    recordHistory: boolean,
  ) => void;
  canvasTool: CanvasTool;
  onCommitDrawnPath: (waypoints: Waypoint[], mode: 'replace' | 'extend') => void;
  onAppendSnappedPoint: (x: number, y: number, headingDeg: number) => void;
  trajectory: TrajectoryResult;
  drivetrain: DrivetrainConfig;
  routineMode: RoutineMode;
  alliance: AllianceColor;
  blankField?: boolean;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: 0.5 | 1 | 2;
  onTogglePlay: () => void;
  onResetPlayback: () => void;
  onSeek: (timeSec: number) => void;
  onChangePlaybackRate: (rate: 0.5 | 1 | 2) => void;
}

type DragTarget =
  | { kind: 'waypoint'; id: string }
  | { kind: 'handle'; id: string; side: 'in' | 'out' };

interface DrawSession {
  rawPoints: Vec2[];
  startClient: { cx: number; cy: number };
  maxMovePx: number;
  extendFromEnd: boolean;
}

interface LiveDrawPreview {
  rawPoints: Vec2[];
  detected: DetectedPath;
  extendFromEnd: boolean;
}

function speedColor(ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio));
  if (t < 0.5) {
    const f = t / 0.5;
    const r = Math.round(0 + f * 52);
    const g = Math.round(122 + f * 77);
    const b = Math.round(255 - f * 166);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const f = (t - 0.5) / 0.5;
  const r = Math.round(52 + f * 203);
  const g = Math.round(199 - f * 140);
  const b = Math.round(89 - f * 41);
  return `rgb(${r}, ${g}, ${b})`;
}

function clampField(v: number, snap: boolean): number {
  const snapped = snap ? Math.round(v / 2) * 2 : Math.round(v * 2) / 2;
  return Math.max(-68, Math.min(68, snapped));
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function pinPalette(color: 'yellow' | 'red' | 'blue') {
  if (color === 'red') {
    return { main: OVERRIDE_COLORS.red, dark: OVERRIDE_COLORS.redDark, light: OVERRIDE_COLORS.redLight };
  }
  if (color === 'blue') {
    return { main: OVERRIDE_COLORS.blue, dark: OVERRIDE_COLORS.blueDark, light: OVERRIDE_COLORS.blueLight };
  }
  return {
    main: OVERRIDE_COLORS.yellow,
    dark: OVERRIDE_COLORS.yellowDark,
    light: OVERRIDE_COLORS.yellowLight,
  };
}

function useSystemDarkMode(): boolean {
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return dark;
}

function drawCheckeredPerimeter(
  ctx: CanvasRenderingContext2D,
  pad: number,
  fieldPx: number,
) {
  const rim = Math.max(5, Math.min(8, fieldPx * 0.013));
  const ox = pad - rim;
  const oy = pad - rim;
  const outerW = fieldPx + rim * 2;

  ctx.fillStyle = OVERRIDE_COLORS.perimeterOuter;
  drawRoundedRect(ctx, ox, oy, outerW, outerW, 6);
  ctx.fill();

  // Alternating black-and-white checkered GPS border pattern along all 4 rails
  const cell = Math.max(6, Math.round(fieldPx / 48));
  const innerRim = Math.max(2.5, rim * 0.45);
  const strips: Array<[number, number, number, number, boolean]> = [
    [pad, pad - innerRim - 1, fieldPx, innerRim, true],
    [pad, pad + fieldPx + 1, fieldPx, innerRim, true],
    [pad - innerRim - 1, pad, innerRim, fieldPx, false],
    [pad + fieldPx + 1, pad, innerRim, fieldPx, false],
  ];
  for (const [sx, sy, sw, sh, horiz] of strips) {
    const total = horiz ? sw : sh;
    const count = Math.ceil(total / cell);
    for (let i = 0; i < count; i++) {
      const start = i * cell;
      const len = Math.min(cell, total - start);
      ctx.fillStyle = i % 2 === 0 ? OVERRIDE_COLORS.gpsDark : OVERRIDE_COLORS.gpsLight;
      if (horiz) {
        ctx.fillRect(sx + start, sy, len, sh);
      } else {
        ctx.fillRect(sx, sy + start, sw, len);
      }
    }
  }

  ctx.strokeStyle = OVERRIDE_COLORS.perimeterInner;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(pad, pad, fieldPx, fieldPx);
}

function drawTileSeams(
  ctx: CanvasRenderingContext2D,
  pad: number,
  fieldPx: number,
) {
  const tilePx = fieldPx / 6;
  ctx.strokeStyle = OVERRIDE_COLORS.tileSeam;
  ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) {
    const p = pad + i * tilePx;
    ctx.beginPath();
    ctx.moveTo(p, pad);
    ctx.lineTo(p, pad + fieldPx);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pad, p);
    ctx.lineTo(pad + fieldPx, p);
    ctx.stroke();
  }

  // Subtle interlocking foam-tile tooth marks along each interior seam
  ctx.fillStyle = OVERRIDE_COLORS.tileTeeth;
  const teethPerTile = 8;
  const toothW = Math.max(1.5, tilePx / 26);
  const toothD = Math.max(1.2, tilePx / 42);
  for (let seam = 1; seam < 6; seam++) {
    const sPos = pad + seam * tilePx;
    for (let t = 0; t < 6; t++) {
      const base = pad + t * tilePx;
      for (let k = 1; k < teethPerTile; k++) {
        const off = base + (k / teethPerTile) * tilePx;
        const flip = k % 2 === 0 ? -toothD : 0;
        ctx.fillRect(sPos + flip, off - toothW / 2, toothD, toothW);
        ctx.fillRect(off - toothW / 2, sPos + flip, toothW, toothD);
      }
    }
  }
}

function drawToggle(
  ctx: CanvasRenderingContext2D,
  toggle: FieldToggle,
  fieldToCanvas: (fx: number, fy: number) => { cx: number; cy: number },
  pxPerIn: number,
) {
  const pt = fieldToCanvas(toggle.x, toggle.y);
  const lenPx = toggle.lengthIn * pxPerIn;
  const depthPx = Math.max(5.5, toggle.depthIn * pxPerIn);
  const accent = toggle.allianceSide === 'red' ? OVERRIDE_COLORS.red : OVERRIDE_COLORS.blue;

  ctx.save();
  ctx.translate(pt.cx, pt.cy);
  if (toggle.orientation === 'vertical') {
    ctx.rotate(Math.PI / 2);
  }

  // Outer alliance-color rear face strip (away from field center)
  const isOuterTop = toggle.y > 0 || toggle.x > 0;
  const outerOffset = isOuterTop ? -depthPx * 0.65 : depthPx * 0.15;

  // Soft drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  drawRoundedRect(ctx, -lenPx / 2, -depthPx / 2 + 1, lenPx, depthPx, 2.5);
  ctx.fill();

  // Yellow inward-facing toggle bar
  ctx.fillStyle = OVERRIDE_COLORS.yellow;
  ctx.strokeStyle = OVERRIDE_COLORS.yellowDark;
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, -lenPx / 2, -depthPx / 2, lenPx, depthPx, 2.5);
  ctx.fill();
  ctx.stroke();

  // Thin alliance-color strip indicating exterior face color
  ctx.fillStyle = accent;
  ctx.fillRect(-lenPx / 2 + 3, outerOffset, lenPx - 6, Math.max(2, depthPx * 0.34));

  // Metallic end mounts
  const mountW = Math.max(3, 1.3 * pxPerIn);
  ctx.fillStyle = '#3a3f47';
  ctx.fillRect(-lenPx / 2 - mountW * 0.35, -depthPx * 0.62, mountW, depthPx * 1.24);
  ctx.fillRect(lenPx / 2 - mountW * 0.65, -depthPx * 0.62, mountW, depthPx * 1.24);

  ctx.restore();
}

function drawLoader(
  ctx: CanvasRenderingContext2D,
  loader: FieldLoader,
  fieldToCanvas: (fx: number, fy: number) => { cx: number; cy: number },
  pxPerIn: number,
) {
  const pt = fieldToCanvas(loader.x, loader.y);
  const depthPx = loader.depthIn * pxPerIn;
  const widthPx = loader.widthIn * pxPerIn;
  const isLeft = loader.wall === 'left';
  const dir = isLeft ? 1 : -1;
  const trim = loader.alliance === 'red' ? OVERRIDE_COLORS.red : OVERRIDE_COLORS.blue;
  const trimDark = loader.alliance === 'red' ? OVERRIDE_COLORS.redDark : OVERRIDE_COLORS.blueDark;

  const x0 = isLeft ? pt.cx : pt.cx - depthPx;
  const y0 = pt.cy - widthPx / 2;

  ctx.save();
  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  drawRoundedRect(ctx, x0 + dir * 1, y0 + 1.5, depthPx, widthPx, 3);
  ctx.fill();

  // Dark chute base bracket
  ctx.fillStyle = OVERRIDE_COLORS.loaderBody;
  ctx.strokeStyle = trimDark;
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, x0, y0, depthPx, widthPx, 3);
  ctx.fill();
  ctx.stroke();

  // Colored alliance flange trim
  ctx.fillStyle = trim;
  const lipW = Math.max(2.5, depthPx * 0.28);
  ctx.fillRect(isLeft ? x0 : x0 + depthPx - lipW, y0 + 1, lipW, widthPx - 2);

  // Translucent circular top chute opening
  const openR = (loader.openingDiameterIn / 2) * pxPerIn * 0.85;
  const openCx = x0 + depthPx * (isLeft ? 0.56 : 0.44);
  ctx.beginPath();
  ctx.arc(openCx, pt.cy, openR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220, 232, 244, 0.42)';
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = Math.max(1.2, pxPerIn * 0.28);
  ctx.stroke();

  ctx.restore();
}

function drawGoal(
  ctx: CanvasRenderingContext2D,
  goal: FieldGoal,
  fieldToCanvas: (fx: number, fy: number) => { cx: number; cy: number },
  pxPerIn: number,
) {
  const pt = fieldToCanvas(goal.x, goal.y);
  const size = goal.widthIn * pxPerIn;
  const isTall = goal.kind === 'neutral-tall';
  const r = size * 0.24;

  const baseColor =
    goal.kind === 'alliance-red'
      ? OVERRIDE_COLORS.red
      : goal.kind === 'alliance-blue'
        ? OVERRIDE_COLORS.blue
        : OVERRIDE_COLORS.goalBlack;
  const rimColor =
    goal.kind === 'alliance-red'
      ? OVERRIDE_COLORS.redDark
      : goal.kind === 'alliance-blue'
        ? OVERRIDE_COLORS.blueDark
        : OVERRIDE_COLORS.goalTrim;

  ctx.save();
  ctx.translate(pt.cx, pt.cy);

  // Contact shadow (stronger for tall center goal)
  ctx.fillStyle = isTall ? 'rgba(0, 0, 0, 0.45)' : 'rgba(0, 0, 0, 0.34)';
  drawRoundedRect(
    ctx,
    -size / 2 + (isTall ? 2.5 : 1.5),
    -size / 2 + (isTall ? 3.5 : 2),
    size,
    size,
    r,
  );
  ctx.fill();

  // Outer chamfered base
  ctx.fillStyle = baseColor;
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = Math.max(1.2, pxPerIn * 0.25);
  drawRoundedRect(ctx, -size / 2, -size / 2, size, size, r);
  ctx.fill();
  ctx.stroke();

  // Recessed side pocket accents (subtle yellow markers on neutral goals)
  if (goal.kind === 'neutral-short' || goal.kind === 'neutral-tall') {
    const pipW = size * 0.28;
    const pipT = Math.max(1.6, size * 0.08);
    ctx.fillStyle = 'rgba(244, 206, 22, 0.85)';
    ctx.fillRect(-pipW / 2, -size / 2 + 1, pipW, pipT);
    ctx.fillRect(-pipW / 2, size / 2 - pipT - 1, pipW, pipT);
    ctx.fillRect(-size / 2 + 1, -pipW / 2, pipT, pipW);
    ctx.fillRect(size / 2 - pipT - 1, -pipW / 2, pipT, pipW);
  }

  // Upper beveled flat deck
  const topSize = size * 0.68;
  ctx.fillStyle =
    goal.kind === 'alliance-red'
      ? '#c01f1f'
      : goal.kind === 'alliance-blue'
        ? '#0d6ec2'
        : '#292d34';
  drawRoundedRect(ctx, -topSize / 2, -topSize / 2, topSize, topSize, topSize * 0.22);
  ctx.fill();

  // Dark circular top bore
  const boreR = (goal.openingDiameterIn / 2) * pxPerIn;
  ctx.beginPath();
  ctx.arc(0, 0, boreR, 0, Math.PI * 2);
  ctx.fillStyle = '#0d0f12';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Tall center goal extra ring cue
  if (isTall) {
    ctx.strokeStyle = 'rgba(244, 206, 22, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCup(
  ctx: CanvasRenderingContext2D,
  cup: FieldCup,
  fieldToCanvas: (fx: number, fy: number) => { cx: number; cy: number },
  pxPerIn: number,
) {
  const pt = fieldToCanvas(cup.x, cup.y);
  const r = Math.max(3.5, (cup.diameterIn / 2) * pxPerIn);

  ctx.save();
  ctx.translate(pt.cx, pt.cy);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
  ctx.beginPath();
  ctx.arc(0.8, 1.1, r, 0, Math.PI * 2);
  ctx.fill();

  if (cup.orientation === 'gray-up') {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = OVERRIDE_COLORS.cupGray;
    ctx.fill();
    ctx.strokeStyle = '#25282e';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.fillStyle = OVERRIDE_COLORS.cupGrayInner;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = OVERRIDE_COLORS.cupClearFill;
    ctx.fill();
    ctx.strokeStyle = OVERRIDE_COLORS.cupClearRim;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(60, 68, 82, 0.35)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  ctx.restore();
}

function drawPin(
  ctx: CanvasRenderingContext2D,
  pin: FieldPin,
  fieldToCanvas: (fx: number, fy: number) => { cx: number; cy: number },
  pxPerIn: number,
) {
  const pt = fieldToCanvas(pin.x, pin.y);
  ctx.save();
  ctx.translate(pt.cx, pt.cy);

  if (pin.orientation.kind === 'standing') {
    const pal = pinPalette(pin.orientation.topColor);
    const r = Math.max(3.6, (pin.diameterIn / 2) * pxPerIn * (pin.matchOnly ? 0.78 : 0.88));

    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.arc(0.8, 1.1, r, 0, Math.PI * 2);
    ctx.fill();

    // Base flange ring
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = pal.main;
    ctx.fill();
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mid taper ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
    ctx.fillStyle = pal.light;
    ctx.fill();
    ctx.strokeStyle = pal.dark;
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Tip cap
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = pal.main;
    ctx.fill();
  } else {
    // Horizontal tapered two-tone Pin (local -Y points outward along angleDeg; +Y points inward toward center cup)
    ctx.rotate((pin.orientation.angleDeg * Math.PI) / 180);
    const halfLen = (pin.lengthIn / 2) * pxPerIn;
    const halfFlange = (pin.diameterIn / 2) * pxPerIn * 0.72;
    const halfTip = Math.max(1.5, 0.7 * pxPerIn);
    const outerPal = pinPalette(pin.orientation.outerColor);
    const innerPal = pinPalette(pin.orientation.innerColor);

    // Shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath();
    ctx.moveTo(-halfTip + 0.8, -halfLen + 1.2);
    ctx.lineTo(halfTip + 0.8, -halfLen + 1.2);
    ctx.lineTo(halfFlange + 0.8, 1.2);
    ctx.lineTo(halfTip + 0.8, halfLen + 1.2);
    ctx.lineTo(-halfTip + 0.8, halfLen + 1.2);
    ctx.lineTo(-halfFlange + 0.8, 1.2);
    ctx.closePath();
    ctx.fill();

    // Outer half (Red or Blue)
    ctx.beginPath();
    ctx.moveTo(-halfTip, -halfLen);
    ctx.lineTo(halfTip, -halfLen);
    ctx.lineTo(halfFlange, 0);
    ctx.lineTo(-halfFlange, 0);
    ctx.closePath();
    ctx.fillStyle = outerPal.main;
    ctx.fill();
    ctx.strokeStyle = outerPal.dark;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Inner half (Yellow pointing toward cross cup)
    ctx.beginPath();
    ctx.moveTo(-halfFlange, 0);
    ctx.lineTo(halfFlange, 0);
    ctx.lineTo(halfTip, halfLen);
    ctx.lineTo(-halfTip, halfLen);
    ctx.closePath();
    ctx.fillStyle = innerPal.main;
    ctx.fill();
    ctx.strokeStyle = innerPal.dark;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Center collar divider
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-halfFlange * 0.96, 0);
    ctx.lineTo(halfFlange * 0.96, 0);
    ctx.stroke();
  }

  ctx.restore();
}

function snapBadgeColor(kind: SnapKind): string {
  if (kind === 'cardinal') return '#38bdf8';
  if (kind === 'diagonal45') return '#fde047';
  return '#e2e8f0';
}

export function FieldCanvas({
  waypoints,
  selectedWaypointId,
  onSelectWaypoint,
  onMoveWaypoint,
  onMoveHandle,
  canvasTool,
  onCommitDrawnPath,
  onAppendSnappedPoint,
  trajectory,
  drivetrain,
  routineMode,
  alliance,
  blankField = false,
  currentTime,
  isPlaying,
  playbackRate,
  onTogglePlay,
  onResetPlayback,
  onSeek,
  onChangePlaybackRate,
}: FieldCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const drawSessionRef = useRef<DrawSession | null>(null);

  const [canvasPx, setCanvasPx] = useState(600);
  const [isDragging, setIsDragging] = useState(false);
  const [autoLineSnap, setAutoLineSnap] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showSweptEnvelope, setShowSweptEnvelope] = useState(false);
  const [showPieces, setShowPieces] = useState(true);
  const [livePreview, setLivePreview] = useState<LiveDrawPreview | null>(null);
  const isDark = useSystemDarkMode();

  const resolvedWaypoints = useMemo(() => resolveWaypoints(waypoints), [waypoints]);
  const activeSample = useMemo(
    () => sampleAtTime(trajectory, currentTime),
    [trajectory, currentTime],
  );

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 80) {
        setCanvasPx(Math.round(width));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = Math.max(32, Math.round(canvasPx * 0.068));
  const fieldPx = Math.max(100, canvasPx - pad * 2);

  const fieldToCanvas = useCallback(
    (fx: number, fy: number) => ({
      cx: pad + ((fx + FIELD_HALF_IN) / FIELD_SIZE_IN) * fieldPx,
      cy: pad + ((FIELD_HALF_IN - fy) / FIELD_SIZE_IN) * fieldPx,
    }),
    [pad, fieldPx],
  );

  const canvasToField = useCallback(
    (cx: number, cy: number) => ({
      fx: ((cx - pad) / fieldPx) * FIELD_SIZE_IN - FIELD_HALF_IN,
      fy: FIELD_HALF_IN - ((cy - pad) / fieldPx) * FIELD_SIZE_IN,
    }),
    [pad, fieldPx],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasPx * dpr);
    canvas.height = Math.round(canvasPx * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pal = isDark
      ? {
          frame: '#141416',
          coord: 'rgba(235, 235, 245, 0.68)',
          handle: '#3f9eff',
          sweepFill: 'rgba(10, 132, 255, 0.14)',
          sweepStroke: 'rgba(56, 189, 248, 0.36)',
          collisionFill: 'rgba(255, 69, 58, 0.25)',
          collisionStroke: '#ff453a',
          chassisDeck: '#2c2c2e',
          chassisRail: '#8e8e93',
          chassisInner: '#1c1c1e',
          wheelRubber: '#3a3a3c',
        }
      : {
          frame: '#f5f5f7',
          coord: 'rgba(60, 60, 67, 0.78)',
          handle: '#0062ce',
          sweepFill: 'rgba(0, 122, 255, 0.12)',
          sweepStroke: 'rgba(0, 98, 206, 0.32)',
          collisionFill: 'rgba(198, 40, 40, 0.22)',
          collisionStroke: '#c62828',
          chassisDeck: '#f8f9fb',
          chassisRail: '#3a3a3c',
          chassisInner: '#dce0e6',
          wheelRubber: '#1d1d1f',
        };

    const pxPerIn = fieldPx / FIELD_SIZE_IN;

    // 1. Neutral Apple canvas surround
    ctx.fillStyle = pal.frame;
    ctx.fillRect(0, 0, canvasPx, canvasPx);

    if (blankField) {
      // Clean blank calibration grid (no game field mat, tape, goals, loaders, or pieces)
      const bgSurface = isDark ? '#1c1c1e' : '#ffffff';
      const gridColor = isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(60, 60, 67, 0.10)';
      const axisColor = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(60, 60, 67, 0.24)';
      const borderColor = isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(60, 60, 67, 0.22)';

      ctx.fillStyle = bgSurface;
      drawRoundedRect(ctx, pad, pad, fieldPx, fieldPx, 6);
      ctx.fill();

      const tilePx = fieldPx / 6;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        const p = pad + i * tilePx;
        ctx.beginPath();
        ctx.moveTo(p, pad);
        ctx.lineTo(p, pad + fieldPx);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(pad, p);
        ctx.lineTo(pad + fieldPx, p);
        ctx.stroke();
      }

      // Subtle dashed center X=0 and Y=0 calibration axes
      const origin = fieldToCanvas(0, 0);
      ctx.strokeStyle = axisColor;
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(origin.cx, pad);
      ctx.lineTo(origin.cx, pad + fieldPx);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, origin.cy);
      ctx.lineTo(pad + fieldPx, origin.cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.25;
      drawRoundedRect(ctx, pad, pad, fieldPx, fieldPx, 6);
      ctx.stroke();
    } else {
      // 2. Perimeter rail & checkered GPS strip
      drawCheckeredPerimeter(ctx, pad, fieldPx);

      // 3. Real VEX Anti-Static Gray Foam Tiles (6×6)
      const tilePx = fieldPx / 6;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 6; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? OVERRIDE_COLORS.tileA : OVERRIDE_COLORS.tileB;
          ctx.fillRect(pad + c * tilePx, pad + r * tilePx, tilePx, tilePx);
        }
      }
      drawTileSeams(ctx, pad, fieldPx);

      // 4. Official Override Field Tape Lines (clipped flush to interior perimeter)
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad, pad, fieldPx, fieldPx);
      ctx.clip();

      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      for (const seg of OVERRIDE_TAPE_LINES) {
        if (seg.points.length < 2) continue;
        const trace = () => {
          ctx.beginPath();
          const first = fieldToCanvas(seg.points[0][0], seg.points[0][1]);
          ctx.moveTo(first.cx, first.cy);
          for (let i = 1; i < seg.points.length; i++) {
            const p = fieldToCanvas(seg.points[i][0], seg.points[i][1]);
            ctx.lineTo(p.cx, p.cy);
          }
          if (seg.closed) ctx.closePath();
        };
        const wPx = Math.max(1.8, seg.widthIn * pxPerIn);
        if (seg.color === 'white') {
          trace();
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
          ctx.lineWidth = wPx + 1.1;
          ctx.stroke();
        }
        trace();
        ctx.strokeStyle =
          seg.color === 'red'
            ? OVERRIDE_COLORS.tapeRed
            : seg.color === 'blue'
              ? OVERRIDE_COLORS.tapeBlue
              : OVERRIDE_COLORS.tapeWhite;
        ctx.lineWidth = wPx;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Coordinate ticks around the perimeter
    ctx.fillStyle = pal.coord;
    const tickFontSize = canvasPx < 420 ? 9 : 10;
    ctx.font = `600 ${tickFontSize}px ui-monospace, "SF Mono", Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const xTicks = [-72, -48, -24, 0, 24, 48, 72];
    for (const val of xTicks) {
      const pt = fieldToCanvas(val, -72);
      ctx.fillText(`${val}"`, pt.cx, pad + fieldPx + pad * 0.56);
    }
    ctx.textAlign = 'right';
    for (const val of [-72, -24, 0, 24, 72]) {
      const pt = fieldToCanvas(-72, val);
      ctx.fillText(`${val}"`, pad - 9, pt.cy);
    }

    if (!blankField) {
      // 5. All 4 Wall Toggles & 4 Match Loaders
      for (const toggle of OVERRIDE_TOGGLES) {
        drawToggle(ctx, toggle, fieldToCanvas, pxPerIn);
      }
      for (const loader of OVERRIDE_LOADERS) {
        drawLoader(ctx, loader, fieldToCanvas, pxPerIn);
      }

      // 6. All 9 Goals
      for (const goal of OVERRIDE_GOALS) {
        drawGoal(ctx, goal, fieldToCanvas, pxPerIn);
      }

      // 7. All On-Field Cups (36) & Pins (37 Match / 32 Skills)
      if (showPieces) {
        for (const cup of OVERRIDE_CUPS) {
          drawCup(ctx, cup, fieldToCanvas, pxPerIn);
        }
        for (const pin of OVERRIDE_PINS) {
          if (pin.matchOnly && routineMode !== 'match') continue;
          drawPin(ctx, pin, fieldToCanvas, pxPerIn);
        }
      }
    }

    // 8. Swept chassis footprint corridor (optional toggle)
    const samples = trajectory.samples;
    if (showSweptEnvelope && samples.length > 1) {
      const envStep = Math.max(1, Math.floor(samples.length / 40));
      for (let i = 0; i < samples.length; i += envStep) {
        const s = samples[i];
        const pt = fieldToCanvas(s.x, s.y);
        ctx.save();
        ctx.translate(pt.cx, pt.cy);
        ctx.rotate((s.headingDeg * Math.PI) / 180);
        const w = drivetrain.robotWidthIn * pxPerIn;
        const l = drivetrain.robotLengthIn * pxPerIn;
        ctx.fillStyle = s.wallCollision ? pal.collisionFill : pal.sweepFill;
        ctx.strokeStyle = s.wallCollision ? pal.collisionStroke : pal.sweepStroke;
        ctx.lineWidth = s.wallCollision ? 1.4 : 0.8;
        drawRoundedRect(ctx, -w / 2, -l / 2, w, l, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 9. Velocity-encoded spline with adaptive halo for crisp legibility
    const vRef = Math.max(1, trajectory.drivetrainMetrics.realisticSpeedInPerSec);
    const isReplacingStroke = livePreview !== null && !livePreview.extendFromEnd;
    if (samples.length > 1) {
      ctx.save();
      if (isReplacingStroke) ctx.globalAlpha = 0.35;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Subtle casing halo (lighter on clean white calibration background)
      ctx.beginPath();
      const firstPt = fieldToCanvas(samples[0].x, samples[0].y);
      ctx.moveTo(firstPt.cx, firstPt.cy);
      for (let i = 1; i < samples.length; i++) {
        const pb = fieldToCanvas(samples[i].x, samples[i].y);
        ctx.lineTo(pb.cx, pb.cy);
      }
      ctx.strokeStyle = blankField && !isDark ? 'rgba(0, 0, 0, 0.12)' : 'rgba(0, 0, 0, 0.5)';
      ctx.lineWidth = blankField && !isDark ? 5.6 : 6.6;
      ctx.stroke();

      // Colored velocity segments
      for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1];
        const b = samples[i];
        const pa = fieldToCanvas(a.x, a.y);
        const pb = fieldToCanvas(b.x, b.y);
        ctx.strokeStyle = b.wallCollision ? pal.collisionStroke : speedColor(b.speed / vRef);
        ctx.lineWidth = b.reverse ? 3.5 : 4.2;
        ctx.setLineDash(b.reverse ? [6, 5] : []);
        ctx.beginPath();
        ctx.moveTo(pa.cx, pa.cy);
        ctx.lineTo(pb.cx, pb.cy);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Directional chevrons
      const arrowStep = Math.max(8, Math.floor(samples.length / 9));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 1.65;
      for (let i = arrowStep; i < samples.length - 4; i += arrowStep) {
        const a = samples[i - 1];
        const b = samples[i];
        const pa = fieldToCanvas(a.x, a.y);
        const pb = fieldToCanvas(b.x, b.y);
        const ang = Math.atan2(pb.cy - pa.cy, pb.cx - pa.cx);
        ctx.save();
        ctx.translate(pb.cx, pb.cy);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-4, -3.5);
        ctx.lineTo(2, 0);
        ctx.lineTo(-4, 3.5);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 10. Tangent handles (Edit mode only)
    const selIdx = resolvedWaypoints.findIndex((w) => w.id === selectedWaypointId);
    if (canvasTool === 'edit' && selIdx >= 0) {
      const wp = resolvedWaypoints[selIdx];
      const center = fieldToCanvas(wp.x, wp.y);
      const drawHandle = (side: 'in' | 'out', segIdx: number) => {
        if (segIdx < 0 || segIdx >= resolvedWaypoints.length - 1) return;
        const bez = getSegmentBezierPoints(
          resolvedWaypoints[segIdx],
          resolvedWaypoints[segIdx + 1],
        );
        const hPt = side === 'out' ? bez.p1 : bez.p2;
        const hc = fieldToCanvas(hPt.x, hPt.y);
        ctx.strokeStyle = pal.handle;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(center.cx, center.cy);
        ctx.lineTo(hc.cx, hc.cy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = isDark ? '#1c1c1e' : '#ffffff';
        ctx.strokeStyle = pal.handle;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hc.cx, hc.cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      };
      drawHandle('in', selIdx - 1);
      drawHandle('out', selIdx);
    }

    // 11. Generic V5 Robot sprite (held stationary & dimmed slightly while drawing a path)
    if (samples.length > 0) {
      const rPt = fieldToCanvas(activeSample.x, activeSample.y);
      const wPx = drivetrain.robotWidthIn * pxPerIn;
      const lPx = drivetrain.robotLengthIn * pxPerIn;
      const cornerR = Math.max(4, Math.min(wPx, lPx) * 0.14);
      const allianceHex = alliance === 'blue' ? '#1085e6' : '#d92626';

      ctx.save();
      if (livePreview !== null) ctx.globalAlpha = 0.55;
      ctx.translate(rPt.cx, rPt.cy);
      ctx.rotate((activeSample.headingDeg * Math.PI) / 180);

      // Soft contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      drawRoundedRect(ctx, -wPx / 2 + 1.5, -lPx / 2 + 2.5, wPx, lPx, cornerR);
      ctx.fill();

      // outer chassis shell
      ctx.fillStyle = pal.chassisDeck;
      ctx.strokeStyle = pal.chassisRail;
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, -wPx / 2, -lPx / 2, wPx, lPx, cornerR);
      ctx.fill();
      ctx.stroke();

      // Recessed inner electronics bay
      const bayInset = Math.max(5, wPx * 0.18);
      ctx.fillStyle = pal.chassisInner;
      drawRoundedRect(
        ctx,
        -wPx / 2 + bayInset,
        -lPx / 2 + bayInset * 0.85,
        wPx - bayInset * 2,
        lPx - bayInset * 1.7,
        Math.max(2, cornerR * 0.5),
      );
      ctx.fill();

      // Four omni-wheel pods with live left/right speed indicators
      const wheelW = Math.max(4, wPx * 0.12);
      const wheelL = Math.max(9, lPx * 0.24);
      const wheelOffsetX = wPx * 0.42;
      const wheelOffsetY = lPx * 0.26;
      const leftRatio = Math.min(1, Math.abs(activeSample.leftWheelVel) / vRef);
      const rightRatio = Math.min(1, Math.abs(activeSample.rightWheelVel) / vRef);

      const drawWheel = (wx: number, wy: number, intensity: number) => {
        ctx.fillStyle = pal.wheelRubber;
        drawRoundedRect(ctx, wx - wheelW / 2, wy - wheelL / 2, wheelW, wheelL, wheelW * 0.4);
        ctx.fill();
        if (intensity > 0.04) {
          ctx.fillStyle = speedColor(intensity);
          const fh = wheelL * intensity;
          drawRoundedRect(ctx, wx - wheelW / 2, wy - fh / 2, wheelW, fh, wheelW * 0.35);
          ctx.fill();
        }
      };
      drawWheel(-wheelOffsetX, -wheelOffsetY, leftRatio);
      drawWheel(-wheelOffsetX, wheelOffsetY, leftRatio);
      drawWheel(wheelOffsetX, -wheelOffsetY, rightRatio);
      drawWheel(wheelOffsetX, wheelOffsetY, rightRatio);

      // Front alliance accent bumper bar
      ctx.fillStyle = allianceHex;
      drawRoundedRect(ctx, -wPx * 0.28, -lPx / 2 + 2.5, wPx * 0.56, Math.max(4, lPx * 0.1), 2);
      ctx.fill();

      // Directional heading chevron
      ctx.strokeStyle = isDark ? '#ffffff' : '#1d1d1f';
      ctx.lineWidth = Math.max(1.8, wPx * 0.045);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-wPx * 0.15, lPx * 0.04);
      ctx.lineTo(0, -lPx * 0.18);
      ctx.lineTo(wPx * 0.15, lPx * 0.04);
      ctx.stroke();

      // Collision highlight ring
      if (activeSample.wallCollision) {
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, -wPx / 2 - 2.5, -lPx / 2 - 2.5, wPx + 5, lPx + 5, cornerR + 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 12. Waypoint pins
    ctx.save();
    if (isReplacingStroke) ctx.globalAlpha = 0.4;
    resolvedWaypoints.forEach((wp, idx) => {
      const pt = fieldToCanvas(wp.x, wp.y);
      const selected = wp.id === selectedWaypointId;
      const r = selected ? 12 : 10;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = selected ? 8 : 5;
      ctx.shadowOffsetY = 1.5;

      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, r, 0, Math.PI * 2);
      ctx.fillStyle = selected
        ? '#0071ec'
        : wp.stopHere
          ? '#1d1d1f'
          : '#ffffff';
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = selected
        ? '#ffffff'
        : wp.reverse
          ? '#f59e0b'
          : '#38bdf8';
      ctx.lineWidth = selected ? 2.5 : 1.75;
      ctx.stroke();

      ctx.fillStyle = selected || wp.stopHere ? '#ffffff' : '#000000';
      ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), pt.cx, pt.cy + 0.5);
    });
    ctx.restore();

    // 13. Live Auto-Line drawing preview overlay
    if (livePreview) {
      const { rawPoints, detected } = livePreview;

      // Dashed raw ink trail
      if (rawPoints.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        const rp0 = fieldToCanvas(rawPoints[0].x, rawPoints[0].y);
        ctx.moveTo(rp0.cx, rp0.cy);
        for (let i = 1; i < rawPoints.length; i++) {
          const rpi = fieldToCanvas(rawPoints[i].x, rawPoints[i].y);
          ctx.lineTo(rpi.cx, rpi.cy);
        }
        ctx.stroke();
        ctx.restore();
      }

      const activeSeg = detected.segments[detected.segments.length - 1];
      if (activeSeg && activeSeg.snapKind !== 'free') {
        const unit = compassToUnitVec(activeSeg.headingDeg);
        const guideColor = snapBadgeColor(activeSeg.snapKind);
        const aPt = fieldToCanvas(activeSeg.from.x, activeSeg.from.y);
        const rayFar = fieldPx * 1.45;
        ctx.save();
        ctx.beginPath();
        ctx.rect(pad, pad, fieldPx, fieldPx);
        ctx.clip();
        ctx.strokeStyle = guideColor;
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(aPt.cx - unit.x * rayFar, aPt.cy + unit.y * rayFar);
        ctx.lineTo(aPt.cx + unit.x * rayFar, aPt.cy - unit.y * rayFar);
        ctx.stroke();
        ctx.restore();
      }

      if (detected.points.length > 1) {
        // Dark casing + crisp cyan snapped preview polyline
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const traceDetected = () => {
          ctx.beginPath();
          const p0 = fieldToCanvas(detected.points[0].x, detected.points[0].y);
          ctx.moveTo(p0.cx, p0.cy);
          for (let i = 1; i < detected.points.length; i++) {
            const pi = fieldToCanvas(detected.points[i].x, detected.points[i].y);
            ctx.lineTo(pi.cx, pi.cy);
          }
        };
        traceDetected();
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.lineWidth = 6.2;
        ctx.stroke();

        traceDetected();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.4;
        ctx.stroke();
        ctx.restore();

        // Vertex dots & turn angle badges
        detected.points.forEach((pt, idx) => {
          const cp = fieldToCanvas(pt.x, pt.y);
          ctx.beginPath();
          ctx.arc(cp.cx, cp.cy, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.stroke();

          if (idx > 0 && idx < detected.points.length - 1) {
            const turn = detected.segments[idx]?.turnFromPrevDeg;
            const kind = detected.segments[idx]?.snapKind ?? 'free';
            if (turn !== null && turn !== undefined && Math.abs(turn) >= 2) {
              const label = `${Math.abs(Math.round(turn))}°`;
              ctx.font = '700 10px ui-monospace, "SF Mono", Menlo, monospace';
              const tw = ctx.measureText(label).width + 10;
              const bx = Math.max(pad + 2, Math.min(pad + fieldPx - tw - 2, cp.cx - tw / 2));
              const by = Math.max(pad + 2, cp.cy - 24);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
              drawRoundedRect(ctx, bx, by, tw, 17, 5);
              ctx.fill();
              ctx.fillStyle = snapBadgeColor(kind);
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, bx + tw / 2, by + 8.5);
            }
          }
        });

        // Live floating HUD pill near cursor
        if (activeSeg) {
          const cursorPt = fieldToCanvas(activeSeg.to.x, activeSeg.to.y);
          const snapTag =
            activeSeg.snapKind === 'cardinal'
              ? 'Straight'
              : activeSeg.snapKind === 'diagonal45'
                ? 'Diagonal'
                : 'Free';
          const turnStr =
            activeSeg.turnFromPrevDeg !== null && Math.abs(activeSeg.turnFromPrevDeg) >= 1
              ? ` (${activeSeg.turnFromPrevDeg > 0 ? '+' : ''}${Math.round(activeSeg.turnFromPrevDeg)}°)`
              : '';
          const hudText = `${Math.round(activeSeg.headingDeg)}° ${snapTag}${turnStr} · ${activeSeg.lengthIn.toFixed(1)}"`;
          ctx.font = '600 11px ui-monospace, "SF Mono", Menlo, monospace';
          const hw = ctx.measureText(hudText).width + 16;
          const hh = 24;
          const hx = Math.max(pad + 6, Math.min(pad + fieldPx - hw - 6, cursorPt.cx + 14));
          const hy = Math.max(pad + 6, Math.min(pad + fieldPx - hh - 6, cursorPt.cy - 34));

          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          drawRoundedRect(ctx, hx, hy, hw, hh, 8);
          ctx.fill();
          ctx.strokeStyle = snapBadgeColor(activeSeg.snapKind);
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(hudText, hx + 8, hy + hh / 2 + 0.5);
        }
      }
    }
  }, [
    canvasPx,
    pad,
    fieldPx,
    isDark,
    fieldToCanvas,
    resolvedWaypoints,
    selectedWaypointId,
    trajectory,
    activeSample,
    drivetrain,
    routineMode,
    alliance,
    blankField,
    canvasTool,
    showSweptEnvelope,
    showPieces,
    livePreview,
  ]);

  const getPointerLocal = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { cx: e.clientX - rect.left, cy: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { cx, cy } = getPointerLocal(e);

    if (canvasTool === 'draw') {
      const { fx, fy } = canvasToField(cx, cy);
      let startX = Math.max(-66, Math.min(66, fx));
      let startY = Math.max(-66, Math.min(66, fy));
      let extendFromEnd = false;

      if (resolvedWaypoints.length >= 2) {
        const lastWp = resolvedWaypoints[resolvedWaypoints.length - 1];
        const lastPt = fieldToCanvas(lastWp.x, lastWp.y);
        if (Math.hypot(cx - lastPt.cx, cy - lastPt.cy) <= 18) {
          startX = lastWp.x;
          startY = lastWp.y;
          extendFromEnd = true;
        }
      }

      drawSessionRef.current = {
        rawPoints: [{ x: startX, y: startY }],
        startClient: { cx, cy },
        maxMovePx: 0,
        extendFromEnd,
      };
      setLivePreview({
        rawPoints: [{ x: startX, y: startY }],
        detected: { points: [], segments: [] },
        extendFromEnd,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsDragging(true);
      return;
    }

    // Edit mode: drag selected tangent handles or existing waypoint pins (never the robot directly)
    const selIdx = resolvedWaypoints.findIndex((w) => w.id === selectedWaypointId);
    if (selIdx >= 0) {
      const checkHandle = (side: 'in' | 'out', segIdx: number): boolean => {
        if (segIdx < 0 || segIdx >= resolvedWaypoints.length - 1) return false;
        const bez = getSegmentBezierPoints(
          resolvedWaypoints[segIdx],
          resolvedWaypoints[segIdx + 1],
        );
        const hPt = side === 'out' ? bez.p1 : bez.p2;
        const hc = fieldToCanvas(hPt.x, hPt.y);
        if (Math.hypot(cx - hc.cx, cy - hc.cy) <= 12) {
          dragRef.current = { kind: 'handle', id: resolvedWaypoints[selIdx].id, side };
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsDragging(true);
          return true;
        }
        return false;
      };
      if (checkHandle('in', selIdx - 1) || checkHandle('out', selIdx)) {
        return;
      }
    }

    for (let i = resolvedWaypoints.length - 1; i >= 0; i--) {
      const wp = resolvedWaypoints[i];
      const pt = fieldToCanvas(wp.x, wp.y);
      if (Math.hypot(cx - pt.cx, cy - pt.cy) <= 16) {
        onSelectWaypoint(wp.id);
        dragRef.current = { kind: 'waypoint', id: wp.id };
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsDragging(true);
        return;
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drawSession = drawSessionRef.current;
    if (drawSession) {
      const { cx, cy } = getPointerLocal(e);
      const { fx, fy } = canvasToField(cx, cy);
      const clampedPt = { x: Math.max(-66, Math.min(66, fx)), y: Math.max(-66, Math.min(66, fy)) };
      const moveDist = Math.hypot(cx - drawSession.startClient.cx, cy - drawSession.startClient.cy);
      if (moveDist > drawSession.maxMovePx) {
        drawSession.maxMovePx = moveDist;
      }
      const prevRaw = drawSession.rawPoints[drawSession.rawPoints.length - 1];
      if (!prevRaw || Math.hypot(clampedPt.x - prevRaw.x, clampedPt.y - prevRaw.y) >= 0.5) {
        drawSession.rawPoints.push(clampedPt);
      }
      const detected = detectPathFromStroke(drawSession.rawPoints, {
        angleSnapEnabled: autoLineSnap,
      });
      setLivePreview({
        rawPoints: drawSession.rawPoints.slice(),
        detected,
        extendFromEnd: drawSession.extendFromEnd,
      });
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    const { cx, cy } = getPointerLocal(e);
    const { fx, fy } = canvasToField(cx, cy);

    if (drag.kind === 'waypoint') {
      onMoveWaypoint(drag.id, clampField(fx, snapToGrid), clampField(fy, snapToGrid), false);
    } else {
      const wp = resolvedWaypoints.find((w) => w.id === drag.id);
      if (!wp) return;
      const dx = fx - wp.x;
      const dy = fy - wp.y;
      const len = Math.max(4, Math.min(48, Math.hypot(dx, dy)));
      const rawDeg = (Math.atan2(dx, dy) * 180) / Math.PI;
      const segReverse =
        drag.side === 'out'
          ? resolvedWaypoints[resolvedWaypoints.indexOf(wp) + 1]?.reverse ?? false
          : wp.reverse;
      let heading = drag.side === 'out' ? rawDeg : rawDeg + 180;
      if (segReverse) heading += 180;
      const norm = ((heading % 360) + 360) % 360;
      onMoveHandle(drag.id, drag.side, Math.round(norm), Math.round(len), false);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drawSession = drawSessionRef.current;
    if (drawSession) {
      const { cx, cy } = getPointerLocal(e);
      const { fx, fy } = canvasToField(cx, cy);
      if (drawSession.maxMovePx < 6) {
        // Single tap: append one snapped straight-segment waypoint from the last waypoint
        const lastWp = waypoints[waypoints.length - 1];
        if (lastWp) {
          const prevWp = waypoints.length >= 2 ? waypoints[waypoints.length - 2] : null;
          const prevHeadingDeg = prevWp
            ? vecToCompassDeg(lastWp.x - prevWp.x, lastWp.y - prevWp.y)
            : lastWp.headingDeg;
          const snapped = snapPointFromAnchor(
            { x: lastWp.x, y: lastWp.y },
            { x: fx, y: fy },
            {
              angleSnapEnabled: autoLineSnap,
              prevHeadingDeg,
              gridSnap: snapToGrid,
              clampHalfIn: 66,
            },
          );
          if (snapped.lengthIn >= 1.5) {
            onAppendSnappedPoint(snapped.point.x, snapped.point.y, snapped.headingDeg);
          }
        }
      } else {
        // Freehand stroke: detect straight / 90° / 45° segments and commit without moving the robot
        const detected = detectPathFromStroke(drawSession.rawPoints, {
          angleSnapEnabled: autoLineSnap,
        });
        if (detected.points.length >= 2) {
          const wps = detectedPathToWaypoints(detected);
          if (drawSession.extendFromEnd) {
            const tail = wps.slice(1);
            if (tail.length > 0) {
              onCommitDrawnPath(tail, 'extend');
            }
          } else {
            onCommitDrawnPath(wps, 'replace');
          }
        }
      }

      drawSessionRef.current = null;
      setLivePreview(null);
      setIsDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    const { cx, cy } = getPointerLocal(e);
    const { fx, fy } = canvasToField(cx, cy);
    if (drag.kind === 'waypoint') {
      onMoveWaypoint(drag.id, clampField(fx, snapToGrid), clampField(fy, snapToGrid), true);
    } else {
      const wp = resolvedWaypoints.find((w) => w.id === drag.id);
      if (wp) {
        const dx = fx - wp.x;
        const dy = fy - wp.y;
        const len = Math.max(4, Math.min(48, Math.hypot(dx, dy)));
        const rawDeg = (Math.atan2(dx, dy) * 180) / Math.PI;
        const segReverse =
          drag.side === 'out'
            ? resolvedWaypoints[resolvedWaypoints.indexOf(wp) + 1]?.reverse ?? false
            : wp.reverse;
        let heading = drag.side === 'out' ? rawDeg : rawDeg + 180;
        if (segReverse) heading += 180;
        const norm = ((heading % 360) + 360) % 360;
        onMoveHandle(drag.id, drag.side, Math.round(norm), Math.round(len), true);
      }
    }
    dragRef.current = null;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const budgetLimit = routineMode === 'match' ? 15.0 : 60.0;
  const withinBudget = trajectory.totalTimeSec <= budgetLimit;
  const vMax = trajectory.drivetrainMetrics.realisticSpeedInPerSec;

  return (
    <section
      className="field-stage"
      aria-label="12 by 12 foot VEX V5 Override autonomous field planner"
    >
      <div className="field-header-bar">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {trajectory.collisionCount > 0 && (
            <span className="badge badge--err">
              <WarningIcon width={13} height={13} />
              <span>Wall Hit</span>
            </span>
          )}
          <span className={`badge ${withinBudget ? 'badge--ok' : 'badge--warn'}`}>
            {withinBudget ? (
              <CheckCircleIcon width={13} height={13} />
            ) : (
              <WarningIcon width={13} height={13} />
            )}
            <span className="tabular">
              {withinBudget
                ? `${routineMode === 'match' ? 'Match' : 'Skills'} OK`
                : `Over ${budgetLimit}s`}
            </span>
          </span>
        </div>

        <div className="field-view-switches" role="group" aria-label="Canvas display options">
          <button
            id="toggle-auto-line"
            type="button"
            className="view-toggle-btn"
            aria-pressed={autoLineSnap}
            onClick={() => setAutoLineSnap((v) => !v)}
          >
            Auto-Line
          </button>
          <button
            id="toggle-snap-grid"
            type="button"
            className="view-toggle-btn"
            aria-pressed={snapToGrid}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            Grid
          </button>
          <button
            id="toggle-swept-envelope"
            type="button"
            className="view-toggle-btn"
            aria-pressed={showSweptEnvelope}
            onClick={() => setShowSweptEnvelope((v) => !v)}
          >
            Footprint
          </button>
          {!blankField && (
            <button
              id="toggle-field-pieces"
              type="button"
              className="view-toggle-btn"
              aria-pressed={showPieces}
              onClick={() => setShowPieces((v) => !v)}
            >
              Pieces
            </button>
          )}
        </div>
      </div>

      {/* Floating Liquid Glass playback capsule */}
      <div className="playback-bar glass" role="region" aria-label="Simulation playback controls">
        <div className="playback-controls">
          <button
            id="btn-play-pause"
            type="button"
            className="btn btn--tinted btn--icon"
            aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
            onClick={onTogglePlay}
          >
            {isPlaying ? <PauseIcon width={15} height={15} /> : <PlayIcon width={15} height={15} />}
          </button>
          <button
            id="btn-reset-playback"
            type="button"
            className="btn btn--plain btn--icon"
            aria-label="Reset simulation to start"
            onClick={onResetPlayback}
          >
            <ResetIcon width={15} height={15} />
          </button>
        </div>

        <div className="playback-scrubber-wrap">
          <input
            id="playback-scrubber"
            type="range"
            className="playback-slider"
            min={0}
            max={Math.max(0.01, trajectory.totalTimeSec)}
            step={0.02}
            value={Math.min(currentTime, trajectory.totalTimeSec)}
            aria-label="Simulation time scrubber"
            onChange={(e) => onSeek(Number(e.target.value))}
          />
          <span className="playback-time">
            {currentTime.toFixed(2)}s / {trajectory.totalTimeSec.toFixed(2)}s
          </span>
        </div>

        <div className="segmented" role="group" aria-label="Playback speed">
          {([0.5, 1, 2] as const).map((rate) => (
            <button
              key={rate}
              id={`btn-speed-${rate}`}
              type="button"
              aria-pressed={playbackRate === rate}
              onClick={() => onChangePlaybackRate(rate)}
            >
              {rate}&times;
            </button>
          ))}
        </div>
      </div>

      <div ref={wrapRef} className="field-canvas-wrap">
        <canvas
          ref={canvasRef}
          id="field-canvas"
          className={`field-canvas ${canvasTool === 'draw' ? 'field-canvas--draw' : ''} ${canvasTool === 'edit' && isDragging ? 'field-canvas--dragging' : ''}`}
          role="img"
          aria-label={
            blankField
              ? `Blank 12 by 12 foot calibration grid showing ${waypoints.length} waypoints and ${drivetrain.robotName} robot at (${activeSample.x.toFixed(1)}, ${activeSample.y.toFixed(1)}) inches, heading ${activeSample.headingDeg.toFixed(0)} degrees.`
              : `Interactive 12 by 12 foot VEX V5 Override field showing 9 goals, 4 loaders, 4 toggles, ${showPieces ? '36 cups, ' : ''}${waypoints.length} waypoints, and ${drivetrain.robotName} robot at (${activeSample.x.toFixed(1)}, ${activeSample.y.toFixed(1)}) inches, heading ${activeSample.headingDeg.toFixed(0)} degrees.`
          }
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>

      <div className="field-legend">
        <div className="velocity-ramp">
          <span className="tabular">0 in/s</span>
          <span className="velocity-ramp-bar" aria-hidden="true" />
          <span className="tabular">{vMax.toFixed(1)} in/s</span>
        </div>
        <span className="tabular">
          Pose: ({activeSample.x.toFixed(1)}&Prime;, {activeSample.y.toFixed(1)}&Prime;) &middot;{' '}
          {activeSample.headingDeg.toFixed(0)}&deg; &middot; L/R:{' '}
          {activeSample.leftWheelVel.toFixed(0)}/{activeSample.rightWheelVel.toFixed(0)} in/s
        </span>
      </div>
    </section>
  );
}
