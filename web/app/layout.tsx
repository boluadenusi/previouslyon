import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { NewsTicker } from "@/components/NewsTicker";
import { SiteHeader } from "@/components/SiteHeader";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";
// self-hosted (no runtime call to Google): headlines + body from the halftone press pack
import "@fontsource-variable/oswald";
import "@fontsource-variable/source-serif-4";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: `${SITE_NAME}: ${SITE_TAGLINE} Top five leagues, domestic cups and Europe since 2016.`,
};

export const viewport: Viewport = { themeColor: "#14243a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="content-grid min-h-dvh grid-rows-[auto_auto_1fr_auto]">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:inset-bs-2 focus:start-2 focus:z-30 focus:rounded-sm focus:bg-accent focus:px-3 focus:py-2 focus:text-on-accent">
          Skip to content
        </a>
        <SiteHeader />
        <NewsTicker />
        <main id="main" className="pbe-16">{children}</main>
        <footer className="breakout flex flex-wrap items-center justify-between gap-3 border-bs border-line py-6 text-sm text-muted">
          <span>
            <span className="font-display tracking-wide text-text uppercase">{SITE_NAME}</span>
            {" "}· Top five leagues, their cups and Europe, since August 2016
          </span>
          <nav aria-label="footer" className="flex flex-wrap gap-x-4 gap-y-2">
            <Link href="/" className="hover:text-text">Ask a question</Link>
            <Link href="/how-it-works" className="hover:text-text">How it works</Link>
            <Link href="/suggest" className="hover:text-text">Suggest one</Link>
            <a href="https://buymeamalt.com/@boluadenusi" target="_blank" rel="noopener noreferrer" className="text-accent hover:text-text">
              Buy me a malt
            </a>
            <a href="https://x.com/boluadenusi" target="_blank" rel="noopener noreferrer" className="hover:text-text">
              Boluwatife on X
            </a>
          </nav>
        </footer>
      </body>
    </html>
  );
}
