import type { Metadata } from "next";
import { Alert } from "@/components/ui/card";
import { ResetPasswordForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const token = Array.isArray(sp.token) ? sp.token[0] : sp.token;
  if (!token) {
    return (
      <Alert tone="danger">
        This reset link is incomplete.{" "}
        <a href="/forgot-password" className="font-semibold underline">
          Request a new password reset link
        </a>
        .
      </Alert>
    );
  }
  return <ResetPasswordForm token={token} />;
}
