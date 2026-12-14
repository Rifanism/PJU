"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  LocateFixed,
  Navigation,
  Plus,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { LiveCameraCapture } from "@/components/camera/LiveCameraCapture";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  StatusDot,
  Textarea,
} from "@/components/ui/primitives";
import {
  GEOFENCE_AUDIT_METERS,
  HAZARD_META,
  type HazardCategory,
  type TicketStatus,
} from "@/lib/constants";
import { uploadCompressedPhoto } from "@/lib/media/compress";
import {
  completeTechnicianJob,
  escalateTicketToPln,
  technicianCheckIn,
} from "@/server/actions/tickets";

export interface TaskDetailData {
  id: number;
  ticketCode: string;
  poleCode: string | null;
  roadName: string | null;
  kecamatanName: string | null;
  lng: number;
  lat: number;
  hazardCategory: string;
  status: string;
  beforePhotoKey: string;
  description: string | null;
}

export interface SparePartOption {
  id: number;
  sku: string;
  name: string;
  unit: string;
  stockQty: number;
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
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export function TechnicianTaskDetailClient({
  task,
  spareParts,
}: {
  task: TaskDetailData;
  spareParts: SparePartOption[];
}) {
  const router = useRouter();
  const [techCoords, setTechCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [distanceM, setDistanceM] = useState<number | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  const [afterBlob, setAfterBlob] = useState<Blob | null>(null);
  const [afterPreview, setAfterPreview] = useState<string | null>(null);
  const [usages, setUsages] = useState<
    Array<{ sparePartId: number; qtyUsed: number }>
  >([{ sparePartId: 0, qtyUsed: 1 }]);
  const [completionNote, setCompletionNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [showPlnForm, setShowPlnForm] = useState(false);
  const [plnNotes, setPlnNotes] = useState("");
  const [escalatingPln, setEscalatingPln] = useState(false);

  function refreshGps() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setTechCoords({ lat, lng });
        setDistanceM(haversineMeters(lat, lng, task.lat, task.lng));
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  useEffect(() => {
    refreshGps();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isWithinAuditRadius =
    distanceM !== null && distanceM <= GEOFENCE_AUDIT_METERS;
  const isCheckedIn = task.status === "IN_PROGRESS";

  async function handleCheckIn() {
    setCheckingIn(true);
    try {
      const lng = techCoords?.lng ?? task.lng;
      const lat = techCoords?.lat ?? task.lat;
      const res = await technicianCheckIn({
        ticketId: task.id,
        lng,
        lat,
      });
      toast.success(`Mulai perbaikan tercatat (jarak ${res.distanceMeters} m)`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mencatat lokasi");
    } finally {
      setCheckingIn(false);
    }
  }

  async function handleCompleteJob(e: React.FormEvent) {
    e.preventDefault();
    if (!afterBlob) {
      toast.error("Ambil atau pilih foto lampu menyala setelah perbaikan");
      return;
    }

    const cleanUsages = usages.filter((u) => u.sparePartId > 0 && u.qtyUsed > 0);
    setSubmitting(true);

    try {
      const afterPhotoKey = await uploadCompressedPhoto(afterBlob, "after");
      await completeTechnicianJob({
        ticketId: task.id,
        afterPhotoKey,
        usages: cleanUsages,
        note: completionNote,
        checkInCoords: techCoords ?? undefined,
      });
      toast.success("Pekerjaan selesai dan tiket ditutup");
      router.push("/teknisi");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyelesaikan pekerjaan"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitEscalatePln(e: React.FormEvent) {
    e.preventDefault();
    const notes = plnNotes.trim();
    if (notes.length < 5) {
      toast.error("Isi keterangan gangguan jaringan PLN minimal 5 karakter");
      return;
    }
    setEscalatingPln(true);
    try {
      await escalateTicketToPln({ ticketId: task.id, plnNotes: notes });
      toast.success("Tiket dieskalasi ke PLN");
      router.push("/teknisi");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal eskalasi ke PLN"
      );
    } finally {
      setEscalatingPln(false);
    }
  }

  const hazard =
    HAZARD_META[task.hazardCategory as HazardCategory] ?? HAZARD_META.LAMP_OUT;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          href="/teknisi"
          className="inline-flex items-center gap-2 text-sm text-[#4b5565] hover:text-[#111827] transition-colors duration-150"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          Daftar tugas
        </Link>
        <StatusDot status={task.status as TicketStatus} short={false} />
      </div>

      {/* Strip Progres 3 Tahap Lapangan */}
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#111827]/8 bg-white p-4 text-xs shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
        <div className="flex items-center gap-2 text-[#111827] font-medium">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#16a34a]" />
          <span>1. Cek lokasi</span>
        </div>
        <div
          className={`flex items-center gap-2 ${
            isCheckedIn
              ? "text-[#111827] font-medium"
              : "text-[#6b7487]"
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              isCheckedIn ? "bg-[#f59e0b]" : "bg-[#cbd5e1]"
            }`}
          />
          <span>2. Perbaiki</span>
        </div>
        <div
          className={`flex items-center gap-2 ${
            afterBlob ? "text-[#111827] font-medium" : "text-[#6b7487]"
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              afterBlob ? "bg-[#16a34a]" : "bg-[#cbd5e1]"
            }`}
          />
          <span>3. Foto akhir</span>
        </div>
      </div>

      {/* Ringkasan Lokasi & Foto Awal */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-medium tabular-nums text-[#111827]">
              {task.ticketCode}
            </span>
            <span className="font-mono text-[#6b7487]">
              {task.poleCode ?? "Titik GPS"}
            </span>
          </div>
          <p className="pt-2 text-base font-medium text-[#111827]">
            {hazard.label}
          </p>
          <p className="text-xs text-[#6b7487]">
            {task.roadName ?? "Jalan kota"} · Kec. {task.kecamatanName ?? "-"}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <img
            src={`/api/files/${task.beforePhotoKey}`}
            alt="Foto laporan awal"
            className="h-48 w-full rounded-lg border border-[#111827]/8 object-cover"
          />
          {task.description && (
            <p className="rounded-lg bg-[#f5f7fa] p-3 text-xs text-[#4b5565]">
              {task.description}
            </p>
          )}
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${task.lat},${task.lng}`}
            target="_blank"
            rel="noreferrer"
            className="block"
          >
            <Button type="button" variant="outline" size="lg" className="w-full">
              <Navigation className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              Navigasi ke lokasi
            </Button>
          </a>
        </CardContent>
      </Card>

      {/* Tahap 1: Pencatatan Lokasi Kerja */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle>Mulai pengerjaan</CardTitle>
            <button
              type="button"
              onClick={refreshGps}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#4b5565] hover:text-[#111827] transition-colors duration-150 cursor-pointer"
            >
              <LocateFixed
                className="h-4 w-4 shrink-0 text-[#6b7487]"
                strokeWidth={1.5}
              />
              Perbarui GPS
            </button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between rounded-lg bg-[#f5f7fa] p-3 text-xs">
            <span className="text-[#4b5565]">Jarak dari titik tiang</span>
            <span
              className={`font-mono font-medium tabular-nums ${
                distanceM === null
                  ? "text-[#6b7487]"
                  : isWithinAuditRadius
                    ? "text-[#16a34a]"
                    : "text-[#d97706]"
              }`}
            >
              {distanceM === null
                ? "Menunggu GPS"
                : `${distanceM} m (${isWithinAuditRadius ? "sesuai titik" : "deviasi > 60 m"})`}
            </span>
          </div>

          {isCheckedIn ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#16a34a]/20 bg-white p-3 text-xs font-medium text-[#16a34a]">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              Sedang dalam pengerjaan
            </div>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="lg"
              className="w-full"
              disabled={checkingIn}
              onClick={handleCheckIn}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              {checkingIn ? "Menyimpan" : "Mulai perbaikan"}
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Tahap 2 & 3: Foto Sesudah & Komponen */}
      <form onSubmit={handleCompleteJob} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Foto hasil perbaikan</CardTitle>
          </CardHeader>
          <CardContent>
            <LiveCameraCapture
              label="Foto lampu setelah diperbaiki"
              onCaptured={(blob, url) => {
                setAfterBlob(blob);
                setAfterPreview(url);
              }}
              capturedPreview={afterPreview}
              capturedSizeKb={
                afterBlob ? Math.max(1, Math.round(afterBlob.size / 1024)) : null
              }
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Komponen terpakai (opsional)</CardTitle>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                setUsages((prev) => [...prev, { sparePartId: 0, qtyUsed: 1 }])
              }
            >
              <Plus className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              Tambah
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {usages.map((u, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Select
                  value={u.sparePartId}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setUsages((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, sparePartId: val } : row
                      )
                    );
                  }}
                  className="flex-1 text-xs"
                >
                  <option value={0}>Tidak memakai komponen</option>
                  {spareParts.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name} ({sp.unit})
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min={0}
                  value={u.qtyUsed}
                  onChange={(e) => {
                    const qty = Number(e.target.value);
                    setUsages((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, qtyUsed: qty } : row
                      )
                    );
                  }}
                  className="w-20 text-xs font-mono tabular-nums"
                />
                {usages.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setUsages((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2
                      className="h-4 w-4 shrink-0 text-[#6b7487]"
                      strokeWidth={1.5}
                    />
                  </Button>
                )}
              </div>
            ))}

            <Textarea
              value={completionNote}
              onChange={(e) => setCompletionNote(e.target.value)}
              placeholder="Catatan perbaikan di lapangan"
            />

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                type="submit"
                variant="secondary"
                size="lg"
                className="flex-1"
                disabled={submitting}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                {submitting ? "Menyimpan" : "Selesaikan pekerjaan"}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => setShowPlnForm((v) => !v)}
              >
                <Zap className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                Eskalasi PLN
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Form Inline Eskalasi PLN (menggantikan window.prompt) */}
      {showPlnForm && (
        <Card>
          <CardHeader>
            <CardTitle>Laporkan gangguan jaringan ke PLN</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitEscalatePln} className="space-y-3">
              <Input
                autoFocus
                value={plnNotes}
                onChange={(e) => setPlnNotes(e.target.value)}
                placeholder="Contoh: gardu KWh padam atau kabel utama jaringan PLN putus"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setShowPlnForm(false);
                    setPlnNotes("");
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={escalatingPln}
                >
                  {escalatingPln ? "Mengirim" : "Kirim ke PLN"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
