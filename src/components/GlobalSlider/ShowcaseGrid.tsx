import {
    useRef, useEffect,
    // useState 
} from 'react';
import { useFrame, useThree } from '@react-three/fiber';
// import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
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

    // Intro spin offset — decays from ~9.4 rad → 0 during the intro animation.
    // Lives as a ref so useFrame can read it every tick with zero overhead.
    const introSpinRef = useRef(Math.PI * 3);

    // ── Intro: ONE tween proxy drives ALL values simultaneously so
    //    position, quaternion, FOV, and globe spin share the exact same
    //    ease curve and can never drift apart.
    //
    //    Camera path : (0, 90, 50) → (0, 0, 0)  [top-outside → center]
    //    Camera quat : lookAt(origin)            → identity
    //    Camera FOV  : 125°                      → 100°  (wide fisheye → normal)
    //    Globe spin  : Math.PI * 3 extra rad     → 0     (fast spin → stop)
    //
    //    Single ease  'power3.inOut'  ensures every value accelerates
    //    and decelerates in lock-step — perfect timing match guaranteed.
    useEffect(() => {
        if (!(camera instanceof THREE.PerspectiveCamera)) return;

        // ── Set starting state ──────────────────────────────────────────
        const START_POS = new THREE.Vector3(0, 90, 50);
        const START_FOV = 125;
        const START_SPIN = Math.PI * 3;

        camera.position.copy(START_POS);
        camera.fov = START_FOV;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);

        const startQuat = camera.quaternion.clone();
        const endQuat = new THREE.Quaternion(); // identity (camera at origin, faces -Z)

        introSpinRef.current = START_SPIN;

        // ── Single unified proxy — all values on one ease ───────────────
        const proxy = {
            x: START_POS.x,
            y: START_POS.y,
            z: START_POS.z,
            t: 0,            // slerp factor 0 → 1
            fov: START_FOV,    // 125 → 100
            spin: START_SPIN,   // Math.PI*3 → 0
        };

        const tween = gsap.to(proxy, {
            x: 0, y: 0, z: 0,
            t: 1,
            fov: 100,
            spin: 0,
            duration: 2.8,
            delay: 0.15,
            ease: 'power3.inOut', // ← ONE ease drives every property
            onUpdate: () => {
                // Camera position
                camera.position.set(proxy.x, proxy.y, proxy.z);

                // Camera orientation (slerp is driven by the same 't' that
                // moves position, so they are frame-perfectly coupled)
                camera.quaternion.slerpQuaternions(startQuat, endQuat, proxy.t);

                // FOV — wide fisheye outside → normal inside
                (camera as THREE.PerspectiveCamera).fov = proxy.fov;
                (camera as THREE.PerspectiveCamera).updateProjectionMatrix();

                // Globe spin — written back to ref, read in useFrame
                introSpinRef.current = proxy.spin;
            },
        });

        return () => { tween.kill(); };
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
            // introSpinRef decays from ~9.4 → 0 over the intro, adding a
            // fast-then-decelerating spin that naturally merges into the
            // scroll-driven rotation once the intro completes.
            groupRef.current.rotation.y = currentProgress.current * Math.PI * 4 + introSpinRef.current;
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