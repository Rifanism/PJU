import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  findActiveDuplicateTicket,
  getKecamatanDisparityStats,
  verifyTechnicianGeofence,
} from "@/server/queries/spatial";

describe("PostGIS Spatial Queries Integration", () => {
  let tempTicketId: number | null = null;
  const testLng = 105.266123;
  const testLat = -5.421123;

  afterAll(async () => {
    if (tempTicketId) {
      await db.execute(sql`DELETE FROM tickets WHERE id = ${tempTicketId}`);
    }
    await pool.end();
  });

  it("mengagregasi 25.000 titik PJU tepat ke 20 poligon kecamatan Bandar Lampung via ST_Contains", async () => {
    const stats = await getKecamatanDisparityStats();
    expect(stats.length).toBe(20);
    const sum = stats.reduce((acc, r) => acc + r.totalPoles, 0);
    expect(sum).toBe(25000);
  });

  it("mendeteksi duplikasi dalam radius <= 15m (ST_DWithin) dan menolak di luar 15m, serta validasi geofence 40m (ST_Distance)", async () => {
    // Hapus jika ada sisa test sebelumnya
    await db.execute(sql`DELETE FROM tickets WHERE ticket_code = 'TKT-TEST-SPATIAL'`);

    const ins = await db.execute<{ id: number }>(sql`
      INSERT INTO tickets (
        ticket_code, lng, lat, report_geom, hazard_category,
        is_emergency, priority_score, upvote_count, status,
        reporter_wa_encrypted, reporter_wa_masked, before_photo_key
      ) VALUES (
        'TKT-TEST-SPATIAL',
        ${testLng},
        ${testLat},
        ST_SetSRID(ST_MakePoint(${testLng}, ${testLat}), 4326),
        'LAMP_OUT',
        false,
        20,
        1,
        'VERIFIED',
        'dummy:dummy:dummy',
        '0812-XXXX-9999',
        'demo/before-placeholder.svg'
      )
      RETURNING id
    `);
    tempTicketId = ins.rows[0].id;

    // ~11 meter ke utara (0.0001 deg lat ≈ 11.1 meter) -> harus match radius 15m
    const nearDup = await findActiveDuplicateTicket(testLng, testLat + 0.0001, 15);
    expect(nearDup).not.toBeNull();
    expect(nearDup?.ticketCode).toBe("TKT-TEST-SPATIAL");

    // ~55 meter ke utara (0.0005 deg lat ≈ 55.5 meter) -> tidak boleh match radius 15m
    const farNoDup = await findActiveDuplicateTicket(testLng, testLat + 0.0005, 15);
    if (farNoDup) {
      expect(farNoDup.ticketCode).not.toBe("TKT-TEST-SPATIAL");
    }

    // Geofence check-in teknisi: ~22 meter (<= 40m) lolos, ~55 meter (> 40m) ditolak
    const geoOk = await verifyTechnicianGeofence(
      tempTicketId,
      testLng,
      testLat + 0.0002,
      40
    );
    expect(geoOk.allowed).toBe(true);
    expect(geoOk.distanceMeters).toBeLessThanOrEqual(40);

    const geoFail = await verifyTechnicianGeofence(
      tempTicketId,
      testLng,
      testLat + 0.0005,
      40
    );
    expect(geoFail.allowed).toBe(false);
    expect(geoFail.distanceMeters).toBeGreaterThan(40);
  });
});
