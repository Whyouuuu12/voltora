import type { Metadata } from "next";
import { requireStaffPage } from "@/lib/auth";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Voltora Admin" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaffPage();
  return (
    <AdminShell user={{ name: user.name, email: user.email, roles: user.roles }} permissions={user.permissions}>
      {children}
    </AdminShell>
  );
}
