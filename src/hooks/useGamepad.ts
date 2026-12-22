import { useCallback, useEffect, useRef, useState } from 'react';
import type { DriverInput } from '../engine/driverSim.ts';

export interface GamepadDiagnostics {
  connected: boolean;
  controllerName: string;
  leftX: number;
  leftY: number;
  rightX: number;
  rightY: number;
  activeButtons: string[];
}

export interface EdgeActions {
  cycleCamera: boolean;
  toggleTimer: boolean;
  resetField: boolean;
}

const DEFAULT_DIAG: GamepadDiagnostics = {
  connected: false,
  controllerName: '',
  leftX: 0,
  leftY: 0,
  rightX: 0,
  rightY: 0,
  activeButtons: [],
};

const XBOX_BUTTON_NAMES: Record<number, string> = {
  0: 'A',
  1: 'B',
  2: 'X',
  3: 'Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'Back',
  9: 'Start',
};

/**
 * Polls standard Xbox / W3C Gamepad API controllers plus keyboard fallback
 * for zero-re-render 60fps reading inside the Driver Practice loop.
 */
export function useGamepad(enabled: boolean) {
  const keysRef = useRef<Set<string>>(new Set());
  const prevBtnRef = useRef<Record<number, boolean>>({});
  const edgeActionsRef = useRef<EdgeActions>({
    cycleCamera: false,
    toggleTimer: false,
    resetField: false,
  });
  const lastDiagPushRef = useRef(0);
  const [diagnostics, setDiagnostics] = useState<GamepadDiagnostics>(DEFAULT_DIAG);

  useEffect(() => {
    if (!enabled) {
      keysRef.current.clear();
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (inInput) return;

      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!e.repeat) {
        if (code === 'KeyC') edgeActionsRef.current.cycleCamera = true;
        if (code === 'KeyR') edgeActionsRef.current.resetField = true;
      }
      keysRef.current.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    const onConnected = (e: GamepadEvent) => {
      setDiagnostics((prev) => ({
        ...prev,
        connected: true,
        controllerName: e.gamepad.id || 'Xbox Controller',
      }));
    };

    const onDisconnected = () => {
      setDiagnostics(DEFAULT_DIAG);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
    };
  }, [enabled]);

  const readInput = useCallback((): DriverInput => {
    const keys = keysRef.current;
    let leftX = 0;
    let leftY = 0;
    let rightX = 0;
    let rightY = 0;
    let intake = false;
    let outtake = false;
    let score = false;
    let flipToggle = false;
  let liftUp = false;
  let liftDown = false;
  let flipClaw = false;

  // Keyboard fallback axes & actions
  if (keys.has('KeyW') || keys.has('ArrowUp')) leftY += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) leftY -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) rightX += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) rightX -= 1;
  if (keys.has('KeyE')) leftX += 1;
  if (keys.has('KeyQ')) leftX -= 1;
  if (keys.has('Space') || keys.has('KeyF')) intake = true;
  if (keys.has('KeyV')) outtake = true;
  if (keys.has('KeyG') || keys.has('Enter')) score = true;
  if (keys.has('KeyT')) flipToggle = true;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) liftUp = true;
  if (keys.has('KeyX')) flipClaw = true;

  // Standard Xbox controller polling
  const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  const pad = pads.find((gp): gp is Gamepad => Boolean(gp && gp.connected)) ?? null;
  const activeButtons: string[] = [];

  if (pad) {
    const gpLx = pad.axes[0] ?? 0;
    const gpLy = -(pad.axes[1] ?? 0);
    const gpRx = pad.axes[2] ?? 0;
    const gpRy = -(pad.axes[3] ?? 0);

    if (Math.abs(gpLx) > Math.abs(leftX)) leftX = gpLx;
    if (Math.abs(gpLy) > Math.abs(leftY)) leftY = gpLy;
    if (Math.abs(gpRx) > Math.abs(rightX)) rightX = gpRx;
    if (Math.abs(gpRy) > Math.abs(rightY)) rightY = gpRy;

    const pressed = (idx: number) => Boolean(pad.buttons[idx]?.pressed || (pad.buttons[idx]?.value ?? 0) > 0.35);

    if (pressed(7)) intake = true; // RT
    if (pressed(6) || pressed(1)) outtake = true; // LT / B
    if (pressed(0)) score = true; // A
    if (pressed(2)) flipToggle = true; // X
    if (pressed(5)) liftUp = true; // RB
    if (pressed(4)) liftDown = true; // LB
    if (pressed(11) || pressed(12)) flipClaw = true; // R3 or D-Pad Up

    // Rising-edge detection for Y (camera), Start (timer), Back (reset)
    const isEdge = (idx: number) => {
      const now = pressed(idx);
      const was = Boolean(prevBtnRef.current[idx]);
      prevBtnRef.current[idx] = now;
      return now && !was;
    };
    if (isEdge(3)) edgeActionsRef.current.cycleCamera = true;
    if (isEdge(9)) edgeActionsRef.current.toggleTimer = true;
    if (isEdge(8)) edgeActionsRef.current.resetField = true;

    for (const [idxStr, name] of Object.entries(XBOX_BUTTON_NAMES)) {
      if (pressed(Number(idxStr))) activeButtons.push(name);
    }

    const nowMs = performance.now();
    if (nowMs - lastDiagPushRef.current > 65) {
      lastDiagPushRef.current = nowMs;
      setDiagnostics({
        connected: true,
        controllerName: pad.id || 'Xbox Controller',
        leftX: gpLx,
        leftY: gpLy,
        rightX: gpRx,
        rightY: gpRy,
        activeButtons,
      });
    }
  } else {
    const nowMs = performance.now();
    if (nowMs - lastDiagPushRef.current > 200) {
      lastDiagPushRef.current = nowMs;
      setDiagnostics((prev) => (prev.connected ? DEFAULT_DIAG : prev));
    }
  }

  return { leftX, leftY, rightX, rightY, intake, outtake, score, flipToggle, liftUp, liftDown, flipClaw };
  }, []);

  const consumeEdgeActions = useCallback((): EdgeActions => {
    const out = { ...edgeActionsRef.current };
    edgeActionsRef.current = { cycleCamera: false, toggleTimer: false, resetField: false };
    return out;
  }, []);

  return { readInput, consumeEdgeActions, diagnostics };
}
