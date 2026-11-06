export const MOBILE_BREAKPOINT = 768;

// Width of the info drawer in CSS pixels.
// Keep in sync with `.ui-panel-info { width }` in scss/showgrid.scss.
export function getDrawerWidth(viewportWidth: number): number {
  if (viewportWidth <= MOBILE_BREAKPOINT) return viewportWidth;
  return Math.min(Math.max(360, viewportWidth * 0.34), 520);
}

// Fraction of the screen the drawer covers on the right. On mobile the drawer
// is full-screen, so the 3D framing ignores it (returns 0).
export function getDrawerFraction(viewportWidth: number): number {
  if (viewportWidth <= MOBILE_BREAKPOINT) return 0;
  return getDrawerWidth(viewportWidth) / viewportWidth;
}
