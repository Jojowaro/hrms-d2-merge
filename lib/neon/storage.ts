// Pengganti Supabase Storage. Neon hanya database, jadi file (lampiran tiket D3, sampel wajah D3,
// CV & sertifikat D2) disimpan di folder lokal NEON_STORAGE_DIR (default ".neon-storage").
// Catatan: di hosting serverless (mis. Vercel) folder ini tidak permanen — pakai VPS atau
// ganti implementasi ini ke object storage (S3/R2/Vercel Blob) sebelum produksi.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { signToken, verifyToken } from "@/lib/neon/auth";

function storageRoot() {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.NEON_STORAGE_DIR || ".neon-storage");
}

function safeSegment(value: string) {
  return /^[A-Za-z0-9._-]+$/.test(value) && value !== "." && value !== "..";
}

/** Path aman di dalam folder storage; tolak "..", path absolut, dan karakter aneh. */
export function resolveObjectPath(bucket: string, objectPath: string) {
  const decoded = decodeURIComponent(objectPath).replace(/^\/+/, "");
  const segments = decoded.split("/").filter(Boolean);
  if (!safeSegment(bucket) || !segments.length || !segments.every((segment) => /^[^\\/\0]+$/.test(segment) && segment !== "." && segment !== "..")) {
    throw new Error("Path file tidak valid");
  }
  const full = path.join(/*turbopackIgnore: true*/ storageRoot(), bucket, ...segments);
  if (!full.startsWith(path.join(/*turbopackIgnore: true*/ storageRoot(), bucket) + path.sep)) throw new Error("Path file tidak valid");
  return { full, key: segments.join("/") };
}

export async function putObject(bucket: string, objectPath: string, data: ArrayBuffer, contentType: string, upsert: boolean) {
  const { full, key } = resolveObjectPath(bucket, objectPath);
  await mkdir(path.dirname(full), { recursive: true });
  try {
    await writeFile(full, Buffer.from(data), { flag: upsert ? "w" : "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return { ok: false as const, status: 409, error: "Duplicate", message: "The resource already exists" };
    throw error;
  }
  await writeFile(`${full}.meta.json`, JSON.stringify({ contentType, size: data.byteLength, updatedAt: new Date().toISOString() }));
  return { ok: true as const, key: `${bucket}/${key}` };
}

export async function getObject(bucket: string, objectPath: string) {
  const { full } = resolveObjectPath(bucket, objectPath);
  const [data, meta] = await Promise.all([
    readFile(full),
    readFile(`${full}.meta.json`, "utf8").then((text) => JSON.parse(text) as { contentType?: string }, () => ({}) as { contentType?: string }),
  ]);
  return { data, contentType: meta.contentType || "application/octet-stream" };
}

export async function removeObjects(bucket: string, paths: string[]) {
  const removed: { name: string; bucket_id: string }[] = [];
  for (const objectPath of paths) {
    try {
      const { full, key } = resolveObjectPath(bucket, objectPath);
      await rm(full, { force: true });
      await rm(`${full}.meta.json`, { force: true });
      removed.push({ name: key, bucket_id: bucket });
    } catch {
      // Abaikan path tidak valid, sama seperti Supabase yang melewati file yang tidak ada.
    }
  }
  return removed;
}

export function createSignedPath(bucket: string, objectPath: string, expiresIn: number) {
  const { key } = resolveObjectPath(bucket, objectPath);
  const token = signToken({ typ: "storage", bucket, key, exp: Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(expiresIn || 60)) });
  return `/object/sign/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}?token=${token}`;
}

export function verifySignedPath(bucket: string, objectPath: string, token: string) {
  const payload = verifyToken<{ typ?: string; bucket?: string; key?: string }>(token);
  if (!payload || payload.typ !== "storage") return false;
  const { key } = resolveObjectPath(bucket, objectPath);
  return payload.bucket === bucket && payload.key === key;
}
