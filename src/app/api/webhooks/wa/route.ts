import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets, waNotifications } from "@/db/schema";

/**
 * Endpoint simulasi/webhook status notifikasi WhatsApp.
 * GET ?ticket=TKT-2026-0001 menampilkan riwayat notifikasi WA untuk tiket tersebut.
 */
export async function GET(request: NextRequest) {
  const ticketCode = request.nextUrl.searchParams.get("ticket");
  if (!ticketCode) {
    const recent = await db
      .select()
      .from(waNotifications)
      .orderBy(desc(waNotifications.createdAt))
      .limit(20);
    return NextResponse.json({ notifications: recent });
  }

  const [ticket] = await db
    .select({ id: tickets.id, ticketCode: tickets.ticketCode })
    .from(tickets)
    .where(eq(tickets.ticketCode, ticketCode))
    .limit(1);

  if (!ticket) {
    return NextResponse.json({ error: "Tiket tidak ditemukan" }, { status: 404 });
  }

  const logs = await db
    .select()
    .from(waNotifications)
    .where(eq(waNotifications.ticketId, ticket.id))
    .orderBy(desc(waNotifications.createdAt));

  return NextResponse.json({ ticketCode: ticket.ticketCode, notifications: logs });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  return NextResponse.json({
    received: true,
    provider: process.env.WA_PROVIDER ?? "mock",
    timestamp: new Date().toISOString(),
    payload: body,
  });
}
