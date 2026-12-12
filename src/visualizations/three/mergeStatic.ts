import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Draw the parts of a scene that never move or swap material in a few batches instead of one
 * draw call each. A lab scene has hundreds of small parts (chips, pins, outlines); laptop graphics
 * are limited by the number of draw calls, not by triangles, so this is most of the frame's cost.
 *
 * - Outlines (LineSegments) are merged per material.
 * - Solid meshes are merged per (material, part, render order): `userData.part` is kept on the
 *   merged mesh, so hover cards still know which part is under the pointer. A box with one
 *   material per face (printed chip tops) is split into its faces first.
 *
 * Left alone: anything in `keep` or under a root in `skipRoots`, anything under an object with
 * `userData.dynamic` (rebuilt or moved later), instanced meshes and dashed lines.
 * Call it once, after the scene is built and before the first frame.
 */
export function mergeStatic(scene: THREE.Scene, keep: Iterable<THREE.Object3D>, skipRoots: Iterable<THREE.Object3D> = []) {
  const keepSet = new Set(keep);
  const skip = new Set(skipRoots);
  const excluded = (o: THREE.Object3D) => {
    for (let x: THREE.Object3D | null = o; x; x = x.parent) if (keepSet.has(x) || skip.has(x) || x.userData.dynamic) return true;
    return false;
  };
  scene.updateMatrixWorld(true);
  const result = { lines: 0, meshes: 0, removed: 0 };

  // ---- Outlines ------------------------------------------------------------------------------
  {
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const gone: THREE.LineSegments[] = [];
    scene.traverse((o) => {
      const ls = o as THREE.LineSegments;
      if (!ls.isLineSegments || Array.isArray(ls.material) || ls.material instanceof THREE.LineDashedMaterial || excluded(o)) return;
      const g0 = ls.geometry.clone().applyMatrix4(ls.matrixWorld);
      for (const name of Object.keys(g0.attributes)) if (name !== 'position') g0.deleteAttribute(name);
      const g = g0.index ? g0.toNonIndexed() : g0;
      if (g !== g0) g0.dispose();
      byMat.set(ls.material, [...(byMat.get(ls.material) ?? []), g]);
      gone.push(ls);
    });
    for (const ls of gone) {
      ls.parent?.remove(ls);
      ls.geometry.dispose();
    }
    result.removed += gone.length;
    for (const [mat, list] of byMat) {
      const merged = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const one = new THREE.LineSegments(merged, mat);
      one.matrixAutoUpdate = false;
      scene.add(one);
      result.lines++;
    }
  }

  // ---- Solids --------------------------------------------------------------------------------
  {
    const ATTR = ['position', 'normal', 'uv'];
    const groups = new Map<string, { mat: THREE.Material; part: string | undefined; order: number; cast: boolean; recv: boolean; list: THREE.BufferGeometry[] }>();
    const matId = new Map<THREE.Material, number>();
    const gone: THREE.Mesh[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || excluded(o)) return;
      let part: string | undefined;
      for (let x: THREE.Object3D | null = o; x; x = x.parent) part ??= x.userData.part as string | undefined;
      const g0 = m.geometry;
      if (!ATTR.every((a) => g0.getAttribute(a)) || g0.morphAttributes.position) return;
      const g = (g0.index ? g0.toNonIndexed() : g0.clone()).applyMatrix4(m.matrixWorld);
      for (const name of Object.keys(g.attributes)) if (!ATTR.includes(name)) g.deleteAttribute(name);
      const pieces: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];
      if (Array.isArray(m.material)) {
        for (const gr of g.groups) {
          const mat = m.material[gr.materialIndex ?? 0];
          if (!mat) continue;
          const piece = new THREE.BufferGeometry();
          for (const a of ATTR) {
            const src = g.getAttribute(a) as THREE.BufferAttribute;
            piece.setAttribute(a, new THREE.BufferAttribute(src.array.slice(gr.start * src.itemSize, (gr.start + gr.count) * src.itemSize), src.itemSize));
          }
          pieces.push({ geo: piece, mat });
        }
        g.dispose();
      } else {
        g.clearGroups();
        pieces.push({ geo: g, mat: m.material });
      }
      for (const { geo, mat } of pieces) {
        if (!matId.has(mat)) matId.set(mat, matId.size);
        const key = `${matId.get(mat)}|${part ?? ''}|${m.renderOrder}`;
        const e = groups.get(key) ?? { mat, part, order: m.renderOrder, cast: false, recv: false, list: [] };
        e.cast ||= m.castShadow;
        e.recv ||= m.receiveShadow;
        e.list.push(geo);
        groups.set(key, e);
      }
      gone.push(m);
    });
    for (const m of gone) m.parent?.remove(m);
    result.removed += gone.length;
    for (const e of groups.values()) {
      const merged = mergeGeometries(e.list);
      for (const g of e.list) g.dispose();
      if (!merged) continue;
      const one = new THREE.Mesh(merged, e.mat);
      one.castShadow = e.cast;
      one.receiveShadow = e.recv;
      one.renderOrder = e.order;
      one.matrixAutoUpdate = false;
      if (e.part) one.userData.part = e.part;
      scene.add(one);
      result.meshes++;
    }
  }
  return result;
}
