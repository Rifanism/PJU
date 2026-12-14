import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Clock, MapPin } from "lucide-react";
import { db } from "@/db";
import { kecamatans, poles, teams, ticketLogs, tickets } from "@/db/schema";
import {
  BeaconCode,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  StatusBadge,
} from "@/components/ui/primitives";
import { HAZARD_META, type HazardCategory, type TicketStatus } from "@/lib/constants";
import { formatDateTimeID } from "@/lib/utils";
import {
  calculateSlaStatus,
  formatRemainingDuration,
} from "@/server/services/priority-sla";

export const dynamic = "force-dynamic";

export default async function LacakTiketPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const normalizedCode = decodeURIComponent(code).trim().toUpperCase();

  const rows = await db
    .select({
      ticket: tickets,
      poleCode: poles.code,
      roadName: poles.roadName,
      kecamatanName: kecamatans.name,
      teamName: teams.name,
    })
    .from(tickets)
    .leftJoin(poles, eq(tickets.poleId, poles.id))
    .leftJoin(kecamatans, eq(tickets.kecamatanId, kecamatans.id))
    .leftJoin(teams, eq(tickets.assignedTeamId, teams.id))
    .where(eq(tickets.ticketCode, normalizedCode))
    .limit(1);

  if (rows.length === 0) {
    notFound();
  }

  const { ticket, poleCode, roadName, kecamatanName, teamName } = rows[0];

  const logs = await db
    .select()
    .from(ticketLogs)
    .where(eq(ticketLogs.ticketId, ticket.id))
    .orderBy(desc(ticketLogs.createdAt));

  const sla = calculateSlaStatus({
    status: ticket.status as TicketStatus,
    slaStartedAt: ticket.slaStartedAt,
    slaPausedAt: ticket.slaPausedAt,
    slaPausedTotalSeconds: ticket.slaPausedTotalSeconds,
    resolvedAt: ticket.resolvedAt,
  });

  const hazard =
    HAZARD_META[ticket.hazardCategory as HazardCategory] ?? HAZARD_META.LAMP_OUT;

  return (
    <div className="min-h-screen bg-[#f5f7fa] pb-12">
      <header className="sticky top-0 z-20 border-b border-[#111827]/8 bg-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-[#4b5565] hover:text-[#111827] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            Peta transparansi
          </Link>
          <BeaconCode code={ticket.ticketCode} status={ticket.status} />
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-6 animate-fade-rise">
        <Card>
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#111827]/8">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-lg font-medium tabular-nums text-[#111827]">
                  {ticket.ticketCode}
                </span>
                <StatusBadge status={ticket.status as TicketStatus} />
                {ticket.isEmergency && (
                  <span className="rounded bg-[#dc2626] px-2 py-0.5 text-[11px] font-medium text-white">
                    Darurat
                  </span>
                )}
              </div>
              <p className="text-sm text-[#4b5565]">
                {hazard.label} · Pelapor {ticket.reporterWaMasked}
              </p>
            </div>

            <div className="flex items-center gap-4 rounded-lg border border-[#111827]/8 bg-[#f5f7fa] px-3.5 py-2 text-xs">
              <div>
                <div className="text-[#6b7487]">Dukungan</div>
                <div className="font-mono font-medium tabular-nums text-[#111827]">
                  {ticket.upvoteCount} warga
                </div>
              </div>
              <div className="h-6 w-px bg-[#111827]/10" />
              <div>
                <div className="text-[#6b7487]">Prioritas</div>
                <div className="font-mono font-medium tabular-nums text-[#111827]">
                  {ticket.priorityScore}
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-5">
            <div className="space-y-2.5 text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6b7487]" strokeWidth={1.5} />
                <div>
                  <div className="font-medium text-[#111827]">
                    {poleCode ? `Tiang ${poleCode}` : "Titik GPS laporan warga"}
                  </div>
                  <div className="text-xs text-[#4b5565]">
                    {roadName ?? "Jalan kota"} · Kec. {kecamatanName ?? "Bandar Lampung"}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-[#6b7487]">
                    {ticket.lat.toFixed(6)}, {ticket.lng.toFixed(6)}
                  </div>
                </div>
              </div>

              {teamName && (
                <div className="rounded-lg bg-[#f5f7fa] px-3 py-2 text-xs text-[#4b5565]">
                  <span className="font-medium text-[#111827]">Regu ditugaskan:</span>{" "}
                  {teamName}
                </div>
              )}

              {ticket.description && (
                <div className="rounded-lg bg-[#f5f7fa] px-3 py-2 text-xs text-[#4b5565]">
                  <span className="font-medium text-[#111827]">Catatan:</span>{" "}
                  {ticket.description}
                </div>
              )}

              {ticket.rejectionReason && (
                <div className="rounded-lg border border-[#dc2626]/20 bg-white px-3 py-2 text-xs text-[#dc2626]">
                  <span className="font-medium">Alasan penolakan:</span>{" "}
                  {ticket.rejectionReason}
                </div>
              )}
            </div>

            {/* SLA Box */}
            <div className="rounded-lg border border-[#111827]/8 bg-[#f5f7fa] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
                  <Clock className="h-4 w-4 text-[#6b7487]" strokeWidth={1.5} />
                  Target SLA (48 jam)
                </span>
                <span className="font-mono tabular-nums text-[#4b5565]">
                  {sla.state === "NOT_STARTED"
                    ? "Menunggu verifikasi"
                    : sla.state === "PAUSED"
                      ? "Dijeda (PLN)"
                      : sla.state === "COMPLETED"
                        ? "Selesai"
                        : formatRemainingDuration(sla.remainingSeconds)}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#111827]/10">
                <div
                  className="h-full transition-[width] duration-300"
                  style={{
                    width: `${sla.progressPercent}%`,
                    backgroundColor:
                      sla.state === "COMPLETED"
                        ? "#16a34a"
                        : sla.isBreached
                          ? "#dc2626"
                          : sla.isWarning
                            ? "#f59e0b"
                            : sla.state === "PAUSED"
                              ? "#f97316"
                              : "#111827",
                  }}
                />
              </div>
              <div className="text-xs text-[#6b7487] tabular-nums">
                Dibuat {formatDateTimeID(ticket.createdAt)}
                {ticket.resolvedAt && ` · Selesai ${formatDateTimeID(ticket.resolvedAt)}`}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Foto Before / After */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Kondisi awal (Before)</CardTitle>
            </CardHeader>
            <CardContent>
              <img
                src={`/api/files/${ticket.beforePhotoKey}`}
                alt="Foto kerusakan awal"
                className="h-56 w-full rounded-lg border border-[#111827]/8 object-cover"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Sesudah perbaikan (After)</CardTitle>
            </CardHeader>
            <CardContent>
              {ticket.afterPhotoKey ? (
                <img
                  src={`/api/files/${ticket.afterPhotoKey}`}
                  alt="Foto sesudah perbaikan"
                  className="h-56 w-full rounded-lg border border-[#111827]/8 object-cover"
                />
              ) : (
                <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-[#111827]/15 bg-[#f5f7fa] text-xs text-[#6b7487]">
                  Menunggu dokumentasi selesai dari regu teknisi
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Linimasa Status */}
        <Card>
          <CardHeader>
            <CardTitle>Linimasa penanganan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {logs.map((log, idx) => (
              <div key={log.id} className="flex gap-3">
                <div className="flex flex-col items-center pt-1.5">
                  <div
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: idx === 0 ? "#f59e0b" : "#9ca3af",
                    }}
                  />
                  {idx < logs.length - 1 && (
                    <div className="mt-1.5 h-full w-px bg-[#111827]/10" />
                  )}
                </div>
                <div className="pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-medium text-[#111827]">
                      {log.toStatus}
                    </span>
                    <span className="text-[#6b7487]">·</span>
                    <span className="text-[#4b5565]">{log.actorName}</span>
                    <span className="text-[#6b7487]">·</span>
                    <span className="tabular-nums text-[#6b7487]">
                      {formatDateTimeID(log.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#4b5565]">{log.note}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
