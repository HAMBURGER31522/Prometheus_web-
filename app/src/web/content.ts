import { useEffect, useState } from "react";

export const views = {
  report: "文章总结",
  mindmap: "思维导图",
  subtitles: "字幕",
} as const;

export type View = keyof typeof views;
export type Resource = View | "markdown" | "coverage" | "outline" | "outlineHtml" | "raw" | "srt" | "txt" | "rawSrt" | "rawTxt";

export interface ChapterSummary {
  title: string;
  time?: number;
}

export interface NodeSummary {
  label: string;
  path: string;
  summary?: string;
  time?: number;
}

export interface Note {
  id: string;
  title: string;
  date: string;
  category: string;
  tags: string[];
  description?: string;
  source?: string;
  uploader?: string;
  duration_s?: number;
  href: string;
  resources: Partial<Record<Resource, string>>;
  chapters?: ChapterSummary[];
  nodes?: NodeSummary[];
}

export function itemHref(id: string, view: View, at?: number, raw = false) {
  const params = new URLSearchParams();
  if (at !== undefined) params.set("t", String(at));
  if (view === "subtitles" && raw) params.set("raw", "1");
  return `/#/items/${id}/${view}${params.size ? `?${params}` : ""}`;
}

export function readRoute() {
  const hash = location.hash.slice(1);
  if (!hash || hash === "/library") return { kind: "library" } as const;
  const [path, search] = hash.split("?", 2);
  const match = /^\/items\/([a-z0-9-]+)\/([^/]+)$/.exec(path);
  if (!match) return { kind: "unknown" } as const;
  const params = new URLSearchParams(search);
  const time = params.get("t");
  const at = time !== null && /^\d+(\.\d+)?$/.test(time) && Number.isFinite(Number(time)) ? Number(time) : undefined;
  return { kind: "item", id: match[1], view: match[2], at, raw: params.get("raw") === "1" } as const;
}

const MAX_RESOURCE_CACHE = 48;
const resourceCache = new Map<string, unknown>();
const inflightRequests = new Map<string, Promise<unknown>>();

function cacheKey(url: string, format: "json" | "text") {
  return `${format}:${url}`;
}

function storeCachedResource(key: string, value: unknown) {
  if (resourceCache.has(key)) resourceCache.delete(key);
  resourceCache.set(key, value);
  if (resourceCache.size > MAX_RESOURCE_CACHE) {
    const oldest = resourceCache.keys().next().value;
    if (oldest !== undefined) resourceCache.delete(oldest);
  }
}

/**
 * Deduplicated background prefetch into memory so clicking "文章总结" / tabs renders in 0ms
 * on the very first React frame without a loading spinner.
 */
export function prefetchResource<T = unknown>(
  url: string | undefined,
  format: "json" | "text",
  onReady?: (data: T) => void,
): Promise<T> | undefined {
  if (!url) return undefined;
  const key = cacheKey(url, format);
  if (resourceCache.has(key)) {
    const cached = resourceCache.get(key) as T;
    onReady?.(cached);
    return Promise.resolve(cached);
  }
  const existing = inflightRequests.get(key) as Promise<T> | undefined;
  if (existing) {
    if (onReady) void existing.then(onReady).catch(() => undefined);
    return existing;
  }
  const request = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (format === "json" ? response.json() : response.text()) as Promise<T>;
    })
    .then((data) => {
      inflightRequests.delete(key);
      storeCachedResource(key, data);
      onReady?.(data);
      return data;
    })
    .catch((err) => {
      inflightRequests.delete(key);
      throw err;
    });
  inflightRequests.set(key, request);
  return request;
}

export function useResource<T>(url: string | undefined, format: "json" | "text") {
  const [attempt, setAttempt] = useState(0);
  const key = url ? cacheKey(url, format) : "";
  const cachedData = attempt === 0 && key && resourceCache.has(key) ? (resourceCache.get(key) as T) : undefined;
  const [state, setState] = useState<{ url: string; attempt: number; data?: T; error?: boolean }>();

  useEffect(() => {
    if (!url) return;
    const currentKey = cacheKey(url, format);
    if (attempt === 0 && resourceCache.has(currentKey)) {
      const hit = resourceCache.get(currentKey) as T;
      setState((prev) => (prev?.url === url && prev?.attempt === 0 && prev?.data === hit ? prev : { url, attempt: 0, data: hit }));
      return;
    }

    let cancelled = false;
    const existing = attempt === 0 ? (inflightRequests.get(currentKey) as Promise<T> | undefined) : undefined;
    if (existing) {
      existing
        .then((data) => {
          if (!cancelled) setState({ url, attempt, data });
        })
        .catch(() => {
          if (!cancelled) setState({ url, attempt, error: true });
        });
      return () => {
        cancelled = true;
      };
    }

    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (format === "json" ? response.json() : response.text()) as Promise<T>;
      })
      .then((data) => {
        storeCachedResource(currentKey, data);
        if (!cancelled) setState({ url, attempt, data });
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) setState({ url, attempt, error: true });
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [url, format, attempt]);

  if (cachedData !== undefined) {
    return { url, attempt: 0, data: cachedData, retry: () => setAttempt(attempt + 1) };
  }

  return { ...(state?.url === url && state?.attempt === attempt ? state : {}), retry: () => setAttempt(attempt + 1) };
}

export function viewList(note: Note) {
  return (Object.keys(views) as View[]).filter((view) => note.resources[view]
    || (view === "mindmap" && note.resources.outline)
    || (view === "subtitles" && note.resources.txt));
}
