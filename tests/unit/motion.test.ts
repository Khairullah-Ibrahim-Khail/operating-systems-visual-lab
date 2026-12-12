import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Mover, easeInOut, roundCorners, pathLength } from '@/visualizations/three/motion';

const v = (x: number, z = 0) => new THREE.Vector3(x, 0, z);

describe('motion helpers', () => {
  it('eases: slow at both ends, half way in the middle', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(0.5)).toBeCloseTo(0.5);
    expect(easeInOut(0.05)).toBeLessThan(0.01);
    expect(easeInOut(0.95)).toBeGreaterThan(0.99);
  });

  it('rounds corners but keeps the ends', () => {
    const pts = [v(0), v(4), v(4, 4)];
    const r = roundCorners(pts, 0.5);
    expect(r[0].equals(pts[0])).toBe(true);
    expect(r[r.length - 1].equals(pts[2])).toBe(true);
    expect(r.some((p) => p.x === 4 && p.z === 0)).toBe(false);
    expect(pathLength(r)).toBeLessThan(pathLength(pts));
  });

  it('finishes a chain within the time budget', () => {
    const m = new Mover<string>();
    m.go([{ path: [v(0), v(10)], data: 'a' }, { path: [v(10), v(20)], data: 'b' }], 1000, 0);
    expect(m.tick(400)?.data).toBe('a');
    expect(m.tick(700)?.data).toBe('b');
    expect(m.tick(1001)).toBeNull();
    expect(m.pos.x).toBeCloseTo(20);
    expect(m.active).toBe(false);
  });

  it('samples past and future positions for a trail without moving the object', () => {
    const m = new Mover<string>();
    m.go([{ path: [v(0), v(10)], data: 'out' }, { path: [v(10), v(0)], data: 'back' }], 1000, 0);
    expect(m.totalMs).toBe(1000);
    m.tick(250);
    const head = m.pos.clone();
    const p = new THREE.Vector3();
    expect(m.sample(m.elapsed(250), p)?.data).toBe('out');
    expect(p.distanceTo(head)).toBeLessThan(1e-9);
    // A dot 100 ms behind is nearer the start; sampling did not move the object.
    m.sample(150, p);
    expect(p.x).toBeLessThan(head.x);
    expect(m.pos.equals(head)).toBe(true);
    // Before the start it waits at the start; after the end it rests at the end of the last leg.
    m.sample(-50, p);
    expect(p.x).toBe(0);
    expect(m.sample(5000, p)?.data).toBe('back');
    expect(p.x).toBeCloseTo(0);
    expect(m.sample(750, p)?.data).toBe('back');
    expect(m.elapsed(0, 0.5)).toBe(500);
  });

  it('continues from where it is when a new step arrives mid-flight', () => {
    const m = new Mover<string>();
    m.go([{ path: [v(0), v(10)], data: 'a' }], 1000, 0);
    m.tick(500);
    const here = m.pos.clone();
    expect(here.x).toBeGreaterThan(1);
    expect(here.x).toBeLessThan(9);
    m.go([{ path: [v(30), v(40)], data: 'b' }], 1000, 500);
    m.tick(500);
    expect(m.pos.distanceTo(here)).toBeLessThan(1e-6);
    // A moment later it has moved only a little: no jump to the new path's start.
    m.tick(530);
    expect(m.pos.distanceTo(here)).toBeLessThan(1);
  });

  it('starts a fresh chain at its own start when nothing is moving', () => {
    const m = new Mover<string>();
    m.go([{ path: [v(5), v(6)], data: 'a' }], 300, 0);
    m.tick(0);
    expect(m.pos.x).toBeCloseTo(5);
  });
});

import { budgetFor } from '@/visualizations/three/motionBudget';
import { describe as describe2, expect as expect2, it as it2 } from 'vitest';
describe2('playback speed and motion length', () => {
  it2('slow speeds really slow the movement down', () => {
    expect2(budgetFor(2200, 1)).toBe(1300);
    expect2(budgetFor(2200, 0.5)).toBe(2600);
    expect2(budgetFor(2200, 0.25)).toBe(5200);
  });
  it2('movement always ends before the next step starts', () => {
    for (const interval of [450, 1100, 1500, 2200])
      for (const speed of [0.25, 0.5, 1, 2, 4, 8]) expect2(budgetFor(interval, speed)).toBeLessThanOrEqual(Math.max(220, interval / speed));
  });
});
