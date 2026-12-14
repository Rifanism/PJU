import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const STORAGE_ROOT = path.resolve(
  process.cwd(),
  process.env.STORAGE_LOCAL_DIR ?? "./storage/uploads"
);

export const MAX_UPLOAD_BYTES = 350 * 1024; // ~300 KB target + toleransi kecil header WebP/JPEG

export async function saveLocalPhoto(
  buffer: Buffer,
  folder: "before" | "after" | "upvote",
  ext: "jpg" | "webp" | "png" = "jpg"
): Promise<string> {
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(
      `Ukuran file (${Math.round(buffer.byteLength / 1024)} KB) melebihi batas maksimal 300 KB.`
    );
  }
  const datePrefix = new Date().toISOString().slice(0, 10);
  const fileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  const relativeKey = `${folder}/${datePrefix}/${fileName}`;
  const fullPath = path.join(STORAGE_ROOT, relativeKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
  return relativeKey;
}

export async function readLocalPhoto(key: string): Promise<{
  buffer: Buffer;
  contentType: string;
} | null> {
  // Cegah path traversal
  const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, "");

  // Placeholder demo SVG untuk tiket seed awal
  if (normalized.startsWith("demo/")) {
    const isAfter = normalized.includes("after");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
      <rect width="800" height="500" fill="${isAfter ? "#052e16" : "#1e1b4b"}"/>
      <circle cx="400" cy="180" r="${isAfter ? 75 : 42}" fill="${isAfter ? "#fde047" : "#475569"}" opacity="${isAfter ? 0.92 : 0.6}"/>
      <rect x="392" y="210" width="16" height="240" fill="#94a3b8"/>
      <text x="400" y="475" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="22">
        ${isAfter ? "LAMP ON - AFTER REPAIR (DEMO)" : "PJU ISSUE REPORTED (DEMO)"}
      </text>
    </svg>`;
    return { buffer: Buffer.from(svg, "utf8"), contentType: "image/svg+xml" };
  }

  const fullPath = path.join(STORAGE_ROOT, normalized);
  if (!fullPath.startsWith(STORAGE_ROOT)) {
    return null;
  }

  try {
    const buffer = await fs.readFile(fullPath);
    const ext = path.extname(fullPath).toLowerCase();
    const contentType =
      ext === ".webp"
        ? "image/webp"
        : ext === ".png"
          ? "image/png"
          : ext === ".svg"
            ? "image/svg+xml"
            : "image/jpeg";
    return { buffer, contentType };
  } catch {
    return null;
  }
}
