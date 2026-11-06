import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three/webgpu';
import {
    texture, uniform, screenUV, screenSize,
    vec2, vec3, vec4, float,
    smoothstep, mix, abs, pow, max,
} from 'three/tsl';
import { drawLoaderUI } from './drawLoaderUI';

// The loader is no longer a second WebGPU canvas. It is drawn into a 2D canvas,
// uploaded as a texture and composited as the very last step of the sphere's
// post-processing pipeline. The swirl dissolve therefore reveals the real,
// already-running 3D scene underneath — one renderer, one frame loop, zero swap.

const SWIRL_URL = './texture/swirl.jpg';
const MAX_DPR = 2;          // Retina-sharp text without uploading 3x-sized frames
const EDGE = 0.085;         // Width of the glowing dissolve front (in field units)
const SOFT = 0.012;         // Anti-aliasing half-width of the reveal mask
const RADIAL_WEIGHT = 0.45; // 0 = pure swirl, 1 = pure iris opening from the center
const ACCENT = new THREE.Color('#38bdf8'); // Same cyan as the loader blocks & HUD

function createLoaderTexture(canvas: HTMLCanvasElement) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    // Sampled with screenUV (top-left origin) instead of mesh UVs.
    tex.flipY = false;
    // Displayed ~1:1 with the screen, so mipmaps would only cost an extra
    // generation pass on every upload.
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
}

export function useLoaderOverlay() {
    const canvas = useMemo(() => document.createElement('canvas'), []);
    const progressRef = useRef(0);
    const lastDrawnStepRef = useRef(-1);

    // Reveal progress: 0 = loader fully covers the scene, 1 = scene fully visible.
    const reveal = useMemo(() => uniform(0), []);

    const swirl = useMemo(() => {
        let tex!: THREE.Texture;
        // Resolve on error too: a missing swirl map degrades to a pure iris reveal
        // instead of leaving the site stuck on the loader.
        const ready = new Promise<void>((resolve) => {
            tex = new THREE.TextureLoader().load(SWIRL_URL, () => resolve(), undefined, () => resolve());
        });
        return { tex, ready };
    }, []);

    // Kept as a node so the texture can be swapped on resize and released once
    // the reveal has finished (samples taken from it follow its .value).
    const loaderNode = useMemo(() => texture(createLoaderTexture(canvas)), [canvas]);

    const draw = (progress: number, force = false) => {
        progressRef.current = progress;
        // drawLoaderUI only changes visually when the integer percentage changes,
        // so this caps uploads to ~100 instead of one full-screen upload per frame.
        const step = Math.floor(progress);
        if (!force && step === lastDrawnStepRef.current) return;
        lastDrawnStepRef.current = step;

        drawLoaderUI(canvas, progress);
        (loaderNode.value as THREE.Texture).needsUpdate = true;
    };

    const swapTexture = (tex: THREE.Texture) => {
        const prev = loaderNode.value as THREE.Texture;
        loaderNode.value = tex;
        prev.dispose();
    };

    useEffect(() => {
        const resize = () => {
            if (reveal.value >= 1) return; // Loader already gone

            const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
            canvas.width = Math.round(window.innerWidth * dpr);
            canvas.height = Math.round(window.innerHeight * dpr);
            canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0);

            // The GPU texture keeps its original size, so a resized canvas needs a
            // fresh texture object rather than just needsUpdate.
            swapTexture(createLoaderTexture(canvas));
            draw(progressRef.current, true);
        };

        resize();
        window.addEventListener('resize', resize);
        return () => window.removeEventListener('resize', resize);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canvas, loaderNode, reveal]);

    // Once the scene is fully revealed the full-screen loader texture is dead
    // weight in VRAM; replace it with a 1x1 texture (the shader keeps running
    // but reveal = 1 means its samples are never visible).
    const release = () => {
        const tiny = document.createElement('canvas');
        tiny.width = tiny.height = 1;
        swapTexture(createLoaderTexture(tiny));
        canvas.width = canvas.height = 1;
    };

    // Builds the final composite. `sceneColor` is the tone-mapped output of the
    // 3D pipeline; everything here runs in a single full-screen pass.
    const composite = useMemo(() => (sceneColor: any) => {
        const p = reveal;
        const aspect = screenSize.x.div(screenSize.y);

        // Aspect-corrected position relative to screen center → 0 center, 1 corner
        const centered = screenUV.sub(0.5).mul(vec2(aspect, 1.0));
        const centerLen = centered.length();
        const radial = centerLen.div(vec2(aspect, 1.0).mul(0.5).length());

        // Dissolve field: the swirl pattern, biased so it opens like an iris from
        // the middle of the screen — exactly where the camera dives into the sphere.
        const swirlN = texture(swirl.tex, screenUV).r;
        const field = mix(swirlN, radial, RADIAL_WEIGHT);

        // Front sweeps slightly past [0, 1] so both ends are fully clean.
        const front = p.mul(1.0 + EDGE * 2.0).sub(EDGE);
        const d = front.sub(field);                       // > 0 → scene revealed
        const revealMask = smoothstep(-SOFT, SOFT, d);

        // Glow band centred on the front, faded in/out at the ends of the reveal
        const band = float(1.0).sub(smoothstep(0.0, EDGE, abs(d)));
        const envelope = smoothstep(0.0, 0.08, p).mul(float(1.0).sub(smoothstep(0.88, 1.0, p)));
        const glow = band.mul(envelope);

        // Loader layer: slowly pushes toward the viewer while it burns away and
        // refracts outward along the front, with RGB split for a lens feel.
        const zoom = float(1.0).add(p.mul(p).mul(0.18));
        const baseUv = screenUV.sub(0.5).div(zoom).add(0.5);
        const dir = centered.div(max(centerLen, 1e-4)).div(vec2(aspect, 1.0));
        const push = dir.mul(glow.mul(glow).mul(0.035));

        const r = loaderNode.sample(baseUv.add(push.mul(1.6))).r;
        const g = loaderNode.sample(baseUv.add(push)).g;
        const b = loaderNode.sample(baseUv.add(push.mul(0.4))).b;
        // Cool down the loader as it dissolves so it melts into the scene palette
        const loaderColor = vec3(r, g, b).mul(mix(vec3(1.0), vec3(0.72, 0.9, 1.18), p));

        // Two-tone burning edge: soft cyan rim + hot near-white core
        const accent = vec3(ACCENT.r, ACCENT.g, ACCENT.b);
        const rim = accent.mul(pow(band, 2.5)).mul(1.1);
        const core = mix(accent, vec3(1.0), 0.65).mul(pow(band, 12.0)).mul(1.6);
        const edgeLight = rim.add(core).mul(envelope);

        const color = mix(loaderColor, vec3(sceneColor), revealMask).add(edgeLight);
        return vec4(color, 1.0);
    }, [reveal, swirl, loaderNode]);

    return { draw, reveal, composite, release, swirlReady: swirl.ready };
}
