// sliceMaterial.ts
//
// Each slice is a square slab of glass with the project screenshot set
// inside it:
//   • Refraction — the screenshot sits a little *behind* the glass surface
//     (parallax), its edges split into colour fringes like light through a
//     prism, and the glass frame around it shows the image bent and blurred
//     through the slab.
//   • Reflection — the glass mirrors the inside of the sphere (a one-off
//     cubemap captured from the centre), stronger on the frame and at
//     grazing angles (Fresnel), with a crisp bevel highlight on the edge.
// glassSurface() is shared with the pixel-wave tiles so every pixel looks
// exactly like its piece of the parent card — reflections included.
//
// The screenshot itself is unlit so it keeps its real colours and stays
// readable; light falloff and focus come from the post-processing lens.

import * as THREE from "three/webgpu";
import {
  uniform,
  uv,
  texture,
  cubeTexture,
  float,
  vec2,
  vec3,
  vec4,
  smoothstep,
  mix,
  abs,
  max,
  min,
  exp,
  dot,
  pow,
  clamp,
  cross,
  reflect,
  normalize,
  fwidth,
  positionLocal,
  positionWorld,
  normalLocal,
  cameraPosition,
  modelWorldMatrixInverse,
} from "three/tsl";
import type { Vector2Uniform, NumberUniform } from "../types";
import { cellFromPanel, tileTau, inFlight, type SwarmUniforms } from "./swarm";
import { cursorProximity, type CursorField } from "./cursorField";

export interface SliceMaterialResult {
  material: THREE.MeshBasicNodeMaterial;
  hoverUvUniform: Vector2Uniform;
  hoverUniform: NumberUniform;
  clickUvUniform: Vector2Uniform;
  clickTimeUniform: NumberUniform;
  selectedUniform: NumberUniform;
  recedeUniform: NumberUniform;
}

// Environment for glass reflections, shared by every card and pixel
export interface GlassEnv {
  node: any; // cubeTexture node; .value swapped to the captured cubemap
  strength: NumberUniform; // 0 while capturing (no feedback), 1 after
}

export function createGlassEnv(): GlassEnv {
  return {
    node: cubeTexture(new THREE.CubeTexture()),
    strength: uniform(0) as unknown as NumberUniform,
  };
}

export interface SliceMaterialOptions {
  id: number;
  tex: THREE.Texture;
  imageAspect: NumberUniform; // Shared per texture, set once the image loads
  timeUniform: NumberUniform; // Shared by every slice
  swarm: SwarmUniforms; // Shared pixel-wave state
  env: GlassEnv;
  cursor: CursorField; // Shared cursor field (cards swell toward the cursor)
  width: number; // Panel size in world units (arc length)
  height: number;
  center: THREE.Vector3; // Card centre in local space (scale pivot)
}

// ── Glass look ───────────────────────────────────────────────────────
const FRAME = 0.6; // Glass border around the screenshot (world units)
const IMAGE_DEPTH = 0.35; // How far the screenshot sits behind the surface
const EDGE_DISPERSION = 0.006; // Colour split at the screenshot edge (UV)
const VIEW_DISPERSION = 0.004; // Extra split at grazing angles (UV)
const FRAME_BLEED = 0.42; // Brightness of the image refracted into the frame
const REFLECT_IMAGE = 0.06; // Reflection over the screenshot at normal view
const REFLECT_FRAME = 0.3; // Reflection on the glass frame
const REFLECT_FRESNEL = 0.4; // Extra reflection at grazing angles
const BEVEL = 0.09; // Width of the bright bevel on the outer edge

// Cursor reaction: cards near the cursor swell and brighten a little
const CURSOR_SWELL = 0.05;
const CURSOR_GLOW = 0.1;
const CURSOR_INNER = 0.08; // rad: full reaction within this angle of the cursor
const CURSOR_OUTER = 0.65; // rad: no reaction beyond this

// "Make room": how far a receded card shrinks about its own centre
export const RECEDE_SCALE = 0.14;
export const SELECTED_SCALE = 0.04;

export interface GlassInputs {
  p: any; // Panel-space point (origin at card centre, x right, y up)
  size: any; // Card size (vec2)
  texNode: any; // Screenshot texture node
  imageAspect: any;
  viewTS: any; // Eye direction in card space (x right, y up, z toward eye)
  reflectDir: any; // Reflection direction in cubemap space
  env: GlassEnv;
}

