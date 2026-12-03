import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  serverExternalPackages: [
    "better-sqlite3",
    "@prisma/adapter-better-sqlite3",
    "@napi-rs/canvas",
    "sharp",
    "archiver",
    "pdfjs-dist",
  ],
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/better-sqlite3/build/Release/*.node",
      "./node_modules/.pnpm/better-sqlite3*/node_modules/better-sqlite3/build/Release/*.node",
      "./node_modules/.pnpm/@img+sharp*/node_modules/@img/sharp*/lib/**/*",
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
