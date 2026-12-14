import { getScriptMetadata } from "./qian-dao-scripts.js";
import { registrationLookup } from "./registrations.js";
import type { RuntimeState, Script, ScriptCatalogItem, ScriptCatalogResponse } from "./types.js";

export interface ScriptRankingQuery {
  board: "popular" | "exhibition" | "hardcore";
  keyword?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}

export interface ScriptRankingResponse extends ScriptCatalogResponse {
  board: ScriptRankingQuery["board"];
  updatedAt: string;
  items: Array<ScriptCatalogItem & { rank: number; reviewCount: number; paidCount: number }>;
}

function paidRegistrations(state: RuntimeState) {
  const lookup = registrationLookup(state);
  const counts = new Map<string, number>();
  for (const order of state.orders) {
    const session = lookup(order);
    if (!session) continue;
    counts.set(session.scriptId, (counts.get(session.scriptId) ?? 0) + 1);
  }
  return counts;
}

function playerScores(script: Script) {
  const votes = new Map<string, number>();
  for (const { userId, rating } of script.reviews) {
    if (userId && Number.isFinite(rating) && rating >= 1 && rating <= 5) votes.set(userId, rating);
  }
  const sum = [...votes.values()].reduce((total, value) => total + value, 0);
  return { reviewCount: votes.size, rating: votes.size ? sum / votes.size * 2 : 0 };
}

// Match category labels, never words from the title, description or publisher.
function hasLabel(values: string[], label: RegExp) {
  return values.some(value => value.split(/[\s·、，,|/()（）+：:；;-]+/).some(part => label.test(part)));
}

function isHardcore({ type, subType, metadata }: ScriptCatalogItem) {
  const labels = [type, subType, ...(metadata?.tags ?? []), ...(metadata?.difficulty ?? [])];
  return hasLabel(labels, /^(?:硬核(?:推理|还原|本)?|推理硬核)$/);
}

function isExhibition({ metadata }: ScriptCatalogItem) {
  const labels = [metadata?.releaseFormat ?? "", ...(metadata?.tags ?? [])];
  return hasLabel(labels, /^(?:线下)?展会(?:本|首发|发行|限定|独家|城限|预售|专供)?$/);
}

function matchesFilter(item: ScriptCatalogItem, keyword: string, type: string) {
  const { metadata } = item;
  const matchesType = type === "硬核"
    ? isHardcore(item)
    : !type || item.type === type || item.subType.includes(type) || metadata?.tags?.includes(type);
  if (!matchesType) return false;
  return !keyword || [
    item.title, item.type, item.subType, item.publisher, item.intro, metadata?.author, metadata?.releaseFormat,
    ...(metadata?.tags ?? []), ...(metadata?.difficulty ?? []), ...(metadata?.audience ?? [])
  ].join(" ").toLowerCase().includes(keyword);
}

export function getScriptRankings(state: RuntimeState, query: ScriptRankingQuery): ScriptRankingResponse {
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(24, Math.max(1, query.pageSize ?? 8));
  const keyword = query.keyword?.trim().toLowerCase() ?? "";
  const type = query.type?.trim() ?? "";
  const counts = paidRegistrations(state);
  const ranked: ScriptRankingResponse["items"] = [];
  for (const script of state.scripts) {
    const paidCount = counts.get(script.id) ?? 0;
    if (query.board !== "hardcore" && !paidCount) continue;
    const { id, title, type, subType, cover, publisher, intro } = script;
    const item = {
      id, title, type, subType, cover, publisher, intro, metadata: getScriptMetadata(script),
      paidCount, ...playerScores(script), rank: 0
    };
    if (query.board === "hardcore" && (item.rating < 8 || !isHardcore(item))) continue;
    if (query.board === "exhibition" && !isExhibition(item)) continue;
    ranked.push(item);
  }
  ranked.sort((a, b) => {
    const rating = b.rating - a.rating || b.reviewCount - a.reviewCount;
    const paid = b.paidCount - a.paidCount;
    const score = query.board === "hardcore" ? rating || paid : paid || rating;
    return score || a.title.localeCompare(b.title, "zh-CN") || a.id.localeCompare(b.id);
  });
  ranked.forEach((item, index) => {
    item.rank = index + 1;
    item.rating = Number(item.rating.toFixed(1));
  });
  const matches = ranked.filter(item => matchesFilter(item, keyword, type));
  const start = (page - 1) * pageSize;
  return {
    board: query.board, updatedAt: new Date().toISOString(),
    items: matches.slice(start, start + pageSize), page, pageSize, total: matches.length, hasMore: start + pageSize < matches.length
  };
}
