"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  partUsages,
  poles,
  spareParts,
  teams,
  ticketLogs,
  tickets,
  ticketUpvotes,
} from "@/db/schema";
import { assertActionRole } from "@/lib/auth-server";
import {
  HAZARD_META,
  SLA_TOTAL_HOURS,
  type HazardCategory,
  type RoadHierarchy,
} from "@/lib/constants";
import {
  decryptPhoneNumber,
  encryptPhoneNumber,
  maskPhoneNumber,
} from "@/lib/crypto/phone";
import {
  findActiveDuplicateTicket,
  findNearestPoleAndKecamatan,
  verifyTechnicianGeofence,
} from "@/server/queries/spatial";
import { calculatePriorityScore } from "@/server/services/priority-sla";
import { sendWhatsAppNotification } from "@/server/services/whatsapp";

const createReportSchema = z.object({
  poleCode: z.string().trim().optional(),
  lng: z.number().min(104).max(107),
  lat: z.number().min(-6.5).max(-4.5),
  hazardCategory: z.enum([
    "LAMP_OUT",
    "CORRIDOR_OUT",
    "FLICKERING",
    "POLE_TILTED",
    "DANGLING_CABLE",
  ]),
  whatsappNumber: z
    .string()
    .trim()
    .min(9, "Nomor WhatsApp minimal 9 digit")
    .max(18, "Nomor WhatsApp terlalu panjang"),
  description: z.string().trim().max(500).optional(),
  beforePhotoKey: z.string().trim().min(3, "Foto bukti langsung wajib diambil"),
});

export type CreateReportResult =
  | {
      success: true;
      deduplicated: false;
      ticketCode: string;
      poleCode: string | null;
      isEmergency: boolean;
    }
  | {
      success: true;
      deduplicated: true;
      ticketCode: string;
      upvoteCount: number;
      distanceMeters: number;
    }
  | {
      success: false;
      error: string;
    };

