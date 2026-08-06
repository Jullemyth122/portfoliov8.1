import React, { useEffect, useState } from 'react';
import { gsap } from 'gsap';
import { drawLoaderUI } from './drawLoaderUI';

// Path updated based on your directory structure
import { Overlay } from './Overlay';

interface LoadersProps {
    onComplete?: () => void;
}

const Loaders: React.FC<LoadersProps> = ({ onComplete }) => {
    const [capturedCanvas, setCapturedCanvas] = useState<HTMLCanvasElement | null>(null);
    const [startPeel, setStartPeel] = useState<boolean>(false);

    useEffect(() => {
        const canvas = document.createElement('canvas');
        const dpr = window.devicePixelRatio || 2;
        canvas.width = window.innerWidth * dpr;
        canvas.height = window.innerHeight * dpr;

        const ctx = canvas.getContext('2d');
        if (ctx) ctx.scale(dpr, dpr);

        setCapturedCanvas(canvas);

        const progressObj = { value: 0 };
        const tl = gsap.to(progressObj, {
            value: 100,
            duration: 5.0,
            ease: 'sine.inOut',
            onUpdate: () => {
                drawLoaderUI(canvas, progressObj.value);
            },
            onComplete: () => {
                setStartPeel(true);
            }
        });

        return () => { tl.kill(); };
    }, []);

    return (<>
        <Overlay capturedCanvas={capturedCanvas} startPeel={startPeel} onComplete={onComplete} />
    </>)
}

export default Loaders