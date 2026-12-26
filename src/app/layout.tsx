import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Manrope, Sora } from "next/font/google";
import "./globals.css";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const sora = Sora({ variable: "--font-sora", subsets: ["latin"], weight: ["600", "700"] });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: { default: "Twiggy Genie", template: "%s · Twiggy Genie" },
  description: "Order food from any AI assistant over MCP, with allergen, diet and budget guardrails.",
};

export const viewport: Viewport = { themeColor: "#fff8ef" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${manrope.variable} ${sora.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-ground text-ink">{children}</body>
    </html>
  );
}
