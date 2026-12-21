import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  DrivetrainConfig,
  DrivetrainMetrics,
  Routine,
  TrajectoryResult,
  Waypoint,
} from '../engine/types.ts';

export interface SavedRoutineRecord extends Routine {
  ownerId: string;
  isCloud: true;
  totalTimeSec: number;
  totalLengthIn: number;
  peakSpeedInPerSec: number;
}

function sanitizeRoutineId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 80);
  return cleaned || `routine-${Date.now().toString(36)}`;
}

function clampString(val: string, maxLen: number, fallback: string): string {
  const trimmed = val.trim();
  return (trimmed || fallback).slice(0, maxLen);
}

function serializeWaypoints(waypoints: Waypoint[]) {
  return waypoints.slice(0, 40).map((wp, idx) => ({
    id: clampString(wp.id, 64, `wp-${idx + 1}`),
    label: clampString(wp.label, 60, `Point ${idx + 1}`),
    x: Number(Math.max(-72, Math.min(72, wp.x)).toFixed(2)),
    y: Number(Math.max(-72, Math.min(72, wp.y)).toFixed(2)),
    headingDeg: Number((((wp.headingDeg % 360) + 360) % 360).toFixed(1)),
    tangentIn: Number(Math.max(1, Math.min(60, wp.tangentIn)).toFixed(1)),
    tangentOut: Number(Math.max(1, Math.min(60, wp.tangentOut)).toFixed(1)),
    autoHeading: Boolean(wp.autoHeading),
    maxSpeedPct: Math.round(Math.max(20, Math.min(100, wp.maxSpeedPct))),
    reverse: Boolean(wp.reverse),
    stopHere: Boolean(wp.stopHere),
  }));
}

export function subscribeUserRoutines(
  uid: string,
  onData: (records: SavedRoutineRecord[]) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const q = query(collection(db, 'routines'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows: SavedRoutineRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (
          typeof d.name === 'string' &&
          (d.mode === 'match' || d.mode === 'skills') &&
          (d.alliance === 'red' || d.alliance === 'blue') &&
          Array.isArray(d.waypoints)
        ) {
          rows.push({
            id: docSnap.id,
            ownerId: String(d.ownerId),
            isCloud: true,
            name: d.name,
            mode: d.mode,
            alliance: d.alliance,
            waypoints: d.waypoints as Waypoint[],
            totalTimeSec: Number(d.totalTimeSec ?? 0),
            totalLengthIn: Number(d.totalLengthIn ?? 0),
            peakSpeedInPerSec: Number(d.peakSpeedInPerSec ?? 0),
          });
        }
      });
      rows.sort((a, b) => a.name.localeCompare(b.name));
      onData(rows);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'routines');
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : 'Unable to load saved routines.');
      }
    },
  );
}

export async function saveUserRoutine(
  uid: string,
  routine: Routine,
  trajectory: TrajectoryResult,
  isExistingCloudDoc = false,
): Promise<string> {
  const safeId = sanitizeRoutineId(routine.id.startsWith(`${uid}-`) ? routine.id : `${uid}-${routine.id}`);
  const docPath = `routines/${safeId}`;
  const ref = doc(db, 'routines', safeId);

  const mutableFields = {
    name: clampString(routine.name, 100, 'Untitled Routine'),
    mode: routine.mode === 'skills' ? 'skills' : 'match',
    alliance: routine.alliance === 'red' ? 'red' : 'blue',
    waypoints: serializeWaypoints(routine.waypoints),
    totalTimeSec: Number(Math.max(0, trajectory.totalTimeSec).toFixed(3)),
    totalLengthIn: Number(Math.max(0, trajectory.totalLengthIn).toFixed(2)),
    peakSpeedInPerSec: Number(Math.max(0, trajectory.peakSpeedInPerSec).toFixed(2)),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isExistingCloudDoc) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...mutableFields,
        createdAt: serverTimestamp(),
      });
    }
    return safeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function deleteUserRoutine(docId: string): Promise<void> {
  const docPath = `routines/${docId}`;
  try {
    await deleteDoc(doc(db, 'routines', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export function subscribeUserDrivetrain(
  uid: string,
  onData: (config: DrivetrainConfig | null) => void,
  onError: (message: string) => void,
): Unsubscribe {
  const ref = doc(db, 'drivetrains', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        robotName: clampString(String(d.robotName ?? 'V5 Competition Base'), 80, 'V5 Competition Base'),
        cartridgeRpm: ([100, 200, 600].includes(d.cartridgeRpm) ? d.cartridgeRpm : 600) as 100 | 200 | 600,
        motorCount: ([2, 4, 6, 8].includes(d.motorCount) ? d.motorCount : 6) as 2 | 4 | 6 | 8,
        drivingTeeth: Number(d.drivingTeeth ?? 36),
        drivenTeeth: Number(d.drivenTeeth ?? 60),
        wheelDiameterIn: ([2.75, 3.25, 4.0, 4.125].includes(d.wheelDiameterIn) ? d.wheelDiameterIn : 3.25) as 2.75 | 3.25 | 4.0 | 4.125,
        trackWidthIn: Number(d.trackWidthIn ?? 12.0),
        robotLengthIn: Number(d.robotLengthIn ?? 15.5),
        robotWidthIn: Number(d.robotWidthIn ?? 15.0),
        robotMassLbs: Number(d.robotMassLbs ?? 14.5),
        efficiency: Number(d.efficiency ?? 0.8),
        lateralFrictionMu: Number(d.lateralFrictionMu ?? 0.85),
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, `drivetrains/${uid}`);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped.message : 'Unable to load saved drivetrain.');
      }
    },
  );
}

export async function saveUserDrivetrain(
  uid: string,
  config: DrivetrainConfig,
  metrics: DrivetrainMetrics,
): Promise<void> {
  const docPath = `drivetrains/${uid}`;
  const ref = doc(db, 'drivetrains', uid);

  try {
    const existing = await getDoc(ref);
    const createdAt = existing.exists() ? existing.data().createdAt : serverTimestamp();
    await setDoc(ref, {
      ownerId: uid,
      robotName: clampString(config.robotName, 80, 'V5 Competition Base'),
      cartridgeRpm: config.cartridgeRpm,
      motorCount: config.motorCount,
      drivingTeeth: Math.max(12, Math.min(84, Math.round(config.drivingTeeth))),
      drivenTeeth: Math.max(12, Math.min(84, Math.round(config.drivenTeeth))),
      wheelDiameterIn: config.wheelDiameterIn,
      trackWidthIn: Number(Math.max(4, Math.min(24, config.trackWidthIn)).toFixed(2)),
      robotLengthIn: Number(Math.max(6, Math.min(24, config.robotLengthIn)).toFixed(2)),
      robotWidthIn: Number(Math.max(6, Math.min(24, config.robotWidthIn)).toFixed(2)),
      robotMassLbs: Number(Math.max(3, Math.min(40, config.robotMassLbs)).toFixed(2)),
      efficiency: Number(Math.max(0.4, Math.min(1.0, config.efficiency)).toFixed(3)),
      lateralFrictionMu: Number(Math.max(0.2, Math.min(1.6, config.lateralFrictionMu)).toFixed(3)),
      wheelRpm: Number(metrics.wheelRpm.toFixed(2)),
      realisticSpeedInPerSec: Number(metrics.realisticSpeedInPerSec.toFixed(2)),
      createdAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}
