"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  QrCode,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { LiveCameraCapture } from "@/components/camera/LiveCameraCapture";
import {
  BeaconCode,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
} from "@/components/ui/primitives";
import {
  BANDAR_LAMPUNG_CENTER,
  HAZARD_META,
  type HazardCategory,
} from "@/lib/constants";
import { uploadCompressedPhoto } from "@/lib/media/compress";
import { createCitizenReport, type CreateReportResult } from "@/server/actions/tickets";

const ReportLocationMap = dynamic(
  () => import("@/components/map/ReportLocationMap"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[240px] lg:h-[540px] w-full items-center justify-center rounded-xl border border-[#111827]/10 bg-[#eceff4] text-xs text-[#6b7487]">
        Memuat peta lokasi
      </div>
    ),
  }
);

interface PoleLookupInfo {
  code: string;
  roadName: string;
  roadHierarchy: string;
  kecamatanName: string;
  lng: number;
  lat: number;
}

function LaporFormInner() {
  const searchParams = useSearchParams();
  const initialPole = searchParams.get("pole") ?? "";

  const [poleCodeInput, setPoleCodeInput] = useState(initialPole);
  const [matchedPole, setMatchedPole] = useState<PoleLookupInfo | null>(null);
  const [lng, setLng] = useState<number>(BANDAR_LAMPUNG_CENTER.lng);
  const [lat, setLat] = useState<number>(BANDAR_LAMPUNG_CENTER.lat);
  const [gpsStatus, setGpsStatus] = useState<string>("Mengunci koordinat GPS...");
  const [showManualCoords, setShowManualCoords] = useState(false);
  const [hazardCategory, setHazardCategory] = useState<HazardCategory>("LAMP_OUT");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [description, setDescription] = useState("");
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CreateReportResult | null>(null);

  async function lookupPole(code: string) {
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) return;
    const res = await fetch(`/api/poles/lookup?code=${encodeURIComponent(cleaned)}`);
    if (!res.ok) {
      toast.error(`Kode tiang ${cleaned} tidak ditemukan`);
      setMatchedPole(null);
      return;
    }
    const data = (await res.json()) as { pole: PoleLookupInfo };
    setMatchedPole(data.pole);
    setLng(data.pole.lng);
    setLat(data.pole.lat);
    setGpsStatus(`Terkunci pada tiang ${data.pole.code}`);
  }

  function requestGpsPin() {
    if (!navigator.geolocation) {
      setGpsStatus("GPS tidak tersedia, klik peta untuk pilih titik");
      return;
    }
    setGpsStatus("Mengunci posisi GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setGpsStatus(`GPS terkunci (±${Math.round(pos.coords.accuracy)} m)`);
      },
      () => {
        setGpsStatus("Klik peta atau geser pin untuk pilih lokasi");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  useEffect(() => {
    if (initialPole) {
      void lookupPole(initialPole);
    } else {
      requestGpsPin();
    }
  }, [initialPole]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!photoBlob) {
      toast.error("Ambil foto kerusakan langsung via kamera");
      return;
    }

    setSubmitting(true);
    try {
      const photoKey = await uploadCompressedPhoto(photoBlob, "before");
      const res = await createCitizenReport({
        poleCode: matchedPole?.code ?? (poleCodeInput.trim() || undefined),
        lng,
        lat,
        hazardCategory,
        whatsappNumber,
        description: description.trim() || undefined,
        beforePhotoKey: photoKey,
      });

      if (!res.success) {
        toast.error(res.error);
        return;
      }

      setResult(res);
      try {
        const stored = JSON.parse(
          localStorage.getItem("bdl_my_tickets") ?? "[]"
        ) as string[];
        const next = [
          res.ticketCode,
          ...stored.filter((c) => c !== res.ticketCode),
        ].slice(0, 5);
        localStorage.setItem("bdl_my_tickets", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      toast.success(
        res.deduplicated
          ? `Laporan digabungkan ke ${res.ticketCode}`
          : `Tiket ${res.ticketCode} diterbitkan`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mengirim laporan");
    } finally {
      setSubmitting(false);
    }
  }

  if (result && result.success) {
    return (
      <div className="min-h-screen bg-[#f5f7fa] px-4 py-12">
        <div className="mx-auto max-w-lg animate-fade-rise">
          <Card>
            <CardHeader className="space-y-2 border-b border-[#111827]/8">
              <div className="flex items-center gap-2 text-[#16a34a] text-xs font-medium">
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
                Laporan tercatat
              </div>
              <CardTitle className="text-lg">
                {result.deduplicated
                  ? "Laporan digabungkan ke tiket aktif"
                  : "Laporan kerusakan diterima"}
              </CardTitle>
              <p className="text-sm text-[#4b5565]">
                {result.deduplicated
                  ? `Dukungan warga ditambahkan (#${result.upvoteCount}) dalam radius ${result.distanceMeters} m.`
                  : "Laporan masuk ke antrean verifikasi Dishub Bandar Lampung."}
              </p>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="rounded-lg bg-[#07080d] p-4 text-[#eef0f5]">
                <div className="text-xs text-[#7a8296]">Nomor tiket</div>
                <div className="mt-1 font-mono text-2xl font-medium tabular-nums text-[#f59e0b]">
                  {result.ticketCode}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Link href={`/lacak/${result.ticketCode}`} className="flex-1">
                  <Button variant="secondary" className="w-full">
                    Lacak tiket
                    <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                  </Button>
                </Link>
                <Link href="/" className="flex-1">
                  <Button variant="outline" className="w-full">
                    Peta publik
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f7fa] pb-12">
      <header className="sticky top-0 z-20 border-b border-[#111827]/8 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-[#4b5565] hover:text-[#111827] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            Peta publik
          </Link>
          <span className="text-xs font-medium text-[#111827]">
            Lapor kerusakan PJU
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 animate-fade-rise">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Kolom Kiri / Atas: Peta Pin-Drop Interaktif */}
          <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-2">
            <ReportLocationMap
              lng={lng}
              lat={lat}
              lockedByQr={Boolean(matchedPole)}
              onChangeCoords={(nextLng, nextLat) => {
                setLng(nextLng);
                setLat(nextLat);
                setGpsStatus("Titik dipilih dari peta");
              }}
              onRequestGps={requestGpsPin}
            />
          </div>

          {/* Kolom Kanan / Bawah: Satu Panel Form Bersih */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 rounded-xl border border-[#111827]/10 bg-white divide-y divide-[#111827]/8 shadow-[0_1px_2px_rgba(17,24,39,0.04)]"
          >
            {/* 1. Lokasi & Kode QR */}
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-medium text-[#111827]">
                  1. Lokasi tiang
                </h2>
                <button
                  type="button"
                  onClick={() => setShowManualCoords((v) => !v)}
                  className="text-xs text-[#6b7487] hover:text-[#111827] cursor-pointer"
                >
                  {showManualCoords ? "Sembunyikan koordinat" : "Koordinat manual"}
                </button>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <QrCode
                    className="absolute left-3 top-2.5 h-4 w-4 text-[#6b7487]"
                    strokeWidth={1.5}
                  />
                  <Input
                    value={poleCodeInput}
                    onChange={(e) => {
                      setPoleCodeInput(e.target.value);
                      if (!e.target.value.trim()) setMatchedPole(null);
                    }}
                    placeholder="Kode QR tiang (opsional)"
                    className="pl-9 font-mono text-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void lookupPole(poleCodeInput)}
                >
                  Cek
                </Button>
              </div>

              {matchedPole ? (
                <div className="flex items-center justify-between rounded-lg border border-[#111827]/10 bg-[#f5f7fa] px-3 py-2 text-xs">
                  <div>
                    <BeaconCode code={matchedPole.code} />
                    <div className="mt-0.5 text-[#4b5565]">
                      {matchedPole.roadName} · Kec. {matchedPole.kecamatanName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMatchedPole(null);
                      setPoleCodeInput("");
                      requestGpsPin();
                    }}
                    className="text-xs text-[#6b7487] hover:text-[#111827] cursor-pointer"
                  >
                    Lepas
                  </button>
                </div>
              ) : (
                <div className="text-xs text-[#6b7487]">{gpsStatus}</div>
              )}

              {showManualCoords && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="mb-1 block text-xs text-[#6b7487]">
                      Latitude
                    </label>
                    <Input
                      type="number"
                      step="0.000001"
                      value={lat}
                      onChange={(e) => setLat(Number(e.target.value))}
                      className="font-mono tabular-nums text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#6b7487]">
                      Longitude
                    </label>
                    <Input
                      type="number"
                      step="0.000001"
                      value={lng}
                      onChange={(e) => setLng(Number(e.target.value))}
                      className="font-mono tabular-nums text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. Jenis Gangguan */}
            <div className="p-5 space-y-3">
              <h2 className="text-[14px] font-medium text-[#111827]">
                2. Jenis gangguan
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(HAZARD_META) as HazardCategory[]).map((key) => {
                  const meta = HAZARD_META[key];
                  const selected = hazardCategory === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setHazardCategory(key)}
                      className={`flex h-10 items-center justify-between rounded-lg border px-3 text-left text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? "border-[#111827] bg-[#111827] text-white"
                          : "border-[#111827]/10 bg-white text-[#111827] hover:bg-[#f5f7fa]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 truncate">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: meta.isEmergency
                              ? "#dc2626"
                              : selected
                                ? "#f59e0b"
                                : "#6b7487",
                          }}
                        />
                        <span className="truncate">{meta.label}</span>
                      </span>
                      {meta.isEmergency && (
                        <span
                          className={`text-[10px] shrink-0 ml-1 ${
                            selected ? "text-red-300" : "text-[#dc2626]"
                          }`}
                        >
                          Darurat
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Kamera Langsung */}
            <div className="p-5">
              <LiveCameraCapture
                variant="embedded"
                label="3. Bukti foto langsung"
                onCaptured={(blob, previewUrl) => {
                  setPhotoBlob(blob);
                  setPhotoPreview(previewUrl);
                }}
                capturedPreview={photoPreview}
                capturedSizeKb={
                  photoBlob ? Math.max(1, Math.round(photoBlob.size / 1024)) : null
                }
              />
            </div>

            {/* 4. WhatsApp & Kirim */}
            <div className="p-5 space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#4b5565]">
                  Nomor WhatsApp
                </label>
                <Input
                  type="tel"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="081278901234"
                  className="font-mono tabular-nums"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#4b5565]">
                  Keterangan tambahan (opsional)
                </label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Patokan lokasi"
                  className="min-h-[64px]"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                size="lg"
                className="w-full"
                disabled={submitting}
              >
                <Send className="h-4 w-4" strokeWidth={1.5} />
                {submitting ? "Mengirim..." : "Kirim laporan"}
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}

export default function LaporPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f5f7fa]" />}>
      <LaporFormInner />
    </Suspense>
  );
}
