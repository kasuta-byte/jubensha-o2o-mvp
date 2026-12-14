import type { ScriptMetadata } from "./types.js";

export function normalizeScriptMetadata(input?: ScriptMetadata): ScriptMetadata | undefined {
  if (!input) return undefined;
  const metadata: ScriptMetadata = {};
  for (const key of ["author", "releaseFormat"] as const) {
    const value = input[key]?.trim();
    if (value && value.length > 100) throw new Error("作者和发行方式最多 100 个字符");
    if (value) metadata[key] = value;
  }
  for (const key of ["tags", "difficulty", "audience"] as const) {
    const values = [...new Set(input[key]?.map((value) => value.trim()).filter(Boolean))];
    if (values.length > 12 || values.some((value) => value.length > 30)) throw new Error("每项最多 12 个标签，单个标签最多 30 个字符");
    if (values.length) metadata[key] = values;
  }
  if (input.durationMinutes) {
    const { min, max } = input.durationMinutes;
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 1440) {
      throw new Error("建议时长须为 1–1440 分钟，结束范围不能小于起始范围");
    }
    metadata.durationMinutes = { min, max };
  }
  return Object.keys(metadata).length ? metadata : undefined;
}
