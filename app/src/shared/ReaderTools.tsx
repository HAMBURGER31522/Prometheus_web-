import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { parseCustomZoom, stepZoom } from "./zoom";

export const ToolsSlot = createContext<HTMLElement | null>(null);

export function ReaderTools({ children }: { children: ReactNode }) {
  const slot = useContext(ToolsSlot);
  return slot ? createPortal(children, slot) : null;
}

const ZOOM_KEY = "prometheus.zoom";
const ZoomContext = createContext<{ zoom: number; setZoom: (value: number) => void }>({
  zoom: 1,
  setZoom: () => undefined,
});

export function ZoomProvider({ children }: { children: ReactNode }) {
  const [zoom, setZoomState] = useState(() => {
    try {
      return Number(localStorage.getItem(ZOOM_KEY)) || 1;
    } catch {
      return 1;
    }
  });
  const setZoom = (value: number) => {
    setZoomState(value);
    try {
      localStorage.setItem(ZOOM_KEY, String(value));
    } catch {
      /* ignore storage restrictions */
    }
  };
  return <ZoomContext value={{ zoom, setZoom }}>{children}</ZoomContext>;
}

export const useZoom = () => useContext(ZoomContext);

/** A− [100% click-to-edit] A+, plus Ctrl+= / Ctrl+- / Ctrl+0 while a reader is open. */
export function ZoomControls({ shortcuts = true }: { shortcuts?: boolean } = {}) {
  const { zoom, setZoom } = useZoom();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const openedAtRef = useRef(0);

  useEffect(() => {
    if (!shortcuts) return;
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey) return;
      const direction = event.key === "=" || event.key === "+" ? 1 : event.key === "-" ? -1 : event.key === "0" ? 0 : null;
      if (direction === null) return;
      event.preventDefault();
      setZoom(stepZoom(zoom, direction));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commitDraft = () => {
    setZoom(parseCustomZoom(draft, zoom));
    setEditing(false);
  };

  return (
    <div className="zoom" role="group" aria-label="正文缩放">
      <button type="button" className="btn quiet small" aria-label="缩小正文" onClick={() => setZoom(stepZoom(zoom, -1))}>
        A−
      </button>
      {editing ? (
        <span
          className="zoom-edit-wrap"
          onPointerDown={(event) => {
            if (event.detail >= 2 || performance.now() - openedAtRef.current < 360) {
              event.preventDefault();
              setZoom(1);
              setEditing(false);
            }
          }}
        >
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            className="zoom-input"
            aria-label="输入缩放百分比"
            value={draft}
            onChange={(event) => setDraft(event.target.value.replace(/[^\d%]/g, "").slice(0, 4))}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commitDraft();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setEditing(false);
              } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                event.preventDefault();
                const delta = event.key === "ArrowUp" ? 5 : -5;
                const base = Number(draft.replace(/%/g, "")) || Math.round(zoom * 100);
                const next = parseCustomZoom(String(base + delta), zoom);
                setZoom(next);
                setDraft(String(Math.round(next * 100)));
              }
            }}
          />
          <span className="zoom-unit" aria-hidden="true">%</span>
        </span>
      ) : (
        <button
          type="button"
          className="zoom-level"
          data-testid="zoom-level"
          title="单击输入自定义比例（50%–200%），双击恢复 100%"
          onClick={() => {
            openedAtRef.current = performance.now();
            setDraft(String(Math.round(zoom * 100)));
            setEditing(true);
          }}
          onDoubleClick={(event) => {
            event.preventDefault();
            setEditing(false);
            setZoom(1);
          }}
        >
          {Math.round(zoom * 100)}%
        </button>
      )}
      <button type="button" className="btn quiet small" aria-label="放大正文" onClick={() => setZoom(stepZoom(zoom, 1))}>
        A+
      </button>
    </div>
  );
}
