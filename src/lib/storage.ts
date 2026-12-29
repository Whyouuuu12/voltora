import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const ALLOWED: Record<string, { ext: string; kind: string }> = {
  "image/jpeg": { ext: "jpg", kind: "jpeg" },
  "image/png": { ext: "png", kind: "png" },
  "image/webp": { ext: "webp", kind: "webp" },
  "image/avif": { ext: "avif", kind: "avif" },
};

/** Checks the file signature so a renamed executable cannot pass as an image. */
export function detectImageKind(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "png";
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "webp";
  const brand = String.fromCharCode(bytes[4]!, bytes[5]!, bytes[6]!, bytes[7]!, bytes[8]!, bytes[9]!, bytes[10]!, bytes[11]!);
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70 && (brand === "avif" || brand === "avis" || brand === "mif1")) return "avif";
  return null;
}

export class UploadError extends Error {}

function cloudinaryConfigured(): boolean {
  return Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

export async function saveImage(file: File): Promise<{ url: string; bytes: number }> {
  if (!file || file.size === 0) throw new UploadError("Empty file");
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("Image must be 5 MB or smaller");
  const declared = ALLOWED[file.type];
  if (!declared) throw new UploadError("Only JPG, PNG, WebP and AVIF images are allowed");

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectImageKind(buffer);
  if (!detected || detected !== declared.kind) throw new UploadError("File content does not match its image type");

  if (cloudinaryConfigured()) {
    return saveToCloudinary(buffer, declared.ext);
  }

  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_UPLOADS !== "true") {
    throw new UploadError("Object storage is not configured. Set Cloudinary credentials to enable uploads.");
  }

  const dir = path.join(process.cwd(), "public", "uploads");
  await mkdir(dir, { recursive: true });
  const filename = `${randomUUID()}.${declared.ext}`;
  await writeFile(path.join(dir, filename), buffer);
  return { url: `/uploads/${filename}`, bytes: buffer.length };
}

async function saveToCloudinary(buffer: Buffer, ext: string): Promise<{ url: string; bytes: number }> {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME!;
  const apiKey = process.env.CLOUDINARY_API_KEY!;
  const apiSecret = process.env.CLOUDINARY_API_SECRET!;
  const folder = process.env.CLOUDINARY_FOLDER || "voltora/products";
  const timestamp = Math.floor(Date.now() / 1000);
  const toSign = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = createHash("sha1").update(toSign).digest("hex");

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(buffer)], { type: `image/${ext === "jpg" ? "jpeg" : ext}` }), `upload.${ext}`);
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("signature", signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form });
  const data = (await response.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null;
  if (!response.ok || !data?.secure_url) {
    throw new UploadError(`Image upload failed: ${data?.error?.message ?? response.status}`);
  }
  return { url: data.secure_url, bytes: buffer.length };
}

/** Only accepts https URLs or our own /uploads, /products, /brands static paths. */
export function isAllowedImageUrl(value: string): boolean {
  if (/^\/(uploads|products|brands)\/[A-Za-z0-9._/-]+$/.test(value) && !value.includes("..")) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (url.hostname === "res.cloudinary.com") return true;
    if (process.env.NEXT_PUBLIC_SITE_URL && url.hostname === new URL(process.env.NEXT_PUBLIC_SITE_URL).hostname) return true;
    return false;
  } catch {
    return false;
  }
}
