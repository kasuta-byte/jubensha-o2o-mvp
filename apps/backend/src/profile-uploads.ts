import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Map([["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"]]);

export async function saveProfileAvatar(input: { mimetype: string; toBuffer: () => Promise<Buffer> }, root: string) {
  const extension = allowedTypes.get(input.mimetype);
  if (!extension) throw new Error("仅支持 JPG、PNG 或 WebP 图片");
  const buffer = await input.toBuffer();
  if (buffer.length > MAX_AVATAR_BYTES) throw new Error("头像不能超过 5MB");
  await mkdir(root, { recursive: true });
  const filename = `${randomUUID()}${extension}`;
  await writeFile(join(root, filename), buffer);
  return `/uploads/avatars/${filename}`;
}
