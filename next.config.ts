import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM + filesystem code; keep it as a native Node dependency
  // instead of bundling it into the server build.
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    serverActions: {
      // Avatar uploads are limited to 2 MB in the app; leave room for
      // multipart/form-data overhead.
      bodySizeLimit: "4mb",
    },
  },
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
