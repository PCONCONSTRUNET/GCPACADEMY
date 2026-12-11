import {
  formatBRL,
  formatDateTimeSecondsBR,
} from "@/lib/format";
import {
  buildMultiPagePdfFromJpegs,
  canvasToJpegPage,
  drawMethodVector,
  drawRoundedRect,
  loadLocalImage,
  triggerPdfDownload,
  wrapTextLines,
} from "@/lib/pdf-builder";
import type { PaymentMethod } from "@/types/database";

export interface PaymentReceiptDetails {
  paymentId: string;
  gatewayProvider: string;
  gatewayLive: boolean;
  gatewayTransactionId: string | null;
  externalReference: string | null;
  authorizationCode: string | null;
  e2eTransactionId: string | null;
  payerBankName: string | null;
  ticketUrl: string | null;
  status: string;
  statusDetail: string | null;
  amountCents: number;
  originalAmountCents: number;
  discountCents: number;
  couponCode: string | null;
  currency: string;
  method: PaymentMethod;
  gatewayMethodId: string | null;
  gatewayMethodType: string | null;
  installments: number;
  cardLastFour: string | null;
  statementDescriptor: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  gatewayStatus?: string | null;
  gatewayStatusDetail?: string | null;
  itemType: "plan" | "course" | "custom";
  itemTitle: string;
  customerName: string;
  customerEmail: string;
  customerDocumentMasked: string | null;
  issuerBrand: string;
  issuerEmail: string;
  issuerAddress: string;
}

export function getReceiptStatusMeta(status: string) {
  switch (status) {
    case "approved":
      return {
        label: "APROVADO",
        bg: "#ecfdf5",
        border: "#6ee7b7",
        text: "#065f46",
      };
    case "pending":
    case "in_process":
      return {
        label: "PENDENTE",
        bg: "#fffbeb",
        border: "#fcd34d",
        text: "#92400e",
      };
    case "refunded":
      return {
        label: "ESTORNADO",
        bg: "#f4f4f5",
        border: "#d4d4d8",
        text: "#3f3f46",
      };
    case "cancelled":
      return {
        label: "CANCELADO",
        bg: "#fef2f2",
        border: "#fca5a5",
        text: "#991b1b",
      };
    case "rejected":
      return {
        label: "RECUSADO",
        bg: "#fef2f2",
        border: "#fca5a5",
        text: "#991b1b",
      };
    default:
      return {
        label: status.toUpperCase(),
        bg: "#fef2f2",
        border: "#fca5a5",
        text: "#991b1b",
      };
  }
}

export function formatGatewayMethodText(receipt: PaymentReceiptDetails): string {
  if (receipt.method === "pix" || receipt.gatewayMethodId === "pix") {
    return "Pix (Transferência Instantânea)";
  }
  const brand = receipt.gatewayMethodId
    ? receipt.gatewayMethodId.toUpperCase()
    : receipt.method === "subscription"
    ? "ASSINATURA RECORRENTE"
    : "CARTÃO DE CRÉDITO";
  const last4 = receipt.cardLastFour ? ` •••• ${receipt.cardLastFour}` : "";
  const inst =
    receipt.installments && receipt.installments > 1
      ? ` · ${receipt.installments}x`
      : receipt.method !== "subscription"
      ? " · À vista"
      : "";
  return `${brand}${last4}${inst}`;
}

