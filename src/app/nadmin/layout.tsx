import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Painel Admin | GCP ACADEMY",
  manifest: "/nadmin/manifest.webmanifest",
};

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
