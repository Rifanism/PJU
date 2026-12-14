import { requireRole } from "@/lib/auth-server";
import { DashboardShell } from "@/components/layout/AppNav";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireRole(["DISHUB_ADMIN"]);

  return (
    <DashboardShell
      userName={user.name}
      userRole={user.role}
      subRole={user.subRole}
    >
      {children}
    </DashboardShell>
  );
}
