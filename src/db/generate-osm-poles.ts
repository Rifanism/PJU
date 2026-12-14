import fs from "node:fs";
import path from "node:path";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point } from "@turf/helpers";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { KECAMATAN_SHORT_CODES, type RoadHierarchy } from "@/lib/constants";

interface KecamatanFeatureProps {
  kode_kec: string;
  kecamatan: string;
  nama: string;
}

interface OverpassElement {
  type: "way";
  id: number;
  tags?: {
    highway?: string;
    name?: string;
  };
  geometry?: Array<{ lat: number; lon: number }>;
}

export interface GeneratedPoleRecord {
  code: string;
  kodeKec: string;
  shortCode: string;
  roadName: string;
  roadHierarchy: RoadHierarchy;
  lampType: "LED" | "CONVENTIONAL";
  wattageW: number;
  poleHeightM: number;
  lng: number;
  lat: number;
  installedYear: number;
}

const TARGET_TOTAL_POLES = 25000;

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapOsmHighway(highway: string | undefined): {
  hierarchy: RoadHierarchy;
  spacingMeters: number;
  defaultRoadName: string;
} {
  switch (highway) {
    case "trunk":
    case "primary":
    case "trunk_link":
    case "primary_link":
      return {
        hierarchy: "ARTERI",
        spacingMeters: 38,
        defaultRoadName: "Jl. Protokol / Arteri Kota",
      };
    case "secondary":
    case "tertiary":
    case "secondary_link":
    case "tertiary_link":
      return {
        hierarchy: "KOLEKTOR",
        spacingMeters: 42,
        defaultRoadName: "Jl. Kolektor Kecamatan",
      };
    default:
      return {
        hierarchy: "LINGKUNGAN",
        spacingMeters: 48,
        defaultRoadName: "Jl. Lingkungan",
      };
  }
}

function samplePolyline(
  coords: Array<{ lat: number; lon: number }>,
  spacingMeters: number
): Array<{ lat: number; lon: number }> {
  if (coords.length < 2) return [];
  const points: Array<{ lat: number; lon: number }> = [];
  let accumulated = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    const start = coords[i];
    const end = coords[i + 1];
    const segLen = haversineMeters(start.lat, start.lon, end.lat, end.lon);
    if (segLen < 1) continue;

    let cursor = spacingMeters - accumulated;
    while (cursor <= segLen) {
      const ratio = cursor / segLen;
      points.push({
        lat: start.lat + (end.lat - start.lat) * ratio,
        lon: start.lon + (end.lon - start.lon) * ratio,
      });
      cursor += spacingMeters;
    }
    accumulated = (accumulated + segLen) % spacingMeters;
  }

  return points;
}

function getBbox(fc: FeatureCollection<MultiPolygon | Polygon, KecamatanFeatureProps>) {
  let minLat = 90;
  let minLng = 180;
  let maxLat = -90;
  let maxLng = -180;

  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number") {
      const [lng, lat] = c as [number, number];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    } else if (Array.isArray(c)) {
      for (const child of c) walk(child);
    }
  };

  for (const f of fc.features) {
    walk(f.geometry.coordinates);
  }
  return { minLat, minLng, maxLat, maxLng };
}

async function fetchOsmRoads(bbox: {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}): Promise<OverpassElement[]> {
  const query = `
[out:json][timeout:60];
(
  way["highway"~"^(trunk|primary|secondary|tertiary|residential|unclassified)$"](${bbox.minLat},${bbox.minLng},${bbox.maxLat},${bbox.maxLng});
);
out geom;
`;

  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  ];

  for (const endpoint of endpoints) {
    try {
      console.log(`Mengambil data jalan OSM dari ${endpoint}...`);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 55000);
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": "SmartLightingBandarLampung/1.0 (dishub-local-seed)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        console.warn(`Overpass status ${res.status} dari ${endpoint}`);
        continue;
      }
      const data = (await res.json()) as { elements?: OverpassElement[] };
      if (data.elements && data.elements.length > 0) {
        console.log(`Berhasil mengambil ${data.elements.length} segmen jalan OSM.`);
        return data.elements;
      }
    } catch (err) {
      console.warn(`Gagal fetch OSM dari ${endpoint}:`, err);
    }
  }

  return [];
}

