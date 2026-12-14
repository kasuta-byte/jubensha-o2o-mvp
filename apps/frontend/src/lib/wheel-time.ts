export interface WheelDateOption {
  label: string;
  value: string;
}

export interface WheelTimeOption {
  label: string;
  value: number;
}

export interface PublishTimeValues {
  startsAt: string;
  vipWindowStartsAt?: string;
  publicWindowStartsAt: string;
  grabEndsAt: string;
  carpoolEndsAt: string;
  now?: Date;
}

export function roundUpToQuarterHour(input: Date) {
  const value = new Date(input);
  value.setSeconds(0, 0);
  const remainder = value.getMinutes() % 15;
  if (remainder !== 0) value.setMinutes(value.getMinutes() + (15 - remainder));
  return value;
}

export function createWheelDateOptions(days = 90, now = new Date(), requiredDates: string[] = []): WheelDateOption[] {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  const end = new Date(today);
  end.setDate(end.getDate() + days);
  for (const value of requiredDates) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
    if (!match) continue;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) continue;
    if (date < start) start.setTime(date.getTime());
    if (date > end) end.setTime(date.getTime());
  }
  const count = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const offset = Math.round((date.getTime() - today.getTime()) / 86400000);
    const label = offset === 0 ? "今天" : offset === 1 ? "明天" : offset === 2 ? "后天" : `${date.getMonth() + 1}月${date.getDate()}日`;
    return { label, value };
  });
}

export function createWheelHourOptions(): WheelTimeOption[] {
  return Array.from({ length: 24 }, (_, value) => ({ label: String(value).padStart(2, "0"), value }));
}

export function createWheelTimeOptions(): WheelTimeOption[] {
  return [0, 15, 30, 45].map((value) => ({ label: String(value).padStart(2, "0"), value }));
}

export function serializeWheelDateTime(selection: { date: string; hour: number; minute: number }) {
  return `${selection.date}T${String(selection.hour).padStart(2, "0")}:${String(selection.minute).padStart(2, "0")}:00+08:00`;
}

export function validatePublishTimeOrder(values: PublishTimeValues) {
  const errors: string[] = [];
  const now = values.now || new Date();
  const startsAt = new Date(values.startsAt).getTime();
  const publicStartsAt = new Date(values.publicWindowStartsAt).getTime();
  const grabEndsAt = new Date(values.grabEndsAt).getTime();
  const carpoolEndsAt = new Date(values.carpoolEndsAt).getTime();
  const vipStartsAt = values.vipWindowStartsAt ? new Date(values.vipWindowStartsAt).getTime() : undefined;
  if ([startsAt, publicStartsAt, grabEndsAt, carpoolEndsAt, vipStartsAt].some((value) => value !== undefined && Number.isNaN(value))) errors.push("时间格式无效");
  if (startsAt - now.getTime() < 15 * 60 * 1000) errors.push("开场时间至少需要晚于当前时间 15 分钟");
  if (vipStartsAt !== undefined && !(vipStartsAt < publicStartsAt)) errors.push("VIP 开始时间必须早于公开抢车时间");
  if (!(publicStartsAt < grabEndsAt && grabEndsAt < carpoolEndsAt && carpoolEndsAt < startsAt)) errors.push("时间顺序应为：公开抢车 < 抢车结束 < 拼车截止 < 开场");
  return errors;
}
