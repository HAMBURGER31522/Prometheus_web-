import "@xyflow/react/dist/style.css";

import {
  Background, BackgroundVariant, Controls, Handle, type Node, type NodeProps, Position,
  ReactFlow, ReactFlowProvider, useReactFlow,
} from "@xyflow/react";
import katex from "katex";
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { clock } from "../../shared/format";
import { icons } from "../../shared/icons";
import type { MindmapTree } from "../../shared/types";
import { type PlacedNode, closestTimedNode, initialFolds, layoutTree } from "./layout";

const INLINE_MATH_RE = /\\\(([\s\S]+?)\\\)|(?<!\\|\$)\$(?!\$|\s)((?:\\.|[^$\\\n])+?)(?<!\s|\\)\$(?!\d|\$)/g;

function MathText({ text }: { text: string }) {
  const parts = useMemo(() => {
    if (!text.includes("$") && !text.includes("\\(")) return null;
    INLINE_MATH_RE.lastIndex = 0;
    let last = 0;
    let match: RegExpExecArray | null;
    const out: Array<{ math: boolean; value: string }> = [];
    while ((match = INLINE_MATH_RE.exec(text)) !== null) {
      if (match.index > last) out.push({ math: false, value: text.slice(last, match.index).replaceAll("\\$", "$") });
      const tex = (match[1] ?? match[2] ?? "").trim();
      out.push({
        math: true,
        value: katex.renderToString(tex, { displayMode: false, throwOnError: false, strict: false, trust: false }),
      });
      last = match.index + match[0].length;
    }
    if (!out.length) return null;
    if (last < text.length) out.push({ math: false, value: text.slice(last).replaceAll("\\$", "$") });
    return out;
  }, [text]);

  if (!parts) return <>{text}</>;
  return (
    <>
      {parts.map((part, idx) =>
        part.math ? (
          <span key={idx} dangerouslySetInnerHTML={{ __html: part.value }} />
        ) : (
          <Fragment key={idx}>{part.value}</Fragment>
        ),
      )}
    </>
  );
}

type MindData = { placed: PlacedNode; folded: boolean; matched: boolean; dimmed: boolean; onToggle: (id: string) => void };

