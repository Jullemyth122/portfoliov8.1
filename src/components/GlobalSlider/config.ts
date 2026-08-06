import type { GlobeRowLayout } from './types';

export const TOTAL_PANELS = 46;
export const RADIUS = 50;

export const GLOBE_LAYOUT: GlobeRowLayout[] = [
    { count: 7, thetaCenter: Math.PI * 0.25 },
    { count: 10, thetaCenter: Math.PI * 0.375 },
    { count: 12, thetaCenter: Math.PI * 0.50 },
    { count: 10, thetaCenter: Math.PI * 0.625 },
    { count: 7, thetaCenter: Math.PI * 0.75 },
];
