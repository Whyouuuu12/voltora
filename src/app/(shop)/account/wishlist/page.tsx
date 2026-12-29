import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { effectivePrice } from "@/lib/pricing";
import { formatIDR } from "@/lib/utils";
import { toggleWishlistAction } from "@/app/actions/account";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Wishlist" };

export default async function WishlistPage() {
  const user = await requireUser("/account/wishlist");
  const items = await prisma.wishlistItem.findMany({
    where: { wishlist: { userId: user.id } },
    orderBy: { createdAt: "desc" },
    include: {
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
          discountPrice: true,
          status: true,
          deletedAt: true,
          images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: 1 },
          inventory: { select: { quantity: true, reserved: true } },
        },
      },
    },
  });

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<Heart className="size-8" aria-hidden />}
        title="Your wishlist is empty"
        description="Use the Wishlist button on a product page to save items for later."
        action={
          <Button asChild>
            <Link href="/products">Browse products</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div>
      <h2 className="text-xl font-bold">Saved items ({items.length})</h2>
      <p className="mt-1 text-sm text-muted">Prices and stock are shown as of your last page load.</p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2">
        {items.map(({ product }) => {
          const available = product.inventory ? Math.max(0, product.inventory.quantity - product.inventory.reserved) : 0;
          const active = product.status === "ACTIVE" && !product.deletedAt;
          const price = effectivePrice(product.price, product.discountPrice);
          return (
            <li key={product.id} className="flex gap-4 rounded-card border border-line bg-white p-4">
              <Link href={`/products/${product.slug}`} className="shrink-0 overflow-hidden rounded-control border border-line bg-brand-50">
                {product.images[0] ? (
                  <img src={product.images[0].url} alt={product.name} width={96} height={96} className="size-24 object-cover" />
                ) : (
                  <span className="block size-24" />
                )}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <Link href={`/products/${product.slug}`} className="line-clamp-2 text-sm font-semibold text-navy-900 hover:text-brand-600">
                  {product.name}
                </Link>
                <p className="mt-1 font-heading text-base font-bold text-navy-900">{formatIDR(price)}</p>
                <p className="mt-0.5 text-xs">
                  {!active ? (
                    <span className="text-danger">No longer available</span>
                  ) : available > 0 ? (
                    <span className="text-success">In stock</span>
                  ) : (
                    <span className="text-danger">Out of stock</span>
                  )}
                </p>
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                  {active && available > 0 && (
                    <Button asChild size="sm">
                      <Link href={`/products/${product.slug}`}>View product</Link>
                    </Button>
                  )}
                  <ActionButton action={toggleWishlistAction.bind(null, product.id)} variant="ghost" size="sm" confirmMessage={`Remove ${product.name} from your wishlist?`}>
                    Remove
                  </ActionButton>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
