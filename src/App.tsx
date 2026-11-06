import './app.scss';
import './scss/showgrid.scss';
import { useState, useRef, useCallback, useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import Cursor from './components/Cursor';
import * as THREE from 'three/webgpu';
import ShowcaseGrid from './components/GlobalSlider/ShowcaseGrid';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

// Import the new utility getter
import { getPanelData } from './utils/panelData';

const TOTAL_PANELS = 46;

// loading   → 2D loader composited over the (already rendering) sphere scene
// revealing → loader dissolves while the camera dives into the sphere
// ready     → intro finished, HUD + input live
type Phase = 'loading' | 'revealing' | 'ready';

function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [activePlane, setActivePlane] = useState<number | null>(null); // Opened card
  const [focusedPlane, setFocusedPlane] = useState<number | null>(null); // First-click card
  const [navAction, setNavAction] = useState<'prev' | 'next' | 'reset' | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  // Opened card, else focused card, else derive from scroll progress
  // (+1 offset since slice IDs are 0-indexed)
  const selectedId = activePlane ?? focusedPlane;
  const currentPanel = selectedId !== null
    ? selectedId + 1
    : Math.round(scrollProgress * (TOTAL_PANELS - 1)) + 1;

  const progressPct = `${(scrollProgress * 100).toFixed(0)}%`;
  const rotationRad = (scrollProgress * Math.PI * 4).toFixed(2);

  // Retrieves data for the clicked panel when active, or front panel when scrolling
  const activePanelInfo = getPanelData(currentPanel);

  const uiOverlayRef = useRef<HTMLDivElement>(null);

  // Stable callbacks: ShowcaseGrid is memoised, so the 46 slices no longer
  // re-render every time the HUD's scroll readout changes.
  const handleRevealStart = useCallback(() => setPhase('revealing'), []);
  const handleIntroComplete = useCallback(() => setPhase('ready'), []);
  const clearNavAction = useCallback(() => setNavAction(null), []);

  const handleClosePanel = useCallback(() => {
    // Clearing activePlane flies the camera back out (handled in ShowcaseGrid),
    // the same transition as clicking the zoomed panel again.
    // Focus is kept: closing steps back one stage, so the card peels and
    // sticks back into a lit, focused slot. Esc / empty click unfocuses.
    setIsZoomed(false);
    setActivePlane(null);
  }, []);

  // Browse panels without leaving the zoomed view — the camera flies
  // directly from card to card, and the neighbours re-arrange around it.
  const stepPanel = useCallback((step: number) => {
    if (activePlane === null) return;
    const next = (activePlane + step + TOTAL_PANELS) % TOTAL_PANELS;
    setActivePlane(next);
    setFocusedPlane(next);
  }, [activePlane]);

  // Clicking empty space steps back out of focus (never closes an open card)
  const handlePointerMissed = useCallback(() => {
    if (activePlane === null) setFocusedPlane(null);
  }, [activePlane]);

  useEffect(() => {
    if (phase !== 'ready') return;
    const onKey = (e: KeyboardEvent) => {
      if (activePlane !== null) {
        if (e.key === 'Escape') handleClosePanel();
        else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') stepPanel(1);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') stepPanel(-1);
      } else if (focusedPlane !== null) {
        if (e.key === 'Escape') setFocusedPlane(null);
        else if (e.key === 'Enter') {
          setActivePlane(focusedPlane);
          setIsZoomed(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, activePlane, focusedPlane, handleClosePanel, stepPanel]);

  const hoveredInfo = hoveredId !== null && activePlane === null ? getPanelData(hoveredId + 1) : null;
  // Tell the user what the next click will do
  const cursorSublabel = hoveredInfo
    ? (hoveredId === focusedPlane ? 'CLICK TO OPEN' : hoveredInfo.category)
    : undefined;

  // HUD arrives as the camera settles inside the sphere
  useGSAP(() => {
    if (phase !== 'revealing') return;

    gsap.timeline({ delay: 1.7, defaults: { ease: 'power3.out' } })
      .fromTo(
        '.ui-frame',
        { opacity: 0, scale: 1.035 },
        { opacity: 1, scale: 1, duration: 1.3, clearProps: 'opacity,transform' }
      )
      .fromTo(
        ['.ui-header', '.ui-index', '.ui-scroll-hint', '.ui-meta'],
        { opacity: 0, y: 14 },
        // clearProps hands opacity back to the stylesheet so the
        // .is-zoomed rules can hide the hint/meta again
        { opacity: 1, y: 0, duration: 0.9, stagger: 0.08, clearProps: 'opacity,transform' },
        '-=1.0'
      );
  }, { dependencies: [phase], scope: uiOverlayRef });

  return (
    <div className='main-elem'>
      <Cursor label={hoveredInfo?.title ?? null} sublabel={cursorSublabel} />

      {/*  Single WebGPU canvas: loader, reveal and sphere share one renderer  */}
      <div className="canvas-root">
        <Canvas
          flat
          dpr={typeof window !== 'undefined'
            ? Math.min(window.devicePixelRatio, 1.5)
            : 1}
          gl={async (props) => {
            const { canvas, ...rest } = props;
            const htmlCanvas = canvas as HTMLCanvasElement;
            const renderer = new THREE.WebGPURenderer({
              ...rest,
              powerPreference: 'high-performance',
              canvas: htmlCanvas,
              antialias: true,
            });
            await renderer.init();
            return renderer;
          }}
          camera={{ position: [0, 90, 50], fov: 125 }}
          onPointerMissed={handlePointerMissed}
        >
          <color attach="background" args={['#05080a']} />
          <ShowcaseGrid
            isZoomed={isZoomed}
            onZoomChange={setIsZoomed}
            onProgressChange={setScrollProgress}
            navAction={navAction}
            activePlane={activePlane}
            setActivePlane={setActivePlane}
            focusedPlane={focusedPlane}
            setFocusedPlane={setFocusedPlane}
            clearNavAction={clearNavAction}
            onRevealStart={handleRevealStart}
            onIntroComplete={handleIntroComplete}
            onHoverChange={setHoveredId}
          />
        </Canvas>
      </div>

      {/*  Dynamic Architectural UI Overlay  */}
      {phase !== 'loading' && (
        <div
          ref={uiOverlayRef}
          className={`showcase-ui${isZoomed ? ' is-zoomed' : ''}`}
        >
          {/* Architectural Viewfinder Grid Lines */}
          <div className="ui-frame">
            <div className="ui-frame__line ui-frame__line--top" />
            <div className="ui-frame__line ui-frame__line--bottom" />
            <div className="ui-frame__line ui-frame__line--left" />
            <div className="ui-frame__line ui-frame__line--right" />

            <span className="ui-frame__mark ui-frame__mark--tl">+</span>
            <span className="ui-frame__mark ui-frame__mark--tr">+</span>
            <span className="ui-frame__mark ui-frame__mark--bl">+</span>
            <span className="ui-frame__mark ui-frame__mark--br">+</span>
          </div>

          <header className="ui-header">
            <h1 className="ui-header__title">PORTFOLIO</h1>
          </header>

          <div className="ui-index">
            <div className="ui-index__display">
              <span className="ui-index__current">
                {String(currentPanel).padStart(2, '0')}
              </span>
              <span className="ui-index__separator">/</span>
              <span className="ui-index__total">{TOTAL_PANELS}</span>
            </div>
            <div className="ui-index__bar">
              <div
                className="ui-index__bar-fill"
                style={{ width: progressPct }}
              />
            </div>
          </div>

          <div className="ui-scroll-hint">
            <div className="ui-scroll-hint__line" />
            <div className="ui-scroll-hint__text">
              {focusedPlane === null ? (
                <>
                  <span>SCROLL TO NAVIGATE</span>
                  <small>CLICK TO FOCUS · AGAIN TO OPEN</small>
                </>
              ) : (
                // Scrolling is locked while a card is focused
                <>
                  <span>CLICK AGAIN TO OPEN</span>
                  <small>ESC OR CLICK EMPTY SPACE TO RELEASE</small>
                </>
              )}
            </div>
          </div>

          <div className="ui-meta">
            <div className="ui-meta__item">
              <span className="ui-meta__label">ROTATION</span>
              <span className="ui-meta__val">{rotationRad} RAD</span>
            </div>
            <div className="ui-meta__item">
              <span className="ui-meta__label">PROGRESS</span>
              <span className="ui-meta__val">{progressPct}</span>
            </div>
          </div>

          {/*  Zoomed panel drawer. Its frosted glass is rendered in WebGPU
              (see usePostProcessing) instead of a CSS backdrop-filter.  */}
          <aside className="ui-panel-info" aria-hidden={!isZoomed}>
            {/* Keyed by panel so the content re-animates on prev/next */}
            <div className="ui-panel-info__inner" key={currentPanel}>
              <div className="ui-panel-info__header">
                <span className="ui-panel-info__tag">
                  {activePanelInfo.tag}
                  <span className="ui-panel-info__category">{activePanelInfo.category}</span>
                </span>
                <button className="ui-panel-info__close" onClick={handleClosePanel}>
                  <span>CLOSE</span>
                  <span className="ui-panel-info__close-icon">✕</span>
                </button>
              </div>

              <h2 className="ui-panel-info__title">{activePanelInfo.title}</h2>

              <p className="ui-panel-info__body">{activePanelInfo.body}</p>

              <div className="ui-panel-info__grid">
                <div className="ui-panel-info__stat">
                  <span className="ui-panel-info__stat-label">CATEGORY</span>
                  <span className="ui-panel-info__stat-value">{activePanelInfo.category}</span>
                </div>
                <div className="ui-panel-info__stat">
                  <span className="ui-panel-info__stat-label">INDEX</span>
                  <span className="ui-panel-info__stat-value">
                    {String(currentPanel).padStart(2, '0')} / {TOTAL_PANELS}
                  </span>
                </div>
              </div>

              <nav className="ui-panel-info__nav">
                <button className="ui-panel-info__nav-btn" onClick={() => stepPanel(-1)}>
                  <span aria-hidden>←</span> PREV
                </button>
                <div className="ui-panel-info__track">
                  <div
                    className="ui-panel-info__track-fill"
                    style={{ width: `${(currentPanel / TOTAL_PANELS) * 100}%` }}
                  />
                </div>
                <button className="ui-panel-info__nav-btn" onClick={() => stepPanel(1)}>
                  NEXT <span aria-hidden>→</span>
                </button>
              </nav>

              <p className="ui-panel-info__hint">
                <kbd>ESC</kbd> close <span>·</span> <kbd>←</kbd><kbd>→</kbd> browse
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default App;