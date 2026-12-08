import type { ReactNode } from "react";

const stroke = {
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const icons: Record<string, ReactNode> = {
  report: (
    <svg {...stroke}>
      <rect x="4" y="2.75" width="12" height="14.5" rx="2" />
      <path d="M7 6.75h6M7 10h6M7 13.25h3.75" />
    </svg>
  ),
  library: (
    <svg {...stroke}>
      <rect x="4" y="2.75" width="12" height="14.5" rx="2" />
      <path d="M7 6.75h6M7 10h6M7 13.25h3.75" />
    </svg>
  ),
  mindmap: (
    <svg {...stroke}>
      <circle cx="5" cy="10" r="2" />
      <circle cx="15" cy="5.25" r="2" />
      <circle cx="15" cy="14.75" r="2" />
      <path d="M6.9 9.2 13.1 6.1M6.9 10.8l6.2 3.1" />
    </svg>
  ),
  subtitle: (
    <svg {...stroke}>
      <rect x="2.75" y="4.25" width="14.5" height="11.5" rx="2.25" />
      <path d="M6 9.25h4.5M12.5 9.25H14M6 12.5h2.5M10.5 12.5H14" />
    </svg>
  ),
  search: (
    <svg {...stroke}>
      <circle cx="9" cy="9" r="5.25" />
      <path d="m13 13 3.5 3.5" />
    </svg>
  ),
  split: (
    <svg {...stroke}>
      <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="2" />
      <path d="M10.5 3.75v12.5" />
    </svg>
  ),
  star: (
    <svg {...stroke}>
      <path d="m10 3.2 1.95 4.05 4.45.62-3.22 3.12.77 4.43L10 13.32l-3.95 2.1.77-4.43L3.6 7.87l4.45-.62Z" />
    </svg>
  ),
  starFilled: (
    <svg {...stroke} fill="currentColor">
      <path d="m10 3.2 1.95 4.05 4.45.62-3.22 3.12.77 4.43L10 13.32l-3.95 2.1.77-4.43L3.6 7.87l4.45-.62Z" />
    </svg>
  ),
  speaker: (
    <svg {...stroke}>
      <path d="M4 8.25h2.6L10.5 5v10l-3.9-3.25H4a1 1 0 0 1-1-1v-1.5a1 1 0 0 1 1-1Z" />
      <path d="M13.2 7.5a3.5 3.5 0 0 1 0 5M15.4 5.6a6.2 6.2 0 0 1 0 8.8" />
    </svg>
  ),
  pdc: (
    <svg {...stroke}>
      <path d="M6.5 6.25 3.25 10 6.5 13.75M13.5 6.25 16.75 10 13.5 13.75M11.25 4.5l-2.5 11" />
    </svg>
  ),
  link: (
    <svg {...stroke}>
      <path d="M8.5 11.5a3.25 3.25 0 0 0 4.6 0l2.1-2.1a3.25 3.25 0 0 0-4.6-4.6l-1.1 1.1" />
      <path d="M11.5 8.5a3.25 3.25 0 0 0-4.6 0l-2.1 2.1a3.25 3.25 0 0 0 4.6 4.6l1.1-1.1" />
    </svg>
  ),
  copy: (
    <svg {...stroke}>
      <rect x="6.75" y="6.75" width="9.5" height="9.5" rx="1.8" />
      <path d="M4.5 13.25H4A1.75 1.75 0 0 1 2.75 11.5v-7A1.75 1.75 0 0 1 4.5 2.75h7a1.75 1.75 0 0 1 1.75 1.75v.5" />
    </svg>
  ),
  lighting: (
    <svg {...stroke}>
      <path d="M4 7h12M4 13h12" />
      <circle cx="8" cy="7" r="1.8" />
      <circle cx="12.5" cy="13" r="1.8" />
    </svg>
  ),
  sun: (
    <svg {...stroke}>
      <circle cx="10" cy="10" r="3.25" />
      <path d="M10 3v1.6M10 15.4V17M3 10h1.6M15.4 10H17M5.05 5.05l1.15 1.15M13.8 13.8l1.15 1.15M14.95 5.05 13.8 6.2M6.2 13.8l-1.15 1.15" />
    </svg>
  ),
  moon: (
    <svg {...stroke}>
      <path d="M15.2 12.2A5.8 5.8 0 0 1 7.8 4.8a5.8 5.8 0 1 0 7.4 7.4Z" />
    </svg>
  ),
  check: (
    <svg {...stroke}>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  ),
  close: (
    <svg {...stroke}>
      <path d="m5.5 5.5 9 9m0-9-9 9" />
    </svg>
  ),
  paper: (
    <svg {...stroke}>
      <circle cx="10" cy="10" r="5.5" />
      <path d="M10 4.5v11" />
    </svg>
  ),
  more: (
    <svg {...stroke}>
      <circle cx="5" cy="10" r="1.2" fill="currentColor" />
      <circle cx="10" cy="10" r="1.2" fill="currentColor" />
      <circle cx="15" cy="10" r="1.2" fill="currentColor" />
    </svg>
  ),
};
