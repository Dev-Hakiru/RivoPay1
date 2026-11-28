import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  /*
   * A app não usa next/image (apenas <img> e ficheiros estáticos em public/).
   * Desligar o otimizador de imagens elimina a carga do sharp/libvips em
   * runtime — binários nativos pesados e desnecessários aqui.
   */
  images: { unoptimized: true },
  /*
   * Reduz o tamanho do artefacto de deploy (standalone): exclui do file
   * tracing dependências nunca carregadas em runtime.
   */
  outputFileTracingExcludes: {
    "*": [
      "node_modules/typescript/**",
      "node_modules/sharp/**",
      "node_modules/@img/**",
      "node_modules/.prisma/client/query_engine_bg.wasm",
      "node_modules/.prisma/client/query_engine_bg.js",
      "node_modules/.prisma/client/wasm.js",
      "node_modules/.prisma/client/edge*",
      "node_modules/@prisma/client/runtime/*wasm-base64*",
      "node_modules/@prisma/client/runtime/wasm*",
      "node_modules/@prisma/client/runtime/edge*",
      "node_modules/@prisma/client/runtime/index-browser*",
      "skills/**",
      "**/*.map",
    ],
  },
};

export default nextConfig;
