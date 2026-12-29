import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toast";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap", weight: ["500", "600", "700", "800"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "Voltora — Electronics for work, study, and play",
    template: "%s | Voltora",
  },
  description:
    "Shop laptops, smartphones, monitors, components and accessories at Voltora. Secure payments, tracked delivery across Indonesia, and a 14-day return window.",
  openGraph: {
    title: "Voltora — Electronics for work, study, and play",
    description: "Laptops, smartphones, monitors, components and accessories with tracked delivery across Indonesia.",
    type: "website",
    locale: "en_ID",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable}`}>
      <body className="min-h-screen bg-white font-sans text-ink antialiased">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
