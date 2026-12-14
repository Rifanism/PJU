import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  index,
  customType,
} from "drizzle-orm/pg-core";

// PostGIS custom column types (SRID 4326)
export const geometryPoint = customType<{ data: string; driverData: string }>({
  dataType() {
    return "geometry(Point, 4326)";
  },
});

export const geometryMultiPolygon = customType<{ data: string; driverData: string }>({
  dataType() {
    return "geometry(MultiPolygon, 4326)";
  },
});

// ==========================================
// 1. Better Auth Tables + RBAC Fields
// ==========================================
export const teams = pgTable("teams", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  zoneSummary: text("zone_summary"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("FIELD_TECHNICIAN"), // DISHUB_ADMIN | FIELD_TECHNICIAN
  subRole: text("sub_role"), // ADMIN_OPERATIONAL | TEKNISI
  teamId: integer("team_id").references(() => teams.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

// ==========================================
// 2. Geospatial Domain Tables (Bandar Lampung)
// ==========================================
export const kecamatans = pgTable(
  "kecamatans",
  {
    id: serial("id").primaryKey(),
    kodeKec: text("kode_kec").notNull().unique(), // e.g., 18.71.01
    shortCode: text("short_code").notNull().unique(), // e.g., KDT
    name: text("name").notNull(),
    boundary: geometryMultiPolygon("boundary").notNull(),
    boundaryGeojson: jsonb("boundary_geojson").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("kecamatans_boundary_gist_idx").using("gist", table.boundary)]
);

export const poles = pgTable(
  "poles",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull().unique(), // BDL-[shortCode]-[NomorUrut]
    kecamatanId: integer("kecamatan_id")
      .notNull()
      .references(() => kecamatans.id, { onDelete: "restrict" }),
    roadName: text("road_name").notNull(),
    roadHierarchy: text("road_hierarchy").notNull().default("LINGKUNGAN"), // ARTERI | KOLEKTOR | LINGKUNGAN
    lampType: text("lamp_type").notNull().default("LED"), // LED | CONVENTIONAL
    wattageW: integer("wattage_w").notNull().default(90),
    poleHeightM: doublePrecision("pole_height_m").notNull().default(9),
    panelCode: text("panel_code"), // Kode Panel KWh / Gardu PJU (mis. PNL-KDT-01)
    status: text("status").notNull().default("NORMAL"), // NORMAL | PENDING | VERIFIED | IN_PROGRESS | ESCALATED_PLN
    lng: doublePrecision("lng").notNull(),
    lat: doublePrecision("lat").notNull(),
    geom: geometryPoint("geom").notNull(),
    installedYear: integer("installed_year").notNull().default(2022),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("poles_geom_gist_idx").using("gist", table.geom),
    index("poles_kecamatan_idx").on(table.kecamatanId),
    index("poles_status_idx").on(table.status),
    index("poles_panel_idx").on(table.panelCode),
  ]
);

// ==========================================
// 3. Ticketing, SLA & Audit Trail
// ==========================================
export const tickets = pgTable(
  "tickets",
  {
    id: serial("id").primaryKey(),
    ticketCode: text("ticket_code").notNull().unique(), // TKT-2026-XXXX
    poleId: integer("pole_id").references(() => poles.id, { onDelete: "set null" }),
    kecamatanId: integer("kecamatan_id").references(() => kecamatans.id, {
      onDelete: "set null",
    }),
    lng: doublePrecision("lng").notNull(),
    lat: doublePrecision("lat").notNull(),
    reportGeom: geometryPoint("report_geom").notNull(),
    hazardCategory: text("hazard_category").notNull(), // LAMP_OUT | FLICKERING | POLE_TILTED | DANGLING_CABLE
    isEmergency: boolean("is_emergency").notNull().default(false),
    priorityScore: integer("priority_score").notNull().default(10),
    upvoteCount: integer("upvote_count").notNull().default(1),
    status: text("status").notNull().default("PENDING"), // PENDING | VERIFIED | IN_PROGRESS | ESCALATED_PLN | RESOLVED | REJECTED
    description: text("description"),
    reporterWaEncrypted: text("reporter_wa_encrypted").notNull(),
    reporterWaMasked: text("reporter_wa_masked").notNull(),
    beforePhotoKey: text("before_photo_key").notNull(),
    afterPhotoKey: text("after_photo_key"),
    assignedTeamId: integer("assigned_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    verifiedById: text("verified_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    rejectionReason: text("rejection_reason"),
    plnNotes: text("pln_notes"),
    slaStartedAt: timestamp("sla_started_at", { withTimezone: true }),
    slaPausedAt: timestamp("sla_paused_at", { withTimezone: true }),
    slaPausedTotalSeconds: integer("sla_paused_total_seconds").notNull().default(0),
    slaDeadlineAt: timestamp("sla_deadline_at", { withTimezone: true }),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedInDistanceM: doublePrecision("checked_in_distance_m"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("tickets_geom_gist_idx").using("gist", table.reportGeom),
    index("tickets_status_idx").on(table.status),
    index("tickets_priority_idx").on(table.priorityScore),
    index("tickets_team_idx").on(table.assignedTeamId),
  ]
);

export const ticketUpvotes = pgTable("ticket_upvotes", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id")
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  reporterWaEncrypted: text("reporter_wa_encrypted").notNull(),
  reporterWaMasked: text("reporter_wa_masked").notNull(),
  photoKey: text("photo_key"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ticketLogs = pgTable("ticket_logs", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id")
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  fromStatus: text("from_status"),
  toStatus: text("to_status").notNull(),
  actorName: text("actor_name").notNull(),
  actorRole: text("actor_role").notNull(),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ==========================================
// 4. Warehouse Logistics & Notifications
// ==========================================
export const spareParts = pgTable("spare_parts", {
  id: serial("id").primaryKey(),
  sku: text("sku").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(), // LAMPU | KELISTRIKAN | KABEL | TIANG
  unit: text("unit").notNull(),
  stockQty: integer("stock_qty").notNull().default(0),
  minStockQty: integer("min_stock_qty").notNull().default(10),
  unitPriceIdr: integer("unit_price_idr").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const partUsages = pgTable("part_usages", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id")
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  sparePartId: integer("spare_part_id")
    .notNull()
    .references(() => spareParts.id, { onDelete: "restrict" }),
  qtyUsed: integer("qty_used").notNull(),
  recordedByName: text("recorded_by_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const waNotifications = pgTable("wa_notifications", {
  id: serial("id").primaryKey(),
  ticketId: integer("ticket_id").references(() => tickets.id, { onDelete: "cascade" }),
  recipientMasked: text("recipient_masked").notNull(),
  eventType: text("event_type").notNull(),
  message: text("message").notNull(),
  provider: text("provider").notNull().default("mock"),
  status: text("status").notNull().default("SENT"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
