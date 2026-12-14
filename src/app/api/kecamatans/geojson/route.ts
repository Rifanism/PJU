import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans } from "@/db/schema";

const getCachedKecamatanGeoJson = unstable_cache(
  async () => {
    const rows = await db
      .select({
        id: kecamatans.id,
        kodeKec: kecamatans.kodeKec,
        shortCode: kecamatans.shortCode,
        name: kecamatans.name,
        boundaryGeojson: kecamatans.boundaryGeojson,
      })
      .from(kecamatans)
      .orderBy(asc(kecamatans.kodeKec));

    return {
      type: "FeatureCollection" as const,
      features: rows.map((r) => ({
        type: "Feature" as const,
        properties: {
          id: r.id,
          kodeKec: r.kodeKec,
          shortCode: r.shortCode,
          name: r.name,
        },
        geometry: r.boundaryGeojson,
      })),
    };
  },
  ["kecamatans-geojson-v1"],
  { tags: ["kecamatans-geojson"], revalidate: 86400 }
);

export async function GET() {
  const fc = await getCachedKecamatanGeoJson();
  return NextResponse.json(fc, {
    headers: {
      "Cache-Control": "public, max-age=86400",
    },
  });
}
