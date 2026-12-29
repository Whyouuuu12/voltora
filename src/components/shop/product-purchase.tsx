"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { AddToCartButton } from "./add-to-cart-button";

export function ProductPurchase({ productId, available }: { productId: string; available: number }) {
  const max = Math.min(Math.max(available, 0), 20);
  const [quantity, setQuantity] = useState(1);

  if (available <= 0) {
    return (
      <div className="space-y-3">
        <AddToCartButton productId={productId} available={0} quantity={1} className="w-full sm:w-auto" />
        <p className="text-sm text-muted">This product is out of stock. Add it to your wishlist to find it again later.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="inline-flex h-12 items-center rounded-control border border-line bg-white">
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center text-navy-900 hover:bg-surface disabled:text-muted/50"
          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
          disabled={quantity <= 1}
          aria-label="Decrease quantity"
        >
          <Minus className="size-4" />
        </button>
        <span className="w-10 text-center text-sm font-semibold" aria-live="polite">
          {quantity}
        </span>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center text-navy-900 hover:bg-surface disabled:text-muted/50"
          onClick={() => setQuantity((q) => Math.min(max, q + 1))}
          disabled={quantity >= max}
          aria-label="Increase quantity"
        >
          <Plus className="size-4" />
        </button>
      </div>
      <AddToCartButton productId={productId} available={available} quantity={quantity} className="flex-1 sm:flex-none sm:min-w-52" />
    </div>
  );
}
