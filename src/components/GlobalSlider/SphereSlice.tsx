import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
import type { SphereSliceData } from './types';
import { RADIUS } from './config';

interface SphereSliceProps {
    slice: SphereSliceData;
    activePlane: number | null;
    setActivePlane: (id: number | null) => void;
    clockTime: number;
    camera: THREE.Camera;
    groupRef: React.RefObject<THREE.Group | null>;
    onZoomChange?: (zoomed: boolean) => void;
}

export const SphereSlice = ({
    slice,
    activePlane,
    setActivePlane,
    clockTime,
    camera,
    groupRef,
    onZoomChange,
}: SphereSliceProps) => {
    const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
        if (activePlane === null && e.uv) {
            slice.hoverUvUniform.value.copy(e.uv);
        }
    };

    const handlePointerOut = () => {
        slice.hoverUvUniform.value.set(-10, -10);
    };

    const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
        if (e.uv) {
            slice.clickUvUniform.value.copy(e.uv);
            slice.clickTimeUniform.value = clockTime;
        }

        const isZoomed = activePlane === slice.id;

        if (isZoomed) {
            // ZOOM OUT LOGIC
            setActivePlane(null);
            onZoomChange?.(false);
            slice.isZoomedUniform.value = 0.0;
            slice.hoverUvUniform.value.set(-10, -10);

            gsap.to(camera.position, {
                x: 0,
                y: 0,
                z: 0,
                duration: 1.2,
                ease: 'power3.inOut',
            });

            const startQuat = camera.quaternion.clone();
            const targetQuat = new THREE.Quaternion().identity();
            const obj = { t: 0 };

            gsap.to(obj, {
                t: 1,
                duration: 1.2,
                ease: 'power3.inOut',
                onUpdate: () => {
                    camera.quaternion.slerpQuaternions(startQuat, targetQuat, obj.t);
                },
            });
        } else {
            // ZOOM IN LOGIC
            if (activePlane !== null) return;
            setActivePlane(slice.id);
            onZoomChange?.(true);
            slice.isZoomedUniform.value = 1.0;

            const horiz = slice.phiCenter;
            const vert = slice.thetaCenter;
            const localX = -RADIUS * Math.cos(horiz) * Math.sin(vert);
            const localY = RADIUS * Math.cos(vert);
            const localZ = RADIUS * Math.sin(horiz) * Math.sin(vert);
            const localPos = new THREE.Vector3(localX, localY, localZ);

            if (groupRef.current) groupRef.current.updateMatrixWorld(true);

            const worldPos = localPos.clone().applyMatrix4(groupRef.current!.matrixWorld);
            const groupOrigin = new THREE.Vector3().setFromMatrixPosition(groupRef.current!.matrixWorld);
            const dir = new THREE.Vector3().subVectors(worldPos, groupOrigin).normalize();
            const targetCamPos = groupOrigin.clone().add(dir.multiplyScalar(40));

            const dummyCam = camera.clone();
            dummyCam.position.copy(targetCamPos);
            dummyCam.lookAt(worldPos);
            const targetCamQuat = dummyCam.quaternion.clone();

            gsap.to(camera.position, {
                x: targetCamPos.x,
                y: targetCamPos.y,
                z: targetCamPos.z,
                duration: 1.2,
                ease: 'power3.inOut',
            });

            const startQuat = camera.quaternion.clone();
            const obj = { t: 0 };

            gsap.to(obj, {
                t: 1,
                duration: 1.2,
                ease: 'power3.inOut',
                onUpdate: () => {
                    camera.quaternion.slerpQuaternions(startQuat, targetCamQuat, obj.t);
                },
            });
        }
    };

    return (
        <mesh
            material={slice.material}
            onPointerMove={handlePointerMove}
            onPointerOut={handlePointerOut}
            onPointerDown={handlePointerDown}
        >
            <sphereGeometry args={slice.geoArgs} />
        </mesh>
    );
};
