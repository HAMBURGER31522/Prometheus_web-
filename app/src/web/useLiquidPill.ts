import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * Zachary Zhang `/blog/app-animation` Pattern g — GPU-only Liquid Stretching Selection Pill.
 * - Uses only `transform: translate3d(...) scaleX(...) scaleY(...)` (never animates width/left).
 * - Leading edge advances first while trailing edge follows, compressing height to 85% mid-flight.
 * - Interruptible mid-animation from current visual bounds; zero animation under Reduce Motion.
 */
export function useLiquidPill(
  containerRef: RefObject<HTMLElement | null>,
  pillRef: RefObject<HTMLElement | null>,
  activeSelector: string,
  deps: readonly unknown[],
) {
  const prevBox = useRef<{ x: number; w: number } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const pill = pillRef.current;
    if (!container || !pill) return;

    const sync = (animate: boolean) => {
      const selected = container.querySelector<HTMLElement>(activeSelector);
      if (!selected) {
        pill.style.opacity = "0";
        prevBox.current = null;
        return;
      }

      const nextX = selected.offsetLeft;
      const nextW = Math.max(1, selected.offsetWidth);
      pill.style.opacity = "1";
      pill.style.width = `${nextW}px`;
      pill.style.transformOrigin = "0 50%";
      pill.style.transform = `translate3d(${nextX}px, 0, 0) scale3d(1, 1, 1)`;

      const prev = prevBox.current;
      prevBox.current = { x: nextX, w: nextW };

      if (
        !animate ||
        !prev ||
        (Math.abs(prev.x - nextX) < 1 && Math.abs(prev.w - nextW) < 1) ||
        typeof pill.animate !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        return;
      }

      for (const anim of pill.getAnimations()) anim.cancel();

      const spanStart = Math.min(prev.x, nextX);
      const spanEnd = Math.max(prev.x + prev.w, nextX + nextW);
      const stretchW = Math.max(nextW, (spanEnd - spanStart) * 0.76);
      const midX = nextX > prev.x
        ? prev.x + (nextX - prev.x) * 0.34
        : nextX + (prev.x - nextX) * 0.22;

      const rootStyle = getComputedStyle(document.documentElement);
      const easing = rootStyle.getPropertyValue("--ease-continuity").trim();

      pill.animate(
        [
          { transform: `translate3d(${prev.x}px, 0, 0) scale3d(${(prev.w / nextW).toFixed(4)}, 1, 1)` },
          {
            transform: `translate3d(${midX.toFixed(1)}px, 0, 0) scale3d(${(stretchW / nextW).toFixed(4)}, 0.85, 1)`,
            offset: 0.42,
          },
          { transform: `translate3d(${nextX}px, 0, 0) scale3d(1, 1, 1)` },
        ],
        { duration: 260, ...(easing ? { easing } : {}) },
      );
    };

    sync(true);
    const observer = new ResizeObserver(() => sync(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, deps);
}