export async function createCitizenReport(
  rawInput: z.infer<typeof createReportSchema>
): Promise<CreateReportResult> {
  const parsed = createReportSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Data laporan tidak valid.",
    };
  }

  const input = parsed.data;
  const waEncrypted = encryptPhoneNumber(input.whatsappNumber);
  const waMasked = maskPhoneNumber(input.whatsappNumber);

  // Jika warga scan QR code tiang, gunakan koordinat presisi tiang tersebut
  let targetLng = input.lng;
  let targetLat = input.lat;
  let matchedPole: {
    id: number;
    code: string;
    kecamatanId: number;
    roadHierarchy: string;
    lng: number;
    lat: number;
  } | null = null;

  if (input.poleCode) {
    const [p] = await db
      .select({
        id: poles.id,
        code: poles.code,
        kecamatanId: poles.kecamatanId,
        roadHierarchy: poles.roadHierarchy,
        lng: poles.lng,
        lat: poles.lat,
      })
      .from(poles)
      .where(eq(poles.code, input.poleCode))
      .limit(1);

    if (p) {
      matchedPole = p;
      targetLng = p.lng;
      targetLat = p.lat;
    }
  }

  // 1. Cek duplikasi spasial 15 meter (ST_DWithin)
  const duplicate = await findActiveDuplicateTicket(targetLng, targetLat);

  if (duplicate) {
    const [existingTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, duplicate.id))
      .limit(1);

    if (existingTicket) {
      let hierarchy: RoadHierarchy = "LINGKUNGAN";
      if (existingTicket.poleId) {
        const [p] = await db
          .select({ roadHierarchy: poles.roadHierarchy })
          .from(poles)
          .where(eq(poles.id, existingTicket.poleId))
          .limit(1);
        if (p) hierarchy = p.roadHierarchy as RoadHierarchy;
      }

      const newUpvoteCount = existingTicket.upvoteCount + 1;
      const { score, isEmergency } = calculatePriorityScore({
        roadHierarchy: hierarchy,
        hazardCategory: existingTicket.hazardCategory as HazardCategory,
        upvoteCount: newUpvoteCount,
      });

      await db.transaction(async (tx) => {
        await tx.insert(ticketUpvotes).values({
          ticketId: existingTicket.id,
          reporterWaEncrypted: waEncrypted,
          reporterWaMasked: waMasked,
          photoKey: input.beforePhotoKey,
          note: input.description ?? null,
        });

        await tx
          .update(tickets)
          .set({
            upvoteCount: newUpvoteCount,
            priorityScore: Math.max(score, existingTicket.priorityScore),
            isEmergency:
              existingTicket.isEmergency ||
              isEmergency ||
              HAZARD_META[input.hazardCategory].isEmergency,
            updatedAt: new Date(),
          })
          .where(eq(tickets.id, existingTicket.id));

        await tx.insert(ticketLogs).values({
          ticketId: existingTicket.id,
          fromStatus: existingTicket.status,
          toStatus: existingTicket.status,
          actorName: `Warga (${waMasked})`,
          actorRole: "PUBLIC_REPORTER",
          note: `Laporan serupa dalam radius ${Math.round(duplicate.distanceMeters)}m digabungkan (+1 dukungan warga).`,
        });
      });

      await sendWhatsAppNotification({
        ticketId: existingTicket.id,
        recipientMasked: waMasked,
        recipientPlain: input.whatsappNumber,
        eventType: "TICKET_UPVOTED",
        message: `[Smart Lighting BDL] Titik ini sudah dilaporkan dengan nomor ${existingTicket.ticketCode}. Laporan Anda digabungkan sebagai dukungan prioritas (#${newUpvoteCount}). Pantau di /lacak/${existingTicket.ticketCode}`,
      });

      revalidatePath(`/lacak/${existingTicket.ticketCode}`);
      return {
        success: true,
        deduplicated: true,
        ticketCode: existingTicket.ticketCode,
        upvoteCount: newUpvoteCount,
        distanceMeters: Math.round(duplicate.distanceMeters),
      };
    }
  }

  // 2. Tidak ada duplikasi -> identifikasi kecamatan (ST_Contains) & tiang terdekat
  const spatialMatch = await findNearestPoleAndKecamatan(targetLng, targetLat);
  const poleId = matchedPole?.id ?? spatialMatch.nearestPole?.poleId ?? null;
  const poleCode = matchedPole?.code ?? spatialMatch.nearestPole?.poleCode ?? null;
  const kecamatanId =
    matchedPole?.kecamatanId ?? spatialMatch.kecamatan?.id ?? null;
  const roadHierarchy = (matchedPole?.roadHierarchy ??
    spatialMatch.nearestPole?.roadHierarchy ??
    "LINGKUNGAN") as RoadHierarchy;

  const { score, isEmergency } = calculatePriorityScore({
    roadHierarchy,
    hazardCategory: input.hazardCategory,
    upvoteCount: 1,
  });

  // Generate nomor tiket TKT-2026-XXXX
  const countRes = await db.execute<{ next_num: string }>(
    sql`SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM tickets`
  );
  const nextSeq = Number(countRes.rows[0]?.next_num ?? 1);
  const ticketCode = `TKT-2026-${String(nextSeq).padStart(4, "0")}`;

  const createdTicket = await db.transaction(async (tx) => {
    const inserted = await tx.execute<{ id: number }>(sql`
      INSERT INTO tickets (
        ticket_code, pole_id, kecamatan_id, lng, lat, report_geom,
        hazard_category, is_emergency, priority_score, upvote_count, status,
        description, reporter_wa_encrypted, reporter_wa_masked, before_photo_key
      ) VALUES (
        ${ticketCode},
        ${poleId},
        ${kecamatanId},
        ${targetLng},
        ${targetLat},
        ST_SetSRID(ST_MakePoint(${targetLng}, ${targetLat}), 4326),
        ${input.hazardCategory},
        ${isEmergency},
        ${score},
        1,
        'PENDING',
        ${input.description ?? null},
        ${waEncrypted},
        ${waMasked},
        ${input.beforePhotoKey}
      )
      RETURNING id
    `);

    const ticketId = inserted.rows[0].id;

    if (poleId) {
      await tx
        .update(poles)
        .set({ status: "PENDING", updatedAt: new Date() })
        .where(eq(poles.id, poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId,
      fromStatus: null,
      toStatus: "PENDING",
      actorName: `Warga (${waMasked})`,
      actorRole: "PUBLIC_REPORTER",
      note: `Laporan baru masuk (${HAZARD_META[input.hazardCategory].label})${poleCode ? ` pada tiang ${poleCode}` : ""}.`,
    });

    return { id: ticketId };
  });

  await sendWhatsAppNotification({
    ticketId: createdTicket.id,
    recipientMasked: waMasked,
    recipientPlain: input.whatsappNumber,
    eventType: "TICKET_CREATED",
    message: `[Smart Lighting BDL] Laporan Anda diterima dengan nomor tiket ${ticketCode}. Pantau progres perbaikan secara real-time di /lacak/${ticketCode}`,
  });

  revalidateTag("poles-geojson");
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/admin/disposisi");

  return {
    success: true,
    deduplicated: false,
    ticketCode,
    poleCode,
    isEmergency,
  };
}

