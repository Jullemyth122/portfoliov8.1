```
PORTFOLIO V8  --  portfoliov8_2
A WebGPU-Powered Interactive 3D Portfolio Showcase
```

> Built with React 19, Three.js WebGPU renderer, TSL (Three Shading Language),
> GSAP animations, and SCSS. This is the eighth major version of the portfolio,
> redesigned around a globe-sphere panel showcase with real-time post-processing,
> custom shader materials, and a cinematic loader transition system.

---

## TABLE OF CONTENTS

    1.  Project Overview
    2.  Technology Stack
    3.  Project Structure
    4.  Core Architecture
    5.  The Globe Showcase System
        5a. Globe Layout and Configuration
        5b. useSphereSlices -- Geometry Generation
        5c. SphereSlice -- Per-Panel Mesh and Interaction
        5d. ShowcaseGrid -- Scene Orchestrator
    6.  The Shader Material System  (sliceMaterial.ts)
        6a. Pixel Grid Effect
        6b. Chromatic Aberration
        6c. Click-Wave Ripple and Neon Glitch
        6d. Zoom-Blend Transition
    7.  Post-Processing Pipeline  (usePostProcessing.ts)
        7a. Depth of Field (DoF)
        7b. AfterImage Trail
        7c. Reinhard Tone Mapping
    8.  Virtual Scroll System  (useVirtualScroll.ts)
    9.  Loader System
        9a. drawLoaderUI -- 2D Canvas Renderer
        9b. Loaders -- GSAP Progress Driver
        9c. Overlay -- Swirl Wipe Transition
    10. HUD Overlay UI
        10a. Layout and BEM Naming
        10b. Viewfinder Frame
        10c. Panel Info Drawer
        10d. Zoom State Transitions
    11. Custom Cursor  (Cursor.tsx)
    12. Panel Data System  (panelData.ts)
    13. Styling Architecture  (SCSS)
    14. Assets and Textures
    15. Deployment
    16. Scripts and Commands
    17. Known Quirks and Engineering Notes

---

## 1. PROJECT OVERVIEW

    Portfolio V8.2 is an immersive, single-page 3D portfolio experience that
    presents creative work as panels arranged on the surface of a virtual sphere.

    The user rotates the globe by scrolling or swiping to bring different project
    panels into view. Clicking any panel zooms the camera directly toward it,
    reveals a side-drawer with project details, and switches the panel material
    from a pixelated mosaic style to a smooth high-resolution view.

    The page begins with a full-screen animated loader drawn on a 2D canvas that
    is then projected into WebGPU memory as a texture, before being wiped away by
    a swirl-mask dissolve transition when loading is complete.

---

## 2. TECHNOLOGY STACK

    RUNTIME
    -------
    React              19.2.8   -- UI component layer
    TypeScript         ~6.0.2   -- Type safety throughout
    Vite               8.2.0    -- Dev server and build tool

    3D / GPU
    --------
    Three.js           0.185.1  -- 3D scene, geometry, textures
    three/webgpu               -- WebGPU renderer (THREE.WebGPURenderer)
    three/tsl                  -- Three Shading Language node-based shaders
    @react-three/fiber 9.7.0   -- React bindings for Three.js scenes
    @react-three/drei  10.7.8  -- Utility hooks (useLoader, etc.)

    ANIMATION
    ---------
    GSAP               3.15.0   -- Timelines, tweens, ticker-based animation
    @gsap/react        2.1.2    -- useGSAP hook for React-aware cleanup

    STYLING
    -------
    SCSS (Sass)        1.102.0  -- BEM component styles, design tokens
    Google Fonts                -- Space Grotesk, Inter

    UTILITIES
    ---------
    html2canvas        1.4.1    -- Canvas capture (used in loader pipeline)
    vercel             58.7.1   -- Deployment CLI

---

