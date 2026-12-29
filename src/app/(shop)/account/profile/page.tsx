import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { changePasswordAction } from "@/app/actions/auth";
import { updateProfileAction } from "@/app/actions/account";
import { ActionForm } from "@/components/ui/action-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const user = await requireUser("/account/profile");

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Personal details</CardTitle>
            <CardDescription className="mt-1">Used for order updates and notifications.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ActionForm action={updateProfileAction} submitLabel="Save changes" pendingText="Saving..." className="max-w-lg">
            <Field label="Full name" htmlFor="profile-name">
              <Input id="profile-name" name="name" defaultValue={user.name} required maxLength={80} autoComplete="name" />
            </Field>
            <Field label="Email address" htmlFor="profile-email" hint="Email is used to sign in. Contact support to change it.">
              <Input id="profile-email" defaultValue={user.email} disabled />
            </Field>
            <Field label="Phone number" htmlFor="profile-phone">
              <Input id="profile-phone" name="phone" defaultValue={user.phone ?? ""} placeholder="+62 812-3456-7890" autoComplete="tel" />
            </Field>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Change password</CardTitle>
            <CardDescription className="mt-1">Changing your password signs out every other active session.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ActionForm action={changePasswordAction} submitLabel="Update password" pendingText="Updating..." resetOnSuccess className="max-w-lg">
            <Field label="Current password" htmlFor="current-password">
              <Input id="current-password" name="currentPassword" type="password" required autoComplete="current-password" />
            </Field>
            <Field label="New password" htmlFor="new-password" hint="At least 10 characters, including a letter and a number.">
              <Input id="new-password" name="newPassword" type="password" required minLength={10} autoComplete="new-password" />
            </Field>
            <Field label="Confirm new password" htmlFor="confirm-password">
              <Input id="confirm-password" name="confirmPassword" type="password" required autoComplete="new-password" />
            </Field>
          </ActionForm>
        </CardContent>
      </Card>
    </div>
  );
}
