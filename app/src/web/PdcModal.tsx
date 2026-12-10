import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { icons } from "../shared/icons";
import type { Note } from "./content";

export function PdcModal({ open, note, onClose }: { open: boolean; note?: Note; onClose: () => void }) {
  const [copiedKey, setCopiedKey] = useState("");
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setCopiedKey("");
    requestAnimationFrame(() => closeBtn.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
    } catch {
      setCopiedKey("");
    }
  };

  const fullUrl = (path: string) => `${location.origin}${path}`;

  const channels = [
    ...(note ? [
      note.resources.markdown
        ? { key: "md", label: "本篇 · 文章总结 (Markdown)", path: note.resources.markdown }
        : note.resources.report
        ? { key: "html", label: "本篇 · 文章总结 (HTML)", path: note.resources.report }
        : null,
      note.resources.outline
        ? { key: "mm-md", label: "本篇 · 思维导图大纲 (Markdown)", path: note.resources.outline }
        : null,
      note.resources.mindmap
        ? { key: "mm-json", label: "本篇 · 思维导图结构树 (JSON)", path: note.resources.mindmap }
        : null,
      note.resources.txt
        ? { key: "txt", label: "本篇 · 时间轴纯文本字幕 (TXT)", path: note.resources.txt }
        : null,
    ].filter((x): x is { key: string; label: string; path: string } => Boolean(x)) : []),
    { key: "llms", label: "全站第 1 层 · AI 渐进式披露入口 (llms.txt)", path: "/llms.txt" },
    { key: "index", label: "全站第 2 层 · 结构化总索引 (index.json)", path: "/content/index.json" },
  ];

  const aiPrompt = note
    ? `请阅读这篇视频知识库笔记（PDC 纯文本通道）：\n标题：《${note.title}》\n总结：${fullUrl(note.resources.markdown ?? note.resources.report ?? "")}${note.resources.outline ? `\n导图：${fullUrl(note.resources.outline)}` : ""}${note.resources.txt ? `\n字幕：${fullUrl(note.resources.txt)}` : ""}\n请结合原文深入解答我的问题：`
    : `请先读取我的 Prometheus 视频知识库总目录 ${fullUrl("/llms.txt")}，按需查阅相关条目的总结与字幕回答我的问题：`;

  const harkIngestPrompt =
    "请连接我的 GitHub 仓库 https://github.com/HAMBURGER31522/Prometheus_web-（分支 Prometheus_web），严格按照仓库根目录 AGENTS.md 与 skills/prometheus-publish/SKILL.md 处理下面这条视频（支持 B 站 / YouTube / 抖音分享口令或短链）：首次先跑 check:cf 检查 Cloudflare 绑定；用你自己的模型产出图文并茂的深度长文总结（提取关键视频画面放入 assets/ 插入正文辅助理解，公式统一用 $...$ / $$...$$ LaTeX 渲染）、分支详实的思维导图与精校/双语字幕，放入 content/<slug>/ 并通过 check:content 校验后直接 push 到 GitHub 上线：\n";

  return createPortal(
    <div className="modal-scrim" role="presentation" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pdc-dialog" role="dialog" aria-modal="true" aria-label="PDC 平行数据通道">
        <header className="studio-drawer-head">
          <div>
            <h2>PDC · AI 平行数据通道</h2>
            <span className="studio-drawer-count">人类视觉交互与 AI 纯文本通道分离</span>
          </div>
          <button ref={closeBtn} type="button" className="btn quiet icon-sq" aria-label="关闭 PDC 通道" onClick={onClose}>
            {icons.close}
          </button>
        </header>

        <div className="pdc-body">
          <div className="pdc-prompt-actions">
            <button
              type="button"
              className="btn primary pdc-prompt-btn"
              onClick={() => void copyText("prompt", aiPrompt)}
            >
              {copiedKey === "prompt" ? "✓ 已复制 AI 阅读指令" : "一键复制喂给 AI 的阅读指令"}
            </button>
            <button
              type="button"
              className="btn pdc-prompt-btn"
              onClick={() => void copyText("hark", harkIngestPrompt)}
            >
              {copiedKey === "hark" ? "✓ 已复制 Hark / Muse 入库指令" : "复制发给 Hark / Muse 的新视频入库指令"}
            </button>
          </div>

          <ul className="pdc-list">
            {channels.map((item) => (
              <li key={item.key} className="pdc-row">
                <div className="pdc-row-info">
                  <span className="pdc-row-label">{item.label}</span>
                  <a href={item.path} target="_blank" rel="noreferrer" className="pdc-row-path">
                    {item.path} ↗
                  </a>
                </div>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => void copyText(item.key, fullUrl(item.path))}
                >
                  {copiedKey === item.key ? "已复制" : "复制链接"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>,
    document.body,
  );
}
