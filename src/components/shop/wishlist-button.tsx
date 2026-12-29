"use client";

import { useState, useTransition } from "react";
import { Heart, Loader2 } from "lucide-react";
import { toggleWishlistAction } from "@/app/actions/account";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function WishlistButton({ productId, initialSaved, isLoggedIn }: { productId: string; initialSaved: boolean; isLoggedIn: boolean }) {
  const [saved, setSaved] = useState(initialSaved);
  const [pending, startTransition] = useTransition();

  const handleClick = () => {
    if (!isLoggedIn) {
      toast.info("Sign in to save products to your wishlist.");
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      return;
    }
    startTransition(async () => {
      const result = await toggleWishlistAction(productId);
      if (result.ok) {
        setSaved((s) => !s);
        toast.success(result.message ?? "Wishlist updated");
      } else {
        toast.error(result.error);
      }
    });
  };

  return (
    <Button type="button" variant="outline" size="lg" onClick={handleClick} disabled={pending} aria-pressed={saved}>
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Heart className={cn(saved && "fill-danger text-danger")} aria-hidden />}
      {saved ? "Saved" : "Wishlist"}
    </Button>
  );
}
