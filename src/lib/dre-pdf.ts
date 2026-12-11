import {
  formatBRL,
  formatDateTimeBR,
  formatDateTimeSecondsBR,
} from "@/lib/format";
import {
  buildMultiPagePdfFromJpegs,
  canvasToJpegPage,
  drawMethodVector,
  drawRoundedRect,
  loadLocalImage,
  triggerPdfDownload,
  truncateTextToWidth,
} from "@/lib/pdf-builder";
import type { CourseWithCurriculum, Payment, PaymentLink, Plan, SiteSettings } from "@/types/database";

export type DrePeriodKey = "7d" | "30d" | "90d" | "month" | "all";

export const DRE_PERIOD_LABELS: Record<DrePeriodKey, string> = {
  "7d": "Últimos 7 dias",
  "30d": "Últimos 30 dias",
  "90d": "Últimos 90 dias",
  month: "Este Mês",
  all: "Todo o Período",
};

export function filterPaymentsByDrePeriod(
  payments: Payment[],
  period: DrePeriodKey
): Payment[] {
  const now = new Date();
  return payments.filter((p) => {
    const d = new Date(p.created_at);
    if (period === "7d") return d >= new Date(now.getTime() - 7 * 86400000);
    if (period === "30d") return d >= new Date(now.getTime() - 30 * 86400000);
    if (period === "90d") return d >= new Date(now.getTime() - 90 * 86400000);
    if (period === "month") {
      return (
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear()
      );
    }
    return true;
  });
}

export interface GenerateDrePdfParams {
  settings: SiteSettings;
  payments: Payment[];
  plans?: Plan[];
  courses?: CourseWithCurriculum[];
  paymentLinks?: PaymentLink[];
  periodLabel: string;
  periodSlug?: string;
  gatewayFeePercent?: number;
  taxPercent?: number;
  fixedCostCents?: number;
}

const A4_WIDTH = 1240;
const A4_HEIGHT = 1754;
const PAD_X = 64;
const SHEET_Y = 56;
const SHEET_W = A4_WIDTH - PAD_X * 2;
const SHEET_H = A4_HEIGHT - SHEET_Y * 2;
const INNER_X = PAD_X + 48;
const INNER_W = SHEET_W - 96;
const CONTENT_BOTTOM = SHEET_Y + SHEET_H - 114;

function resolveDreItemTitle(
  pay: Payment,
  plans: Plan[],
  courses: CourseWithCurriculum[],
  paymentLinks: PaymentLink[]
): string {
  return (
    pay.custom_product_name ||
    (pay.plan_id && plans.find((pl) => pl.id === pay.plan_id)?.name) ||
    (pay.course_id && courses.find((c) => c.id === pay.course_id)?.title) ||
    (pay.payment_link_id &&
      paymentLinks.find((l) => l.id === pay.payment_link_id)?.title) ||
    (pay.item_type === "plan"
      ? "Plano / Assinatura"
      : pay.item_type === "custom"
      ? "Link / Produto Avulso"
      : "Curso Avulso")
  );
}

