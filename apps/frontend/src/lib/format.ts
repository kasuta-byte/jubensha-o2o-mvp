import type { AccountRole } from "../types";

export function formatTime(iso: string) {
  const date = new Date(iso);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  const hours = `${date.getHours()}`.padStart(2, "0");
  const minutes = `${date.getMinutes()}`.padStart(2, "0");
  return `${month}-${day} ${hours}:${minutes}`;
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
