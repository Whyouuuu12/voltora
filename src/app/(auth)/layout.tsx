import Link from "next/link";
import { Zap } from "lucide-react";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="border-b border-line bg-white">
        <div className="container-page flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2" aria-label="Voltora home">
            <span className="inline-flex size-9 items-center justify-center rounded-control bg-brand-500 text-white">
              <Zap className="size-5" fill="currentColor" aria-hidden />
            </span>
            <span className="font-heading text-xl font-extrabold tracking-tight text-navy-900">Voltora</span>
          </Link>
          <Link href="/products" className="text-sm font-medium text-brand-600 hover:underline">
            Continue shopping
          </Link>
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md">{children}</div>
      </main>
      <footer className="container-page py-6 text-center text-xs text-muted">© {new Date().getFullYear()} Voltora. Prices in IDR.</footer>
    </div>
  );
}
