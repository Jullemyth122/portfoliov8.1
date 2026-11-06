import { useRef, useEffect } from "react";
import type React from "react";
import { TOTAL_PANELS } from "../config";

interface UseVirtualScrollParams {
  // True while a card is open or focused: scrolling would rotate the card
  // (and the light pinned to it) away from the centre of the view
  locked: boolean;
  navAction?: "prev" | "next" | "reset" | null;
  clearNavAction?: () => void;
  // False during the intro so early wheel/touch input can't fight the camera
  enabledRef?: React.RefObject<boolean>;
}

export function useVirtualScroll({
  locked,
  navAction,
  clearNavAction,
  enabledRef,
}: UseVirtualScrollParams) {
  const targetProgress = useRef(0);
  const currentProgress = useRef(0);
  const isInteracting = useRef(false);
  const touchStartPos = useRef(0);

  // Handle UI button triggers (Prev, Next, Reset)
  useEffect(() => {
    if (!navAction) return;

    const STEP = 1 / (TOTAL_PANELS - 1);

    if (navAction === "reset") {
      targetProgress.current = 0;
    } else if (navAction === "prev") {
      targetProgress.current = Math.max(0, targetProgress.current - STEP);
    } else if (navAction === "next") {
      targetProgress.current = Math.min(1, targetProgress.current + STEP);
    }

    clearNavAction?.();
  }, [navAction, clearNavAction]);

  // Native Wheel & Touch Event Listeners (Clamped [0, 1] bounds)
  useEffect(() => {
    const handleWheel = (e: WheelEvent) => {
      if (locked || enabledRef?.current === false) return;
      targetProgress.current = Math.max(
        0,
        Math.min(1, targetProgress.current + e.deltaY * 0.0005),
      );
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (locked || enabledRef?.current === false) return;
      isInteracting.current = true;
      touchStartPos.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isInteracting.current || locked) return;
      const currentY = e.touches[0].clientY;
      const deltaY = touchStartPos.current - currentY;
      touchStartPos.current = currentY;
      targetProgress.current = Math.max(
        0,
        Math.min(1, targetProgress.current + deltaY * 0.0015),
      );
    };

    const handleTouchEnd = () => {
      isInteracting.current = false;
    };

    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", handleTouchEnd);

    return () => {
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
    };
  }, [locked, enabledRef]);

  return {
    targetProgress,
    currentProgress,
  };
}
