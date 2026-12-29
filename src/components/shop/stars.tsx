import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function Stars({ rating, count, className, size = "sm" }: { rating: number; count?: number; className?: string; size?: "sm" | "md" }) {
  const rounded = Math.round(rating);
  const iconClass = size === "md" ? "size-4" : "size-3.5";
  return (
    <span className={cn("inline-flex items-center gap-1", className)} aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
      <span className="inline-flex items-center gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            className={cn(iconClass, n <= rounded ? "fill-amber-400 text-amber-400" : "fill-transparent text-line")}
            strokeWidth={1.75}
          />
        ))}
      </span>
      {count !== undefined && (
        <span className="text-xs text-muted">
          {rating > 0 ? rating.toFixed(1) : "New"}
          {count > 0 ? ` (${count})` : ""}
        </span>
      )}
    </span>
  );
}
