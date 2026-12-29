import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { requireStaffPage } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { ROLE_LABELS, STAFF_ROLES } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { createStaffAction, setStaffStatusAction, updateStaffRoleAction } from "@/app/actions/admin/users";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Staff & roles" };

const ROLE_HINTS: Record<string, string> = {
  SUPER_ADMIN: "Everything, including settings and staff management",
  ADMIN: "All operations except changing settings and managing staff",
  WAREHOUSE_STAFF: "Inventory, packing, shipping and reports",
  CUSTOMER_SERVICE: "Orders, customers and review moderation",
};

export default async function AdminUsersPage() {
  const me = await requireStaffPage(PERMISSIONS.USERS_MANAGE);
  const staff = await prisma.user.findMany({
    where: { deletedAt: null, roles: { some: { role: { name: { in: [...STAFF_ROLES] } } } } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      totpEnabled: true,
      lastLoginAt: true,
      createdAt: true,
      roles: { select: { role: { select: { name: true } } } },
    },
  });

  return (
    <div>
      <PageHeader title="Staff & roles" description="Create staff accounts and assign roles. Staff must set up two-factor authentication before they can open the admin area." />

      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-brand-500" aria-hidden /> Add staff account
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ActionForm action={createStaffAction} submitLabel="Create staff account" pendingText="Creating..." resetOnSuccess>
              <Field label="Full name" htmlFor="staff-name">
                <Input id="staff-name" name="name" required maxLength={80} />
              </Field>
              <Field label="Work email" htmlFor="staff-email">
                <Input id="staff-email" name="email" type="email" required />
              </Field>
              <Field label="Temporary password" htmlFor="staff-password" hint="At least 10 characters with upper and lower case letters and a number. Share it securely; the staff member can change it after signing in.">
                <Input id="staff-password" name="password" type="text" required autoComplete="new-password" className="font-mono" />
              </Field>
              <Field label="Role" htmlFor="staff-role">
                <Select id="staff-role" name="role" required defaultValue="WAREHOUSE_STAFF">
                  {STAFF_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]} — {ROLE_HINTS[role]}
                    </option>
                  ))}
                </Select>
              </Field>
            </ActionForm>
          </CardContent>
        </Card>

        <ul className="space-y-3">
          {staff.map((member) => {
            const memberRoles = member.roles.map((r) => r.role.name);
            const isSelf = member.id === me.id;
            const isSuperAdmin = memberRoles.includes("SUPER_ADMIN");
            const locked = isSuperAdmin || isSelf;
            return (
              <li key={member.id}>
                <Card>
                  <CardContent className="space-y-4 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-navy-900">
                          {member.name}
                          {isSelf ? <span className="ml-2 text-xs font-normal text-muted">(you)</span> : null}
                        </p>
                        <p className="text-xs text-muted">{member.email}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <Badge tone="navy">{memberRoles.map((r) => ROLE_LABELS[r] ?? r).join(", ")}</Badge>
                          <Badge tone={member.status === "ACTIVE" ? "success" : "danger"}>{member.status === "ACTIVE" ? "Active" : "Suspended"}</Badge>
                          <Badge tone={member.totpEnabled ? "info" : "warning"}>{member.totpEnabled ? "2FA enrolled" : "2FA not set up"}</Badge>
                        </div>
                        <p className="mt-1.5 text-xs text-muted">
                          Added {formatDateTime(member.createdAt)} · Last sign-in {member.lastLoginAt ? formatDateTime(member.lastLoginAt) : "never"}
                        </p>
                      </div>
                      {!locked && (
                        <ActionForm
                          action={setStaffStatusAction}
                          submitLabel={member.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                          pendingText="Updating..."
                          buttonSize="sm"
                          buttonVariant={member.status === "ACTIVE" ? "danger" : "outline"}
                          confirmMessage={member.status === "ACTIVE" ? `Suspend ${member.email}? Their sessions are signed out immediately.` : undefined}
                          successText={member.status === "ACTIVE" ? "Staff account suspended." : "Staff account reactivated."}
                        >
                          <input type="hidden" name="userId" value={member.id} />
                          <input type="hidden" name="status" value={member.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"} />
                        </ActionForm>
                      )}
                    </div>

                    {locked ? (
                      <p className="rounded-control bg-surface px-3 py-2 text-xs text-muted">
                        {isSelf
                          ? "You cannot change your own role or suspend your own account."
                          : "Super admin accounts are protected and cannot be changed from this page."}
                      </p>
                    ) : (
                      <details>
                        <summary className="cursor-pointer text-sm font-semibold text-brand-600">Change role</summary>
                        <div className="mt-3">
                          <ActionForm
                            action={updateStaffRoleAction}
                            submitLabel="Update role"
                            pendingText="Updating..."
                            buttonSize="sm"
                            confirmMessage="Changing a role signs the staff member out of all sessions. Continue?"
                            successText="Role updated. The staff member must sign in again."
                          >
                            <input type="hidden" name="userId" value={member.id} />
                            <div className="grid gap-3 sm:grid-cols-[220px_1fr] sm:items-end">
                              <Field label="Role" htmlFor={`role-${member.id}`}>
                                <Select id={`role-${member.id}`} name="role" defaultValue={memberRoles[0] ?? "WAREHOUSE_STAFF"}>
                                  {STAFF_ROLES.map((role) => (
                                    <option key={role} value={role}>
                                      {ROLE_LABELS[role]}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                              <p className="pb-2 text-xs text-muted">{ROLE_HINTS[memberRoles[0] ?? ""] ?? ""}</p>
                            </div>
                          </ActionForm>
                        </div>
                      </details>
                    )}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
