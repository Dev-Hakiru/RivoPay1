import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

const sans = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

// Viewport mobile-first: viewport-fit:cover permite usar env(safe-area-inset-*)
// para respeitar o notch e o indicador de início do iOS em modo standalone (PWA).
export const viewport: Viewport = {
  themeColor: "#07080a",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "RIVO — Vende mais. Gere tudo num só lugar.",
  description:
    "A tua plataforma para vender produtos digitais em Angola. Cria produtos, recebe pagamentos por referência, organiza entregas e acompanha as tuas vendas num só lugar.",
  keywords: [
    "RIVO",
    "produtos digitais",
    "Angola",
    "pagamentos",
    "PayPay",
    "e-commerce",
    "checkout",
  ],
  authors: [{ name: "RIVO Angola" }],
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "RIVO",
  },
  icons: {
    icon: "/rivo-icon.svg",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    title: "RIVO — Vende mais. Gere tudo num só lugar.",
    description:
      "Vende ebooks, cursos e mentorias em Angola com pagamentos por referência e 0% de comissão.",
    siteName: "RIVO",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-AO" className="dark" suppressHydrationWarning>
      <body
        className={`${sans.variable} ${mono.variable} font-sans antialiased bg-background text-foreground`}
      >
        {children}
        <Toaster />
      </body>
    </html>
  );
}