## 3. PROJECT STRUCTURE

    portfoliov8_2/
    |
    +-- index.html                     Entry HTML, mounts #root, sets favicon
    +-- vite.config.ts                 Vite build configuration
    +-- tsconfig.json / tsconfig.app.json / tsconfig.node.json
    +-- eslint.config.js               ESLint with react-hooks and react-refresh
    +-- package.json
    |
    +-- public/
    |   +-- logo.jpg                   Favicon (JPEG format)
    |   +-- favicon.svg
    |   +-- icons.svg                  SVG sprite sheet
    |   +-- assets/
    |   |   +-- p1.png .. p10.png      Project screenshot panels (10 images)
    |   |   +-- cl1.jpg .. cl6.jpg     Additional client/project images (6)
    |   +-- texture/
    |       +-- swirl.jpg              Primary loader wipe transition texture
    |       +-- voronoi.jpg            Alternate transition texture (unused)
    |       +-- water.png              Alternate transition texture (unused)
    |       +-- tiles.png              Alternate transition texture (unused)
    |
    +-- src/
        +-- main.tsx                   React DOM root, StrictMode mount
        +-- App.tsx                    Root component, state hub, canvas layout
        +-- app.scss                   Global cursor and body base styles
        +-- index.css                  CSS reset
        |
        +-- scss/
        |   +-- showgrid.scss          Full HUD overlay UI styles (494 lines)
        |   +-- cursor.scss            Custom cursor and crosshair styles
        |
        +-- utils/
        |   +-- panelData.ts           Project metadata map (10 projects x 46 panels)
        |
        +-- assets/
        |   +-- hero.png               Internal hero asset
        |   +-- react.svg / vite.svg   Default Vite assets (retained)
        |
        +-- components/
            +-- Cursor.tsx             GSAP-driven magnetic cursor component
            |
            +-- Loader/
            |   +-- Loaders.tsx        Loader orchestrator, GSAP progress driver
            |   +-- drawLoaderUI.tsx   2D Canvas drawing function (pure function)
            |   +-- Overlay.tsx        WebGPU overlay mesh with swirl wipe shader
            |
            +-- GlobalSlider/
                +-- config.ts          Globe constants: RADIUS, TOTAL_PANELS, GLOBE_LAYOUT
                +-- types.ts           TypeScript interfaces and uniform type aliases
                +-- ShowcaseGrid.tsx   Main 3D scene component (lighting, scroll, pipeline)
                +-- SphereSlice.tsx    Per-panel mesh component with zoom/click logic
                +-- hooks/
                |   +-- useSphereSlices.ts    Generates all 46 slice geometries + materials
                |   +-- useVirtualScroll.ts   Wheel and touch scroll -> normalized [0,1] progress
                |   +-- usePostProcessing.ts  DoF + AfterImage + Reinhard pipeline via TSL
                +-- utils/
                    +-- sliceMaterial.ts      TSL node shader factory per slice mesh

---

## 4. CORE ARCHITECTURE

    App.tsx is the single state hub. It holds:

      isLoading        boolean     -- controls whether the loader Canvas is rendered
      scrollProgress   number      -- [0, 1] normalized globe rotation progress
      isZoomed         boolean     -- whether a panel is currently zoomed in
      activePlane      number|null -- ID of the clicked/zoomed slice (0-indexed)
      navAction        string|null -- prev | next | reset trigger for buttons

    TWO SEPARATE Canvas ELEMENTS are rendered:

      1. Loader Canvas  (zIndex: 200, position: fixed)
         Rendered only while isLoading === true.
         Uses WebGPU renderer. Contains the Loaders component which:
           - Draws an animated 2D canvas loading screen
           - Projects it as a WebGPU texture overlay
           - Triggers a swirl-wipe dissolve when loading finishes
           - Calls setIsLoading(false) on completion

      2. Main 3D Canvas  (zIndex: 1, position: fixed)
         Always rendered but starts at opacity: 0.
         Uses WebGPU renderer with antialias, dpr=2.
         Contains the ShowcaseGrid scene once isLoading === false.

    GSAP INTRO ANIMATION  (useGSAP, triggers when isLoading goes false):
      - Main canvas fades in and scales up (power2.out, 1.4s)
      - HUD overlay fades in (-0.8s overlap)
      - Individual HUD elements stagger in (ui-header, ui-index, etc.)

---

## 5. THE GLOBE SHOWCASE SYSTEM

### 5a. Globe Layout and Configuration -- config.ts

    RADIUS        = 50       World units -- radius of the virtual sphere
    TOTAL_PANELS  = 46       Total number of sphere slice meshes

    GLOBE_LAYOUT is a 5-row latitude band configuration:

      Row 1  --  7 panels   at thetaCenter = PI * 0.25   (near north pole)
      Row 2  -- 10 panels   at thetaCenter = PI * 0.375
      Row 3  -- 12 panels   at thetaCenter = PI * 0.50   (equator, most panels)
      Row 4  -- 10 panels   at thetaCenter = PI * 0.625
      Row 5  --  7 panels   at thetaCenter = PI * 0.75   (near south pole)
      Total  = 7 + 10 + 12 + 10 + 7 = 46 panels

    Each row uses thetaSize = PI * 0.1 for the vertical arc span.
    phiLength = angleStep * 0.75 -- 25% gap between neighboring panels.

