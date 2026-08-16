import './app.scss';
import './scss/showgrid.scss';
import { useState, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import Cursor from './components/Cursor';
import * as THREE from 'three/webgpu';
import Loaders from './components/Loader/Loaders';
import ShowcaseGrid from './components/GlobalSlider/ShowcaseGrid';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';

// Import the new utility getter
import { getPanelData } from './utils/panelData';

const TOTAL_PANELS = 46;

function App() {
  const [isLoading, setIsLoading] = useState(true);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isZoomed, setIsZoomed] = useState(false);
  const [activePlane, setActivePlane] = useState<number | null>(null); // Add state here
  const [navAction, setNavAction] = useState<'prev' | 'next' | 'reset' | null>(null);

  // If a plane is clicked, use its ID; otherwise calculate panel based on scroll progress
  const currentPanel = activePlane !== null
    ? activePlane + 1  // +1 offset since slice IDs are 0-indexed (0 to 45)
    : Math.round(scrollProgress * (TOTAL_PANELS - 1)) + 1;

  const progressPct = `${(scrollProgress * 100).toFixed(0)}%`;
  const rotationRad = (scrollProgress * Math.PI * 4).toFixed(2);

  // Retrieves data for the clicked panel when active, or front panel when scrolling
  const activePanelInfo = getPanelData(currentPanel);

  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const uiOverlayRef = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    if (isLoading) return;

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.to(canvasContainerRef.current, {
      opacity: 1,
      scale: 1,
      duration: 1.4,
      ease: 'power2.out',
    })
      .to(
        uiOverlayRef.current,
        {
          opacity: 1,
          duration: 0.8,
        },
        '-=0.8'
      )
      .fromTo(
        ['.ui-header', '.ui-index', '.ui-scroll-hint', '.ui-meta', '.ui-frame'],
        { opacity: 0 },
        { opacity: 1, duration: 1.0, stagger: 0.1 },
        '-=0.6'
      );
  }, [isLoading]);

  return (
    <div className='main-elem'>
      <Cursor />

      {/*  Loader  */}
      {isLoading && (
        <Canvas
          style={{ position: 'fixed', inset: 0, zIndex: 200 }}
          gl={async (props) => {
            const { canvas, ...rest } = props;
            const htmlCanvas = canvas as HTMLCanvasElement;
            const renderer = new THREE.WebGPURenderer({
              ...rest,
              powerPreference: 'high-performance',
              canvas: htmlCanvas,
            });
            await renderer.init();
            return renderer;
          }}
        >
          <Loaders onComplete={() => setIsLoading(false)} />
        </Canvas>
      )}

      {/*  Main 3D Canvas Container  */}
      <div
        ref={canvasContainerRef}
        style={{
          width: '100vw',
          height: '100vh',
          position: 'fixed',
          top: 0,
          left: 0,
          zIndex: 1,
          opacity: 0,
          willChange: 'opacity, transform',
        }}
      >
        <Canvas
          flat
          dpr={2}
          gl={async (props) => {
            const { canvas, ...rest } = props;
            const htmlCanvas = canvas as HTMLCanvasElement;
            const renderer = new THREE.WebGPURenderer({
              ...rest,
              powerPreference: 'high-performance',
              canvas: htmlCanvas,
              antialias: true,
            });

            const width = htmlCanvas.clientWidth || window.innerWidth;
            const height = htmlCanvas.clientHeight || window.innerHeight;

            renderer.setSize(width, height, false);
            await renderer.init();

            return renderer;
          }}
          camera={{ position: [0, 90, 50], fov: 80 }}
        >
          <color attach="background" args={['#05080a']} />
          {!isLoading && (
            <ShowcaseGrid
              isZoomed={isZoomed}
              onZoomChange={setIsZoomed}
              onProgressChange={setScrollProgress}
              navAction={navAction}
              activePlane={activePlane}
              setActivePlane={setActivePlane}
              clearNavAction={() => setNavAction(null)}
            />
          )}
        </Canvas>
      </div>

      {/*  Dynamic Architectural UI Overlay  */}
      {!isLoading && (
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
              <span>SCROLL TO NAVIGATE</span>
              <small>CLICK PANEL TO EXPAND</small>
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

          {/*  Dynamic Zoomed Panel Info View  */}
          <aside className="ui-panel-info">
            <div className="ui-panel-info__header">
              <span className="ui-panel-info__tag">
                {activePanelInfo.tag || `PANEL ${String(currentPanel).padStart(2, '0')}`}
              </span>
              <button
                className="ui-panel-info__close"
                onClick={() => {
                  setIsZoomed(false);
                  // Do NOT reset activePlane here — the slice's isZoomedUniform
                  // and camera restore are handled inside SphereSlice handlePointerDown.
                  // Closing the side panel should just hide the UI overlay.
                }}
              >
                <span>CLOSE</span>
                <span className="ui-panel-info__close-icon">✕</span>
              </button>
            </div>

            {/* Dynamic Title */}
            <h2 className="ui-panel-info__title">{activePanelInfo.title}</h2>

            {/* Dynamic Body */}
            <p className="ui-panel-info__body">{activePanelInfo.body}</p>

            <div className="ui-panel-info__grid">
              <div className="ui-panel-info__stat">
                <span className="ui-panel-info__stat-label">INDEX</span>
                <span className="ui-panel-info__stat-value">
                  {String(currentPanel).padStart(2, '0')} / {TOTAL_PANELS}
                </span>
              </div>
              <div className="ui-panel-info__stat">
                <span className="ui-panel-info__stat-label">ROTATION</span>
                <span className="ui-panel-info__stat-value">{rotationRad} RAD</span>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default App;