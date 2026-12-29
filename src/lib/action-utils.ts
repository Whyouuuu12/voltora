import { ZodError } from "zod";
import { AuthError } from "./auth";
import { OrderTransitionError } from "./order-status";

export interface FailureResult {
  ok: false;
  error: string;
  fieldErrors?: Record<string, string>;
}

export function fieldErrorsFromZod(error: ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

/** Converts known errors into a safe client-facing result; unknown errors are logged, not leaked. */
export function toFailure(error: unknown): FailureResult {
  if (error instanceof AuthError) return { ok: false, error: error.message };
  if (error instanceof OrderTransitionError) return { ok: false, error: error.message };
  if (error instanceof ZodError) {
    const fieldErrors = fieldErrorsFromZod(error);
    return { ok: false, error: "Please check the highlighted fields.", fieldErrors };
  }
  if (error instanceof DomainError) return { ok: false, error: error.message };
  console.error("[action] unexpected error", error);
  return { ok: false, error: "Something went wrong. Please try again." };
}

/** Expected business-rule failure with a message that is safe to show to the user. */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

export function firstFormError(fieldErrors: Record<string, string>, fallback = "Please check the form."): string {
  return Object.values(fieldErrors)[0] ?? fallback;
}

export function formString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function formNumber(formData: FormData, key: string): number {
  const raw = formString(formData, key).trim();
  return raw === "" ? 0 : Number(raw);
}

export function formOptionalString(formData: FormData, key: string): string | undefined {
  const value = formString(formData, key).trim();
  return value === "" ? undefined : value;
}
