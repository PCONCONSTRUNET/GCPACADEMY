import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Área do Aluno | GCP ACADEMY",
  manifest: "/membros/manifest.webmanifest",
};

export default function MembersLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
