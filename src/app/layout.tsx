import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RIVO — Vende mais. Gere tudo num só lugar.",
  description:
    "A plataforma para vender produtos digitais em Angola. Cria produtos, recebe pagamentos por referência e gere as tuas vendas sem comissão por venda.",
  keywords: ["RIVO", "produtos digitais", "Angola", "PayPay", "E-Kwanza", "checkout"],
  openGraph: {
    title: "RIVO — Vende mais. Gere tudo num só lugar.",
    description: "Cria produtos, recebe pagamentos por referência e acompanha as tuas vendas. Tudo numa única plataforma.",
    siteName: "RIVO",
    type: "website",
  },
  // PWA instalavel (adicionar à tela principal) + Web Push estilo app.
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "RIVO",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt" className="dark" suppressHydrationWarning>
      <body className={`${inter.variable} ${manrope.variable} antialiased bg-background text-foreground selection-red`}>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