export async function downloadPaymentReceiptPdf(
  receipt: PaymentReceiptDetails
): Promise<void> {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Não foi possível inicializar o gerador de PDF.");
  }

  // Fundo limpo estilo documento financeiro
  ctx.fillStyle = "#f4f4f5";
  ctx.fillRect(0, 0, width, height);

  // Cartão folha principal A4
  const padX = 72;
  const sheetY = 64;
  const sheetW = width - padX * 2;
  const sheetH = height - sheetY * 2;

  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, padX, sheetY, sheetW, sheetH, 28);
  ctx.fill();
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Faixa superior escura com acento neon da marca
  ctx.save();
  drawRoundedRect(ctx, padX, sheetY, sheetW, sheetH, 28);
  ctx.clip();
  ctx.fillStyle = "#09090b";
  ctx.fillRect(padX, sheetY, sheetW, 18);
  ctx.fillStyle = "#0be80b";
  ctx.fillRect(padX, sheetY + 18, sheetW, 6);
  ctx.restore();

  // Cabeçalho com Logo oficial do projeto + título formal
  const logoImg = await loadLocalImage("/images/gcp-academy-logo.png");
  const innerX = padX + 56;
  const innerW = sheetW - 112;
  let cursorY = sheetY + 62;

  if (logoImg && logoImg.naturalWidth > 0) {
    const logoH = 88;
    const logoW = Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * logoH);
    ctx.drawImage(logoImg, innerX, cursorY, logoW, logoH);
  } else {
    ctx.fillStyle = "#09090b";
    ctx.font = "800 34px system-ui, -apple-system, sans-serif";
    ctx.fillText(receipt.issuerBrand, innerX, cursorY + 52);
  }

  // Título e carimbo à direita
  ctx.textAlign = "right";
  ctx.fillStyle = "#09090b";
  ctx.font = "800 30px system-ui, -apple-system, sans-serif";
  ctx.fillText("COMPROVANTE DE PAGAMENTO", innerX + innerW, cursorY + 34);

  ctx.fillStyle = "#71717a";
  ctx.font = "600 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Emitido em ${formatDateTimeSecondsBR(new Date().toISOString())}`,
    innerX + innerW,
    cursorY + 66
  );

  // Selo do gateway
  const gwTag = receipt.gatewayLive
    ? `✓ Verificado ao vivo no gateway ${receipt.gatewayProvider}`
    : `Gateway: ${receipt.gatewayProvider} · Registro oficial do pedido`;
  ctx.fillStyle = receipt.gatewayLive ? "#047857" : "#52525b";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(gwTag, innerX + innerW, cursorY + 94);
  ctx.textAlign = "left";

  cursorY += 126;

  // Linha divisória forte
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, cursorY);
  ctx.lineTo(innerX + innerW, cursorY);
  ctx.stroke();

  cursorY += 40;

  // Bloco Destaque Valor + Status + Método
  const statusMeta = getReceiptStatusMeta(receipt.status);
  ctx.fillStyle = "#fafafa";
  drawRoundedRect(ctx, innerX, cursorY, innerW, 210, 22);
  ctx.fill();
  ctx.strokeStyle = "#d4d4d8";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Valor pago
  ctx.fillStyle = "#71717a";
  ctx.font = "700 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("VALOR DA TRANSAÇÃO", innerX + 36, cursorY + 46);

  ctx.fillStyle = "#09090b";
  ctx.font = "800 58px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatBRL(receipt.amountCents), innerX + 36, cursorY + 114);

  if (receipt.discountCents > 0) {
    ctx.fillStyle = "#047857";
    ctx.font = "700 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      `Original ${formatBRL(receipt.originalAmountCents)} · Desconto ${formatBRL(
        receipt.discountCents
      )}${receipt.couponCode ? ` (Cupom ${receipt.couponCode})` : ""}`,
      innerX + 36,
      cursorY + 146
    );
  }

  // Método com ícone vetorial
  const methodY = cursorY + (receipt.discountCents > 0 ? 178 : 162);
  drawMethodVector(ctx, receipt.method, innerX + 54, methodY - 5);
  ctx.fillStyle = "#27272a";
  ctx.font = "700 21px system-ui, -apple-system, sans-serif";
  ctx.fillText(formatGatewayMethodText(receipt), innerX + 88, methodY + 2);

  // Pill de status à direita
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  const badgeTextW = ctx.measureText(statusMeta.label).width;
  const badgeW = badgeTextW + 52;
  const badgeH = 48;
  const badgeX = innerX + innerW - badgeW - 36;
  const badgeY = cursorY + 34;

  ctx.fillStyle = statusMeta.bg;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
  ctx.fill();
  ctx.strokeStyle = statusMeta.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = statusMeta.text;
  ctx.textAlign = "center";
  ctx.fillText(statusMeta.label, badgeX + badgeW / 2, badgeY + 31);
  ctx.textAlign = "left";

  if (receipt.statusDetail) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#52525b";
    ctx.font = "600 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(receipt.statusDetail, innerX + innerW - 36, badgeY + 78);
    ctx.textAlign = "left";
  }

  cursorY += 252;

  // Seções detalhadas
  const drawSectionHeader = (title: string) => {
    ctx.fillStyle = "#09090b";
    ctx.font = "800 19px system-ui, -apple-system, sans-serif";
    ctx.fillText(title.toUpperCase(), innerX, cursorY);
    cursorY += 14;
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(innerX, cursorY);
    ctx.lineTo(innerX + innerW, cursorY);
    ctx.stroke();
    cursorY += 32;
  };

  const drawRow = (label: string, value: string, mono = false) => {
    ctx.fillStyle = "#71717a";
    ctx.font = "600 19px system-ui, -apple-system, sans-serif";
    ctx.fillText(label, innerX, cursorY);

    ctx.fillStyle = "#09090b";
    ctx.font = mono
      ? "700 19px ui-monospace, SFMono-Regular, Consolas, monospace"
      : "700 20px system-ui, -apple-system, sans-serif";

    const maxValW = innerW * 0.58;
    const lines = wrapTextLines(ctx, value || "—", maxValW);
    ctx.textAlign = "right";
    lines.forEach((line, idx) => {
      ctx.fillText(line, innerX + innerW, cursorY + idx * 27);
    });
    ctx.textAlign = "left";

    const rowAdvance = Math.max(1, lines.length) * 27 + 16;
    cursorY += rowAdvance - 6;

    ctx.strokeStyle = "#f4f4f5";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(innerX, cursorY);
    ctx.lineTo(innerX + innerW, cursorY);
    ctx.stroke();
    cursorY += 28;
  };

  drawSectionHeader("Dados da Transação e Gateway");
  drawRow("Produto / Serviço", receipt.itemTitle);
  drawRow(
    "Data e Horário do Pedido",
    formatDateTimeSecondsBR(receipt.createdAt)
  );
  drawRow(
    "Data e Horário da Confirmação",
    receipt.paidAt
      ? formatDateTimeSecondsBR(receipt.paidAt)
      : receipt.cancelledAt
      ? `Cancelado em ${formatDateTimeSecondsBR(receipt.cancelledAt)}`
      : "Aguardando confirmação"
  );
  if (receipt.cancellationReason) {
    drawRow("Motivo / Retorno Gateway", receipt.cancellationReason);
  }
  drawRow("Gateway de Pagamento", receipt.gatewayProvider);
  drawRow(
    "ID da Transação (Gateway)",
    receipt.gatewayTransactionId || "Registro interno / Sandbox",
    true
  );
  drawRow("ID Interno do Pedido", receipt.paymentId, true);
  if (receipt.e2eTransactionId) {
    drawRow("ID EndToEnd / Transação Pix", receipt.e2eTransactionId, true);
  }
  if (receipt.authorizationCode) {
    drawRow("Código de Autorização", receipt.authorizationCode, true);
  }
  if (receipt.payerBankName) {
    drawRow("Instituição Pagadora", receipt.payerBankName);
  }
  if (receipt.statementDescriptor) {
    drawRow("Identificação na Fatura", receipt.statementDescriptor);
  }

  cursorY += 16;
  drawSectionHeader("Dados do Pagador");
  drawRow("Nome Completo", receipt.customerName || "Aluno");
  drawRow("E-mail", receipt.customerEmail);
  if (receipt.customerDocumentMasked) {
    drawRow("CPF / Documento", receipt.customerDocumentMasked, true);
  }

  cursorY += 16;
  drawSectionHeader("Beneficiário / Emissor");
  drawRow("Plataforma", receipt.issuerBrand);
  drawRow("E-mail de Suporte", receipt.issuerEmail);
  if (receipt.issuerAddress) {
    drawRow("Endereço", receipt.issuerAddress);
  }

  // Rodapé de autenticação no fundo da folha A4
  const footerY = sheetY + sheetH - 122;
  ctx.fillStyle = "#f4f4f5";
  drawRoundedRect(ctx, innerX, footerY, innerW, 82, 16);
  ctx.fill();
  ctx.strokeStyle = "#e4e4e7";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#18181b";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Documento emitido eletronicamente por ${receipt.issuerBrand}`,
    innerX + 24,
    footerY + 34
  );
  ctx.fillStyle = "#52525b";
  ctx.font = "500 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `Referência: ${receipt.externalReference || receipt.paymentId} · Direito legal de arrependimento de 7 dias conforme CDC.`,
    innerX + 24,
    footerY + 60
  );

  // Exporta JPEG nítido e empacota em PDF A4 padrão
  const pdfBytes = buildMultiPagePdfFromJpegs([canvasToJpegPage(canvas, 0.94)]);

  const shortRef = (receipt.gatewayTransactionId || receipt.paymentId)
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 14);
  const filename = `comprovante-gcp-academy-${shortRef || "pagamento"}.pdf`;

  triggerPdfDownload(pdfBytes, filename);
}
