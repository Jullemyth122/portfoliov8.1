import { useMemo } from "react";
import * as THREE from "three/webgpu";
import {
  pass,
  mrt,
  output,
  uniform,
  float,
  reinhardToneMapping,
} from "three/tsl";
// import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { afterImage } from "three/addons/tsl/display/AfterImageNode.js";
import { dof } from "three/examples/jsm/tsl/display/DepthOfFieldNode.js";

export function usePostProcessing(
  scene: THREE.Scene,
  camera: THREE.Camera,
  gl: THREE.WebGPURenderer | any,
) {
  // Reactive TSL Uniforms for Depth of Field
  const focusDistance = useMemo(() => uniform(50.0), []); // Match overview target distance (~50 units)
  const focalLength = useMemo(() => uniform(50.0), []); // Realistic camera focal length
  const bokehScale = useMemo(() => uniform(3.0), []); // Subtle, soft bokeh blur

  const pipeline = useMemo(() => {
    const scenePass = pass(scene, camera);
    scenePass.setMRT(mrt({ output }));

    // 1. Extract Color and View-Z (Depth) Nodes
    const colorNode = scenePass.getTextureNode("output");
    const viewZNode = scenePass.getViewZNode();

    // 2. Apply Depth of Field Node
    const dofNode = dof(
      colorNode,
      viewZNode,
      focusDistance,
      focalLength,
      bokehScale,
    );

    // 3. Chain AfterImage (Trail) onto DoF Output
    const trailNode = afterImage(dofNode, float(0.75));

    // 4. Subtle Bloom for Specular Highlights
    // const bloomNode = bloom(
    //   trailNode as any,
    //   float(0.12) as any,
    //   float(0.8) as any,
    //   float(0.9) as any,
    // );

    const finalOutput = trailNode as any;
    // .add(bloomNode);

    const pp = new THREE.RenderPipeline(gl);
    pp.outputNode = reinhardToneMapping(finalOutput, float(0.95));

    return pp;
  }, [scene, camera, gl, focusDistance, focalLength, bokehScale]);

  return { pipeline, focusDistance, focalLength, bokehScale };
}
