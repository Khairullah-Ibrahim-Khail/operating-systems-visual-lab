import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MACHINE_POINTS, route } from '@/visualizations/three/CpuMachine3D';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

describe('PCB routes in the 3D machine follow the hardware paths', () => {
  it('a new process travels over the I/O bus and rises into kernel memory', () => {
    const r = route('disk', 'queue', v(-7, 0.7, 2), v(-2.4, 3.4, -2.5));
    expect(r.length).toBeGreaterThanOrEqual(5);
    // It goes up to kernel-memory height before reaching its queue slot.
    expect(Math.max(...r.map((p) => p.y))).toBeGreaterThan(3.4);
    expect(r[r.length - 1].equals(v(-2.4, 3.4, -2.5))).toBe(true);
  });

  const { DISPATCH, BUS_IN, CPU_IN, BUS_Y, MEM_Y } = MACHINE_POINTS;
  const has = (r: THREE.Vector3[], p: THREE.Vector3) => r.some((q) => q.distanceTo(p) < 1e-9);

  it('the scheduler hands the PCB to the dispatcher inside kernel space', () => {
    const r = route('queue', 'dispatcher', v(-2.7, MEM_Y, -1.6), DISPATCH.clone());
    expect(r.every((p) => p.y >= MEM_Y - 1e-9)).toBe(true);
    expect(r[r.length - 1].distanceTo(DISPATCH)).toBeLessThan(1e-9);
  });

  it('dispatch goes down onto the memory bus, along it into the socket, then onto the CPU', () => {
    const r = route('dispatcher', 'cpu', DISPATCH.clone(), v(7.4, 0.68, -1.0));
    expect(r[1].distanceTo(BUS_IN)).toBeLessThan(1e-9);
    expect(r[2].distanceTo(CPU_IN)).toBeLessThan(1e-9);
    expect(Math.abs(r[1].y - BUS_Y) + Math.abs(r[2].y - BUS_Y)).toBeLessThan(1e-9); // travels on the bus
    expect(r[3].y).toBeGreaterThan(r[4].y); // settles onto the CPU from above
  });

  it('a preempted process returns over the memory bus via the dispatcher', () => {
    const r = route('cpu', 'queue', v(7.4, 0.68, -1.0), v(-2.7, 3.6, -0.6));
    expect(has(r, CPU_IN) && has(r, BUS_IN)).toBe(true);
  });

  it('a terminating process follows the exit line to the terminated area', () => {
    const r = route('cpu', 'tray', v(4.3, 0.7, -2.6), v(0.3, 0.2, 3.2));
    expect(r.length).toBeGreaterThanOrEqual(5);
    expect(r[r.length - 1].equals(v(0.3, 0.2, 3.2))).toBe(true);
  });

  it('every route starts where the card is and ends at its destination', () => {
    const zones = ['disk', 'queue', 'dispatcher', 'cpu', 'tray'] as const;
    for (const a of zones)
      for (const b of zones) {
        const r = route(a, b, v(1, 2, 3), v(-4, 5, -6));
        expect(r[0].equals(v(1, 2, 3))).toBe(true);
        expect(r[r.length - 1].equals(v(-4, 5, -6))).toBe(true);
      }
  });
});
