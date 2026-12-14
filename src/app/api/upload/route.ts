import { NextRequest, NextResponse } from "next/server";
import { MAX_UPLOAD_BYTES, saveLocalPhoto } from "@/lib/storage/local";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") ?? "before");
    const folder =
      folderRaw === "after" || folderRaw === "upvote" ? folderRaw : "before";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File foto tidak ditemukan." },
        { status: 400 }
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Format file harus berupa gambar." },
        { status: 400 }
      );
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error: `Ukuran foto (${Math.round(file.size / 1024)} KB) melebihi batas maksimal 300 KB.`,
        },
        { status: 400 }
      );
    }

    const arrayBuf = await file.arrayBuffer();
    const ext = file.type.includes("webp")
      ? "webp"
      : file.type.includes("png")
        ? "png"
        : "jpg";

    const key = await saveLocalPhoto(Buffer.from(arrayBuf), folder, ext);
    return NextResponse.json({ key, size: file.size });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload gagal";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
