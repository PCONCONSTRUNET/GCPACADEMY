import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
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
        src: "/images/gcp-academy-logo.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
