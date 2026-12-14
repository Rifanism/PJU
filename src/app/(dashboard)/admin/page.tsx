import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans, poles, spareParts, tickets } from "@/db/schema";
import { AdminCommandMap } from "@/components/admin/AdminCommandMap";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusDot,
} from "@/components/ui/primitives";
import {
  HAZARD_META,
  type HazardCategory,
  type TicketStatus,
} from "@/lib/constants";
import {
  calculateSlaStatus,
  formatRemainingDuration,
} from "@/server/services/priority-sla";

export const dynamic = "force-dynamic";

export default async function AdminCommandCenterPage() {
  const [poleSummary, activeTicketsRows, lowStockRows] = await Promise.all([
    db.execute<{
      total: string;
      normal: string;
      pending: string;
      verified: string;
      in_progress: string;
      escalated_pln: string;
    }>(sql`
      SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE status = 'NORMAL') AS normal,
        COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
        COUNT(*) FILTER (WHERE status = 'VERIFIED') AS verified,
        COUNT(*) FILTER (WHERE status = 'IN_PROGRESS') AS in_progress,
        COUNT(*) FILTER (WHERE status = 'ESCALATED_PLN') AS escalated_pln
      FROM poles
    `),
    db
      .select({
        ticket: tickets,
        poleCode: poles.code,
        kecamatanName: kecamatans.name,
      })
      .from(tickets)
      .leftJoin(poles, eq(tickets.poleId, poles.id))
      .leftJoin(kecamatans, eq(tickets.kecamatanId, kecamatans.id))
      .where(
        sql`${tickets.status} IN ('PENDING', 'VERIFIED', 'IN_PROGRESS', 'ESCALATED_PLN')`
      )
      .orderBy(desc(tickets.priorityScore), desc(tickets.createdAt))
      .limit(10),
    db
      .select({ id: spareParts.id })
      .from(spareParts)
      .where(sql`${spareParts.stockQty} <= ${spareParts.minStockQty}`),
  ]);

  const stats = poleSummary.rows[0];
  const totalCount = Number(stats?.total ?? 0);
  const normalCount = Number(stats?.normal ?? 0);
  const pendingCount = Number(stats?.pending ?? 0);
  const ongoingCount =
    Number(stats?.verified ?? 0) + Number(stats?.in_progress ?? 0);
  const plnCount = Number(stats?.escalated_pln ?? 0);

  const enrichedTickets = activeTicketsRows.map((row) => ({
    ...row,
    sla: calculateSlaStatus({
      status: row.ticket.status as TicketStatus,
      slaStartedAt: row.ticket.slaStartedAt,
      slaPausedAt: row.ticket.slaPausedAt,
      slaPausedTotalSeconds: row.ticket.slaPausedTotalSeconds,
      resolvedAt: row.ticket.resolvedAt,
    }),
  }));

  const slaWarningsCount = enrichedTickets.filter(
    (t) => t.sla.isWarning || t.sla.isBreached
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-0.015em] text-[#111827]">
          Ringkasan PJU
        </h1>
        {(slaWarningsCount > 0 || lowStockRows.length > 0) && (
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#6b7487]">
            {slaWarningsCount > 0 && (
              <Link
                href="/admin/disposisi?tab=berjalan"
                className="text-[#dc2626] hover:underline"
              >
                {slaWarningsCount} tiket mendekati batas SLA
              </Link>
            )}
            {slaWarningsCount > 0 && lowStockRows.length > 0 && <span>·</span>}
            {lowStockRows.length > 0 && (
              <Link
                href="/admin/disposisi?tab=gudang"
                className="text-[#4b5565] hover:text-[#111827] hover:underline"
              >
                {lowStockRows.length} stok suku cadang menipis
              </Link>
            )}
          </div>
        )}
      </div>

      {/* 1 Strip Metrik Ringkas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#111827]/8 rounded-xl border border-[#111827]/8 bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
        <div className="p-5">
          <div className="text-xs text-[#6b7487]">Tiang normal</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#111827]">
              {normalCount.toLocaleString("id-ID")}
            </span>
            <span className="text-xs text-[#6b7487] tabular-nums">
              / {totalCount.toLocaleString("id-ID")}
            </span>
          </div>
        </div>

        <Link
          href="/admin/disposisi?tab=verifikasi"
          className="p-5 hover:bg-[#f5f7fa] transition-colors duration-150"
        >
          <div className="text-xs text-[#6b7487]">Perlu verifikasi</div>
          <div
            className={`mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums ${
              pendingCount > 0 ? "text-[#dc2626]" : "text-[#111827]"
            }`}
          >
            {pendingCount.toLocaleString("id-ID")}
          </div>
        </Link>

        <Link
          href="/admin/disposisi?tab=berjalan"
          className="p-5 hover:bg-[#f5f7fa] transition-colors duration-150"
        >
          <div className="text-xs text-[#6b7487]">Dalam penanganan</div>
          <div className="mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#111827]">
            {ongoingCount.toLocaleString("id-ID")}
          </div>
        </Link>

        <Link
          href="/admin/disposisi?tab=pln"
          className="p-5 hover:bg-[#f5f7fa] transition-colors duration-150"
        >
          <div className="text-xs text-[#6b7487]">Eskalasi PLN</div>
          <div className="mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#111827]">
            {plnCount.toLocaleString("id-ID")}
          </div>
        </Link>
      </div>

      {/* Antrean Tiket Prioritas */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Antrean prioritas</CardTitle>
          <Link
            href="/admin/disposisi"
            className="text-xs text-[#4b5565] hover:text-[#111827] hover:underline"
          >
            Kelola tiket
          </Link>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {enrichedTickets.length === 0 ? (
            <p className="py-4 text-sm text-[#6b7487]">
              Tidak ada tiket aktif saat ini
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#111827]/8 text-[#6b7487]">
                  <th className="pb-2 font-normal">Tiket</th>
                  <th className="pb-2 font-normal">Lokasi</th>
                  <th className="pb-2 font-normal">Gangguan</th>
                  <th className="pb-2 font-normal">Status &amp; SLA</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111827]/6">
                {enrichedTickets.map(
                  ({ ticket, poleCode, kecamatanName, sla }) => {
                    const hazard =
                      HAZARD_META[ticket.hazardCategory as HazardCategory] ??
                      HAZARD_META.LAMP_OUT;
                    const targetTab =
                      ticket.status === "PENDING"
                        ? "verifikasi"
                        : ticket.status === "ESCALATED_PLN"
                          ? "pln"
                          : "berjalan";

                    return (
                      <tr
                        key={ticket.id}
                        className="h-11 hover:bg-[#f5f7fa] transition-colors duration-150"
                      >
                        <td className="py-2 pr-3 font-mono font-medium tabular-nums">
                          <Link
                            href={`/admin/disposisi?tab=${targetTab}`}
                            className="text-[#111827] hover:underline"
                          >
                            {ticket.ticketCode}
                          </Link>
                        </td>
                        <td className="py-2 pr-3 text-[#4b5565]">
                          <span className="font-mono text-[#111827]">
                            {poleCode ?? "GPS"}
                          </span>{" "}
                          · {kecamatanName ?? "-"}
                        </td>
                        <td className="py-2 pr-3 text-[#111827]">
                          {hazard.label}
                          {ticket.isEmergency && (
                            <span className="ml-2 text-[#dc2626] font-medium">
                              · Darurat
                            </span>
                          )}
                        </td>
                        <td className="py-2">
                          <div className="flex items-center gap-3">
                            <StatusDot status={ticket.status as TicketStatus} />
                            <span
                              className={`font-mono text-xs tabular-nums ${
                                sla.isBreached
                                  ? "text-[#dc2626]"
                                  : sla.isWarning
                                    ? "text-[#d97706]"
                                    : "text-[#6b7487]"
                              }`}
                            >
                              {sla.state === "NOT_STARTED"
                                ? "Menunggu"
                                : sla.state === "PAUSED"
                                  ? "Dijeda"
                                  : formatRemainingDuration(
                                      sla.remainingSeconds
                                    )}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                )}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Peta Instrumen Malam */}
      <Card>
        <CardContent className="pt-5">
          <AdminCommandMap />
        </CardContent>
      </Card>
    </div>
  );
}
