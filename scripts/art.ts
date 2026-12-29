import { writeCatalogArt } from "../prisma/art";
import { CATEGORIES, PRODUCTS } from "../prisma/catalog";

const count = writeCatalogArt(
  PRODUCTS.map((p) => ({ slug: p.slug, categorySlug: p.categorySlug })),
  CATEGORIES.map((c) => ({ slug: c.slug, name: c.name })),
);
console.info(`Wrote ${count} sample SVG illustrations to public/products`);
