/**
 * Official 2026–2027 VEX V5RC "Override" field geometry & real-world color palette
 * derived from Game Manual v2.2 Appendix A, mapped onto centered [-72, +72] in
 * field coordinates (-X = Red Left, +X = Blue Right, +Y = North 0°, -Y = Audience View).
 */

export interface FieldTapeSegment {
  id: string;
  color: 'white' | 'red' | 'blue';
  widthIn: number;
  points: ReadonlyArray<readonly [number, number]>;
  closed?: boolean;
}

export type GoalKind = 'alliance-red' | 'alliance-blue' | 'neutral-short' | 'neutral-tall';

export interface FieldGoal {
  id: string;
  kind: GoalKind;
  x: number;
  y: number;
  widthIn: number;
  openingDiameterIn: number;
  startsWithYellowPin: boolean;
}

export interface FieldLoader {
  id: string;
  alliance: 'red' | 'blue';
  wall: 'left' | 'right';
  x: number;
  y: number;
  depthIn: number;
  widthIn: number;
  openingDiameterIn: number;
}

export interface FieldToggle {
  id: string;
  orientation: 'horizontal' | 'vertical';
  allianceSide: 'red' | 'blue';
  x: number;
  y: number;
  lengthIn: number;
  depthIn: number;
}

export interface FieldCup {
  id: string;
  orientation: 'gray-up' | 'clear-up';
  x: number;
  y: number;
  diameterIn: number;
}

export type FieldPinOrientation =
  | { kind: 'standing'; topColor: 'yellow' | 'red' | 'blue' }
  | {
      kind: 'horizontal';
      /** Compass angle pointing from inner tip toward outer end (0=North, 90=East, 180=South, 270=West). */
      angleDeg: 0 | 90 | 180 | 270;
      innerColor: 'yellow';
      outerColor: 'red' | 'blue';
    };

export interface FieldPin {
  id: string;
  x: number;
  y: number;
  lengthIn: number;
  diameterIn: number;
  matchOnly: boolean;
  orientation: FieldPinOrientation;
}

export const OVERRIDE_COLORS = {
  // Real anti-static interlocking foam tiles (medium neutral gray)
  tileA: '#80848b',
  tileB: '#878b92',
  tileSeam: 'rgba(42, 45, 50, 0.36)',
  tileTeeth: 'rgba(42, 45, 50, 0.45)',
  // Perimeter frame & GPS checkered strip
  perimeterOuter: '#d8dbe0',
  perimeterInner: '#565a62',
  gpsDark: '#23262b',
  gpsLight: '#f1f3f5',
  // Official tape line colors
  tapeWhite: '#f8fafc',
  tapeRed: '#d92626',
  tapeBlue: '#1689e8',
  // Goals, loaders, toggles, pins & cups
  red: '#d92626',
  redDark: '#991b1b',
  redLight: '#f45b5b',
  blue: '#1085e6',
  blueDark: '#0b5ca3',
  blueLight: '#4db2ff',
  yellow: '#f4ce16',
  yellowDark: '#b89204',
  yellowLight: '#fef08a',
  goalBlack: '#1c1e22',
  goalTrim: '#343840',
  cupGray: '#4f545c',
  cupGrayInner: '#34383e',
  cupClearFill: 'rgba(235, 241, 248, 0.56)',
  cupClearRim: '#dbe3ec',
  loaderBody: '#2b2f36',
} as const;

const TAPE_W = 0.75;
// Double white autonomous line: 2.50" outer-to-outer = two 0.75" strips centered ±0.875" perpendicular to "\" diagonal
const AUTON_OFFSET = 0.875;
const INV_SQRT2 = 1 / Math.SQRT2;
const PERP_X = INV_SQRT2 * AUTON_OFFSET;
const PERP_Y = INV_SQRT2 * AUTON_OFFSET;

function offsetDiagNW(x1: number, y1: number, x2: number, y2: number, sign: 1 | -1): ReadonlyArray<readonly [number, number]> {
  return [
    [x1 + sign * PERP_X, y1 + sign * PERP_Y],
    [x2 + sign * PERP_X, y2 + sign * PERP_Y],
  ];
}

