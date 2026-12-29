import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { sanitizeRedirect } from "@/lib/crypto";
import { Alert } from "@/components/ui/card";
import { LoginForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Sign in" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const next = one(sp.next);
  const user = await getSessionUser();
  if (user && user.twoFactorVerified) redirect(sanitizeRedirect(next, user.isStaff ? "/admin" : "/account"));

  return (
    <div className="space-y-4">
      {one(sp.reset) === "1" && <Alert tone="success">Your password was updated. Sign in with your new password.</Alert>}
      {one(sp.registered) === "1" && <Alert tone="success">Account created. Welcome to Voltora.</Alert>}
      <LoginForm next={next} />
    </div>
  );
}
