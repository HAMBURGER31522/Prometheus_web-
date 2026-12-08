import type { TreeNode } from "../features/mindmap/layout";

export interface Segment {
  start: number;
  end: number;
  text: string;
  zh?: string;
}

export interface MindmapTree {
  title: string;
  root: TreeNode;
}

export interface CoveragePoint {
  id: string;
  text: string;
  start_ms: number;
  end_ms: number;
}

export interface Coverage {
  points_total: number;
  written: number;
  skipped: (CoveragePoint & { reason: string; duplicate_of?: string })[];
  uncovered: CoveragePoint[];
}