export const OVERRIDE_TAPE_LINES: ReadonlyArray<FieldTapeSegment> = [
  // Midfield rotated 45° white square (centered at origin)
  {
    id: 'tape-midfield-diamond',
    color: 'white',
    widthIn: TAPE_W,
    closed: true,
    points: [
      [0, 24],
      [24, 0],
      [0, -24],
      [-24, 0],
    ],
  },
  // Double white Autonomous Line — NW half
  {
    id: 'tape-auton-nw-a',
    color: 'white',
    widthIn: TAPE_W,
    points: offsetDiagNW(-60, 60, -12, 12, 1),
  },
  {
    id: 'tape-auton-nw-b',
    color: 'white',
    widthIn: TAPE_W,
    points: offsetDiagNW(-60, 60, -12, 12, -1),
  },
  // Double white Autonomous Line — SE half
  {
    id: 'tape-auton-se-a',
    color: 'white',
    widthIn: TAPE_W,
    points: offsetDiagNW(12, -12, 60, -60, 1),
  },
  {
    id: 'tape-auton-se-b',
    color: 'white',
    widthIn: TAPE_W,
    points: offsetDiagNW(12, -12, 60, -60, -1),
  },
  // Secondary single white diagonal ("/") — SW half
  {
    id: 'tape-diag-sw',
    color: 'white',
    widthIn: TAPE_W,
    points: [
      [-60, -60],
      [-12, -12],
    ],
  },
  // Secondary single white diagonal ("/") — NE half
  {
    id: 'tape-diag-ne',
    color: 'white',
    widthIn: TAPE_W,
    points: [
      [12, 12],
      [60, 60],
    ],
  },
  // 4 Corner Load Zone tapes
  {
    id: 'tape-load-zone-nw-red',
    color: 'red',
    widthIn: TAPE_W,
    points: [
      [-60, 72],
      [-60, 48],
      [-72, 48],
    ],
  },
  {
    id: 'tape-load-zone-sw-red',
    color: 'red',
    widthIn: TAPE_W,
    points: [
      [-60, -72],
      [-60, -48],
      [-72, -48],
    ],
  },
  {
    id: 'tape-load-zone-ne-blue',
    color: 'blue',
    widthIn: TAPE_W,
    points: [
      [60, 72],
      [60, 48],
      [72, 48],
    ],
  },
  {
    id: 'tape-load-zone-se-blue',
    color: 'blue',
    widthIn: TAPE_W,
    points: [
      [60, -72],
      [60, -48],
      [72, -48],
    ],
  },
];

export const OVERRIDE_GOALS: ReadonlyArray<FieldGoal> = [
  // 2 Red Alliance Goals (SW quadrant)
  { id: 'goal-red-1', kind: 'alliance-red', x: -48, y: -24, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: false },
  { id: 'goal-red-2', kind: 'alliance-red', x: -24, y: -48, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: false },
  // 2 Blue Alliance Goals (NE quadrant)
  { id: 'goal-blue-1', kind: 'alliance-blue', x: 24, y: 48, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: false },
  { id: 'goal-blue-2', kind: 'alliance-blue', x: 48, y: 24, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: false },
  // 4 Short Neutral Goals (NW & SE quadrants)
  { id: 'goal-neutral-nw-w', kind: 'neutral-short', x: -48, y: 24, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: true },
  { id: 'goal-neutral-nw-n', kind: 'neutral-short', x: -24, y: 48, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: true },
  { id: 'goal-neutral-se-s', kind: 'neutral-short', x: 24, y: -48, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: true },
  { id: 'goal-neutral-se-e', kind: 'neutral-short', x: 48, y: -24, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: true },
  // 1 Tall Neutral Midfield Goal (center)
  { id: 'goal-neutral-center', kind: 'neutral-tall', x: 0, y: 0, widthIn: 5.61, openingDiameterIn: 2.37, startsWithYellowPin: true },
];

