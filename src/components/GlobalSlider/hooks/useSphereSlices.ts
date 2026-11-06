import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { uniform } from "three/tsl";
import type { NumberUniform, SphereSliceData } from "../types";
import { GLOBE_LAYOUT, RADIUS } from "../config";
import { createSliceMaterial, createGlassEnv, type GlassEnv } from "../utils/sliceMaterial";
import { createSwarmUniforms, type SwarmUniforms } from "../utils/swarm";
import { createCursorField, type CursorField } from "../utils/cursorField";
import { PROJECT_COUNT } from "../../../utils/panelData";

export interface SphereSlicesResult {
  slices: SphereSliceData[];
  // One clock uniform shared by every slice material
  timeUniform: NumberUniform;
  // Pixel-wave state shared by every card material
  swarm: SwarmUniforms;
  // Glass reflection environment shared by every card and pixel
  env: GlassEnv;
  // Where the cursor points on the sphere; cards and grid react to it
  cursor: CursorField;
  // Resolves once every slice texture has finished loading (or failed)
  texturesReady: Promise<void>;
}

export function useSphereSlices(): SphereSlicesResult {
  return useMemo(() => {
    let resolveReady!: () => void;
    const texturesReady = new Promise<void>((resolve) => { resolveReady = resolve; });

    const manager = new THREE.LoadingManager(resolveReady, undefined, () => {});
    const textureLoader = new THREE.TextureLoader(manager);
    const timeUniform = uniform(0) as unknown as NumberUniform;
    const swarm = createSwarmUniforms();
    const env = createGlassEnv();
    const cursor = createCursorField();

    // Only PROJECT_COUNT unique images are spread over 46 slices — share one texture per
    // image so each is decoded, uploaded and mipmapped once instead of 4-5 times.
    const textureCache = new Map<string, { tex: THREE.Texture; aspect: NumberUniform }>();
    const getTexture = (path: string) => {
      let entry = textureCache.get(path);
      if (!entry) {
        const aspect = uniform(1347 / 900) as unknown as NumberUniform;
        const tex = textureLoader.load(path, (loaded) => {
          const img = loaded.image as { width: number; height: number };
          if (img.width && img.height) aspect.value = img.width / img.height;
        });
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 16; // Keeps text crisp on the obliquely viewed cards
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        entry = { tex, aspect };
        textureCache.set(path, entry);
      }
      return entry;
    };

    const sliceArray: SphereSliceData[] = [];
    let idCounter = 0;
    const thetaSize = Math.PI * 0.1;

    GLOBE_LAYOUT.forEach((row) => {
      const thetaStart = row.thetaCenter - thetaSize / 2;
      const angleStep = (Math.PI * 2) / row.count;
      const phiLength = angleStep * 0.75;

      // Arc lengths of the card on the sphere surface
      const width = RADIUS * Math.sin(row.thetaCenter) * phiLength;
      const height = RADIUS * thetaSize;

      for (let i = 0; i < row.count; i++) {
        const phiStart = i * angleStep;
        const phiCenter = phiStart + phiLength / 2;
        const sinTheta = Math.sin(row.thetaCenter);

        // Same parameterisation as THREE.SphereGeometry
        const center = new THREE.Vector3(
          -RADIUS * Math.cos(phiCenter) * sinTheta,
          RADIUS * Math.cos(row.thetaCenter),
          RADIUS * Math.sin(phiCenter) * sinTheta,
        );

        // Same mapping as getPanelData(), so each card's image matches its info
        const imgIndex = (idCounter % PROJECT_COUNT) + 1;
        const { tex, aspect } = getTexture(`/assets/p${imgIndex}.png`);

        const materialData = createSliceMaterial({
          id: idCounter,
          tex,
          swarm,
          env,
          cursor,
          imageAspect: aspect,
          timeUniform,
          width,
          height,
          center,
        });

        sliceArray.push({
          id: idCounter++,
          geoArgs: [RADIUS, 64, 64, phiStart, phiLength, thetaStart, thetaSize],
          ...materialData,
          tex,
          imageAspect: aspect,
          phiCenter,
          thetaCenter: row.thetaCenter,
          width,
          height,
          pivot: new THREE.Group(),
          center,
          direction: center.clone().normalize(),
        });
      }
    });

    return { slices: sliceArray, timeUniform, swarm, env, cursor, texturesReady };
  }, []);
}
