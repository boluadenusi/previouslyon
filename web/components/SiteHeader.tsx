"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "@/lib/site";
import { RewindMark, Wordmark } from "./Logo";

/** Floating translucent bar: name on the left, the two secondary actions on the right. */
export function SiteHeader() {
  const path = usePathname();
  const link = "press whitespace-nowrap rounded-sm px-2 py-2 text-sm font-semibold font-display tracking-wide uppercase sm:px-3";
  return (
    <header className="breakout sticky inset-bs-3 z-50 mbs-3">
      <nav aria-label="main"
           className="flex items-center justify-between gap-2 rounded-lg border border-line/70 bg-bg/75 ps-3 pe-1 py-2 backdrop-blur-md sm:ps-4 sm:pe-2">
        <Link href="/" aria-current={path === "/" ? "page" : undefined}
              aria-label={SITE_NAME} className="press flex items-center gap-1.5">
          {/* full wordmark where it fits; the rewind tile alone on narrow phones */}
          <RewindMark className="logo-mark" />
          <Wordmark className="logo-mark logo-words" />
        </Link>
        <div className="flex items-center gap-1">
          <Link href="/surprise" prefetch={false} className={`${link} text-accent hover:bg-accent hover:text-on-accent`}>
            surprise me
          </Link>
          <Link href="/suggest" aria-current={path === "/suggest" ? "page" : undefined}
                className={`${link} text-muted hover:text-text aria-[current=page]:text-text`}>
            suggest
          </Link>
        </div>
      </nav>
    </header>
  );
}
