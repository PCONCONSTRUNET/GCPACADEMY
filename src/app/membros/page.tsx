import { redirect } from "next/navigation";
import { MemberPortalClient } from "@/components/MemberPortalClient";
import { getMemberPortalData } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [params, data] = await Promise.all([searchParams, getMemberPortalData()]);

  if (!data) {
    redirect("/membros/login?next=/membros");
  }

  return (
    <MemberPortalClient
      isPreviewMode={data.isPreviewMode}
      settings={data.settings}
      profile={data.profile}
      courses={data.courses}
      plans={data.plans}
      subscriptions={data.subscriptions}
      payments={data.payments}
      progress={data.progress}
      broadcasts={data.broadcasts}
      refundRequests={data.refundRequests}
      profileChangeRequests={data.profileChangeRequests}
      unlockedCourseIds={data.unlockedCourseIds}
      initialTab={params.tab}
    />
  );
}
