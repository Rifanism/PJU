import { describe, expect, it } from "vitest";
import {
  decryptPhoneNumber,
  encryptPhoneNumber,
  maskPhoneNumber,
} from "@/lib/crypto/phone";
import {
  calculatePriorityScore,
  calculateSlaStatus,
} from "@/server/services/priority-sla";

describe("Auto-Priority Scoring Engine", () => {
  it("memprioritaskan jalan ARTERI + kategori darurat kabel menjuntai", () => {
    const emergencyArteri = calculatePriorityScore({
      roadHierarchy: "ARTERI",
      hazardCategory: "DANGLING_CABLE",
      upvoteCount: 1,
    });
    const normalLingkungan = calculatePriorityScore({
      roadHierarchy: "LINGKUNGAN",
      hazardCategory: "FLICKERING",
      upvoteCount: 1,
    });

    expect(emergencyArteri.isEmergency).toBe(true);
    expect(normalLingkungan.isEmergency).toBe(false);
    expect(emergencyArteri.score).toBeGreaterThan(normalLingkungan.score);
  });

  it("menaikkan skor saat laporan duplikat digabungkan sebagai upvote", () => {
    const base = calculatePriorityScore({
      roadHierarchy: "KOLEKTOR",
      hazardCategory: "LAMP_OUT",
      upvoteCount: 1,
    });
    const upvoted = calculatePriorityScore({
      roadHierarchy: "KOLEKTOR",
      hazardCategory: "LAMP_OUT",
      upvoteCount: 4,
    });
    expect(upvoted.score).toBe(base.score + 24);
  });
});

describe("SLA 48h Timer & Pause PLN", () => {
  it("memicu warning di jam ke-36 dan breach di jam ke-48", () => {
    const start = new Date("2026-12-01T00:00:00Z");

    const at20h = calculateSlaStatus({
      status: "VERIFIED",
      slaStartedAt: start,
      slaPausedAt: null,
      slaPausedTotalSeconds: 0,
      resolvedAt: null,
      now: new Date("2026-12-01T20:00:00Z"),
    });
    expect(at20h.state).toBe("RUNNING");
    expect(at20h.isWarning).toBe(false);

    const at37h = calculateSlaStatus({
      status: "IN_PROGRESS",
      slaStartedAt: start,
      slaPausedAt: null,
      slaPausedTotalSeconds: 0,
      resolvedAt: null,
      now: new Date("2026-12-02T13:00:00Z"),
    });
    expect(at37h.state).toBe("WARNING");
    expect(at37h.isWarning).toBe(true);

    const at49h = calculateSlaStatus({
      status: "IN_PROGRESS",
      slaStartedAt: start,
      slaPausedAt: null,
      slaPausedTotalSeconds: 0,
      resolvedAt: null,
      now: new Date("2026-12-03T01:00:00Z"),
    });
    expect(at49h.state).toBe("BREACHED");
    expect(at49h.isBreached).toBe(true);
  });

  it("mengurangi durasi jeda PLN secara akurat dari perhitungan SLA", () => {
    const start = new Date("2026-12-01T00:00:00Z");
    const pausedAt = new Date("2026-12-01T10:00:00Z");

    const paused = calculateSlaStatus({
      status: "ESCALATED_PLN",
      slaStartedAt: start,
      slaPausedAt: pausedAt,
      slaPausedTotalSeconds: 0,
      resolvedAt: null,
      now: new Date("2026-12-03T10:00:00Z"),
    });
    expect(paused.state).toBe("PAUSED");
    expect(paused.elapsedSeconds).toBe(10 * 3600);
  });
});

describe("Privasi & Enkripsi Nomor WhatsApp", () => {
  it("mengenkripsi AES-256-GCM dengan round-trip valid dan masking 0812-XXXX-8910", () => {
    const raw = "+6281234568910";
    const masked = maskPhoneNumber(raw);
    expect(masked).toBe("0812-XXXX-8910");

    const enc = encryptPhoneNumber(raw);
    const dec = decryptPhoneNumber(enc);
    expect(dec).toBe("081234568910");
  });
});
