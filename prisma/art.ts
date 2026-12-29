import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export const SAMPLE_IMAGE_NOTE = "Sample illustration";

interface Palette {
  bg: string;
  device: string;
  deviceAlt: string;
  accent: string;
  soft: string;
  ink: string;
}

const PALETTES: Palette[] = [
  { bg: "#EEF3FA", device: "#0B1F3F", deviceAlt: "#12305E", accent: "#1A5FF5", soft: "#DCE8FF", ink: "#5B6B82" },
  { bg: "#F5F7FB", device: "#12305E", deviceAlt: "#0B1F3F", accent: "#1A5FF5", soft: "#C9DBFF", ink: "#5B6B82" },
];

function keys(x: number, y: number, cols: number, rows: number, gap: number, w: number, h: number, fill: string) {
  let out = "";
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out += `<rect x="${x + c * (w + gap)}" y="${y + r * (h + gap)}" width="${w}" height="${h}" rx="5" fill="${fill}" opacity="${r === 0 ? 0.9 : 0.55}"/>`;
    }
  }
  return out;
}

function glyph(categorySlug: string, variant: 0 | 1, c: Palette): string {
  switch (categorySlug) {
    case "smartphones":
      if (variant === 0) {
        return `
          <rect x="290" y="170" width="220" height="440" rx="38" fill="${c.device}"/>
          <rect x="304" y="188" width="192" height="404" rx="26" fill="${c.accent}"/>
          <rect x="330" y="216" width="140" height="86" rx="12" fill="${c.bg}" opacity="0.9"/>
          <rect x="330" y="322" width="100" height="14" rx="7" fill="${c.bg}" opacity="0.9"/>
          <rect x="330" y="350" width="140" height="14" rx="7" fill="${c.bg}" opacity="0.55"/>
          <rect x="330" y="396" width="66" height="66" rx="12" fill="${c.device}" opacity="0.3"/>
          <rect x="410" y="396" width="60" height="66" rx="12" fill="${c.device}" opacity="0.3"/>
          <rect x="330" y="490" width="140" height="44" rx="22" fill="${c.device}" opacity="0.3"/>
          <rect x="370" y="178" width="60" height="10" rx="5" fill="${c.device}"/>`;
      }
      return `
          <rect x="270" y="160" width="260" height="450" rx="42" fill="${c.deviceAlt}"/>
          <rect x="306" y="200" width="140" height="140" rx="30" fill="${c.device}"/>
          <circle cx="350" cy="244" r="24" fill="${c.soft}"/>
          <circle cx="350" cy="244" r="10" fill="${c.device}"/>
          <circle cx="402" cy="244" r="24" fill="${c.accent}"/>
          <circle cx="402" cy="244" r="10" fill="${c.soft}"/>
          <circle cx="350" cy="296" r="24" fill="${c.accent}"/>
          <circle cx="350" cy="296" r="10" fill="${c.soft}"/>
          <circle cx="402" cy="296" r="12" fill="${c.soft}" opacity="0.8"/>
          <rect x="312" y="520" width="176" height="12" rx="6" fill="${c.soft}" opacity="0.35"/>
          <rect x="312" y="548" width="90" height="12" rx="6" fill="${c.soft}" opacity="0.2"/>`;
    case "laptops":
      if (variant === 0) {
        return `
          <rect x="200" y="210" width="400" height="270" rx="18" fill="${c.device}"/>
          <rect x="220" y="230" width="360" height="230" rx="10" fill="${c.accent}"/>
          <rect x="244" y="254" width="150" height="86" rx="8" fill="${c.bg}" opacity="0.88"/>
          <rect x="244" y="354" width="110" height="12" rx="6" fill="${c.bg}" opacity="0.8"/>
          <rect x="244" y="378" width="180" height="12" rx="6" fill="${c.bg}" opacity="0.5"/>
          <rect x="414" y="254" width="142" height="90" rx="8" fill="${c.device}" opacity="0.3"/>
          <rect x="414" y="360" width="142" height="80" rx="8" fill="${c.device}" opacity="0.3"/>
          <path d="M140 480 H660 L704 544 H96 Z" fill="${c.device}"/>
          <rect x="332" y="502" width="136" height="10" rx="5" fill="${c.bg}" opacity="0.45"/>`;
      }
      return `
          <g transform="rotate(-7 400 380)">
            <rect x="150" y="190" width="500" height="320" rx="22" fill="${c.deviceAlt}"/>
            <rect x="174" y="214" width="452" height="272" rx="12" fill="${c.accent}"/>
            <rect x="204" y="246" width="200" height="24" rx="8" fill="${c.bg}" opacity="0.9"/>
            <rect x="204" y="288" width="280" height="18" rx="8" fill="${c.bg}" opacity="0.7"/>
            <rect x="204" y="322" width="150" height="18" rx="8" fill="${c.bg}" opacity="0.7"/>
            <rect x="204" y="392" width="390" height="60" rx="12" fill="${c.device}" opacity="0.35"/>
            <rect x="204" y="392" width="250" height="60" rx="12" fill="${c.bg}" opacity="0.55"/>
          </g>
          <path d="M110 560 H690 L716 596 H84 Z" fill="${c.device}"/>`;
    case "desktop-computers":
      if (variant === 0) {
        return `
          <rect x="160" y="220" width="140" height="340" rx="20" fill="${c.device}"/>
          <circle cx="230" cy="280" r="28" fill="${c.accent}"/>
          <circle cx="230" cy="280" r="10" fill="${c.bg}"/>
          <rect x="190" y="350" width="80" height="10" rx="5" fill="${c.soft}" opacity="0.5"/>
          <rect x="190" y="376" width="80" height="10" rx="5" fill="${c.soft}" opacity="0.3"/>
          <rect x="190" y="480" width="80" height="14" rx="7" fill="${c.accent}" opacity="0.7"/>
          <rect x="340" y="190" width="310" height="220" rx="18" fill="${c.device}"/>
          <rect x="356" y="206" width="278" height="170" rx="8" fill="${c.accent}"/>
          <rect x="380" y="230" width="150" height="80" rx="10" fill="${c.bg}" opacity="0.85"/>
          <rect x="380" y="326" width="220" height="14" rx="7" fill="${c.bg}" opacity="0.55"/>
          <rect x="480" y="410" width="30" height="80" fill="${c.device}"/>
          <rect x="420" y="486" width="150" height="18" rx="9" fill="${c.device}"/>`;
      }
      return `
          <rect x="170" y="200" width="340" height="240" rx="18" fill="${c.device}"/>
          <rect x="188" y="218" width="304" height="184" rx="8" fill="${c.accent}"/>
          <circle cx="340" cy="310" r="56" fill="${c.bg}" opacity="0.85"/>
          <circle cx="340" cy="310" r="24" fill="${c.accent}"/>
          <rect x="325" y="436" width="30" height="70" fill="${c.device}"/>
          <rect x="260" y="502" width="160" height="18" rx="9" fill="${c.device}"/>
          <rect x="540" y="240" width="120" height="300" rx="20" fill="${c.deviceAlt}"/>
          <rect x="565" y="272" width="70" height="70" rx="14" fill="${c.bg}" opacity="0.18"/>
          <circle cx="600" cy="430" r="20" fill="${c.accent}"/>
          <rect x="565" y="480" width="70" height="10" rx="5" fill="${c.soft}" opacity="0.4"/>`;
    case "pc-components":
      if (variant === 0) {
        return `
          <rect x="150" y="290" width="500" height="196" rx="24" fill="${c.device}"/>
          <rect x="186" y="250" width="428" height="14" rx="7" fill="${c.accent}"/>
          <circle cx="282" cy="388" r="64" fill="${c.deviceAlt}"/>
          <circle cx="282" cy="388" r="48" fill="${c.accent}"/>
          <circle cx="282" cy="388" r="16" fill="${c.bg}"/>
          <circle cx="518" cy="388" r="64" fill="${c.deviceAlt}"/>
          <circle cx="518" cy="388" r="48" fill="${c.accent}"/>
          <circle cx="518" cy="388" r="16" fill="${c.bg}"/>
          <rect x="356" y="360" width="88" height="14" rx="7" fill="${c.soft}" opacity="0.5"/>
          <rect x="356" y="390" width="60" height="14" rx="7" fill="${c.soft}" opacity="0.3"/>
          <rect x="330" y="492" width="140" height="30" rx="8" fill="${c.device}"/>
          <rect x="352" y="522" width="96" height="40" rx="4" fill="${c.soft}" opacity="0.7"/>`;
      }
      return `
          <rect x="250" y="230" width="300" height="300" rx="28" fill="${c.device}"/>
          <rect x="310" y="290" width="180" height="180" rx="16" fill="${c.accent}"/>
          <rect x="348" y="328" width="104" height="104" rx="12" fill="${c.bg}" opacity="0.9"/>
          <g stroke="${c.device}" stroke-width="10" stroke-linecap="round">
            <line x1="290" y1="270" x2="230" y2="270"/><line x1="290" y1="320" x2="230" y2="320"/><line x1="290" y1="370" x2="230" y2="370"/><line x1="290" y1="420" x2="230" y2="420"/><line x1="290" y1="470" x2="230" y2="470"/>
            <line x1="510" y1="270" x2="570" y2="270"/><line x1="510" y1="320" x2="570" y2="320"/><line x1="510" y1="370" x2="570" y2="370"/><line x1="510" y1="420" x2="570" y2="420"/><line x1="510" y1="470" x2="570" y2="470"/>
          </g>`;
    case "monitors":
      if (variant === 0) {
        return `
          <rect x="140" y="180" width="520" height="310" rx="22" fill="${c.device}"/>
          <rect x="162" y="202" width="476" height="250" rx="10" fill="${c.accent}"/>
          <rect x="190" y="232" width="180" height="96" rx="10" fill="${c.bg}" opacity="0.88"/>
          <rect x="190" y="350" width="250" height="14" rx="7" fill="${c.bg}" opacity="0.8"/>
          <rect x="190" y="378" width="160" height="14" rx="7" fill="${c.bg}" opacity="0.5"/>
          <rect x="400" y="232" width="210" height="170" rx="10" fill="${c.device}" opacity="0.32"/>
          <rect x="372" y="490" width="56" height="64" fill="${c.device}"/>
          <rect x="272" y="552" width="256" height="20" rx="10" fill="${c.device}"/>`;
      }
      return `
          <rect x="110" y="200" width="580" height="290" rx="24" fill="${c.deviceAlt}"/>
          <rect x="134" y="224" width="532" height="228" rx="10" fill="${c.accent}"/>
          <g fill="${c.bg}">
            <rect x="170" y="356" width="46" height="62" rx="8" opacity="0.8"/>
            <rect x="236" y="310" width="46" height="108" rx="8" opacity="0.9"/>
            <rect x="302" y="270" width="46" height="148" rx="8" opacity="0.75"/>
            <rect x="368" y="300" width="46" height="118" rx="8" opacity="0.9"/>
            <rect x="434" y="252" width="46" height="166" rx="8" opacity="0.75"/>
            <rect x="500" y="282" width="46" height="136" rx="8" opacity="0.9"/>
            <rect x="566" y="330" width="46" height="88" rx="8" opacity="0.7"/>
          </g>
          <rect x="372" y="490" width="56" height="64" fill="${c.deviceAlt}"/>
          <rect x="272" y="552" width="256" height="20" rx="10" fill="${c.deviceAlt}"/>`;
    case "printers":
      if (variant === 0) {
        return `
          <rect x="250" y="180" width="300" height="150" rx="10" fill="${c.bg}" stroke="${c.device}" stroke-width="12"/>
          <rect x="200" y="300" width="400" height="200" rx="26" fill="${c.device}"/>
          <rect x="236" y="336" width="160" height="24" rx="12" fill="${c.accent}"/>
          <circle cx="548" cy="348" r="14" fill="${c.soft}" opacity="0.8"/>
          <circle cx="500" cy="348" r="14" fill="${c.accent}"/>
          <rect x="250" y="420" width="300" height="130" rx="10" fill="${c.bg}" stroke="${c.device}" stroke-width="12"/>
          <rect x="276" y="452" width="240" height="10" rx="5" fill="${c.ink}" opacity="0.5"/>
          <rect x="276" y="480" width="190" height="10" rx="5" fill="${c.ink}" opacity="0.4"/>
          <rect x="276" y="508" width="220" height="10" rx="5" fill="${c.ink}" opacity="0.3"/>`;
      }
      return `
          <rect x="220" y="320" width="360" height="190" rx="28" fill="${c.deviceAlt}"/>
          <rect x="260" y="200" width="280" height="140" rx="10" fill="${c.bg}" stroke="${c.deviceAlt}" stroke-width="12"/>
          <rect x="260" y="440" width="280" height="110" rx="10" fill="${c.bg}" stroke="${c.deviceAlt}" stroke-width="12"/>
          <rect x="290" y="470" width="220" height="10" rx="5" fill="${c.ink}" opacity="0.5"/>
          <rect x="290" y="498" width="160" height="10" rx="5" fill="${c.ink}" opacity="0.3"/>
          <circle cx="510" cy="378" r="16" fill="${c.accent}"/>
          <path d="M400 150 Q440 110 480 150" fill="none" stroke="${c.accent}" stroke-width="14" stroke-linecap="round"/>
          <path d="M368 170 Q440 96 512 170" fill="none" stroke="${c.accent}" stroke-width="14" stroke-linecap="round" opacity="0.55"/>`;
    case "computer-accessories":
      if (variant === 0) {
        return `
          <path d="M306 250 C306 160 494 160 494 250 L494 470 C494 580 306 580 306 470 Z" fill="${c.device}"/>
          <path d="M306 250 C306 160 494 160 494 250 L494 312 H306 Z" fill="${c.accent}"/>
          <rect x="393" y="186" width="14" height="40" rx="7" fill="${c.bg}" opacity="0.8"/>
          <rect x="393" y="238" width="14" height="56" rx="7" fill="${c.bg}"/>
          <rect x="356" y="480" width="88" height="14" rx="7" fill="${c.soft}" opacity="0.3"/>`;
      }
      return `
          <rect x="124" y="290" width="552" height="210" rx="28" fill="${c.deviceAlt}"/>
          ${keys(162, 326, 8, 3, 12, 52, 38, c.bg)}
          <rect x="300" y="452" width="200" height="22" rx="11" fill="${c.accent}"/>`;
    case "gaming-devices":
      if (variant === 0) {
        return `
          <path d="M250 306 C296 244 504 244 550 306 C626 336 664 486 590 516 C542 534 500 462 468 440 H332 C300 462 258 534 210 516 C136 486 174 336 250 306 Z" fill="${c.device}"/>
          <rect x="290" y="352" width="26" height="82" rx="8" fill="${c.soft}"/>
          <rect x="262" y="380" width="82" height="26" rx="8" fill="${c.accent}"/>
          <circle cx="498" cy="372" r="19" fill="${c.accent}"/>
          <circle cx="540" cy="412" r="19" fill="${c.soft}" opacity="0.85"/>
          <circle cx="460" cy="414" r="19" fill="${c.soft}" opacity="0.55"/>
          <circle cx="400" cy="400" r="14" fill="${c.deviceAlt}"/>
          <circle cx="366" cy="400" r="14" fill="${c.deviceAlt}"/>`;
      }
      return `
          <path d="M220 430 C220 250 580 250 580 430" fill="none" stroke="${c.device}" stroke-width="46" stroke-linecap="round"/>
          <rect x="180" y="390" width="120" height="190" rx="52" fill="${c.deviceAlt}"/>
          <rect x="500" y="390" width="120" height="190" rx="52" fill="${c.deviceAlt}"/>
          <rect x="208" y="424" width="64" height="122" rx="32" fill="${c.accent}"/>
          <rect x="528" y="424" width="64" height="122" rx="32" fill="${c.accent}"/>
          <path d="M470 560 Q400 600 330 560" fill="none" stroke="${c.device}" stroke-width="14" stroke-linecap="round"/>`;
    case "networking-devices":
      if (variant === 0) {
        return `
          <line x1="290" y1="420" x2="232" y2="258" stroke="${c.device}" stroke-width="20" stroke-linecap="round"/>
          <line x1="510" y1="420" x2="568" y2="258" stroke="${c.device}" stroke-width="20" stroke-linecap="round"/>
          <rect x="220" y="410" width="360" height="120" rx="28" fill="${c.device}"/>
          <rect x="260" y="448" width="90" height="12" rx="6" fill="${c.accent}"/>
          <circle cx="540" cy="470" r="12" fill="${c.soft}"/>
          <circle cx="506" cy="470" r="12" fill="${c.accent}"/>
          <path d="M310 230 Q400 150 490 230" fill="none" stroke="${c.accent}" stroke-width="18" stroke-linecap="round"/>
          <path d="M340 262 Q400 204 460 262" fill="none" stroke="${c.accent}" stroke-width="18" stroke-linecap="round" opacity="0.65"/>
          <circle cx="400" cy="292" r="14" fill="${c.accent}"/>`;
      }
      return `
          <rect x="150" y="420" width="150" height="120" rx="24" fill="${c.device}"/>
          <rect x="325" y="250" width="150" height="120" rx="24" fill="${c.deviceAlt}"/>
          <rect x="500" y="420" width="150" height="120" rx="24" fill="${c.device}"/>
          <circle cx="225" cy="480" r="20" fill="${c.accent}"/>
          <circle cx="400" cy="310" r="20" fill="${c.accent}"/>
          <circle cx="575" cy="480" r="20" fill="${c.accent}"/>
          <g stroke="${c.accent}" stroke-width="12" stroke-linecap="round" stroke-dasharray="4 20">
            <line x1="270" y1="430" x2="345" y2="360"/>
            <line x1="530" y1="430" x2="455" y2="360"/>
          </g>`;
    case "electronic-home-appliances":
      if (variant === 0) {
        return `
          <circle cx="400" cy="410" r="200" fill="${c.device}"/>
          <circle cx="400" cy="410" r="150" fill="${c.deviceAlt}"/>
          <circle cx="400" cy="410" r="70" fill="${c.accent}"/>
          <circle cx="400" cy="410" r="26" fill="${c.bg}"/>
          <rect x="350" y="180" width="100" height="56" rx="24" fill="${c.accent}"/>
          <rect x="380" y="196" width="40" height="16" rx="8" fill="${c.bg}" opacity="0.8"/>
          <circle cx="316" cy="326" r="12" fill="${c.soft}" opacity="0.6"/>
          <circle cx="484" cy="326" r="12" fill="${c.soft}" opacity="0.6"/>`;
      }
      return `
          <rect x="270" y="220" width="260" height="360" rx="44" fill="${c.deviceAlt}"/>
          <rect x="300" y="430" width="200" height="120" rx="26" fill="${c.accent}"/>
          <rect x="350" y="404" width="100" height="34" rx="16" fill="${c.deviceAlt}"/>
          <rect x="326" y="276" width="148" height="52" rx="16" fill="${c.bg}" opacity="0.9"/>
          <circle cx="356" cy="302" r="12" fill="${c.accent}"/>
          <rect x="384" y="294" width="66" height="16" rx="8" fill="${c.ink}" opacity="0.5"/>
          <circle cx="400" cy="244" r="10" fill="${c.accent}"/>`;
    default:
      return `<rect x="250" y="250" width="300" height="260" rx="32" fill="${c.device}"/><circle cx="400" cy="380" r="70" fill="${c.accent}"/>`;
  }
}