export const OVERRIDE_LOADERS: ReadonlyArray<FieldLoader> = [
  { id: 'loader-red-nw', alliance: 'red', wall: 'left', x: -72, y: 60, depthIn: 3.74, widthIn: 4.02, openingDiameterIn: 3.39 },
  { id: 'loader-red-sw', alliance: 'red', wall: 'left', x: -72, y: -60, depthIn: 3.74, widthIn: 4.02, openingDiameterIn: 3.39 },
  { id: 'loader-blue-ne', alliance: 'blue', wall: 'right', x: 72, y: 60, depthIn: 3.74, widthIn: 4.02, openingDiameterIn: 3.39 },
  { id: 'loader-blue-se', alliance: 'blue', wall: 'right', x: 72, y: -60, depthIn: 3.74, widthIn: 4.02, openingDiameterIn: 3.39 },
];

export const OVERRIDE_TOGGLES: ReadonlyArray<FieldToggle> = [
  { id: 'toggle-north', orientation: 'horizontal', allianceSide: 'blue', x: 0, y: 72, lengthIn: 26.0, depthIn: 2.1 },
  { id: 'toggle-south', orientation: 'horizontal', allianceSide: 'red', x: 0, y: -72, lengthIn: 26.0, depthIn: 2.1 },
  { id: 'toggle-west', orientation: 'vertical', allianceSide: 'red', x: -72, y: 0, lengthIn: 26.0, depthIn: 2.1 },
  { id: 'toggle-east', orientation: 'vertical', allianceSide: 'blue', x: 72, y: 0, lengthIn: 26.0, depthIn: 2.1 },
];

function buildOverrideCups(): FieldCup[] {
  const cups: FieldCup[] = [];
  const d = 3.16;

  // 24 Gray-Up Cups (8 perimeter wall triplets)
  const addTripletH = (prefix: string, cx: number, y: number) => {
    [-3.2, 0, 3.2].forEach((dx, i) => {
      cups.push({ id: `${prefix}-${i + 1}`, orientation: 'gray-up', x: cx + dx, y, diameterIn: d });
    });
  };
  const addTripletV = (prefix: string, x: number, cy: number) => {
    [-3.2, 0, 3.2].forEach((dy, i) => {
      cups.push({ id: `${prefix}-${i + 1}`, orientation: 'gray-up', x, y: cy + dy, diameterIn: d });
    });
  };

  addTripletH('cup-n-w', -24, 70.4);
  addTripletH('cup-n-e', 24, 70.4);
  addTripletH('cup-s-w', -24, -70.4);
  addTripletH('cup-s-e', 24, -70.4);
  addTripletV('cup-w-n', -70.4, 24);
  addTripletV('cup-w-s', -70.4, -24);
  addTripletV('cup-e-n', 70.4, 24);
  addTripletV('cup-e-s', 70.4, -24);

  // 12 Clear-Up Cups
  const clearCoords: ReadonlyArray<[string, number, number]> = [
    // 4 Midfield diamond vertices
    ['cup-mid-n', 0, 24],
    ['cup-mid-e', 24, 0],
    ['cup-mid-s', 0, -24],
    ['cup-mid-w', -24, 0],
    // 4 "/" diagonal spots
    ['cup-diag-sw2', -48, -48],
    ['cup-diag-sw1', -24, -24],
    ['cup-diag-ne1', 24, 24],
    ['cup-diag-ne2', 48, 48],
    // 4 "\" Autonomous Line cross-cluster centers
    ['cup-cross-nw2', -48, 48],
    ['cup-cross-nw1', -24, 24],
    ['cup-cross-se1', 24, -24],
    ['cup-cross-se2', 48, -48],
  ];

  for (const [id, x, y] of clearCoords) {
    cups.push({ id, orientation: 'clear-up', x, y, diameterIn: d });
  }

  return cups;
}

