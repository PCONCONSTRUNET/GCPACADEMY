import { redirect } from "next/navigation";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import { getAdminDashboardData } from "@/lib/data";

export const dynamic = "force-dynamic";

function resolveOAuthFeedback(
  mpConnected?: string,
  mpError?: string
): { type: "success" | "error"; message: string } | null {
  if (mpConnected === "1") {
    return {
      type: "success",
      message:
        "Conta Mercado Pago conectada com sucesso! Token de cobrança, renovação automática e Public Key já estão ativos.",
    };
  }
  if (!mpError) return null;

  const map: Record<string, string> = {
    missing_app_credentials:
      "Informe o Client ID e o Client Secret do aplicativo Mercado Pago nas credenciais abaixo antes de conectar.",
    preview_mode:
      "O fluxo OAuth real requer o Supabase conectado ao ambiente.",
    invalid_state:
      "Sessão de autorização expirada. Clique em 'Conectar com o Mercado Pago' novamente.",
    oauth_denied:
      "Conexão cancelada ou não autorizada no Mercado Pago.",
  };

  return {
    type: "error",
    message: map[mpError] || `Erro na conexão OAuth: ${mpError}`,
  };
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    mp_connected?: string;
    mp_error?: string;
  }>;
}) {
  const [data, params] = await Promise.all([
    getAdminDashboardData(),
    searchParams,
  ]);

  if (!data) {
    redirect("/nadmin/login?next=/nadmin");
  }

  const initialTab =
    params.tab === "gateway" ||
    params.tab === "finance" ||
    params.tab === "clients" ||
    params.tab === "refunds" ||
    params.tab === "members_area" ||
    params.tab === "push" ||
    params.tab === "audit" ||
    params.tab === "settings"
      ? params.tab
      : "overview";

  return (
    <AdminDashboardClient
      isPreviewMode={data.isPreviewMode}
      currentAdmin={data.currentAdmin}
      settings={data.settings}
      plans={data.plans}
      courses={data.courses}
      members={data.members}
      subscriptions={data.subscriptions}
      enrollments={data.enrollments}
      payments={data.payments}
      coupons={data.coupons}
      broadcasts={data.broadcasts}
      lessonProgress={data.lessonProgress}
      refundRequests={data.refundRequests}
      profileChangeRequests={data.profileChangeRequests}
      paymentReminders={data.paymentReminders}
      socialLinks={data.socialLinks}
      paymentLinks={data.paymentLinks}
      auditLogs={data.auditLogs}
      gatewaySecretStatus={data.gatewaySecretStatus}
      initialTab={initialTab}
      initialOAuthFeedback={resolveOAuthFeedback(
        params.mp_connected,
        params.mp_error
      )}
    />
  );
}
