"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Inbox,
  Lightbulb,
  LogOut,
  MapPin,
  QrCode,
  Wrench,
} from "lucide-react";
import { signOut } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/lib/constants";

interface DashboardShellProps {
  userName: string;
  userRole: UserRole;
  subRole?: string | null;
  children: React.ReactNode;
}

export function DashboardShell({
  userName,
  userRole,
  subRole,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const navItems = [
    { href: "/admin", label: "Ringkasan", icon: Activity },
    { href: "/admin/disposisi", label: "Tiket & Regu", icon: Inbox },
    { href: "/admin/aset", label: "Data Tiang", icon: QrCode },
    { href: "/admin/laporan", label: "Laporan", icon: BarChart3 },
  ];

  async function handleLogout() {
    await signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#f5f7fa] text-[#111827] lg:flex">
      {/* Desktop Fixed Sidebar (256px Ink) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between bg-[#07080d] text-[#eef0f5] border-r border-white/8">
        <div>
          <div className="flex h-16 items-center gap-3 px-4 border-b border-white/8">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f59e0b] text-[#111827]">
              <Lightbulb className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-[#eef0f5]">
                Smart Lighting BDL
              </div>
              <div className="truncate text-xs text-[#7a8296]">
                Dishub Bandar Lampung
              </div>
            </div>
          </div>

          <div className="px-3 pt-6">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/admin"
                    ? pathname === item.href
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-normal transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
                      active
                        ? "bg-[#1a1e28] text-[#eef0f5] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#a3a9b8] hover:bg-[#11141c] hover:text-[#eef0f5]"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        active ? "text-[#f59e0b]" : "text-[#7a8296]"
                      )}
                      strokeWidth={1.5}
                    />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="my-4 border-t border-white/8" />
            <Link
              href="/"
              className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-[#a3a9b8] hover:bg-[#11141c] hover:text-[#eef0f5] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
            >
              <MapPin className="h-4 w-4 shrink-0 text-[#7a8296]" strokeWidth={1.5} />
              <span>Peta Publik</span>
            </Link>
          </div>
        </div>

        <div className="border-t border-white/8 p-4 space-y-3">
          <div className="px-1">
            <div className="truncate text-sm font-medium text-[#eef0f5]">
              {userName}
            </div>
            <div className="truncate text-xs text-[#7a8296]">
              {subRole === "ADMIN_OPERATIONAL" ? "Admin Dishub" : subRole ?? userRole}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-xs text-[#a3a9b8] hover:bg-[#1a1e28] hover:text-[#eef0f5] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0 text-[#7a8296]" strokeWidth={1.5} />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#07080d] text-[#eef0f5] lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f59e0b] text-[#111827]">
              <Lightbulb className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <span className="text-sm font-medium">Smart Lighting BDL</span>
          </Link>
          <button
            onClick={handleLogout}
            className="inline-flex h-8 items-center gap-2 rounded-lg bg-[#1a1e28] px-3 text-xs text-[#a3a9b8] hover:text-[#eef0f5] transition-colors duration-150 cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            Keluar
          </button>
        </div>
        <div className="flex gap-1 overflow-x-auto border-t border-white/8 px-4 py-2">
          {navItems.map((item) => {
            const active =
              item.href === "/admin"
                ? pathname === item.href
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "shrink-0 rounded-md px-3 py-1 text-xs transition-colors duration-150",
                  active ? "bg-[#1a1e28] text-[#eef0f5]" : "text-[#a3a9b8]"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <div className="mx-auto max-w-[1440px] p-6 lg:p-8 animate-fade-rise">
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * Compact mobile-first header specifically for Field Technician PWA.
 */
export function TechnicianHeader({ userName }: { userName: string }) {
  const router = useRouter();

  async function handleLogout() {
    await signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-white/8 bg-[#07080d] text-[#eef0f5]">
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
        <Link href="/teknisi" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f59e0b] text-[#111827]">
            <Wrench className="h-4 w-4" strokeWidth={1.5} />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-medium">PJU Teknisi</div>
            <div className="text-xs text-[#7a8296] truncate max-w-[160px]">
              {userName}
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-white/12 px-3 text-xs text-[#a3a9b8] hover:text-[#eef0f5]"
          >
            <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            Peta
          </Link>
          <button
            onClick={handleLogout}
            className="inline-flex h-8 items-center gap-2 rounded-lg bg-[#1a1e28] px-3 text-xs text-[#a3a9b8] hover:text-[#eef0f5] cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            Keluar
          </button>
        </div>
      </div>
    </header>
  );
}
