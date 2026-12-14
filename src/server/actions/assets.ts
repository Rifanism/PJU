"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { kecamatans, poles } from "@/db/schema";
import { assertActionRole } from "@/lib/auth-server";

const createPoleSchema = z.object({
  kecamatanId: z.number().int().positive(),
  roadName: z.string().trim().min(3),
  roadHierarchy: z.enum(["ARTERI", "KOLEKTOR", "LINGKUNGAN"]),
  lampType: z.enum(["LED", "CONVENTIONAL"]),
  wattageW: z.number().int().min(10).max(1000),
  poleHeightM: z.number().min(3).max(25),
  panelCode: z.string().trim().max(40).optional(),
  lng: z.number().min(104).max(107),
  lat: z.number().min(-6.5).max(-4.5),
});

export async function createPoleAsset(raw: z.infer<typeof createPoleSchema>) {
  await assertActionRole(["DISHUB_ADMIN"]);
  const input = createPoleSchema.parse(raw);

  const [kec] = await db
    .select()
    .from(kecamatans)
    .where(eq(kecamatans.id, input.kecamatanId))
    .limit(1);
  if (!kec) throw new Error("Kecamatan tidak ditemukan.");

  const countRes = await db.execute<{ cnt: string }>(
    sql`SELECT COUNT(*) AS cnt FROM poles WHERE kecamatan_id = ${kec.id}`
  );
  const nextNum = Number(countRes.rows[0]?.cnt ?? 0) + 1;
  const code = `BDL-${kec.shortCode}-${String(nextNum).padStart(4, "0")}`;

  await db.execute(sql`
    INSERT INTO poles (
      code, kecamatan_id, road_name, road_hierarchy, lamp_type,
      wattage_w, pole_height_m, panel_code, status, lng, lat, geom, installed_year
    ) VALUES (
      ${code},
      ${kec.id},
      ${input.roadName},
      ${input.roadHierarchy},
      ${input.lampType},
      ${input.wattageW},
      ${input.poleHeightM},
      ${input.panelCode || `PNL-${kec.shortCode}-01`},
      'NORMAL',
      ${input.lng},
      ${input.lat},
      ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326),
      ${new Date().getFullYear()}
    )
  `);

  revalidateTag("poles-geojson");
  revalidatePath("/admin/aset");
  return { code };
}

export async function updatePoleAsset(input: {
  id: number;
  roadName: string;
  roadHierarchy: "ARTERI" | "KOLEKTOR" | "LINGKUNGAN";
  lampType: "LED" | "CONVENTIONAL";
  wattageW: number;
  poleHeightM: number;
  panelCode?: string | null;
}) {
  await assertActionRole(["DISHUB_ADMIN"]);
  await db
    .update(poles)
    .set({
      roadName: input.roadName.trim(),
      roadHierarchy: input.roadHierarchy,
      lampType: input.lampType,
      wattageW: input.wattageW,
      poleHeightM: input.poleHeightM,
      panelCode: input.panelCode?.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(poles.id, input.id));

  revalidateTag("poles-geojson");
  revalidatePath("/admin/aset");
}
