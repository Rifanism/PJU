"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useCallback, useEffect } from "react";
import { Lightbulb, Search } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";

const PjuPublicMap = dynamic(() => import("@/components/map/PjuPublicMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#eceff4] text-sm text-[#4b5565]">
      Memuat peta Bandar Lampung
    </div>
  ),
});

export function PublicPortalClient() {
  const router = useRouter();
  const [ticketQuery, setTicketQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [recentTicketCode, setRecentTicketCode] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem("bdl_my_tickets") ?? "[]"
      ) as string[];
      if (stored[0]) setRecentTicketCode(stored[0]);
    } catch {
      // Ignore storage errors
    }
  }, []);
  const [stats, setStats] = useState({
    total: 25000,
    normal: 18000,
    pending: 3500,
    verified: 1500,
    inProgress: 1250,
    escalatedPln: 750,
  });

  const handleStatsLoaded = useCallback(
    (next: {
      total: number;
      normal: number;
      pending: number;
      verified: number;
      inProgress: number;
      escalatedPln: number;
    }) => {
      setStats(next);
    },
    []
  );

  function handleSearchTicket(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = ticketQuery.trim().toUpperCase();
    if (!cleaned) return;
    if (cleaned.startsWith("BDL-")) {
      router.push(`/lapor?pole=${encodeURIComponent(cleaned)}`);
      return;
    }
    router.push(`/lacak/${encodeURIComponent(cleaned)}`);
  }

  const filterItems = [
    { key: "ALL", label: "Semua", count: stats.total, dotColor: "#111827" },
    { key: "NORMAL", label: "Normal", count: stats.normal, dotColor: "#16a34a" },
    {
      key: "REPORTED",
      label: "Dilaporkan",
      count: stats.pending + stats.verified,
      dotColor: "#dc2626",
    },
    {
      key: "IN_PROGRESS",
      label: "Perbaikan",
      count: stats.inProgress,
      dotColor: "#eab308",
    },
    {
      key: "ESCALATED_PLN",
      label: "PLN",
      count: stats.escalatedPln,
      dotColor: "#f97316",
    },
  ];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#eceff4]">
      <PjuPublicMap
        statusFilter={statusFilter}
        onStatsLoaded={handleStatsLoaded}
        heightClass="h-full w-full"
        controlsPosition="bottom-right"
      />

      {/* Floating Top Bar */}
      <header className="pointer-events-none absolute top-4 left-4 right-4 z-20 mx-auto max-w-[1440px]">
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#111827]/10 bg-white/95 px-4 py-2 shadow-[0_8px_24px_rgba(17,24,39,0.08)] backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#f59e0b] text-[#111827]">
              <Lightbulb className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <span className="text-sm font-medium tracking-tight text-[#111827]">
              Smart Lighting Bandar Lampung
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleSearchTicket} className="flex items-center gap-1.5">
              <div className="relative">
                <Search
                  className="absolute left-2.5 top-2.5 h-4 w-4 text-[#6b7487]"
                  strokeWidth={1.5}
                />
                <Input
                  value={ticketQuery}
                  onChange={(e) => setTicketQuery(e.target.value)}
                  placeholder="Cari TKT / BDL"
                  className="h-9 w-36 sm:w-44 pl-8 text-xs font-mono"
                />
              </div>
              <Button type="submit" variant="outline" size="md">
                Cari
              </Button>
            </form>

            {recentTicketCode && (
              <Link
                href={`/lacak/${encodeURIComponent(recentTicketCode)}`}
                className="rounded-lg border border-[#111827]/12 bg-[#f5f7fa] px-2.5 py-1.5 font-mono text-xs font-medium text-[#111827] hover:bg-[#eceff4] transition-colors"
              >
                Tiket saya
              </Link>
            )}

            <Link
              href="/login"
              className="px-2.5 py-1.5 text-xs font-medium text-[#4b5565] hover:text-[#111827] transition-colors"
            >
              Masuk
            </Link>

            <Link href="/lapor">
              <Button variant="secondary" size="md">
                Lapor kerusakan
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Floating Status Dock */}
      <div className="pointer-events-none absolute bottom-4 left-4 right-14 sm:right-auto z-20">
        <div className="pointer-events-auto inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[#111827]/10 bg-white/95 p-1 shadow-[0_8px_24px_rgba(17,24,39,0.08)] backdrop-blur-sm">
          {filterItems.map((item) => {
            const active = statusFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors duration-150 cursor-pointer ${
                  active
                    ? "bg-[#111827] text-white font-medium"
                    : "text-[#4b5565] hover:bg-[#eceff4] hover:text-[#111827]"
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      active && item.key === "ALL" ? "#f59e0b" : item.dotColor,
                  }}
                />
                <span>{item.label}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? "text-white/75" : "text-[#6b7487]"
                  }`}
                >
                  {item.count.toLocaleString("id-ID")}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
