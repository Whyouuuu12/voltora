"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Loader2 } from "lucide-react";
import { startPaymentAction } from "@/app/actions/checkout";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function PayNowButton({ orderId, size = "md", className }: { orderId: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      size={size}
      className={className}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await startPaymentAction(orderId);
          if (!result.ok) {
            toast.error(result.error);
            router.refresh();
            return;
          }
          const url = result.data.redirectUrl;
          if (/^https?:\/\//i.test(url)) window.location.assign(url);
          else router.push(url);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <CreditCard aria-hidden />}
      {pending ? "Opening payment..." : "Pay now"}
    </Button>
  );
}
