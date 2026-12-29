import { getActiveCategoriesWithCounts } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { SiteFooter } from "@/components/shop/site-footer";
import { SiteHeader } from "@/components/shop/site-header";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories] = await Promise.all([getSettings(), getActiveCategoriesWithCounts()]);
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter
        storeName={settings.store.name}
        storeEmail={settings.store.email}
        storePhone={settings.store.phone}
        storeAddress={settings.store.address}
        categories={categories.map((c) => ({ name: c.name, slug: c.slug }))}
      />
    </div>
  );
}