export async function verifyAndAssignTicket(input: {
  ticketId: number;
  teamId: number;
  note?: string;
}) {
  const actor = await assertActionRole(["DISHUB_ADMIN"]);
  const now = new Date();
  const deadline = new Date(now.getTime() + SLA_TOTAL_HOURS * 3600 * 1000);

  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, input.ticketId))
    .limit(1);

  if (!ticket) throw new Error("Tiket tidak ditemukan.");
  if (ticket.status !== "PENDING") {
    throw new Error("Hanya tiket berstatus PENDING yang dapat diverifikasi.");
  }

  const [team] = await db
    .select()
    .from(teams)
    .where(eq(teams.id, input.teamId))
    .limit(1);
  if (!team) throw new Error("Regu teknisi tidak ditemukan.");

  await db.transaction(async (tx) => {
    await tx
      .update(tickets)
      .set({
        status: "VERIFIED",
        assignedTeamId: team.id,
        verifiedById: actor.id,
        slaStartedAt: now,
        slaDeadlineAt: deadline,
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    if (ticket.poleId) {
      await tx
        .update(poles)
        .set({ status: "VERIFIED", updatedAt: now })
        .where(eq(poles.id, ticket.poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId: ticket.id,
      fromStatus: "PENDING",
      toStatus: "VERIFIED",
      actorName: actor.name,
      actorRole: actor.role,
      note:
        input.note?.trim() ||
        `Tiket diverifikasi dan didisposisikan ke ${team.name}. Timer SLA 48 jam dimulai.`,
    });
  });

  await sendWhatsAppNotification({
    ticketId: ticket.id,
    recipientMasked: ticket.reporterWaMasked,
    recipientPlain: decryptPhoneNumber(ticket.reporterWaEncrypted),
    eventType: "TICKET_VERIFIED",
    message: `[Smart Lighting BDL] Tiket ${ticket.ticketCode} telah diverifikasi Dishub dan ditugaskan ke ${team.name} (target selesai maks. 48 jam).`,
  });

  revalidateTag("poles-geojson");
  revalidatePath("/admin");
  revalidatePath("/admin/disposisi");
  revalidatePath("/teknisi");
  revalidatePath(`/lacak/${ticket.ticketCode}`);
}

export async function rejectTicket(input: {
  ticketId: number;
  reason: string;
}) {
  const actor = await assertActionRole(["DISHUB_ADMIN"]);
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw new Error("Alasan penolakan minimal 5 karakter.");
  }

  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, input.ticketId))
    .limit(1);
  if (!ticket) throw new Error("Tiket tidak ditemukan.");
  if (ticket.status !== "PENDING") {
    throw new Error("Hanya tiket PENDING yang dapat ditolak.");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(tickets)
      .set({
        status: "REJECTED",
        rejectionReason: reason,
        verifiedById: actor.id,
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    if (ticket.poleId) {
      await tx
        .update(poles)
        .set({ status: "NORMAL", updatedAt: now })
        .where(eq(poles.id, ticket.poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId: ticket.id,
      fromStatus: "PENDING",
      toStatus: "REJECTED",
      actorName: actor.name,
      actorRole: actor.role,
      note: `Laporan ditolak: ${reason}`,
    });
  });

  await sendWhatsAppNotification({
    ticketId: ticket.id,
    recipientMasked: ticket.reporterWaMasked,
    recipientPlain: decryptPhoneNumber(ticket.reporterWaEncrypted),
    eventType: "TICKET_REJECTED",
    message: `[Smart Lighting BDL] Tiket ${ticket.ticketCode} tidak dapat diproses (${reason}).`,
  });

  revalidateTag("poles-geojson");
  revalidatePath("/admin");
  revalidatePath("/admin/disposisi");
  revalidatePath(`/lacak/${ticket.ticketCode}`);
}

export async function technicianCheckIn(input: {
  ticketId: number;
  lng: number;
  lat: number;
}) {
  const actor = await assertActionRole(["FIELD_TECHNICIAN", "DISHUB_ADMIN"]);
  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, input.ticketId))
    .limit(1);

  if (!ticket) throw new Error("Tiket tidak ditemukan.");
  if (ticket.status !== "VERIFIED") {
    throw new Error("Tiket harus berstatus VERIFIED untuk melakukan check-in.");
  }

  const geo = await verifyTechnicianGeofence(ticket.id, input.lng, input.lat, 60);

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(tickets)
      .set({
        status: "IN_PROGRESS",
        checkedInAt: now,
        checkedInDistanceM: geo.distanceMeters,
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    if (ticket.poleId) {
      await tx
        .update(poles)
        .set({ status: "IN_PROGRESS", updatedAt: now })
        .where(eq(poles.id, ticket.poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId: ticket.id,
      fromStatus: "VERIFIED",
      toStatus: "IN_PROGRESS",
      actorName: actor.name,
      actorRole: actor.role,
      note: `Teknisi mulai perbaikan di lokasi (jarak GPS ${geo.distanceMeters} m${geo.allowed ? "" : " — deviasi > 60 m"}).`,
    });
  });

  await sendWhatsAppNotification({
    ticketId: ticket.id,
    recipientMasked: ticket.reporterWaMasked,
    recipientPlain: decryptPhoneNumber(ticket.reporterWaEncrypted),
    eventType: "TICKET_IN_PROGRESS",
    message: `[Smart Lighting BDL] Regu teknisi telah tiba di lokasi dan sedang menangani tiket ${ticket.ticketCode}.`,
  });

  revalidateTag("poles-geojson");
  revalidatePath("/teknisi");
  revalidatePath(`/teknisi/tugas/${ticket.id}`);
  revalidatePath("/admin");
  revalidatePath(`/lacak/${ticket.ticketCode}`);

  return { distanceMeters: geo.distanceMeters };
}

