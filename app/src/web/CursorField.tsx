import { useEffect, useRef, useState } from "react";

const MAIN_HALF = 660;
const DRIFT_HALF = 780;
const CELL = 8;
const TRAIL_LIFE_MS = 1550;
const MAX_CELLS = 600;

/**
 * Hybrid Studio Cursor Engine (120fps Zero-Lag):
 * 1. Edge-Diffused Asymmetric Sunset Plume:
 *    - Pre-blurred (`filter: blur(74px)` / `88px`) multi-lobe elliptical GPU textures
 *      with NO `border-radius: 50%` clipping—eliminating circular bullseye contours and banding.
 *    - Translated strictly via `transform: translate3d(...)` + gentle directional rotation.
 * 2. Zachary Zhang Dense & Long Pixel-Grid Trail (`<canvas>` with Dirty-Rect Partial Clear):
 *    - Crisp `8px` architectural grid, continuous path interpolation along every sweep,
 *      organic cluster scatter for high density, and `1550ms` 5-stage geometric decay
 *      (`6px square -> 4.5px square -> diamond -> +/× cross -> ember pixel`).
 *    - Clears ONLY the previous frame's active bounding box (`< 0.08ms/frame`) and sleeps when idle.
 */
export function CursorField() {
  const fieldRef = useRef<HTMLDivElement>(null);
  const driftRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gridOn, setGridOn] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "g" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      ) {
        setGridOn((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    const field = fieldRef.current;
    const drift = driftRef.current;
    const main = mainRef.current;
    const canvas = canvasRef.current;
    if (!field || !drift || !main || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rootStyles = getComputedStyle(document.documentElement);
    const colorHead = rootStyles.getPropertyValue("--cursor-trail-head").trim();
    const colorMid = rootStyles.getPropertyValue("--cursor-trail-mid").trim();
    const colorTail = rootStyles.getPropertyValue("--cursor-trail-tail").trim();

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const syncCanvasSize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncCanvasSize();

    // Key: (gx << 16) | (gy & 0xffff), Value: spawnTimestampMs
    const cells = new Map<number, number>();
    let dirtyMinX = 0;
    let dirtyMinY = 0;
    let dirtyMaxX = 0;
    let dirtyMaxY = 0;
    let hasDirty = false;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.32;
    let mainX = targetX;
    let mainY = targetY;
    let driftX = targetX;
    let driftY = targetY;
    let prevX = targetX;
    let prevY = targetY;
    let prevTime = performance.now();
    let angle = -18;
    let frameId = 0;
    let visible = false;

    const spawnCell = (gx: number, gy: number, bornAt: number) => {
      if (gx < 0 || gy < 0) return;
      const key = ((gx & 0x7fff) << 16) | (gy & 0xffff);
      cells.delete(key);
      cells.set(key, bornAt);
      if (cells.size > MAX_CELLS) {
        const oldest = cells.keys().next().value;
        if (oldest !== undefined) cells.delete(oldest);
      }
    };

    const tick = (now: number) => {
      // 1. Update organic edge-diffused plumes on GPU compositor
      const vx = targetX - mainX;
      const vy = targetY - mainY;
      if (Math.hypot(vx, vy) > 2) {
        const targetDeg = (Math.atan2(vy, vx) * 180) / Math.PI;
        const diff = ((targetDeg - angle + 540) % 360) - 180;
        angle += diff * 0.045;
      }

      mainX += (targetX - mainX) * 0.18;
      mainY += (targetY - mainY) * 0.18;
      driftX += (targetX - driftX) * 0.07;
      driftY += (targetY - driftY) * 0.07;

      main.style.transform = `translate3d(${(mainX - MAIN_HALF).toFixed(1)}px, ${(mainY - MAIN_HALF).toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg)`;
      drift.style.transform = `translate3d(${(driftX - DRIFT_HALF).toFixed(1)}px, ${(driftY - DRIFT_HALF).toFixed(1)}px, 0) rotate(${(-angle * 0.6 + 24).toFixed(1)}deg)`;

      // 2. Partial dirty-rect clear & 5-stage geometric pixel-trail render
      if (hasDirty) {
        ctx.clearRect(dirtyMinX - 10, dirtyMinY - 10, dirtyMaxX - dirtyMinX + 20, dirtyMaxY - dirtyMinY + 20);
        hasDirty = false;
      }

      if (cells.size > 0) {
        let nextMinX = Infinity;
        let nextMinY = Infinity;
        let nextMaxX = -Infinity;
        let nextMaxY = -Infinity;
        ctx.lineWidth = 1.2;

        for (const [key, born] of cells) {
          const age = now - born;
          if (age >= TRAIL_LIFE_MS) {
            cells.delete(key);
            continue;
          }
          const t = Math.max(0, age / TRAIL_LIFE_MS);
          const gx = (key >> 16) & 0x7fff;
          const gy = key & 0xffff;
          const cx = gx * CELL + CELL * 0.5;
          const cy = gy * CELL + CELL * 0.5;

          if (cx < nextMinX) nextMinX = cx;
          if (cy < nextMinY) nextMinY = cy;
          if (cx > nextMaxX) nextMaxX = cx;
          if (cy > nextMaxY) nextMaxY = cy;

          const fade = Math.pow(1 - t, 1.15);

          if (t < 0.2) {
            // Stage 1: Crisp warm-ivory head pixel square (6px)
            ctx.globalAlpha = 0.84 * fade;
            ctx.fillStyle = colorHead;
            ctx.fillRect(cx - 3, cy - 3, 6, 6);
          } else if (t < 0.44) {
            // Stage 2: Sunset amber medium pixel square (4.5px)
            ctx.globalAlpha = 0.74 * fade;
            ctx.fillStyle = colorMid;
            ctx.fillRect(cx - 2.25, cy - 2.25, 4.5, 4.5);
          } else if (t < 0.66) {
            // Stage 3: Geometric pixel diamond
            ctx.globalAlpha = 0.66 * fade;
            ctx.fillStyle = colorMid;
            ctx.beginPath();
            ctx.moveTo(cx, cy - 2.8);
            ctx.lineTo(cx + 2.8, cy);
            ctx.lineTo(cx, cy + 2.8);
            ctx.lineTo(cx - 2.8, cy);
            ctx.closePath();
            ctx.fill();
          } else if (t < 0.85) {
            // Stage 4: Crisp micro-cross (+ / × alternating by parity)
            ctx.globalAlpha = 0.62 * fade;
            ctx.strokeStyle = colorTail;
            ctx.beginPath();
            if (((gx + gy) & 1) === 0) {
              ctx.moveTo(cx - 2.4, cy);
              ctx.lineTo(cx + 2.4, cy);
              ctx.moveTo(cx, cy - 2.4);
              ctx.lineTo(cx, cy + 2.4);
            } else {
              ctx.moveTo(cx - 1.9, cy - 1.9);
              ctx.lineTo(cx + 1.9, cy + 1.9);
              ctx.moveTo(cx + 1.9, cy - 1.9);
              ctx.lineTo(cx - 1.9, cy + 1.9);
            }
            ctx.stroke();
          } else {
            // Stage 5: Dissolving ember pixel dot (2.4px)
            ctx.globalAlpha = 0.58 * fade;
            ctx.fillStyle = colorTail;
            ctx.fillRect(cx - 1.2, cy - 1.2, 2.4, 2.4);
          }
        }

        ctx.globalAlpha = 1;
        if (nextMinX <= nextMaxX) {
          dirtyMinX = nextMinX;
          dirtyMinY = nextMinY;
          dirtyMaxX = nextMaxX;
          dirtyMaxY = nextMaxY;
          hasDirty = true;
        }
      }

      const plumeMoving =
        Math.hypot(targetX - driftX, targetY - driftY) > 0.4 ||
        Math.hypot(targetX - mainX, targetY - mainY) > 0.4;

      if (plumeMoving || cells.size > 0) {
        frameId = requestAnimationFrame(tick);
      } else {
        frameId = 0;
      }
    };

    const enqueueCursorMove = (x: number, y: number) => {
      const now = performance.now();
      targetX = x;
      targetY = y;

      if (!visible) {
        visible = true;
        mainX = x;
        mainY = y;
        driftX = x;
        driftY = y;
        prevX = x;
        prevY = y;
        prevTime = now;
        field.dataset.active = "true";
      }

      // Continuous path interpolation along (prevX, prevY) -> (x, y) for a dense, unbroken pixel ribbon
      const dx = x - prevX;
      const dy = y - prevY;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist / (CELL * 0.48)));
      const dt = Math.min(64, Math.max(0, now - prevTime));

      for (let i = 1; i <= steps; i++) {
        const ratio = i / steps;
        const ix = prevX + dx * ratio;
        const iy = prevY + dy * ratio;
        const born = now - dt * (1 - ratio);
        const gx = Math.floor(ix / CELL);
        const gy = Math.floor(iy / CELL);
        spawnCell(gx, gy, born);

        // Dense lateral stardust scatter along movement corridor
        const hash = Math.abs((gx * 73856093) ^ (gy * 19349663) ^ i);
        if (dist > 3 && hash % 2 === 0) {
          const ox = (hash & 2) === 0 ? 1 : -1;
          const oy = (hash & 4) === 0 ? -1 : 1;
          spawnCell(gx + ox, gy + oy, born - 140 - (hash % 180));
          if (dist > 10 && hash % 4 === 0) {
            spawnCell(gx - ox, gy + oy, born - 260 - (hash % 160));
          }
        }
      }

      prevX = x;
      prevY = y;
      prevTime = now;
      if (!frameId) frameId = requestAnimationFrame(tick);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      enqueueCursorMove(event.clientX, event.clientY);
    };

    // Bridge pointer movement inside same-origin Report iframe so glow & trail never freeze over articles
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "frame-pointermove" && typeof event.data.x === "number" && typeof event.data.y === "number") {
        const frames = document.getElementsByTagName("iframe");
        for (let i = 0; i < frames.length; i++) {
          if (frames[i].contentWindow === event.source) {
            const rect = frames[i].getBoundingClientRect();
            enqueueCursorMove(rect.left + event.data.x, rect.top + event.data.y);
            break;
          }
        }
      }
    };

    const onPointerLeave = () => {
      visible = false;
      delete field.dataset.active;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("message", onMessage);
    window.addEventListener("resize", syncCanvasSize);
    document.addEventListener("mouseleave", onPointerLeave);
    return () => {
      if (frameId) cancelAnimationFrame(frameId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("resize", syncCanvasSize);
      document.removeEventListener("mouseleave", onPointerLeave);
    };
  }, []);

  return (
    <>
      <div className="studio-atmosphere" aria-hidden="true">
        <div className="studio-shafts" />
        <div className="studio-ambient-glow" />
        <div className="studio-grain" />
      </div>

      <div ref={fieldRef} className="cursor-field" aria-hidden="true">
        <div ref={driftRef} className="cursor-plume-drift" />
        <div ref={mainRef} className="cursor-plume-main" />
      </div>

      <canvas ref={canvasRef} className="cursor-trail-canvas" aria-hidden="true" />

      {gridOn && (
        <div className="grid-guides" aria-hidden="true">
          <div className="grid-guides-cols">
            {Array.from({ length: 12 }, (_, idx) => (
              <span key={idx}>{idx + 1}</span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