export function glassSurface({ p, size, texNode, imageAspect, viewTS, reflectDir, env }: GlassInputs) {
  // Screenshot rectangle: "contain" fit inside the glass frame
  const avail = size.sub(FRAME * 2);
  const fitByWidth = imageAspect.greaterThan(avail.x.div(avail.y));
  const imgSize = vec2(
    fitByWidth.select(avail.x, avail.y.mul(imageAspect)),
    fitByWidth.select(avail.x.div(imageAspect), avail.y),
  );
  const half = imgSize.mul(0.5);

  // Refraction 1 — parallax: the image lies IMAGE_DEPTH behind the surface
  const facing = max(viewTS.z, 0.25);
  const imgP = p.sub(viewTS.xy.div(facing).mul(IMAGE_DEPTH));

  // Image mask (square, anti-aliased)
  const inside: any = half.sub(abs(imgP)); // > 0 inside on both axes
  const insideDist = min(inside.x, inside.y);
  const aa = max(fwidth(insideDist), 1e-4);
  const imageMask = smoothstep(aa.negate(), aa, insideDist);

  // Refraction 2 — dispersion: RGB split grows toward the image edge and
  // at grazing angles, like light through the edge of a prism
  const imgUv = imgP.div(imgSize).add(0.5);
  const edgeFactor = float(1.0).sub(smoothstep(0.0, 0.7, insideDist));
  const outward = normalize(imgP.div(imgSize).add(1e-5));
  const split = outward.mul(edgeFactor.mul(EDGE_DISPERSION)).add(viewTS.xy.mul(VIEW_DISPERSION));
  const image = vec3(
    texNode.sample(imgUv.add(split)).r,
    texNode.sample(imgUv).g,
    texNode.sample(imgUv.sub(split)).b,
  );

  // Refraction 3 — the frame: the image mirrored back across its own edge
  // and blurred (higher mip), as if bent through the side of the slab
  const clamped = clamp(imgP, half.negate(), half);
  const outside = imgP.sub(clamped);
  const outDist = outside.length();
  const mirrored = clamped.sub(outside.mul(0.85)).div(imgSize).add(0.5);
  const bleed = texNode.sample(mirrored).level(float(2.0).add(outDist.mul(6.0))).rgb;
  const glassBase = vec3(0.016, 0.022, 0.032);
  const frameColor = glassBase.add(
    bleed.mul(vec3(0.85, 0.92, 1.0)).mul(FRAME_BLEED).mul(float(1.0).sub(smoothstep(0.0, FRAME, outDist))),
  );

  let color: any = mix(frameColor, image, imageMask);

  // Inner lip: a faint bright line where the glass meets the screenshot
  const lip = float(1.0).sub(smoothstep(0.0, 0.05, outDist)).mul(float(1.0).sub(imageMask));
  color = color.add(vec3(0.6, 0.7, 0.8).mul(lip.mul(0.12)));

  // Reflection — environment + Fresnel, stronger on the frame
  const fresnel = pow(float(1.0).sub(clamp(viewTS.z, 0.0, 1.0)), 3.0);
  const reflection = env.node.sample(reflectDir).level(float(1.5)).rgb;
  const reflectAmount = mix(float(REFLECT_FRAME), float(REFLECT_IMAGE), imageMask)
    .add(fresnel.mul(REFLECT_FRESNEL))
    .mul(env.strength);
  color = color.add(reflection.mul(reflectAmount));

  // Bevel: thin bright edge on the slab's outer rim (white, not tinted)
  const edgeIn: any = size.mul(0.5).sub(abs(p));
  const edgeDist = min(edgeIn.x, edgeIn.y);
  const bevel = float(1.0).sub(smoothstep(0.0, BEVEL, edgeDist));
  color = color.add(vec3(0.85, 0.9, 1.0).mul(bevel.mul(mix(0.1, 0.22, fresnel))));

  return color;
}

// Eye direction in card space + reflection direction in cubemap space for a
// surface with the given world-space axes (x right, y up, z toward eye).
export function glassView(axisX: any, axisY: any, axisZ: any) {
  const eye = normalize(cameraPosition.sub(positionWorld));
  const viewTS = vec3(dot(eye, axisX), dot(eye, axisY), dot(eye, axisZ));
  const reflected = reflect(eye.negate(), axisZ);
  // The cubemap is captured in the sphere group's local frame
  const reflectDir = modelWorldMatrixInverse.mul(vec4(reflected, 0.0)).xyz;
  return { viewTS, reflectDir };
}

