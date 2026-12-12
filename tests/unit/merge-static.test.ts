import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeStatic } from '@/visualizations/three/mergeStatic';

/** Triangles in a geometry, whether or not it shares vertices through an index. */
const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

function box(mat: THREE.Material | THREE.Material[], x: number, part?: string) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  m.position.set(x, 0, 0);
  if (part) m.userData.part = part;
  return m;
}

describe('mergeStatic', () => {
  it('merges meshes that share a material and part into one draw call', () => {
    const scene = new THREE.Scene();
    const red = new THREE.MeshStandardMaterial({ color: 'red' });
    const blue = new THREE.MeshStandardMaterial({ color: 'blue' });
    scene.add(box(red, 0, 'cpu'), box(red, 2, 'cpu'), box(red, 4, 'ram'), box(blue, 6, 'cpu'));
    const r = mergeStatic(scene, []);
    const meshes = scene.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
    // red+cpu, red+ram, blue+cpu
    expect(meshes).toHaveLength(3);
    expect(r.removed).toBe(4);
    // The merged mesh keeps its part, so hover picking still knows what it is.
    expect(meshes.map((m) => m.userData.part).sort()).toEqual(['cpu', 'cpu', 'ram']);
    // Two boxes of 12 triangles each went into the red cpu mesh.
    const redCpu = meshes.find((m) => m.material === red && m.userData.part === 'cpu')!;
    expect(tris(redCpu.geometry)).toBe(24);
  });

  it('keeps world positions: the merged geometry sits where the parts were', () => {
    const scene = new THREE.Scene();
    const g = new THREE.Group();
    g.position.set(10, 0, 0);
    const mat = new THREE.MeshBasicMaterial();
    g.add(box(mat, 1, 'a'));
    scene.add(g);
    mergeStatic(scene, []);
    const m = scene.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
    m.geometry.computeBoundingBox();
    expect(m.geometry.boundingBox!.min.x).toBeCloseTo(10.5);
    expect(m.geometry.boundingBox!.max.x).toBeCloseTo(11.5);
  });

  it('never touches kept, dynamic or skipped objects', () => {
    const scene = new THREE.Scene();
    const mat = new THREE.MeshBasicMaterial();
    const kept = box(mat, 0, 'x');
    const dyn = box(mat, 1, 'x');
    dyn.userData.dynamic = true;
    const root = new THREE.Group();
    const inRoot = box(mat, 2, 'x');
    root.add(inRoot);
    scene.add(kept, dyn, root, box(mat, 3, 'x'), box(mat, 4, 'x'));
    mergeStatic(scene, [kept], [root]);
    expect(kept.parent).toBe(scene);
    expect(dyn.parent).toBe(scene);
    expect(inRoot.parent).toBe(root);
  });

  it('splits multi-material meshes by face group, one merged mesh per material', () => {
    const scene = new THREE.Scene();
    const side = new THREE.MeshBasicMaterial();
    const top = new THREE.MeshBasicMaterial();
    const mats = [side, side, top, side, side, side];
    scene.add(box(mats, 0, 'chip'), box(mats, 2, 'chip'));
    mergeStatic(scene, []);
    const meshes = scene.children.filter((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh[];
    expect(meshes.map((m) => m.material).sort((a, b) => (a === top ? 1 : 0) - (b === top ? 1 : 0))).toEqual([side, top]);
    const topMesh = meshes.find((m) => m.material === top)!;
    // Only the +Y face (2 triangles) of each box goes to the top material; the other 10 stay on the side.
    expect(tris(topMesh.geometry)).toBe(4);
    expect(tris(meshes.find((m) => m.material === side)!.geometry)).toBe(20);
  });
});
