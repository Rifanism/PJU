import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans, poles } from "@/db/schema";
import { AssetManagerClient } from "@/components/admin/AssetManagerClient";

export const dynamic = "force-dynamic";

export default async function AdminAsetPage() {
  const [kecRows, poleRows] = await Promise.all([
    db
      .select({
        id: kecamatans.id,
        name: kecamatans.name,
        shortCode: kecamatans.shortCode,
        kodeKec: kecamatans.kodeKec,
      })
      .from(kecamatans)
      .orderBy(asc(kecamatans.kodeKec)),
    db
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
      .orderBy(asc(poles.code))
      .limit(60),
  ]);

  return <AssetManagerClient initialPoles={poleRows} kecamatans={kecRows} />;
}
