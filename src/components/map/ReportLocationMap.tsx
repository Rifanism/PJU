"use client";

import { useEffect, useRef, useState } from "react";
import MapGL, {
  Layer,
  Marker,
  NavigationControl,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { LocateFixed } from "lucide-react";
import { BANDAR_LAMPUNG_CENTER, KECAMATAN_COLORS } from "@/lib/constants";

interface ReportLocationMapProps {
  lng: number;
  lat: number;
  lockedByQr?: boolean;
  onChangeCoords: (lng: number, lat: number) => void;
  onRequestGps: () => void;
}

const CARTO_POSITRON_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

const KECAMATAN_COLOR_MATCH = [
  "match",
  ["get", "shortCode"],
  ...Object.entries(KECAMATAN_COLORS).flat(),
  "#64748b",
];

export default function ReportLocationMap({
  lng,
  lat,
  lockedByQr = false,
  onChangeCoords,
  onRequestGps,
}: ReportLocationMapProps) {
  const mapRef = useRef<MapRef | null>(null);
  const [kecGeoJson, setKecGeoJson] =
    useState<GeoJSON.FeatureCollection | null>(null);

  useEffect(() => {
    fetch("/api/kecamatans/geojson")
      .then((r) => r.json())
      .then((fc: GeoJSON.FeatureCollection) => setKecGeoJson(fc))
      .catch(() => {});
  }, []);

  useEffect(() => {
    mapRef.current?.flyTo({
      center: [lng, lat],
      zoom: Math.max(mapRef.current.getZoom(), 15),
      duration: 650,
    });
  }, [lng, lat]);

  function handleMapClick(e: MapLayerMouseEvent) {
    if (lockedByQr) return;
    onChangeCoords(
      Number(e.lngLat.lng.toFixed(6)),
      Number(e.lngLat.lat.toFixed(6))
    );
  }

  return (
    <div className="relative h-[240px] lg:h-[540px] w-full overflow-hidden rounded-xl border border-[#111827]/10 bg-[#eceff4]">
      <MapGL
        ref={mapRef}
        initialViewState={{
          longitude: lng || BANDAR_LAMPUNG_CENTER.lng,
          latitude: lat || BANDAR_LAMPUNG_CENTER.lat,
          zoom: 14,
        }}
        mapStyle={CARTO_POSITRON_STYLE}
        cursor={lockedByQr ? "default" : "crosshair"}
        onClick={handleMapClick}
      >
        <NavigationControl position="top-right" />

        {kecGeoJson && (
          <Source id="report-kecs" type="geojson" data={kecGeoJson}>
            <Layer
              id="report-kec-fill"
              type="fill"
              paint={{
                "fill-color": KECAMATAN_COLOR_MATCH as never,
                "fill-opacity": 0.1,
              }}
            />
            <Layer
              id="report-kec-line"
              type="line"
              paint={{
                "line-color": "#4b5565",
                "line-width": 1,
                "line-opacity": 0.45,
              }}
            />
          </Source>
        )}

        <Marker
          longitude={lng}
          latitude={lat}
          anchor="bottom"
          draggable={!lockedByQr}
          onDragEnd={(e) => {
            onChangeCoords(
              Number(e.lngLat.lng.toFixed(6)),
              Number(e.lngLat.lat.toFixed(6))
            );
          }}
        >
          <div className="flex flex-col items-center">
            <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#111827] bg-[#f59e0b] shadow-[0_4px_12px_rgba(7,8,13,0.28)]">
              <div className="h-2 w-2 rounded-full bg-[#111827]" />
            </div>
            <div className="h-2.5 w-0.5 bg-[#111827]" />
          </div>
        </Marker>
      </MapGL>

      {/* Koordinat Aktif & Petunjuk Pin */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <div className="pointer-events-auto rounded-lg border border-[#111827]/10 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-[0_4px_12px_rgba(17,24,39,0.08)] backdrop-blur-sm">
          <div className="font-mono tabular-nums text-[#111827]">
            {lat.toFixed(6)}, {lng.toFixed(6)}
          </div>
          <div className="text-[#6b7487]">
            {lockedByQr
              ? "Terkunci via QR tiang"
              : "Klik peta atau geser pin untuk menyesuaikan"}
          </div>
        </div>

        {!lockedByQr && (
          <button
            type="button"
            onClick={onRequestGps}
            className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#111827]/10 bg-white/95 px-2.5 text-xs font-medium text-[#111827] shadow-[0_4px_12px_rgba(17,24,39,0.08)] hover:bg-[#eceff4] transition-colors cursor-pointer"
          >
            <LocateFixed className="h-3.5 w-3.5 text-[#4b5565]" strokeWidth={1.5} />
            GPS
          </button>
        )}
      </div>
    </div>
  );
}
