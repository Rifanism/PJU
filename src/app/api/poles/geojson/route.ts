import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { sql } from "drizzle-orm";
import { db } from "@/db";

const getCachedPolesGeoJson = unstable_cache(
  async () => {
    const res = await db.execute<{
      id: number;
      code: string;
      status: string;
      road_name: string;
      road_hierarchy: string;
      lamp_type: string;
      wattage_w: number;
      lng: number;
      lat: number;
      kecamatan_name: string;
      active_ticket_code: string | null;
    }>(sql`
      SELECT
        p.id,
        p.code,
        p.status,
        p.road_name,
        p.road_hierarchy,
        p.lamp_type,
        p.wattage_w,
        p.lng,
        p.lat,
        k.name AS kecamatan_name,
        (
          SELECT t.ticket_code
          FROM tickets t
          WHERE t.pole_id = p.id
            AND t.status IN ('PENDING', 'VERIFIED', 'IN_PROGRESS', 'ESCALATED_PLN')
          ORDER BY t.created_at DESC
          LIMIT 1
        ) AS active_ticket_code
      FROM poles p
      JOIN kecamatans k ON k.id = p.kecamatan_id
    `);

    return {
      type: "FeatureCollection" as const,
      features: res.rows.map((row) => ({
        type: "Feature" as const,
        geometry: {
          type: "Point" as const,
          coordinates: [row.lng, row.lat],
        },
        properties: {
          id: row.id,
          code: row.code,
          status: row.status,
          roadName: row.road_name,
          roadHierarchy: row.road_hierarchy,
          lampType: row.lamp_type,
          wattageW: row.wattage_w,
          kecamatan: row.kecamatan_name,
          ticketCode: row.active_ticket_code,
        },
      })),
    };
  },
  ["poles-geojson-v1"],
  {
    tags: ["poles-geojson"],
    revalidate: 3600,
  }
);

export async function GET() {
  const geojson = await getCachedPolesGeoJson();
  return NextResponse.json(geojson, {
    headers: {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}
