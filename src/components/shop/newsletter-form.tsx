"use client";

import { useActionState } from "react";
import { subscribeNewsletterAction } from "@/app/actions/newsletter";
import { FormFeedback } from "@/components/ui/action-form";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function NewsletterForm() {
  const [state, formAction] = useActionState(subscribeNewsletterAction, null);
  return (
    <form action={formAction} className="space-y-2">
      <div className="flex gap-2">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <Input
          id="newsletter-email"
          name="email"
          type="email"
          required
          placeholder="you@example.com"
          autoComplete="email"
          className="border-white/20 bg-white/10 text-white placeholder:text-navy-100/60 focus-visible:border-white"
        />
        <SubmitButton variant="primary" pendingText="Joining...">
          Subscribe
        </SubmitButton>
      </div>
      <FormFeedback state={state} />
    </form>
  );
}
