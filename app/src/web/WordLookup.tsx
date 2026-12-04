import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { DictionaryLookup } from "./DictionaryLookup";

export function useWordLookup() {
  const [target, setTarget] = useState<{ word: string; trigger: HTMLElement; pinned?: boolean } | null>(null);
  const [dictionary, setDictionary] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const stopTimer = () => clearTimeout(timer.current);
  const close = (focus = false) => {
    stopTimer();
    if (focus) target?.trigger.focus({ preventScroll: true });
    setTarget(null);
  };
  useEffect(() => stopTimer, []);

  useLayoutEffect(() => {
    const panel = box.current;
    if (!target || !panel) return;
    const place = () => {
      const rect = target.trigger.getBoundingClientRect();
      // The opening transition scales the popup without changing the space it needs.
      const { offsetWidth: width, offsetHeight: height } = panel;
      const left = Math.max(8, Math.min(rect.left, innerWidth - width - 8));
      const below = rect.bottom + 8;
      const above = rect.top - height - 8;
      const top = Math.max(8, Math.min(below + height + 8 <= innerHeight || above < 8 ? below : above, innerHeight - height - 8));
      setPosition((position) => position.left === left && position.top === top ? position : { left, top });
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(panel);
    window.addEventListener("resize", place);
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [target]);
  useEffect(() => {
    if (!target) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target) && event.target !== target.trigger) close();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(true); };
    window.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", outside, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", outside, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [target]);

  const onLeave = () => {
    if (target?.pinned || !matchMedia("(hover: hover)").matches) return;
    stopTimer();
    timer.current = window.setTimeout(() => setTarget(null), 250);
  };
  const word = (token: string, text: string, key: number) =>
    <button className="word web-word" key={key} type="button" aria-haspopup="dialog"
      onMouseEnter={(event: MouseEvent<HTMLElement>) => {
        if (target?.pinned || !matchMedia("(hover: hover)").matches) return;
        const trigger = event.currentTarget;
        stopTimer();
        timer.current = window.setTimeout(() => setTarget({ word: token, trigger }), 300);
      }} onMouseLeave={onLeave}
      onClick={(event) => {
        stopTimer();
        setTarget({ word: token, trigger: event.currentTarget, pinned: true });
        const keyboard = event.detail === 0;
        if (keyboard) requestAnimationFrame(() => box.current?.querySelector("select")?.focus({ preventScroll: true }));
      }}>{text}</button>;
  const popup = target && createPortal(
    <div className="lookup web-lookup" role="dialog" aria-label="查词" ref={box} style={position}
      onMouseEnter={stopTimer} onMouseLeave={onLeave}
      onPointerDown={() => {
        stopTimer();
        setTarget((current) => current && !current.pinned ? { ...current, pinned: true } : current);
      }}>
      <div className="lookup-head"><strong lang="en">{target.word}</strong>
        <button className="btn quiet" type="button" aria-label="关闭查词" onClick={() => close(true)}>×</button>
      </div>
      <DictionaryLookup word={target.word} preference={dictionary} select={setDictionary} />
    </div>, document.body);
  return { word, popup };
}
