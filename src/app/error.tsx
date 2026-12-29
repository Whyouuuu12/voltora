"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-16">
      <div className="w-full max-w-md rounded-card border border-line bg-white p-8 text-center shadow-sm">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-danger-bg text-danger">
          <TriangleAlert className="size-6" aria-hidden />
        </span>
        <h1 className="mt-5 font-heading text-2xl font-bold text-navy-900">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted">
          An unexpected error interrupted this page. Nothing was charged or lost. Try again; if it keeps happening, contact support.
        </p>
        {error.digest ? <p className="mt-3 font-mono text-xs text-muted">Reference: {error.digest}</p> : null}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center rounded-control bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex h-10 items-center rounded-control border border-line bg-white px-4 text-sm font-semibold text-navy-900 hover:bg-surface"
          >
            Go to home
          </a>
        </div>
      </div>
    </main>
  );
}
