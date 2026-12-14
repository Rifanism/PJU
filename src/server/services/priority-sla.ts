import {
  HAZARD_META,
  ROAD_HIERARCHY_META,
  SLA_TOTAL_HOURS,
  SLA_WARNING_HOURS,
  type HazardCategory,
  type RoadHierarchy,
  type TicketStatus,
} from "@/lib/constants";

export interface PriorityInput {
  roadHierarchy: RoadHierarchy;
  hazardCategory: HazardCategory;
  upvoteCount: number;
}

export function calculatePriorityScore({
  roadHierarchy,
  hazardCategory,
  upvoteCount,
}: PriorityInput): { score: number; isEmergency: boolean } {
  const roadWeight = ROAD_HIERARCHY_META[roadHierarchy]?.scoreWeight ?? 10;
  const hazard = HAZARD_META[hazardCategory] ?? HAZARD_META.LAMP_OUT;
  // Cap tambahan bobot upvote di 40 poin agar tidak menutupi faktor keselamatan darurat
  const upvoteWeight = Math.min(Math.max(upvoteCount - 1, 0) * 8, 40);

  return {
    score: roadWeight + hazard.scoreWeight + upvoteWeight,
    isEmergency: hazard.isEmergency,
  };
}

export interface SlaCalculationInput {
  status: TicketStatus;
  slaStartedAt: Date | null;
  slaPausedAt: Date | null;
  slaPausedTotalSeconds: number;
  resolvedAt: Date | null;
  now?: Date;
}

export interface SlaStatusResult {
  state: "NOT_STARTED" | "RUNNING" | "WARNING" | "BREACHED" | "PAUSED" | "COMPLETED";
  elapsedSeconds: number;
  remainingSeconds: number;
  effectiveDeadline: Date | null;
  progressPercent: number;
  isWarning: boolean;
  isBreached: boolean;
}

const SLA_TOTAL_SECONDS = SLA_TOTAL_HOURS * 3600;
const SLA_WARNING_SECONDS = SLA_WARNING_HOURS * 3600;

/**
 * Hitung status timer SLA 48 jam efektif dengan memperhitungkan durasi jeda saat status ESCALATED_PLN.
 */
export function calculateSlaStatus({
  status,
  slaStartedAt,
  slaPausedAt,
  slaPausedTotalSeconds,
  resolvedAt,
  now = new Date(),
}: SlaCalculationInput): SlaStatusResult {
  if (!slaStartedAt || status === "PENDING" || status === "REJECTED") {
    return {
      state: "NOT_STARTED",
      elapsedSeconds: 0,
      remainingSeconds: SLA_TOTAL_SECONDS,
      effectiveDeadline: null,
      progressPercent: 0,
      isWarning: false,
      isBreached: false,
    };
  }

  const endRef =
    status === "RESOLVED" && resolvedAt
      ? resolvedAt
      : status === "ESCALATED_PLN" && slaPausedAt
        ? slaPausedAt
        : now;

  const grossSeconds = Math.max(
    0,
    Math.floor((endRef.getTime() - slaStartedAt.getTime()) / 1000)
  );
  const elapsedSeconds = Math.max(0, grossSeconds - slaPausedTotalSeconds);
  const remainingSeconds = SLA_TOTAL_SECONDS - elapsedSeconds;
  const progressPercent = Math.min(
    100,
    Math.round((elapsedSeconds / SLA_TOTAL_SECONDS) * 100)
  );
  const isWarning = elapsedSeconds >= SLA_WARNING_SECONDS && elapsedSeconds < SLA_TOTAL_SECONDS;
  const isBreached = elapsedSeconds >= SLA_TOTAL_SECONDS;

  const effectiveDeadline = new Date(
    slaStartedAt.getTime() + (SLA_TOTAL_SECONDS + slaPausedTotalSeconds) * 1000
  );

  if (status === "RESOLVED") {
    return {
      state: "COMPLETED",
      elapsedSeconds,
      remainingSeconds,
      effectiveDeadline,
      progressPercent,
      isWarning,
      isBreached,
    };
  }

  if (status === "ESCALATED_PLN") {
    return {
      state: "PAUSED",
      elapsedSeconds,
      remainingSeconds,
      effectiveDeadline,
      progressPercent,
      isWarning,
      isBreached,
    };
  }

  return {
    state: isBreached ? "BREACHED" : isWarning ? "WARNING" : "RUNNING",
    elapsedSeconds,
    remainingSeconds,
    effectiveDeadline,
    progressPercent,
    isWarning,
    isBreached,
  };
}

export function formatRemainingDuration(remainingSeconds: number): string {
  const abs = Math.abs(remainingSeconds);
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  if (remainingSeconds < 0) {
    return `Terlambat ${hours}j ${minutes}m`;
  }
  return `${hours}j ${minutes}m tersisa`;
}