### 5b. useSphereSlices -- Geometry Generation

    Location: src/components/GlobalSlider/hooks/useSphereSlices.ts
    Memoized with useMemo([]) -- computed once on mount, never recomputed.

    For each row in GLOBE_LAYOUT:
      - angleStep = (PI * 2) / row.count
      - phiLength = angleStep * 0.75
      - aspect    = phiLength / thetaSize  (passed to shader for UV correction)

    For each slice in the row:
      - phiStart    = i * angleStep
      - texturePath = /assets/p{(id % 10) + 1}.png  (cycles through p1..p10)
      - Calls createSliceMaterial() to build the TSL shader material
      - Pushes a SphereSliceData object: id, geoArgs, material, uniforms, phiCenter, thetaCenter

    geoArgs for THREE.SphereGeometry:
      [ RADIUS, 64, 64, phiStart, phiLength, thetaStart, thetaSize ]
      64x64 vertex resolution per slice for smooth lighting.

### 5c. SphereSlice -- Per-Panel Mesh and Interaction

    Location: src/components/GlobalSlider/SphereSlice.tsx
    Renders a single mesh with partial SphereGeometry and TSL MeshStandardNodeMaterial.

    EVENT HANDLERS:

    onPointerMove
      - Updates hoverUvUniform with the current UV under the cursor.
      - Only active when no plane is zoomed (activePlane === null).

    onPointerOut
      - Resets hoverUvUniform to (-10, -10) -- safely off-screen.

    onPointerDown  (main interaction handler)
      - Records click UV and timestamp into clickUvUniform and clickTimeUniform.

      IF clicking the already-active plane  -->  ZOOM OUT:
        - setActivePlane(null), onZoomChange(false), isZoomedUniform.value = 0.0
        - GSAP tweens camera.position back to (0, 0, 0)
        - GSAP tweens camera.quaternion via slerp back to identity rotation

      IF clicking a new plane (none currently active)  -->  ZOOM IN:
        - setActivePlane(slice.id), onZoomChange(true), isZoomedUniform.value = 1.0
        - Computes world position of the slice center:
              localX = -RADIUS * cos(phi) * sin(theta)
              localY =  RADIUS * cos(theta)
              localZ =  RADIUS * sin(phi) * sin(theta)
        - Applies groupRef.matrixWorld to get worldPos
        - Target camera = 40 units out from sphere center toward worldPos
        - Builds targetCamQuat using dummyCam.lookAt(worldPos)
        - GSAP tweens camera.position to targetCamPos (1.2s, power3.inOut)
        - GSAP tweens camera.quaternion via slerpQuaternions (1.2s, power3.inOut)

### 5d. ShowcaseGrid -- Scene Orchestrator

    Location: src/components/GlobalSlider/ShowcaseGrid.tsx
    Manages the full 3D scene logic inside useFrame (priority 1):

    1. DYNAMIC DEPTH OF FIELD FOCUS
       - Default targetFocus = 50.0 (wide overview distance)
       - When activePlane !== null: targetFocus = 40.0
       - focusDistance.value lerped toward target each frame (delta * 3)
       - Slow lerp prevents DoF-jump flickering artifacts

    2. SPOTLIGHT IMPERATIVE DRIVE
       - spotLight intensity and angle updated imperatively in useFrame
       - NOT via React props -- avoids mid-frame re-render flicker
       - Zoomed:  intensity -> 180,  angle -> PI/2.5
       - Normal:  intensity -> 250,  angle -> PI/3.5
       - Spotlight position copies camera.position each frame
       - spotlightTarget = camera.position + camera.direction * 50

    3. VIRTUAL SCROLL ROTATION
       - currentProgress lerps toward targetProgress (delta * 5) per frame
       - groupRef.rotation.y = currentProgress * PI * 4 (two full rotations)
       - onProgressChange bubbles progress to App.tsx for HUD display

    4. TIME UNIFORM PUSH
       - Each slice timeUniform.value = state.clock.getElapsedTime()
       - Drives ripple and wave effects in the shader

    5. POST-PROCESSING PIPELINE RENDER
       - pipeline.render() called manually at end of useFrame
       - Triggers full TSL RenderPipeline (DoF + AfterImage + Reinhard)

---

## 6. THE SHADER MATERIAL SYSTEM

    Location: src/components/GlobalSlider/utils/sliceMaterial.ts
    Creates a THREE.MeshStandardNodeMaterial per slice using TSL node-graph syntax.
    All visual effects are composed as pure TSL node expressions.

    UNIFORMS per slice:
      hoverUvUniform    vec2   -- mouse UV on this slice (-10,-10 = off-surface)
      clickUvUniform    vec2   -- UV position where click occurred
      clickTimeUniform  float  -- clock time at moment of click
      timeUniform       float  -- current clock time (updated every frame)
      isZoomedUniform   float  -- 0.0 = normal mosaic, 1.0 = zoomed smooth

