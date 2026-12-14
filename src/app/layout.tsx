import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: "Smart Lighting Bandar Lampung | Dishub Kota Bandar Lampung",
  description:
    "Sistem Informasi Geospasial Inventarisasi, Pengaduan Warga, dan Pemeliharaan PJU Kota Bandar Lampung.",
  applicationName: "Smart Lighting BDL",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Smart Lighting BDL",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#07080d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#f5f7fa] text-[#111827] antialiased">
        {children}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
