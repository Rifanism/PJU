export type UserRole = "DISHUB_ADMIN" | "FIELD_TECHNICIAN";
export type TicketStatus =
  | "PENDING"
  | "VERIFIED"
  | "IN_PROGRESS"
  | "ESCALATED_PLN"
  | "RESOLVED"
  | "REJECTED";
export type PoleStatus = "NORMAL" | "PENDING" | "VERIFIED" | "IN_PROGRESS" | "ESCALATED_PLN";
export type RoadHierarchy = "ARTERI" | "KOLEKTOR" | "LINGKUNGAN";
export type HazardCategory =
  | "LAMP_OUT"
  | "CORRIDOR_OUT"
  | "FLICKERING"
  | "POLE_TILTED"
  | "DANGLING_CABLE";

export const ACTIVE_TICKET_STATUSES: TicketStatus[] = [
  "PENDING",
  "VERIFIED",
  "IN_PROGRESS",
  "ESCALATED_PLN",
];

export const HAZARD_META: Record<
  HazardCategory,
  { label: string; description: string; isEmergency: boolean; scoreWeight: number }
> = {
  LAMP_OUT: {
    label: "Lampu padam",
    description: "Satu titik lampu PJU mati pada malam hari",
    isEmergency: false,
    scoreWeight: 20,
  },
  CORRIDOR_OUT: {
    label: "Satu ruas / panel mati",
    description: "Deretan lampu sepanjang jalan padam bersamaan (indikasi panel KWh)",
    isEmergency: false,
    scoreWeight: 45,
  },
  FLICKERING: {
    label: "Lampu berkedip / redup",
    description: "Cahaya tidak stabil, berkedip, atau terlalu redup",
    isEmergency: false,
    scoreWeight: 10,
  },
  POLE_TILTED: {
    label: "Tiang miring / roboh",
    description: "Tiang PJU miring parah atau roboh (darurat keselamatan)",
    isEmergency: true,
    scoreWeight: 60,
  },
  DANGLING_CABLE: {
    label: "Kabel menjuntai",
    description: "Kabel jaringan PJU putus atau menjuntai ke jalan (darurat)",
    isEmergency: true,
    scoreWeight: 65,
  },
};

export const STATUS_META: Record<
  TicketStatus,
  { label: string; shortLabel: string; color: string; badgeClass: string; mapColor: string }
> = {
  PENDING: {
    label: "Menunggu verifikasi",
    shortLabel: "Menunggu",
    color: "red",
    badgeClass: "bg-white text-[#111827] border-[#111827]/12",
    mapColor: "#dc2626",
  },
  VERIFIED: {
    label: "Terverifikasi",
    shortLabel: "Ditugaskan",
    color: "crimson",
    badgeClass: "bg-white text-[#111827] border-[#111827]/12",
    mapColor: "#b91c1c",
  },
  IN_PROGRESS: {
    label: "Dalam perbaikan",
    shortLabel: "Dikerjakan",
    color: "yellow",
    badgeClass: "bg-white text-[#111827] border-[#111827]/12",
    mapColor: "#eab308",
  },
  ESCALATED_PLN: {
    label: "Eskalasi PLN",
    shortLabel: "PLN",
    color: "orange",
    badgeClass: "bg-white text-[#111827] border-[#111827]/12",
    mapColor: "#f97316",
  },
  RESOLVED: {
    label: "Selesai diperbaiki",
    shortLabel: "Selesai",
    color: "green",
    badgeClass: "bg-white text-[#111827] border-[#111827]/12",
    mapColor: "#16a34a",
  },
  REJECTED: {
    label: "Ditolak",
    shortLabel: "Ditolak",
    color: "slate",
    badgeClass: "bg-[#eceff4] text-[#4b5565] border-[#111827]/10",
    mapColor: "#16a34a",
  },
};

export const ROAD_HIERARCHY_META: Record<RoadHierarchy, { label: string; scoreWeight: number }> = {
  ARTERI: { label: "Jalan Arteri / Protokol", scoreWeight: 50 },
  KOLEKTOR: { label: "Jalan Kolektor", scoreWeight: 30 },
  LINGKUNGAN: { label: "Jalan Lingkungan", scoreWeight: 10 },
};

// Mapping 20 Kecamatan Kota Bandar Lampung -> Kode 3 Huruf Unik (BDL-[KODE]-XXXX)
export const KECAMATAN_SHORT_CODES: Record<string, string> = {
  "18.71.01": "KDT", // Kedaton
  "18.71.02": "SKR", // Sukarame
  "18.71.03": "TKB", // Tanjungkarang Barat
  "18.71.04": "PNJ", // Panjang
  "18.71.05": "TKT", // Tanjungkarang Timur
  "18.71.06": "TKP", // Tanjungkarang Pusat
  "18.71.07": "TBS", // Telukbetung Selatan
  "18.71.08": "TBB", // Telukbetung Barat
  "18.71.09": "TBU", // Telukbetung Utara
  "18.71.10": "RJB", // Rajabasa
  "18.71.11": "TJS", // Tanjung Senang
  "18.71.12": "SKB", // Sukabumi
  "18.71.13": "KML", // Kemiling
  "18.71.14": "LBR", // Labuhan Ratu
  "18.71.15": "WHL", // Way Halim
  "18.71.16": "LKP", // Langkapura
  "18.71.17": "ENG", // Enggal
  "18.71.18": "KDM", // Kedamaian
  "18.71.19": "TBT", // Telukbetung Timur
  "18.71.20": "BWR", // Bumi Waras
};

// Palet warna unik untuk membedakan area poligon 20 kecamatan pada peta WebGIS
export const KECAMATAN_COLORS: Record<string, string> = {
  KDT: "#3b82f6",
  SKR: "#14b8a6",
  TKB: "#8b5cf6",
  PNJ: "#0ea5e9",
  TKT: "#ec4899",
  TKP: "#f59e0b",
  TBS: "#06b6d4",
  TBB: "#6366f1",
  TBU: "#10b981",
  RJB: "#84cc16",
  TJS: "#f97316",
  SKB: "#a855f7",
  KML: "#22c55e",
  LBR: "#eab308",
  WHL: "#ef4444",
  LKP: "#64748b",
  ENG: "#d946ef",
  KDM: "#0284c7",
  TBT: "#059669",
  BWR: "#e11d48",
};

export const BANDAR_LAMPUNG_CENTER = {
  lng: 105.2666,
  lat: -5.4292,
  zoom: 12.2,
};

export const SLA_TOTAL_HOURS = 48;
export const SLA_WARNING_HOURS = 36;
export const DUPLICATE_RADIUS_METERS = 15;
export const GEOFENCE_RADIUS_METERS = 40;
export const GEOFENCE_AUDIT_METERS = 60;