function computePolygonBbox(feature: Feature<MultiPolygon | Polygon>) {
  let minLat = 90;
  let minLng = 180;
  let maxLat = -90;
  let maxLng = -180;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number") {
      const [lng, lat] = c as [number, number];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    } else if (Array.isArray(c)) {
      for (const child of c) walk(child);
    }
  };
  walk(feature.geometry.coordinates);
  return { minLat, minLng, maxLat, maxLng };
}

function deterministicRand(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export async function generateBandarLampungPoles(): Promise<GeneratedPoleRecord[]> {
  const geojsonPath = path.resolve(
    process.cwd(),
    "geojson/Kota Bandar Lampung-KECAMATAN.geojson"
  );
  const raw = fs.readFileSync(geojsonPath, "utf8");
  const fc = JSON.parse(raw) as FeatureCollection<
    MultiPolygon | Polygon,
    KecamatanFeatureProps
  >;

  const kecFeatures = fc.features.map((f) => ({
    feature: f,
    kodeKec: f.properties.kode_kec,
    shortCode: KECAMATAN_SHORT_CODES[f.properties.kode_kec] ?? "BDL",
    name: f.properties.kecamatan,
    bbox: computePolygonBbox(f),
  }));

  const findKecamatanForPoint = (lng: number, lat: number) => {
    const pt = point([lng, lat]);
    for (const k of kecFeatures) {
      if (
        lng >= k.bbox.minLng &&
        lng <= k.bbox.maxLng &&
        lat >= k.bbox.minLat &&
        lat <= k.bbox.maxLat &&
        booleanPointInPolygon(pt, k.feature)
      ) {
        return k;
      }
    }
    return null;
  };

  const bbox = getBbox(fc);
  const ways = await fetchOsmRoads(bbox);
  const rand = deterministicRand(20260712);

  interface RawCandidate {
    kodeKec: string;
    shortCode: string;
    roadName: string;
    roadHierarchy: RoadHierarchy;
    lng: number;
    lat: number;
  }

  const candidates: RawCandidate[] = [];

  for (const way of ways) {
    if (!way.geometry || way.geometry.length < 2) continue;
    const { hierarchy, spacingMeters, defaultRoadName } = mapOsmHighway(
      way.tags?.highway
    );
    const roadName = way.tags?.name?.trim() || defaultRoadName;
    const sampled = samplePolyline(way.geometry, spacingMeters);

    for (const pt of sampled) {
      const rLng = Number(pt.lon.toFixed(6));
      const rLat = Number(pt.lat.toFixed(6));
      const kec = findKecamatanForPoint(rLng, rLat);
      if (!kec) continue;
      candidates.push({
        kodeKec: kec.kodeKec,
        shortCode: kec.shortCode,
        roadName,
        roadHierarchy: hierarchy,
        lng: rLng,
        lat: rLat,
      });
    }
  }

  console.log(`Total kandidat titik dari jalan OSM di 20 kecamatan: ${candidates.length}`);

  let selected: RawCandidate[] = [];

  if (candidates.length >= TARGET_TOTAL_POLES) {
    // Stratified sampling: prioritaskan seluruh arteri & kolektor terlebih dahulu, lalu lingkungan
    const arteri = candidates.filter((c) => c.roadHierarchy === "ARTERI");
    const kolektor = candidates.filter((c) => c.roadHierarchy === "KOLEKTOR");
    const lingkungan = candidates.filter((c) => c.roadHierarchy === "LINGKUNGAN");

    const takeSample = (arr: RawCandidate[], quota: number) => {
      if (arr.length <= quota) return arr;
      const step = arr.length / quota;
      const out: RawCandidate[] = [];
      for (let i = 0; i < quota; i++) {
        out.push(arr[Math.floor(i * step)]);
      }
      return out;
    };

    const arteriQuota = Math.min(arteri.length, 4500);
    const kolektorQuota = Math.min(kolektor.length, 7500);
    const lingkunganQuota = TARGET_TOTAL_POLES - arteriQuota - kolektorQuota;

    selected = [
      ...takeSample(arteri, arteriQuota),
      ...takeSample(kolektor, kolektorQuota),
      ...takeSample(lingkungan, lingkunganQuota),
    ];

    // Jika masih kurang dari target (mis. lingkungan lebih sedikit), tambah dari pool sisa
    if (selected.length < TARGET_TOTAL_POLES) {
      const usedSet = new Set(selected);
      for (const c of candidates) {
        if (selected.length >= TARGET_TOTAL_POLES) break;
        if (!usedSet.has(c)) selected.push(c);
      }
    }
  } else {
    selected = [...candidates];
    // Fallback / pelengkap hingga 25.000 titik di dalam poligon 20 kecamatan
    const fallbackHierarchies: RoadHierarchy[] = ["LINGKUNGAN", "KOLEKTOR", "ARTERI"];
    let idx = 0;
    while (selected.length < TARGET_TOTAL_POLES) {
      const k = kecFeatures[idx % kecFeatures.length];
      idx++;
      for (let attempt = 0; attempt < 25; attempt++) {
        const lng = k.bbox.minLng + rand() * (k.bbox.maxLng - k.bbox.minLng);
        const lat = k.bbox.minLat + rand() * (k.bbox.maxLat - k.bbox.minLat);
        if (booleanPointInPolygon(point([lng, lat]), k.feature)) {
          const h = fallbackHierarchies[idx % 3];
          selected.push({
            kodeKec: k.kodeKec,
            shortCode: k.shortCode,
            roadName: `Jl. Wilayah ${k.name}`,
            roadHierarchy: h,
            lng: Number(lng.toFixed(6)),
            lat: Number(lat.toFixed(6)),
          });
          break;
        }
      }
    }
  }

  // Beri nomor urut resmi BDL-[KodeKecamatan]-[NomorUrut] per kecamatan
  const seqByKec = new Map<string, number>();
  const finalRecords: GeneratedPoleRecord[] = selected.slice(0, TARGET_TOTAL_POLES).map((item) => {
    const nextNum = (seqByKec.get(item.shortCode) ?? 0) + 1;
    seqByKec.set(item.shortCode, nextNum);

    const isLed = item.roadHierarchy === "ARTERI" ? rand() < 0.85 : rand() < 0.65;
    const wattageW =
      item.roadHierarchy === "ARTERI"
        ? isLed
          ? 120
          : 250
        : item.roadHierarchy === "KOLEKTOR"
          ? isLed
            ? 90
            : 150
          : isLed
            ? 50
            : 100;
    const poleHeightM =
      item.roadHierarchy === "ARTERI" ? 11 : item.roadHierarchy === "KOLEKTOR" ? 9 : 7;

    return {
      code: `BDL-${item.shortCode}-${String(nextNum).padStart(4, "0")}`,
      kodeKec: item.kodeKec,
      shortCode: item.shortCode,
      roadName: item.roadName,
      roadHierarchy: item.roadHierarchy,
      lampType: isLed ? "LED" : "CONVENTIONAL",
      wattageW,
      poleHeightM,
      lng: item.lng,
      lat: item.lat,
      installedYear: 2018 + Math.floor(rand() * 8),
    };
  });

  const outDir = path.resolve(process.cwd(), "src/db/data");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "poles-bandar-lampung.json");
  fs.writeFileSync(outPath, JSON.stringify(finalRecords));
  console.log(`Tersimpan ${finalRecords.length} titik PJU ke ${outPath}`);

  return finalRecords;
}

if (require.main === module) {
  generateBandarLampungPoles()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
