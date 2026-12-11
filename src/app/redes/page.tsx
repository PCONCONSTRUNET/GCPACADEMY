import { RedesClient } from "@/components/RedesClient";
import { getActiveSocialLinks, getSiteSettings } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function RedesPage() {
  const [settings, links] = await Promise.all([
    getSiteSettings(),
    getActiveSocialLinks(),
  ]);

  return <RedesClient settings={settings} links={links} />;
}
