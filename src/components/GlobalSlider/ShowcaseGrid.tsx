import {
    useRef, useEffect,
    // useState 
} from 'react';
import { useFrame, useThree } from '@react-three/fiber';
// import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three/webgpu';
import type { ShowcaseGridProps } from './types';
import { useSphereSlices } from './hooks/useSphereSlices';
import { useVirtualScroll } from './hooks/useVirtualScroll';
import { usePostProcessing } from './hooks/usePostProcessing';
import { SphereSlice } from './SphereSlice';

const ShowcaseGrid = ({
    isZoomed,
    onZoomChange,
    onProgressChange,
    activePlane,
    setActivePlane,
    navAction,
    clearNavAction,

}: ShowcaseGridProps) => {
    const groupRef = useRef<THREE.Group>(null);
    const spotlightRef = useRef<THREE.SpotLight>(null!);
    const spotlightTargetRef = useRef<THREE.Object3D>(null!);

    const { camera, gl, scene } = useThree();

    const clockTimeRef = useRef(0);

    const cameraDirRef = useRef(new THREE.Vector3());

    useEffect(() => {
        if (camera instanceof THREE.PerspectiveCamera) {
            camera.fov = 100;
            camera.updateProjectionMatrix();
        }
    }, [camera]);

    useEffect(() => {
        if (spotlightRef.current && spotlightTargetRef.current) {
            spotlightRef.current.target = spotlightTargetRef.current;
        }
    }, []);

    const slices = useSphereSlices();
    const { targetProgress, currentProgress } = useVirtualScroll({ activePlane, navAction, clearNavAction });

    // Extract pipeline and reactive DoF uniforms
    const { pipeline, focusDistance } = usePostProcessing(scene, camera, gl);

    useFrame((state, delta) => {
        clockTimeRef.current = state.clock.getElapsedTime();

        // 1. Dynamic Focus Distance Calculation
        // When zoomed into activePlane, bring focal distance close (~40.0).
        // Keep a gentle lerp speed (delta * 3) so DoF transitions smoothly
        // without creating harsh frame-to-frame jumps that cause visual artifacts.
        let targetFocus = 50.0;

        if (activePlane !== null) {
            targetFocus = 40.0; // Distance to zoomed-in card
        }

        focusDistance.value = THREE.MathUtils.lerp(
            focusDistance.value,
            targetFocus,
            delta * 3  // Slow, smooth transition — prevents DoF-jump flickering
        );

        // 1b. Drive spotlight intensity/angle imperatively (avoids React re-render
        //     changing light properties mid-frame which caused flicker).
        if (spotlightRef.current) {
            // Bug fix: isZoomed is a boolean, NOT null. isZoomed !== null is always
            // true. Use isZoomed === true to correctly check zoomed state.
            const zoomed = isZoomed === true;
            spotlightRef.current.intensity = THREE.MathUtils.lerp(
                spotlightRef.current.intensity,
                zoomed ? 180 : 250,
                delta * 4
            );
            spotlightRef.current.angle = THREE.MathUtils.lerp(
                spotlightRef.current.angle,
                zoomed ? Math.PI / 2.5 : Math.PI / 3.5,
                delta * 4
            );
        }

        // 2. Spotlight Tracking
        if (spotlightRef.current && spotlightTargetRef.current) {
            spotlightRef.current.target = spotlightTargetRef.current;
            spotlightRef.current.position.copy(camera.position);

            camera.getWorldDirection(cameraDirRef.current);
            const targetDistance = 50;

            spotlightTargetRef.current.position
                .copy(camera.position)
                .addScaledVector(cameraDirRef.current, targetDistance);

            spotlightTargetRef.current.updateMatrixWorld();
        }

        // 3. Virtual Scroll Rotation Lerp
        currentProgress.current = THREE.MathUtils.lerp(
            currentProgress.current,
            targetProgress.current,
            delta * 5
        );

        onProgressChange?.(currentProgress.current);

        if (groupRef.current) {
            groupRef.current.rotation.y = currentProgress.current * Math.PI * 4;
        }

        slices.forEach((slice) => {
            slice.timeUniform.value = clockTimeRef.current;
        });

        // 4. Render Post-Processing Pipeline
        pipeline.render();
    }, 1);

    return (
        <>
            <primitive object={new THREE.Object3D()} ref={spotlightTargetRef} />

            {/* intensity & angle are driven imperatively in useFrame to avoid
                React re-renders changing light values mid-frame (flicker source). */}
            <spotLight
                ref={spotlightRef}
                intensity={250}
                angle={Math.PI / 3.5}
                penumbra={0.8}
                decay={1}
                distance={350}
            />

            <ambientLight intensity={0.3} />

            <group position={[0, 0, 0]}>
                <group ref={groupRef}>
                    {slices.map((slice) => (
                        <SphereSlice
                            key={slice.id}
                            slice={slice}
                            activePlane={activePlane}
                            setActivePlane={setActivePlane}
                            clockTime={clockTimeRef.current}
                            camera={camera}
                            groupRef={groupRef}
                            onZoomChange={onZoomChange}
                        />
                    ))}
                </group>
            </group>
        </>
    );
};

export default ShowcaseGrid;