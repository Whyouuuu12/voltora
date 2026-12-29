import { getSessionUser } from "@/lib/auth";
import { getCartItemCount } from "@/lib/cart";
import { getActiveCategoriesWithCounts } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { HeaderClient } from "./header-client";

export async function SiteHeader() {
  const [user, count, categories, settings] = await Promise.all([
    getSessionUser(),
    getCartItemCount(),
    getActiveCategoriesWithCounts(),
    getSettings(),
  ]);
  return (
    <HeaderClient
      user={
        user
          ? {
              name: user.name,
              email: user.email,
              isStaff: user.isStaff,
              isStaffVerified: user.isStaff && user.twoFactorVerified,
            }
          : null
      }
      categories={categories.map((c) => ({ name: c.name, slug: c.slug }))}
      cartCount={count}
      storeEmail={settings.store.email}
      storeName={settings.store.name}
    />
  );
}
