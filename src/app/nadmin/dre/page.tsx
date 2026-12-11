import { redirect } from "next/navigation";
import { DrePrintClient } from "@/components/admin/DrePrintClient";
import { getAdminDashboardData } from "@/lib/data";

export const dynamic = "force-dynamic";

function filterByPeriod(createdAt: string, period: string): boolean {
  const date = new Date(createdAt);
  const now = new Date();
  if (period === "7d") return date >= new Date(now.getTime() - 7 * 86400000);
  if (period === "30d") return date >= new Date(now.getTime() - 30 * 86400000);
  if (period === "90d") return date >= new Date(now.getTime() - 90 * 86400000);
  if (period === "month") {
    return (
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear()
    );
  }
  return true;
}

export default async function AdminDrePage({
  searchParams,
}: {
  searchParams: Promise<{
    period?: string;
    fee?: string;
    tax?: string;
    fixed?: string;
  }>;
}) {
  const data = await getAdminDashboardData();
  if (!data) {
    redirect("/nadmin/login?next=/nadmin/dre");
  }

  const params = await searchParams;
  const period = params.period || "month";
  const periodLabels: Record<string, string> = {
    "7d": "Últimos 7 dias",
    "30d": "Últimos 30 dias",
    "90d": "Últimos 90 dias",
    month: "Mês Atual",
    all: "Todo o Período",
  };

  const filteredPayments = data.payments.filter((p) =>
    filterByPeriod(p.created_at, period)
  );

  const gatewayFeePercent = Number(params.fee || "4.99") || 0;
  const taxPercent = Number(params.tax || "6") || 0;
  const fixedCostCents = Math.round((Number(params.fixed || "0") || 0) * 100);

  return (
    <DrePrintClient
      settings={data.settings}
      payments={filteredPayments}
      periodLabel={periodLabels[period] || "Mês Atual"}
      gatewayFeePercent={gatewayFeePercent}
      taxPercent={taxPercent}
      fixedCostCents={fixedCostCents}
    />
  );
}
