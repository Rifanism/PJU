import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  DUPLICATE_RADIUS_METERS,
  GEOFENCE_RADIUS_METERS,
} from "@/lib/constants";

export interface DuplicateTicketMatch {
  id: number;
  ticketCode: string;
  status: string;
  upvoteCount: number;
  priorityScore: number;
  distanceMeters: number;
}

export interface NearestPoleMatch {
  poleId: number;
  poleCode: string;
  kecamatanId: number;
  kecamatanName: string;
  roadName: string;
  roadHierarchy: string;
  distanceMeters: number;
}

export interface KecamatanDisparityRow {
  kecamatanId: number;
  kodeKec: string;
  shortCode: string;
  name: string;
  totalPoles: number;
  normalPoles: number;
  brokenPoles: number;
  inProgressPoles: number;
  escalatedPlnPoles: number;
  activeTickets: number;
  litPercentage: number;
}

/**
 * Cari tiket aktif dalam radius 15m (ST_DWithin pada geography meter) untuk mencegah duplikasi laporan.
 */
export async function findActiveDuplicateTicket(
  lng: number,
  lat: number,
  radiusMeters: number = DUPLICATE_RADIUS_METERS
): Promise<DuplicateTicketMatch | null> {
  const result = await db.execute<{
    id: number;
    ticket_code: string;
    status: string;
    upvote_count: number;
    priority_score: number;
    distance_m: number;
  }>(sql`
    SELECT
      id,
      ticket_code,
      status,
      upvote_count,
      priority_score,
      ST_Distance(
        report_geom::geography,
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      ) AS distance_m
    FROM tickets
    WHERE status IN ('PENDING', 'VERIFIED', 'IN_PROGRESS', 'ESCALATED_PLN')
      AND ST_DWithin(
        report_geom::geography,
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
        ${radiusMeters}
      )
    ORDER BY distance_m ASC
    LIMIT 1
  `);

  const row = result.rows[0];
  if (!row) return null;

  return {
    id: row.id,
    ticketCode: row.ticket_code,
    status: row.status,
    upvoteCount: row.upvote_count,
    priorityScore: row.priority_score,
    distanceMeters: Number(row.distance_m),
  };
}

/**
 * Cari kecamatan (ST_Contains) dan tiang PJU terdekat (dalam radius 35m) dari titik laporan warga.
 */
export async function findNearestPoleAndKecamatan(
  lng: number,
  lat: number,
  poleSnapRadiusMeters: number = 35
): Promise<{
  kecamatan: { id: number; name: string; shortCode: string } | null;
  nearestPole: NearestPoleMatch | null;
}> {
  const kecRes = await db.execute<{
    id: number;
    name: string;
    short_code: string;
  }>(sql`
    SELECT id, name, short_code
    FROM kecamatans
    WHERE ST_Contains(
      boundary,
      ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)
    )
    LIMIT 1
  `);

  const poleRes = await db.execute<{
    pole_id: number;
    pole_code: string;
    kecamatan_id: number;
    kecamatan_name: string;
    road_name: string;
    road_hierarchy: string;
    distance_m: number;
  }>(sql`
    SELECT
      p.id AS pole_id,
      p.code AS pole_code,
      p.kecamatan_id,
      k.name AS kecamatan_name,
      p.road_name,
      p.road_hierarchy,
      ST_Distance(
        p.geom::geography,
        ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      ) AS distance_m
    FROM poles p
    JOIN kecamatans k ON k.id = p.kecamatan_id
    WHERE ST_DWithin(
      p.geom::geography,
      ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
      ${poleSnapRadiusMeters}
    )
    ORDER BY distance_m ASC
    LIMIT 1
  `);

  const kec = kecRes.rows[0]
    ? {
        id: kecRes.rows[0].id,
        name: kecRes.rows[0].name,
        shortCode: kecRes.rows[0].short_code,
      }
    : null;

  const p = poleRes.rows[0];
  const nearestPole = p
    ? {
        poleId: p.pole_id,
        poleCode: p.pole_code,
        kecamatanId: p.kecamatan_id,
        kecamatanName: p.kecamatan_name,
        roadName: p.road_name,
        roadHierarchy: p.road_hierarchy,
        distanceMeters: Number(p.distance_m),
      }
    : null;

  return {
    kecamatan: kec ?? (nearestPole ? { id: nearestPole.kecamatanId, name: nearestPole.kecamatanName, shortCode: "" } : null),
    nearestPole,
  };
}

