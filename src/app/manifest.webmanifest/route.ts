import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json(
    {
      id: "/",
      name: "GCP ACADEMY",
      short_name: "GCP ACADEMY",
      description:
        "Plataforma de cursos e treinamento prático para mecânicos automotivos.",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#09090b",
      lang: "pt-BR",
      icons: [
        {
          src: "/images/pwa-icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/images/pwa-icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable",
        },
      ],
    },
    {
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    }
  );
}
