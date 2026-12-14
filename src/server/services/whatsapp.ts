import { db } from "@/db";
import { waNotifications } from "@/db/schema";

export type WaEventType =
  | "TICKET_CREATED"
  | "TICKET_UPVOTED"
  | "TICKET_VERIFIED"
  | "TICKET_IN_PROGRESS"
  | "TICKET_ESCALATED_PLN"
  | "TICKET_RESOLVED"
  | "TICKET_REJECTED";

export interface SendWaPayload {
  ticketId: number;
  recipientMasked: string;
  recipientPlain?: string;
  eventType: WaEventType;
  message: string;
}

/**
 * Adapter WhatsApp Gateway (Mock lokal secara default; siap diarahkan ke Fonnte/Wablas via env).
 */
export async function sendWhatsAppNotification(payload: SendWaPayload): Promise<void> {
  const provider = process.env.WA_PROVIDER ?? "mock";

  if (provider === "fonnte" && process.env.FONNTE_TOKEN && payload.recipientPlain) {
    try {
      await fetch("https://api.fonnte.com/send", {
        method: "POST",
        headers: {
          Authorization: process.env.FONNTE_TOKEN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          target: payload.recipientPlain,
          message: payload.message,
        }),
      });
    } catch (error) {
      console.error("[WA:Fonnte] gagal mengirim:", error);
    }
  } else {
    console.info(
      `[WA:${provider.toUpperCase()}] -> ${payload.recipientMasked} (${payload.eventType}): ${payload.message}`
    );
  }

  await db.insert(waNotifications).values({
    ticketId: payload.ticketId,
    recipientMasked: payload.recipientMasked,
    eventType: payload.eventType,
    message: payload.message,
    provider,
    status: "SENT",
  });
}
