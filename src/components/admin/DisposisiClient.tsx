"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus } from "lucide-react";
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
import {
  HAZARD_META,
  type HazardCategory,
  type TicketStatus,
} from "@/lib/constants";
import { formatCurrencyIDR, formatDateTimeID } from "@/lib/utils";
import {
  escalateTicketToPln,
  rejectTicket,
  resolvePlnEscalation,
  verifyAndAssignTicket,
} from "@/server/actions/tickets";
import { createSparePart, restockSparePart } from "@/server/actions/logistics";

export type DisposisiTab = "verifikasi" | "berjalan" | "pln" | "gudang";

export interface DisposisiTicketRow {
  id: number;
  ticketCode: string;
  poleCode: string | null;
  panelCode: string | null;
  kecamatanName: string | null;
  hazardCategory: string;
  isEmergency: boolean;
  priorityScore: number;
  upvoteCount: number;
  status: string;
  beforePhotoKey: string;
  description: string | null;
  plnNotes: string | null;
  teamName: string | null;
  createdAtIso: string;
  slaRemainingLabel: string;
  slaIsWarning: boolean;
  slaIsBreached: boolean;
}

export interface TeamOption {
  id: number;
  name: string;
  code: string;
}

export interface SparePartRow {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  stockQty: number;
  minStockQty: number;
  unitPriceIdr: number;
}

export interface PartUsageRow {
  id: number;
  ticketCode: string;
  partName: string;
  qtyUsed: number;
  unit: string;
  recordedByName: string;
  createdAtIso: string;
}

type InlineNoteAction =
  | { ticketId: number; type: "reject" }
  | { ticketId: number; type: "escalate_pln" }
  | {
      ticketId: number;
      type: "resolve_pln";
      outcome: "RETURN_TO_DISHUB" | "RESOLVED_BY_PLN";
    };

