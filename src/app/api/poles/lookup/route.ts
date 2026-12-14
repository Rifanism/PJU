import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans, poles } from "@/db/schema";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")?.trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ error: "Kode tiang wajib diisi" }, { status: 400 });
  }

  const rows = await db
    .select({
      id: poles.id,
      code: poles.code,
      roadName: poles.roadName,
      roadHierarchy: poles.roadHierarchy,
      lampType: poles.lampType,
      wattageW: poles.wattageW,
      status: poles.status,
      lng: poles.lng,
      lat: poles.lat,
      kecamatanName: kecamatans.name,
    })
    .from(poles)
    .innerJoin(kecamatans, eq(poles.kecamatanId, kecamatans.id))
    .where(eq(poles.code, code))
    .limit(1);

  if (rows.length === 0) {
    return NextResponse.json({ error: "Tiang tidak ditemukan" }, { status: 404 });
  }

  return NextResponse.json({ pole: rows[0] });
}
