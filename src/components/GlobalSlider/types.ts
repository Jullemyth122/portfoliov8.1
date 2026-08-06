import type * as THREE from "three/webgpu";
import type { UniformNode } from "three/webgpu";

export type Vector2Uniform = UniformNode<"vec2", THREE.Vector2>;
export type NumberUniform = UniformNode<"float", number>;

export interface ShowcaseGridProps {
  onZoomChange?: (zoomed: boolean) => void;
  onProgressChange?: (progress: number) => void;
  activePlane: number | null;
  setActivePlane: (id: number | null) => void;
  navAction?: "prev" | "next" | "reset" | null;
  clearNavAction?: () => void;
  isZoomed: boolean | null;
}

export interface GlobeRowLayout {
  count: number;
  thetaCenter: number;
}

export interface SphereSliceData {
  id: number;
  geoArgs: [number, number, number, number, number, number, number];
  material: THREE.MeshStandardNodeMaterial;
  hoverUvUniform: Vector2Uniform;
  clickUvUniform: Vector2Uniform;
  clickTimeUniform: NumberUniform;
  timeUniform: NumberUniform;
  isZoomedUniform: NumberUniform;
  phiCenter: number;
  thetaCenter: number;
}