function buildOverridePins(): FieldPin[] {
  const pins: FieldPin[] = [];
  const lengthIn = 6.5;
  const diameterIn = 3.16;

  // 8 standing yellow/yellow on middle cup of each wall triplet
  const wallCenters: ReadonlyArray<[string, number, number]> = [
    ['pin-wall-n-w', -24, 70.4],
    ['pin-wall-n-e', 24, 70.4],
    ['pin-wall-s-w', -24, -70.4],
    ['pin-wall-s-e', 24, -70.4],
    ['pin-wall-w-n', -70.4, 24],
    ['pin-wall-w-s', -70.4, -24],
    ['pin-wall-e-n', 70.4, 24],
    ['pin-wall-e-s', 70.4, -24],
  ];
  for (const [id, x, y] of wallCenters) {
    pins.push({
      id,
      x,
      y,
      lengthIn,
      diameterIn,
      matchOnly: false,
      orientation: { kind: 'standing', topColor: 'yellow' },
    });
  }

  // 4 standing red/blue on Midfield diamond vertices
  const midVertices: ReadonlyArray<[string, number, number, 'red' | 'blue']> = [
    ['pin-mid-n', 0, 24, 'blue'],
    ['pin-mid-e', 24, 0, 'blue'],
    ['pin-mid-s', 0, -24, 'red'],
    ['pin-mid-w', -24, 0, 'red'],
  ];
  for (const [id, x, y, topColor] of midVertices) {
    pins.push({
      id,
      x,
      y,
      lengthIn,
      diameterIn,
      matchOnly: false,
      orientation: { kind: 'standing', topColor },
    });
  }

  // 4 standing yellow/yellow on "/" diagonal clear cups
  const diagSpots: ReadonlyArray<[string, number, number]> = [
    ['pin-diag-sw2', -48, -48],
    ['pin-diag-sw1', -24, -24],
    ['pin-diag-ne1', 24, 24],
    ['pin-diag-ne2', 48, 48],
  ];
  for (const [id, x, y] of diagSpots) {
    pins.push({
      id,
      x,
      y,
      lengthIn,
      diameterIn,
      matchOnly: false,
      orientation: { kind: 'standing', topColor: 'yellow' },
    });
  }

  // 16 horizontal pins around the 4 "\" cross-cluster centers (8 blue/yellow + 8 red/yellow)
  const crossCenters: ReadonlyArray<[string, number, number]> = [
    ['nw2', -48, 48],
    ['nw1', -24, 24],
    ['se1', 24, -24],
    ['se2', 48, -48],
  ];
  const armOffset = 4.85;
  for (const [tag, cx, cy] of crossCenters) {
    pins.push(
      {
        id: `pin-cross-${tag}-n`,
        x: cx,
        y: cy + armOffset,
        lengthIn,
        diameterIn,
        matchOnly: false,
        orientation: { kind: 'horizontal', angleDeg: 0, innerColor: 'yellow', outerColor: 'blue' },
      },
      {
        id: `pin-cross-${tag}-e`,
        x: cx + armOffset,
        y: cy,
        lengthIn,
        diameterIn,
        matchOnly: false,
        orientation: { kind: 'horizontal', angleDeg: 90, innerColor: 'yellow', outerColor: 'blue' },
      },
      {
        id: `pin-cross-${tag}-s`,
        x: cx,
        y: cy - armOffset,
        lengthIn,
        diameterIn,
        matchOnly: false,
        orientation: { kind: 'horizontal', angleDeg: 180, innerColor: 'yellow', outerColor: 'red' },
      },
      {
        id: `pin-cross-${tag}-w`,
        x: cx - armOffset,
        y: cy,
        lengthIn,
        diameterIn,
        matchOnly: false,
        orientation: { kind: 'horizontal', angleDeg: 270, innerColor: 'yellow', outerColor: 'red' },
      },
    );
  }

  // 5 standing yellow/yellow inside the 5 Neutral Goals (Match mode only; Skills starts empty per <RSC4>)
  for (const goal of OVERRIDE_GOALS) {
    if (!goal.startsWithYellowPin) continue;
    pins.push({
      id: `pin-in-${goal.id}`,
      x: goal.x,
      y: goal.y,
      lengthIn,
      diameterIn,
      matchOnly: true,
      orientation: { kind: 'standing', topColor: 'yellow' },
    });
  }

  return pins;
}

export const OVERRIDE_CUPS: ReadonlyArray<FieldCup> = buildOverrideCups();
export const OVERRIDE_PINS: ReadonlyArray<FieldPin> = buildOverridePins();
