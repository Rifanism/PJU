"use client";

const TARGET_MAX_BYTES = 300 * 1024; // 300 KB sesuai PRD Bagian 6

/**
 * Mengompresi gambar HTMLCanvasElement di sisi klien hingga <= 300 KB.
 */
export async function compressCanvasToMax300KB(
  canvas: HTMLCanvasElement,
  maxBytes: number = TARGET_MAX_BYTES
): Promise<Blob> {
  let workingCanvas = canvas;
  const maxDim = 1280;
  if (canvas.width > maxDim || canvas.height > maxDim) {
    const scale = Math.min(maxDim / canvas.width, maxDim / canvas.height);
    const resized = document.createElement("canvas");
    resized.width = Math.round(canvas.width * scale);
    resized.height = Math.round(canvas.height * scale);
    const ctx = resized.getContext("2d");
    if (ctx) {
      ctx.drawImage(canvas, 0, 0, resized.width, resized.height);
      workingCanvas = resized;
    }
  }

  let quality = 0.85;
  let blob = await canvasToBlob(workingCanvas, "image/jpeg", quality);

  while (blob.size > maxBytes && quality > 0.25) {
    quality -= 0.1;
    blob = await canvasToBlob(workingCanvas, "image/jpeg", quality);
  }

  if (blob.size > maxBytes) {
    const smaller = document.createElement("canvas");
    smaller.width = Math.round(workingCanvas.width * 0.75);
    smaller.height = Math.round(workingCanvas.height * 0.75);
    const ctx = smaller.getContext("2d");
    if (ctx) {
      ctx.drawImage(workingCanvas, 0, 0, smaller.width, smaller.height);
      blob = await canvasToBlob(smaller, "image/jpeg", 0.7);
    }
  }

  return blob;
}

/**
 * Mengompresi file gambar (kamera atau galeri) hingga <= 300 KB di browser.
 */
export async function compressImageFileToMax300KB(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Canvas context tidak tersedia");
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return compressCanvasToMax300KB(canvas);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("Gagal mengonversi canvas ke gambar."));
      },
      type,
      quality
    );
  });
}

export async function uploadCompressedPhoto(
  blob: Blob,
  folder: "before" | "after" | "upvote"
): Promise<string> {
  const formData = new FormData();
  formData.append("file", blob, `capture-${Date.now()}.jpg`);
  formData.append("folder", folder);

  const res = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? "Gagal mengunggah foto bukti.");
  }

  const data = (await res.json()) as { key: string };
  return data.key;
}
