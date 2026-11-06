// Cursor field: where the cursor points on the sphere wall, shared by every
// card and the background grid so the scene reacts as the cursor moves.
// Updated once per frame in ShowcaseGrid (smoothed, in the sphere group's
// local frame); each material only does a dot product against it.

import * as THREE from "three/webgpu";
import { uniform, dot, normalize, smoothstep } from "three/tsl";
import type { NumberUniform } from "../types";

export interface CursorField {
  dir: THREE.UniformNode<"vec3", THREE.Vector3>; // Unit direction, group-local
  strength: NumberUniform; // 0 = no reaction (intro / card open), 1 = full
}

export function createCursorField(): CursorField {
  return {
    dir: uniform(new THREE.Vector3(0, 0, -1)) as any,
    strength: uniform(0) as unknown as NumberUniform,
  };
}

// 0..1: how close a direction from the sphere centre is to the cursor ray.
// `inner` / `outer` are angles in radians (full effect → no effect).
export function cursorProximity(direction: any, field: CursorField, inner: number, outer: number) {
  return smoothstep(Math.cos(outer), Math.cos(inner), dot(normalize(direction), field.dir))
    .mul(field.strength);
}
