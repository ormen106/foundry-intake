import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the dev-mode badge so demo recordings look like the real thing.
  devIndicators: false,
  // Ship the build-time demo database with every server function (Vercel).
  outputFileTracingIncludes: { "/**": ["./data/demo.db"] },
  // Native database drivers load their binaries at run time.
  serverExternalPackages: ["better-sqlite3", "libsql"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
