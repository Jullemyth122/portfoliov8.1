import { useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  uniform,
  texture,
  instanceIndex,
  positionGeometry,
  uv,
  varying,
  float,
  vec2,
  vec3,
  vec4,
  floor,
  sin,
  cos,
  cross,
  normalize,
  smoothstep,
  mix,
  modelWorldMatrix,
} from "three/tsl";
import { RADIUS } from "../config";
import type { SphereSliceData } from "../types";
import { glassSurface, glassView, type GlassEnv } from "../utils/sliceMaterial";
import {
  SWARM_COLS,
  SWARM_ROWS,
  SWARM_COUNT,
  hash2,
  tileTau,
  cellUvOf,
  type SwarmUniforms,
} from "../utils/swarm";

// Pixel wave: the card's pixels lift off along a travelling wave and ride a
// sine (open) or cosine (close) path out toward the camera and back home.
//
// Each pixel is a small square of the same glass as its parent card (same
// refraction, same reflections), oriented by its own tumble so reflections
// flash as it turns. One instanced draw; all motion happens in the vertex
// shader from the instance index, so the CPU does nothing per pixel.

const RISE_MIN = 6.0;      // How far pixels fly toward the camera…
const RISE_MAX = 18.0;     // …randomised per pixel
const SWAY = 2.6;          // Sideways amplitude of the wave path
const SWAY_CYCLES = 1.5;   // Wave cycles along each pixel's path
const TUMBLE = 1.6;        // Max pixel tilt (radians) at the crest
const CREST_SCALE = 0.82;  // Pixels shrink a little at the crest → visible grid gaps

