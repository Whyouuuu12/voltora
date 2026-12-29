import type { Metadata } from "next";
import QRCode from "qrcode";
import { CheckCircle2, KeyRound, MonitorSmartphone, ShieldAlert } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { totpUri } from "@/lib/totp";
import { formatDateTime } from "@/lib/utils";
import { changePasswordAction, disable2faAction, enable2faAction, revokeOtherSessionsAction, setup2faBeginAction } from "@/app/actions/auth";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const user = await requireUser("/account/security");
  const row = await prisma.user.findUnique({ where: { id: user.id }, select: { totpSecret: true, totpEnabled: true } });
  const sessions = await prisma.session.findMany({
    where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, ipAddress: true, userAgent: true, createdAt: true, lastSeenAt: true, expiresAt: true },
  });

  let qrDataUrl: string | null = null;
  let setupKey: string | null = null;
  const pendingSetup = user.isStaff && !row?.totpEnabled && row?.totpSecret;
  if (pendingSetup && row?.totpSecret) {
    const secret = decryptSecret(row.totpSecret);
    qrDataUrl = await QRCode.toDataURL(totpUri(secret, user.email), { width: 220, margin: 1 });
    setupKey = secret.match(/.{1,4}/g)?.join(" ") ?? secret;
  }

  return (
    <div className="space-y-6">
      {sp.setup2fa === "1" && user.isStaff && !row?.totpEnabled && (
        <Alert tone="warning">
          Two-factor authentication is required for staff dashboard access. Set up an authenticator app below to continue.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-brand-500" aria-hidden /> Two-factor authentication
            </CardTitle>
            <CardDescription className="mt-1">Protects staff sign-in with a 6-digit code from an authenticator app.</CardDescription>
          </div>
          {user.isStaff && row?.totpEnabled && <span className="rounded-md bg-success-bg px-2 py-1 text-xs font-semibold text-success ring-1 ring-success/20">Enabled</span>}
        </CardHeader>
        <CardContent className="space-y-4">
          {!user.isStaff && (
            <p className="text-sm text-muted">
              Two-factor authentication is available for staff accounts. Customers sign in with a password and can review active sessions below.
            </p>
          )}

          {user.isStaff && row?.totpEnabled && (
            <>
              <p className="flex items-start gap-2 text-sm text-ink">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                Authenticator 2FA is active on your account. You will be asked for a code each time you sign in.
              </p>
              <div className="rounded-control border border-line bg-surface p-4">
                <h3 className="text-sm font-semibold text-navy-900">Turn off two-factor authentication</h3>
                <p className="mt-1 text-xs text-muted">
                  Turning it off will block access to the admin dashboard until it is enabled again. Confirm with your password and a current code.
                </p>
                <ActionForm action={disable2faAction} submitLabel="Disable 2FA" pendingText="Disabling..." buttonVariant="danger" buttonSize="sm" className="mt-3 max-w-sm" confirmMessage="Disable two-factor authentication for your account?">
                  <Field label="Password" htmlFor="disable-password">
                    <Input id="disable-password" name="password" type="password" required autoComplete="current-password" />
                  </Field>
                  <Field label="Authenticator code" htmlFor="disable-code">
                    <Input id="disable-code" name="code" inputMode="numeric" maxLength={7} required autoComplete="one-time-code" placeholder="123456" />
                  </Field>
                </ActionForm>
              </div>
            </>
          )}

          {user.isStaff && !row?.totpEnabled && !pendingSetup && (
            <div>
              <p className="flex items-start gap-2 text-sm text-ink">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                Two-factor authentication is not set up yet. Generate a setup key, add it to an authenticator app, then confirm with a code.
              </p>
              <div className="mt-3">
                <ActionButton action={setup2faBeginAction}>
                  <KeyRound aria-hidden /> Set up authenticator
                </ActionButton>
              </div>
            </div>
          )}

          {pendingSetup && qrDataUrl && setupKey && (
            <div className="grid gap-6 rounded-control border border-line bg-surface p-4 sm:grid-cols-[220px_1fr]">
              <div>
                <img src={qrDataUrl} alt="QR code to add Voltora to your authenticator app" width={220} height={220} className="rounded-control border border-line bg-white p-2" />
              </div>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-semibold text-navy-900">1. Scan the QR code</p>
                  <p className="text-xs text-muted">Use Google Authenticator, 1Password, Authy or any TOTP app.</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-navy-900">2. Or enter this setup key manually</p>
                  <code className="mt-1 block break-all rounded-control border border-line bg-white px-3 py-2 font-mono text-sm text-navy-900">{setupKey}</code>
                  <p className="mt-1 text-xs text-muted">Account: {user.email} · Type: time-based · 6 digits, 30 seconds</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-navy-900">3. Enter the code shown in the app</p>
                  <ActionForm action={enable2faAction} submitLabel="Enable 2FA" pendingText="Verifying..." buttonSize="sm" className="mt-2 max-w-xs">
                    <Field label="6-digit code" htmlFor="enable-code">
                      <Input id="enable-code" name="code" inputMode="numeric" maxLength={7} required autoComplete="one-time-code" placeholder="123456" className="text-center font-heading text-lg tracking-[0.3em]" />
                    </Field>
                  </ActionForm>
                  <div className="mt-2">
                    <ActionButton action={setup2faBeginAction} variant="ghost" size="sm">
                      Generate a different key
                    </ActionButton>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Change password</CardTitle>
            <CardDescription className="mt-1">Signs out other sessions when changed.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ActionForm action={changePasswordAction} submitLabel="Update password" pendingText="Updating..." resetOnSuccess className="max-w-lg">
            <Field label="Current password" htmlFor="sec-current-password">
              <Input id="sec-current-password" name="currentPassword" type="password" required autoComplete="current-password" />
            </Field>
            <Field label="New password" htmlFor="sec-new-password" hint="At least 10 characters, including a letter and a number.">
              <Input id="sec-new-password" name="newPassword" type="password" required minLength={10} autoComplete="new-password" />
            </Field>
            <Field label="Confirm new password" htmlFor="sec-confirm-password">
              <Input id="sec-confirm-password" name="confirmPassword" type="password" required autoComplete="new-password" />
            </Field>
          </ActionForm>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <MonitorSmartphone className="size-4 text-brand-500" aria-hidden /> Active sessions
            </CardTitle>
            <CardDescription className="mt-1">Devices currently signed in to your account.</CardDescription>
          </div>
          <ActionButton action={revokeOtherSessionsAction} variant="outline" size="sm">
            Sign out other sessions
          </ActionButton>
        </CardHeader>
        <CardContent>
          {sessions.length === 0 ? (
            <p className="text-sm text-muted">No active sessions recorded.</p>
          ) : (
            <ul className="divide-y divide-line">
              {sessions.map((session) => (
                <li key={session.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0 max-w-xl">
                    <p className="text-sm font-medium text-navy-900">
                      {session.id === user.sessionId ? "This device" : "Other device"}
                      {session.id === user.sessionId && <span className="ml-2 rounded bg-success-bg px-1.5 py-0.5 text-[11px] font-semibold text-success">Current</span>}
                    </p>
                    <p className="truncate text-xs text-muted">{session.userAgent ?? "Unknown browser"}</p>
                    <p className="text-xs text-muted">IP {session.ipAddress ?? "unknown"}</p>
                  </div>
                  <div className="text-right text-xs text-muted">
                    <p>Signed in {formatDateTime(session.createdAt)}</p>
                    <p>Expires {formatDateTime(session.expiresAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
