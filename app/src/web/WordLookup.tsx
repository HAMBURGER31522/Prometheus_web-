import { type CSSProperties, type MouseEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { DictionaryLookup, type WordContext } from "./DictionaryLookup";
import { listBuiltInDictionaries } from "./dictionaryPacks";
import "./wordLookup.css";

type Target = { word: string; trigger: HTMLElement; pinned?: boolean; instant?: boolean; context?: WordContext };
type Placement = { left: number; top: number; height: number; anchor: number; side: "above" | "below" };
type Point = { x: number; y: number };

const EDGE = 8;
const GAP = 10;
const PREFERRED_HEIGHT = 344;
const MIN_HEIGHT = 212;
const EXIT_MS = 140;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function place(trigger: HTMLElement, panel: HTMLDivElement): Placement {
  const rect = trigger.getBoundingClientRect();
  const width = panel.offsetWidth;
  const anchorX = rect.left + rect.width / 2;
  const below = innerHeight - EDGE - rect.bottom - GAP;
  const above = rect.top - GAP - EDGE;
  const side = below < PREFERRED_HEIGHT && above > below ? "above" : "below";
  const room = side === "above" ? above : below;
  const height = Math.min(innerHeight - 2 * EDGE, clamp(room, MIN_HEIGHT, PREFERRED_HEIGHT));
  const left = clamp(anchorX - width * 0.34, EDGE, innerWidth - width - EDGE);
  const top = clamp(side === "above" ? rect.top - GAP - height : rect.bottom + GAP, EDGE, innerHeight - height - EDGE);
  return { left, top, height, anchor: clamp(anchorX - left, 18, width - 18), side };
}

/** Zachary Zhang Module 4: Safe-triangle check so diagonal cursor travel into the popover never dismisses it. */
function pointInSafeCorridor(point: Point, origin: Point, rect: DOMRect, side: "above" | "below"): boolean {
  const pad = 16;
  const a: Point = origin;
  const b: Point = { x: rect.left - pad, y: side === "below" ? rect.top + pad : rect.bottom - pad };
  const c: Point = { x: rect.right + pad, y: side === "below" ? rect.top + pad : rect.bottom - pad };
  const sign = (p1: Point, p2: Point, p3: Point) =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = sign(point, a, b);
  const d2 = sign(point, b, c);
  const d3 = sign(point, c, a);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

export function useWordLookup(noteMeta?: { noteId: string; noteTitle: string }) {
  const dialogId = useId();
  const [target, setTarget] = useState<Target | null>(null);
  const [closing, setClosing] = useState(false);
  const [dictionary, setDictionary] = useState(() => {
    try {
      return localStorage.getItem("prometheus.dictionary.pref") ?? "";
    } catch {
      return "";
    }
  });
  const box = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef(0);
  const exitTimer = useRef(0);
  const exitPoint = useRef<Point>({ x: 0, y: 0 });
  const [position, setPosition] = useState<Placement>({
    left: EDGE, top: EDGE, height: PREFERRED_HEIGHT, anchor: 24, side: "below",
  });
  const cancelHover = () => clearTimeout(hoverTimer.current);

  const selectDictionary = (next: string) => {
    setDictionary(next);
    try {
      if (next) localStorage.setItem("prometheus.dictionary.pref", next);
      else localStorage.removeItem("prometheus.dictionary.pref");
    } catch {
      /* ignore */
    }
  };

  const close = (focus = false) => {
    cancelHover();
    if (!target || closing) return;
    if (focus) target.trigger.focus({ preventScroll: true });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTarget(null);
      return;
    }
    setClosing(true);
    exitTimer.current = window.setTimeout(() => {
      setTarget(null);
      setClosing(false);
    }, EXIT_MS);
  };

  const show = (next: Target) => {
    clearTimeout(exitTimer.current);
    setClosing(false);
    setTarget(next);
  };

  useEffect(() => {
    void listBuiltInDictionaries().catch(() => {});
    return () => {
      clearTimeout(hoverTimer.current);
      clearTimeout(exitTimer.current);
    };
  }, []);

  useLayoutEffect(() => {
    const panel = box.current;
    if (!target || !panel) return;
    const trigger = target.trigger;
    const update = () => setPosition(place(trigger, panel));
    update();
    trigger.dataset.lookupAnchor = "true";
    trigger.setAttribute("aria-expanded", "true");
    window.addEventListener("resize", update);
    return () => {
      delete trigger.dataset.lookupAnchor;
      trigger.setAttribute("aria-expanded", "false");
      window.removeEventListener("resize", update);
    };
  }, [target]);

  useEffect(() => {
    if (!target || closing) return;
    const scroller = target.trigger.closest<HTMLElement>(".scroll");
    const startScrollTop = scroller?.scrollTop ?? 0;
    const onPointerOutside = (event: Event) => {
      const node = event.target;
      if (node instanceof Node && !box.current?.contains(node) && node !== target.trigger) close();
    };
    const onScroll = (event: Event) => {
      const node = event.target;
      if (node instanceof Node && box.current?.contains(node)) return;
      if (scroller && node === scroller && Math.abs(scroller.scrollTop - startScrollTop) <= 6) return;
      if (node === document || node === document.documentElement) return;
      close();
    };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(true); };
    const trackCorridor = (event: PointerEvent) => {
      if (target.pinned || !box.current) return;
      const rect = box.current.getBoundingClientRect();
      const pt = { x: event.clientX, y: event.clientY };
      if (box.current.contains(event.target as Node) || pointInSafeCorridor(pt, exitPoint.current, rect, position.side)) {
        cancelHover();
      }
    };
    window.addEventListener("pointerdown", onPointerOutside);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", key);
    window.addEventListener("pointermove", trackCorridor, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onPointerOutside);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointermove", trackCorridor);
    };
  }, [target, closing, position.side]);

  const onLeave = (event?: MouseEvent) => {
    cancelHover();
    if (!target || target.pinned || closing || !matchMedia("(hover: hover)").matches) return;
    if (event) exitPoint.current = { x: event.clientX, y: event.clientY };
    hoverTimer.current = window.setTimeout(() => close(), 220);
  };

  const word = (token: string, text: string, key: number, segmentCtx?: Omit<WordContext, "noteId" | "noteTitle">) => (
    <button
      className="word web-word"
      key={key}
      type="button"
      aria-haspopup="dialog"
      aria-expanded={false}
      aria-controls={dialogId}
      onMouseEnter={(event: MouseEvent<HTMLElement>) => {
        if (target?.pinned || !matchMedia("(hover: hover)").matches) return;
        const trigger = event.currentTarget;
        cancelHover();
        const alreadyWarm = Boolean(target && !closing);
        if (alreadyWarm) {
          show({
            word: token,
            trigger,
            instant: true,
            context: { ...noteMeta, ...segmentCtx },
          });
          return;
        }
        hoverTimer.current = window.setTimeout(() => show({
          word: token,
          trigger,
          context: { ...noteMeta, ...segmentCtx },
        }), 200);
      }}
      onMouseLeave={onLeave}
      onClick={(event) => {
        cancelHover();
        if (target?.pinned && !closing && event.currentTarget === target.trigger) {
          close(true);
          return;
        }
        show({
          word: token,
          trigger: event.currentTarget,
          pinned: true,
          context: { ...noteMeta, ...segmentCtx },
        });
        if (event.detail === 0) {
          requestAnimationFrame(() => {
            box.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
          });
        }
      }}
    >
      {text}
    </button>
  );

  const style = {
    left: position.left,
    top: position.top,
    height: position.height,
    "--lookup-origin-x": `${position.anchor}px`,
  } as CSSProperties;

  const popup = target && createPortal(
    <div
      id={dialogId}
      className="lookup web-lookup"
      data-proximity=""
      role="dialog"
      aria-label="查词"
      ref={box}
      style={style}
      inert={closing}
      data-side={position.side}
      data-instant={target.instant || undefined}
      data-state={closing ? "closing" : "open"}
      onMouseEnter={cancelHover}
      onMouseLeave={onLeave}
      onPointerDown={() => {
        cancelHover();
        setTarget((current) => current && !current.pinned ? { ...current, pinned: true } : current);
      }}
    >
      <DictionaryLookup
        word={target.word}
        context={target.context}
        preference={dictionary}
        select={selectDictionary}
        close={() => close(true)}
      />
    </div>,
    document.body,
  );
  return { word, popup };
}
