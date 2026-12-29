"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginAction, registerAction, forgotPasswordAction, resetPasswordAction, verifyTwoFactorAction } from "@/app/actions/auth";
import { FormFeedback } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

function FormShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-card border border-line bg-white p-6 shadow-sm sm:p-8">
      <h1 className="text-2xl font-bold">{title}</h1>
      {description && <div className="mt-1.5 text-sm text-muted">{description}</div>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(loginAction, null);
  return (
    <FormShell
      title="Sign in"
      description={
        <>
          New to Voltora?{" "}
          <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-brand-600 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form action={formAction} className="space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Email address" htmlFor="login-email">
          <Input id="login-email" name="email" type="email" required autoComplete="email" autoFocus placeholder="you@example.com" />
        </Field>
        <Field label="Password" htmlFor="login-password">
          <Input id="login-password" name="password" type="password" required autoComplete="current-password" />
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm font-medium text-brand-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        <FormFeedback state={state} />
        <SubmitButton className="w-full" pendingText="Signing in...">
          Sign in
        </SubmitButton>
        <p className="text-xs text-muted">Staff accounts are asked for a 6-digit authenticator code after their password.</p>
      </form>
    </FormShell>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(registerAction, null);
  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <FormShell
      title="Create your account"
      description={
        <>
          Already registered?{" "}
          <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-brand-600 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form action={formAction} className="space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Full name" htmlFor="reg-name" error={fieldErrors.name}>
          <Input id="reg-name" name="name" required autoComplete="name" maxLength={80} />
        </Field>
        <Field label="Email address" htmlFor="reg-email" error={fieldErrors.email}>
          <Input id="reg-email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
        </Field>
        <Field label="Phone number" htmlFor="reg-phone" error={fieldErrors.phone}>
          <Input id="reg-phone" name="phone" required autoComplete="tel" placeholder="+62 812-3456-7890" />
        </Field>
        <Field label="Password" htmlFor="reg-password" error={fieldErrors.password} hint="At least 10 characters, including a letter and a number.">
          <Input id="reg-password" name="password" type="password" required autoComplete="new-password" minLength={10} />
        </Field>
        <Field label="Confirm password" htmlFor="reg-confirm" error={fieldErrors.confirmPassword}>
          <Input id="reg-confirm" name="confirmPassword" type="password" required autoComplete="new-password" />
        </Field>
        <FormFeedback state={state} />
        <SubmitButton className="w-full" pendingText="Creating account...">
          Create account
        </SubmitButton>
        <p className="text-xs text-muted">
          By creating an account you agree to the{" "}
          <Link href="/policies/terms" className="underline hover:text-navy-900">
            terms of service
          </Link>{" "}
          and{" "}
          <Link href="/policies/privacy" className="underline hover:text-navy-900">
            privacy policy
          </Link>
          .
        </p>
      </form>
    </FormShell>
  );
}

export function TwoFactorForm({ next }: { next?: string }) {
  const [state, formAction] = useActionState(verifyTwoFactorAction, null);
  return (
    <FormShell title="Two-factor verification" description="Enter the 6-digit code from your authenticator app to finish signing in to your staff account.">
      <form action={formAction} className="space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Authentication code" htmlFor="totp-code">
          <Input
            id="totp-code"
            name="code"
            inputMode="numeric"
            pattern="[0-9\s]{6,7}"
            maxLength={7}
            required
            autoComplete="one-time-code"
            autoFocus
            placeholder="123456"
            className="text-center font-heading text-2xl tracking-[0.4em]"
          />
        </Field>
        <FormFeedback state={state} />
        <SubmitButton className="w-full" pendingText="Verifying...">
          Verify and sign in
        </SubmitButton>
        <p className="text-center text-sm text-muted">
          <Link href="/login" className="font-medium text-brand-600 hover:underline">
            Back to sign in
          </Link>
        </p>
        <p className="text-xs text-muted">Codes rotate every 30 seconds. If you lost your authenticator, ask a super admin to reset it.</p>
      </form>
    </FormShell>
  );
}

export function ForgotPasswordForm() {
  const [state, formAction] = useActionState(forgotPasswordAction, null);
  return (
    <FormShell title="Reset your password" description="Enter the email linked to your account and we will send you a reset link.">
      <form action={formAction} className="space-y-4">
        <Field label="Email address" htmlFor="forgot-email">
          <Input id="forgot-email" name="email" type="email" required autoComplete="email" autoFocus placeholder="you@example.com" />
        </Field>
        <FormFeedback state={state} />
        <SubmitButton className="w-full" pendingText="Sending...">
          Send reset link
        </SubmitButton>
        <p className="text-center text-sm text-muted">
          <Link href="/login" className="font-medium text-brand-600 hover:underline">
            Back to sign in
          </Link>
        </p>
      </form>
    </FormShell>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction] = useActionState(resetPasswordAction, null);
  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <FormShell title="Choose a new password" description="Your reset link is valid for one hour. Signing in elsewhere will be required after a reset.">
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" htmlFor="reset-password" error={fieldErrors.password} hint="At least 10 characters, including a letter and a number.">
          <Input id="reset-password" name="password" type="password" required autoComplete="new-password" minLength={10} autoFocus />
        </Field>
        <Field label="Confirm new password" htmlFor="reset-confirm" error={fieldErrors.confirmPassword}>
          <Input id="reset-confirm" name="confirmPassword" type="password" required autoComplete="new-password" />
        </Field>
        <FormFeedback state={state} />
        <SubmitButton className="w-full" pendingText="Saving...">
          Save new password
        </SubmitButton>
      </form>
    </FormShell>
  );
}
