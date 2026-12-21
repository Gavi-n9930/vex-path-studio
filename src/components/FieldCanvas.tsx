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
import { compassToUnitVec, resolveWaypoints, getSegmentBezierPoints } from '../engine/spline.ts';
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
    const r = Math.round(0 + f * 48);
    const g = Math.round(98 + f * 111);
    const b = Math.round(206 - f * 118);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const f = (t - 0.5) / 0.5;
  const r = Math.round(48 + f * 184);
  const g = Math.round(209 - f * 156);
  const b = Math.round(88 - f * 46);
  return `rgb(${r}, ${g}, ${b})`;
}

function clampField(v: number, snap: boolean): number {
  const snapped = snap ? Math.round(v / 2) * 2 : Math.round(v * 2) / 2;
  return Math.max(-68, Math.min(68, snapped));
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

  // Observe container width for crisp high-DPI rendering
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

  // Coordinate transforms (field inches [-72, +72] <-> canvas CSS pixels)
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

  // Render field, splines, swept footprint, Team 29295C chassis, and handles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvasPx * dpr);
    canvas.height = Math.round(canvasPx * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // System-adaptive palette matching Apple Light / Dark Mode
    const pal = isDark
      ? {
          frame: '#141416',
          tileA: '#242528',
          tileB: '#28292d',
          seam: 'rgba(255, 255, 255, 0.09)',
          axis: 'rgba(255, 255, 255, 0.22)',
          autonLine: 'rgba(255, 255, 255, 0.72)',
          coord: 'rgba(235, 235, 245, 0.65)',
          wall: '#525258',
          landmarkFill: 'rgba(255, 255, 255, 0.08)',
          landmarkStroke: 'rgba(255, 255, 255, 0.28)',
          handle: '#64d2ff',
          sweepFill: 'rgba(10, 132, 255, 0.09)',
          sweepStroke: 'rgba(10, 132, 255, 0.25)',
          collisionFill: 'rgba(255, 69, 58, 0.22)',
          collisionStroke: '#ff453a',
        }
      : {
          frame: '#e8e8ed',
          tileA: '#d4d6dc',
          tileB: '#dcdfe4',
          seam: 'rgba(0, 0, 0, 0.11)',
          axis: 'rgba(0, 0, 0, 0.2)',
          autonLine: 'rgba(255, 255, 255, 0.92)',
          coord: 'rgba(29, 29, 31, 0.72)',
          wall: '#6e6e75',
          landmarkFill: 'rgba(0, 0, 0, 0.06)',
          landmarkStroke: 'rgba(0, 0, 0, 0.24)',
          handle: '#0062ce',
          sweepFill: 'rgba(0, 98, 206, 0.07)',
          sweepStroke: 'rgba(0, 98, 206, 0.22)',
          collisionFill: 'rgba(198, 40, 40, 0.18)',
          collisionStroke: '#c62828',
        };

    // Outer frame
    ctx.fillStyle = pal.frame;
    ctx.fillRect(0, 0, canvasPx, canvasPx);

    // 6x6 foam tiles (24" each)
    const tilePx = fieldPx / 6;
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? pal.tileA : pal.tileB;
        ctx.fillRect(pad + c * tilePx, pad + r * tilePx, tilePx, tilePx);
      }
    }

    // Alliance starting strip tints
    const redStrip = isDark ? 'rgba(255, 69, 58, 0.12)' : 'rgba(220, 38, 38, 0.11)';
    const blueStrip = isDark ? 'rgba(10, 132, 255, 0.14)' : 'rgba(0, 98, 206, 0.11)';
    ctx.fillStyle = blueStrip;
    ctx.fillRect(pad, pad + tilePx * 4, tilePx, tilePx * 2);
    ctx.fillStyle = redStrip;
    ctx.fillRect(pad + tilePx * 5, pad + tilePx * 4, tilePx, tilePx * 2);

    // Subtle tile seams
    ctx.strokeStyle = pal.seam;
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

    // Center axes & autonomous line
    const origin = fieldToCanvas(0, 0);
    ctx.strokeStyle = pal.autonLine;
    ctx.lineWidth = 2.5;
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

    // Optional simplified field landmark markers (center ladder diamond + goal stations)
    if (showLandmarks) {
      const ladderHalf = 12 * (fieldPx / FIELD_SIZE_IN);
      ctx.save();
      ctx.translate(origin.cx, origin.cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = pal.landmarkFill;
      ctx.strokeStyle = pal.landmarkStroke;
      ctx.lineWidth = 1.5;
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
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    }

    // Perimeter wall border
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, fieldPx, fieldPx);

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
      const envStep = Math.max(1, Math.floor(samples.length / 42));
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
        ctx.lineWidth = s.wallCollision ? 1.5 : 0.75;
        ctx.fillRect(-w / 2, -l / 2, w, l);
        ctx.strokeRect(-w / 2, -l / 2, w, l);
        ctx.restore();
      }
    }

    // Velocity-colored path spline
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
        if (b.reverse) {
          ctx.setLineDash([6, 4]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(pa.cx, pa.cy);
        ctx.lineTo(pb.cx, pb.cy);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Directional chevrons along the path
      const arrowStep = Math.max(8, Math.floor(samples.length / 9));
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.95)';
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

    // Bézier tangent handles for the selected waypoint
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

    // Team 29295C Top-Down Physical Robot Sprite at current simulation pose
    if (samples.length > 0) {
      const rPt = fieldToCanvas(activeSample.x, activeSample.y);
      const wPx = drivetrain.robotWidthIn * pxPerIn;
      const lPx = drivetrain.robotLengthIn * pxPerIn;
      const railW = Math.max(3, wPx * 0.085);

      ctx.save();
      ctx.translate(rPt.cx, rPt.cy);
      ctx.rotate((activeSample.headingDeg * Math.PI) / 180);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.fillRect(-wPx / 2 + 2, -lPx / 2 + 3, wPx, lPx);

      // Inner chassis plate (silver aluminum deck)
      ctx.fillStyle = isDark ? '#2c2c32' : '#d8dce3';
      ctx.fillRect(-wPx / 2 + railW, -lPx / 2 + railW, wPx - railW * 2, lPx - railW * 2);

      // Purple anodized outer C-channel rails (matching Team 29295C photo!)
      ctx.fillStyle = '#4c3575';
      ctx.fillRect(-wPx / 2, -lPx / 2, railW, lPx); // left rail
      ctx.fillRect(wPx / 2 - railW, -lPx / 2, railW, lPx); // right rail
      ctx.fillRect(-wPx / 2, -lPx / 2, wPx, railW); // front bumper rail
      ctx.fillRect(-wPx / 2, lPx / 2 - railW, wPx, railW); // rear rail

      // Four 3.25" omni-wheel pods with velocity color hint
      const wheelW = Math.max(4, wPx * 0.14);
      const wheelL = Math.max(9, lPx * 0.24);
      const wheelOffsetX = wPx * 0.34;
      const wheelOffsetY = lPx * 0.26;
      const leftRatio = Math.min(1, Math.abs(activeSample.leftWheelVel) / vRef);
      const rightRatio = Math.min(1, Math.abs(activeSample.rightWheelVel) / vRef);

      const drawWheel = (wx: number, wy: number, intensity: number) => {
        ctx.fillStyle = '#1f2329';
        ctx.fillRect(wx - wheelW / 2, wy - wheelL / 2, wheelW, wheelL);
        if (intensity > 0.04) {
          ctx.fillStyle = speedColor(intensity);
          ctx.fillRect(wx - wheelW / 2, wy - (wheelL * intensity) / 2, wheelW, wheelL * intensity);
        }
      };
      drawWheel(-wheelOffsetX, -wheelOffsetY, leftRatio);
      drawWheel(-wheelOffsetX, wheelOffsetY, leftRatio);
      drawWheel(wheelOffsetX, -wheelOffsetY, rightRatio);
      drawWheel(wheelOffsetX, wheelOffsetY, rightRatio);

      // Twin silver pneumatic reservoir cylinders along left bay
      const tankR = Math.max(2.5, wPx * 0.07);
      ctx.fillStyle = '#aeb4bf';
      ctx.strokeStyle = '#5a606b';
      ctx.lineWidth = 0.8;
      ctx.fillRect(-wPx * 0.26, -lPx * 0.14, wPx * 0.18, lPx * 0.42);
      ctx.strokeRect(-wPx * 0.26, -lPx * 0.14, wPx * 0.18, lPx * 0.42);
      ctx.beginPath();
      ctx.arc(-wPx * 0.17, -lPx * 0.14, tankR, Math.PI, 0);
      ctx.fill();

      // Diagonal V5 Brain silhouette near center-right
      ctx.save();
      ctx.translate(wPx * 0.1, lPx * 0.08);
      ctx.rotate(-0.45);
      ctx.fillStyle = '#1e2024';
      ctx.fillRect(-wPx * 0.16, -lPx * 0.11, wPx * 0.32, lPx * 0.22);
      ctx.fillStyle = '#2d6cdf';
      ctx.fillRect(-wPx * 0.12, -lPx * 0.07, wPx * 0.24, lPx * 0.14);
      ctx.restore();

      // Articulated front aluminum arm bars indicating FRONT (+Y heading)
      ctx.fillStyle = '#e5e7eb';
      ctx.strokeStyle = '#6b7280';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-wPx * 0.24, -lPx * 0.56, wPx * 0.1, lPx * 0.34);
      ctx.strokeRect(-wPx * 0.24, -lPx * 0.56, wPx * 0.1, lPx * 0.34);
      ctx.fillRect(wPx * 0.14, -lPx * 0.56, wPx * 0.1, lPx * 0.34);
      ctx.strokeRect(wPx * 0.14, -lPx * 0.56, wPx * 0.1, lPx * 0.34);

      // Four red corner wall-ride bumper rollers (signature hardware from photo!)
      const rollerR = Math.max(3.2, wPx * 0.085);
      const corners: [number, number][] = [
        [-wPx / 2, -lPx / 2],
        [wPx / 2, -lPx / 2],
        [-wPx / 2, lPx / 2],
        [wPx / 2, lPx / 2],
      ];
      for (const [cx, cy] of corners) {
        ctx.beginPath();
        ctx.arc(cx, cy, rollerR, 0, Math.PI * 2);
        ctx.fillStyle = '#c62828';
        ctx.fill();
        ctx.strokeStyle = '#1f2329';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Alliance-colored Team 29295C number plate
      const plateW = Math.max(24, wPx * 0.62);
      const plateH = Math.max(11, lPx * 0.21);
      ctx.fillStyle = alliance === 'blue' ? '#0062ce' : '#c62828';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.fillRect(-plateW / 2, -lPx * 0.33, plateW, plateH);
      ctx.strokeRect(-plateW / 2, -lPx * 0.33, plateW, plateH);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.max(7, Math.round(plateH * 0.62))}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('29295C', 0, -lPx * 0.33 + plateH / 2 + 0.5);

      // Collision perimeter outline alert
      if (activeSample.wallCollision) {
        ctx.strokeStyle = '#ff3b30';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-wPx / 2 - 2, -lPx / 2 - 2, wPx + 4, lPx + 4);
      }

      ctx.restore();
    }

    // Waypoint pins (drawn on top for crisp dragging targets)
    resolvedWaypoints.forEach((wp, idx) => {
      const pt = fieldToCanvas(wp.x, wp.y);
      const selected = wp.id === selectedWaypointId;
      const r = selected ? 12 : 10;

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
      ctx.strokeStyle = selected
        ? '#ffffff'
        : wp.reverse
          ? '#d97706'
          : '#0062ce';
      ctx.lineWidth = selected ? 2.5 : 2;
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

    // Check Bézier handles of selected waypoint first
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

    // Check waypoint nodes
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
      const segReverse = drag.side === 'out'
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
        const segReverse = drag.side === 'out'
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

  // Quick unit vector reference for accessibility caption
  const hVec = compassToUnitVec(activeSample.headingDeg);
  void hVec;

  return (
    <section className="field-stage" aria-label="12 by 12 foot VEX V5 autonomous field planner">
      <div className="field-header-bar">
        <div className="field-toggles">
          <button
            id="toggle-snap-grid"
            type="button"
            className="chip"
            aria-pressed={snapToGrid}
            onClick={() => setSnapToGrid((v) => !v)}
          >
            Snap 2&Prime; Grid
          </button>
          <button
            id="toggle-swept-envelope"
            type="button"
            className="chip"
            aria-pressed={showSweptEnvelope}
            onClick={() => setShowSweptEnvelope((v) => !v)}
          >
            Chassis Footprint
          </button>
          <button
            id="toggle-field-landmarks"
            type="button"
            className="chip"
            aria-pressed={showLandmarks}
            onClick={() => setShowLandmarks((v) => !v)}
          >
            Field Elements
          </button>
        </div>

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
            {isPlaying ? <PauseIcon width={16} height={16} /> : <PlayIcon width={16} height={16} />}
          </button>
          <button
            id="btn-reset-playback"
            type="button"
            className="btn btn--plain btn--icon"
            aria-label="Reset simulation to start"
            onClick={onResetPlayback}
          >
            <ResetIcon width={16} height={16} />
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
