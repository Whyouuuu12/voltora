"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { removeCartItemAction, updateCartItemAction } from "@/app/actions/cart";
import { toast } from "@/components/ui/toast";
import { formatIDR } from "@/lib/utils";

interface CartItemView {
  id: string;
  productId: string;
  slug: string;
  name: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  available: number;
  purchasable: boolean;
  issue: string | null;
}

export function CartItems({ items }: { items: CartItemView[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) => {
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) toast.error(result.error ?? "Could not update the cart");
      else if (result.message) toast.success(result.message);
      router.refresh();
    });
  };

  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-white">
      {items.map((item) => (
        <li key={item.id} className="flex gap-4 p-4 sm:p-5">
          <Link href={`/products/${item.slug}`} className="shrink-0 overflow-hidden rounded-control border border-line bg-brand-50">
            {item.imageUrl ? (
              <img src={item.imageUrl} alt={item.name} width={96} height={96} className="size-20 object-cover sm:size-24" />
            ) : (
              <span className="block size-20 sm:size-24" />
            )}
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <Link href={`/products/${item.slug}`} className="line-clamp-2 text-sm font-semibold text-navy-900 hover:text-brand-600">
                  {item.name}
                </Link>
                <p className="mt-1 text-sm text-muted">{formatIDR(item.unitPrice)} each</p>
              </div>
              <p className="font-heading text-base font-bold text-navy-900">{formatIDR(item.lineTotal)}</p>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="inline-flex h-9 items-center rounded-control border border-line">
                <button
                  type="button"
                  className="inline-flex size-8 items-center justify-center text-navy-900 hover:bg-surface disabled:opacity-40"
                  disabled={pending || item.quantity <= 1 || !item.purchasable}
                  onClick={() => run(() => updateCartItemAction(item.id, item.quantity - 1))}
                  aria-label={`Decrease quantity of ${item.name}`}
                >
                  <Minus className="size-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-semibold">{item.quantity}</span>
                <button
                  type="button"
                  className="inline-flex size-8 items-center justify-center text-navy-900 hover:bg-surface disabled:opacity-40"
                  disabled={pending || item.quantity >= Math.min(item.available, 20) || !item.purchasable}
                  onClick={() => run(() => updateCartItemAction(item.id, item.quantity + 1))}
                  aria-label={`Increase quantity of ${item.name}`}
                >
                  <Plus className="size-3.5" />
                </button>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => removeCartItemAction(item.id))}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-danger disabled:opacity-50"
              >
                {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                Remove
              </button>
            </div>
            {item.issue && (
              <p role="alert" className="mt-2 text-xs font-medium text-danger">
                {item.issue} — remove this item or reduce the quantity to continue.
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
