import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import '../scss/cursor.scss';

interface CursorProps {
    // Shown next to the cursor while hovering a panel
    label?: string | null;
    sublabel?: string;
}

const Cursor: React.FC<CursorProps> = ({ label = null, sublabel }) => {
    const cursorRef = useRef<HTMLDivElement>(null);
    const ringRef = useRef<HTMLDivElement>(null);
    const crosshairRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = cursorRef.current;
        const crosshair = crosshairRef.current;
        if (!el || !crosshair) return;

        // Track mouse coordinates and current position
        const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        const pos = { x: mouse.x, y: mouse.y };
        const prevPos = { x: mouse.x, y: mouse.y };

        const setX = gsap.quickSetter(el, 'x', 'px');
        const setY = gsap.quickSetter(el, 'y', 'px');

        // quickTo reuses one tween per property instead of creating a new
        // tween every frame
        const crossX = gsap.quickTo(crosshair, 'x', { duration: 0.2, ease: 'power2.out' });
        const crossY = gsap.quickTo(crosshair, 'y', { duration: 0.2, ease: 'power2.out' });
        const crossRot = gsap.quickTo(crosshair, 'rotation', { duration: 0.25, ease: 'power2.out' });

        const onMouseMove = (e: MouseEvent) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        };
        window.addEventListener('mousemove', onMouseMove);

        const tick = () => {
            // Smooth lerp trailing
            pos.x += (mouse.x - pos.x) * 0.2;
            pos.y += (mouse.y - pos.y) * 0.2;

            setX(pos.x);
            setY(pos.y);

            // Crosshair leans toward the direction of motion
            const deltaX = pos.x - prevPos.x;
            const deltaY = pos.y - prevPos.y;
            const speed = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

            if (speed > 0.1) {
                const offsetDist = Math.min(speed * 0.8, 8);
                crossX((deltaX / speed) * offsetDist);
                crossY((deltaY / speed) * offsetDist);
                crossRot(Math.atan2(deltaY, deltaX) * (180 / Math.PI));
            } else {
                crossX(0);
                crossY(0);
                crossRot(0);
            }

            prevPos.x = pos.x;
            prevPos.y = pos.y;
        };

        gsap.ticker.add(tick);

        return () => {
            window.removeEventListener('mousemove', onMouseMove);
            gsap.ticker.remove(tick);
        };
    }, []);

    // Ring grows and the label slides in while a panel is hovered
    useEffect(() => {
        if (!ringRef.current) return;
        gsap.to(ringRef.current, {
            scale: label ? 1.9 : 1,
            duration: 0.45,
            ease: 'power3.out',
            overwrite: true,
        });
    }, [label]);

    return (
        <div ref={cursorRef} className={`cursor${label ? ' has-label' : ''}`}>
            <div ref={ringRef} className="cursor__ring">
                <div ref={crosshairRef} className="crosshair" />
            </div>
            <div className="cursor__label">
                <span className="cursor__label-title">{label}</span>
                {sublabel && <span className="cursor__label-sub">{sublabel}</span>}
            </div>
        </div>
    );
};

export default Cursor;
