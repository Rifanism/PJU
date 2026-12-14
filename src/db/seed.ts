import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  kecamatans,
  poles,
  teams,
  user,
  account,
  spareParts,
  tickets,
  ticketLogs,
  partUsages,
  waNotifications,
} from "@/db/schema";
import { KECAMATAN_SHORT_CODES, type HazardCategory } from "@/lib/constants";
import { encryptPhoneNumber, maskPhoneNumber } from "@/lib/crypto/phone";
import { calculatePriorityScore } from "@/server/services/priority-sla";
import type { GeneratedPoleRecord } from "./generate-osm-poles";

interface KecamatanGeoJson {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: {
      kode_kec: string;
      kecamatan: string;
      nama: string;
    };
    geometry: unknown;
  }>;
}

async function seed() {
  console.log("Memulai seeding database Smart Lighting Bandar Lampung...");

  // 1. Seed 20 Kecamatan dari GeoJSON lokal
  const geojsonPath = path.resolve(
    process.cwd(),
    "geojson/Kota Bandar Lampung-KECAMATAN.geojson"
  );
  const geojson = JSON.parse(fs.readFileSync(geojsonPath, "utf8")) as KecamatanGeoJson;

  const kecIdByKode = new Map<string, number>();

  for (const feat of geojson.features) {
    const kodeKec = feat.properties.kode_kec;
    const shortCode = KECAMATAN_SHORT_CODES[kodeKec] ?? kodeKec.slice(-2);
    const name = feat.properties.kecamatan;
    const geomStr = JSON.stringify(feat.geometry);

    const res = await db.execute<{ id: number }>(sql`
      INSERT INTO kecamatans (kode_kec, short_code, name, boundary, boundary_geojson)
      VALUES (
        ${kodeKec},
        ${shortCode},
        ${name},
        ST_Force2D(ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${geomStr}), 4326))),
        ${geomStr}::jsonb
      )
      ON CONFLICT (kode_kec) DO UPDATE SET
        short_code = EXCLUDED.short_code,
        name = EXCLUDED.name,
        boundary = EXCLUDED.boundary,
        boundary_geojson = EXCLUDED.boundary_geojson
      RETURNING id
    `);
    kecIdByKode.set(kodeKec, res.rows[0].id);
  }
  console.log(`Seeded ${kecIdByKode.size} kecamatan Kota Bandar Lampung.`);

  // 2. Cek apakah poles sudah terisi; jika belum, insert 25.000 tiang PJU
  const existingPoleCountRes = await db.execute<{ cnt: string }>(
    sql`SELECT COUNT(*) AS cnt FROM poles`
  );
  const existingPoleCount = Number(existingPoleCountRes.rows[0]?.cnt ?? 0);

  if (existingPoleCount === 0) {
    const polesPath = path.resolve(
      process.cwd(),
      "src/db/data/poles-bandar-lampung.json"
    );
    if (!fs.existsSync(polesPath)) {
      throw new Error(
        `File ${polesPath} belum tersedia. Jalankan 'pnpm db:osm' terlebih dahulu.`
      );
    }

    const polesData = JSON.parse(
      fs.readFileSync(polesPath, "utf8")
    ) as GeneratedPoleRecord[];

    const batchSize = 2500;
    for (let i = 0; i < polesData.length; i += batchSize) {
      const batch = polesData.slice(i, i + batchSize);
      const codes: string[] = [];
      const kecIds: number[] = [];
      const roadNames: string[] = [];
      const roadHierarchies: string[] = [];
      const lampTypes: string[] = [];
      const wattages: number[] = [];
      const heights: number[] = [];
      const statuses: string[] = [];
      const lngs: number[] = [];
      const lats: number[] = [];
      const years: number[] = [];

      for (let j = 0; j < batch.length; j++) {
        const idx = i + j;
        const p = batch[j];
        const kId = kecIdByKode.get(p.kodeKec);
        if (!kId) continue;

        // Distribusi status realistis (~72% NORMAL, ~28% bermasalah sesuai kondisi awal PRD)
        const mod = idx % 100;
        let status = "NORMAL";
        if (mod < 14) status = "PENDING";
        else if (mod < 20) status = "VERIFIED";
        else if (mod < 25) status = "IN_PROGRESS";
        else if (mod < 28) status = "ESCALATED_PLN";

        codes.push(p.code);
        kecIds.push(kId);
        roadNames.push(p.roadName);
        roadHierarchies.push(p.roadHierarchy);
        lampTypes.push(p.lampType);
        wattages.push(p.wattageW);
        heights.push(p.poleHeightM);
        statuses.push(status);
        lngs.push(p.lng);
        lats.push(p.lat);
        years.push(p.installedYear);
      }

      await pool.query(
        `
        INSERT INTO poles (
          code, kecamatan_id, road_name, road_hierarchy, lamp_type,
          wattage_w, pole_height_m, status, lng, lat, geom, installed_year
        )
        SELECT
          u.code, u.kec_id, u.road_name, u.road_hierarchy, u.lamp_type,
          u.wattage_w, u.pole_height_m, u.status, u.lng, u.lat,
          ST_SetSRID(ST_MakePoint(u.lng, u.lat), 4326),
          u.installed_year
        FROM unnest(
          $1::text[],
          $2::int[],
          $3::text[],
          $4::text[],
          $5::text[],
          $6::int[],
          $7::float8[],
          $8::text[],
          $9::float8[],
          $10::float8[],
          $11::int[]
        ) AS u(
          code, kec_id, road_name, road_hierarchy, lamp_type,
          wattage_w, pole_height_m, status, lng, lat, installed_year
        )
        ON CONFLICT (code) DO NOTHING
        `,
        [
          codes,
          kecIds,
          roadNames,
          roadHierarchies,
          lampTypes,
          wattages,
          heights,
          statuses,
          lngs,
          lats,
          years,
        ]
      );
      console.log(`Inserted poles ${Math.min(i + batchSize, polesData.length)}/${polesData.length}`);
    }
  } else {
    console.log(`Tabel poles sudah berisi ${existingPoleCount} titik, melewati insert massal.`);
  }

  // 3. Seed Regu Teknisi Lapangan
  const seedTeams = [
    {
      code: "REGU-01",
      name: "Regu Alfa (Koridor Tengah & Kedaton)",
      phone: "081270010001",
      zoneSummary: "Kedaton, Tanjungkarang Pusat, Enggal, Way Halim",
    },
    {
      code: "REGU-02",
      name: "Regu Bravo (Koridor Utara & By-Pass)",
      phone: "081270010002",
      zoneSummary: "Rajabasa, Labuhan Ratu, Tanjung Senang, Sukarame",
    },
    {
      code: "REGU-03",
      name: "Regu Charlie (Koridor Barat & Kemiling)",
      phone: "081270010003",
      zoneSummary: "Kemiling, Langkapura, Tanjungkarang Barat, Telukbetung Barat",
    },
    {
      code: "REGU-04",
      name: "Regu Delta (Koridor Pesisir & Panjang)",
      phone: "081270010004",
      zoneSummary: "Panjang, Bumi Waras, Telukbetung Selatan, Telukbetung Timur, Sukabumi",
    },
  ];

  const teamIdByCode = new Map<string, number>();
  for (const t of seedTeams) {
    const res = await db
      .insert(teams)
      .values(t)
      .onConflictDoUpdate({
        target: teams.code,
        set: { name: t.name, phone: t.phone, zoneSummary: t.zoneSummary },
      })
      .returning({ id: teams.id });
    teamIdByCode.set(t.code, res[0].id);
  }

  // 4. Seed Akun RBAC (Better Auth Credential Account)
  const seedUsers = [
    {
      id: "usr-admin-dishub",
      name: "Operator Piket Dishub",
      email: "admin@dishub.bandarlampung.go.id",
      password: "Password123!",
      role: "DISHUB_ADMIN",
      subRole: "ADMIN_OPERATIONAL",
      teamId: null,
    },
    {
      id: "usr-tech-regu1",
      name: "Andi Saputra (Regu Alfa)",
      email: "regu1@dishub.bandarlampung.go.id",
      password: "Password123!",
      role: "FIELD_TECHNICIAN",
      subRole: "TEKNISI",
      teamId: teamIdByCode.get("REGU-01") ?? null,
    },
    {
      id: "usr-tech-regu2",
      name: "Budi Hartono (Regu Bravo)",
      email: "regu2@dishub.bandarlampung.go.id",
      password: "Password123!",
      role: "FIELD_TECHNICIAN",
      subRole: "TEKNISI",
      teamId: teamIdByCode.get("REGU-02") ?? null,
    },
  ];

  for (const u of seedUsers) {
    const hashed = await hashPassword(u.password);
    await db
      .insert(user)
      .values({
        id: u.id,
        name: u.name,
        email: u.email,
        emailVerified: true,
        role: u.role,
        subRole: u.subRole,
        teamId: u.teamId,
      })
      .onConflictDoUpdate({
        target: user.email,
        set: {
          name: u.name,
          role: u.role,
          subRole: u.subRole,
          teamId: u.teamId,
        },
      });

    await db
      .insert(account)
      .values({
        id: `acc-${u.id}`,
        accountId: u.id,
        providerId: "credential",
        userId: u.id,
        password: hashed,
      })
      .onConflictDoNothing();
  }
  console.log("Seeded 5 akun RBAC (password default: Password123!).");

  // 5. Seed Logistik Suku Cadang Gudang
  const partsData = [
    {
      sku: "SP-LED-120W",
      name: "Lampu LED PJU 120 Watt High Lumen",
      category: "LAMPU",
      unit: "unit",
      stockQty: 145,
      minStockQty: 30,
      unitPriceIdr: 850000,
    },
    {
      sku: "SP-LED-90W",
      name: "Lampu LED PJU 90 Watt",
      category: "LAMPU",
      unit: "unit",
      stockQty: 210,
      minStockQty: 40,
      unitPriceIdr: 650000,
    },
    {
      sku: "SP-LED-50W",
      name: "Lampu LED Jalan Lingkungan 50 Watt",
      category: "LAMPU",
      unit: "unit",
      stockQty: 18,
      minStockQty: 25, // Sengaja di bawah minimum agar low-stock alert muncul!
      unitPriceIdr: 390000,
    },
    {
      sku: "SP-KNT-32A",
      name: "Kontaktor Magnetik Panel PJU 32A",
      category: "KELISTRIKAN",
      unit: "pcs",
      stockQty: 38,
      minStockQty: 15,
      unitPriceIdr: 275000,
    },
    {
      sku: "SP-MCB-16A",
      name: "MCB 1 Phase 16A Schneider",
      category: "KELISTRIKAN",
      unit: "pcs",
      stockQty: 12,
      minStockQty: 20, // Low stock
      unitPriceIdr: 95000,
    },
    {
      sku: "SP-PHT-10A",
      name: "Photocell Sensor Cahaya Otomatis 10A",
      category: "KELISTRIKAN",
      unit: "pcs",
      stockQty: 64,
      minStockQty: 15,
      unitPriceIdr: 120000,
    },
    {
      sku: "SP-KBL-2X10",
      name: "Kabel Twisted TIC 2x10mm",
      category: "KABEL",
      unit: "meter",
      stockQty: 1200,
      minStockQty: 300,
      unitPriceIdr: 18500,
    },
    {
      sku: "SP-ARM-STD",
      name: "Ornamen & Bracket Stang Lampu Galvanis",
      category: "TIANG",
      unit: "set",
      stockQty: 24,
      minStockQty: 10,
      unitPriceIdr: 420000,
    },
  ];

  const sparePartIds: number[] = [];
  for (const sp of partsData) {
    const res = await db
      .insert(spareParts)
      .values(sp)
      .onConflictDoUpdate({
        target: spareParts.sku,
        set: { name: sp.name, category: sp.category, unit: sp.unit },
      })
      .returning({ id: spareParts.id });
    sparePartIds.push(res[0].id);
  }

  // 6. Seed Tiket Sampel Lengkap (jika tabel tickets masih kosong)
  const existingTicketRes = await db.execute<{ cnt: string }>(
    sql`SELECT COUNT(*) AS cnt FROM tickets`
  );
  if (Number(existingTicketRes.rows[0]?.cnt ?? 0) === 0) {
    const samplePolesRes = await db.execute<{
      id: number;
      code: string;
      kecamatan_id: number;
      road_hierarchy: string;
      status: string;
      lng: number;
      lat: number;
    }>(sql`
      SELECT id, code, kecamatan_id, road_hierarchy, status, lng, lat
      FROM poles
      WHERE status != 'NORMAL'
      ORDER BY id ASC
      LIMIT 16
    `);

    const normalPolesRes = await db.execute<{
      id: number;
      code: string;
      kecamatan_id: number;
      road_hierarchy: string;
      status: string;
      lng: number;
      lat: number;
    }>(sql`
      SELECT id, code, kecamatan_id, road_hierarchy, status, lng, lat
      FROM poles
      WHERE status = 'NORMAL'
      ORDER BY id ASC
      LIMIT 4
    `);

    const now = Date.now();
    const regu1Id = teamIdByCode.get("REGU-01")!;
    const regu2Id = teamIdByCode.get("REGU-02")!;

    const sampleTicketsInput: Array<{
      pole: (typeof samplePolesRes.rows)[number];
      status: "PENDING" | "VERIFIED" | "IN_PROGRESS" | "ESCALATED_PLN" | "RESOLVED" | "REJECTED";
      hazard: HazardCategory;
      hoursAgo: number;
      teamId: number | null;
      upvotes: number;
      wa: string;
      desc: string;
    }> = [];

    const hazards: HazardCategory[] = [
      "LAMP_OUT",
      "DANGLING_CABLE",
      "POLE_TILTED",
      "FLICKERING",
    ];

    samplePolesRes.rows.forEach((pole, idx) => {
      const st =
        pole.status === "PENDING" ||
        pole.status === "VERIFIED" ||
        pole.status === "IN_PROGRESS" ||
        pole.status === "ESCALATED_PLN"
          ? pole.status
          : "PENDING";
      sampleTicketsInput.push({
        pole,
        status: st,
        hazard: hazards[idx % hazards.length],
        hoursAgo: st === "VERIFIED" && idx % 3 === 0 ? 39 : 4 + idx * 2,
        teamId: st === "PENDING" ? null : idx % 2 === 0 ? regu1Id : regu2Id,
        upvotes: 1 + (idx % 4),
        wa: `08127890${String(1000 + idx)}`,
        desc: `Laporan warga terkait gangguan penerangan jalan pada tiang ${pole.code}.`,
      });
    });

    normalPolesRes.rows.forEach((pole, idx) => {
      sampleTicketsInput.push({
        pole,
        status: idx < 3 ? "RESOLVED" : "REJECTED",
        hazard: "LAMP_OUT",
        hoursAgo: 30 + idx * 6,
        teamId: idx < 3 ? regu1Id : null,
        upvotes: 2,
        wa: `08526900${String(2000 + idx)}`,
        desc:
          idx < 3
            ? "Perbaikan penggantian unit lampu LED dan pengecekan MCB selesai."
            : "Foto tidak menampilkan tiang PJU (terindikasi salah titik).",
      });
    });

    let seq = 1;
    for (const item of sampleTicketsInput) {
      const ticketCode = `TKT-2026-${String(seq++).padStart(4, "0")}`;
      const { score, isEmergency } = calculatePriorityScore({
        roadHierarchy: item.pole.road_hierarchy as "ARTERI" | "KOLEKTOR" | "LINGKUNGAN",
        hazardCategory: item.hazard,
        upvoteCount: item.upvotes,
      });

      const createdAt = new Date(now - item.hoursAgo * 3600 * 1000);
      const slaStartedAt =
        item.status === "PENDING" || item.status === "REJECTED"
          ? null
          : new Date(createdAt.getTime() + 20 * 60 * 1000);
      const slaDeadlineAt = slaStartedAt
        ? new Date(slaStartedAt.getTime() + 48 * 3600 * 1000)
        : null;
      const slaPausedAt =
        item.status === "ESCALATED_PLN"
          ? new Date(now - 2 * 3600 * 1000)
          : null;
      const resolvedAt =
        item.status === "RESOLVED"
          ? new Date(createdAt.getTime() + 18 * 3600 * 1000)
          : null;

      const waEnc = encryptPhoneNumber(item.wa);
      const waMask = maskPhoneNumber(item.wa);

      const inserted = await db.execute<{ id: number }>(sql`
        INSERT INTO tickets (
          ticket_code, pole_id, kecamatan_id, lng, lat, report_geom,
          hazard_category, is_emergency, priority_score, upvote_count, status,
          description, reporter_wa_encrypted, reporter_wa_masked,
          before_photo_key, after_photo_key, assigned_team_id,
          rejection_reason, pln_notes, sla_started_at, sla_paused_at,
          sla_paused_total_seconds, sla_deadline_at, checked_in_at,
          checked_in_distance_m, resolved_at, created_at, updated_at
        ) VALUES (
          ${ticketCode},
          ${item.pole.id},
          ${item.pole.kecamatan_id},
          ${item.pole.lng},
          ${item.pole.lat},
          ST_SetSRID(ST_MakePoint(${item.pole.lng}, ${item.pole.lat}), 4326),
          ${item.hazard},
          ${isEmergency},
          ${score},
          ${item.upvotes},
          ${item.status},
          ${item.desc},
          ${waEnc},
          ${waMask},
          ${"demo/before-placeholder.svg"},
          ${item.status === "RESOLVED" ? "demo/after-placeholder.svg" : null},
          ${item.teamId},
          ${item.status === "REJECTED" ? "Foto bukan tiang PJU Dishub." : null},
          ${item.status === "ESCALATED_PLN" ? "Indikasi gangguan suplai jaringan tegangan rendah trafo PLN UP3 Tanjung Karang." : null},
          ${slaStartedAt},
          ${slaPausedAt},
          ${0},
          ${slaDeadlineAt},
          ${item.status === "IN_PROGRESS" || item.status === "RESOLVED" ? new Date(createdAt.getTime() + 3 * 3600 * 1000) : null},
          ${item.status === "IN_PROGRESS" || item.status === "RESOLVED" ? 12.4 : null},
          ${resolvedAt},
          ${createdAt},
          ${now ? new Date(now) : createdAt}
        )
        RETURNING id
      `);

      const ticketId = inserted.rows[0].id;

      await db.insert(ticketLogs).values({
        ticketId,
        fromStatus: null,
        toStatus: "PENDING",
        actorName: `Warga (${waMask})`,
        actorRole: "PUBLIC_REPORTER",
        note: "Laporan kerusakan PJU diterima oleh sistem.",
        createdAt,
      });

      if (item.status !== "PENDING") {
        await db.insert(ticketLogs).values({
          ticketId,
          fromStatus: "PENDING",
          toStatus: item.status,
          actorName:
            item.status === "IN_PROGRESS" || item.status === "RESOLVED"
              ? "Andi Saputra (Regu Alfa)"
              : "Operator Piket Dishub",
          actorRole:
            item.status === "IN_PROGRESS" || item.status === "RESOLVED"
              ? "FIELD_TECHNICIAN"
              : "DISHUB_ADMIN",
          note:
            item.status === "RESOLVED"
              ? "Perbaikan selesai dan foto lampu menyala telah diunggah."
              : item.status === "ESCALATED_PLN"
                ? "Dieskalasi ke PT PLN UP3 Tanjung Karang; timer SLA dijeda."
                : item.status === "REJECTED"
                  ? "Laporan ditolak oleh operator piket."
                  : "Tiket diverifikasi dan didisposisikan ke regu teknisi.",
          createdAt: new Date(createdAt.getTime() + 30 * 60 * 1000),
        });
      }

      if (item.status === "RESOLVED" && sparePartIds[1]) {
        await db.insert(partUsages).values({
          ticketId,
          sparePartId: sparePartIds[1],
          qtyUsed: 1,
          recordedByName: "Andi Saputra (Regu Alfa)",
        });
      }

      await db.insert(waNotifications).values({
        ticketId,
        recipientMasked: waMask,
        eventType: "TICKET_CREATED",
        message: `[Smart Lighting BDL] Tiket ${ticketCode} berhasil tercatat untuk tiang ${item.pole.code}. Pantau progres di /lacak/${ticketCode}`,
        provider: "mock",
        status: "SENT",
      });
    }
    console.log(`Seeded ${sampleTicketsInput.length} tiket sampel + log riwayat.`);
  }

  console.log("Seeding selesai!");
}

seed()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Seed error:", err);
    await pool.end();
    process.exit(1);
  });