### 6a. Pixel Grid Effect

    densityY = 70.0  (vertical pixel cell count)
    densityX = densityY * aspect  (horizontal adjusted for slice aspect ratio)

    pixelUv = vec2(
      floor(vUv.x * densityX) / densityX,
      floor(vUv.y * densityY) / densityY
    )
    Snaps UV to a grid of cells, creating a mosaic/pixel art look.

    fractUv       = fract(vUv * vec2(densityX, densityY))
    distCenter    = abs(fractUv - 0.5)
    gapSize       = 0.1 * (1.0 - isZoomedUniform)  -- gaps close on zoom
    threshold     = 0.5 - gapSize
    maskX         = smoothstep(threshold, threshold - 0.01, distCenter.x)
    maskY         = smoothstep(threshold, threshold - 0.01, distCenter.y)
    pixelGridMask = maskX * maskY

    When isZoomedUniform = 1.0, gapSize = 0 and the grid vanishes entirely.

### 6b. Chromatic Aberration

    rUv        = activeUv + vec2(0.002, 0.0)   -- red channel shifted right
    bUv        = activeUv - vec2(0.002, 0.0)   -- blue channel shifted left
    chromaNode = vec3(texture(tex, rUv).r, imageNode.g, texture(tex, bUv).b)
    Creates subtle color fringing visible during click-wave events.

### 6c. Click-Wave Ripple and Neon Glitch

    distToClick      = distance(correctedPixelUv, correctedClickUv)
    timeSinceClick   = timeUniform - clickTimeUniform
    waveAlpha        = smoothstep(2.5, 0.0, timeSinceClick)  -- fades over 2.5s
    waveRadius       = timeSinceClick * 1.0  -- expanding ring radius
    ringDist         = abs(distToClick - waveRadius)
    waveMask         = smoothstep(0.25, 0.0, ringDist)  -- thin band at ring edge
    pixelRipple      = sin(distToClick * 10.0 - timeUniform * 15.0)
    normalizedRipple = (pixelRipple + 1.0) * 0.5
    finalWaveStrength = waveMask * normalizedRipple * waveAlpha
    normalDisplacement = finalWaveStrength * -3.0

    material.positionNode = positionLocal + normalLocal * normalDisplacement
    -- Geometry physically bulges and ripples outward from the click point.

    NEON GLITCH COLOR:
    blueGlitchColor  = vec3(randomNoise*0.3, 0.4+randomNoise*0.2, 1.0) * 1.2
    periodicGlitchMix = randomNoise * 0.15 * waveAlpha
    -- Random neon-blue flicker during the wave.

    Final compositing order:
      baseColor  = mix(imageNode.rgb, chromaNode, finalWaveStrength)
      neonMixin  = mix(baseColor, blueGlitchColor, periodicGlitchMix)
      finalColor = mix(neonMixin, blueGlitchColor, normalizedRipple * waveAlpha)

### 6d. Zoom-Blend Transition

    activeUv = mix(pixelUv, vUv, isZoomedUniform)
    -- isZoomedUniform = 0.0 -> mosaic pixelated UV
    -- isZoomedUniform = 1.0 -> smooth full-resolution vUv

    material.colorNode = mix(gapColor, finalColor, pixelGridMask)
    -- Gap areas show gapColor = finalColor * 0.85 (slightly darkened)

---

## 7. POST-PROCESSING PIPELINE

    Location: src/components/GlobalSlider/hooks/usePostProcessing.ts
    Built with Three.js TSL node graph using THREE.RenderPipeline.
    Memoized with useMemo -- rebuilt only if scene/camera/gl changes.

### 7a. Depth of Field

    Uses dof() from three/examples/jsm/tsl/display/DepthOfFieldNode.js

    focusDistance  uniform(50.0)  -- driven dynamically in ShowcaseGrid.useFrame
    focalLength    uniform(50.0)  -- fixed, simulates a 50mm lens
    bokehScale     uniform(3.0)   -- controls bokeh blur radius

    The DoF node reads both the scene color pass and the view-Z (depth) pass
    to produce a physically motivated blur on geometry outside the focal plane.

    focusDistance is lerped per-frame in ShowcaseGrid:
      - Overview mode: 50.0  (globe mostly in focus)
      - Zoomed mode:   40.0  (tight focus on clicked panel)

### 7b. AfterImage Trail

    afterImage(dofNode, float(0.75))
    Produces a motion trail by blending current frame with a decaying history buffer.
    Persistence factor = 0.75. Rotating the globe leaves glowing light trails.

### 7c. Reinhard Tone Mapping

    pp.outputNode = reinhardToneMapping(finalOutput, float(0.95))
    Maps HDR linear light to displayable LDR range. Exposure = 0.95.
    Replaces renderer-level tone mapping since RenderPipeline owns the output.

    NOTE: bloom() TSL node was implemented and tested but commented out.
    It created visible halo artifacts at the globe edge. Code is retained
    in usePostProcessing.ts for reference.

