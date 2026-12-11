import Image from "next/image";
import Link from "next/link";

interface BrandLogoProps {
  href?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function BrandLogo({ href = "/", size = "md", className = "" }: BrandLogoProps) {
  const sizes = {
    sm: { w: 112, h: 42, cls: "h-9 w-auto" },
    md: { w: 144, h: 54, cls: "h-11 w-auto" },
    lg: { w: 190, h: 72, cls: "h-16 w-auto" },
  }[size];

  const img = (
    <Image
      src="/images/gcp-academy-logo.png"
      alt="GCP Academy"
      width={sizes.w}
      height={sizes.h}
      priority
      className={`${sizes.cls} object-contain ${className}`}
    />
  );

  if (!href) return img;
  return (
    <Link href={href} className="inline-flex items-center shrink-0 focus:outline-none">
      {img}
    </Link>
  );
}
