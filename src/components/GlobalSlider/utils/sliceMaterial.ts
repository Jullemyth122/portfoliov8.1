// sliceMaterial.ts

import * as THREE from "three/webgpu";
import {
  uniform,
  uv,
  texture,
  float,
  vec2,
  vec3,
  smoothstep,
  sin,
  mix,
  positionLocal,
  normalLocal,
  distance,
  dot,
  abs,
  floor,
  fract,
} from "three/tsl";
import type { Vector2Uniform, NumberUniform } from "../types";

export interface SliceMaterialResult {
  material: THREE.MeshStandardNodeMaterial;
  hoverUvUniform: Vector2Uniform;
  clickUvUniform: Vector2Uniform;
  clickTimeUniform: NumberUniform;
  timeUniform: NumberUniform;
  isZoomedUniform: NumberUniform;
}

export function createSliceMaterial(
  textureLoader: THREE.TextureLoader,
  texturePath: string,
  aspect: any,
): SliceMaterialResult {
  const tex = textureLoader.load(texturePath);
  tex.colorSpace = THREE.SRGBColorSpace;

  const hoverUvUniform = uniform(
    new THREE.Vector2(-10.0, -10.0),
  ) as unknown as Vector2Uniform;
  const clickUvUniform = uniform(
    new THREE.Vector2(-10.0, -10.0),
  ) as unknown as Vector2Uniform;
  const clickTimeUniform = uniform(-999.0) as unknown as NumberUniform;
  const timeUniform = uniform(0.0) as unknown as NumberUniform;
  const isZoomedUniform = uniform(0.0) as unknown as NumberUniform;

  // Switch to MeshStandardNodeMaterial to enable real lighting calculations
  const material = new THREE.MeshStandardNodeMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    roughness: 1.0,
    metalness: 0.2,
  });

  const rawUv = uv();
  const vUv = vec2(float(1.0).sub(rawUv.x as any), rawUv.y as any);

  // Density of the pixel grid
  const densityY = float(70.0);
  // Explicitly typed as same kind as densityY (float node).
  // Without this, TS picks a vec3 overload for .mul(any) and
  // breaks vec2() + floor().div() call sites below.
  const densityX = densityY.mul(aspect) as unknown as typeof densityY;

  // Pixelated UV calculation
  const pixelUv = vec2(
    (floor((vUv.x as any).mul(densityX)) as any).div(densityX),
    (floor((vUv.y as any).mul(densityY)) as any).div(densityY),
  );

  // Dynamically blend from pixelated UV to pristine smooth UV on zoom
  const activeUv = mix(pixelUv, vUv, isZoomedUniform);

  const randomNoise = fract(
    sin(dot(activeUv, vec2(12.9898, 78.233))).mul(43758.5453),
  );
  const correctedPixelUv = vec2(
    (activeUv.x as any).mul(aspect),
    activeUv.y as any,
  );

  // Cast scalars as any: TS still thinks densityX is vec3 at the vec2() call
  // site despite the explicit type above, due to .mul(any) inference leakage.
  const fractUv = vUv.mul(vec2(densityX as any, densityY as any)).fract();
  const distFromCenter = fractUv.sub(0.5).abs();

  const gapSize = float(0.1).mul(float(1.0).sub(isZoomedUniform));
  const threshold = float(0.5).sub(gapSize);

  const imageNode = texture(tex, activeUv);
  const edgeSmooth = float(0.01);

  const maskX = smoothstep(
    threshold,
    threshold.sub(edgeSmooth),
    distFromCenter.x,
  );
  const maskY = smoothstep(
    threshold,
    threshold.sub(edgeSmooth),
    distFromCenter.y,
  );
  const pixelGridMask = maskX.mul(maskY);

  // Chromatic aberration
  const rUv = activeUv.add(vec2(float(0.002), float(0.0)));
  const bUv = activeUv.sub(vec2(float(0.002), float(0.0)));
  const chromaNode = vec3(
    texture(tex, rUv).r,
    imageNode.g,
    texture(tex, bUv).b,
  );

  const correctedClickUv = vec2(
    (clickUvUniform.x as any).mul(aspect),
    clickUvUniform.y as any,
  );
  const distToClick = distance(correctedPixelUv, correctedClickUv);
  const timeSinceClick = timeUniform.sub(clickTimeUniform);
  const waveAlpha = smoothstep(float(2.5), float(0.0), timeSinceClick);
  const periodicGlitchMix = randomNoise.mul(0.15).mul(waveAlpha);
  const waveRadius = timeSinceClick.mul(float(1.0));
  const ringDist = abs(distToClick.sub(waveRadius));
  const waveMask = smoothstep(float(0.25), float(0.0), ringDist);
  const pixelRipple = sin(
    distToClick.mul(float(10.0)).sub(timeUniform.mul(float(15.0))),
  );
  const normalizedRipple = pixelRipple.add(float(1.0)).mul(float(0.5));
  const finalWaveStrength = waveMask.mul(normalizedRipple).mul(waveAlpha);
  const normalDisplacement = finalWaveStrength.mul(float(-3.0));

  const rColor = randomNoise.mul(0.3);
  const gColor = float(0.4).add(randomNoise.mul(0.2));
  const bColor = float(1.0);
  const glowIntensity = float(1.2);
  const blueGlitchColor = vec3(rColor, gColor, bColor).mul(glowIntensity);
  const baseColor = mix(imageNode.rgb, chromaNode, finalWaveStrength);
  const neonGlitchMixin = mix(baseColor, blueGlitchColor, periodicGlitchMix);
  const finalColor = mix(
    neonGlitchMixin,
    blueGlitchColor,
    normalizedRipple.mul(waveAlpha),
  );

  const gapColor = finalColor.mul(0.85);

  // Set colorNode as the base color/map node for standard shading
  material.colorNode = mix(gapColor, finalColor, pixelGridMask);
  material.positionNode = positionLocal.add(
    normalLocal.mul(normalDisplacement),
  );

  return {
    material,
    hoverUvUniform,
    clickUvUniform,
    clickTimeUniform,
    timeUniform,
    isZoomedUniform,
  };
}
