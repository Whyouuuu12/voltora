"use client";

import * as React from "react";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";
import type { ActionResult } from "@/lib/types";
import { Button, type ButtonProps } from "./button";

export function ActionButton({
  action,
  children,
  confirmMessage,
  onError,
  ...props
}: Omit<ButtonProps, "onClick" | "type"> & {
  action: () => Promise<ActionResult>;
  confirmMessage?: string;
  onError?: (message: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = React.useState<string | null>(null);

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        disabled={pending || props.disabled}
        aria-busy={pending}
        {...props}
        onClick={() => {
          if (confirmMessage && !window.confirm(confirmMessage)) return;
          setError(null);
          startTransition(async () => {
            const result = await action();
            if (!result.ok) {
              setError(result.error);
              onError?.(result.error);
            }
          });
        }}
      >
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        {children}
      </Button>
      {error && (
        <span role="alert" className="max-w-xs text-xs font-medium text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
