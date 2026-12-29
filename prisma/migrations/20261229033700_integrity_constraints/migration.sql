-- Integrity constraints and search indexes that Prisma's schema language cannot express.

ALTER TABLE "inventory"
  ADD CONSTRAINT "inventory_quantity_non_negative" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "inventory_reserved_non_negative" CHECK ("reserved" >= 0),
  ADD CONSTRAINT "inventory_reserved_within_quantity" CHECK ("reserved" <= "quantity");

ALTER TABLE "products"
  ADD CONSTRAINT "products_price_non_negative" CHECK ("price" >= 0),
  ADD CONSTRAINT "products_discount_price_valid" CHECK ("discountPrice" IS NULL OR ("discountPrice" >= 0 AND "discountPrice" <= "price")),
  ADD CONSTRAINT "products_purchase_price_non_negative" CHECK ("purchasePrice" >= 0);

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "order_items_unit_price_non_negative" CHECK ("unitPrice" >= 0);

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_totals_non_negative" CHECK ("subtotal" >= 0 AND "discountTotal" >= 0 AND "shippingCost" >= 0 AND "taxTotal" >= 0 AND "grandTotal" >= 0);

ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "cart_items"
  ADD CONSTRAINT "cart_items_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "coupons"
  ADD CONSTRAINT "coupons_value_positive" CHECK ("value" > 0),
  ADD CONSTRAINT "coupons_percentage_range" CHECK ("type" <> 'PERCENTAGE' OR "value" <= 100);

-- Trigram indexes accelerate ILIKE '%term%' product search (name and SKU).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "products_name_trgm_idx" ON "products" USING GIN ("name" gin_trgm_ops);
CREATE INDEX "products_sku_trgm_idx" ON "products" USING GIN ("sku" gin_trgm_ops);