---

## 8. VIRTUAL SCROLL SYSTEM

    Location: src/components/GlobalSlider/hooks/useVirtualScroll.ts

    Produces two refs:
      targetProgress   -- destination value, updated instantly on input
      currentProgress  -- interpolated value, driven per-frame in ShowcaseGrid

    INPUT SOURCES:

    Wheel Events:
      targetProgress += deltaY * 0.0005, clamped to [0, 1]
      Disabled when activePlane !== null. Passive listener for performance.

    Touch Events:
      touchstart -- records starting Y position
      touchmove  -- deltaY = prevY - currentY, targetProgress += delta * 0.0015
      touchend   -- resets interaction flag
      Clamped to [0, 1], disabled while zoomed.

    Nav Button Actions (prev / next / reset):
      STEP = 1 / (TOTAL_PANELS - 1) = 1/45 approx 0.0222 per panel step
      prev  -- targetProgress -= STEP  (min 0)
      next  -- targetProgress += STEP  (max 1)
      reset -- targetProgress = 0

    groupRef.rotation.y = currentProgress * PI * 4 (two full 360 rotations total)

---

## 9. LOADER SYSTEM

    Three-layer pipeline:
    [GSAP Progress] -> [2D Canvas Draw] -> [WebGPU Texture] -> [Swirl Wipe Dissolve]

### 9a. drawLoaderUI -- 2D Canvas Renderer

    Location: src/components/Loader/drawLoaderUI.tsx
    Pure function: drawLoaderUI(canvas, progress: 0..100)
    Called on every GSAP tick during the loading animation.

    LAYER 1 -- Background:
      Radial gradient: #09172a (electric dark navy) -> #030814 -> #010307

    LAYER 2 -- Staircase Progress Blocks:
      15 square blocks (18px, 8px gap) in a pyramid staircase shape.
      Active block (progress threshold passed): fill #38bdf8, shadowBlur 18, cyan glow
      Inactive block: fill rgba(255,255,255,0.08)
      Corners rounded with roundRect(radius: 4).

    LAYER 3 -- Typography:
      Percentage text: "600 38px Inter", letterSpacing 2px
      Brand name: "S P Y D E V" in "800 13px Inter", letterSpacing 6px
      Cyan HUD baseline: 120px horizontal stroke line beneath brand

### 9b. Loaders -- GSAP Progress Driver

    Location: src/components/Loader/Loaders.tsx
    Creates off-screen canvas at window.innerWidth * dpr dimensions.
    Scales 2D context by dpr for sharp HiDPI rendering.

    GSAP tween:
      progressObj.value: 0 -> 100, duration 5.0s, ease sine.inOut
      onUpdate: drawLoaderUI(canvas, progressObj.value) each tick
      onComplete: setStartPeel(true) -> triggers swirl dissolve

### 9c. Overlay -- Swirl Wipe Transition

    Location: src/components/Loader/Overlay.tsx
    Full-viewport mesh (planeGeometry sized to viewport) with TSL shader.

    TEXTURE SOURCES:
      canvasTexture     -- live 2D canvas, needsUpdate = true each frame
      transitionTexture -- swirl.jpg grayscale swirl as wipe mask
      (voronoi.jpg, water.png, tiles.png remain as commented alternatives)

    TSL SHADER (MeshBasicNodeMaterial.colorNode):
      g           = dot(inputColor.rgb, vec3(0.2, 0.2, 0.9))
      tintedGrey  = mix(vec3(g,g,g), vec3(0,0,0.9), pow(progress, 2.0))
      threshold   = transColor.r * 0.99 + 0.01
      mixer       = step(threshold, progressUniform)
      activeColor = mix(inputColor.rgb, tintedGrey, pow(progress, 10.0))
      finalAlpha  = inputColor.a * (1.0 - mixer)
      -- Alpha cuts to 0 wherever the swirl mask has swept past.

    GSAP animation (startPeel = true):
      progressUniform.value: 0 -> 1, duration 2.5s, ease power2.inOut
      onComplete -> App.setIsLoading(false)

---

## 10. HUD OVERLAY UI

    Location: src/scss/showgrid.scss (494 lines)
    Fixed overlay div rendered by App.tsx once isLoading === false.
    pointer-events: none on container; interactive elements restore pointer-events: auto.

