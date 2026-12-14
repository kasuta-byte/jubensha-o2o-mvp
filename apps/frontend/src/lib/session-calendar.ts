import type { SearchResult } from "../types";

type CalendarEvent = { id: string; title: string; start: number; end?: number; place?: string; lead?: number };
const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(/[,;]/g, "\\$&").replace(/\r?\n/g, "\\n");
const calendarTime = (time: number) => new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/g, "");

export function makeCalendarFile(event: CalendarEvent) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//剧局即刻//场次日历//CN", "BEGIN:VEVENT",
    `UID:${escapeText(event.id)}@jubensha`, `DTSTAMP:${calendarTime(Date.now())}`,
    `DTSTART:${calendarTime(event.start)}`,
    ...(event.end && event.end > event.start ? [`DTEND:${calendarTime(event.end)}`] : []),
    `SUMMARY:${escapeText(event.title)}`, `LOCATION:${escapeText(event.place || "")}`,
    ...(event.lead ? ["BEGIN:VALARM", `TRIGGER:-PT${event.lead}M`, "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(event.title)}`, "END:VALARM"] : []),
    "END:VEVENT", "END:VCALENDAR", ""
  ].join("\r\n");
}

function openCalendar(event: CalendarEvent) {
  if (!Number.isFinite(event.start)) throw new Error("这个场次没有有效的时间");
  // #ifdef APP-PLUS
  if (uni.getSystemInfoSync().platform !== "android") throw new Error("当前设备不支持打开系统日历");
  const android = plus.android;
  const invoke = android.invoke.bind(android) as (...args: unknown[]) => unknown;
  const activity = android.runtimeMainActivity();
  const intent = android.newObject("android.content.Intent", "android.intent.action.INSERT");
  const uri = android.invoke("android.net.Uri", "parse", "content://com.android.calendar/events");
  android.invoke(intent, "setData", uri);
  invoke(intent, "putExtra", "title", event.title);
  invoke(intent, "putExtra", "eventLocation", event.place || "");
  invoke(intent, "putExtra", "beginTime", android.newObject("java.lang.Long", String(event.start)));
  if (event.end && event.end > event.start) {
    invoke(intent, "putExtra", "endTime", android.newObject("java.lang.Long", String(event.end)));
  }
  android.invoke(activity, "startActivity", intent);
  // #endif
  // #ifdef H5
  const url = URL.createObjectURL(new Blob([makeCalendarFile(event)], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "剧局即刻场次.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  // #endif
}

export function saveSessionCalendar(item: Pick<SearchResult, "id" | "title" | "startsAt" | "endsAt" | "address">) {
  try {
    openCalendar({ id: item.id, title: item.title, start: Date.parse(item.startsAt || ""), end: Date.parse(item.endsAt || ""), place: item.address });
  } catch {
    uni.showToast({ title: "无法打开日历，请检查设备是否已安装日历应用", icon: "none" });
  }
}

export function chooseReminder(item: SearchResult, userId: string) {
  const startsAt = Date.parse(item.publicWindowStartsAt || "");
  const leadTimes = [5, 10].filter(minutes => startsAt - minutes * 60_000 > Date.now());
  if (!leadTimes.length) {
    uni.showToast({ title: "已进入开抢前 5 分钟", icon: "none" });
    return;
  }
  const key = `jubensha.reminder:${userId}:${item.id}:${startsAt}`;
  if (uni.getStorageSync(key)) {
    uni.showToast({ title: "本设备已为这个场次设置提醒", icon: "none" });
    return;
  }
  uni.showActionSheet({
    itemList: leadTimes.map(minutes => `开抢前 ${minutes} 分钟提醒`),
    success: ({ tapIndex }) => {
      const lead = leadTimes[tapIndex];
      if (!lead || uni.getStorageSync(key)) return;
      try {
        const reminderAt = startsAt - lead * 60_000;
        if (reminderAt <= Date.now()) throw new Error("提醒时间已过，请重新选择");
        // #ifdef APP-PLUS
        if (!plus.push?.createMessage) {
          openCalendar({ id: `reminder-${item.id}`, title: `${item.title}将在 ${lead} 分钟后开抢`, start: reminderAt, end: startsAt });
          uni.showToast({ title: "请在系统日历保存并开启通知", icon: "none" });
          return;
        }
        plus.push.createMessage(`${item.title}将在 ${lead} 分钟后公开开抢`, item.id,
          { title: "剧局即刻开抢提醒", delay: Math.ceil((reminderAt - Date.now()) / 1000), cover: false });
        // #endif
        // #ifdef H5
        openCalendar({ id: `reminder-${item.id}`, title: `${item.title}公开开抢`, start: startsAt, lead });
        // #endif
        uni.setStorageSync(key, lead);
        // #ifdef APP-PLUS
        uni.showToast({ title: "已设置本机提醒", icon: "none" });
        // #endif
        // #ifdef H5
        uni.showToast({ title: "请将下载的提醒导入日历", icon: "none" });
        // #endif
      } catch (error) {
        uni.showToast({ title: (error as Error).message || "设置提醒失败", icon: "none" });
      }
    }
  });
}
