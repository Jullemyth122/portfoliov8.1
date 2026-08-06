import { useMemo } from "react";
import * as THREE from "three/webgpu";
import { float } from "three/tsl";
import type { SphereSliceData } from "../types";
import { GLOBE_LAYOUT, RADIUS } from "../config";
import { createSliceMaterial } from "../utils/sliceMaterial";

export function useSphereSlices(): SphereSliceData[] {
  return useMemo(() => {
    const textureLoader = new THREE.TextureLoader();
    const sliceArray: SphereSliceData[] = [];
    let idCounter = 0;
    const thetaSize = Math.PI * 0.1;

    GLOBE_LAYOUT.forEach((row) => {
      const thetaStart = row.thetaCenter - thetaSize / 2;
      const angleStep = (Math.PI * 2) / row.count;
      const phiLength = angleStep * 0.75;
      const aspect = float(phiLength / thetaSize);

      for (let i = 0; i < row.count; i++) {
        const phiStart = i * angleStep;
        const horizontalAngle = phiStart + phiLength / 2;
        const verticalAngle = row.thetaCenter;
        const imgIndex = (idCounter % 10) + 1;
        const texturePath = `/assets/p${imgIndex}.png`;

        const materialData = createSliceMaterial(
          textureLoader,
          texturePath,
          aspect as any,
        );

        sliceArray.push({
          id: idCounter++,
          geoArgs: [RADIUS, 64, 64, phiStart, phiLength, thetaStart, thetaSize],
          ...materialData,
          phiCenter: horizontalAngle,
          thetaCenter: verticalAngle,
        });
      }
    });

    return sliceArray;
  }, []);
}
