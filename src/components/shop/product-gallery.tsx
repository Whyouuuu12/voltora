"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export function ProductGallery({ images, name }: { images: { url: string; alt: string }[]; name: string }) {
  const [active, setActive] = useState(0);
  if (images.length === 0) {
    return <div className="flex aspect-[4/3] items-center justify-center rounded-card border border-line bg-surface text-sm text-muted">No image available</div>;
  }
  const current = images[Math.min(active, images.length - 1)]!;
  return (
    <div>
      <div className="overflow-hidden rounded-card border border-line bg-brand-50">
        <img src={current.url} alt={current.alt || name} width={800} height={600} className="aspect-[4/3] w-full object-cover" />
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Product images">
          {images.map((image, index) => (
            <button
              key={image.url}
              type="button"
              role="tab"
              aria-selected={index === active}
              aria-label={`Show image ${index + 1} of ${images.length}`}
              onClick={() => setActive(index)}
              className={cn(
                "overflow-hidden rounded-control border-2 bg-brand-50 transition-colors",
                index === active ? "border-brand-500" : "border-line hover:border-navy-900/30",
              )}
            >
              <img src={image.url} alt="" width={96} height={72} className="h-16 w-20 object-cover" />
            </button>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-muted">Sample illustration of the product. Actual unit appearance may vary.</p>
    </div>
  );
}
