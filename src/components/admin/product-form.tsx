"use client";

import * as React from "react";
import { useActionState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Link2, Plus, Trash2, X } from "lucide-react";
import { saveProductAction } from "@/app/actions/admin/catalog";
import { PRODUCT_STATUSES } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormFeedback } from "@/components/ui/action-form";
import { SubmitButton } from "@/components/ui/submit-button";

export interface ProductFormProduct {
  id: string;
  slug: string;
  name: string;
  sku: string;
  barcode: string | null;
  shortDescription: string | null;
  description: string;
  categoryId: string;
  brandId: string;
  purchasePrice: number;
  price: number;
  discountPrice: number | null;
  warrantyMonths: number;
  warrantyInfo: string | null;
  weightGram: number;
  status: string;
  isFeatured: boolean;
  minStock: number;
  onHand: number;
  reserved: number;
  available: number;
  images: string[];
  specs: { name: string; value: string }[];
}

interface SpecRow {
  name: string;
  value: string;
}

export function ProductForm({
  categories,
  brands,
  product,
}: {
  categories: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  product?: ProductFormProduct;
}) {
  const isEdit = Boolean(product);
  const router = useRouter();
  const [state, formAction] = useActionState(saveProductAction, null);
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};

  const [images, setImages] = React.useState<string[]>(product?.images ?? []);
  const [specs, setSpecs] = React.useState<SpecRow[]>(product?.specs.length ? product.specs : [{ name: "", value: "" }]);
  const [urlInput, setUrlInput] = React.useState("");
  const [newFiles, setNewFiles] = React.useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const previews = useMemo(() => newFiles.map((file) => ({ name: file.name, url: URL.createObjectURL(file) })), [newFiles]);
  useEffect(() => {
    return () => {
      for (const preview of previews) URL.revokeObjectURL(preview.url);
    };
  }, [previews]);

  useEffect(() => {
    if (!state?.ok) return;
    setNewFiles([]);
    if (fileRef.current) fileRef.current.value = "";
    if (!isEdit) router.push("/admin/products");
    else router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const addUrl = () => {
    const value = urlInput.trim();
    if (!value) return;
    if (images.includes(value)) {
      setUrlInput("");
      return;
    }
    if (images.length >= 8) return;
    setImages((prev) => [...prev, value]);
    setUrlInput("");
  };

  const specsJson = JSON.stringify(specs.filter((row) => row.name.trim() || row.value.trim()));

  return (
    <form action={formAction} noValidate className="grid gap-6 xl:grid-cols-[1fr_360px]">
      {product && <input type="hidden" name="id" value={product.id} />}
      <input type="hidden" name="imagesJson" value={JSON.stringify(images)} />
      <input type="hidden" name="specsJson" value={specsJson} />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Basic information</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Product name" htmlFor="name" error={errors.name} className="sm:col-span-2">
              <Input id="name" name="name" required defaultValue={product?.name ?? ""} maxLength={140} aria-invalid={Boolean(errors.name)} placeholder="For example: Aurora 14 Ultrabook 16GB / 512GB" />
            </Field>
            <Field label="SKU" htmlFor="sku" error={errors.sku} hint="Unique stock keeping code, stored in uppercase.">
              <Input id="sku" name="sku" required defaultValue={product?.sku ?? ""} maxLength={40} aria-invalid={Boolean(errors.sku)} placeholder="AUR-14-16512" />
            </Field>
            <Field label="Barcode (optional)" htmlFor="barcode" error={errors.barcode}>
              <Input id="barcode" name="barcode" defaultValue={product?.barcode ?? ""} maxLength={40} placeholder="EAN-13 or internal code" />
            </Field>
            <Field label="Short description" htmlFor="shortDescription" error={errors.shortDescription} hint="Shown in listings. Up to 300 characters." className="sm:col-span-2">
              <Input id="shortDescription" name="shortDescription" defaultValue={product?.shortDescription ?? ""} maxLength={300} />
            </Field>
            <Field label="Full description" htmlFor="description" error={errors.description} hint="Plain text. Paragraphs are preserved on the product page." className="sm:col-span-2">
              <Textarea id="description" name="description" required defaultValue={product?.description ?? ""} rows={7} aria-invalid={Boolean(errors.description)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Images</CardTitle>
            <span className="text-xs text-muted">{images.length + newFiles.length} of 8</span>
          </CardHeader>
          <CardContent className="space-y-4">
            {errors.imageFiles && <p role="alert" className="text-xs font-medium text-danger">{errors.imageFiles}</p>}
            {images.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {images.map((url, index) => (
                  <li key={url} className="group relative overflow-hidden rounded-control border border-line bg-brand-50">
                    <img src={url} alt="" width={160} height={120} className="h-24 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== index))}
                      className="absolute right-1.5 top-1.5 rounded-md bg-white/90 p-1 text-danger shadow-sm hover:bg-white"
                      aria-label={`Remove image ${index + 1}`}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                    {index === 0 && <span className="absolute bottom-1.5 left-1.5 rounded bg-navy-900/85 px-1.5 py-0.5 text-[10px] font-semibold text-white">Cover</span>}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="flex flex-1 items-center gap-2 rounded-control border border-line bg-white px-3 py-2 text-sm">
                <Link2 className="size-4 shrink-0 text-muted" aria-hidden />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addUrl();
                    }
                  }}
                  placeholder="https://res.cloudinary.com/... or /products/..."
                  className="w-full bg-transparent text-sm outline-none placeholder:text-muted/70"
                />
                <Button type="button" variant="outline" size="sm" onClick={addUrl} disabled={images.length >= 8}>
                  Add URL
                </Button>
              </label>
            </div>

            <Field label="Upload images" htmlFor="imageFiles" hint="JPG, PNG, WebP or AVIF, up to 5 MB each. Uploads are validated by file signature on the server.">
              <input
                ref={fileRef}
                id="imageFiles"
                name="imageFiles"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                onChange={(e) => setNewFiles(Array.from(e.target.files ?? []))}
                className="flex h-auto w-full rounded-control border border-line bg-white px-3 py-1.5 text-sm text-ink transition-colors file:mr-3 file:rounded-control file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-700 focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/25"
              />
            </Field>
            {previews.length > 0 && (
              <ul className="flex flex-wrap gap-3">
                {previews.map((preview) => (
                  <li key={preview.url} className="w-24">
                    <div className="overflow-hidden rounded-control border border-dashed border-brand-500/50 bg-brand-50">
                      <img src={preview.url} alt="" width={96} height={72} className="h-[72px] w-full object-cover" />
                    </div>
                    <p className="mt-1 truncate text-[11px] text-muted" title={preview.name}>
                      {preview.name}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {images.length + newFiles.length === 0 && (
              <p className="flex items-center gap-2 rounded-control border border-dashed border-line bg-surface/60 px-3 py-4 text-sm text-muted">
                <ImagePlus className="size-4" aria-hidden /> No images yet. The first image becomes the cover.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Specifications</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Shown as a table on the product page. Names must be unique.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSpecs((prev) => (prev.length >= 30 ? prev : [...prev, { name: "", value: "" }]))}
              disabled={specs.length >= 30}
            >
              <Plus aria-hidden /> Add row
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {specs.map((row, index) => (
              <div key={index} className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
                <Input
                  aria-label={`Specification ${index + 1} name`}
                  placeholder="Name (e.g. Processor)"
                  value={row.name}
                  maxLength={80}
                  onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)))}
                />
                <Input
                  aria-label={`Specification ${index + 1} value`}
                  placeholder="Value (e.g. Intel Core Ultra 7)"
                  value={row.value}
                  maxLength={300}
                  onChange={(e) => setSpecs((prev) => prev.map((r, i) => (i === index ? { ...r, value: e.target.value } : r)))}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setSpecs((prev) => (prev.length === 1 ? [{ name: "", value: "" }] : prev.filter((_, i) => i !== index)))}
                  aria-label={`Remove specification ${index + 1}`}
                >
                  <Trash2 className="text-danger" aria-hidden />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Organization</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Category" htmlFor="categoryId" error={errors.categoryId}>
              <Select id="categoryId" name="categoryId" required defaultValue={product?.categoryId ?? ""} aria-invalid={Boolean(errors.categoryId)}>
                <option value="" disabled>
                  Choose a category
                </option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Brand" htmlFor="brandId" error={errors.brandId}>
              <Select id="brandId" name="brandId" required defaultValue={product?.brandId ?? ""} aria-invalid={Boolean(errors.brandId)}>
                <option value="" disabled>
                  Choose a brand
                </option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status" htmlFor="status" error={errors.status} hint="Only active products are visible in the store.">
              <Select id="status" name="status" defaultValue={product?.status ?? "DRAFT"}>
                {PRODUCT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0) + s.slice(1).toLowerCase()}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox name="isFeatured" defaultChecked={product?.isFeatured ?? false} className="mt-0.5" />
              <span>
                <span className="font-medium text-navy-900">Featured on the homepage</span>
                <span className="block text-xs text-muted">Featured active products appear in the featured section.</span>
              </span>
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pricing</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Regular price (IDR)" htmlFor="price" error={errors.price}>
              <Input id="price" name="price" type="number" inputMode="numeric" min={1000} step={1000} required defaultValue={product?.price ?? ""} placeholder="4999000" aria-invalid={Boolean(errors.price)} />
            </Field>
            <Field label="Discount price (IDR)" htmlFor="discountPrice" error={errors.discountPrice} hint="Optional. Must be lower than the regular price.">
              <Input id="discountPrice" name="discountPrice" type="number" inputMode="numeric" min={0} step={1000} defaultValue={product?.discountPrice ?? ""} placeholder="Leave empty for no discount" aria-invalid={Boolean(errors.discountPrice)} />
            </Field>
            <Field label="Purchase cost (IDR)" htmlFor="purchasePrice" error={errors.purchasePrice} hint="Internal cost used for margin reports. Never shown to customers.">
              <Input id="purchasePrice" name="purchasePrice" type="number" inputMode="numeric" min={0} step={1000} required defaultValue={product?.purchasePrice ?? ""} aria-invalid={Boolean(errors.purchasePrice)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Warranty &amp; weight</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Warranty (months)" htmlFor="warrantyMonths" error={errors.warrantyMonths}>
              <Input id="warrantyMonths" name="warrantyMonths" type="number" min={0} max={120} required defaultValue={product?.warrantyMonths ?? 12} aria-invalid={Boolean(errors.warrantyMonths)} />
            </Field>
            <Field label="Warranty notes (optional)" htmlFor="warrantyInfo" error={errors.warrantyInfo}>
              <Input id="warrantyInfo" name="warrantyInfo" defaultValue={product?.warrantyInfo ?? ""} maxLength={500} placeholder="Official distributor warranty" />
            </Field>
            <Field label="Weight (grams)" htmlFor="weightGram" error={errors.weightGram} hint="Used for shipping estimates.">
              <Input id="weightGram" name="weightGram" type="number" min={0} max={500000} required defaultValue={product?.weightGram ?? 0} aria-invalid={Boolean(errors.weightGram)} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Stock</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {product && (
              <p className="rounded-control bg-surface px-3 py-2 text-xs text-muted">
                On hand: <span className="font-semibold text-navy-900">{product.onHand}</span> · reserved for open orders: {product.reserved} · available:{" "}
                <span className="font-semibold text-navy-900">{product.available}</span>. Use Inventory to record stock in, stock out or adjustments.
              </p>
            )}
            <Field label="Low stock threshold" htmlFor="minStock" error={errors.minStock} hint="You are alerted when available stock reaches this level.">
              <Input id="minStock" name="minStock" type="number" min={0} max={100000} required defaultValue={product?.minStock ?? 5} aria-invalid={Boolean(errors.minStock)} />
            </Field>
            {!product && (
              <Field label="Initial stock" htmlFor="initialStock" error={errors.initialStock} hint="Recorded as an IN movement with your name.">
                <Input id="initialStock" name="initialStock" type="number" min={0} max={100000} required defaultValue={0} aria-invalid={Boolean(errors.initialStock)} />
              </Field>
            )}
          </CardContent>
        </Card>

        <div className="space-y-3 rounded-card border border-line bg-white p-4">
          <FormFeedback state={state} successText="Product saved." />
          <SubmitButton className="w-full" pendingText="Saving...">
            {isEdit ? "Save changes" : "Create product"}
          </SubmitButton>
          {isEdit && product && (
            <p className="text-center text-xs text-muted">
              Public URL: <span className="font-mono">/products/{product.slug}</span>
            </p>
          )}
        </div>
      </div>
    </form>
  );
}
