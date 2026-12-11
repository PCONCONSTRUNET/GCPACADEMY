import { CheckoutClient } from "@/components/CheckoutClient";
import { getActivePlans, getPublishedCoursesWithCurriculum } from "@/lib/data";
import { getPublicGatewayConfig } from "@/lib/gateway-config";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; slug?: string }>;
}) {
  const params = await searchParams;
  const [plans, courses, gatewayConfig, supabase] = await Promise.all([
    getActivePlans(),
    getPublishedCoursesWithCurriculum(),
    getPublicGatewayConfig(),
    createClient(),
  ]);

  let initialUser: {
    email: string;
    fullName: string;
    phone: string | null;
    cpf: string | null;
  } | null = null;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user?.email) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, phone, cpf")
        .eq("id", user.id)
        .maybeSingle();

      initialUser = {
        email: user.email,
        fullName: profile?.full_name || "",
        phone: profile?.phone || null,
        cpf: profile?.cpf || null,
      };
    }
  }

  const initialType = params.type === "course" ? "course" : "plan";
  const initialSlug =
    params.slug ||
    (initialType === "plan" ? plans[1]?.slug || plans[0]?.slug || "" : courses[0]?.slug || "");

  return (
    <CheckoutClient
      plans={plans}
      courses={courses}
      initialType={initialType}
      initialSlug={initialSlug}
      initialUser={initialUser}
      mpPublicKey={gatewayConfig.mp_public_key}
      gatewayConfig={gatewayConfig}
    />
  );
}
