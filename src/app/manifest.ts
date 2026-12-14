import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Smart Lighting BDL - Teknisi Lapangan",
    short_name: "PJU Teknisi",
    description:
      "Aplikasi lapangan PWA Offline-First Regu Teknisi PJU Dinas Perhubungan Kota Bandar Lampung.",
    start_url: "/teknisi",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    icons: [
      {
        src: "/icon-192.svg",
        sizes: "192x192",
        type: "image/svg+xml",
      },
      {
        src: "/icon-512.svg",
        sizes: "512x512",
        type: "image/svg+xml",
      },
    ],
  };
}