export function createSliceMaterial({
  id,
  tex,
  imageAspect,
  timeUniform,
  swarm,
  env,
  cursor,
  width,
  height,
  center,
}: SliceMaterialOptions): SliceMaterialResult {
  const hoverUvUniform = uniform(new THREE.Vector2(-10, -10)) as unknown as Vector2Uniform;
  const hoverUniform = uniform(0) as unknown as NumberUniform;
  const clickUvUniform = uniform(new THREE.Vector2(-10, -10)) as unknown as Vector2Uniform;
  const clickTimeUniform = uniform(-999) as unknown as NumberUniform;
  const selectedUniform = uniform(0) as unknown as NumberUniform;
  const recedeUniform = uniform(0) as unknown as NumberUniform;

  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  // Cells whose pixel is mid-wave are cut out (see opacityNode below)
  material.alphaTest = 0.5;

  const size = vec2(width, height);

  // Seen from inside the sphere the geometry's U runs right-to-left
  const toPanel = (rawUv: any) =>
    vec2(float(1.0).sub(rawUv.x), rawUv.y).sub(0.5).mul(size);

  const p = toPanel(uv()); // Panel-space position, origin at card centre

  // Card frame in world space. The sphere is centred on the world origin
  // and only ever rotates about Y, so the frame follows from the position.
  const outwardW = normalize(positionWorld);
  const rightW = normalize(vec3(outwardW.z.negate(), 0.0, outwardW.x));
  const upW = cross(rightW, outwardW);
  const { viewTS, reflectDir } = glassView(rightW, upW, outwardW.negate());

  let color: any = glassSurface({
    p, size, texNode: texture(tex), imageAspect, viewTS, reflectDir, env,
  });

  // ── Hover: slight lift + soft sheen that follows the cursor ───────
  const hoverP = toPanel(hoverUvUniform);
  const sheenDist = p.sub(hoverP).length();
  const sheen = exp(sheenDist.mul(sheenDist).mul(-0.035)).mul(hoverUniform);
  color = color.mul(float(1.0).add(hoverUniform.mul(0.06))).add(vec3(0.75, 0.82, 0.9).mul(sheen.mul(0.08)));

  // ── Click: one soft ring of light expanding from the click point ──
  const clickP = toPanel(clickUvUniform);
  const clickDist = p.sub(clickP).length();
  const sinceClick = timeUniform.sub(clickTimeUniform);
  const ringFade = smoothstep(1.1, 0.0, sinceClick).mul(smoothstep(0.0, 0.05, sinceClick));
  const ring = smoothstep(1.1, 0.0, abs(clickDist.sub(sinceClick.mul(16.0)))).mul(ringFade);
  color = color.add(vec3(0.7, 0.78, 0.88).mul(ring.mul(0.3)));

  // ── Cursor: the card nearest the cursor glows up a touch ──────────
  // (per-card value from uniforms + a constant, so it costs one dot product)
  const centerNode = vec3(center.x, center.y, center.z);
  const nearCursor = cursorProximity(centerNode, cursor, CURSOR_INNER, CURSOR_OUTER);
  color = color.mul(float(1.0).add(nearCursor.mul(CURSOR_GLOW)));

  // ── Make room: receded cards dim and lose colour ──────────────────
  const recedeLuma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(color, vec3(recedeLuma), recedeUniform.mul(0.6))
    .mul(float(1.0).sub(recedeUniform.mul(0.5)));

  // ── Pixel wave: cut out the cells whose pixel is in flight ────────
  const waving = float(1.0).sub(abs(swarm.cardId.sub(id)).greaterThan(0.5).select(1.0, 0.0));
  const hidden = inFlight(tileTau(cellFromPanel(p, size), swarm)).mul(waving);

  material.colorNode = color;
  material.opacityNode = float(1.0).sub(hidden);

  // ── Vertex stage ───────────────────────────────────────────────────
  // Scale about the card's own centre (shrink when receded, lift when
  // selected, swell toward the cursor)
  const scale = float(1.0)
    .sub(recedeUniform.mul(RECEDE_SCALE))
    .add(selectedUniform.mul(SELECTED_SCALE))
    .add(nearCursor.mul(CURSOR_SWELL));
  const scaled = centerNode.add(positionLocal.sub(centerNode).mul(scale));

  // Click ripple pushes the surface along the ring
  const ringV = smoothstep(1.4, 0.0, abs(clickDist.sub(sinceClick.mul(16.0)))).mul(ringFade);
  material.positionNode = scaled.add(normalLocal.mul(ringV.mul(-0.35)));

  return {
    material,
    hoverUvUniform,
    hoverUniform,
    clickUvUniform,
    clickTimeUniform,
    selectedUniform,
    recedeUniform,
  };
}
