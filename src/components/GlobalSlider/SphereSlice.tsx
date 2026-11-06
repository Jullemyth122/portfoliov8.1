import { useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
import type { NumberUniform, SphereSliceData } from './types';

// Hit-testing runs on the CPU for every pointer move. The visible geometry is
// 64x64 (8k triangles) per slice — 46 slices is ~377k triangle tests per move.
// A 16x16 proxy has the same UV parameterisation (UVs are linear in phi/theta),
// so hover/click UVs are identical while costing ~16x less.
const RAYCAST_SEGMENTS = 16;

interface SphereSliceProps {
    slice: SphereSliceData;
    timeUniform: NumberUniform;
    activePlane: number | null;
    interactiveRef: React.RefObject<boolean>;
    onSelect: (slice: SphereSliceData) => void;
    onHover: (slice: SphereSliceData | null) => void;
}

export const SphereSlice = ({
    slice,
    timeUniform,
    activePlane,
    interactiveRef,
    onSelect,
    onHover,
}: SphereSliceProps) => {
    const meshRef = useRef<THREE.Mesh>(null);

    const raycast = useMemo(() => {
        const [radius, , , phiStart, phiLength, thetaStart, thetaLength] = slice.geoArgs;
        const proxy = new THREE.Mesh(
            new THREE.SphereGeometry(radius, RAYCAST_SEGMENTS, RAYCAST_SEGMENTS, phiStart, phiLength, thetaStart, thetaLength),
            new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
        );
        const hits: THREE.Intersection[] = [];

        return (raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) => {
            const mesh = meshRef.current;
            // No hit-testing at all while the intro plays or a camera move runs
            if (!mesh || !interactiveRef.current) return;

            proxy.matrixWorld.copy(mesh.matrixWorld);
            hits.length = 0;
            proxy.raycast(raycaster, hits);
            for (const hit of hits) {
                hit.object = mesh;
                intersects.push(hit);
            }
        };
    }, [slice, interactiveRef]);

    const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
        // Only the front-most slice under the pointer reacts
        e.stopPropagation();
        if (activePlane === null && e.uv) {
            slice.hoverUvUniform.value.copy(e.uv);
        }
    };

    const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        if (activePlane !== null) return;
        gsap.to(slice.hoverUniform, { value: 1, duration: 0.35, ease: 'power2.out', overwrite: true });
        onHover(slice);
    };

    const handlePointerOut = () => {
        gsap.to(slice.hoverUniform, { value: 0, duration: 0.5, ease: 'power2.out', overwrite: true });
        onHover(null);
    };

    const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
        // The ray passes through the whole (double-sided) sphere; without this,
        // the slice behind the clicked one would also receive the click and
        // start a competing camera move.
        e.stopPropagation();
        if (e.button !== 0) return;

        if (e.uv) {
            slice.clickUvUniform.value.copy(e.uv);
            slice.clickTimeUniform.value = timeUniform.value;
        }

        onSelect(slice);
    };

    // The pivot (rotated by ShowcaseGrid to slide the card along the sphere
    // when a neighbour is focused) wraps the mesh, so hit-testing follows it.
    return (
        <primitive object={slice.pivot}>
        <mesh
            ref={meshRef}
            material={slice.material}
            raycast={raycast}
            onPointerOver={handlePointerOver}
            onPointerMove={handlePointerMove}
            onPointerOut={handlePointerOut}
            onPointerDown={handlePointerDown}
        >
            <sphereGeometry args={slice.geoArgs} />
        </mesh>
        </primitive>
    );
};
