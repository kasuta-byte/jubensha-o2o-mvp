import type { SessionCard } from "../types";

export const EMOTION_FILTERS = ["全部", "遗憾", "救赎", "暗恋", "高共鸣", "慢热友好", "新手可"] as const;

export function getSessionMoodTags(
  session: Pick<SessionCard, "title" | "scriptType" | "popularity">
): string[] {
  const text = `${session.title} ${session.scriptType}`;
  const moods = ["遗憾", "救赎", "暗恋", "高共鸣", "慢热友好", "新手可"];
  const index = (session.title.length + session.scriptType.length + session.popularity) % moods.length;
  const generatedMood = moods[index];

  if (/情感|爱情|情感本/.test(text)) {
    return Array.from(new Set(["高共鸣", "慢热友好", generatedMood]));
  }

  return Array.from(new Set([generatedMood, session.popularity >= 80 ? "高共鸣" : "新手可"]));
}

export function getSessionStateCopy(
  session: Pick<
    SessionCard,
    "type" | "isVipOnlyNow" | "currentUserCanGrab" | "remainingSeats" | "availableRoleCount"
  >
): string {
  if (session.type === "grab" && session.isVipOnlyNow && !session.currentUserCanGrab) {
    return "VIP 首轮开放";
  }

  if (session.type === "grab") {
    return `${session.availableRoleCount ?? session.remainingSeats} 个角色可选`;
  }

  return `${session.remainingSeats} 个拼车位置`;
}

export function matchesEmotion(
  session: Pick<SessionCard, "title" | "scriptType" | "popularity">,
  emotion: string
): boolean {
  return emotion === "全部" || getSessionMoodTags(session).includes(emotion);
}
