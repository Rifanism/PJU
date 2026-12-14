"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map, {
  Layer,
  NavigationControl,
  Popup,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { ArrowUpRight, Navigation, X } from "lucide-react";
import {
  BANDAR_LAMPUNG_CENTER,
  KECAMATAN_COLORS,
  STATUS_META,
  type TicketStatus,
} from "@/lib/constants";
import { BeaconCode } from "@/components/ui/primitives";

export interface PolePointProperties {
  id: number;
  code: string;
  status: string;
  roadName: string;
  roadHierarchy: string;
  lampType: string;
  wattageW: number;
  kecamatan: string;
  ticketCode?: string | null;
}

interface SelectedPole {
  lng: number;
  lat: number;
  props: PolePointProperties;
}

interface KecamatanInfo {
  id: number;
  name: string;
  shortCode: string;
  color: string;
  center?: [number, number] | null;
}

interface KecamatanPoleStats {
  total: number;
  normal: number;
  reported: number;
  damaged: number;
}

interface PjuPublicMapProps {
  statusFilter?: string;
  heatmapMode?: boolean;
  nightMode?: boolean;
  heightClass?: string;
  controlsPosition?: "top-right" | "bottom-right";
  onStatsLoaded?: (stats: {
    total: number;
    normal: number;
    pending: number;
    verified: number;
    inProgress: number;
    escalatedPln: number;
  }) => void;
}

const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const CARTO_DARK_MATTER_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

const KECAMATAN_COLOR_MATCH = [
  "match",
  ["get", "shortCode"],
  ...Object.entries(KECAMATAN_COLORS).flat(),
  "#64748b",
];

function computeFeatureCenter(feature: GeoJSON.Feature): [number, number] | null {
  let minLng = 180;
  let maxLng = -180;
  let minLat = 90;
  let maxLat = -90;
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
  if ("coordinates" in feature.geometry) {
    walk(feature.geometry.coordinates);
    return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
  }
  return null;
}