export async function completeTechnicianJob(input: {
  ticketId: number;
  afterPhotoKey: string;
  usages: Array<{ sparePartId: number; qtyUsed: number }>;
  note?: string;
  checkInCoords?: { lng: number; lat: number };
}) {
  const actor = await assertActionRole(["FIELD_TECHNICIAN", "DISHUB_ADMIN"]);
  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, input.ticketId))
    .limit(1);

  if (!ticket) throw new Error("Tiket tidak ditemukan.");
  if (ticket.status !== "IN_PROGRESS" && ticket.status !== "VERIFIED") {
    throw new Error("Tiket ini tidak dalam status aktif pengerjaan.");
  }

  let checkInDist = ticket.checkedInDistanceM;
  let checkInAt = ticket.checkedInAt;

  if (ticket.status === "VERIFIED" && input.checkInCoords) {
    const geo = await verifyTechnicianGeofence(
      ticket.id,
      input.checkInCoords.lng,
      input.checkInCoords.lat,
      60
    );
    checkInDist = geo.distanceMeters;
    checkInAt = new Date();
  }

  const validUsages = input.usages.filter((u) => u.sparePartId > 0 && u.qtyUsed > 0);
  const now = new Date();

  await db.transaction(async (tx) => {
    for (const usage of validUsages) {
      await tx
        .update(spareParts)
        .set({
          stockQty: sql`GREATEST(${spareParts.stockQty} - ${usage.qtyUsed}, 0)`,
          updatedAt: now,
        })
        .where(eq(spareParts.id, usage.sparePartId));

      await tx.insert(partUsages).values({
        ticketId: ticket.id,
        sparePartId: usage.sparePartId,
        qtyUsed: usage.qtyUsed,
        recordedByName: actor.name,
      });
    }

    await tx
      .update(tickets)
      .set({
        status: "RESOLVED",
        afterPhotoKey: input.afterPhotoKey,
        checkedInAt: checkInAt ?? now,
        checkedInDistanceM: checkInDist,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    if (ticket.poleId) {
      await tx
        .update(poles)
        .set({ status: "NORMAL", updatedAt: now })
        .where(eq(poles.id, ticket.poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: "RESOLVED",
      actorName: actor.name,
      actorRole: actor.role,
      note:
        input.note?.trim() ||
        `Perbaikan selesai. Foto bukti menyala terunggah${validUsages.length > 0 ? ` (${validUsages.length} komponen dicatat)` : ""}.`,
    });
  });

  await sendWhatsAppNotification({
    ticketId: ticket.id,
    recipientMasked: ticket.reporterWaMasked,
    recipientPlain: decryptPhoneNumber(ticket.reporterWaEncrypted),
    eventType: "TICKET_RESOLVED",
    message: `[Smart Lighting BDL] Perbaikan tiket ${ticket.ticketCode} telah SELESAI dan lampu kembali menyala. Lihat bukti selesai di /lacak/${ticket.ticketCode}`,
  });

  revalidateTag("poles-geojson");
  revalidatePath("/teknisi");
  revalidatePath(`/teknisi/tugas/${ticket.id}`);
  revalidatePath("/admin");
  revalidatePath("/admin/disposisi");
  revalidatePath("/admin/laporan");
  revalidatePath(`/lacak/${ticket.ticketCode}`);
}

export async function escalateTicketToPln(input: {
  ticketId: number;
  plnNotes: string;
}) {
  const actor = await assertActionRole(["FIELD_TECHNICIAN", "DISHUB_ADMIN"]);
  const notes = input.plnNotes.trim();
  if (notes.length < 5) {
    throw new Error("Catatan gangguan jaringan PLN wajib diisi.");
  }

  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, input.ticketId))
    .limit(1);
  if (!ticket) throw new Error("Tiket tidak ditemukan.");
  if (ticket.status !== "VERIFIED" && ticket.status !== "IN_PROGRESS") {
    throw new Error("Tiket harus berstatus VERIFIED atau IN_PROGRESS untuk dieskalasi ke PLN.");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(tickets)
      .set({
        status: "ESCALATED_PLN",
        plnNotes: notes,
        slaPausedAt: now,
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    if (ticket.poleId) {
      await tx
        .update(poles)
        .set({ status: "ESCALATED_PLN", updatedAt: now })
        .where(eq(poles.id, ticket.poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: "ESCALATED_PLN",
      actorName: actor.name,
      actorRole: actor.role,
      note: `Dieskalasi ke PT PLN UP3 Tanjung Karang (timer SLA dijeda): ${notes}`,
    });
  });

  await sendWhatsAppNotification({
    ticketId: ticket.id,
    recipientMasked: ticket.reporterWaMasked,
    recipientPlain: decryptPhoneNumber(ticket.reporterWaEncrypted),
    eventType: "TICKET_ESCALATED_PLN",
    message: `[Smart Lighting BDL] Tiket ${ticket.ticketCode} teridentifikasi terkait pasokan jaringan listrik dan telah dieskalasi ke PT PLN UP3 Tanjung Karang.`,
  });

  revalidateTag("poles-geojson");
  revalidatePath("/admin");
  revalidatePath("/admin/disposisi");
  revalidatePath("/teknisi");
  revalidatePath(`/lacak/${ticket.ticketCode}`);
}

export async function resolvePlnEscalation(input: {
  ticketId: number;
  outcome: "RETURN_TO_DISHUB" | "RESOLVED_BY_PLN";
  note: string;
}) {
  const actor = await assertActionRole(["DISHUB_ADMIN"]);
  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, input.ticketId))
    .limit(1);

  if (!ticket) throw new Error("Tiket tidak ditemukan.");
  if (ticket.status !== "ESCALATED_PLN") {
    throw new Error("Tiket tidak berada pada status eskalasi PLN.");
  }

  const now = new Date();
  const additionalPausedSeconds = ticket.slaPausedAt
    ? Math.max(0, Math.floor((now.getTime() - ticket.slaPausedAt.getTime()) / 1000))
    : 0;
  const totalPaused = ticket.slaPausedTotalSeconds + additionalPausedSeconds;
  const newDeadline = ticket.slaStartedAt
    ? new Date(
        ticket.slaStartedAt.getTime() + (SLA_TOTAL_HOURS * 3600 + totalPaused) * 1000
      )
    : ticket.slaDeadlineAt;

  const nextStatus =
    input.outcome === "RESOLVED_BY_PLN" ? "RESOLVED" : "IN_PROGRESS";
  const nextPoleStatus =
    input.outcome === "RESOLVED_BY_PLN" ? "NORMAL" : "IN_PROGRESS";

  await db.transaction(async (tx) => {
    await tx
      .update(tickets)
      .set({
        status: nextStatus,
        slaPausedAt: null,
        slaPausedTotalSeconds: totalPaused,
        slaDeadlineAt: newDeadline,
        resolvedAt: input.outcome === "RESOLVED_BY_PLN" ? now : null,
        plnNotes: `${ticket.plnNotes ?? ""}\n[Tindak Lanjut PLN]: ${input.note.trim()}`,
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    if (ticket.poleId) {
      await tx
        .update(poles)
        .set({ status: nextPoleStatus, updatedAt: now })
        .where(eq(poles.id, ticket.poleId));
    }

    await tx.insert(ticketLogs).values({
      ticketId: ticket.id,
      fromStatus: "ESCALATED_PLN",
      toStatus: nextStatus,
      actorName: actor.name,
      actorRole: actor.role,
      note:
        input.outcome === "RESOLVED_BY_PLN"
          ? `Pasokan PLN pulih & lampu kembali menyala (${input.note.trim()}).`
          : `Pasokan jaringan PLN dipulihkan, timer SLA dilanjutkan untuk regu Dishub (${input.note.trim()}).`,
    });
  });

  if (input.outcome === "RESOLVED_BY_PLN") {
    await sendWhatsAppNotification({
      ticketId: ticket.id,
      recipientMasked: ticket.reporterWaMasked,
      recipientPlain: decryptPhoneNumber(ticket.reporterWaEncrypted),
      eventType: "TICKET_RESOLVED",
      message: `[Smart Lighting BDL] Pasokan listrik PT PLN UP3 Tanjung Karang telah pulih dan tiket ${ticket.ticketCode} selesai ditangani.`,
    });
  }

  revalidateTag("poles-geojson");
  revalidatePath("/admin/disposisi");
  revalidatePath("/admin/laporan");
  revalidatePath("/admin");
  revalidatePath("/teknisi");
  revalidatePath(`/lacak/${ticket.ticketCode}`);
}