function createSheetCanvas(
  logoImg: HTMLImageElement | null,
  brandName: string,
  periodLabel: string,
  issuedAtText: string,
  subtitleNote: string
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; startY: number } {
  const canvas = document.createElement("canvas");
  canvas.width = A4_WIDTH;
  canvas.height = A4_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Não foi possível inicializar o gerador de PDF do DRE.");
  }

  // Fundo neutro da folha
  ctx.fillStyle = "#f4f4f5";
  ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);

  // Folha A4 branca contornada
  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, PAD_X, SHEET_Y, SHEET_W, SHEET_H, 26);
  ctx.fill();
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Faixa superior executiva preta + verde neon
  ctx.save();
  drawRoundedRect(ctx, PAD_X, SHEET_Y, SHEET_W, SHEET_H, 26);
  ctx.clip();
  ctx.fillStyle = "#09090b";
  ctx.fillRect(PAD_X, SHEET_Y, SHEET_W, 18);
  ctx.fillStyle = "#0be80b";
  ctx.fillRect(PAD_X, SHEET_Y + 18, SHEET_W, 5);
  ctx.restore();

  let cursorY = SHEET_Y + 46;

  // Logo transparente GCP ACADEMY
  if (logoImg && logoImg.naturalWidth > 0) {
    const logoH = 74;
    const logoW = Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * logoH);
    ctx.drawImage(logoImg, INNER_X, cursorY, logoW, logoH);
  } else {
    ctx.fillStyle = "#09090b";
    ctx.font = "800 30px system-ui, -apple-system, sans-serif";
    ctx.fillText(brandName, INNER_X, cursorY + 46);
  }

  // Título formal à direita
  ctx.textAlign = "right";
  ctx.fillStyle = "#09090b";
  ctx.font = "800 26px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `DRE COMPLETO — ${brandName.toUpperCase()}`,
    INNER_X + INNER_W,
    cursorY + 26
  );

  ctx.fillStyle = "#047857";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(subtitleNote, INNER_X + INNER_W, cursorY + 52);

  ctx.fillStyle = "#52525b";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Período: ${periodLabel} · Emitido em ${issuedAtText}`,
    INNER_X + INNER_W,
    cursorY + 76
  );
  ctx.textAlign = "left";

  cursorY += 98;
  ctx.strokeStyle = "#18181b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(INNER_X, cursorY);
  ctx.lineTo(INNER_X + INNER_W, cursorY);
  ctx.stroke();

  return { canvas, ctx, startY: cursorY + 26 };
}

function drawPageFooter(
  ctx: CanvasRenderingContext2D,
  brandName: string,
  supportEmail: string,
  pageNumber: number,
  totalPages: number
) {
  const footerY = SHEET_Y + SHEET_H - 86;
  ctx.fillStyle = "#f4f4f5";
  drawRoundedRect(ctx, INNER_X, footerY, INNER_W, 56, 14);
  ctx.fill();
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#18181b";
  ctx.font = "700 15px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${brandName} · Demonstrativo Gerencial Interno · Suporte: ${supportEmail}`,
    INNER_X + 20,
    footerY + 34
  );

  ctx.textAlign = "right";
  ctx.fillStyle = "#52525b";
  ctx.font = "700 15px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Página ${pageNumber} de ${totalPages}`,
    INNER_X + INNER_W - 20,
    footerY + 34
  );
  ctx.textAlign = "left";
}

function drawTableColumnHeader(ctx: CanvasRenderingContext2D, y: number): number {
  ctx.fillStyle = "#18181b";
  drawRoundedRect(ctx, INNER_X, y, INNER_W, 38, 10);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("DATA / HORA", INNER_X + 14, y + 24);
  ctx.fillText("CLIENTE / CPF", INNER_X + 188, y + 24);
  ctx.fillText("PRODUTO / PLANO / LINK", INNER_X + 492, y + 24);
  ctx.fillText("MEIO", INNER_X + 786, y + 24);
  ctx.textAlign = "right";
  ctx.fillText("VALOR LÍQ.", INNER_X + INNER_W - 14, y + 24);
  ctx.textAlign = "left";

  return y + 42;
}

