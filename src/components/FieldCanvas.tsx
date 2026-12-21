import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircleIcon,
  PauseIcon,
  PlayIcon,
  ResetIcon,
  WarningIcon,
} from './Icons.tsx';
import { FIELD_HALF_IN, FIELD_SIZE_IN } from '../engine/drivetrain.ts';
import { sampleAtTime } from '../engine/profiler.ts';
import { getSegmentBezierPoints, resolveWaypoints } from '../engine/spline.ts';
import type {
  AllianceColor,
  DrivetrainConfig,
  RoutineMode,
  TrajectoryResult,
  Waypoint,
} from '../engine/types.ts';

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
  onAddWaypoint: (x: number, y: number) => void;
  addMode: boolean;
  onExitAddMode: () => void;
  trajectory: TrajectoryResult;
  drivetrain: DrivetrainConfig;
  routineMode: RoutineMode;
  alliance: AllianceColor;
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

export function FieldCanvas({
  waypoints,
  selectedWaypointId,
  onSelectWaypoint,
  onMoveWaypoint,
  onMoveHandle,
  onAddWaypoint,
  addMode,
  onExitAddMode,
  trajectory,
  drivetrain,
  routineMode,
  alliance,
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
  const [canvasPx, setCanvasPx] = useState(600);
  const [isDragging, setIsDragging] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showSweptEnvelope, setShowSweptEnvelope] = useState(true);
  const [showLandmarks, setShowLandmarks] = useState(true);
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

    // Calm studio palette inspired by Apple Freeform / Keynote
    const pal = isDark
      ? {
          frame: '#141416',
          tileA: '#1c1c1f',
          tileB: '#222226',
          seam: 'rgba(255, 255, 255, 0.07)',
          axis: 'rgba(255, 255, 255, 0.16)',
          autonLine: 'rgba(255, 255, 255, 0.52)',
          coord: 'rgba(235, 235, 245, 0.58)',
          wall: '#48484e',
          landmarkFill: 'rgba(255, 255, 255, 0.05)',
          landmarkStroke: 'rgba(255, 255, 255, 0.22)',
          handle: '#3f9eff',
          sweepFill: 'rgba(10, 132, 255, 0.07)',
          sweepStroke: 'rgba(10, 132, 255, 0.18)',
          collisionFill: 'rgba(255, 69, 58, 0.22)',
          collisionStroke: '#ff453a',
          chassisDeck: '#2c2c2e',
          chassisRail: '#8e8e93',
          chassisInner: '#1c1c1e',
          wheelRubber: '#3a3a3c',
        }
      : {
          frame: '#f5f5f7',
          tileA: '#eceef3',
          tileB: '#e5e8ef',
          seam: 'rgba(60, 60, 67, 0.09)',
          axis: 'rgba(60, 60, 67, 0.16)',
          autonLine: 'rgba(255, 255, 255, 0.96)',
          coord: 'rgba(60, 60, 67, 0.72)',
          wall: '#a0a0a8',
          landmarkFill: 'rgba(0, 0, 0, 0.035)',
          landmarkStroke: 'rgba(60, 60, 67, 0.2)',
          handle: '#0062ce',
          sweepFill: 'rgba(0, 122, 255, 0.05)',
          sweepStroke: 'rgba(0, 122, 255, 0.16)',
          collisionFill: 'rgba(198, 40, 40, 0.16)',
          collisionStroke: '#c62828',
          chassisDeck: '#ffffff',
          chassisRail: '#3a3a3c',
          chassisInner: '#e5e5ea',
          wheelRubber: '#1d1d1f',
        };

    ctx.fillStyle = pal.frame;
    ctx.fillRect(0, 0, canvasPx, canvasPx);

    const tilePx = fieldPx / 6;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? pal.tileA : pal.tileB;
        ctx.fillRect(pad + c * tilePx, pad + r * tilePx, tilePx, tilePx);
      }
    }

    // Subtle alliance starting strip tints
    const redStrip = isDark ? 'rgba(255, 69, 58, 0.1)' : 'rgba(255, 59, 48, 0.08)';
    const blueStrip = isDark ? 'rgba(10, 132, 255, 0.11)' : 'rgba(0, 122, 255, 0.08)';
    ctx.fillStyle = blueStrip;
    ctx.fillRect(pad, pad + tilePx * 4, tilePx, tilePx * 2);
    ctx.fillStyle = redStrip;
    ctx.fillRect(pad + tilePx * 5, pad + tilePx * 4, tilePx, tilePx * 2);

    // Hairline tile seams
    ctx.strokeStyle = pal.seam;
    ctx.lineWidth = 0.75;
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

    // Center axes & autonomous line
    const origin = fieldToCanvas(0, 0);
    ctx.strokeStyle = pal.autonLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(origin.cx, pad);
    ctx.lineTo(origin.cx, pad + fieldPx);
    ctx.stroke();

    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, origin.cy);
    ctx.lineTo(pad + fieldPx, origin.cy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Simplified field element markers
    if (showLandmarks) {
      const ladderHalf = 12 * (fieldPx / FIELD_SIZE_IN);
      ctx.save();
      ctx.translate(origin.cx, origin.cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = pal.landmarkFill;
      ctx.strokeStyle = pal.landmarkStroke;
      ctx.lineWidth = 1.2;
      ctx.fillRect(-ladderHalf, -ladderHalf, ladderHalf * 2, ladderHalf * 2);
      ctx.strokeRect(-ladderHalf, -ladderHalf, ladderHalf * 2, ladderHalf * 2);
      ctx.restore();

      const goalCoords: [number, number][] = [
        [-24, 24],
        [24, 24],
        [-24, -24],
        [24, -24],
      ];
      const goalR = 4.5 * (fieldPx / FIELD_SIZE_IN);
      for (const [gx, gy] of goalCoords) {
        const gp = fieldToCanvas(gx, gy);
        ctx.beginPath();
        ctx.arc(gp.cx, gp.cy, goalR, 0, Math.PI * 2);
        ctx.fillStyle = pal.landmarkFill;
        ctx.fill();
        ctx.strokeStyle = pal.landmarkStroke;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }

    // Refined field perimeter frame
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = 1.75;
    drawRoundedRect(ctx, pad, pad, fieldPx, fieldPx, 6);
    ctx.stroke();

    // Coordinate labels
    ctx.fillStyle = pal.coord;
    const tickFontSize = canvasPx < 420 ? 9 : 10;
    ctx.font = `600 ${tickFontSize}px ui-monospace, "SF Mono", Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const xTicks = [-72, -48, -24, 0, 24, 48, 72];
    for (const val of xTicks) {
      const pt = fieldToCanvas(val, -72);
      ctx.fillText(`${val}"`, pt.cx, pad + fieldPx + pad * 0.52);
    }
    ctx.textAlign = 'right';
    for (const val of [-72, -24, 0, 24, 72]) {
      const pt = fieldToCanvas(-72, val);
      ctx.fillText(`${val}"`, pad - 6, pt.cy);
    }

    // Swept chassis corridor
    const pxPerIn = fieldPx / FIELD_SIZE_IN;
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
        ctx.lineWidth = s.wallCollision ? 1.4 : 0.7;
        drawRoundedRect(ctx, -w / 2, -l / 2, w, l, 4);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Velocity-encoded spline
    const vRef = Math.max(1, trajectory.drivetrainMetrics.realisticSpeedInPerSec);
    if (samples.length > 1) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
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
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.lineWidth = 1.6;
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
    }

    // Selected waypoint tangent handles
    const selIdx = resolvedWaypoints.findIndex((w) => w.id === selectedWaypointId);
    if (selIdx >= 0) {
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
        ctx.lineWidth = 1.5;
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

    // Precision top-down generic V5 competition robot sprite (brushed aluminum/graphite aesthetic)
    if (samples.length > 0) {
      const rPt = fieldToCanvas(activeSample.x, activeSample.y);
      const wPx = drivetrain.robotWidthIn * pxPerIn;
      const lPx = drivetrain.robotLengthIn * pxPerIn;
      const cornerR = Math.max(4, Math.min(wPx, lPx) * 0.14);
      const allianceHex = alliance === 'blue' ? '#007aff' : '#ff3b30';

      ctx.save();
      ctx.translate(rPt.cx, rPt.cy);
      ctx.rotate((activeSample.headingDeg * Math.PI) / 180);

      // Soft contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
      drawRoundedRect(ctx, -wPx / 2 + 1.5, -lPx / 2 + 2.5, wPx, lPx, cornerR);
      ctx.fill();

      // Chamfered outer aluminum/graphite chassis shell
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

      // Clean directional front chevron (heading indicator)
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

    // Crisp waypoint pins
    resolvedWaypoints.forEach((wp, idx) => {
      const pt = fieldToCanvas(wp.x, wp.y);
      const selected = wp.id === selectedWaypointId;
      const r = selected ? 12 : 10;

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
      ctx.shadowBlur = selected ? 8 : 4;
      ctx.shadowOffsetY = 1.5;

      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, r, 0, Math.PI * 2);
      ctx.fillStyle = selected
        ? '#0071ec'
        : wp.stopHere
          ? '#1d1d1f'
          : isDark
            ? '#f2f2f7'
            : '#ffffff';
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(pt.cx, pt.cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = selected
        ? '#ffffff'
        : wp.reverse
          ? '#d97706'
          : '#0062ce';
      ctx.lineWidth = selected ? 2.5 : 1.75;
      ctx.stroke();

      ctx.fillStyle = selected || wp.stopHere ? '#ffffff' : '#000000';
      ctx.font = '700 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), pt.cx, pt.cy + 0.5);
    });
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
    alliance,
    showSweptEnvelope,
    showLandmarks,
  ]);

  const getPointerLocal = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { cx: e.clientX - rect.left, cy: e.clientY - rect.top };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { cx, cy } = getPointerLocal(e);

    if (addMode) {
      const { fx, fy } = canvasToField(cx, cy);
      onAddWaypoint(clampField(fx, snapToGrid), clampField(fy, snapToGrid));
      onExitAddMode();
      return;
    }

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
        if (Math.hypot(cx - hc.cx, cy - hc.cy) <= 13) {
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
      if (Math.hypot(cx - pt.cx, cy - pt.cy) <= 18) {
        onSelectWaypoint(wp.id);
        dragRef.current = { kind: 'waypoint', id: wp.id };
        e.currentTarget.setPointerCapture(e.pointerId);
        setIsDragging(true);
        return;
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
    <section className="field-stage" aria-label="12 by 12 foot VEX V5 autonomous field planner">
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
          <button
            id="toggle-field-landmarks"
            type="button"
            className="view-toggle-btn"
            aria-pressed={showLandmarks}
            onClick={() => setShowLandmarks((v) => !v)}
          >
            Elements
          </button>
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
          className={`field-canvas ${addMode ? 'field-canvas--add' : ''} ${isDragging ? 'field-canvas--dragging' : ''}`}
          role="img"
          aria-label={`Interactive 12 by 12 foot VEX V5 field showing ${waypoints.length} waypoints and ${drivetrain.robotName} robot at (${activeSample.x.toFixed(1)}, ${activeSample.y.toFixed(1)}) inches, heading ${activeSample.headingDeg.toFixed(0)} degrees.`}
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
