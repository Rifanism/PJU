"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

const PjuPublicMap = dynamic(() => import("@/components/map/PjuPublicMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[360px] items-center justify-center rounded-lg border border-[#111827]/8 bg-[#0b0d14] text-sm text-[#7a8296]">
      Memuat peta malam
    </div>
  ),
});

export function AdminCommandMap() {
  const [heatmapMode, setHeatmapMode] = useState(true);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-medium text-[#111827]">
            Sebaran gangguan malam
          </h2>
          <span className="hidden sm:inline-flex items-center gap-2 text-xs text-[#6b7487]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b]" />
            Titik aktif &amp; klaster panas
          </span>
        </div>

        <div className="flex rounded-lg border border-[#111827]/10 bg-[#f5f7fa] p-1 text-xs">
          <button
            type="button"
            onClick={() => setHeatmapMode(true)}
            className={`h-7 rounded-md px-3 transition-colors duration-150 cursor-pointer ${
              heatmapMode
                ? "bg-white text-[#111827] font-medium shadow-[0_1px_2px_rgba(17,24,39,0.06)]"
                : "text-[#6b7487] hover:text-[#111827]"
            }`}
          >
            Heatmap
          </button>
          <button
            type="button"
            onClick={() => setHeatmapMode(false)}
            className={`h-7 rounded-md px-3 transition-colors duration-150 cursor-pointer ${
              !heatmapMode
                ? "bg-white text-[#111827] font-medium shadow-[0_1px_2px_rgba(17,24,39,0.06)]"
                : "text-[#6b7487] hover:text-[#111827]"
            }`}
          >
            Titik
          </button>
        </div>
      </div>

      <PjuPublicMap
        heatmapMode={heatmapMode}
        nightMode={true}
        heightClass="h-[360px] rounded-lg border border-[#111827]/12"
        controlsPosition="top-right"
      />
    </div>
  );
}
