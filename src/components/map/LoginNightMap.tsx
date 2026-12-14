"use client";

import { useEffect, useState } from "react";
import MapGL, { Layer, Source } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import { BANDAR_LAMPUNG_CENTER } from "@/lib/constants";

const CARTO_DARK_STYLE =
  "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

export default function LoginNightMap() {
  const [polesGeoJson, setPolesGeoJson] =
    useState<GeoJSON.FeatureCollection | null>(null);
  const [kecGeoJson, setKecGeoJson] =
    useState<GeoJSON.FeatureCollection | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/poles/geojson").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/kecamatans/geojson").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([poles, kecs]) => {
        if (!active) return;
        if (poles) setPolesGeoJson(poles as GeoJSON.FeatureCollection);
        if (kecs) setKecGeoJson(kecs as GeoJSON.FeatureCollection);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#07080d]">
      <MapGL
        initialViewState={{
          longitude: BANDAR_LAMPUNG_CENTER.lng + 0.015,
          latitude: BANDAR_LAMPUNG_CENTER.lat + 0.005,
          zoom: 12.6,
          pitch: 46,
          bearing: -16,
        }}
        mapStyle={CARTO_DARK_STYLE}
        interactive={false}
        attributionControl={false}
      >
        {kecGeoJson && (
          <Source id="login-kecs" type="geojson" data={kecGeoJson}>
            <Layer
              id="login-kec-line"
              type="line"
              paint={{
                "line-color": "#334155",
                "line-width": 1,
                "line-opacity": 0.45,
              }}
            />
          </Source>
        )}

        {polesGeoJson && (
          <Source id="login-poles" type="geojson" data={polesGeoJson}>
            <Layer
              id="login-pole-halo"
              type="circle"
              paint={{
                "circle-color": [
                  "match",
                  ["get", "status"],
                  "NORMAL",
                  "#f59e0b",
                  "PENDING",
                  "#ef4444",
                  "VERIFIED",
                  "#dc2626",
                  "IN_PROGRESS",
                  "#fde047",
                  "ESCALATED_PLN",
                  "#fb923c",
                  "#f59e0b",
                ],
                "circle-radius": 4.2,
                "circle-blur": 1,
                "circle-opacity": 0.24,
              }}
            />
            <Layer
              id="login-pole-core"
              type="circle"
              paint={{
                "circle-color": [
                  "match",
                  ["get", "status"],
                  "NORMAL",
                  "#fbbf24",
                  "PENDING",
                  "#ef4444",
                  "VERIFIED",
                  "#f87171",
                  "IN_PROGRESS",
                  "#fef08a",
                  "ESCALATED_PLN",
                  "#fb923c",
                  "#fbbf24",
                ],
                "circle-radius": 1.5,
                "circle-opacity": 0.85,
              }}
            />
          </Source>
        )}
      </MapGL>

      {/* Scrim gradasi Ink agar kartu login tetap tenang dan kontras */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(90deg, rgba(7,8,13,0.28) 0%, rgba(7,8,13,0.62) 52%, rgba(7,8,13,0.92) 100%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 28% 52%, transparent 25%, rgba(7,8,13,0.72) 100%)",
        }}
      />
    </div>
  );
}
