import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Roboto_Slab } from "next/font/google";
import { AuthSessionKeeper } from "@/components/AuthSessionKeeper";
import { OneSignalInit } from "@/components/OneSignalInit";
import { PwaManifestSync } from "@/components/PwaManifestSync";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
});

const robotoSlab = Roboto_Slab({
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  variable: "--font-slab",
});

export const metadata: Metadata = {
  title: "GCP ACADEMY | Formação Técnica & Carreira de Mecânico",
  description:
    "Plataforma de cursos e treinamento prático para mecânicos automotivos. Especialista TSI, VAG, Diesel, Híbridos e Elétricos com mais de 10 anos de oficina.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "GCP ACADEMY",
  },
  icons: {
    icon: "/images/gcp-academy-logo.png",
    apple: "/images/gcp-academy-logo.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" className={`${plusJakarta.variable} ${robotoSlab.variable}`}>
      <body className="min-h-screen bg-white text-zinc-900 antialiased">
        <PwaManifestSync />
        <OneSignalInit />
        <AuthSessionKeeper />
        {children}
      </body>
    </html>
  );
}
