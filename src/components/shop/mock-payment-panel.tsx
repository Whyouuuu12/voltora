"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleX, Clock, Loader2 } from "lucide-react";
import { simulateMockPaymentAction } from "@/app/actions/checkout";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function MockPaymentPanel({ orderId, expiresAt, orderNumber }: { orderId: string; expiresAt: string; orderNumber: string }) {
  const router = useRouter();
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const timer = setInterval(() => {
      setRemaining(Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  const expired = remaining <= 0;

  const simulate = (outcome: "paid" | "failed" | "expired") => {
    startTransition(async () => {
      const result = await simulateMockPaymentAction(orderId, outcome);
      if (result.ok) {
        toast.success(result.message ?? "Simulation recorded");
        if (outcome === "paid") router.push(`/account/orders/${orderId}?paid=1`);
        else router.push(`/account/orders/${orderId}`);
        router.refresh();
      } else {
        toast.error(result.error);
        router.refresh();
      }
    });
  };

  return (
    <div className="rounded-card border border-line bg-white p-6">
      <div className="flex items-center gap-2 text-sm font-medium text-navy-900">
        <Clock className="size-4 text-brand-500" aria-hidden />
        {expired ? (
          <span className="text-danger">Payment window closed</span>
        ) : (
          <span>
            Time remaining: <span className="font-heading font-bold">{minutes}:{String(seconds).padStart(2, "0")}</span>
          </span>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">
        This is a local development simulator standing in for the Midtrans payment page. Use the buttons below to record the outcome you
        want to test for <span className="font-medium text-navy-900">{orderNumber}</span>. No real money moves.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="button" onClick={() => simulate("paid")} disabled={pending || expired}>
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : <CircleCheck aria-hidden />}
          Simulate successful payment
        </Button>
        <Button type="button" variant="outline" onClick={() => simulate("failed")} disabled={pending || expired}>
          <CircleX aria-hidden />
          Simulate failed payment
        </Button>
        <Button type="button" variant="outline" onClick={() => simulate("expired")} disabled={pending || expired}>
          Let payment expire now
        </Button>
      </div>
      {expired && (
        <p className="mt-4 text-sm text-warning">
          The deadline has passed. Reload the page to let the system close this order and release the reserved stock.
        </p>
      )}
    </div>
  );
}
