import { db } from "@/db";
import { tickets } from "@/db/schema";
import type { TicketStatus } from "@/lib/constants";
import { getKecamatanDisparityStats } from "@/server/queries/spatial";
import { calculateSlaStatus } from "@/server/services/priority-sla";
import { ExecutiveAnalyticsClient } from "@/components/eksekutif/ExecutiveAnalyticsClient";

export const dynamic = "force-dynamic";

export default async function AdminLaporanPage() {
  const [disparityRows, allTickets] = await Promise.all([
    getKecamatanDisparityStats(),
    db.select().from(tickets),
  ]);

  const resolvedTickets = allTickets.filter((t) => t.status === "RESOLVED");
  let slaCompliantCount = 0;
  let totalMttrSeconds = 0;

  for (const t of resolvedTickets) {
    const sla = calculateSlaStatus({
      status: t.status as TicketStatus,
      slaStartedAt: t.slaStartedAt,
      slaPausedAt: t.slaPausedAt,
      slaPausedTotalSeconds: t.slaPausedTotalSeconds,
      resolvedAt: t.resolvedAt,
    });
    if (!sla.isBreached) slaCompliantCount++;
    totalMttrSeconds += sla.elapsedSeconds;
  }

  const slaCompliancePercent =
    resolvedTickets.length > 0
      ? Math.round((slaCompliantCount / resolvedTickets.length) * 100)
      : 100;
  const avgMttrHours =
    resolvedTickets.length > 0
      ? Math.round((totalMttrSeconds / resolvedTickets.length / 3600) * 10) / 10
      : 0;

  return (
    <ExecutiveAnalyticsClient
      disparityRows={disparityRows}
      summary={{
        totalTickets: allTickets.length,
        resolvedCount: resolvedTickets.length,
        slaCompliantCount,
        slaCompliancePercent,
        avgMttrHours,
        disparityRows,
      }}
    />
  );
}
