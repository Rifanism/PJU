import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  kecamatans,
  partUsages,
  poles,
  spareParts,
  teams,
  tickets,
} from "@/db/schema";
import {
  DisposisiClient,
  type DisposisiTab,
} from "@/components/admin/DisposisiClient";
import type { TicketStatus } from "@/lib/constants";
import {
  calculateSlaStatus,
  formatRemainingDuration,
} from "@/server/services/priority-sla";

export const dynamic = "force-dynamic";

const VALID_TABS: DisposisiTab[] = ["verifikasi", "berjalan", "pln", "gudang"];

export default async function AdminDisposisiPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab: DisposisiTab = VALID_TABS.includes(tab as DisposisiTab)
    ? (tab as DisposisiTab)
    : "verifikasi";

  const [ticketRows, teamRows, partRows, usageRows] = await Promise.all([
    db
      .select({
        ticket: tickets,
        poleCode: poles.code,
        panelCode: poles.panelCode,
        kecamatanName: kecamatans.name,
        teamName: teams.name,
      })
      .from(tickets)
      .leftJoin(poles, eq(tickets.poleId, poles.id))
      .leftJoin(kecamatans, eq(tickets.kecamatanId, kecamatans.id))
      .leftJoin(teams, eq(tickets.assignedTeamId, teams.id))
      .orderBy(desc(tickets.priorityScore), desc(tickets.createdAt))
      .limit(100),
    db
      .select({ id: teams.id, name: teams.name, code: teams.code })
      .from(teams)
      .where(eq(teams.isActive, true))
      .orderBy(asc(teams.code)),
    db.select().from(spareParts).orderBy(asc(spareParts.sku)),
    db
      .select({
        id: partUsages.id,
        ticketCode: tickets.ticketCode,
        partName: spareParts.name,
        qtyUsed: partUsages.qtyUsed,
        unit: spareParts.unit,
        recordedByName: partUsages.recordedByName,
        createdAt: partUsages.createdAt,
      })
      .from(partUsages)
      .innerJoin(tickets, eq(partUsages.ticketId, tickets.id))
      .innerJoin(spareParts, eq(partUsages.sparePartId, spareParts.id))
      .orderBy(desc(partUsages.createdAt))
      .limit(20),
  ]);

  const mappedTickets = ticketRows.map((row) => {
    const sla = calculateSlaStatus({
      status: row.ticket.status as TicketStatus,
      slaStartedAt: row.ticket.slaStartedAt,
      slaPausedAt: row.ticket.slaPausedAt,
      slaPausedTotalSeconds: row.ticket.slaPausedTotalSeconds,
      resolvedAt: row.ticket.resolvedAt,
    });
    return {
      id: row.ticket.id,
      ticketCode: row.ticket.ticketCode,
      poleCode: row.poleCode,
      panelCode: row.panelCode,
      kecamatanName: row.kecamatanName,
      hazardCategory: row.ticket.hazardCategory,
      isEmergency: row.ticket.isEmergency,
      priorityScore: row.ticket.priorityScore,
      upvoteCount: row.ticket.upvoteCount,
      status: row.ticket.status,
      beforePhotoKey: row.ticket.beforePhotoKey,
      description: row.ticket.description,
      plnNotes: row.ticket.plnNotes,
      teamName: row.teamName,
      createdAtIso: row.ticket.createdAt.toISOString(),
      slaRemainingLabel:
        sla.state === "NOT_STARTED"
          ? "Menunggu"
          : sla.state === "PAUSED"
            ? "Dijeda"
            : formatRemainingDuration(sla.remainingSeconds),
      slaIsWarning: sla.isWarning,
      slaIsBreached: sla.isBreached,
    };
  });

  return (
    <DisposisiClient
      initialTab={initialTab}
      tickets={mappedTickets}
      teams={teamRows}
      spareParts={partRows}
      partUsages={usageRows.map((u) => ({
        ...u,
        createdAtIso: u.createdAt.toISOString(),
      }))}
    />
  );
}