export default function PjuPublicMap({
  statusFilter = "ALL",
  heatmapMode = false,
  nightMode = false,
  heightClass = "h-full w-full",
  controlsPosition = "bottom-right",
  onStatsLoaded,
}: PjuPublicMapProps) {
  const mapRef = useRef<MapRef | null>(null);
  const hoveredKecIdRef = useRef<number | null>(null);
  const selectedKecIdRef = useRef<number | null>(null);

  const [polesGeoJson, setPolesGeoJson] =
    useState<GeoJSON.FeatureCollection | null>(null);
  const [kecGeoJson, setKecGeoJson] =
    useState<GeoJSON.FeatureCollection | null>(null);
  const [selectedPole, setSelectedPole] = useState<SelectedPole | null>(null);
  const [hoveredKec, setHoveredKec] = useState<KecamatanInfo | null>(null);
  const [selectedKec, setSelectedKec] = useState<KecamatanInfo | null>(null);
  const [cursor, setCursor] = useState<string>("grab");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const [polesRes, kecRes] = await Promise.all([
          fetch("/api/poles/geojson"),
          fetch("/api/kecamatans/geojson"),
        ]);
        if (!active) return;

        if (polesRes.ok) {
          const polesData = (await polesRes.json()) as GeoJSON.FeatureCollection;
          setPolesGeoJson(polesData);

          if (onStatsLoaded) {
            let normal = 0;
            let pending = 0;
            let verified = 0;
            let inProgress = 0;
            let escalatedPln = 0;
            for (const f of polesData.features) {
              const st = String(f.properties?.status ?? "NORMAL");
              if (st === "NORMAL") normal++;
              else if (st === "PENDING") pending++;
              else if (st === "VERIFIED") verified++;
              else if (st === "IN_PROGRESS") inProgress++;
              else if (st === "ESCALATED_PLN") escalatedPln++;
            }
            onStatsLoaded({
              total: polesData.features.length,
              normal,
              pending,
              verified,
              inProgress,
              escalatedPln,
            });
          }
        }
        if (kecRes.ok) {
          setKecGeoJson((await kecRes.json()) as GeoJSON.FeatureCollection);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadData();
    return () => {
      active = false;
    };
  }, [onStatsLoaded]);

  const filteredGeoJson = useMemo(() => {
    if (!polesGeoJson) return null;
    if (statusFilter === "ALL") return polesGeoJson;
    if (statusFilter === "REPORTED") {
      return {
        ...polesGeoJson,
        features: polesGeoJson.features.filter(
          (f) =>
            f.properties?.status === "PENDING" ||
            f.properties?.status === "VERIFIED"
        ),
      };
    }
    return {
      ...polesGeoJson,
      features: polesGeoJson.features.filter(
        (f) => f.properties?.status === statusFilter
      ),
    };
  }, [polesGeoJson, statusFilter]);

  const poleStatsByKec = useMemo(() => {
    const map = new globalThis.Map<string, KecamatanPoleStats>();
    if (!polesGeoJson) return map;
    for (const f of polesGeoJson.features) {
      const k = String(f.properties?.kecamatan ?? "");
      if (!k) continue;
      const st = String(f.properties?.status ?? "NORMAL");
      const entry = map.get(k) ?? { total: 0, normal: 0, reported: 0, damaged: 0 };
      entry.total++;
      if (st === "NORMAL") {
        entry.normal++;
      } else {
        entry.damaged++;
        if (st === "PENDING" || st === "VERIFIED") {
          entry.reported++;
        }
      }
      map.set(k, entry);
    }
    return map;
  }, [polesGeoJson]);

  const setKecFeatureState = useCallback(
    (id: number, state: { hover?: boolean; selected?: boolean }) => {
      const map = mapRef.current?.getMap();
      if (!map || !map.getSource("kecamatans")) return;
      map.setFeatureState({ source: "kecamatans", id }, state);
    },
    []
  );

  function selectKecamatan(feature: GeoJSON.Feature | null) {
    const prevId = selectedKecIdRef.current;
    if (prevId !== null) {
      setKecFeatureState(prevId, { selected: false });
    }

    if (!feature) {
      selectedKecIdRef.current = null;
      setSelectedKec(null);
      mapRef.current?.easeTo({
        center: [BANDAR_LAMPUNG_CENTER.lng, BANDAR_LAMPUNG_CENTER.lat],
        zoom: BANDAR_LAMPUNG_CENTER.zoom,
        pitch: 18,
        duration: 600,
      });
      return;
    }

    const id = Number(feature.properties?.id);
    const shortCode = String(feature.properties?.shortCode ?? "");
    const name = String(feature.properties?.name ?? "");

    if (prevId === id) {
      selectedKecIdRef.current = null;
      setSelectedKec(null);
      mapRef.current?.easeTo({ pitch: 18, duration: 500 });
      return;
    }

    const center = computeFeatureCenter(feature);
    selectedKecIdRef.current = id;
    setKecFeatureState(id, { selected: true });
    setSelectedKec({
      id,
      name,
      shortCode,
      color: KECAMATAN_COLORS[shortCode] ?? "#64748b",
      center,
    });

    if (center) {
      mapRef.current?.easeTo({
        center,
        zoom: Math.max(mapRef.current.getZoom(), 13.1),
        pitch: 32,
        duration: 650,
      });
    }
  }

  function handleMouseMove(e: MapLayerMouseEvent) {
    const features = e.features ?? [];
    const hasPointOrCluster = features.some(
      (f) => f.layer.id === "clusters" || f.layer.id === "unclustered-point"
    );
    const kecFeature = features.find((f) => f.layer.id === "kecamatan-fill");

    setCursor(hasPointOrCluster || kecFeature ? "pointer" : "grab");

    const nextId = kecFeature ? Number(kecFeature.properties?.id) : null;
    const prevId = hoveredKecIdRef.current;

    if (prevId !== nextId) {
      if (prevId !== null) {
        setKecFeatureState(prevId, { hover: false });
      }
      if (nextId !== null && kecFeature) {
        setKecFeatureState(nextId, { hover: true });
        const shortCode = String(kecFeature.properties?.shortCode ?? "");
        setHoveredKec({
          id: nextId,
          name: String(kecFeature.properties?.name ?? ""),
          shortCode,
          color: KECAMATAN_COLORS[shortCode] ?? "#64748b",
        });
      } else {
        setHoveredKec(null);
      }
      hoveredKecIdRef.current = nextId;
    }
  }

  function handleMouseLeave() {
    if (hoveredKecIdRef.current !== null) {
      setKecFeatureState(hoveredKecIdRef.current, { hover: false });
      hoveredKecIdRef.current = null;
    }
    setHoveredKec(null);
    setCursor("grab");
  }

  function handleMapClick(e: MapLayerMouseEvent) {
    const features = e.features ?? [];
    if (features.length === 0) {
      setSelectedPole(null);
      return;
    }

    const clusterFeature = features.find((f) => f.layer.id === "clusters");
    if (clusterFeature && clusterFeature.properties?.cluster) {
      const clusterId = clusterFeature.properties.cluster_id as number;
      const map = mapRef.current?.getMap();
      const source = map?.getSource("poles") as
        | { getClusterExpansionZoom?: (id: number) => Promise<number> }
        | undefined;
      if (
        source?.getClusterExpansionZoom &&
        clusterFeature.geometry.type === "Point"
      ) {
        const [lng, lat] = clusterFeature.geometry.coordinates;
        void source.getClusterExpansionZoom(clusterId).then((zoom) => {
          map?.easeTo({ center: [lng, lat], zoom: Math.min(zoom + 0.5, 17) });
        });
      }
      return;
    }

    const pointFeature = features.find((f) => f.layer.id === "unclustered-point");
    if (pointFeature && pointFeature.geometry.type === "Point") {
      const [lng, lat] = pointFeature.geometry.coordinates;
      setSelectedPole({
        lng,
        lat,
        props: pointFeature.properties as unknown as PolePointProperties,
      });
      return;
    }

    const kecFeature = features.find((f) => f.layer.id === "kecamatan-fill");
    if (kecFeature) {
      setSelectedPole(null);
      selectKecamatan(kecFeature);
    }
  }

  function locateUser() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      mapRef.current?.flyTo({
        center: [pos.coords.longitude, pos.coords.latitude],
        zoom: 16,
        duration: 1000,
      });
    });
  }

  const selectedKecStats = selectedKec
    ? poleStatsByKec.get(selectedKec.name) ?? {
        total: 0,
        normal: 0,
        reported: 0,
        damaged: 0,
      }
    : null;
  const hoveredKecStats = hoveredKec
    ? poleStatsByKec.get(hoveredKec.name) ?? {
        total: 0,
        normal: 0,
        reported: 0,
        damaged: 0,
      }
    : null;

  return (
    <div
      className={`relative overflow-hidden ${
        nightMode ? "bg-[#0b0d14]" : "bg-[#eceff4]"
      } ${heightClass}`}
    >
      <Map
        ref={mapRef}
        initialViewState={{
          longitude: BANDAR_LAMPUNG_CENTER.lng,
          latitude: BANDAR_LAMPUNG_CENTER.lat,
          zoom: BANDAR_LAMPUNG_CENTER.zoom,
          pitch: 18,
        }}
        mapStyle={nightMode ? CARTO_DARK_MATTER_STYLE : CARTO_POSITRON_STYLE}
        cursor={cursor}
        interactiveLayerIds={
          heatmapMode
            ? ["unclustered-point", "kecamatan-fill"]
            : ["clusters", "unclustered-point", "kecamatan-fill"]
        }
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={handleMapClick}
      >
        <NavigationControl position={controlsPosition} />

        {kecGeoJson && (
          <Source id="kecamatans" type="geojson" data={kecGeoJson} promoteId="id">
            {/* Soft Drop Shadow untuk Efek Timbul */}
            <Layer
              id="kecamatan-shadow"
              type="line"
              paint={{
                "line-color": "#07080d",
                "line-width": 8,
                "line-blur": 6,
                "line-opacity": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  0.36,
                  ["boolean", ["feature-state", "hover"], false],
                  0.24,
                  0,
                ],
                "line-opacity-transition": { duration: 220, delay: 0 },
              }}
            />

            {/* Hit-target transparan untuk hover & klik yang akurat */}
            <Layer
              id="kecamatan-fill"
              type="fill"
              paint={{
                "fill-color": KECAMATAN_COLOR_MATCH as never,
                "fill-opacity": 0.01,
              }}
            />

            {/* Warna Unik Tiap Kecamatan + Ekstrusi 3D Timbul saat Hover / Klik */}
            <Layer
              id="kecamatan-extrusion"
              type="fill-extrusion"
              paint={{
                "fill-extrusion-color": (nightMode
                  ? "#1a1e28"
                  : KECAMATAN_COLOR_MATCH) as never,
                "fill-extrusion-height": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  420,
                  ["boolean", ["feature-state", "hover"], false],
                  240,
                  0,
                ],
                "fill-extrusion-base": 0,
                "fill-extrusion-opacity": nightMode ? 0.42 : 0.26,
                "fill-extrusion-vertical-gradient": true,
                "fill-extrusion-height-transition": { duration: 260, delay: 0 },
              }}
            />

            {/* Garis Batas Tegas saat Hover / Klik */}
            <Layer
              id="kecamatan-line"
              type="line"
              paint={{
                "line-color": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  nightMode ? "#f59e0b" : "#111827",
                  ["boolean", ["feature-state", "hover"], false],
                  "#ffffff",
                  nightMode ? "#7a8296" : "#4b5565",
                ],
                "line-width": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  2.6,
                  ["boolean", ["feature-state", "hover"], false],
                  2,
                  0.9,
                ],
                "line-opacity": [
                  "case",
                  ["boolean", ["feature-state", "selected"], false],
                  0.95,
                  ["boolean", ["feature-state", "hover"], false],
                  0.9,
                  nightMode ? 0.22 : 0.4,
                ],
                "line-width-transition": { duration: 200, delay: 0 },
              }}
            />
          </Source>
        )}

        {filteredGeoJson && !heatmapMode && (
          <Source
            id="poles"
            type="geojson"
            data={filteredGeoJson}
            cluster={true}
            clusterMaxZoom={14}
            clusterRadius={48}
          >
            <Layer
              id="clusters"
              type="circle"
              filter={["has", "point_count"]}
              paint={{
                "circle-color": [
                  "step",
                  ["get", "point_count"],
                  "#111827",
                  100,
                  "#1e293b",
                  500,
                  "#d97706",
                ],
                "circle-radius": ["step", ["get", "point_count"], 15, 100, 21, 500, 27],
                "circle-stroke-width": 1.5,
                "circle-stroke-color": "#ffffff",
                "circle-opacity": 0.92,
              }}
            />
            <Layer
              id="cluster-count"
              type="symbol"
              filter={["has", "point_count"]}
              layout={{
                "text-field": ["get", "point_count_abbreviated"],
                "text-size": 11,
              }}
              paint={{
                "text-color": "#ffffff",
              }}
            />
            <Layer
              id="unclustered-point"
              type="circle"
              filter={["!", ["has", "point_count"]]}
              paint={{
                "circle-color": [
                  "match",
                  ["get", "status"],
                  "NORMAL",
                  nightMode ? "#f59e0b" : "#16a34a",
                  "PENDING",
                  "#dc2626",
                  "VERIFIED",
                  "#b91c1c",
                  "IN_PROGRESS",
                  "#eab308",
                  "ESCALATED_PLN",
                  "#f97316",
                  nightMode ? "#f59e0b" : "#16a34a",
                ],
                "circle-radius": [
                  "match",
                  ["get", "status"],
                  "NORMAL",
                  nightMode ? 3 : 4,
                  6,
                ],
                "circle-opacity": nightMode ? 0.9 : 1,
                "circle-stroke-width": nightMode ? 1 : 1.5,
                "circle-stroke-color": nightMode ? "#07080d" : "#ffffff",
              }}
            />
          </Source>
        )}

        {filteredGeoJson && heatmapMode && (
          <Source id="poles-heat" type="geojson" data={filteredGeoJson}>
            <Layer
              id="damage-heatmap"
              type="heatmap"
              filter={["!=", ["get", "status"], "NORMAL"]}
              paint={{
                "heatmap-weight": [
                  "match",
                  ["get", "status"],
                  "PENDING",
                  1,
                  "VERIFIED",
                  0.9,
                  "ESCALATED_PLN",
                  0.8,
                  0.6,
                ],
                "heatmap-intensity": nightMode ? 1.45 : 1.25,
                "heatmap-radius": nightMode ? 24 : 22,
                "heatmap-opacity": nightMode ? 0.85 : 0.78,
                ...(nightMode
                  ? {
                      "heatmap-color": [
                        "interpolate",
                        ["linear"],
                        ["heatmap-density"],
                        0,
                        "rgba(245, 158, 11, 0)",
                        0.25,
                        "rgba(245, 158, 11, 0.55)",
                        0.55,
                        "rgba(249, 115, 22, 0.82)",
                        0.85,
                        "rgba(220, 38, 38, 0.95)",
                        1,
                        "#fef3c7",
                      ],
                    }
                  : {}),
              }}
            />
            <Layer
              id="unclustered-point"
              type="circle"
              minzoom={14}
              filter={["!=", ["get", "status"], "NORMAL"]}
              paint={{
                "circle-color": "#dc2626",
                "circle-radius": 5,
                "circle-stroke-width": 1.5,
                "circle-stroke-color": "#ffffff",
              }}
            />
          </Source>
        )}

        {selectedKec && selectedKec.center && selectedKecStats && !selectedPole && (
          <Popup
            longitude={selectedKec.center[0]}
            latitude={selectedKec.center[1]}
            anchor="bottom"
            offset={24}
            closeButton={false}
            closeOnClick={false}
            maxWidth="280px"
          >
            {(() => {
              const litPct =
                selectedKecStats.total > 0
                  ? Math.round(
                      (selectedKecStats.normal / selectedKecStats.total) * 1000
                    ) / 10
                  : 100;
              return (
                <div className="w-[248px] bg-white p-4 text-[#111827]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                        style={{ backgroundColor: selectedKec.color }}
                      />
                      <span className="truncate text-[13px] font-medium text-[#111827]">
                        Kec. {selectedKec.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[11px] text-[#6b7487]">
                        {selectedKec.shortCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => selectKecamatan(null)}
                        aria-label="Tutup info kecamatan"
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#6b7487] hover:bg-[#eceff4] hover:text-[#111827] transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-medium tabular-nums tracking-tight text-[#111827]">
                      {litPct}%
                    </span>
                    <span className="text-xs text-[#6b7487]">normal</span>
                  </div>

                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#eceff4]">
                    <div
                      className="h-full rounded-full bg-[#16a34a]"
                      style={{ width: `${litPct}%` }}
                    />
                  </div>

                  <div className="mt-3 space-y-1.5 border-t border-[#111827]/8 pt-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[#4b5565]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#111827]" />
                        Total tiang
                      </span>
                      <span className="font-mono font-medium tabular-nums text-[#111827]">
                        {selectedKecStats.total.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[#4b5565]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" />
                        Rusak
                      </span>
                      <span className="font-mono font-medium tabular-nums text-[#111827]">
                        {selectedKecStats.damaged.toLocaleString("id-ID")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-[#4b5565]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b]" />
                        Dilaporkan
                      </span>
                      <span className="font-mono font-medium tabular-nums text-[#111827]">
                        {selectedKecStats.reported.toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </Popup>
        )}

        {selectedPole && (
          <Popup
            longitude={selectedPole.lng}
            latitude={selectedPole.lat}
            anchor="bottom"
            closeButton={false}
            onClose={() => setSelectedPole(null)}
            maxWidth="280px"
          >
            <div className="w-[252px] space-y-3 bg-white p-4 text-[#111827]">
              <div className="flex items-center justify-between gap-2">
                <BeaconCode
                  code={selectedPole.props.code}
                  status={selectedPole.props.status}
                />
                <button
                  type="button"
                  onClick={() => setSelectedPole(null)}
                  aria-label="Tutup info tiang"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-[#6b7487] hover:bg-[#eceff4] hover:text-[#111827] transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
              <div className="text-xs text-[#4b5565] space-y-0.5">
                <p className="font-medium text-[#111827]">{selectedPole.props.roadName}</p>
                <p>
                  Kec. {selectedPole.props.kecamatan} ·{" "}
                  {selectedPole.props.status === "NORMAL"
                    ? "Normal"
                    : STATUS_META[selectedPole.props.status as TicketStatus]?.label ??
                      selectedPole.props.status}
                </p>
                <p className="font-mono tabular-nums text-[11px] text-[#6b7487]">
                  {selectedPole.props.lampType} {selectedPole.props.wattageW}W ·{" "}
                  {selectedPole.props.roadHierarchy}
                </p>
              </div>
              {selectedPole.props.ticketCode ? (
                <Link
                  href={`/lacak/${selectedPole.props.ticketCode}`}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#111827] px-3 text-xs font-medium text-white hover:bg-[#1f2937] transition-colors"
                >
                  Lacak {selectedPole.props.ticketCode}
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              ) : (
                <Link
                  href={`/lapor?pole=${selectedPole.props.code}`}
                  className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#f59e0b] px-3 text-xs font-medium text-[#111827] hover:bg-[#fbbf24] transition-colors"
                >
                  Laporkan tiang ini
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              )}
            </div>
          </Popup>
        )}
      </Map>

      {/* Hovered Kecamatan Mini Pill */}
      {hoveredKec && hoveredKecStats && hoveredKec.id !== selectedKec?.id && (
        <div className="pointer-events-none absolute bottom-16 left-4 z-20 inline-flex items-center gap-2 rounded-lg border border-[#111827]/10 bg-white/95 px-3 py-1.5 text-xs shadow-[0_8px_24px_rgba(17,24,39,0.08)] backdrop-blur-sm">
          <span
            className="h-2.5 w-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: hoveredKec.color }}
          />
          <span className="font-medium text-[#111827]">
            Kec. {hoveredKec.name}
          </span>
          <span className="font-mono tabular-nums text-[#6b7487]">
            {hoveredKecStats.total.toLocaleString("id-ID")} tiang ·{" "}
            {hoveredKecStats.damaged.toLocaleString("id-ID")} rusak
          </span>
        </div>
      )}

      {selectedKec && (
        <button
          type="button"
          onClick={() => selectKecamatan(null)}
          className="absolute bottom-16 left-4 z-20 inline-flex items-center gap-1.5 rounded-lg border border-[#111827]/10 bg-white/95 px-3 py-1.5 text-xs font-medium text-[#111827] shadow-[0_8px_24px_rgba(17,24,39,0.08)] hover:bg-[#eceff4] cursor-pointer"
        >
          <X className="h-3.5 w-3.5 text-[#6b7487]" strokeWidth={1.5} />
          Reset pilihan ({selectedKec.name})
        </button>
      )}

      {/* Locate GPS control */}
      <button
        type="button"
        onClick={locateUser}
        title="Pusatkan ke lokasi saya"
        className="absolute bottom-24 right-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-lg border border-[#111827]/12 bg-white text-[#111827] shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:bg-[#eceff4] transition-colors cursor-pointer"
      >
        <Navigation className="h-4 w-4 text-[#4b5565]" strokeWidth={1.5} />
      </button>

      {/* Quiet Loading Pill */}
      {loading && (
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 rounded-lg border border-[#111827]/10 bg-white/95 px-4 py-2 text-xs font-medium text-[#111827] shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
          Memuat 25.000 titik PJU Bandar Lampung
        </div>
      )}
    </div>
  );
}
