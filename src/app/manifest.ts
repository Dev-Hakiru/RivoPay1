import type { MetadataRoute } from "next";

// Manifesto PWA da RIVO: permite «Adicionar ao ecrã principal» em modo
// standalone, com o tema dark (#07080a) e o ícone quadrado da marca.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "RIVO — Vende produtos digitais em Angola",
    short_name: "RIVO",
    description:
      "Cria produtos digitais, recebe pagamentos por referência em kwanzas e entrega automaticamente. Tudo num só painel, sem comissões.",
    start_url: "/",
    display: "standalone",
    background_color: "#07080a",
    theme_color: "#07080a",
    lang: "pt-AO",
    dir: "ltr",
    icons: [
      {
        src: "/rivo-icon.svg",
        type: "image/svg+xml",
        sizes: "any",
        purpose: "any",
      },
    ],
  };
}
