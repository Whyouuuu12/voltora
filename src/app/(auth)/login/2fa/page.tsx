import type { Metadata } from "next";
import { readPendingTwoFactor } from "@/lib/auth";
import { Alert } from "@/components/ui/card";
import { TwoFactorForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Two-factor verification" };

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const nextRaw = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const pending = await readPendingTwoFactor();
  if (!pending) {
    return (
      <Alert tone="warning">
        Your verification session has expired or you have not signed in yet.{" "}
        <a href="/login" className="font-semibold underline">
          Return to sign in
        </a>
        .
      </Alert>
    );
  }
  return <TwoFactorForm next={nextRaw} />;
}
