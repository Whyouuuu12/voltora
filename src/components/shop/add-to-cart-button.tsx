"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, ShoppingCart } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { addToCartAction } from "@/app/actions/cart";
import { Button } from "@/components/ui/button";

export function AddToCartButton({
  productId,
  available,
  quantity = 1,
  variant = "detail",
  className,
  label,
}: {
  productId: string;
  available: number;
  quantity?: number;
  variant?: "detail" | "card" | "icon";
  className?: string;
  label?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const disabled = available <= 0 || quantity <= 0;

  const handleClick = () => {
    startTransition(async () => {
      const result = await addToCartAction(productId, quantity);
      if (result.ok) {
        toast.success(result.message ?? "Added to cart", { action: { label: "View cart", onClick: () => router.push("/cart") } });
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={pending || disabled}
        aria-label={disabled ? "Out of stock" : "Add to cart"}
        title={disabled ? "Out of stock" : "Add to cart"}
        className="inline-flex size-9 items-center justify-center rounded-control bg-navy-900 text-white transition-colors hover:bg-brand-500 disabled:cursor-not-allowed disabled:bg-line disabled:text-muted"
      >
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
      </button>
    );
  }

  if (variant === "card") {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={pending || disabled}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-control border border-line bg-white px-3 text-sm font-semibold text-navy-900 transition-colors hover:border-brand-500 hover:bg-brand-50 hover:text-brand-700 disabled:cursor-not-allowed disabled:border-line disabled:bg-surface disabled:text-muted"
      >
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : disabled ? <Check className="size-4" aria-hidden /> : <ShoppingCart className="size-4" aria-hidden />}
        {disabled ? "Out of stock" : (label ?? "Add to cart")}
      </button>
    );
  }

  return (
    <Button type="button" size="lg" onClick={handleClick} disabled={pending || disabled} className={className}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ShoppingCart aria-hidden />}
      {disabled ? "Out of stock" : pending ? "Adding..." : (label ?? "Add to cart")}
    </Button>
  );
}
