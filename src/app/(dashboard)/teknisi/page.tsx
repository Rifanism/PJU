import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { kecamatans, poles, teams, tickets } from "@/db/schema";
import { requireRole } from "@/lib/auth-server";
import type { TicketStatus } from "@/lib/constants";
import {
  calculateSlaStatus,
  formatRemainingDuration,
} from "@/server/services/priority-sla";
import { TechnicianTaskListClient } from "@/components/teknisi/TechnicianTaskListClient";

export const dynamic = "force-dynamic";

export default async function TeknisiHomePage() {
  const user = await requireRole(["FIELD_TECHNICIAN", "DISHUB_ADMIN"]);

  let teamName = "Seluruh regu";
  const conditions = [inArray(tickets.status, ["VERIFIED", "IN_PROGRESS"])];

  if (user.role === "FIELD_TECHNICIAN" && user.teamId) {
    conditions.push(eq(tickets.assignedTeamId, user.teamId));
    const [team] = await db
      .select({ name: teams.name })
      .from(teams)
      .where(eq(teams.id, user.teamId))
      .limit(1);
    if (team) teamName = team.name;
  }

  const rows = await db
    .select({
      ticket: tickets,
      poleCode: poles.code,
      roadName: poles.roadName,
      kecamatanName: kecamatans.name,
    })
    .from(tickets)
    .leftJoin(poles, eq(tickets.poleId, poles.id))
    .leftJoin(kecamatans, eq(tickets.kecamatanId, kecamatans.id))
    .where(and(...conditions))
    .orderBy(desc(tickets.priorityScore), desc(tickets.createdAt))
    .limit(50);

  const tasks = rows.map((r) => {
    const sla = calculateSlaStatus({
      status: r.ticket.status as TicketStatus,
      slaStartedAt: r.ticket.slaStartedAt,
      slaPausedAt: r.ticket.slaPausedAt,
      slaPausedTotalSeconds: r.ticket.slaPausedTotalSeconds,
      resolvedAt: r.ticket.resolvedAt,
    });

    return {
      id: r.ticket.id,
      ticketCode: r.ticket.ticketCode,
      poleCode: r.poleCode,
      roadName: r.roadName,
      kecamatanName: r.kecamatanName,
      lng: r.ticket.lng,
      lat: r.ticket.lat,
      hazardCategory: r.ticket.hazardCategory,
      isEmergency: r.ticket.isEmergency,
      priorityScore: r.ticket.priorityScore,
      status: r.ticket.status,
      slaRemainingLabel: formatRemainingDuration(sla.remainingSeconds),
      slaIsWarning: sla.isWarning,
      slaIsBreached: sla.isBreached,
    };
  });

  return <TechnicianTaskListClient tasks={tasks} teamName={teamName} />;
}
