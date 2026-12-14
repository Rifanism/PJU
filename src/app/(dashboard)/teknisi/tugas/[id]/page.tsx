import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans, poles, spareParts, tickets } from "@/db/schema";
import { TechnicianTaskDetailClient } from "@/components/teknisi/TechnicianTaskDetailClient";

export const dynamic = "force-dynamic";

export default async function TeknisiTaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isFinite(ticketId)) notFound();

  const [rows, partsRows] = await Promise.all([
    db
      .select({
        ticket: tickets,
        poleCode: poles.code,
        roadName: poles.roadName,
        kecamatanName: kecamatans.name,
      })
      .from(tickets)
      .leftJoin(poles, eq(tickets.poleId, poles.id))
      .leftJoin(kecamatans, eq(tickets.kecamatanId, kecamatans.id))
      .where(eq(tickets.id, ticketId))
      .limit(1),
    db
      .select({
        id: spareParts.id,
        sku: spareParts.sku,
        name: spareParts.name,
        unit: spareParts.unit,
        stockQty: spareParts.stockQty,
      })
      .from(spareParts)
      .orderBy(asc(spareParts.name)),
  ]);

  if (rows.length === 0) notFound();
  const r = rows[0];

  return (
    <TechnicianTaskDetailClient
      task={{
        id: r.ticket.id,
        ticketCode: r.ticket.ticketCode,
        poleCode: r.poleCode,
        roadName: r.roadName,
        kecamatanName: r.kecamatanName,
        lng: r.ticket.lng,
        lat: r.ticket.lat,
        hazardCategory: r.ticket.hazardCategory,
        status: r.ticket.status,
        beforePhotoKey: r.ticket.beforePhotoKey,
        description: r.ticket.description,
      }}
      spareParts={partsRows}
    />
  );
}