### 10a. Layout and BEM Naming

    CSS Custom Properties on :root:
      --font-display    Space Grotesk
      --font-body       Inter
      --c-text-main     #ffffff
      --c-text-muted    rgba(255,255,255,0.7)
      --c-text-dim      rgba(255,255,255,0.45)
      --c-line-subtle   rgba(255,255,255,0.15)
      --c-line-strong   rgba(255,255,255,0.4)
      --c-accent        #38bdf8  (sky cyan, matches loader palette)
      --margin-edge     40px  (20px on mobile)
      --ease-editorial  cubic-bezier(0.16, 1, 0.3, 1)

    .showcase-ui::before -- four-corner dark radial gradients (45%x35% ellipses)
    creating a cinematic vignette for text contrast over 3D bloom.

    heavy-text-shadow mixin -- three-layer text shadow on all HUD text
    to guarantee legibility over bright 3D scene at any camera angle.

### 10b. Viewfinder Frame

    .ui-frame -- absolute inset 40px from each edge
      Four 1px lines: top, bottom, left, right (rgba white, 0.15 opacity)
      Four "+" marks at corners using Space Grotesk 35px -- camera HUD aesthetic

    UI element positions:
      .ui-header       TOP-LEFT     -- "PORTFOLIO" title
      .ui-index        TOP-RIGHT    -- Panel counter "01 / 46" + progress bar
      .ui-scroll-hint  BOTTOM-LEFT  -- "SCROLL TO NAVIGATE" / "CLICK PANEL TO EXPAND"
      .ui-meta         BOTTOM-RIGHT -- ROTATION (radians) + PROGRESS (%) telemetry
      .ui-panel-info   RIGHT EDGE   -- Zoomed panel detail drawer (full height)

### 10c. Panel Info Drawer

    .ui-panel-info
      Width: clamp(340px, 35vw, 520px), Height: 100vh
      Background: rgba(5,8,10,0.35) + backdrop-filter blur(28px) saturate(180%)
      Background rule lines: repeating-linear-gradient every 40px (notebook paper)
      Border-left: 1px solid rgba(255,255,255,0.15)
      Box-shadow: -20px 0 50px rgba(0,0,0,0.7)
      Default: opacity 0, translateX(40px), pointer-events none
      Transition: 0.6s var(--ease-editorial) on opacity and transform

    Contents:
      __tag   -- "PANEL 01" label in accent cyan
      __close -- "CLOSE" button, hover rotates X icon 90 degrees
      __title -- Project name (h2, Space Grotesk, clamp 2rem..3.25rem)
      __body  -- Project description paragraph
      __stat  -- INDEX and ROTATION live readouts in table rows

    Panel data sourced from getPanelData(currentPanel).
    Maps panel IDs 1..46 onto 10 projects via modulo indexing.

### 10d. Zoom State Transitions

    .showcase-ui.is-zoomed:
      .ui-panel-info  -- opacity 1, translateX(0), pointer-events auto (slides in)
      .ui-scroll-hint -- opacity 0 (fades out)
      .ui-meta        -- opacity 0 (fades out)

    On mobile (max-width: 768px):
      .ui-scroll-hint and .ui-meta are display: none
      .ui-panel-info expands to 100vw, border-left removed

    Close button sets isZoomed = false only. Camera restore and isZoomedUniform
    reset happen inside SphereSlice.handlePointerDown on re-click of same slice.

---