export function usePixelSwarm(swarm: SwarmUniforms, env: GlassEnv) {
  return useMemo(() => {
    const placeholder = new THREE.Texture();

    // Per-card parameters, filled in by configure()
    const u = {
      tex: texture(placeholder),
      imageAspect: uniform(1.5),
      size: uniform(new THREE.Vector2(1, 1)),
      center: uniform(new THREE.Vector3()),
      frameB: uniform(new THREE.Vector3(0, 1, 0)),
      frameN: uniform(new THREE.Vector3(0, 0, 1)),
      phiStart: uniform(0),
      phiLength: uniform(1),
      thetaStart: uniform(0),
      thetaLength: uniform(1),
      homeScale: uniform(1),
    };

    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const size = u.size as any;
    const grid = vec2(SWARM_COLS, SWARM_ROWS);
    const isCos = swarm.mode; // 0 sine (open), 1 cosine (close)

    // ── Which pixel is this? ───────────────────────────────────────────
    const index = float(instanceIndex);
    const cell = vec2(index.mod(SWARM_COLS), floor(index.div(SWARM_COLS)));
    const tau = tileTau(cell, swarm);
    const r1 = hash2(cell.add(3.7));
    const r2 = hash2(cell.add(31.7));
    const r3 = hash2(cell.add(71.3));

    // ── Home: the pixel's exact spot on the curved card ───────────────
    const cellUv = cellUvOf(cell); // 0..1, x right, y up
    const homeP = cellUv.sub(0.5).mul(size); // Panel space
    const phi = u.phiStart.add(float(1.0).sub(cellUv.x).mul(u.phiLength));
    const theta = u.thetaStart.add(float(1.0).sub(cellUv.y).mul(u.thetaLength));
    const onSphere = vec3(
      cos(phi).negate().mul(sin(theta)),
      cos(theta),
      sin(phi).mul(sin(theta)),
    ).mul(RADIUS);
    // Match the card's own selected-scale about its centre
    const home = u.center.add(onSphere.sub(u.center).mul(u.homeScale));

    const outward = normalize(onSphere);
    const homeRight = normalize(vec3(outward.z.negate(), 0.0, outward.x));
    const homeUp = cross(homeRight, outward);
    const homeIn = outward.negate();

    // ── Wave envelope: 0 at both ends of the flight, 1 at the crest ───
    //    open  → sin(πτ)            (sharp take-off, sine arc)
    //    close → ½ − ½·cos(2πτ)     (soft take-off, cosine bell)
    const PI = Math.PI;
    const sineEnv = sin(tau.mul(PI));
    const cosEnv = float(0.5).sub(cos(tau.mul(PI * 2)).mul(0.5));
    const crest = mix(sineEnv, cosEnv, isCos);

    // Path: rise toward the camera + sideways sway riding a sine / cosine
    const rise = crest.mul(mix(RISE_MIN, RISE_MAX, r1));
    const swayPhase = tau.mul(SWAY_CYCLES).add(cellUv.x).mul(PI * 2);
    const sway = crest.mul(SWAY).mul(mix(sin(swayPhase), cos(swayPhase), isCos));
    const flight = u.frameN.mul(rise).add(u.frameB.mul(sway));

    // ── Pixel quad: square, tilted by its own tumble ──────────────────
    const visible = smoothstep(0.0, 0.004, tau).mul(smoothstep(1.0, 0.996, tau));
    const pixelSize = size.div(grid).mul(u.homeScale);
    const q = positionGeometry.xy.mul(pixelSize).mul(visible).mul(mix(1.0, CREST_SCALE, crest));

    const a1 = crest.mul(r2.sub(0.5)).mul(TUMBLE * 2);
    const a2 = crest.mul(r3.sub(0.5)).mul(TUMBLE * 2);
    const c1 = cos(a1);
    const s1 = sin(a1);
    const c2 = cos(a2);
    const s2 = sin(a2);
    // Pixel axes after tilting about its up axis (a1) then its right axis
    // (a2), expressed in the home frame (right, up, toward-eye)
    const axisX = homeRight.mul(c1).sub(homeIn.mul(s1));
    const tiltedZ = homeRight.mul(s1).add(homeIn.mul(c1));
    const axisY = homeUp.mul(c2).sub(tiltedZ.mul(s2));
    const axisZ = homeUp.mul(s2).add(tiltedZ.mul(c2));

    material.positionNode = home
      .add(homeIn.mul(0.015)) // Sit just in front of the card when landing
      .add(flight)
      .add(axisX.mul(q.x))
      .add(axisY.mul(q.y));

    // ── Fragment: the pixel's piece of the glass card ─────────────────
    const homeV: any = varying(homeP);
    const crestV: any = varying(crest);
    const toWorld = (v: any) => normalize(modelWorldMatrix.mul(vec4(varying(v) as any, 0.0)).xyz);
    const { viewTS, reflectDir } = glassView(toWorld(axisX), toWorld(axisY), toWorld(axisZ));

    const cardP = homeV.add(uv().sub(0.5).mul(size.div(grid)));
    const glass = glassSurface({
      p: cardP,
      size,
      texNode: u.tex,
      imageAspect: u.imageAspect,
      viewTS,
      reflectDir,
      env,
    });

    // Slightly brighter at the crest, as if catching more light near the lens
    material.colorNode = glass.mul(float(1.0).add(crestV.mul(0.25)));

    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, SWARM_COUNT);
    mesh.frustumCulled = false;
    // Visible (with every pixel at zero size) during the loader warm-up so
    // its shader compiles behind the loader instead of hitching on first
    // use. ShowcaseGrid hides it once the intro finishes.
    mesh.visible = true;
    // Purely visual — never hit-test the instances
    mesh.raycast = () => {};

    const _n = new THREE.Vector3();
    const _right = new THREE.Vector3();

    // Point the wave at a card before playing it
    const configure = (slice: SphereSliceData, homeScale: number) => {
      const [, , , phiStart, phiLength, thetaStart, thetaLength] = slice.geoArgs;
      u.tex.value = slice.tex;
      u.imageAspect.value = slice.imageAspect.value;
      u.size.value.set(slice.width, slice.height);
      u.center.value.copy(slice.center);
      u.phiStart.value = phiStart;
      u.phiLength.value = phiLength;
      u.thetaStart.value = thetaStart;
      u.thetaLength.value = thetaLength;
      u.homeScale.value = homeScale;

      // Card frame at its centre: up along the card, N toward the camera
      _n.copy(slice.center).normalize();
      _right.set(-_n.z, 0, _n.x).normalize();
      u.frameB.value.crossVectors(_right, _n);
      u.frameN.value.copy(_n).negate();
    };

    return { mesh, configure };
  }, [swarm, env]);
}
