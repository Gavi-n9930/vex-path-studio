import { describe, expect, it } from 'vitest';
import {
  OVERRIDE_CUPS,
  OVERRIDE_GOALS,
  OVERRIDE_LOADERS,
  OVERRIDE_PINS,
  OVERRIDE_TAPE_LINES,
  OVERRIDE_TOGGLES,
} from '../fieldLayout.ts';

describe('VEX V5RC Override field layout', () => {
  it('contains all 9 official Goals with exact alliance and neutral counts', () => {
    expect(OVERRIDE_GOALS.length).toBe(9);
    expect(OVERRIDE_GOALS.filter((g) => g.kind === 'alliance-red').length).toBe(2);
    expect(OVERRIDE_GOALS.filter((g) => g.kind === 'alliance-blue').length).toBe(2);
    expect(OVERRIDE_GOALS.filter((g) => g.kind === 'neutral-short').length).toBe(4);
    expect(OVERRIDE_GOALS.filter((g) => g.kind === 'neutral-tall').length).toBe(1);
    const center = OVERRIDE_GOALS.find((g) => g.kind === 'neutral-tall');
    expect(center?.x).toBe(0);
    expect(center?.y).toBe(0);
  });

  it('contains all 4 Loaders (2 red, 2 blue) and all 4 wall Toggles', () => {
    expect(OVERRIDE_LOADERS.length).toBe(4);
    expect(OVERRIDE_LOADERS.filter((l) => l.alliance === 'red').length).toBe(2);
    expect(OVERRIDE_LOADERS.filter((l) => l.alliance === 'blue').length).toBe(2);
    expect(OVERRIDE_TOGGLES.length).toBe(4);
  });

  it('contains all 36 on-field Cups (24 gray-up, 12 clear-up)', () => {
    expect(OVERRIDE_CUPS.length).toBe(36);
    expect(OVERRIDE_CUPS.filter((c) => c.orientation === 'gray-up').length).toBe(24);
    expect(OVERRIDE_CUPS.filter((c) => c.orientation === 'clear-up').length).toBe(12);
  });

  it('contains all 37 Match on-field Pins and 32 Skills on-field Pins', () => {
    expect(OVERRIDE_PINS.length).toBe(37);
    const skillsPins = OVERRIDE_PINS.filter((p) => !p.matchOnly);
    expect(skillsPins.length).toBe(32);

    const horizontalRed = OVERRIDE_PINS.filter(
      (p) => p.orientation.kind === 'horizontal' && p.orientation.outerColor === 'red',
    );
    const horizontalBlue = OVERRIDE_PINS.filter(
      (p) => p.orientation.kind === 'horizontal' && p.orientation.outerColor === 'blue',
    );
    const standingRedBlue = OVERRIDE_PINS.filter(
      (p) => p.orientation.kind === 'standing' && (p.orientation.topColor === 'red' || p.orientation.topColor === 'blue'),
    );
    const standingYellow = OVERRIDE_PINS.filter(
      (p) => p.orientation.kind === 'standing' && p.orientation.topColor === 'yellow',
    );

    expect(horizontalRed.length).toBe(8);
    expect(horizontalBlue.length).toBe(8);
    expect(standingRedBlue.length).toBe(4);
    expect(standingYellow.length).toBe(17);
  });

  it('includes Midfield diamond, double Autonomous Line, secondary diagonals, and 4 Load Zones', () => {
    expect(OVERRIDE_TAPE_LINES.some((t) => t.id === 'tape-midfield-diamond' && t.color === 'white')).toBe(true);
    expect(OVERRIDE_TAPE_LINES.filter((t) => t.id.startsWith('tape-auton-')).length).toBe(4);
    expect(OVERRIDE_TAPE_LINES.filter((t) => t.id.startsWith('tape-diag-')).length).toBe(2);
    expect(OVERRIDE_TAPE_LINES.filter((t) => t.color === 'red').length).toBe(2);
    expect(OVERRIDE_TAPE_LINES.filter((t) => t.color === 'blue').length).toBe(2);
  });
});
