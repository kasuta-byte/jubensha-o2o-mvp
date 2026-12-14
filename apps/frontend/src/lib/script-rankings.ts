import type { ScriptCatalogItem, ScriptCatalogResponse } from "../types";

export const rankingBoards = [
  {
    value: "popular",
    label: "站内热门",
    rule: "按站内累计有效报名数排序。报名数相同，依次看均分和评分人数。",
    empty: "还没有有效报名。剧本有首笔有效报名后就会上榜。"
  },
  {
    value: "exhibition",
    label: "热门展会",
    rule: "仅收录标签或发行方式注明展会的剧本。按站内累计有效报名数排序，再看均分和评分人数。",
    empty: "还没有标明展会且有有效报名的剧本。"
  },
  {
    value: "hardcore",
    label: "硬核高分",
    rule: "类型、标签或难度标为硬核，至少有 1 人评分且均分达到 8 分。按均分排序，再看评分人数和有效报名数。",
    empty: "还没有均分达到 8 分的硬核剧本。可以先去剧本库给玩过的剧本评分。"
  }
] as const;

export type ScriptBoard = typeof rankingBoards[number]["value"];
export interface ScriptRankingQuery {
  board: ScriptBoard;
  keyword?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}

interface RankingMetrics {
  rank: number;
  reviewCount: number;
  paidCount: number;
}

export type LibraryItem = ScriptCatalogItem & Partial<RankingMetrics>;

export interface ScriptRankingResponse extends ScriptCatalogResponse {
  board: ScriptBoard;
  updatedAt: string;
  items: Array<ScriptCatalogItem & RankingMetrics>;
}

export function formatRankingTime(iso: string) {
  const time = new Date(iso);
  if (!Number.isFinite(time.getTime())) return "";
  return [time.getHours(), time.getMinutes(), time.getSeconds()].map(value => String(value).padStart(2, "0")).join(":");
}
