import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { extname, join } from "node:path";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const allowedTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);

export async function saveCommunityImage(input: { mimetype: string; filename: string; toBuffer: () => Promise<Buffer> }, root: string) {
  const extension = allowedTypes.get(input.mimetype);
  if (!extension) throw new Error("仅支持 JPG、PNG 或 WebP 图片");
  const buffer = await input.toBuffer();
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error("图片不能超过 5MB");
  await mkdir(root, { recursive: true });
  const filename = `${randomUUID()}${extname(input.filename).toLowerCase() || extension}`;
  const safeFilename = filename.endsWith(extension) ? filename : `${randomUUID()}${extension}`;
  await writeFile(join(root, safeFilename), buffer);
  return `/uploads/community/${safeFilename}`;
}
