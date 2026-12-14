"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import MapGL, {
  Layer,
  NavigationControl,
  Popup,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { X } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import { BANDAR_LAMPUNG_CENTER } from "@/lib/constants";
import type { KecamatanDisparityRow } from "@/server/queries/spatial";
import {
  ReportExportClient,
  type PerformanceReportSummary,
} from "@/components/eksekutif/ReportExportClient";

const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

function getSeverityColor(litPercentage: number): string {
  if (litPercentage < 70) return "#dc2626";
  if (litPercentage < 75) return "#f59e0b";
  if (litPercentage < 90) return "#64748b";
  return "#cbd5e1";
}

function computeFeatureCenter(
  feature: GeoJSON.Feature
): [number, number] | null {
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

export function ExecutiveAnalyticsClient({
  disparityRows,
  summary,
}: {
  disparityRows: KecamatanDisparityRow[];
  summary: PerformanceReportSummary;
}) {
  const mapRef = useRef<MapRef | null>(null);
  const hoveredIdRef = useRef<number | null>(null);

  const [choroplethGeoJson, setChoroplethGeoJson] =
    useState<GeoJSON.FeatureCollection | null>(null);
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedCenter, setSelectedCenter] = useState<[number, number] | null>(
    null
  );
  const [cursor, setCursor] = useState("grab");

  useEffect(() => {
    fetch("/api/kecamatans/geojson")
      .then((r) => r.json())
      .then((fc: GeoJSON.FeatureCollection) => {
        const statsByKode = new Map(disparityRows.map((d) => [d.kodeKec, d]));
        setChoroplethGeoJson({
          ...fc,
          features: fc.features.map((f) => {
            const kode = String(f.properties?.kodeKec ?? "");
            const stat = statsByKode.get(kode);
            const problemCount = stat
              ? stat.totalPoles - stat.normalPoles
              : 0;
            return {
              ...f,
              properties: {
                ...f.properties,
                litPercentage: stat?.litPercentage ?? 100,
                totalPoles: stat?.totalPoles ?? 0,
                problemCount,
              },
            };
          }),
        });
      })
      .catch(() => {});
  }, [disparityRows]);

  const setKecState = useCallback(
    (id: number, state: { hover?: boolean; selected?: boolean }) => {
      const map = mapRef.current?.getMap();
      if (!map || !map.getSource("kec-choropleth")) return;
      map.setFeatureState({ source: "kec-choropleth", id }, state);
    },
    []
  );

  function handleSelectById(id: number | null) {
    if (selectedId !== null) {
      setKecState(selectedId, { selected: false });
    }
    if (id === null || id === selectedId) {
      setSelectedId(null);
      setSelectedCenter(null);
      mapRef.current?.easeTo({
        center: [BANDAR_LAMPUNG_CENTER.lng, BANDAR_LAMPUNG_CENTER.lat],
        zoom: 11.7,
        pitch: 22,
        duration: 550,
      });
      return;
    }

    setSelectedId(id);
    setKecState(id, { selected: true });
    const feat = choroplethGeoJson?.features.find(
      (f) => Number(f.properties?.id) === id
    );
    if (feat) {
      const center = computeFeatureCenter(feat);
      setSelectedCenter(center);
      if (center) {
        mapRef.current?.easeTo({
          center,
          zoom: 12.6,
          pitch: 34,
          duration: 650,
        });
      }
    }
  }

  function handleMouseMove(e: MapLayerMouseEvent) {
    const feat = e.features?.[0];
    const nextId = feat ? Number(feat.properties?.id) : null;
    setCursor(nextId !== null ? "pointer" : "grab");

    if (hoveredIdRef.current !== nextId) {
      if (hoveredIdRef.current !== null) {
        setKecState(hoveredIdRef.current, { hover: false });
      }
      if (nextId !== null) {
        setKecState(nextId, { hover: true });
      }
      hoveredIdRef.current = nextId;
      setHoveredId(nextId);
    }
  }

  function handleMouseLeave() {
    if (hoveredIdRef.current !== null) {
      setKecState(hoveredIdRef.current, { hover: false });
      hoveredIdRef.current = null;
    }
    setHoveredId(null);
    setCursor("grab");
  }

  function handleClick(e: MapLayerMouseEvent) {
    const feat = e.features?.[0];
    if (!feat) {
      handleSelectById(null);
      return;
    }
    handleSelectById(Number(feat.properties?.id));
  }

  const totalPoles = disparityRows.reduce((s, r) => s + r.totalPoles, 0);
  const totalNormal = disparityRows.reduce((s, r) => s + r.normalPoles, 0);
  const avgLit =
    totalPoles > 0 ? Math.round((totalNormal / totalPoles) * 1000) / 10 : 100;

  const sortedByLowestLit = [...disparityRows].sort(
    (a, b) => a.litPercentage - b.litPercentage
  );
  const activeRow = disparityRows.find(
    (r) => r.kecamatanId === (selectedId ?? hoveredId)
  );
  const selectedRow = disparityRows.find((r) => r.kecamatanId === selectedId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-0.015em] text-[#111827]">
          Laporan Kecamatan
        </h1>
        <ReportExportClient summary={summary} />
      </div>

      {/* 1 Strip Metrik Ringkas (4 Angka Utama) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#111827]/8 rounded-xl border border-[#111827]/8 bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
        <div className="p-5">
          <div className="text-xs text-[#6b7487]">Total tiang</div>
          <div className="mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#111827]">
            {totalPoles.toLocaleString("id-ID")}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#6b7487]">Lampu menyala</div>
          <div className="mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#16a34a]">
            {avgLit}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#6b7487]">Kepatuhan SLA ≤ 48j</div>
          <div className="mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#111827]">
            {summary.slaCompliancePercent}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#6b7487]">Rata-rata perbaikan</div>
          <div className="mt-2 font-mono text-[28px] leading-none font-medium tracking-[-0.02em] tabular-nums text-[#111827]">
            {summary.avgMttrHours} jam
          </div>
        </div>
      </div>

      {/* Peta Choropleth Prioritas + Tabel Ringkas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Peta prioritas 20 kecamatan</CardTitle>
            {activeRow ? (
              <span className="inline-flex items-center gap-2 text-xs text-[#4b5565]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: getSeverityColor(activeRow.litPercentage),
                  }}
                />
                <span className="font-medium text-[#111827]">
                  {activeRow.name}
                </span>
                <span className="font-mono tabular-nums">
                  {activeRow.litPercentage}%
                </span>
              </span>
            ) : (
              <div className="flex items-center gap-3 text-xs text-[#6b7487]">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#cbd5e1]" />≥90%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#64748b]" />75–89%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#f59e0b]" />70–74%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#dc2626]" />
                  &lt;70% menyala
                </span>
              </div>
            )}
          </CardHeader>
          <CardContent>
            <div className="h-[440px] w-full overflow-hidden rounded-lg border border-[#111827]/8">
              <MapGL
                ref={mapRef}
                initialViewState={{
                  longitude: BANDAR_LAMPUNG_CENTER.lng,
                  latitude: BANDAR_LAMPUNG_CENTER.lat,
                  zoom: 11.7,
                  pitch: 22,
                }}
                mapStyle={CARTO_POSITRON_STYLE}
                cursor={cursor}
                interactiveLayerIds={["kec-fill-color"]}
                onMouseMove={handleMouseMove}
                onMouseLeave={handleMouseLeave}
                onClick={handleClick}
              >
                <NavigationControl position="top-right" />
                {choroplethGeoJson && (
                  <Source
                    id="kec-choropleth"
                    type="geojson"
                    data={choroplethGeoJson}
                    promoteId="id"
                  >
                    <Layer
                      id="kec-shadow"
                      type="line"
                      paint={{
                        "line-color": "#07080d",
                        "line-width": 8,
                        "line-blur": 6,
                        "line-opacity": [
                          "case",
                          ["boolean", ["feature-state", "selected"], false],
                          0.32,
                          ["boolean", ["feature-state", "hover"], false],
                          0.2,
                          0,
                        ],
                        "line-opacity-transition": { duration: 220, delay: 0 },
                      }}
                    />
                    <Layer
                      id="kec-fill-color"
                      type="fill"
                      paint={{
                        "fill-color": [
                          "step",
                          ["get", "litPercentage"],
                          "#dc2626",
                          70,
                          "#f59e0b",
                          75,
                          "#64748b",
                          90,
                          "#cbd5e1",
                        ],
                        "fill-opacity": [
                          "case",
                          ["boolean", ["feature-state", "selected"], false],
                          0.36,
                          ["boolean", ["feature-state", "hover"], false],
                          0.28,
                          0.2,
                        ],
                      }}
                    />
                    <Layer
                      id="kec-extrusion"
                      type="fill-extrusion"
                      paint={{
                        "fill-extrusion-color": [
                          "step",
                          ["get", "litPercentage"],
                          "#dc2626",
                          70,
                          "#f59e0b",
                          75,
                          "#64748b",
                          90,
                          "#cbd5e1",
                        ],
                        "fill-extrusion-height": [
                          "case",
                          ["boolean", ["feature-state", "selected"], false],
                          620,
                          ["boolean", ["feature-state", "hover"], false],
                          340,
                          0,
                        ],
                        "fill-extrusion-base": 0,
                        "fill-extrusion-opacity": 0.45,
                        "fill-extrusion-vertical-gradient": true,
                        "fill-extrusion-height-transition": {
                          duration: 240,
                          delay: 0,
                        },
                      }}
                    />
                    <Layer
                      id="kec-outline"
                      type="line"
                      paint={{
                        "line-color": [
                          "case",
                          ["boolean", ["feature-state", "selected"], false],
                          "#111827",
                          ["boolean", ["feature-state", "hover"], false],
                          "#111827",
                          "#4b5565",
                        ],
                        "line-width": [
                          "case",
                          ["boolean", ["feature-state", "selected"], false],
                          2,
                          ["boolean", ["feature-state", "hover"], false],
                          1.5,
                          1,
                        ],
                        "line-opacity": [
                          "case",
                          ["boolean", ["feature-state", "selected"], false],
                          0.9,
                          ["boolean", ["feature-state", "hover"], false],
                          0.75,
                          0.35,
                        ],
                        "line-width-transition": { duration: 180, delay: 0 },
                      }}
                    />
                  </Source>
                )}

                {selectedRow && selectedCenter && (
                  <Popup
                    longitude={selectedCenter[0]}
                    latitude={selectedCenter[1]}
                    anchor="bottom"
                    offset={24}
                    closeButton={false}
                    closeOnClick={false}
                    maxWidth="260px"
                  >
                    <div className="w-56 bg-white p-4 text-[#111827]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-[#111827]">
                          Kec. {selectedRow.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectById(null)}
                          aria-label="Tutup info kecamatan"
                          className="flex h-6 w-6 items-center justify-center rounded-md text-[#6b7487] hover:bg-[#eceff4] hover:text-[#111827] transition-colors duration-150 cursor-pointer"
                        >
                          <X className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>

                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="font-mono text-xl font-medium tabular-nums text-[#111827]">
                          {selectedRow.litPercentage}%
                        </span>
                        <span className="text-xs text-[#6b7487]">normal</span>
                      </div>

                      <div className="mt-3 space-y-1 border-t border-[#111827]/8 pt-3 text-xs">
                        <div className="flex justify-between">
                          <span className="text-[#6b7487]">Total tiang</span>
                          <span className="font-mono tabular-nums text-[#111827]">
                            {selectedRow.totalPoles.toLocaleString("id-ID")}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6b7487]">Bermasalah</span>
                          <span className="font-mono tabular-nums text-[#dc2626]">
                            {(
                              selectedRow.totalPoles - selectedRow.normalPoles
                            ).toLocaleString("id-ID")}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Popup>
                )}
              </MapGL>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kondisi per kecamatan</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[440px] overflow-y-auto px-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#111827]/8 text-[#6b7487]">
                  <th className="pb-2 pl-2 font-normal">Kecamatan</th>
                  <th className="pb-2 font-normal text-right">Rusak</th>
                  <th className="pb-2 pr-2 font-normal text-right">Normal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#111827]/6">
                {sortedByLowestLit.map((row) => {
                  const isActive =
                    selectedId === row.kecamatanId ||
                    hoveredId === row.kecamatanId;
                  const problemCount = row.totalPoles - row.normalPoles;
                  const dotColor = getSeverityColor(row.litPercentage);
                  return (
                    <tr
                      key={row.kecamatanId}
                      onMouseEnter={() => {
                        setHoveredId(row.kecamatanId);
                        setKecState(row.kecamatanId, { hover: true });
                      }}
                      onMouseLeave={() => {
                        setHoveredId(null);
                        setKecState(row.kecamatanId, { hover: false });
                      }}
                      onClick={() => handleSelectById(row.kecamatanId)}
                      className={`h-9 cursor-pointer transition-colors duration-150 ${
                        isActive ? "bg-[#eceff4]" : "hover:bg-[#f5f7fa]"
                      }`}
                    >
                      <td className="py-2 pl-2 pr-2">
                        <span className="inline-flex items-center gap-2 text-[#111827]">
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: dotColor }}
                          />
                          <span className="truncate max-w-[140px]">
                            {row.name}
                          </span>
                        </span>
                      </td>
                      <td
                        className={`py-2 text-right font-mono tabular-nums ${
                          problemCount > 0 ? "text-[#dc2626]" : "text-[#6b7487]"
                        }`}
                      >
                        {problemCount}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono tabular-nums text-[#111827]">
                        {row.litPercentage}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
