import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { UserRole } from "@/lib/constants";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  subRole?: string | null;
  teamId?: number | null;
}

export async function getCurrentSession(): Promise<{
  user: SessionUser;
} | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user) return null;

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: (session.user as unknown as { role: UserRole }).role,
      subRole: (session.user as unknown as { subRole?: string | null }).subRole ?? null,
      teamId: (session.user as unknown as { teamId?: number | null }).teamId ?? null,
    },
  };
}

export async function requireRole(allowedRoles: UserRole[]): Promise<SessionUser> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (!allowedRoles.includes(session.user.role)) {
    const fallback = getHomePathForRole(session.user.role);
    redirect(fallback);
  }
  return session.user;
}

export async function assertActionRole(allowedRoles: UserRole[]): Promise<SessionUser> {
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Sesi login tidak ditemukan. Silakan masuk terlebih dahulu.");
  }
  if (!allowedRoles.includes(session.user.role)) {
    throw new Error("Anda tidak memiliki hak akses untuk melakukan aksi ini.");
  }
  return session.user;
}

export function getHomePathForRole(role: UserRole): string {
  switch (role) {
    case "DISHUB_ADMIN":
      return "/admin";
    case "FIELD_TECHNICIAN":
      return "/teknisi";
    default:
      return "/";
  }
}
