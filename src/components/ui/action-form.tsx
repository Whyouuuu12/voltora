"use client";

import * as React from "react";
import { useActionState, useEffect, useRef } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import type { ActionResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";
import { SubmitButton } from "./submit-button";

export type FormAction = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

export function FormFeedback({ state, successText }: { state: ActionResult | null; successText?: string }) {
  if (!state || state.ok) {
    if (state?.ok && (state.message || successText)) {
      return (
        <p role="status" className="flex items-start gap-2 rounded-control bg-success-bg px-3 py-2 text-sm text-success">
          <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{state.message ?? successText}</span>
        </p>
      );
    }
    return null;
  }
  return (
    <div role="alert" className="flex items-start gap-2 rounded-control bg-danger-bg px-3 py-2 text-sm text-danger">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p>{state.error}</p>
        {state.fieldErrors && Object.keys(state.fieldErrors).length > 0 && (
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
            {Object.entries(state.fieldErrors).map(([field, message]) => (
              <li key={field}>{message}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

interface ActionFormProps {
  action: FormAction;
  children: React.ReactNode;
  submitLabel: string;
  pendingText?: string;
  className?: string;
  buttonClassName?: string;
  buttonVariant?: ButtonProps["variant"];
  buttonSize?: ButtonProps["size"];
  successText?: string;
  resetOnSuccess?: boolean;
  confirmMessage?: string;
  footer?: React.ReactNode;
  noValidate?: boolean;
}

export function ActionForm({
  action,
  children,
  submitLabel,
  pendingText,
  className,
  buttonClassName,
  buttonVariant = "primary",
  buttonSize = "md",
  successText,
  resetOnSuccess = false,
  confirmMessage,
  footer,
  noValidate = true,
}: ActionFormProps) {
  const [state, formAction] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const confirmedRef = useRef(false);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate={noValidate}
      className={cn("space-y-4", className)}
      onSubmit={(event) => {
        if (confirmMessage && !confirmedRef.current) {
          if (!window.confirm(confirmMessage)) event.preventDefault();
          confirmedRef.current = false;
        }
      }}
    >
      {children}
      <FormFeedback state={state} successText={successText} />
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton
          variant={buttonVariant}
          size={buttonSize}
          className={buttonClassName}
          pendingText={pendingText}
          onClick={(event) => {
            if (confirmMessage) {
              confirmedRef.current = window.confirm(confirmMessage);
              if (!confirmedRef.current) event.preventDefault();
            }
          }}
        >
          {submitLabel}
        </SubmitButton>
        {footer}
      </div>
    </form>
  );
}

export function ActionsForm({
  action,
  children,
  className,
}: {
  action: FormAction;
  children: React.ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className={cn("space-y-4", className)}>
      {children}
      <FormFeedback state={state} />
    </form>
  );
}

export function PlainButton({ children, ...props }: ButtonProps) {
  return <Button {...props}>{children}</Button>;
}
