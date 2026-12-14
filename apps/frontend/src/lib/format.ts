import type { AccountRole } from "../types";

export function formatTime(iso: string) {
  // Store schedules use China Standard Time, regardless of the device timezone or Intl support.
  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) ? new Date(timestamp + 8 * 3600_000).toISOString().slice(5, 16).replace("T", " ") : "";
}

export function ratingStars(rating?: number, scale: 5 | 10 = 10) {
  if (!rating || rating <= 0) return "☆☆☆☆☆";
  const normalized = scale === 5 ? rating : rating / 2;
  const filled = Math.max(0, Math.min(5, Math.round(normalized)));
  return `${"★".repeat(filled)}${"☆".repeat(5 - filled)}`;
}

export function roleLabel(role?: AccountRole | string) {
  if (role === "merchant" || role === "store") return "商家";
  if (role === "dm") return "DM";
  if (role === "publisher") return "发行";
  return "玩家";
}

export function sessionStatusLabel(status?: string) {
  if (status === "vip_grabbing") return "VIP 抢车中";
  if (status === "public_grabbing") return "公开抢车中";
  if (status === "carpooling") return "拼车中";
  if (status === "full") return "已满车";
  if (status === "cancelled") return "已取消";
  return "待开放";
}

export function orderStatusLabel(status?: string) {
  if (status === "active") return "进行中";
  if (status === "completed") return "已完结";
  if (status === "pending_payment") return "待支付";
  if (status === "paid") return "已支付";
  if (status === "cancelled") return "已取消";
  if (status === "refund_pending") return "退款中";
  if (status === "refunded") return "已退款";
  return "未知";
}
