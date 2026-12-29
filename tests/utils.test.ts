import { describe, expect, it } from "vitest";
import { buildQuery, formatDate, formatIDR, initials, parsePage, slugify, truncate } from "@/lib/utils";

describe("formatting helpers", () => {
  it("formats whole rupiah without decimals", () => {
    const formatted = formatIDR(1_250_000);
    expect(formatted).toMatch(/^Rp\s?1\.250\.000$/);
    expect(formatIDR(10.6)).toMatch(/^Rp\s?11$/);
  });

  it("formats dates in Jakarta time", () => {
    expect(formatDate(new Date("2026-06-15T18:30:00.000Z"))).toBe("16 Jun 2026");
    expect(formatDate(null)).toBe("-");
  });

  it("builds query strings while skipping empty values", () => {
    expect(buildQuery({ q: "laptop", page: undefined, category: "" })).toBe("?q=laptop");
    expect(buildQuery({ q: "a b", category: "gaming" })).toBe("?q=a+b&category=gaming");
    expect(buildQuery({})).toBe("");
  });
});

describe("text helpers", () => {
  it("slugifies accents, punctuation and whitespace", () => {
    expect(slugify("ASUS ROG Strix G16 (2026) — RTX 5070")).toBe("asus-rog-strix-g16-2026-rtx-5070");
    expect(slugify("Café Crème")).toBe("cafe-creme");
    expect(slugify("  ---  ")).toBe("");
  });

  it("truncates with an ellipsis only when needed", () => {
    expect(truncate("short", 10)).toBe("short");
    expect(truncate("a very long product name", 10)).toBe("a very lo…");
  });

  it("derives two-letter initials", () => {
    expect(initials("Budi Santoso")).toBe("BS");
    expect(initials("siti")).toBe("S");
    expect(initials("  Rizky   Pratama  Wijaya ")).toBe("RP");
  });

  it("sanitises page numbers", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage(["-2"])).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("999999")).toBe(10_000);
    expect(parsePage(undefined)).toBe(1);
  });
});
