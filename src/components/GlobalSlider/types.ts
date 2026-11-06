import type * as THREE from "three/webgpu";
import type { UniformNode } from "three/webgpu";

export type Vector2Uniform = UniformNode<"vec2", THREE.Vector2>;
export type NumberUniform = UniformNode<"float", number>;

export interface ShowcaseGridProps {
  onZoomChange?: (zoomed: boolean) => void;
  onProgressChange?: (progress: number) => void;
  activePlane: number | null;
  setActivePlane: (id: number | null) => void;
  // First click focuses a card (neighbours make room), second click opens it
  focusedPlane: number | null;
  setFocusedPlane: (id: number | null) => void;
  navAction?: "prev" | "next" | "reset" | null;
  clearNavAction?: () => void;
  isZoomed: boolean | null;
  // Fired when the loader starts dissolving into the scene
  onRevealStart?: () => void;
  // Fired when the camera intro has finished and input is enabled
  onIntroComplete?: () => void;
  // Fired with the hovered slice id (or null) for the cursor label
  onHoverChange?: (id: number | null) => void;
}

export interface GlobeRowLayout {
  count: number;
  thetaCenter: number;
}

export interface SphereSliceData {
  id: number;
  geoArgs: [number, number, number, number, number, number, number];
  material: THREE.MeshBasicNodeMaterial;
  hoverUvUniform: Vector2Uniform;
  hoverUniform: NumberUniform;
  clickUvUniform: Vector2Uniform;
  clickTimeUniform: NumberUniform;
  selectedUniform: NumberUniform;
  recedeUniform: NumberUniform; // 0..1 pushed back / dimmed while another card is focused
  tex: THREE.Texture; // Screenshot (shared between slices using the same image)
  imageAspect: NumberUniform;
  // Parent of the mesh, rotated about the sphere centre to slide the card
  // along the surface ("make room") without breaking hit-testing
  pivot: THREE.Group;
  center: THREE.Vector3; // Card centre in sphere-local space
  direction: THREE.Vector3; // Normalised center
  phiCenter: number;
  thetaCenter: number;
  // Panel size in world units, used to frame the camera when zoomed
  width: number;
  height: number;
}