## 11. CUSTOM CURSOR

    Location: src/components/Cursor.tsx  +  src/scss/cursor.scss
    Replaces native browser cursor (cursor: none on html, body).

    STRUCTURE:
      .cursor     -- 35px yellow circle (#ffe066), mix-blend-mode: difference
      .crosshair  -- child element, rotates toward direction of movement

    GSAP TICKER (gsap.ticker.add, runs every frame):
      Mouse position lerped at factor 0.15 for fluid trailing feel.
      gsap.quickSetter drives x/y transforms -- no new tweens per frame.

    VELOCITY AND DIRECTION:
      speed = sqrt(deltaX squared + deltaY squared)
      angle = atan2(deltaY, deltaX) in degrees

      Moving (speed > 0.1):
        Crosshair offset capped at 8px in movement direction
        Crosshair rotates to match angle, duration 0.15s, power1.out

      Idle:
        Crosshair returns to (0,0), rotation 0, duration 0.4s, power2.out

    HOVER INTERACTIONS:
      Listens for .sp_r_h1 > .link elements.
      Hover: scale 1.5x, opacity 0.8. Leave: scale 1x, opacity 1.

---

## 12. PANEL DATA SYSTEM

    Location: src/utils/panelData.ts
    10 unique project entries in PROJECTS_LIST:

      01  THREE.JS TASKS          -- Kanban task management dashboard
      02  AULLEVO                 -- AI-powered automation, job application extension
      03  CHARAP AI               -- AI kitchen assistant, Filipino recipe voice guidance
      04  THE INFINITE ASCENT     -- Architectural 3D visualization, spiral staircase
      05  LUMINOUS BLOOM          -- Interactive 3D floral shader, emissive lotus petals
      06  INSIDE THE GRID         -- WebGPU + TSL dynamic wireframe grid showcase
      07  VAULTFS                 -- Minimalist virtual file system web interface
      08  XENEX ASHURA            -- Cybernetic portfolio, caustic shaders, wireframes
      09  PHILIPPINE ARCHIVE      -- Interactive 3D spatial carousel, historical milestones
      10  LO-FI AUDIO VISUALIZER  -- Curved 3D visualizer, lo-fi room atmosphere

    getPanelData(panelIndex): PanelData
      projectIndex = (panelIndex - 1) % 10
      Returns: { id, tag, title, body, category }

    46 panels cycle all 10 projects ~4.6 times.
    Each texture image (p1..p10) corresponds to the matching project entry.

---

## 13. STYLING ARCHITECTURE

    src/index.css         -- Minimal CSS reset
    src/app.scss          -- cursor: none, .cursor base circle shape
    src/scss/cursor.scss  -- Crosshair inner element, mix-blend-mode difference
    src/scss/showgrid.scss -- Full HUD system, 494 lines, BEM architecture

    No CSS framework or utility library used.
    All styles are hand-authored SCSS with CSS custom property design tokens.
    Space Grotesk and Inter loaded via Google Fonts @import in showgrid.scss.

    Responsive breakpoint: 768px
      --margin-edge reduced to 20px
      .ui-scroll-hint and .ui-meta hidden
      .ui-panel-info expands to 100vw

---

## 14. ASSETS AND TEXTURES

    Panel Textures (/public/assets/):
      p1.png .. p10.png   -- 10 project screenshot images (PNG)
      cl1.jpg .. cl6.jpg  -- 6 additional gallery images

    Transition Textures (/public/texture/):
      swirl.jpg    -- PRIMARY: grayscale swirl used as wipe mask in loader
      voronoi.jpg  -- alternate wipe texture (commented out)
      water.png    -- alternate wipe texture (commented out)
      tiles.png    -- alternate wipe texture (commented out, ~24MB)

    Icons and Brand (/public/):
      logo.jpg    -- Favicon (image/jpg in index.html)
      favicon.svg -- Alternate SVG favicon (commented out in index.html)
      icons.svg   -- SVG sprite for UI icons

    Internal Assets (src/assets/):
      hero.png   -- Hero image asset
      react.svg / vite.svg -- Default Vite scaffold assets (retained)

---

## 15. DEPLOYMENT

    Deployed via Vercel. The .vercel/ directory confirms an initialized project link.
    vercel listed as runtime dependency (v58.7.1) for CLI-driven deployments.

    Build command:  tsc -b && vite build
    Output dir:     dist/
    Preview:        vite preview

---

## 16. SCRIPTS AND COMMANDS

    npm run dev      -- Start Vite dev server (hot reload)
    npm run build    -- TypeScript check + Vite production build
    npm run lint     -- ESLint with react-hooks and react-refresh plugins
    npm run preview  -- Serve the production dist/ locally

    ESLint config (eslint.config.js):
      Targets .ts and .tsx files
      Plugins: @eslint/js, typescript-eslint, react-hooks, react-refresh

---

## 17. KNOWN QUIRKS AND ENGINEERING NOTES

    [1] WEBGPU RENDERER DUAL-CANVAS SETUP
        Two Canvas elements mounted simultaneously -- loader and main scene.
        Loader Canvas is removed from DOM (not just hidden) when loading ends,
        freeing GPU memory. Conditional render in App.tsx handles this.

    [2] SPOTLIGHT DRIVEN IMPERATIVELY
        spotLight intensity and angle NOT set via JSX props.
        Updated inside useFrame to prevent React re-renders mid-frame,
        which caused flickering artifacts in earlier development iterations.

    [3] isZoomed BOOLEAN CHECK
        ShowcaseGrid note: "isZoomed !== null is always true."
        Prop type is boolean | null from ShowcaseGridProps.
        Fix uses strict equality (=== true) not truthiness.

    [4] CAMERA RESTORE ON ZOOM-OUT
        Close button in panel drawer sets isZoomed = false only.
        Full camera restore (GSAP tween + quaternion slerp) happens only
        when the user re-clicks the same slice in SphereSlice.handlePointerDown.
        Intentional: drawer can close without losing camera active-slice state.

    [5] TSL UNIFORM TYPE CASTING
        Three.js TSL TypeScript definitions for uniform() are incomplete.
        Vector2Uniform and NumberUniform defined in types.ts and cast via
        "as unknown as" throughout sliceMaterial.ts. Known upstream limitation.

    [6] TEXTURE CYCLING
        imgIndex = (idCounter % 10) + 1 cycles p1..p10 across 46 slices.
        Slices 1-10 -> p1-p10, slices 11-20 -> p1-p10 again, etc.
        aspect uniform recalculated per row to prevent UV stretching.

    [7] AFTERIMAGE + DOF ORDERING
        Pipeline order: DoF -> AfterImage -> Reinhard.
        If bloom is re-enabled, insert it between AfterImage and Reinhard,
        not before DoF, to avoid amplifying bokeh artifacts.

    [8] PIXEL DENSITY IN LOADER CANVAS
        Loader canvas created at width * dpr but ctx.scale(dpr, dpr) is called,
        so all drawLoaderUI coordinates are in logical CSS pixels.

    [9] TILES.PNG SIZE WARNING
        /public/texture/tiles.png is approximately 24MB.
        Referenced but commented out as an alternate transition texture.
        Should be removed or compressed before final production deployment.

    [10] BLOOM NODE COMMENTED OUT
         bloom() TSL node fully integrated and functional but produced
         visible edge halos against dark background during globe rotation.
         Implementation retained in usePostProcessing.ts for future reference.

---

## 18. CHANGELOG

### [2026-08-16] Cinematic Intro Camera Transition

    FILES CHANGED
    -------------
    src/App.tsx
    src/components/GlobalSlider/ShowcaseGrid.tsx

    WHAT CHANGED
    ------------

    Previously the camera started at position (0, 0, 8) already inside the sphere
    with no intro animation. The scene simply appeared in-place after the loading
    swirl dissolved.

    A cinematic intro transition was added so the experience now opens with the
    camera positioned OUTSIDE and ABOVE the sphere, then slides inward to the
    normal resting position at the origin while the globe simultaneously spins
    and decelerates to a natural stop.

    IMPLEMENTATION DETAILS
    ----------------------

    App.tsx
      - Canvas initial camera position updated to (0, 90, 50) with fov: 80
        to match the starting state set by the ShowcaseGrid intro effect.
        Without this the first rendered frame would briefly flash the old position.

    ShowcaseGrid.tsx
      - Added introSpinRef (useRef) -- a floating extra Y-axis rotation offset
        that is added to the scroll-driven rotation inside useFrame each tick.
        Decays from Math.PI * 3 (~9.42 rad, 1.5 full rotations) to 0 during
        the intro. After intro ends it contributes zero and the scroll system
        takes over seamlessly.

      - Added a mount-time useEffect that runs one GSAP tween using a single
        shared proxy object.  ALL animated values share the exact same ease
        (power3.inOut) so they are frame-perfectly synchronized and cannot drift:

          proxy.x, y, z  (0, 90, 50) -> (0, 0, 0)    camera position slide-in
          proxy.t         0 -> 1                        quaternion slerpQuaternions
                                                        from lookAt(origin) -> identity
          proxy.fov       125 -> 100                   wide fisheye outside -> normal
          proxy.spin      Math.PI*3 -> 0               decaying globe spin offset

        Duration: 2.8s, delay: 0.15s, ease: power3.inOut.

      - groupRef.rotation.y in useFrame updated to:
          currentProgress.current * PI * 4 + introSpinRef.current
        The introSpinRef term decays to 0 within the intro window and has no
        effect on normal scroll-driven rotation afterward.

    ENGINEERING NOTES
    -----------------

    [A] WHY ONE TWEEN PROXY INSTEAD OF SEPARATE TWEENS
        The first iteration used two separate GSAP tweens (one for position/FOV
        with power3.inOut, one for globe spin with power3.out). Different eases
        on different timelines caused timing drift -- the spin stopped before the
        camera reached rest, making them feel disconnected.
        Solution: collapse all properties into one gsap.to() call on one proxy
        object with one ease. GSAP evaluates the ease once per tick and applies
        the same normalized progress to every property simultaneously.

    [B] QUATERNION COUPLING
        The slerp factor proxy.t is animated by the same tween as proxy.x/y/z.
        This means the camera rotation always matches the camera position progress
        exactly -- they cannot desync even if frame timing is irregular.

    [C] FOV MOTION
        FOV transitions from 125deg (wide angle, "outside" perspective) to 100deg
        (standard inside-sphere viewing angle). The 25-degree change is perceptible
        as a lens-breathing effect that reinforces the sense of moving through space.
        updateProjectionMatrix() is called inside onUpdate every frame during the
        intro to apply the FOV change immediately.

---

    ─────────────────────────────────────────────────────────────────────
    Portfolio V8.2  |  SPYDEV  |  WebGPU + React 19 + Three.js TSL
    ─────────────────────────────────────────────────────────────────────