export function productArtSvg(categorySlug: string, variant: 0 | 1, categoryName = ""): string {
  const c = PALETTES[variant];
  const g = glyph(categorySlug, variant, c);
  const transform = variant === 0 ? "" : `transform="rotate(-4 400 400)"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800" role="img" aria-label="${escapeXml(categoryName || categorySlug)} ${SAMPLE_IMAGE_NOTE.toLowerCase()}">
  <rect width="800" height="800" fill="${c.bg}"/>
  <circle cx="640" cy="150" r="130" fill="${c.soft}" opacity="0.55"/>
  <circle cx="120" cy="650" r="90" fill="${c.soft}" opacity="0.4"/>
  <g ${transform}>${g}</g>
  <text x="40" y="758" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="${c.ink}">${SAMPLE_IMAGE_NOTE}</text>
  <text x="760" y="758" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="${c.ink}">${escapeXml(categoryName)}</text>
</svg>
`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface ArtCategory {
  slug: string;
  name: string;
}

export function writeCatalogArt(products: { slug: string; categorySlug: string }[], categories: ArtCategory[]): number {
  const dir = path.join(process.cwd(), "public", "products");
  mkdirSync(dir, { recursive: true });
  let count = 0;
  for (const category of categories) {
    writeFileSync(path.join(dir, `category-${category.slug}.svg`), productArtSvg(category.slug, 0, `${category.name} category`), "utf8");
    count += 1;
  }
  for (const product of products) {
    const category = categories.find((c) => c.slug === product.categorySlug);
    for (const variant of [0, 1] as const) {
      const file = `${product.slug}-${variant === 0 ? "a" : "b"}.svg`;
      writeFileSync(path.join(dir, file), productArtSvg(product.categorySlug, variant, category?.name ?? ""), "utf8");
      count += 1;
    }
  }
  return count;
}
