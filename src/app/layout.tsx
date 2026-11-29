import type { Metadata } from "next";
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
  keywords: ["RIVO", "produtos digitais", "Angola", "PayPay", "E-Kwanza", "Multicaixa Express", "checkout"],
  openGraph: {
    title: "RIVO — Vende mais. Gere tudo num só lugar.",
    description: "Cria produtos, recebe pagamentos por referência e acompanha as tuas vendas. Tudo numa única plataforma.",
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
    <html lang="pt" className="dark" suppressHydrationWarning>
      <body className={`${inter.variable} ${manrope.variable} antialiased bg-background text-foreground selection-red`}>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
