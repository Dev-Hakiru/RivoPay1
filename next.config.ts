import fs from "fs";
import path from "path";
import type { NextConfig } from "next";

// Salvaguarda: se a variável DATABASE_URL herdada do ambiente aponta para o
// SQLite antigo (file:) — ou não existe — mas o .env do projeto já define o
// Supabase (postgres://), o valor do .env tem prioridade. Evita que arranques
// com ambiente contaminado rebentem o Prisma ("URL must start with postgresql://").
if (!process.env.DATABASE_URL?.startsWith("postgres")) {
  try {
    const envPath = path.join(process.cwd(), ".env");
    if (fs.existsSync(envPath)) {
      const match = fs
        .readFileSync(envPath, "utf8")
        .match(/^DATABASE_URL="?([^"\n]+)"?/m);
      if (match && match[1].startsWith("postgres")) {
        process.env.DATABASE_URL = match[1];
      }
    }
  } catch {
    // nunca bloquear o arranque por causa da salvaguarda
  }
}

const nextConfig: NextConfig = {
  // "standalone" serves self-hosted deploys (VPS/Z.ai). Netlify's Next runtime
  // packages the build itself and ignores standalone output, so it's skipped
  // there to keep the bundle clean.
  output: process.env.NETLIFY ? undefined : "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // Hide the floating "N" dev-tools badge that overlaps the footer links on mobile.
  devIndicators: false,
  // 🔒 SEGURANÇA [VULN-HEADERS]: cabeçalhos de segurança em todas as rotas
  // (Lei 15). CSP rigoroso fica documentado para fase 2 — exigiria nonces
  // para os scripts inline do Next e testes de regressão visual.
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
