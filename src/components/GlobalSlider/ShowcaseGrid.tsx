import { memo, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three/webgpu';
import gsap from 'gsap';
import type { ShowcaseGridProps, SphereSliceData } from './types';
import { RADIUS } from './config';
import { useSphereSlices } from './hooks/useSphereSlices';
import { useVirtualScroll } from './hooks/useVirtualScroll';
import { usePostProcessing } from './hooks/usePostProcessing';
import { useLoaderOverlay } from '../Loader/useLoaderOverlay';
import { SphereSlice } from './SphereSlice';
import { SphereGrid } from './SphereGrid';
import { usePixelSwarm } from './hooks/usePixelSwarm';
import { MODE_SINE, MODE_COS, WAVE_END } from './utils/swarm';
import { SELECTED_SCALE } from './utils/sliceMaterial';
import { getDrawerFraction } from '../../utils/layout';

// ── Loader → sphere sequence ─────────────────────────────────────────
const LOADER_DURATION = 5.0;   // 0 → 100% counter
const WARMUP_FRAMES = 5;       // Full frames rendered after assets load, before reveal
const REVEAL_DURATION = 2.4;   // Swirl dissolve of the loader
const INTRO_DELAY = 0.15;      // Camera starts just after the first holes open
const INTRO_DURATION = 2.8;

const START_POS = new THREE.Vector3(0, 90, 50);
const START_FOV = 125;
const OVERVIEW_FOV = 100;
const START_SPIN = Math.PI * 3;

// ── Panel zoom ───────────────────────────────────────────────────────
// Opening uses a steep expo curve: slow launch, very fast middle (where the
// speed warp peaks), soft landing.
const OPEN_DURATION = 1.35;
const OPEN_EASE = 'expo.inOut';
const NAV_DURATION = 1.1;      // Card → card while open
const NAV_EASE = 'power3.inOut';
// Close: the camera backs straight out along the line it came in on, still
// facing the card. Pull-back, lens widening, re-centring and levelling run
// on separate, overlapping curves so nothing snaps at once.
const CLOSE_DURATION = 2.1;
const CLOSE_PITCH_KEEP = 1;   // Close lands looking straight at the (still focused) card
// A narrow lens flattens the curved card (the old 100° FOV at 10 units
// bent it like a fisheye) and keeps screenshots readable.
const ZOOM_FOV = 52;
const ZOOM_FILL_HEIGHT = 0.74; // Card height as a fraction of the screen
const ZOOM_FILL_WIDTH = 0.86;  // ...and of the space left of the drawer
// Matches the CSS drawer open transition (delay + duration) in showgrid.scss
const DRAWER_OPEN_DELAY = 0.45;
const DRAWER_OPEN_DURATION = 0.7;

// ── First click: "make room" ────────────────────────────────────────
const PUSH_ANGLE = 0.085;      // Max slide along the sphere (rad ≈ 4 world units)
const PUSH_NEAR = 0.3;         // Angular distance with full push…
const PUSH_FAR = 1.2;          // …fading to none here
const FAR_RECEDE = 0.35;       // Even distant cards dim a little
const FOCUS_DURATION = 0.75;
const FOCUS_STAGGER = 0.22;    // Seconds of delay per radian from the focused card

// ── Pixel wave ───────────────────────────────────────────────────────
// Open: the card's pixels ride a SINE wave out toward the camera as it
// dives in. Close: the same on a COSINE wave rolling the other way while
// the camera pulls back.
const OPEN_WAVE_DURATION = 1.6;
const CLOSE_WAVE_DURATION = 1.8;

// ── Glass reflections ────────────────────────────────────────────────
// One cubemap of the sphere's interior, captured once from its centre
// behind the loader; every card and pixel reflects it.
const REFLECTION_SIZE = 256;

const LEVEL_DURATION = 1.2;    // Camera levels its tilt when focus is cleared
const FOCUS_TURN_DURATION = 1.1; // Camera turns to face a newly focused card

// ── Speed warp ───────────────────────────────────────────────────────
const WARP_LINEAR_SPEED = 45;   // Camera units/s that count as full warp
const WARP_ANGULAR_SPEED = 2.6; // Camera rad/s that count as full warp

// ── Cursor reaction (no rotation) ────────────────────────────────────
// The camera drifts toward the cursor with a soft lag, so near and far
// parts of the sphere shift against each other and the glass reflections
// respond. Cards near the cursor swell, and the grid lights up around it.
const DRIFT_OVERVIEW = 3.2;    // Max camera drift in overview (world units)
const DRIFT_ZOOMED = 0.45;     // Much smaller when a card is open (it is close)
const DRIFT_FOLLOW = 2.2;      // Lower = lazier, floatier follow
const CURSOR_FOLLOW = 6;       // How quickly the cursor field tracks the cursor

// ── Light / focus lens ───────────────────────────────────────────────
const LIGHT_FOLLOW = 0.28;     // How far the light leans toward the cursor
const LENS_OVERVIEW = { radius: 0.26, softness: 0.42, ambient: 0.22 };
const LENS_FOCUSED = { radius: 0.3, softness: 0.42, ambient: 0.16 };
const LENS_ZOOMED = { radius: 0.6, softness: 0.38, ambient: 0.1 };

// Frame-rate independent smoothing: unlike lerp(a, b, delta * k) it can never
// overshoot after a long frame.
const MAX_DELTA = 1 / 20;
const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;

const ORIGIN = new THREE.Vector3();
const IDENTITY = new THREE.Quaternion();
const _projected = new THREE.Vector3();
const _drift = new THREE.Vector3();
const _cursorRay = new THREE.Vector3();
const _groupQuatInv = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _axis = new THREE.Vector3();

const ShowcaseGrid = ({
    onZoomChange,
    onProgressChange,
    activePlane,
    setActivePlane,
    focusedPlane,
    setFocusedPlane,
    navAction,
    clearNavAction,
    onRevealStart,
    onIntroComplete,
    onHoverChange,
}: ShowcaseGridProps) => {
    const groupRef = useRef<THREE.Group>(null);

    const { camera, gl, scene, size } = useThree();
    const perspective = camera as THREE.PerspectiveCamera;

    // Camera rig: every animation (intro, open, close, level) moves this
    // point; each frame the camera sits at rig + cursor drift.
    const rigPosRef = useRef(START_POS.clone());
    const driftRef = useRef(new THREE.Vector2());
    const introDoneRef = useRef(false);

    // Intro spin offset — decays from 3π → 0 while the camera dives in.
    const introSpinRef = useRef(START_SPIN);

    // Single source of truth for "may the user touch the scene right now".
    // False during the loader/intro and while any camera move is running.
    const interactiveRef = useRef(false);
    const cameraTweenRef = useRef<gsap.core.Animation | null>(null);

    // 0 = overview, 1 = zoomed. Tweened with the camera flight; drives the
    // framing offset and the light lens so they move in lock-step.
    const zoomRef = useRef({ value: 0 });

    // Cursor in screen UV (0..1, top-left origin) and the smoothed light centre
    const pointerRef = useRef(new THREE.Vector2(0.5, 0.5));
    const lightFollowRef = useRef(new THREE.Vector2(0.5, 0.5));

    // Scene warm-up bookkeeping (read in useFrame)
    const assetsLoadedRef = useRef(false);
    const warmFramesRef = useRef(0);
    const sceneReadyRef = useRef(false);
    const tryStartRevealRef = useRef<() => void>(() => {});

    // Speed warp: only for opening / card-to-card flights, never on close
    const warpEnabledRef = useRef(false);
    const prevCamPosRef = useRef(new THREE.Vector3());
    const prevCamQuatRef = useRef(new THREE.Quaternion());

    // 0..1 how strongly the light is pinned to the focused card
    const focusWeightRef = useRef(0);
    // True while the camera is tilted toward a card after closing it
    const pitchedRef = useRef(false);
    const pivotTweensRef = useRef(new Map<number, gsap.core.Tween>());

    const lastReportedProgressRef = useRef(-1);
    const hoveredRef = useRef<SphereSliceData | null>(null);

    const { slices, timeUniform, swarm, env, cursor, texturesReady } = useSphereSlices();
    const pixelSwarm = usePixelSwarm(swarm, env);

    const reflections = useMemo(() => {
        const target = new THREE.CubeRenderTarget(REFLECTION_SIZE, {
            type: THREE.HalfFloatType,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
        });
        // Lives inside the rotating group, so the cubemap is in the group's
        // local frame and stays valid however far the sphere is scrolled.
        const camera = new THREE.CubeCamera(0.5, 300, target);
        return { target, camera, placeholder: env.node.value as THREE.Texture };
    }, [env]);
    const swarmTimelineRef = useRef<gsap.core.Timeline | null>(null);
    const loader = useLoaderOverlay();
    const { targetProgress, currentProgress } = useVirtualScroll({
        locked: activePlane !== null || focusedPlane !== null,
        navAction, clearNavAction, enabledRef: interactiveRef,
    });

    // The loader is composited as the last stage of the same pipeline
    const { pipeline, lens } = usePostProcessing(scene, camera, gl, loader.composite);

    // ── Hold the camera at the intro start pose while the loader is shown ──
    useLayoutEffect(() => {
        if (!(camera instanceof THREE.PerspectiveCamera)) return;
        rigPosRef.current.copy(START_POS);
        camera.position.copy(START_POS);
        camera.fov = START_FOV;
        camera.updateProjectionMatrix();
        camera.lookAt(ORIGIN);
    }, [camera]);

    // ── Loader → reveal → intro sequence ─────────────────────────────
    //   1. Loader counts 0 → 100% while the full 3D scene is already being
    //      rendered underneath it — every shader, texture upload and
    //      post-processing pass is compiled behind the loader, not after it.
    //   2. Once BOTH the counter has finished AND the scene has rendered a few
    //      complete frames with all textures, one timeline plays the swirl
    //      dissolve and the camera dive together.
    useEffect(() => {
        if (!(camera instanceof THREE.PerspectiveCamera)) return;

        let cancelled = false;
        let loaderDone = false;
        let timeline: gsap.core.Timeline | null = null;

        interactiveRef.current = false;
        introSpinRef.current = START_SPIN;
        loader.reveal.value = 0;

        const progress = { value: 0 };
        loader.draw(0, true);

        const startReveal = () => {
            if (cancelled || timeline || !loaderDone || !sceneReadyRef.current) return;

            rigPosRef.current.copy(START_POS);
            camera.position.copy(START_POS);
            camera.fov = START_FOV;
            camera.updateProjectionMatrix();
            camera.lookAt(ORIGIN);
            const startQuat = camera.quaternion.clone();

            // One proxy drives position, orientation, FOV and spin on the same
            // ease so they can never drift apart.
            const proxy = { x: START_POS.x, y: START_POS.y, z: START_POS.z, t: 0, fov: START_FOV, spin: START_SPIN };

            timeline = gsap.timeline({
                onComplete: () => {
                    interactiveRef.current = true;
                    introDoneRef.current = true;
                    loader.release();
                    pixelSwarm.mesh.visible = false; // Warmed up; idle until needed
                    onIntroComplete?.();
                },
            });

            timeline.call(() => onRevealStart?.(), undefined, 0);

            timeline.to(loader.reveal, {
                value: 1,
                duration: REVEAL_DURATION,
                ease: 'power2.inOut',
            }, 0);

            timeline.to(proxy, {
                x: 0, y: 0, z: 0,
                t: 1,
                fov: OVERVIEW_FOV,
                spin: 0,
                duration: INTRO_DURATION,
                ease: 'power3.inOut',
                onUpdate: () => {
                    rigPosRef.current.set(proxy.x, proxy.y, proxy.z);
                    camera.quaternion.slerpQuaternions(startQuat, IDENTITY, proxy.t);
                    camera.fov = proxy.fov;
                    introSpinRef.current = proxy.spin;
                },
            }, INTRO_DELAY);
        };
        tryStartRevealRef.current = startReveal;

        const loaderTween = gsap.to(progress, {
            value: 100,
            duration: LOADER_DURATION,
            ease: 'sine.inOut',
            onUpdate: () => loader.draw(progress.value),
            onComplete: () => {
                loaderDone = true;
                startReveal();
            },
        });

        Promise.all([texturesReady, loader.swirlReady]).then(() => {
            if (!cancelled) assetsLoadedRef.current = true;
        });

        return () => {
            cancelled = true;
            loaderTween.kill();
            timeline?.kill();
            tryStartRevealRef.current = () => {};
        };
        // Runs once per camera; loader/texture handles are stable memos.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [camera]);

    // ── Cursor tracking for the light lens ──────────────────────────
    useEffect(() => {
        const onMove = (e: PointerEvent) => {
            pointerRef.current.set(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        return () => window.removeEventListener('pointermove', onMove);
    }, []);

    // ── Camera moves for zoom in / out / panel-to-panel ─────────────
    // Always starts from the camera's *current* pose and kills any running
    // move first, so even an interrupted transition stays continuous.
    const flyCamera = useCallback((
        toPos: THREE.Vector3,
        toQuat: THREE.Quaternion,
        toFov: number,
        toZoom: number,
        duration: number,
        ease: string,
    ) => {
        cameraTweenRef.current?.kill();
        interactiveRef.current = false;

        const fromPos = rigPosRef.current.clone();
        const fromQuat = camera.quaternion.clone();
        const fromFov = perspective.fov;
        const fromZoom = zoomRef.current.value;
        const proxy = { t: 0 };

        cameraTweenRef.current = gsap.to(proxy, {
            t: 1,
            duration,
            ease,
            onUpdate: () => {
                rigPosRef.current.lerpVectors(fromPos, toPos, proxy.t);
                camera.quaternion.slerpQuaternions(fromQuat, toQuat, proxy.t);
                perspective.fov = lerp(fromFov, toFov, proxy.t);
                zoomRef.current.value = lerp(fromZoom, toZoom, proxy.t);
            },
            onComplete: () => {
                cameraTweenRef.current = null;
                interactiveRef.current = true;
            },
        });
    }, [camera, perspective]);

    // Turn the camera (from the sphere centre) to face a point. Interpolates
    // yaw and pitch separately — not a quaternion slerp — so the horizon
    // never rolls mid-turn. Also settles position/FOV/framing to overview in
    // case it interrupts a close. Does not lock input: clicking the card
    // again opens it straight from wherever the turn has got to.
    const turnCamera = useCallback((target: THREE.Vector3, duration: number) => {
        cameraTweenRef.current?.kill();

        const fromPos = rigPosRef.current.clone();
        const fromFov = perspective.fov;
        const fromZoom = zoomRef.current.value;

        _euler.setFromQuaternion(camera.quaternion, 'YXZ');
        const fromYaw = _euler.y;
        const fromPitch = _euler.x;

        const dir = target.clone().normalize(); // Seen from the centre
        const toYaw = Math.atan2(-dir.x, -dir.z);
        const toPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
        // Shortest way round
        const yawDelta = Math.atan2(Math.sin(toYaw - fromYaw), Math.cos(toYaw - fromYaw));

        const proxy = { t: 0 };
        cameraTweenRef.current = gsap.to(proxy, {
            t: 1,
            duration,
            ease: 'power3.inOut',
            onUpdate: () => {
                rigPosRef.current.lerpVectors(fromPos, ORIGIN, proxy.t);
                _euler.set(lerp(fromPitch, toPitch, proxy.t), fromYaw + yawDelta * proxy.t, 0, 'YXZ');
                camera.quaternion.setFromEuler(_euler);
                perspective.fov = lerp(fromFov, OVERVIEW_FOV, proxy.t);
                zoomRef.current.value = lerp(fromZoom, 0, proxy.t);
            },
            onComplete: () => {
                cameraTweenRef.current = null;
                interactiveRef.current = true;
            },
        });
    }, [camera, perspective]);

    // Close flight: one timeline, separate curves per channel.
    //   position — slow start so the peel reads, long gentle landing
    //   rotation — starts a beat later and only levels part of the tilt
    //   fov      — widens behind the pull-back instead of with it
    //   framing  — card drifts back to centre as the drawer folds away
    const closeCamera = useCallback((toQuat: THREE.Quaternion) => {
        cameraTweenRef.current?.kill();
        interactiveRef.current = false;

        const fromPos = rigPosRef.current.clone();
        const fromQuat = camera.quaternion.clone();
        const fromFov = perspective.fov;
        const fromZoom = zoomRef.current.value;
        const k = { pos: 0, rot: 0, fov: 0, zoom: 0 };

        cameraTweenRef.current = gsap.timeline({
            onUpdate: () => {
                rigPosRef.current.lerpVectors(fromPos, ORIGIN, k.pos);
                camera.quaternion.slerpQuaternions(fromQuat, toQuat, k.rot);
                perspective.fov = lerp(fromFov, OVERVIEW_FOV, k.fov);
                zoomRef.current.value = lerp(fromZoom, 0, k.zoom);
            },
            onComplete: () => {
                cameraTweenRef.current = null;
                interactiveRef.current = true;
            },
        })
            .to(k, { pos: 1, duration: CLOSE_DURATION, ease: 'power3.inOut' }, 0)
            .to(k, { rot: 1, duration: CLOSE_DURATION - 0.25, ease: 'sine.inOut' }, 0.25)
            .to(k, { fov: 1, duration: CLOSE_DURATION - 0.15, ease: 'power2.inOut' }, 0.15)
            .to(k, { zoom: 1, duration: 1.1, ease: 'power2.inOut' }, 0);
    }, [camera, perspective]);

    // Click flow:
    //   overview → click a card       → FOCUS (neighbours make room)
    //   focused  → click another card → focus moves to that card
    //   focused  → click it again     → OPEN (camera flies in, speed warp)
    //   open     → click it again     → CLOSE (paper peel & stick, back to focus)
    const handleSelect = useCallback((slice: SphereSliceData) => {
        if (!interactiveRef.current) return;

        if (activePlane === null) {
            if (focusedPlane === slice.id) {
                interactiveRef.current = false;
                setActivePlane(slice.id);
                onZoomChange?.(true);
            } else {
                setFocusedPlane(slice.id);
            }
        } else if (activePlane === slice.id) {
            interactiveRef.current = false;
            setActivePlane(null);
            onZoomChange?.(false);
        }
    }, [activePlane, focusedPlane, setActivePlane, setFocusedPlane, onZoomChange]);

    const handleHover = useCallback((slice: SphereSliceData | null) => {
        if (hoveredRef.current === slice) return;
        hoveredRef.current = slice;
        onHoverChange?.(slice ? slice.id : null);
    }, [onHoverChange]);

    // Ends (or cancels) the wave: every pixel home, card fully visible
    const stopSwarm = useCallback(() => {
        swarmTimelineRef.current?.kill();
        swarmTimelineRef.current = null;
        swarm.progress.value = 0;
        swarm.cardId.value = -1;
        pixelSwarm.mesh.visible = false;
    }, [swarm, pixelSwarm]);

    const playWave = useCallback((slice: SphereSliceData, mode: number, duration: number) => {
        stopSwarm();
        // The card is selected (lifted) both while opening and after closing
        pixelSwarm.configure(slice, 1 + SELECTED_SCALE);
        swarm.mode.value = mode;
        swarm.cardId.value = slice.id;
        pixelSwarm.mesh.visible = true;
        swarmTimelineRef.current = gsap.timeline({ onComplete: stopSwarm })
            .to(swarm.progress, { value: WAVE_END, duration, ease: 'sine.inOut' });
    }, [stopSwarm, pixelSwarm, swarm]);

    // One-off reflection capture. Cards sample the cubemap, so they must not
    // read it while it is being written: point them at the placeholder and
    // switch reflections off for the capture, then hand them the result.
    const captureReflections = useCallback(() => {
        env.strength.value = 0;
        env.node.value = reflections.placeholder;
        const pixelsVisible = pixelSwarm.mesh.visible;
        pixelSwarm.mesh.visible = false;

        reflections.camera.update(gl as unknown as THREE.WebGPURenderer, scene);

        pixelSwarm.mesh.visible = pixelsVisible;
        env.node.value = reflections.target.texture;
        env.strength.value = 1;
    }, [env, reflections, pixelSwarm, gl, scene]);

    // Unmount: just stop the timeline (hiding the mesh here would also run on
    // StrictMode's dev double-mount and skip the shader warm-up)
    useEffect(() => () => { swarmTimelineRef.current?.kill(); }, []);

    // Camera follows activePlane declaratively, so clicking a panel, the HUD
    // "Close" button and prev/next navigation all share one transition.
    const prevPlaneRef = useRef<number | null>(null);
    useEffect(() => {
        const prev = prevPlaneRef.current;
        prevPlaneRef.current = activePlane;
        if (prev === activePlane) return;

        if (hoveredRef.current) {
            gsap.to(hoveredRef.current.hoverUniform, { value: 0, duration: 0.3, overwrite: true });
            handleHover(null);
        }

        if (activePlane === null) {
            // CLOSE — back to the focused state. The camera backs out still
            // facing the card while its pixels ride a cosine wave out and back.
            warpEnabledRef.current = false;
            gsap.to(lens.drawerOpen, { value: 0, duration: 0.5, ease: 'power2.in', overwrite: true });

            if (prev === null) return;
            const slice = slices[prev];

            // Final view: from the centre toward the card, keeping only part of
            // its tilt so the horizon settles close to level.
            const group = groupRef.current;
            if (group) group.updateMatrixWorld(true);
            const toward = slice.center.clone();
            if (group) toward.applyMatrix4(group.matrixWorld);
            toward.y *= CLOSE_PITCH_KEEP;
            const look = new THREE.PerspectiveCamera();
            look.lookAt(toward);
            pitchedRef.current = true;
            closeCamera(look.quaternion);

            playWave(slice, MODE_COS, CLOSE_WAVE_DURATION);
            return;
        }

        // Opening cancels any wave still in progress
        stopSwarm();

        // OPEN (from overview) or card → card while open
        const isNav = prev !== null;
        warpEnabledRef.current = true;

        // Freeze the scroll rotation exactly where it is, so the card can't
        // drift away from the camera target computed below.
        targetProgress.current = currentProgress.current;
        if (groupRef.current) {
            groupRef.current.rotation.y = currentProgress.current * Math.PI * 4 + introSpinRef.current;
        }

        const slice = slices[activePlane];
        const group = groupRef.current;
        if (!group) return;

        group.updateMatrixWorld(true);

        const horiz = slice.phiCenter;
        const vert = slice.thetaCenter;
        const localPos = new THREE.Vector3(
            -RADIUS * Math.cos(horiz) * Math.sin(vert),
            RADIUS * Math.cos(vert),
            RADIUS * Math.sin(horiz) * Math.sin(vert),
        );

        const worldPos = localPos.applyMatrix4(group.matrixWorld);
        const groupOrigin = new THREE.Vector3().setFromMatrixPosition(group.matrixWorld);
        const dir = new THREE.Vector3().subVectors(worldPos, groupOrigin).normalize();

        // Distance that fits the whole card in the space left of the drawer
        const tanHalf = Math.tan(THREE.MathUtils.degToRad(ZOOM_FOV / 2));
        const usableWidth = (1 - getDrawerFraction(window.innerWidth)) * ZOOM_FILL_WIDTH;
        const fitHeight = slice.height / (2 * tanHalf * ZOOM_FILL_HEIGHT);
        const fitWidth = slice.width / (2 * tanHalf * perspective.aspect * usableWidth);
        const viewDistance = Math.min(Math.max(fitHeight, fitWidth), RADIUS * 1.6);

        const targetPos = groupOrigin.clone().addScaledVector(dir, RADIUS - viewDistance);

        const dummy = new THREE.PerspectiveCamera();
        dummy.position.copy(targetPos);
        dummy.lookAt(worldPos);

        flyCamera(
            targetPos, dummy.quaternion.clone(), ZOOM_FOV, 1,
            isNav ? NAV_DURATION : OPEN_DURATION,
            isNav ? NAV_EASE : OPEN_EASE,
        );

        // Pixels ride a sine wave out toward the camera as it dives in
        playWave(slice, MODE_SINE, OPEN_WAVE_DURATION);

        // Frosted glass under the drawer fades in with the CSS drawer
        gsap.to(lens.drawerOpen, {
            value: 1,
            delay: DRAWER_OPEN_DELAY,
            duration: DRAWER_OPEN_DURATION,
            ease: 'power3.out',
            overwrite: true,
        });
        // targetProgress/currentProgress are stable refs
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activePlane, slices, flyCamera, handleHover, lens, perspective]);

    // ── First click: neighbours make room around the focused card ─────
    // Every other card slides away along the sphere (pivot rotation about
    // the centre, so it stays on the surface and hit-testing follows),
    // shrinks back and dims — strongest next to the focused card, rippling
    // outward with a stagger. Clearing focus plays it in reverse.
    useEffect(() => {
        const focus = focusedPlane !== null ? slices[focusedPlane] : null;

        if (focus && activePlane === null) {
            // Focus: freeze the sphere where it is (scrolling is locked now,
            // but it may still be easing from the last wheel tick), then turn
            // the camera to look straight at the card.
            targetProgress.current = currentProgress.current;
            const group = groupRef.current;
            if (group) {
                group.rotation.y = currentProgress.current * Math.PI * 4 + introSpinRef.current;
                group.updateMatrixWorld(true);
                pitchedRef.current = true;
                turnCamera(focus.center.clone().applyMatrix4(group.matrixWorld), FOCUS_TURN_DURATION);
            }
        } else if (!focus && pitchedRef.current && activePlane === null) {
            // Released: ease the tilt out (heading kept) so the overview
            // horizon is level again.
            pitchedRef.current = false;
            const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
            forward.y = 0;
            if (forward.lengthSq() > 1e-6) turnCamera(forward, LEVEL_DURATION);
        }

        for (const slice of slices) {
            let recede = 0;
            let delay = 0;
            const toQuat = new THREE.Quaternion();

            if (focus && slice !== focus) {
                const dist = Math.acos(THREE.MathUtils.clamp(focus.direction.dot(slice.direction), -1, 1));
                const influence = 1 - THREE.MathUtils.smoothstep(dist, PUSH_NEAR, PUSH_FAR);

                // Rotating about (focus × slice) moves the slice directly away
                _axis.crossVectors(focus.direction, slice.direction);
                if (_axis.lengthSq() > 1e-8) {
                    toQuat.setFromAxisAngle(_axis.normalize(), PUSH_ANGLE * influence);
                }
                recede = FAR_RECEDE + (1 - FAR_RECEDE) * influence;
                delay += dist * FOCUS_STAGGER;
            }

            // Restart from the current pose so switching focus mid-motion is seamless
            pivotTweensRef.current.get(slice.id)?.kill();
            const fromQuat = slice.pivot.quaternion.clone();
            const proxy = { t: 0 };
            pivotTweensRef.current.set(slice.id, gsap.to(proxy, {
                t: 1,
                delay,
                duration: FOCUS_DURATION,
                ease: focus ? 'power3.out' : 'power3.inOut',
                onUpdate: () => { slice.pivot.quaternion.slerpQuaternions(fromQuat, toQuat, proxy.t); },
            }));

            gsap.to(slice.recedeUniform, { value: recede, delay, duration: FOCUS_DURATION, ease: 'power2.out', overwrite: true });
            gsap.to(slice.selectedUniform, {
                value: slice === focus ? 1 : 0,
                duration: slice === focus ? 0.5 : 0.35,
                ease: 'power2.out',
                overwrite: true,
            });
        }
        // Only re-run on focus changes; activePlane is read for the guard above
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [focusedPlane, slices]);

    useEffect(() => () => { cameraTweenRef.current?.kill(); }, []);

    useFrame((state, rawDelta) => {
        const delta = Math.min(rawDelta, MAX_DELTA);
        const zoom = zoomRef.current.value;
        const drawerFraction = getDrawerFraction(size.width);

        // 0. Cursor drift: translate (never rotate) the camera toward the
        //    cursor, in the camera's own screen plane, with a lazy follow.
        const driftTarget = introDoneRef.current ? lerp(DRIFT_OVERVIEW, DRIFT_ZOOMED, zoom) : 0;
        const drift = driftRef.current;
        drift.x = damp(drift.x, (pointerRef.current.x - 0.5) * 2 * driftTarget, DRIFT_FOLLOW, delta);
        drift.y = damp(drift.y, -(pointerRef.current.y - 0.5) * 2 * driftTarget, DRIFT_FOLLOW, delta);
        _drift.set(drift.x, drift.y, 0).applyQuaternion(camera.quaternion);
        camera.position.copy(rigPosRef.current).add(_drift);

        // 1. Framing: shift the projection so a zoomed card sits centred in
        //    the space left of the drawer (no rotation, so no distortion).
        perspective.filmOffset = zoom * drawerFraction
            * Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2))
            * perspective.aspect * perspective.getFilmWidth();
        perspective.updateProjectionMatrix();

        // 2. Light lens: leans toward the cursor in overview, glides onto the
        //    focused card, and locks onto the framed card when zoomed.
        const follow = lightFollowRef.current;
        follow.x = damp(follow.x, 0.5 + (pointerRef.current.x - 0.5) * LIGHT_FOLLOW, 3, delta);
        follow.y = damp(follow.y, 0.5 + (pointerRef.current.y - 0.5) * LIGHT_FOLLOW, 3, delta);

        let overviewX = follow.x;
        let overviewY = follow.y;
        let focusTarget = 0;

        if (focusedPlane !== null) {
            const focus = slices[focusedPlane];
            _projected.copy(focus.center).applyMatrix4(focus.pivot.matrixWorld).project(camera);
            if (_projected.z < 1) {
                focusTarget = 1;
                const w = focusWeightRef.current;
                overviewX = lerp(follow.x, _projected.x * 0.5 + 0.5, w);
                overviewY = lerp(follow.y, -_projected.y * 0.5 + 0.5, w);
            }
        }
        focusWeightRef.current = damp(focusWeightRef.current, focusTarget, 5, delta);
        const focusW = focusWeightRef.current;

        lens.center.value.set(
            lerp(overviewX, 0.5 - (drawerFraction * zoom) / 2, zoom),
            lerp(overviewY, 0.5, zoom),
        );
        const overviewRadius = lerp(LENS_OVERVIEW.radius, LENS_FOCUSED.radius, focusW);
        const overviewAmbient = lerp(LENS_OVERVIEW.ambient, LENS_FOCUSED.ambient, focusW);
        lens.radius.value = lerp(overviewRadius, LENS_ZOOMED.radius, zoom);
        lens.softness.value = lerp(LENS_OVERVIEW.softness, LENS_ZOOMED.softness, zoom);
        lens.ambient.value = lerp(overviewAmbient, LENS_ZOOMED.ambient, zoom);

        // 2b. Speed warp from the camera's real velocity (linear + angular),
        //     so it peaks mid-flight and vanishes the moment the camera stops.
        const dt = Math.max(rawDelta, 1e-4);
        const linearSpeed = rigPosRef.current.distanceTo(prevCamPosRef.current) / dt;
        const angularSpeed = prevCamQuatRef.current.angleTo(camera.quaternion) / dt;
        prevCamPosRef.current.copy(rigPosRef.current);
        prevCamQuatRef.current.copy(camera.quaternion);
        const warpTarget = warpEnabledRef.current
            ? Math.min(linearSpeed / WARP_LINEAR_SPEED + angularSpeed / WARP_ANGULAR_SPEED, 1)
            : 0;
        lens.warp.value = damp(lens.warp.value, warpTarget, 12, delta);
        lens.drawerEdge.value = 1 - drawerFraction;

        // 3. Virtual scroll rotation
        currentProgress.current = damp(currentProgress.current, targetProgress.current, 5, delta);

        // Only notify React when the visible value changes
        const reported = Math.round(currentProgress.current * 1000) / 1000;
        if (reported !== lastReportedProgressRef.current) {
            lastReportedProgressRef.current = reported;
            onProgressChange?.(reported);
        }

        if (groupRef.current) {
            groupRef.current.rotation.y = currentProgress.current * Math.PI * 4 + introSpinRef.current;
        }

        // Cursor field: the ray under the cursor, in the sphere's local frame,
        // smoothed so the reaction trails the cursor a little. Off during the
        // intro, while a card is open, and while a pixel wave is running (so
        // card sizes match the wave's landing spots exactly).
        const waveActive = swarm.cardId.value >= 0;
        const fieldTarget = introDoneRef.current && !waveActive ? 1 - zoom : 0;
        cursor.strength.value = damp(cursor.strength.value, fieldTarget, 4, delta);
        if (groupRef.current) {
            _cursorRay.set(pointerRef.current.x * 2 - 1, -(pointerRef.current.y * 2 - 1), 0.5)
                .unproject(camera)
                .sub(camera.position)
                .normalize()
                .applyQuaternion(_groupQuatInv.copy(groupRef.current.quaternion).invert());
            const field = cursor.dir.value;
            const follow = 1 - Math.exp(-CURSOR_FOLLOW * delta);
            field.lerp(_cursorRay, follow).normalize();
        }

        timeUniform.value = state.clock.getElapsedTime();

        // 4. Render scene + lens + loader composite
        pipeline.render();

        // 5. Warm-up: once textures are in, render a few full frames (shader
        //    compiles, texture uploads, mipmaps) before the reveal may start.
        //    The reflection cubemap is captured on the second warm frame (all
        //    textures uploaded), so the remaining warm frames already render
        //    with the real reflections bound.
        if (assetsLoadedRef.current && !sceneReadyRef.current) {
            warmFramesRef.current += 1;
            if (warmFramesRef.current === 2) captureReflections();
            if (warmFramesRef.current >= WARMUP_FRAMES) {
                sceneReadyRef.current = true;
                tryStartRevealRef.current();
            }
        }
    }, 1);

    return (
        <group ref={groupRef}>
            <SphereGrid cursor={cursor} />
            <primitive object={pixelSwarm.mesh} />
            <primitive object={reflections.camera} />
            {slices.map((slice) => (
                <SphereSlice
                    key={slice.id}
                    slice={slice}
                    timeUniform={timeUniform}
                    activePlane={activePlane}
                    interactiveRef={interactiveRef}
                    onSelect={handleSelect}
                    onHover={handleHover}
                />
            ))}
        </group>
    );
};

export default memo(ShowcaseGrid);
