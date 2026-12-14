import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, ilike, or } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans, poles } from "@/db/schema";
import { getCurrentSession } from "@/lib/auth-server";

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session || session.user.role !== "DISHUB_ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = request.nextUrl.searchParams;
  const kecamatanId = Number(sp.get("kecamatanId") ?? 0);
  const query = sp.get("q")?.trim() ?? "";
  const limit = Math.min(Number(sp.get("limit") ?? 50), 200);

  const filters = [];
  if (kecamatanId > 0) {
    filters.push(eq(poles.kecamatanId, kecamatanId));
  }
  if (query) {
    filters.push(
      or(ilike(poles.code, `%${query}%`), ilike(poles.roadName, `%${query}%`))
    );
  }

  const rows = await db
    .select({
      id: poles.id,
      code: poles.code,
      kecamatanId: poles.kecamatanId,
      kecamatanName: kecamatans.name,
      shortCode: kecamatans.shortCode,
      roadName: poles.roadName,
      roadHierarchy: poles.roadHierarchy,
      lampType: poles.lampType,
      wattageW: poles.wattageW,
      poleHeightM: poles.poleHeightM,
      panelCode: poles.panelCode,
      status: poles.status,
      lng: poles.lng,
      lat: poles.lat,
    })
    .from(poles)
    .innerJoin(kecamatans, eq(poles.kecamatanId, kecamatans.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(asc(poles.code))
    .limit(limit);

  return NextResponse.json({ poles: rows });
}
