"use client";

import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  action?: { label: string; onClick: () => void };
}

type Listener = (item: ToastItem) => void;

let listeners: Set<Listener> = new Set();
let nextId = 1;

function emit(message: string, tone: Tone, options?: { action?: { label: string; onClick: () => void } }) {
  const item: ToastItem = { id: nextId++, message, tone, action: options?.action };
  for (const listener of listeners) listener(item);
}

export const toast = {
  success: (message: string, options?: { action?: { label: string; onClick: () => void } }) => emit(message, "success", options),
  error: (message: string) => emit(message, "error"),
  info: (message: string) => emit(message, "info"),
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const listener: Listener = (item) => {
      setItems((prev) => [...prev.slice(-2), item]);
      setTimeout(() => {
        setItems((prev) => prev.filter((i) => i.id !== item.id));
      }, 4200);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-5 sm:items-end" aria-live="polite">
      {items.map((item) => (
        <div
          key={item.id}
          role={item.tone === "error" ? "alert" : "status"}
          className={cn(
            "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border px-4 py-3 text-sm shadow-lg animate-fade-up",
            item.tone === "success" && "border-success/20 bg-white text-navy-900",
            item.tone === "error" && "border-danger/25 bg-white text-navy-900",
            item.tone === "info" && "border-line bg-white text-navy-900",
          )}
        >
          {item.tone === "success" && <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />}
          {item.tone === "error" && <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />}
          {item.tone === "info" && <Info className="mt-0.5 size-4 shrink-0 text-brand-500" aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="leading-snug">{item.message}</p>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  item.action?.onClick();
                  setItems((prev) => prev.filter((i) => i.id !== item.id));
                }}
                className="mt-1 text-sm font-semibold text-brand-600 hover:underline"
              >
                {item.action.label}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
            className="rounded p-0.5 text-muted hover:bg-surface hover:text-navy-900"
            aria-label="Dismiss notification"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
