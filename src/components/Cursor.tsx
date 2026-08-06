import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import '../scss/cursor.scss';

const Cursor: React.FC = () => {
    const cursorRef = useRef<HTMLDivElement>(null);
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

        const onMouseMove = (e: MouseEvent) => {
            mouse.x = e.clientX;
            mouse.y = e.clientY;
        };
        window.addEventListener('mousemove', onMouseMove);

        const tick = () => {
            // Smooth lerp trailing
            pos.x += (mouse.x - pos.x) * 0.15;
            pos.y += (mouse.y - pos.y) * 0.15;

            setX(pos.x - el.offsetWidth / 2);
            setY(pos.y - el.offsetHeight / 2);

            // --- Velocity & Direction Calculations ---
            const deltaX = pos.x - prevPos.x;
            const deltaY = pos.y - prevPos.y;

            // Calculate movement speed (magnitude)
            const speed = Math.sqrt(deltaX * deltaX + deltaY * deltaY);

            // Calculate angle of motion (in degrees)
            const angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI);

            if (speed > 0.1) {
                // Offset amount proportional to speed (capped at max 8px shift)
                const offsetDist = Math.min(speed * 0.8, 8);
                const offsetX = (deltaX / (speed || 1)) * offsetDist;
                const offsetY = (deltaY / (speed || 1)) * offsetDist;

                // Rotate crosshair toward movement direction and push forward
                gsap.to(crosshair, {
                    x: offsetX,
                    y: offsetY,
                    rotation: angle,
                    duration: 0.15,
                    ease: 'power1.out',
                    overwrite: 'auto',
                });
            } else {
                // Return crosshair to center when movement stops
                gsap.to(crosshair, {
                    x: 0,
                    y: 0,
                    rotation: 0,
                    duration: 0.4,
                    ease: 'power2.out',
                    overwrite: 'auto',
                });
            }

            // Update previous coordinates for next frame
            prevPos.x = pos.x;
            prevPos.y = pos.y;
        };

        gsap.ticker.add(tick);

        // Hover interactions
        const links = document.querySelectorAll('.sp_r_h1 > .link');

        const onMouseEnter = () => {
            el.classList.add('hovered');
            gsap.to(el, { scale: 1.5, opacity: 0.8, duration: 0.3 });
        };

        const onMouseLeave = () => {
            el.classList.remove('hovered');
            gsap.to(el, { scale: 1, opacity: 1, duration: 0.3 });
        };

        links.forEach((link) => {
            link.addEventListener('mouseenter', onMouseEnter);
            link.addEventListener('mouseleave', onMouseLeave);
        });

        return () => {
            links.forEach((link) => {
                link.removeEventListener('mouseenter', onMouseEnter);
                link.removeEventListener('mouseleave', onMouseLeave);
            });
            window.removeEventListener('mousemove', onMouseMove);
            gsap.ticker.remove(tick);
        };
    }, []);

    return (
        <div ref={cursorRef} className="cursor">
            <div ref={crosshairRef} className="crosshair" />
        </div>
    );
};

export default Cursor;