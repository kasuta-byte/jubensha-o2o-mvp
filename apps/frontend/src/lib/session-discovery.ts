import { pinyin } from "pinyin-pro";
import type { SearchResult } from "../types";

export function isSession(item: SearchResult) {
  return item.type === "grab" || item.type === "carpool";
}

export function browseDay(value?: string) {
  const timestamp = Date.parse(value || "");
  return Number.isFinite(timestamp) ? new Date(timestamp + 8 * 3600_000).toISOString().slice(0, 10) : "";
}

const statusLabels: Record<string, string> = {
  scheduled: "待开抢", vip_grabbing: "VIP 抢车", public_grabbing: "公开抢车",
  carpooling: "拼车中", formed: "已成车", registration_closed: "报名已截止",
  in_progress: "进行中", finished: "已结束", cancelled: "已取消"
};

export function sessionStatusLabel(status?: string) {
  return statusLabels[status || ""] || "场次详情";
}

export function chineseInitial(label: string) {
  const name = label.trim();
  const first = name.charAt(0);
  if (/^[a-z]$/i.test(first)) return first.toUpperCase();
  if (!/^[\u3400-\u9fff]$/.test(first)) return "#";
  const [initial] = pinyin(name, { pattern: "first", toneType: "none", type: "array" });
  return /^[a-z]$/i.test(initial) ? initial.toUpperCase() : "#";
}
