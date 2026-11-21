import type { NextConfig } from "next";

// Everything the site loads is its own (fonts, icons, share images). Next's bootstrap scripts are
// inline, hence 'unsafe-inline'; dev mode also needs eval for fast refresh.
// shortcut: inline scripts allowed, upgrade to per-request nonces if user content is ever rendered as HTML.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // the engine is a workspace package shipped as TypeScript source
  transpilePackages: ["@previouslyon/engine"],
  serverExternalPackages: ["pg"],
  // the share-image route reads these fonts from disk; make sure they ship with it on Vercel
  outputFileTracingIncludes: { "/api/og/[scenario]": ["./assets/*.woff"] },
};

export default nextConfig;