function MindNode({ data, selected }: NodeProps<Node<MindData>>) {
  const { placed, folded, matched, dimmed, onToggle } = data;
  const { node } = placed;
  const canFold = node.type !== "root" && node.children.length > 0;
  return (
    <div
      className={`mind-node ${node.type}`}
      data-rich={(node.type === "leaf" && !!node.detail) || undefined}
      data-selected={selected || undefined}
      data-matched={matched || undefined}
      data-dimmed={dimmed || undefined}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <span className="mind-label">{node.label}</span>
      {node.type === "leaf" && node.summary && <span className="mind-summary"><MathText text={node.summary} /></span>}
      {node.type === "leaf" && node.detail && <span className="mind-detail"><MathText text={node.detail} /></span>}
      {node.type === "leaf" && node.time != null && <span className="mind-time">{clock(node.time)}</span>}
      {canFold && (
        <button
          type="button"
          className="mind-fold nodrag"
          aria-label={folded ? `展开 ${node.label}` : `折叠 ${node.label}`}
          onClick={(event) => {
            event.stopPropagation();
            onToggle(placed.id);
          }}
        >
          {folded ? `+${placed.hiddenCount}` : "−"}
        </button>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

const NODE_TYPES = { mind: MindNode };

interface CanvasProps {
  tree: MindmapTree;
  tools?: ReactNode;
  web?: boolean;
  companion?: boolean;
  at?: number;
  onPosition?: (seconds: number) => void;
  links: (seconds: number) => ReactNode;
}

export function MindmapCanvas(props: CanvasProps) {
  return <ReactFlowProvider><Canvas {...props} /></ReactFlowProvider>;
}

const motion = (ms: number) => matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : ms;

function buildAncestors(allPlaced: PlacedNode[], target: PlacedNode): string[] {
  const byId = new Map(allPlaced.map((p) => [p.id, p]));
  const trail: string[] = [];
  let cur: PlacedNode | undefined = target;
  while (cur) {
    trail.unshift(cur.node.label);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return trail;
}

function Canvas({ tree, tools, links, web = false, companion = false, at, onPosition }: CanvasProps) {
  const [folded, setFolded] = useState(() => initialFolds(tree.root));
  const [selected, setSelected] = useState<PlacedNode | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [filterText, setFilterText] = useState("");
  const trigger = useRef<HTMLElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const flow = useReactFlow();
  const routeNode = useMemo(() => at === undefined ? undefined : closestTimedNode(tree.root, at), [tree, at]);
  const lastLocated = useRef<number | undefined>(undefined);

  const close = () => {
    setSelected(null);
    trigger.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!web || !selected) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [web, selected]);

  useEffect(() => {
    const element = canvas.current;
    if (!web || !selected || !element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const allNodes = flow.getNodes();
      if (selected.node.type === "root" && allNodes.length <= 16) {
        void flow.fitView({ padding: 0.14, duration: motion(180), maxZoom: 1 });
        return;
      }
      const viewport = flow.getViewport();
      const keepVisible = (offset: number, start: number, size: number, available: number) => {
        const center = (start + size / 2) * viewport.zoom + offset;
        const margin = Math.min(available / 2, size * viewport.zoom / 2 + 16);
        return offset + Math.max(margin, Math.min(available - margin, center)) - center;
      };
      const x = keepVisible(viewport.x, selected.x, selected.width, width);
      const y = keepVisible(viewport.y, selected.y, selected.height, height);
      if (Math.abs(x - viewport.x) > 1 || Math.abs(y - viewport.y) > 1) {
        void flow.setViewport({ ...viewport, x, y }, { duration: motion(180) });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [flow, web, selected]);

  const toggle = (id: string) =>
    setFolded((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
        setFocus(id);
      } else next.add(id);
      return next;
    });

  const normalizedFilter = filterText.trim().toLocaleLowerCase();
  const effectiveFolded = normalizedFilter ? new Set<string>() : folded;

  const { nodes, edges, placedList } = useMemo(() => {
    const layout = layoutTree(tree.root, effectiveFolded);
    return {
      placedList: layout.nodes,
      nodes: layout.nodes.map<Node<MindData>>((placed) => {
        const text = `${placed.node.label} ${placed.node.summary ?? ""} ${placed.node.detail ?? ""}`.toLocaleLowerCase();
        const matched = Boolean(normalizedFilter && text.includes(normalizedFilter));
        const dimmed = Boolean(normalizedFilter && !matched && placed.node.type !== "root");
        return {
          id: placed.id,
          type: "mind",
          position: { x: placed.x, y: placed.y },
          width: placed.width,
          height: placed.height,
          style: { width: placed.width, height: placed.height },
          data: { placed, folded: effectiveFolded.has(placed.id), matched, dimmed, onToggle: toggle },
          draggable: false,
          connectable: false,
          selected: selected?.id === placed.id,
          ariaLabel: placed.node.label,
        };
      }),
      edges: layout.edges.map((edge) => ({ ...edge, type: "simplebezier", className: "mind-edge" })),
    };
  }, [tree, effectiveFolded, selected, normalizedFilter]);

  useEffect(() => {
    if (routeNode) return;
    const frame = requestAnimationFrame(() => {
      const all = flow.getNodes();
      const overview = web && all.length > 16
        ? all.filter((node) => (node.data as MindData).placed.depth < 2)
        : undefined;
      void flow.fitView({ nodes: overview, padding: 0.16, duration: 0, maxZoom: 1 });
    });
    return () => cancelAnimationFrame(frame);
  }, [tree, flow, web, routeNode]);

  useEffect(() => {
    if (!focus) return;
    const branch = nodes.filter((node) => node.id === focus || node.id.startsWith(`${focus}.`));
    requestAnimationFrame(() => void flow.fitView({ nodes: branch, padding: 0.2, duration: motion(360), maxZoom: 1, minZoom: 0.5 }));
    setFocus(null);
  }, [focus, nodes, flow]);

  useEffect(() => {
    if (!routeNode || lastLocated.current === at || !flow.viewportInitialized) return;
    const target = nodes.find((node) => node.id === routeNode);
    if (!target) {
      setFolded((previous) => new Set([...previous].filter((id) => !routeNode.startsWith(`${id}.`))));
      return;
    }
    lastLocated.current = at;
    setSelected(target.data.placed);
    requestAnimationFrame(() => {
      const surface = canvas.current;
      if (!surface) return;
      const leaf = target.data.placed;
      const parent = nodes.find((node) => node.id === leaf.parentId)?.data.placed ?? leaf;
      const x = Math.min(leaf.x, parent.x);
      const y = Math.min(leaf.y, parent.y);
      const width = Math.max(leaf.x + leaf.width, parent.x + parent.width) - x;
      const height = Math.max(leaf.y + leaf.height, parent.y + parent.height) - y;
      const zoom = Math.min(1, 0.86 * surface.clientWidth / width, 0.8 * surface.clientHeight / height);
      void flow.setCenter(x + width / 2, y + height / 2, { zoom: Math.max(0.2, zoom), duration: motion(260) });
    });
  }, [at, routeNode, nodes, flow]);

  const allExpanded = folded.size === 0;
  const breadcrumbs = selected ? buildAncestors(placedList, selected) : [];

  return (
    <div className={web ? `mindmap web-mindmap${companion ? " is-companion" : ""}` : "mindmap"}>
      <div className="mind-canvas" ref={canvas}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodeClick={(event, node) => {
            trigger.current = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
            const placed = (node.data as MindData).placed;
            setSelected(placed);
            if (placed.node.time != null) onPosition?.(placed.node.time);
            if (web && event.detail === 0) requestAnimationFrame(() => closeButton.current?.focus());
          }}
          onPaneClick={() => setSelected(null)}
          minZoom={0.2}
          maxZoom={1.6}
          nodesDraggable={false}
          nodesConnectable={false}
          proOptions={{ hideAttribution: true }}
          colorMode="dark"
          zoomOnPinch
          zoomOnDoubleClick={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.1} className="mind-dots" />
          <Controls showInteractive={false} showFitView={!web} position="bottom-left" aria-label="导图缩放" />
        </ReactFlow>
        <div className="mind-tools">
          {!companion && (
            <label className="mind-search">
              {icons.search}
              <input
                type="search"
                aria-label="筛选导图节点"
                placeholder="筛选节点…"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
              />
            </label>
          )}
          <button
            type="button"
            className="btn small quiet"
            onClick={() => {
              const next = allExpanded ? initialFolds(tree.root) : new Set<string>();
              setFolded(next);
              requestAnimationFrame(() => void flow.fitView({ padding: 0.14, duration: motion(340) }));
            }}
          >
            {allExpanded ? "收起分支" : "展开全部"}
          </button>
          <button type="button" className="btn small quiet" onClick={() => void flow.fitView({ padding: 0.12, duration: motion(360) })}>
            适应画布
          </button>
          {tools}
        </div>
      </div>
      {selected && (
        <aside className="mind-panel" data-proximity="" aria-label="节点摘要">
          <div className="mind-panel-head">
            <span className="badge accent">{{ root: "中心", theme: "主题", topic: "子题", leaf: "要点" }[selected.node.type]}</span>
            {web && (
              <button className="btn quiet icon-sq" ref={closeButton} type="button" onClick={close} aria-label="关闭节点摘要">
                ×
              </button>
            )}
          </div>
          {breadcrumbs.length > 1 && (
            <p className="mind-breadcrumbs">{breadcrumbs.slice(0, -1).join(" › ")}</p>
          )}
          <h3>{selected.node.label}</h3>
          {selected.node.summary && <p className="mind-panel-summary"><MathText text={selected.node.summary} /></p>}
          {selected.node.detail && <p className="mind-panel-detail" data-testid="mind-detail"><MathText text={selected.node.detail} /></p>}
          {selected.node.time != null && <div className="mind-panel-actions">{links(selected.node.time)}</div>}
        </aside>
      )}
    </div>
  );
}
