import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { sanitizeRedirect } from "@/lib/crypto";
import { RegisterForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const nextRaw = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const user = await getSessionUser();
  if (user && user.twoFactorVerified) redirect(sanitizeRedirect(nextRaw, "/account"));
  return <RegisterForm next={nextRaw} />;
}
