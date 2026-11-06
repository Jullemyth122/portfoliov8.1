import { useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  pass,
  uniform,
  Fn,
  If,
  float,
  vec2,
  vec3,
  vec4,
  dot,
  screenUV,
  screenSize,
  smoothstep,
  mix,
} from "three/tsl";
import { gaussianBlur } from "three/addons/tsl/display/GaussianBlurNode.js";

// "Light lens": a soft light cone that the camera carries. Inside the cone
// cards are sharp and fully lit; outside they fall off into blur and shadow.
//
// Every card sits at the same distance from the camera (we're at the centre
// of a sphere), so depth-based DoF can't tell the lit card from the rest —
// which is why the old setup had to fight it and produced the dark ring and
// grain. Focus here is driven by the same mask as the light instead, so
// "sharp" and "lit" can never disagree. It also costs a fraction of the DoF:
// two separable blurs at half and quarter resolution.

export interface LensUniforms {
  center: THREE.UniformNode<"vec2", THREE.Vector2>; // Light centre, screen UV
  radius: THREE.UniformNode<"float", number>; // Fully lit radius (screen heights)
  softness: THREE.UniformNode<"float", number>; // Falloff width (screen heights)
  ambient: THREE.UniformNode<"float", number>; // Brightness outside the light
  drawerOpen: THREE.UniformNode<"float", number>; // 0..1 info drawer visibility
  drawerEdge: THREE.UniformNode<"float", number>; // Drawer's left edge, screen UV x
  warp: THREE.UniformNode<"float", number>; // 0..1 speed warp, driven by camera velocity
}


// Speed warp: radial zoom streaks toward the light centre plus a slight
// colour split, scaled by how fast the camera is moving. At rest warp = 0
// and the branch is skipped entirely, so text is never smeared.
const WARP_SAMPLES = 12;
const WARP_LENGTH = 0.16; // Streak length as a fraction of distance to centre
const WARP_SPLIT = 0.014; // Chromatic split strength

export function usePostProcessing(
  scene: THREE.Scene,
  camera: THREE.Camera,
  gl: THREE.WebGPURenderer | any,
  // Optional last stage (used for the loader reveal)
  finalize?: (color: any) => any,
) {
  const lens = useMemo<LensUniforms>(
    () => ({
      center: uniform(new THREE.Vector2(0.5, 0.5)) as any,
      radius: uniform(0.26) as any,
      softness: uniform(0.42) as any,
      ambient: uniform(0.22) as any,
      drawerOpen: uniform(0) as any,
      drawerEdge: uniform(1) as any,
      warp: uniform(0) as any,
    }),
    [],
  );

  const pipeline = useMemo(() => {
    const scenePass = pass(scene, camera);
    const sharp = scenePass.getTextureNode("output");

    const warped = Fn(() => {
      const result = sharp.rgb.toVar();

      // Uniform condition → coherent branch, effectively free when idle
      If(lens.warp.greaterThan(0.001), () => {
        const dir = screenUV.sub(lens.center);
        const streak = vec3(0.0).toVar();

        for (let i = 0; i < WARP_SAMPLES; i++) {
          const t = i / (WARP_SAMPLES - 1);
          const scale = float(1.0).sub(lens.warp.mul(WARP_LENGTH * t));
          streak.addAssign(sharp.sample(lens.center.add(dir.mul(scale))).level(float(0)).rgb);
        }
        streak.divAssign(WARP_SAMPLES);

        const split = lens.warp.mul(WARP_SPLIT);
        const red = sharp.sample(lens.center.add(dir.mul(float(1.0).add(split)))).level(float(0)).r;
        const blue = sharp.sample(lens.center.add(dir.mul(float(1.0).sub(split)))).level(float(0)).b;
        const fringed = vec3(streak.x.add(red).mul(0.5), streak.y, streak.z.add(blue).mul(0.5));

        // The target stays crisp; streaks grow toward the screen edges
        const edge = smoothstep(0.04, 0.42, dir.mul(vec2(screenSize.x.div(screenSize.y), 1.0)).length());
        result.assign(mix(result, fringed, edge.mul(smoothstep(0.0, 0.25, lens.warp))));
      });

      return result;
    })();

    // Two blur levels: a gentle near-focus falloff and a deep background blur
    const soft = gaussianBlur(sharp, null, 4, { resolutionScale: 0.5 });
    const heavy = gaussianBlur(soft, null, 6, { resolutionScale: 0.25 });

    // ── Light mask (aspect-correct circle around the light centre) ─────
    const aspect = screenSize.x.div(screenSize.y);
    const offset = screenUV.sub(lens.center).mul(vec2(aspect, 1.0));
    const dist = offset.length();
    const lit = float(1.0).sub(smoothstep(lens.radius, lens.radius.add(lens.softness), dist));
    const blurAmount = float(1.0).sub(lit);

    // ── Focus follows the light ────────────────────────────────────────
    let color: any = mix(warped, soft.rgb, smoothstep(0.0, 0.45, blurAmount));
    color = mix(color, heavy.rgb, smoothstep(0.4, 1.0, blurAmount));

    // ── Light falloff: dimmer, cooler and less saturated in the dark ──
    const luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(luma), color, mix(float(0.45), float(1.0), lit));
    const shadowTint = vec3(0.78, 0.88, 1.08);
    color = color.mul(mix(shadowTint.mul(lens.ambient), vec3(1.0), lit));

    // Faint airy haze inside the cone, like light catching dust
    const haze = float(1.0).sub(smoothstep(0.0, lens.radius.add(lens.softness).mul(1.3), dist));
    color = color.add(vec3(0.03, 0.05, 0.08).mul(haze.mul(haze)).mul(0.35));

    // ── Info drawer: frosted glass rendered here instead of with CSS
    //    backdrop-filter, which re-blurred the canvas on the CPU/compositor
    //    every frame and made clicking a panel stutter.
    const drawer = smoothstep(lens.drawerEdge.sub(0.0015), lens.drawerEdge.add(0.0015), screenUV.x).mul(lens.drawerOpen);
    const frosted = heavy.rgb.mul(0.32).add(vec3(0.006, 0.01, 0.016));
    color = mix(color, frosted, drawer);

    const pp = new THREE.RenderPipeline(gl);
    const out = vec4(color, 1.0);
    pp.outputNode = finalize ? finalize(out.rgb) : out;

    return pp;
  }, [scene, camera, gl, lens, finalize]);

  return { pipeline, lens };
}