export async function downloadDrePdf({
  settings,
  payments,
  plans = [],
  courses = [],
  paymentLinks = [],
  periodLabel,
  periodSlug = "periodo",
  gatewayFeePercent = 4.99,
  taxPercent = 6,
  fixedCostCents = 0,
}: GenerateDrePdfParams): Promise<void> {
  const brandName = settings.brand_name || "GCP ACADEMY";
  const supportEmail = settings.support_email || "cursogcp@proton.me";
  const issuedAtText = formatDateTimeSecondsBR(new Date().toISOString());
  const logoImg = await loadLocalImage("/images/gcp-academy-logo.png");

  const approved = [...payments]
    .filter((p) => p.status === "approved")
    .sort(
      (a, b) =>
        new Date(b.paid_at || b.created_at).getTime() -
        new Date(a.paid_at || a.created_at).getTime()
    );
  const refunded = payments.filter((p) => p.status === "refunded");
  const pending = payments.filter((p) => p.status === "pending");
  const cancelled = payments.filter(
    (p) => p.status === "cancelled" || p.status === "rejected"
  );

  // Matemática contábil consistente: Receita Bruta (aprovados + estornados antes dos descontos)
  // menos Cupons (aprovados + estornados) menos Estornos = Receita Líquida Realizada (aprovados líquidos)
  const billedOrders = [...approved, ...refunded];
  const grossBilledCents = billedOrders.reduce(
    (sum, p) => sum + p.amount_cents + (p.discount_cents || 0),
    0
  );
  const couponDiscountsCents = billedOrders.reduce(
    (sum, p) => sum + (p.discount_cents || 0),
    0
  );
  const refundsCents = refunded.reduce((sum, p) => sum + p.amount_cents, 0);
  const netRevenueCents = approved.reduce((sum, p) => sum + p.amount_cents, 0);

  const subscriptionsRevenueCents = approved
    .filter((p) => p.item_type === "plan")
    .reduce((sum, p) => sum + p.amount_cents, 0);
  const coursesRevenueCents = approved
    .filter((p) => p.item_type === "course")
    .reduce((sum, p) => sum + p.amount_cents, 0);
  const customRevenueCents = approved
    .filter((p) => p.item_type === "custom")
    .reduce((sum, p) => sum + p.amount_cents, 0);

  const pixApproved = approved.filter((p) => p.method === "pix");
  const cardApproved = approved.filter((p) => p.method !== "pix");
  const pixRevenueCents = pixApproved.reduce((sum, p) => sum + p.amount_cents, 0);
  const cardRevenueCents = cardApproved.reduce((sum, p) => sum + p.amount_cents, 0);

  const pendingCents = pending.reduce((sum, p) => sum + p.amount_cents, 0);
  const cancelledCents = cancelled.reduce((sum, p) => sum + p.amount_cents, 0);
  const avgTicketCents =
    approved.length > 0 ? Math.round(netRevenueCents / approved.length) : 0;
  const approvalRatePct =
    payments.length > 0 ? Math.round((approved.length / payments.length) * 100) : 0;

  const gatewayFeeCents = Math.round((netRevenueCents * gatewayFeePercent) / 100);
  const taxesCents = Math.round((netRevenueCents * taxPercent) / 100);
  const operatingProfitCents =
    netRevenueCents - gatewayFeeCents - taxesCents - fixedCostCents;
  const marginPercent =
    netRevenueCents > 0
      ? ((operatingProfitCents / netRevenueCents) * 100).toFixed(1)
      : "0.0";

  const canvases: HTMLCanvasElement[] = [];

  // ================= PÁGINA 1: RESUMO EXECUTIVO + TABELA DRE =================
  const page1 = createSheetCanvas(
    logoImg,
    brandName,
    periodLabel,
    issuedAtText,
    "Demonstrativo Gerencial de Resultado do Exercício"
  );
  canvases.push(page1.canvas);
  let ctx = page1.ctx;
  let cursorY = page1.startY;

  // 4 Cards Executivos no topo
  const cardGap = 16;
  const cardW = (INNER_W - cardGap * 3) / 4;
  const kpiCards = [
    {
      label: "RECEITA LÍQUIDA",
      value: formatBRL(netRevenueCents),
      sub: `${approved.length} venda(s) · Ticket ${formatBRL(avgTicketCents)}`,
      accent: "#047857",
      bg: "#ecfdf5",
      border: "#a7f3d0",
    },
    {
      label: "RESULTADO LÍQUIDO",
      value: formatBRL(operatingProfitCents),
      sub: `Margem operacional: ${marginPercent}%`,
      accent: operatingProfitCents >= 0 ? "#09090b" : "#b91c1c",
      bg: "#f4f4f5",
      border: "#d4d4d8",
    },
    {
      label: "EM ABERTO (30 MIN)",
      value: formatBRL(pendingCents),
      sub: `${pending.length} pendente(s) · ${approvalRatePct}% aprovação`,
      accent: "#b45309",
      bg: "#fffbeb",
      border: "#fde68a",
    },
    {
      label: "ESTORNOS & CANC.",
      value: formatBRL(refundsCents),
      sub: `${refunded.length} estorn. · ${cancelled.length} cancel.`,
      accent: "#b91c1c",
      bg: "#fef2f2",
      border: "#fecaca",
    },
  ];

  kpiCards.forEach((card, idx) => {
    const cx = INNER_X + idx * (cardW + cardGap);
    ctx.fillStyle = card.bg;
    drawRoundedRect(ctx, cx, cursorY, cardW, 108, 16);
    ctx.fill();
    ctx.strokeStyle = card.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#52525b";
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(card.label, cx + 16, cursorY + 26);

    ctx.fillStyle = card.accent;
    ctx.font = "800 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(truncateTextToWidth(ctx, card.value, cardW - 32), cx + 16, cursorY + 62);

    ctx.fillStyle = "#52525b";
    ctx.font = "600 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(truncateTextToWidth(ctx, card.sub, cardW - 32), cx + 16, cursorY + 88);
  });

  cursorY += 132;

  // Seção Tabela Contábil do DRE
  ctx.fillStyle = "#09090b";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("1. APURAÇÃO DO RESULTADO DO EXERCÍCIO", INNER_X, cursorY);
  cursorY += 14;

  const dreRows: {
    label: string;
    value: string;
    bg: string;
    color: string;
    bold?: boolean;
    indent?: boolean;
    height?: number;
  }[] = [
    {
      label: "(+) Receita Bruta Faturada (antes de cupons)",
      value: formatBRL(grossBilledCents),
      bg: "#fafafa",
      color: "#09090b",
      bold: true,
    },
    {
      label: "(-) Descontos Concedidos em Cupons",
      value: `- ${formatBRL(couponDiscountsCents)}`,
      bg: "#ffffff",
      color: "#b91c1c",
    },
    {
      label: "(-) Estornos e Reembolsos Realizados",
      value: `- ${formatBRL(refundsCents)}`,
      bg: "#ffffff",
      color: "#b91c1c",
    },
    {
      label: "(=) Receita Líquida Realizada (Caixa)",
      value: formatBRL(netRevenueCents),
      bg: "#ecfdf5",
      color: "#065f46",
      bold: true,
    },
    {
      label: "• Planos e Assinaturas",
      value: formatBRL(subscriptionsRevenueCents),
      bg: "#ffffff",
      color: "#52525b",
      indent: true,
      height: 36,
    },
    {
      label: "• Cursos Avulsos",
      value: formatBRL(coursesRevenueCents),
      bg: "#ffffff",
      color: "#52525b",
      indent: true,
      height: 36,
    },
    {
      label: "• Links Diretos / Produtos Avulsos",
      value: formatBRL(customRevenueCents),
      bg: "#ffffff",
      color: "#52525b",
      indent: true,
      height: 36,
    },
    {
      label: `(-) Taxas Estimadas do Gateway Mercado Pago (${gatewayFeePercent.toFixed(2)}%)`,
      value: `- ${formatBRL(gatewayFeeCents)}`,
      bg: "#ffffff",
      color: "#3f3f46",
    },
    {
      label: `(-) Provisão de Impostos (${taxPercent.toFixed(2)}%)`,
      value: `- ${formatBRL(taxesCents)}`,
      bg: "#ffffff",
      color: "#3f3f46",
    },
  ];

  if (fixedCostCents > 0) {
    dreRows.push({
      label: "(-) Despesas Fixas / Operacionais Informadas",
      value: `- ${formatBRL(fixedCostCents)}`,
      bg: "#ffffff",
      color: "#3f3f46",
    });
  }

  const totalDreTableH =
    dreRows.reduce((s, r) => s + (r.height || 42), 0) + 52;

  ctx.save();
  drawRoundedRect(ctx, INNER_X, cursorY, INNER_W, totalDreTableH, 16);
  ctx.clip();

  let rowY = cursorY;
  dreRows.forEach((row) => {
    const rh = row.height || 42;
    ctx.fillStyle = row.bg;
    ctx.fillRect(INNER_X, rowY, INNER_W, rh);

    ctx.fillStyle = row.color;
    ctx.font = `${row.bold ? "800" : "600"} ${row.indent ? "15px" : "16px"} system-ui, -apple-system, sans-serif`;
    ctx.fillText(row.label, INNER_X + (row.indent ? 36 : 18), rowY + rh / 2 + 5);

    ctx.textAlign = "right";
    ctx.font = `${row.bold ? "800" : "700"} 16px system-ui, -apple-system, sans-serif`;
    ctx.fillText(row.value, INNER_X + INNER_W - 18, rowY + rh / 2 + 5);
    ctx.textAlign = "left";

    ctx.strokeStyle = "#e4e4e7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(INNER_X, rowY + rh);
    ctx.lineTo(INNER_X + INNER_W, rowY + rh);
    ctx.stroke();

    rowY += rh;
  });

  // Linha final Resultado Líquido
  ctx.fillStyle = operatingProfitCents >= 0 ? "#09090b" : "#450a0a";
  ctx.fillRect(INNER_X, rowY, INNER_W, 52);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `(=) RESULTADO LÍQUIDO DO PERÍODO (Margem ${marginPercent}%)`,
    INNER_X + 18,
    rowY + 32
  );
  ctx.textAlign = "right";
  ctx.fillStyle = operatingProfitCents >= 0 ? "#0be80b" : "#fca5a5";
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatBRL(operatingProfitCents), INNER_X + INNER_W - 18, rowY + 33);
  ctx.textAlign = "left";
  ctx.restore();

  // Contorno externo tabela DRE
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, INNER_X, cursorY, INNER_W, totalDreTableH, 16);
  ctx.stroke();

  cursorY += totalDreTableH + 26;

  // Seção 2: Meios de Pagamento & Conversão
  ctx.fillStyle = "#09090b";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("2. COMPOSIÇÃO POR MEIO DE PAGAMENTO & FUNIL", INNER_X, cursorY);
  cursorY += 14;

  const mixGap = 16;
  const mixW = (INNER_W - mixGap * 2) / 3;
  const pixPct =
    netRevenueCents > 0 ? Math.round((pixRevenueCents / netRevenueCents) * 100) : 0;
  const cardPct =
    netRevenueCents > 0 ? Math.round((cardRevenueCents / netRevenueCents) * 100) : 0;

  // Box Pix
  ctx.fillStyle = "#fafafa";
  drawRoundedRect(ctx, INNER_X, cursorY, mixW, 92, 14);
  ctx.fill();
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawMethodVector(ctx, "pix", INNER_X + 32, cursorY + 32);
  ctx.fillStyle = "#52525b";
  ctx.font = "700 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("PIX INSTANTÂNEO", INNER_X + 60, cursorY + 36);
  ctx.fillStyle = "#09090b";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatBRL(pixRevenueCents), INNER_X + 18, cursorY + 72);
  ctx.textAlign = "right";
  ctx.fillStyle = "#047857";
  ctx.font = "700 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${pixApproved.length} pgto(s) (${pixPct}%)`, INNER_X + mixW - 16, cursorY + 72);
  ctx.textAlign = "left";

  // Box Cartão
  const box2X = INNER_X + mixW + mixGap;
  ctx.fillStyle = "#fafafa";
  drawRoundedRect(ctx, box2X, cursorY, mixW, 92, 14);
  ctx.fill();
  ctx.strokeStyle = "#d4d4d8";
  ctx.stroke();
  drawMethodVector(ctx, "credit_card", box2X + 36, cursorY + 32);
  ctx.fillStyle = "#52525b";
  ctx.font = "700 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("CARTÃO DE CRÉDITO", box2X + 68, cursorY + 36);
  ctx.fillStyle = "#09090b";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatBRL(cardRevenueCents), box2X + 18, cursorY + 72);
  ctx.textAlign = "right";
  ctx.fillStyle = "#047857";
  ctx.font = "700 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${cardApproved.length} pgto(s) (${cardPct}%)`, box2X + mixW - 16, cursorY + 72);
  ctx.textAlign = "left";

  // Box Cancelados / Conversão
  const box3X = INNER_X + (mixW + mixGap) * 2;
  ctx.fillStyle = "#fafafa";
  drawRoundedRect(ctx, box3X, cursorY, mixW, 92, 14);
  ctx.fill();
  ctx.strokeStyle = "#d4d4d8";
  ctx.stroke();
  ctx.fillStyle = "#52525b";
  ctx.font = "700 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("CANCELADOS / RECUSADOS", box3X + 18, cursorY + 32);
  ctx.fillStyle = "#991b1b";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatBRL(cancelledCents), box3X + 18, cursorY + 66);
  ctx.fillStyle = "#71717a";
  ctx.font = "600 13px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${cancelled.length} tentativa(s) não concluída(s)`,
    box3X + 18,
    cursorY + 84
  );

  cursorY += 120;

  // Seção 3: Lançamentos Aprovados no Período (com paginação automática A4)
  ctx.fillStyle = "#09090b";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `3. LANÇAMENTOS APROVADOS NO PERÍODO (${approved.length})`,
    INNER_X,
    cursorY
  );
  cursorY += 14;

  if (approved.length === 0) {
    ctx.fillStyle = "#fafafa";
    drawRoundedRect(ctx, INNER_X, cursorY, INNER_W, 74, 14);
    ctx.fill();
    ctx.strokeStyle = "#e4e4e7";
    ctx.stroke();
    ctx.fillStyle = "#71717a";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      "Nenhum pagamento aprovado encontrado dentro do filtro selecionado.",
      INNER_X + 22,
      cursorY + 44
    );
  } else {
    cursorY = drawTableColumnHeader(ctx, cursorY);
    const rowH = 44;

    approved.forEach((pay, index) => {
      if (cursorY + rowH > CONTENT_BOTTOM) {
        const nextPage = createSheetCanvas(
          logoImg,
          brandName,
          periodLabel,
          issuedAtText,
          "Continuação — Lançamentos Aprovados no Período"
        );
        canvases.push(nextPage.canvas);
        ctx = nextPage.ctx;
        cursorY = drawTableColumnHeader(ctx, nextPage.startY);
      }

      if (index % 2 === 1) {
        ctx.fillStyle = "#fafafa";
        ctx.fillRect(INNER_X, cursorY, INNER_W, rowH);
      }

      const itemTitle = resolveDreItemTitle(pay, plans, courses, paymentLinks);
      const clientInfo = pay.customer_cpf
        ? `${pay.customer_name} (${pay.customer_cpf})`
        : pay.customer_name || pay.customer_email;
      const methodLabel =
        pay.method === "pix"
          ? "PIX"
          : pay.method === "subscription"
          ? "ASSIN."
          : "CARTÃO";

      ctx.fillStyle = "#52525b";
      ctx.font = "500 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        formatDateTimeBR(pay.paid_at || pay.created_at),
        INNER_X + 14,
        cursorY + 27
      );

      ctx.fillStyle = "#18181b";
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        truncateTextToWidth(ctx, clientInfo, 286),
        INNER_X + 188,
        cursorY + 27
      );

      ctx.fillStyle = "#3f3f46";
      ctx.font = "600 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        truncateTextToWidth(ctx, itemTitle, 278),
        INNER_X + 492,
        cursorY + 27
      );

      ctx.fillStyle = pay.method === "pix" ? "#0f766e" : "#18181b";
      ctx.font = "700 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(methodLabel, INNER_X + 786, cursorY + 27);

      ctx.textAlign = "right";
      ctx.fillStyle = "#065f46";
      ctx.font = "800 15px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        formatBRL(pay.amount_cents),
        INNER_X + INNER_W - 14,
        cursorY + 27
      );
      ctx.textAlign = "left";

      ctx.strokeStyle = "#e4e4e7";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(INNER_X, cursorY + rowH);
      ctx.lineTo(INNER_X + INNER_W, cursorY + rowH);
      ctx.stroke();

      cursorY += rowH;
    });
  }

  // Carimba rodapé com contagem exata de páginas em todas as folhas geradas
  const totalPages = canvases.length;
  canvases.forEach((canvas, idx) => {
    const pageCtx = canvas.getContext("2d");
    if (pageCtx) {
      drawPageFooter(pageCtx, brandName, supportEmail, idx + 1, totalPages);
    }
  });

  const pdfPages = canvases.map((c) => canvasToJpegPage(c, 0.94));
  const pdfBytes = buildMultiPagePdfFromJpegs(pdfPages);
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const cleanPeriod = periodSlug.replace(/[^a-zA-Z0-9_-]/g, "") || "completo";
  triggerPdfDownload(pdfBytes, `dre-gcp-academy-${cleanPeriod}-${dateTag}.pdf`);
}