/**
 * Validasi geofencing check-in teknisi menggunakan PostGIS ST_Distance <= 40 meter.
 */
export async function verifyTechnicianGeofence(
  ticketId: number,
  techLng: number,
  techLat: number,
  maxDistanceMeters: number = GEOFENCE_RADIUS_METERS
): Promise<{ allowed: boolean; distanceMeters: number }> {
  const res = await db.execute<{ distance_m: number }>(sql`
    SELECT
      ST_Distance(
        COALESCE(p.geom, t.report_geom)::geography,
        ST_SetSRID(ST_MakePoint(${techLng}, ${techLat}), 4326)::geography
      ) AS distance_m
    FROM tickets t
    LEFT JOIN poles p ON p.id = t.pole_id
    WHERE t.id = ${ticketId}
    LIMIT 1
  `);

  const row = res.rows[0];
  if (!row) {
    throw new Error("Tiket tidak ditemukan");
  }

  const distanceMeters = Math.round(Number(row.distance_m) * 10) / 10;
  return {
    allowed: distanceMeters <= maxDistanceMeters,
    distanceMeters,
  };
}

/**
 * Hitung jarak antara posisi teknisi saat ini dengan seluruh titik tiket aktif (untuk sorting tugas).
 */
export async function calculateDistanceMetersToTicket(
  ticketLng: number,
  ticketLat: number,
  techLng: number,
  techLat: number
): Promise<number> {
  const res = await db.execute<{ distance_m: number }>(sql`
    SELECT ST_Distance(
      ST_SetSRID(ST_MakePoint(${ticketLng}, ${ticketLat}), 4326)::geography,
      ST_SetSRID(ST_MakePoint(${techLng}, ${techLat}), 4326)::geography
    ) AS distance_m
  `);
  return Math.round(Number(res.rows[0]?.distance_m ?? 0));
}

/**
 * Agregasi disparitas penerangan 20 kecamatan menggunakan ST_Contains antara boundary kecamatan dan titik tiang.
 */
export async function getKecamatanDisparityStats(): Promise<KecamatanDisparityRow[]> {
  const res = await db.execute<{
    kecamatan_id: number;
    kode_kec: string;
    short_code: string;
    name: string;
    total_poles: string;
    normal_poles: string;
    broken_poles: string;
    in_progress_poles: string;
    escalated_pln_poles: string;
    active_tickets: string;
  }>(sql`
    SELECT
      k.id AS kecamatan_id,
      k.kode_kec,
      k.short_code,
      k.name,
      COUNT(p.id) AS total_poles,
      COUNT(p.id) FILTER (WHERE p.status = 'NORMAL') AS normal_poles,
      COUNT(p.id) FILTER (WHERE p.status IN ('PENDING', 'VERIFIED')) AS broken_poles,
      COUNT(p.id) FILTER (WHERE p.status = 'IN_PROGRESS') AS in_progress_poles,
      COUNT(p.id) FILTER (WHERE p.status = 'ESCALATED_PLN') AS escalated_pln_poles,
      (
        SELECT COUNT(*)
        FROM tickets t
        WHERE t.kecamatan_id = k.id
          AND t.status IN ('PENDING', 'VERIFIED', 'IN_PROGRESS', 'ESCALATED_PLN')
      ) AS active_tickets
    FROM kecamatans k
    LEFT JOIN poles p ON ST_Contains(k.boundary, p.geom)
    GROUP BY k.id, k.kode_kec, k.short_code, k.name
    ORDER BY k.kode_kec ASC
  `);

  return res.rows.map((r) => {
    const total = Number(r.total_poles);
    const normal = Number(r.normal_poles);
    return {
      kecamatanId: r.kecamatan_id,
      kodeKec: r.kode_kec,
      shortCode: r.short_code,
      name: r.name,
      totalPoles: total,
      normalPoles: normal,
      brokenPoles: Number(r.broken_poles),
      inProgressPoles: Number(r.in_progress_poles),
      escalatedPlnPoles: Number(r.escalated_pln_poles),
      activeTickets: Number(r.active_tickets),
      litPercentage: total > 0 ? Math.round((normal / total) * 1000) / 10 : 100,
    };
  });
}
