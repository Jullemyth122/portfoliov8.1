import React, { useEffect, useMemo } from 'react';
import { useThree, useLoader, useFrame } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import {
    vec3, vec4, uniform, texture, uv,
    dot, mix, step, pow, sub, mul
} from 'three/tsl';
import { gsap } from 'gsap';

interface Overlay {
    capturedCanvas: HTMLCanvasElement | null;
    startPeel: boolean;
    onComplete?: () => void;
}

export const Overlay: React.FC<Overlay> = ({
    capturedCanvas,
    startPeel,
    onComplete
}) => {
    const { viewport } = useThree();

    // 1. Load the swirl transition texture
    // const transitionTexture = useLoader(THREE.TextureLoader, './texture/voronoi.jpg');
    const transitionTexture = useLoader(THREE.TextureLoader, './texture/swirl.jpg');
    // const transitionTexture = useLoader(THREE.TextureLoader, './texture/water.png');
    // const transitionTexture = useLoader(THREE.TextureLoader, './texture/tiles.png');

    // 2. Uniform to control reveal progress (0 to 1)
    const progressUniform = useMemo(() => uniform(0), []);

    // 3. Canvas texture for the 2D loader context
    const canvasTexture = useMemo(() => {
        const dummyCanvas = document.createElement('canvas');
        dummyCanvas.width = 1;
        dummyCanvas.height = 1;
        const tex = new THREE.CanvasTexture(dummyCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        return tex;
    }, []);

    useEffect(() => {
        if (capturedCanvas) {
            canvasTexture.image = capturedCanvas;
            canvasTexture.needsUpdate = true;
        }
    }, [capturedCanvas, canvasTexture]);

    // Update 2D Canvas texture frame-by-frame while loading UI is actively drawing
    useFrame(() => {
        if (!startPeel && canvasTexture.image) {
            canvasTexture.needsUpdate = true;
        }
    });

    // 4. Custom Material combining live loader + swirl wipe-out transition
    const customMaterial = useMemo(() => {
        const mat = new THREE.MeshBasicNodeMaterial({
            transparent: true,
            side: THREE.DoubleSide,
            depthWrite: false,
        });

        const vUv = uv();

        // Sample live captured canvas & transition swirl texture
        const inputColor = texture(canvasTexture, vUv);
        const transColor = texture(transitionTexture, vUv);

        // Optional grayscale/blue color shift as progress grows
        const g = dot(inputColor.rgb, vec3(0.2, 0.2, 0.9));
        const greyScaledColor = vec3(g, g, g);
        const tintedGrey = mix(greyScaledColor, vec3(0.0, 0.0, 0.9), pow(progressUniform, 2.0));

        // Remap transColor.r from [0, 1] to [0.01, 1.0]
        const threshold = transColor.r.mul(0.99).add(0.01);

        // Step mask driven by adjusted threshold
        const mixer = step(threshold, progressUniform);

        // Transition color from original captured canvas to tinted gray as swirl passes over
        const activeColor = mix(inputColor.rgb, tintedGrey, pow(progressUniform, 10.0));

        // Diminish Alpha: 1.0 (fully visible) -> 0.0 (transparent) as swirl threshold is passed
        const finalAlpha = mul(inputColor.a, sub(1.0, mixer));

        mat.colorNode = vec4(activeColor, finalAlpha);

        return mat;
    }, [canvasTexture, transitionTexture, progressUniform]);

    // 5. Trigger transition animation with GSAP when startPeel is true
    useEffect(() => {
        if (!startPeel) return;

        const tl = gsap.to(progressUniform, {
            value: 1,
            duration: 2.5,
            ease: 'power2.inOut',
            onComplete: () => {
                if (onComplete) onComplete();
            }
        });

        return () => { tl.kill(); };
    }, [startPeel, progressUniform, onComplete]);

    return (
        <mesh visible={!!capturedCanvas}>
            <planeGeometry args={[viewport.width, viewport.height]} />
            <primitive object={customMaterial} attach="material" />
        </mesh>
    );
};