import { requireRole } from "@/lib/auth-server";
import { TechnicianHeader } from "@/components/layout/AppNav";

export default async function TeknisiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireRole(["FIELD_TECHNICIAN", "DISHUB_ADMIN"]);

  return (
    <div className="min-h-screen bg-[#f5f7fa] pb-12">
      <TechnicianHeader userName={user.name} />
      <main className="mx-auto max-w-3xl px-4 py-6 animate-fade-rise">
        {children}
      </main>
    </div>
  );
}