export function DisposisiClient({
  initialTab = "verifikasi",
  tickets,
  teams,
  spareParts,
  partUsages,
}: {
  initialTab?: DisposisiTab;
  tickets: DisposisiTicketRow[];
  teams: TeamOption[];
  spareParts: SparePartRow[];
  partUsages: PartUsageRow[];
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<DisposisiTab>(initialTab);
  const [selectedTeams, setSelectedTeams] = useState<Record<number, number>>(
    {}
  );
  const [busyId, setBusyId] = useState<number | null>(null);
  const [inlineAction, setInlineAction] = useState<InlineNoteAction | null>(
    null
  );
  const [inlineNote, setInlineNote] = useState("");
  const [restockQty, setRestockQty] = useState<Record<number, number>>({});

  // Warehouse sub-toggles
  const [showAddPart, setShowAddPart] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sku, setSku] = useState("");
  const [partName, setPartName] = useState("");
  const [partCategory, setPartCategory] = useState<
    "LAMPU" | "KELISTRIKAN" | "KABEL" | "TIANG"
  >("LAMPU");
  const [partUnit, setPartUnit] = useState("unit");
  const [partStock, setPartStock] = useState(20);
  const [partMin, setPartMin] = useState(10);
  const [partPrice, setPartPrice] = useState(250000);

  const pendingTickets = tickets.filter((t) => t.status === "PENDING");
  const ongoingTickets = tickets.filter(
    (t) => t.status === "VERIFIED" || t.status === "IN_PROGRESS"
  );
  const plnTickets = tickets.filter((t) => t.status === "ESCALATED_PLN");
  const lowStockCount = spareParts.filter(
    (p) => p.stockQty <= p.minStockQty
  ).length;

  async function handleVerifyAssign(ticketId: number) {
    const teamId = selectedTeams[ticketId] ?? teams[0]?.id;
    if (!teamId) return;
    setBusyId(ticketId);
    try {
      await verifyAndAssignTicket({ ticketId, teamId });
      toast.success("Tiket ditugaskan ke regu");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menugaskan tiket"
      );
    } finally {
      setBusyId(null);
    }
  }

  function openInlineAction(action: InlineNoteAction) {
    setInlineAction(action);
    setInlineNote("");
  }

  async function submitInlineAction(e: React.FormEvent) {
    e.preventDefault();
    if (!inlineAction) return;
    const note = inlineNote.trim();
    if (note.length < 5) {
      toast.error("Masukkan keterangan minimal 5 karakter");
      return;
    }

    setBusyId(inlineAction.ticketId);
    try {
      if (inlineAction.type === "reject") {
        await rejectTicket({ ticketId: inlineAction.ticketId, reason: note });
        toast.success("Laporan ditolak");
      } else if (inlineAction.type === "escalate_pln") {
        await escalateTicketToPln({
          ticketId: inlineAction.ticketId,
          plnNotes: note,
        });
        toast.success("Tiket dieskalasi ke PLN");
      } else {
        await resolvePlnEscalation({
          ticketId: inlineAction.ticketId,
          outcome: inlineAction.outcome,
          note,
        });
        toast.success(
          inlineAction.outcome === "RESOLVED_BY_PLN"
            ? "Tiket ditutup setelah pemulihan PLN"
            : "Tiket dikembalikan ke regu Dishub"
        );
      }
      setInlineAction(null);
      setInlineNote("");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memproses");
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestock(partId: number) {
    const addQty = restockQty[partId] ?? 10;
    try {
      await restockSparePart({ id: partId, addQty });
      toast.success(`Stok ditambah +${addQty}`);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menambah stok"
      );
    }
  }

  async function handleCreatePart(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createSparePart({
        sku,
        name: partName,
        category: partCategory,
        unit: partUnit,
        stockQty: partStock,
        minStockQty: partMin,
        unitPriceIdr: partPrice,
      });
      toast.success("Suku cadang ditambahkan");
      setSku("");
      setPartName("");
      setShowAddPart(false);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menambah suku cadang"
      );
    }
  }

  const tabs: { id: DisposisiTab; label: string; count?: number }[] = [
    { id: "verifikasi", label: "Verifikasi", count: pendingTickets.length },
    { id: "berjalan", label: "Berjalan", count: ongoingTickets.length },
    { id: "pln", label: "Eskalasi PLN", count: plnTickets.length },
    { id: "gudang", label: "Stok Gudang", count: lowStockCount || undefined },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-0.015em] text-[#111827]">
          Tiket &amp; Regu
        </h1>
      </div>

      {/* 4 Tab Fokus dengan Garis Bawah Tenang */}
      <div className="flex gap-2 overflow-x-auto border-b border-[#111827]/8">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setInlineAction(null);
              }}
              className={`relative shrink-0 px-4 pb-3 pt-1 text-sm transition-colors duration-150 cursor-pointer ${
                active
                  ? "font-medium text-[#111827] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-[#111827]"
                  : "text-[#6b7487] hover:text-[#111827]"
              }`}
            >
              {tab.label}
              {typeof tab.count === "number" && (
                <span
                  className={`ml-2 font-mono text-xs tabular-nums ${
                    active ? "text-[#111827]" : "text-[#6b7487]"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: VERIFIKASI PENDING */}
      {activeTab === "verifikasi" && (
        <Card>
          <CardContent className="divide-y divide-[#111827]/8 p-5">
            {pendingTickets.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#6b7487]">
                Semua laporan warga sudah diverifikasi
              </p>
            ) : (
              pendingTickets.map((t) => {
                const hazard =
                  HAZARD_META[t.hazardCategory as HazardCategory] ??
                  HAZARD_META.LAMP_OUT;
                const isRejecting =
                  inlineAction?.ticketId === t.id &&
                  inlineAction.type === "reject";

                return (
                  <div
                    key={t.id}
                    className="py-4 first:pt-0 last:pb-0 space-y-3"
                  >
                    <div className="flex flex-col md:flex-row md:items-center gap-4">
                      <img
                        src={`/api/files/${t.beforePhotoKey}`}
                        alt={t.ticketCode}
                        className="h-20 w-full md:w-28 rounded-lg border border-[#111827]/10 object-cover shrink-0"
                      />

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Link
                            href={`/lacak/${t.ticketCode}`}
                            className="inline-flex items-center gap-2 font-mono font-medium text-[#111827] hover:underline"
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                t.isEmergency ? "bg-[#dc2626]" : "bg-[#f59e0b]"
                              }`}
                            />
                            {t.ticketCode}
                          </Link>
                          <span className="text-[#111827] font-medium">
                            · {hazard.label}
                          </span>
                          {t.isEmergency && (
                            <span className="text-[#dc2626] font-medium">
                              · Darurat
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#6b7487] truncate">
                          {t.poleCode ?? "Titik GPS"}
                          {t.panelCode ? ` (${t.panelCode})` : ""} · Kec.{" "}
                          {t.kecamatanName ?? "-"} · {t.upvoteCount} pelapor
                        </div>
                        {t.description && (
                          <p className="text-xs text-[#4b5565] line-clamp-1">
                            {t.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Select
                          value={selectedTeams[t.id] ?? teams[0]?.id ?? ""}
                          onChange={(e) =>
                            setSelectedTeams((prev) => ({
                              ...prev,
                              [t.id]: Number(e.target.value),
                            }))
                          }
                          className="h-8 w-52 text-xs"
                        >
                          {teams.map((tm) => (
                            <option key={tm.id} value={tm.id}>
                              {tm.name}
                            </option>
                          ))}
                        </Select>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busyId === t.id}
                          onClick={() => void handleVerifyAssign(t.id)}
                        >
                          Tugaskan
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === t.id}
                          onClick={() =>
                            isRejecting
                              ? setInlineAction(null)
                              : openInlineAction({
                                  ticketId: t.id,
                                  type: "reject",
                                })
                          }
                        >
                          Tolak
                        </Button>
                      </div>
                    </div>

                    {isRejecting && (
                      <form
                        onSubmit={submitInlineAction}
                        className="flex flex-wrap items-center gap-2 rounded-lg bg-[#f5f7fa] p-3"
                      >
                        <Input
                          autoFocus
                          value={inlineNote}
                          onChange={(e) => setInlineNote(e.target.value)}
                          placeholder="Alasan penolakan (contoh: foto buram / bukan aset PJU)"
                          className="h-8 flex-1 min-w-[220px] text-xs"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          variant="danger"
                          disabled={busyId === t.id}
                        >
                          Konfirmasi Tolak
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setInlineAction(null)}
                        >
                          Batal
                        </Button>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 2: SEDANG BERJALAN */}
      {activeTab === "berjalan" && (
        <Card>
          <CardContent className="overflow-x-auto p-5">
            {ongoingTickets.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#6b7487]">
                Tidak ada tiket yang sedang dikerjakan regu
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#111827]/8 text-[#6b7487]">
                    <th className="pb-2 font-normal">Tiket &amp; Lokasi</th>
                    <th className="pb-2 font-normal">Regu</th>
                    <th className="pb-2 font-normal">Status &amp; Sisa SLA</th>
                    <th className="pb-2 font-normal text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111827]/6">
                  {ongoingTickets.map((t) => {
                    const isEscalating =
                      inlineAction?.ticketId === t.id &&
                      inlineAction.type === "escalate_pln";
                    return (
                      <tr key={t.id} className="hover:bg-[#f5f7fa]">
                        <td className="py-3 pr-3 align-top">
                          <Link
                            href={`/lacak/${t.ticketCode}`}
                            className="font-mono font-medium text-[#111827] hover:underline"
                          >
                            {t.ticketCode}
                          </Link>
                          <div className="text-[#6b7487]">
                            {t.poleCode ?? "GPS"} · {t.kecamatanName ?? "-"}
                          </div>
                          {isEscalating && (
                            <form
                              onSubmit={submitInlineAction}
                              className="mt-2 flex flex-wrap items-center gap-2"
                            >
                              <Input
                                autoFocus
                                value={inlineNote}
                                onChange={(e) => setInlineNote(e.target.value)}
                                placeholder="Catatan gangguan jaringan PLN"
                                className="h-8 w-64 text-xs"
                              />
                              <Button
                                type="submit"
                                size="sm"
                                variant="primary"
                                disabled={busyId === t.id}
                              >
                                Kirim ke PLN
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setInlineAction(null)}
                              >
                                Batal
                              </Button>
                            </form>
                          )}
                        </td>
                        <td className="py-3 pr-3 align-top text-[#4b5565]">
                          {t.teamName ?? "-"}
                        </td>
                        <td className="py-3 pr-3 align-top">
                          <div className="flex items-center gap-3">
                            <StatusDot status={t.status as TicketStatus} />
                            <span
                              className={`font-mono tabular-nums ${
                                t.slaIsBreached
                                  ? "text-[#dc2626]"
                                  : t.slaIsWarning
                                    ? "text-[#d97706]"
                                    : "text-[#6b7487]"
                              }`}
                            >
                              {t.slaRemainingLabel}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 text-right align-top">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === t.id}
                            onClick={() =>
                              isEscalating
                                ? setInlineAction(null)
                                : openInlineAction({
                                    ticketId: t.id,
                                    type: "escalate_pln",
                                  })
                            }
                          >
                            Eskalasi PLN
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: ESKALASI PLN */}
      {activeTab === "pln" && (
        <Card>
          <CardContent className="divide-y divide-[#111827]/8 p-5">
            {plnTickets.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#6b7487]">
                Tidak ada tiket menunggu pemulihan jaringan PLN
              </p>
            ) : (
              plnTickets.map((t) => {
                const isResolving =
                  inlineAction?.ticketId === t.id &&
                  inlineAction.type === "resolve_pln";
                return (
                  <div
                    key={t.id}
                    className="py-4 first:pt-0 last:pb-0 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <Link
                            href={`/lacak/${t.ticketCode}`}
                            className="font-mono font-medium text-[#111827] hover:underline"
                          >
                            {t.ticketCode}
                          </Link>
                          <StatusDot status={t.status as TicketStatus} />
                          <span className="text-[#6b7487]">
                            {t.poleCode ?? "GPS"} · {t.kecamatanName ?? "-"}
                          </span>
                        </div>
                        {t.plnNotes && (
                          <p className="text-[#4b5565]">{t.plnNotes}</p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busyId === t.id}
                          onClick={() =>
                            openInlineAction({
                              ticketId: t.id,
                              type: "resolve_pln",
                              outcome: "RESOLVED_BY_PLN",
                            })
                          }
                        >
                          PLN pulih
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === t.id}
                          onClick={() =>
                            openInlineAction({
                              ticketId: t.id,
                              type: "resolve_pln",
                              outcome: "RETURN_TO_DISHUB",
                            })
                          }
                        >
                          Ke regu Dishub
                        </Button>
                      </div>
                    </div>

                    {isResolving && inlineAction.type === "resolve_pln" && (
                      <form
                        onSubmit={submitInlineAction}
                        className="flex flex-wrap items-center gap-2 rounded-lg bg-[#f5f7fa] p-3"
                      >
                        <Input
                          autoFocus
                          value={inlineNote}
                          onChange={(e) => setInlineNote(e.target.value)}
                          placeholder={
                            inlineAction.outcome === "RESOLVED_BY_PLN"
                              ? "Catatan konfirmasi lampu sudah menyala kembali"
                              : "Catatan alasan dikembalikan ke regu Dishub"
                          }
                          className="h-8 flex-1 min-w-[220px] text-xs"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          variant="primary"
                          disabled={busyId === t.id}
                        >
                          Simpan
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setInlineAction(null)}
                        >
                          Batal
                        </Button>
                      </form>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 4: STOK GUDANG */}
      {activeTab === "gudang" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowHistory((v) => !v)}
              >
                {showHistory ? "Lihat stok" : `Riwayat pemakaian (${partUsages.length})`}
              </Button>
            </div>
            {!showHistory && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => setShowAddPart((v) => !v)}
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} />
                {showAddPart ? "Tutup form" : "Tambah barang"}
              </Button>
            )}
          </div>

          {!showHistory && showAddPart && (
            <Card>
              <CardHeader>
                <CardTitle>Tambah suku cadang baru</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={handleCreatePart}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-3"
                >
                  <Input
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="SKU (SP-LED-150W)"
                    className="font-mono text-xs"
                  />
                  <Input
                    required
                    value={partName}
                    onChange={(e) => setPartName(e.target.value)}
                    placeholder="Nama barang"
                  />
                  <Select
                    value={partCategory}
                    onChange={(e) =>
                      setPartCategory(
                        e.target.value as
                          | "LAMPU"
                          | "KELISTRIKAN"
                          | "KABEL"
                          | "TIANG"
                      )
                    }
                  >
                    <option value="LAMPU">Lampu</option>
                    <option value="KELISTRIKAN">Kelistrikan</option>
                    <option value="KABEL">Kabel</option>
                    <option value="TIANG">Tiang</option>
                  </Select>
                  <Input
                    required
                    value={partUnit}
                    onChange={(e) => setPartUnit(e.target.value)}
                    placeholder="Satuan"
                  />
                  <Input
                    type="number"
                    value={partStock}
                    onChange={(e) => setPartStock(Number(e.target.value))}
                    placeholder="Stok awal"
                    className="tabular-nums"
                  />
                  <Input
                    type="number"
                    value={partMin}
                    onChange={(e) => setPartMin(Number(e.target.value))}
                    placeholder="Stok min"
                    className="tabular-nums"
                  />
                  <Input
                    type="number"
                    value={partPrice}
                    onChange={(e) => setPartPrice(Number(e.target.value))}
                    placeholder="Harga satuan"
                    className="tabular-nums"
                  />
                  <Button type="submit" variant="primary">
                    Simpan
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {showHistory ? (
            <Card>
              <CardContent className="divide-y divide-[#111827]/6 p-5">
                {partUsages.length === 0 ? (
                  <p className="py-6 text-center text-sm text-[#6b7487]">
                    Belum ada riwayat pemakaian suku cadang
                  </p>
                ) : (
                  partUsages.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between py-3 text-xs"
                    >
                      <div>
                        <span className="font-mono font-medium text-[#111827]">
                          {u.ticketCode}
                        </span>{" "}
                        · <span className="text-[#111827]">{u.partName}</span>
                        <div className="text-xs text-[#6b7487]">
                          {u.recordedByName} ·{" "}
                          {formatDateTimeID(u.createdAtIso)}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-[#4b5565]">
                        -{u.qtyUsed} {u.unit}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="overflow-x-auto p-5">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#111827]/8 text-[#6b7487]">
                      <th className="pb-2 font-normal">Barang</th>
                      <th className="pb-2 font-normal">Kategori</th>
                      <th className="pb-2 font-normal text-right">Stok</th>
                      <th className="pb-2 font-normal text-right">Harga</th>
                      <th className="pb-2 font-normal text-right">Tambah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#111827]/6">
                    {spareParts.map((sp) => {
                      const isLow = sp.stockQty <= sp.minStockQty;
                      return (
                        <tr key={sp.id} className="h-12 hover:bg-[#f5f7fa] transition-colors duration-150">
                          <td className="py-2 pr-3">
                            <div className="font-medium text-[#111827]">
                              {sp.name}
                            </div>
                            <div className="font-mono text-xs text-[#6b7487]">
                              {sp.sku}
                            </div>
                          </td>
                          <td className="py-2 pr-3 text-[#4b5565]">
                            {sp.category}
                          </td>
                          <td
                            className={`py-2 pr-3 text-right font-mono tabular-nums ${
                              isLow
                                ? "font-medium text-[#dc2626]"
                                : "text-[#111827]"
                            }`}
                          >
                            {sp.stockQty} {sp.unit}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-[#4b5565]">
                            {formatCurrencyIDR(sp.unitPriceIdr)}
                          </td>
                          <td className="py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Input
                                type="number"
                                min={1}
                                value={restockQty[sp.id] ?? 10}
                                onChange={(e) =>
                                  setRestockQty((prev) => ({
                                    ...prev,
                                    [sp.id]: Number(e.target.value),
                                  }))
                                }
                                className="h-8 w-16 text-xs font-mono tabular-nums"
                              />
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleRestock(sp.id)}
                              >
                                +
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
