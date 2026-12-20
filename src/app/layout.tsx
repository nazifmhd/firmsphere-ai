import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

const sans = localFont({ src: "../../node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2", variable: "--font-public", weight: "100 900", display: "swap" });
const serif = localFont({ src: "../../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2", variable: "--font-source", weight: "200 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Veltrane Associates · FirmSphere", template: "%s · FirmSphere" },
  description: "Clients, matters, mandates and the people behind them, in one workspace.",
  robots: { index: false, follow: false },
  icons: { icon: "/icon.svg" },
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = { themeColor: "#0e1b2c", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${sans.variable} ${serif.variable}`}>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
