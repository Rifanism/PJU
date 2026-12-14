"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  Wrench,
} from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  StatusDot,
} from "@/components/ui/primitives";
import {
  HAZARD_META,
  type HazardCategory,
  type TicketStatus,
} from "@/lib/constants";

export interface TechnicianTaskItem {
  id: number;
  ticketCode: string;
  poleCode: string | null;
  roadName: string | null;
  kecamatanName: string | null;
  lng: number;
  lat: number;
  hazardCategory: string;
  isEmergency: boolean;
  priorityScore: number;
  status: string;
  slaRemainingLabel: string;
  slaIsWarning: boolean;
  slaIsBreached: boolean;
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function TechnicianTaskListClient({
  tasks,
  teamName,
}: {
  tasks: TechnicianTaskItem[];
  teamName: string;
}) {
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        () => {}
      );
    }
  }, []);

  const sortedTasks = useMemo(() => {
    return [...tasks]
      .map((t) => ({
        ...t,
        distanceMeters: coords
          ? Math.round(haversineMeters(coords.lat, coords.lng, t.lat, t.lng))
          : null,
      }))
      .sort((a, b) => {
        if (a.status === "IN_PROGRESS" && b.status !== "IN_PROGRESS") return -1;
        if (b.status === "IN_PROGRESS" && a.status !== "IN_PROGRESS") return 1;
        if (b.priorityScore !== a.priorityScore) {
          return b.priorityScore - a.priorityScore;
        }
        if (a.distanceMeters !== null && b.distanceMeters !== null) {
          return a.distanceMeters - b.distanceMeters;
        }
        return 0;
      });
  }, [tasks, coords]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-medium tracking-[-0.015em] text-[#111827]">
            Daftar tugas
          </h1>
          <p className="mt-1 text-xs text-[#6b7487]">
            {teamName} ·{" "}
            <span className="font-mono tabular-nums">{sortedTasks.length}</span>{" "}
            tiket aktif
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-lg border border-[#111827]/8 bg-white px-3 py-2 text-xs text-[#4b5565]">
          <LocateFixed
            className={`h-4 w-4 shrink-0 ${
              coords ? "text-[#16a34a]" : "text-[#6b7487]"
            }`}
            strokeWidth={1.5}
          />
          <span>{coords ? "GPS aktif" : "Mencari GPS"}</span>
        </div>
      </div>

      {sortedTasks.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-[#6b7487]">
            Belum ada tugas aktif untuk regu Anda
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {sortedTasks.map((task) => {
            const hazard =
              HAZARD_META[task.hazardCategory as HazardCategory] ??
              HAZARD_META.LAMP_OUT;
            const isInProgress = task.status === "IN_PROGRESS";
            const gmapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${task.lat},${task.lng}`;

            return (
              <Card
                key={task.id}
                className={
                  isInProgress ? "border-l-2 border-l-[#f59e0b]" : undefined
                }
              >
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-medium tabular-nums text-[#111827]">
                          {task.ticketCode}
                        </span>
                        <span className="text-[#6b7487]">·</span>
                        <StatusDot status={task.status as TicketStatus} />
                      </div>
                      <p className="text-sm font-medium text-[#111827]">
                        {hazard.label}
                        {task.isEmergency && (
                          <span className="ml-2 text-xs font-medium text-[#dc2626]">
                            · Darurat
                          </span>
                        )}
                      </p>
                    </div>

                    {task.distanceMeters !== null && (
                      <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-[#4b5565]">
                        {task.distanceMeters >= 1000
                          ? `${(task.distanceMeters / 1000).toFixed(1)} km`
                          : `${task.distanceMeters} m`}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 text-xs text-[#4b5565]">
                    <div className="flex items-center gap-2">
                      <MapPin
                        className="h-4 w-4 shrink-0 text-[#6b7487]"
                        strokeWidth={1.5}
                      />
                      <span>
                        {task.poleCode ? (
                          <span className="font-mono text-[#111827]">
                            {task.poleCode} ·{" "}
                          </span>
                        ) : null}
                        {task.roadName ?? "Jalan kota"} · Kec.{" "}
                        {task.kecamatanName ?? "-"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Clock
                        className="h-4 w-4 shrink-0 text-[#6b7487]"
                        strokeWidth={1.5}
                      />
                      <span
                        className={`font-mono tabular-nums ${
                          task.slaIsBreached
                            ? "text-[#dc2626]"
                            : task.slaIsWarning
                              ? "text-[#d97706]"
                              : "text-[#6b7487]"
                        }`}
                      >
                        Sisa SLA {task.slaRemainingLabel}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <a
                      href={gmapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#111827]/12 bg-white px-4 text-sm font-medium text-[#111827] hover:bg-[#eceff4] transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    >
                      <Navigation
                        className="h-4 w-4 shrink-0 text-[#4b5565]"
                        strokeWidth={1.5}
                      />
                      Buka peta
                    </a>
                    <Link
                      href={`/teknisi/tugas/${task.id}`}
                      className="block"
                    >
                      <Button variant="primary" size="lg" className="w-full">
                        <Wrench
                          className="h-4 w-4 shrink-0"
                          strokeWidth={1.5}
                        />
                        {isInProgress ? "Lanjutkan" : "Kerjakan"}
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
