"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { jsPDF } from "jspdf";
import { Plus, Printer, Save, Search } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  StatusDot,
} from "@/components/ui/primitives";
import { BANDAR_LAMPUNG_CENTER, type TicketStatus } from "@/lib/constants";
import { createPoleAsset, updatePoleAsset } from "@/server/actions/assets";

export interface PoleAssetRow {
  id: number;
  code: string;
  kecamatanId: number;
  kecamatanName: string;
  shortCode: string;
  roadName: string;
  roadHierarchy: string;
  lampType: string;
  wattageW: number;
  poleHeightM: number;
  panelCode?: string | null;
  status: string;
  lng: number;
  lat: number;
}

export interface KecamatanOption {
  id: number;
  name: string;
  shortCode: string;
  kodeKec: string;
}

export function AssetManagerClient({
  initialPoles,
  kecamatans,
}: {
  initialPoles: PoleAssetRow[];
  kecamatans: KecamatanOption[];
}) {
  const router = useRouter();
  const [polesList, setPolesList] = useState<PoleAssetRow[]>(initialPoles);
  const [selectedKecId, setSelectedKecId] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingFilter, setLoadingFilter] = useState(false);

  const [showQrPanel, setShowQrPanel] = useState(false);
  const [qrKecId, setQrKecId] = useState<number>(kecamatans[0]?.id ?? 0);
  const [qrBatchCount, setQrBatchCount] = useState<number>(15);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newKecId, setNewKecId] = useState<number>(kecamatans[0]?.id ?? 1);
  const [newRoadName, setNewRoadName] = useState("");
  const [newHierarchy, setNewHierarchy] = useState<
    "ARTERI" | "KOLEKTOR" | "LINGKUNGAN"
  >("ARTERI");
  const [newLampType, setNewLampType] = useState<"LED" | "CONVENTIONAL">("LED");
  const [newWattage, setNewWattage] = useState(120);
  const [newHeight, setNewHeight] = useState(9);
  const [newPanelCode, setNewPanelCode] = useState("");
  const [newLat, setNewLat] = useState(BANDAR_LAMPUNG_CENTER.lat);
  const [newLng, setNewLng] = useState(BANDAR_LAMPUNG_CENTER.lng);
  const [savingPole, setSavingPole] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editLampType, setEditLampType] = useState<"LED" | "CONVENTIONAL">(
    "LED"
  );
  const [editWattage, setEditWattage] = useState(90);

  async function handleFilter(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setLoadingFilter(true);
    try {
      const params = new URLSearchParams();
      if (selectedKecId > 0) params.set("kecamatanId", String(selectedKecId));
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "60");

      const res = await fetch(`/api/poles/by-kecamatan?${params.toString()}`);
      if (!res.ok) throw new Error("Gagal memuat data tiang");
      const data = (await res.json()) as { poles: PoleAssetRow[] };
      setPolesList(data.poles);
    } catch {
      toast.error("Gagal memfilter data aset tiang");
    } finally {
      setLoadingFilter(false);
    }
  }

  async function handleAddPole(e: React.FormEvent) {
    e.preventDefault();
    setSavingPole(true);
    try {
      const res = await createPoleAsset({
        kecamatanId: newKecId,
        roadName: newRoadName,
        roadHierarchy: newHierarchy,
        lampType: newLampType,
        wattageW: newWattage,
        poleHeightM: newHeight,
        panelCode: newPanelCode.trim() || undefined,
        lng: newLng,
        lat: newLat,
      });
      toast.success(`Tiang ${res.code} ditambahkan`);
      setShowAddForm(false);
      setNewRoadName("");
      setNewPanelCode("");
      await handleFilter();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menambah tiang");
    } finally {
      setSavingPole(false);
    }
  }

  async function handleSaveEdit(pole: PoleAssetRow) {
    try {
      await updatePoleAsset({
        id: pole.id,
        roadName: pole.roadName,
        roadHierarchy: pole.roadHierarchy as
          | "ARTERI"
          | "KOLEKTOR"
          | "LINGKUNGAN",
        lampType: editLampType,
        wattageW: editWattage,
        poleHeightM: pole.poleHeightM,
      });
      toast.success(`Spesifikasi ${pole.code} diperbarui`);
      setEditingId(null);
      await handleFilter();
    } catch {
      toast.error("Gagal memperbarui tiang");
    }
  }

  async function handleGenerateBulkQrPdf() {
    if (!qrKecId) return;
    setGeneratingPdf(true);
    try {
      const res = await fetch(
        `/api/poles/by-kecamatan?kecamatanId=${qrKecId}&limit=${qrBatchCount}`
      );
      if (!res.ok) throw new Error("Gagal mengambil daftar tiang");
      const data = (await res.json()) as { poles: PoleAssetRow[] };
      if (data.poles.length === 0) {
        toast.error("Tidak ada tiang pada kecamatan ini");
        return;
      }

      const origin = window.location.origin;
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });
      const cols = 3;
      const rows = 5;
      const perPage = cols * rows;
      const cardW = 60;
      const cardH = 52;
      const marginX = 12;
      const marginY = 12;
      const gapX = 3;
      const gapY = 3;

      for (let i = 0; i < data.poles.length; i++) {
        if (i > 0 && i % perPage === 0) doc.addPage();
        const posInPage = i % perPage;
        const col = posInPage % cols;
        const row = Math.floor(posInPage / cols);
        const x = marginX + col * (cardW + gapX);
        const y = marginY + row * (cardH + gapY);

        const pole = data.poles[i];
        const reportUrl = `${origin}/lapor?pole=${encodeURIComponent(pole.code)}`;
        const qrDataUrl = await QRCode.toDataURL(reportUrl, {
          width: 240,
          margin: 1,
        });

        doc.setDrawColor(17, 24, 39);
        doc.setLineWidth(0.35);
        doc.roundedRect(x, y, cardW, cardH, 2, 2);

        doc.setFillColor(7, 8, 13);
        doc.rect(x, y, cardW, 7.5, "F");
        doc.setTextColor(245, 158, 11);
        doc.setFontSize(6.5);
        doc.setFont("helvetica", "bold");
        doc.text("DISHUB BANDAR LAMPUNG · PJU", x + cardW / 2, y + 5, {
          align: "center",
        });

        doc.addImage(qrDataUrl, "PNG", x + 15, y + 9, 30, 30);

        doc.setTextColor(17, 24, 39);
        doc.setFont("courier", "bold");
        doc.setFontSize(9);
        doc.text(pole.code, x + cardW / 2, y + 43, { align: "center" });

        doc.setFont("helvetica", "normal");
        doc.setFontSize(6);
        doc.setTextColor(75, 85, 101);
        const shortRoad =
          pole.roadName.length > 34
            ? `${pole.roadName.slice(0, 32)}..`
            : pole.roadName;
        doc.text(shortRoad, x + cardW / 2, y + 47, { align: "center" });
        doc.text("Pindai QR untuk lapor kerusakan", x + cardW / 2, y + 50.2, {
          align: "center",
        });
      }

      const kec = kecamatans.find((k) => k.id === qrKecId);
      doc.save(`stiker-qr-pju-${kec?.shortCode ?? "BDL"}.pdf`);
      toast.success(`${data.poles.length} stiker QR PDF diunduh`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuat PDF QR");
    } finally {
      setGeneratingPdf(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-0.015em] text-[#111827]">
          Data Tiang
        </h1>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setShowQrPanel((v) => !v);
              setShowAddForm(false);
            }}
          >
            <Printer className="h-4 w-4" strokeWidth={1.5} />
            Cetak QR
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowQrPanel(false);
            }}
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Tambah tiang
          </Button>
        </div>
      </div>

      {/* Panel Cetak Stiker QR (dibuka dari toolbar) */}
      {showQrPanel && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Unduh stiker QR (PDF)</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowQrPanel(false)}
            >
              Tutup
            </Button>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs text-[#6b7487]">
                Kecamatan
              </label>
              <Select
                value={qrKecId}
                onChange={(e) => setQrKecId(Number(e.target.value))}
              >
                {kecamatans.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} (BDL-{k.shortCode})
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-36">
              <label className="mb-1 block text-xs text-[#6b7487]">
                Jumlah stiker
              </label>
              <Select
                value={qrBatchCount}
                onChange={(e) => setQrBatchCount(Number(e.target.value))}
              >
                <option value={15}>15 stiker</option>
                <option value={30}>30 stiker</option>
                <option value={60}>60 stiker</option>
              </Select>
            </div>
            <Button
              type="button"
              variant="primary"
              onClick={handleGenerateBulkQrPdf}
              disabled={generatingPdf}
            >
              {generatingPdf ? "Menyusun..." : "Unduh PDF"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Panel Tambah Tiang Baru (dibuka dari toolbar) */}
      {showAddForm && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Tambah titik tiang baru</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowAddForm(false)}
            >
              Tutup
            </Button>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleAddPole}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3"
            >
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Kecamatan
                </label>
                <Select
                  value={newKecId}
                  onChange={(e) => setNewKecId(Number(e.target.value))}
                >
                  {kecamatans.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} ({k.shortCode})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Nama jalan
                </label>
                <Input
                  required
                  value={newRoadName}
                  onChange={(e) => setNewRoadName(e.target.value)}
                  placeholder="Jl. Soekarno Hatta"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Hierarki
                </label>
                <Select
                  value={newHierarchy}
                  onChange={(e) =>
                    setNewHierarchy(
                      e.target.value as "ARTERI" | "KOLEKTOR" | "LINGKUNGAN"
                    )
                  }
                >
                  <option value="ARTERI">Arteri / Protokol</option>
                  <option value="KOLEKTOR">Kolektor</option>
                  <option value="LINGKUNGAN">Lingkungan</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Jenis lampu
                </label>
                <Select
                  value={newLampType}
                  onChange={(e) =>
                    setNewLampType(e.target.value as "LED" | "CONVENTIONAL")
                  }
                >
                  <option value="LED">LED</option>
                  <option value="CONVENTIONAL">Konvensional</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Daya (W)
                </label>
                <Input
                  type="number"
                  value={newWattage}
                  onChange={(e) => setNewWattage(Number(e.target.value))}
                  className="tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Tinggi (m)
                </label>
                <Input
                  type="number"
                  step="0.5"
                  value={newHeight}
                  onChange={(e) => setNewHeight(Number(e.target.value))}
                  className="tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Kode panel KWh
                </label>
                <Input
                  value={newPanelCode}
                  onChange={(e) => setNewPanelCode(e.target.value)}
                  placeholder="PNL-KDT-01"
                  className="font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#6b7487]">
                  Latitude
                </label>
                <Input
                  type="number"
                  step="0.000001"
                  value={newLat}
                  onChange={(e) => setNewLat(Number(e.target.value))}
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
                  value={newLng}
                  onChange={(e) => setNewLng(Number(e.target.value))}
                  className="font-mono tabular-nums text-xs"
                />
              </div>
              <div className="sm:col-span-3 flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowAddForm(false)}
                >
                  Batal
                </Button>
                <Button type="submit" variant="primary" disabled={savingPole}>
                  {savingPole ? "Menyimpan..." : "Simpan tiang"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Fokus Utama: Pencarian & Tabel Tiang */}
      <Card>
        <CardHeader>
          <form onSubmit={handleFilter} className="flex flex-wrap gap-2">
            <Select
              value={selectedKecId}
              onChange={(e) => setSelectedKecId(Number(e.target.value))}
              className="w-52"
            >
              <option value={0}>Semua kecamatan</option>
              {kecamatans.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </Select>
            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="absolute left-3 top-2.5 h-4 w-4 text-[#6b7487]"
                strokeWidth={1.5}
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kode atau nama jalan"
                className="pl-9"
              />
            </div>
            <Button type="submit" variant="outline" disabled={loadingFilter}>
              {loadingFilter ? "Mencari" : "Cari"}
            </Button>
          </form>
        </CardHeader>

        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#111827]/8 text-[#6b7487]">
                <th className="pb-2 font-normal">Kode</th>
                <th className="pb-2 font-normal">Jalan &amp; Kecamatan</th>
                <th className="pb-2 font-normal">Panel</th>
                <th className="pb-2 font-normal">Lampu</th>
                <th className="pb-2 font-normal">Status</th>
                <th className="pb-2 font-normal text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111827]/6">
              {polesList.map((pole) => {
                const isEditing = editingId === pole.id;
                return (
                  <tr key={pole.id} className="h-11 hover:bg-[#f5f7fa] transition-colors duration-150">
                    <td className="py-2 pr-3 font-mono font-medium text-[#111827]">
                      {pole.code}
                    </td>
                    <td className="py-2 pr-3">
                      <span className="font-medium text-[#111827]">
                        {pole.roadName}
                      </span>
                      <span className="text-[#6b7487]">
                        {" "}
                        · {pole.kecamatanName}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[#4b5565]">
                      {pole.panelCode ?? "-"}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#4b5565]">
                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <Select
                            value={editLampType}
                            onChange={(e) =>
                              setEditLampType(
                                e.target.value as "LED" | "CONVENTIONAL"
                              )
                            }
                            className="h-8 w-32 text-xs"
                          >
                            <option value="LED">LED</option>
                            <option value="CONVENTIONAL">Konvensional</option>
                          </Select>
                          <Input
                            type="number"
                            value={editWattage}
                            onChange={(e) =>
                              setEditWattage(Number(e.target.value))
                            }
                            className="h-8 w-20 text-xs tabular-nums"
                          />
                        </div>
                      ) : (
                        <span>
                          {pole.lampType} {pole.wattageW}W · {pole.poleHeightM}m
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      <StatusDot status={pole.status as TicketStatus | "NORMAL"} />
                    </td>
                    <td className="py-2 text-right">
                      {isEditing ? (
                        <div className="inline-flex gap-1">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => void handleSaveEdit(pole)}
                          >
                            <Save className="h-4 w-4" strokeWidth={1.5} />
                            Simpan
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingId(null)}
                          >
                            Batal
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setEditingId(pole.id);
                            setEditLampType(
                              pole.lampType as "LED" | "CONVENTIONAL"
                            );
                            setEditWattage(pole.wattageW);
                          }}
                        >
                          Edit
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
