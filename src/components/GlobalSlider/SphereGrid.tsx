import { useMemo } from 'react';
import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, abs, fract, fwidth, min, max, sin, smoothstep, mix, positionLocal } from 'three/tsl';
import { RADIUS } from './config';
import { cursorProximity, type CursorField } from './utils/cursorField';

// A faint latitude/longitude shell just behind the cards. It gives the space
// depth and a sense of rotation, echoes the HUD's viewfinder lines, and
// lights up around the cursor like a torch on the wall.
const SHELL_RADIUS = RADIUS * 1.22;
const LONGITUDES = 36;
const LATITUDES = 18;

export const SphereGrid = ({ cursor }: { cursor: CursorField }) => {
    const material = useMemo(() => {
        const mat = new THREE.MeshBasicNodeMaterial({
            side: THREE.BackSide,
            transparent: true,
            depthWrite: false,
        });

        const grid = uv().mul(vec2(LONGITUDES, LATITUDES));
        // Distance to the nearest grid line in screen pixels → 1px AA lines
        const lineDist = abs(fract(grid.sub(0.5)).sub(0.5)).div(max(fwidth(grid), 1e-4));
        const line = float(1.0).sub(min(min(lineDist.x, lineDist.y), 1.0));

        // Small brighter dots where lines cross
        const cross = float(1.0).sub(smoothstep(0.0, 2.2, max(lineDist.x, lineDist.y)));

        // Fade out toward the poles where lines converge
        const poleFade = smoothstep(0.0, 0.6, sin(uv().y.mul(Math.PI)));

        // Torch: a soft wide pool plus a tighter hot spot under the cursor
        const pool = cursorProximity(positionLocal, cursor, 0.05, 0.75);
        const spot = cursorProximity(positionLocal, cursor, 0.0, 0.25);
        const lit = pool.mul(0.6).add(spot);

        mat.colorNode = mix(vec3(0.45, 0.65, 0.9), vec3(0.75, 0.9, 1.0), spot);
        mat.opacityNode = line.mul(float(0.07).add(lit.mul(0.28)))
            .add(cross.mul(float(0.22).add(lit.mul(0.6))))
            .mul(poleFade);
        return mat;
    }, [cursor]);

    return (
        <mesh material={material} renderOrder={-1} raycast={() => null}>
            <sphereGeometry args={[SHELL_RADIUS, 96, 48]} />
        </mesh>
    );
};
