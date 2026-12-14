"use client";

import dynamic from "next/dynamic";
import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Lightbulb, Lock } from "lucide-react";
import { toast } from "sonner";
import { signIn } from "@/lib/auth-client";
import { Button, Input } from "@/components/ui/primitives";

const LoginNightMap = dynamic(
  () => import("@/components/map/LoginNightMap"),
  { ssr: false }
);

const DEMO_ACCOUNTS = [
  {
    label: "Admin Dishub",
    email: "admin@dishub.bandarlampung.go.id",
    password: "Password123!",
    target: "/admin",
  },
  {
    label: "Teknisi Regu Alfa",
    email: "regu1@dishub.bandarlampung.go.id",
    password: "Password123!",
    target: "/teknisi",
  },
];

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function doLogin(
    targetEmail: string,
    targetPassword: string,
    fallbackRedirect?: string
  ) {
    setLoading(true);
    try {
      const res = await signIn.email({
        email: targetEmail,
        password: targetPassword,
      });

      if (res.error) {
        toast.error(res.error.message ?? "Email atau kata sandi salah");
        return;
      }

      const role = (res.data?.user as unknown as { role?: string })?.role;
      const destination =
        redirectParam ??
        fallbackRedirect ??
        (role === "FIELD_TECHNICIAN" ? "/teknisi" : "/admin");

      toast.success("Berhasil masuk");
      router.push(destination);
      router.refresh();
    } catch {
      toast.error("Gagal menghubungi server autentikasi");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void doLogin(email, password);
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#07080d] text-[#eef0f5] flex flex-col justify-between p-6 lg:px-12 lg:py-8">
      <LoginNightMap />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#11141c]/80 px-3 py-1.5 text-xs text-[#a3a9b8] backdrop-blur-md hover:text-[#eef0f5] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
          Peta publik
        </Link>
      </div>

      {/* Main Content: Peta Malam Terbuka di Kiri, Kartu Login Tenang di Kanan / Tengah */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-1 items-center justify-center lg:justify-end py-8">
        <div className="w-full max-w-sm animate-fade-rise">
          <div className="rounded-xl border border-white/10 bg-[#11141c]/90 p-6 shadow-[0_24px_48px_rgba(0,0,0,0.5)] backdrop-blur-md space-y-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#f59e0b] text-[#111827]">
                <Lightbulb className="h-4 w-4" strokeWidth={1.75} />
              </div>
              <div>
                <h1 className="text-base font-medium text-[#eef0f5]">
                  Smart Lighting BDL
                </h1>
                <p className="text-xs text-[#7a8296]">Masuk portal petugas</p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs text-[#a3a9b8]">Email</label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@dishub.bandarlampung.go.id"
                  className="h-10 border-white/10 bg-[#07080d]/90 text-[#eef0f5] placeholder:text-[#7a8296]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-[#a3a9b8]">Kata sandi</label>
                <Input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Kata sandi"
                  className="h-10 border-white/10 bg-[#07080d]/90 text-[#eef0f5] placeholder:text-[#7a8296]"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                size="lg"
                className="w-full"
                disabled={loading}
              >
                <Lock className="h-4 w-4" strokeWidth={1.5} />
                {loading ? "Memverifikasi..." : "Masuk"}
              </Button>
            </form>

            <div className="border-t border-white/8 pt-4 space-y-2">
              <div className="text-[11px] text-[#7a8296]">Akun uji lokal</div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.password);
                      void doLogin(acc.email, acc.password, acc.target);
                    }}
                    className="h-9 rounded-lg border border-white/10 bg-[#07080d]/85 px-2.5 text-left text-xs text-[#eef0f5] hover:bg-[#1a1e28] transition-colors truncate cursor-pointer"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Bottom-Left Cartographic Coordinates */}
      <div className="relative z-10 hidden sm:flex items-center justify-between text-[11px] font-mono tabular-nums text-[#7a8296]">
        <span>5.4292°S, 105.2666°E · Kota Bandar Lampung</span>
        <span>25.000 titik PJU</span>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#07080d]" />}>
      <LoginFormInner />
    </Suspense>
  );
}
