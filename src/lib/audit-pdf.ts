import {
  AUDIT_CATEGORY_LABELS,
  describeAuditLogPt,
} from "@/lib/audit-pt";
import type { AuditLogEntry } from "@/lib/cloudflare/audit";
import { formatDateTimeSecondsBR } from "@/lib/format";
import {
  buildMultiPagePdfFromJpegs,
  canvasToJpegPage,
  drawRoundedRect,
  loadLocalImage,
  triggerPdfDownload,
  truncateTextToWidth,
  wrapTextLines,
  type PdfJpegPage,
} from "@/lib/pdf-builder";

const A4_WIDTH = 1240;
const A4_HEIGHT = 1754;
const MARGIN_X = 68;
const CONTENT_W = A4_WIDTH - MARGIN_X * 2;

export async function downloadAuditPdf(params: {
  logs: AuditLogEntry[];
  filterLabel: string;
  brandName?: string;
}): Promise<void> {
  const brand = params.brandName || "GCP ACADEMY";
  const logoImg = await loadLocalImage("/images/gcp-academy-logo.png");
  const pages: PdfJpegPage[] = [];

  const createPageCanvas = (pageNum: number) => {
    const canvas = document.createElement("canvas");
    canvas.width = A4_WIDTH;
    canvas.height = A4_HEIGHT;
    const ctx = canvas.getContext("2d")!;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, A4_WIDTH, A4_HEIGHT);

    // Cabeçalho
    ctx.fillStyle = "#09090b";
    ctx.fillRect(0, 0, A4_WIDTH, pageNum === 1 ? 190 : 108);

    ctx.fillStyle = "#0be80b";
    ctx.fillRect(0, pageNum === 1 ? 186 : 104, A4_WIDTH, 4);

    if (logoImg) {
      const logoH = pageNum === 1 ? 56 : 40;
      const logoW = Math.round((logoImg.width / logoImg.height) * logoH);
      ctx.drawImage(logoImg, MARGIN_X, pageNum === 1 ? 30 : 28, logoW, logoH);
    }

    ctx.fillStyle = "#0be80b";
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("AUDITORIA GERAL · LGPD", A4_WIDTH - MARGIN_X, 46);

    ctx.fillStyle = "#e4e4e7";
    ctx.font = "16px sans-serif";
    ctx.fillText(
      `Emitido em ${formatDateTimeSecondsBR(new Date().toISOString())}`,
      A4_WIDTH - MARGIN_X,
      74
    );

    if (pageNum === 1) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText(`${brand} — Relatório Oficial de Auditoria`, MARGIN_X, 132);

      ctx.fillStyle = "#a1a1aa";
      ctx.font = "18px sans-serif";
      ctx.fillText(
        `Filtro: ${params.filterLabel} · ${params.logs.length} registro(s) documentado(s)`,
        MARGIN_X,
        164
      );
    }

    ctx.textAlign = "left";
    return { canvas, ctx, cursorY: pageNum === 1 ? 226 : 140 };
  };

  let pageNum = 1;
  let current = createPageCanvas(pageNum);

  const finalizePage = async () => {
    const { ctx, canvas } = current;
    ctx.fillStyle = "#71717a";
    ctx.font = "15px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      `${brand} · Registro imutável de auditoria (Cloudflare D1) · Página ${pageNum}`,
      A4_WIDTH / 2,
      A4_HEIGHT - 36
    );
    ctx.textAlign = "left";
    pages.push(await canvasToJpegPage(canvas, 0.9));
  };

  if (params.logs.length === 0) {
    current.ctx.fillStyle = "#52525b";
    current.ctx.font = "20px sans-serif";
    current.ctx.fillText(
      "Nenhum evento de auditoria registrado para o filtro selecionado.",
      MARGIN_X,
      current.cursorY + 30
    );
  } else {
    for (const log of params.logs) {
      const pt = describeAuditLogPt(log);
      const catLabel = AUDIT_CATEGORY_LABELS[log.category] || log.category;
      const dateStr = formatDateTimeSecondsBR(log.created_at);
      const actorLine = [
        log.actor_email ? `Responsável: ${log.actor_email}` : null,
        `Perfil: ${pt.rolePt}`,
        log.ip_address ? `IP: ${log.ip_address}` : null,
      ]
        .filter(Boolean)
        .join("  ·  ");

      current.ctx.font = "16px sans-serif";
      const detailLines = pt.detailsPt
        ? wrapTextLines(current.ctx, pt.detailsPt, CONTENT_W - 44).slice(0, 4)
        : [];

      const cardH = 88 + (detailLines.length > 0 ? detailLines.length * 22 + 12 : 0);

      if (current.cursorY + cardH > A4_HEIGHT - 84) {
        await finalizePage();
        pageNum++;
        current = createPageCanvas(pageNum);
      }

      const { ctx } = current;
      const y = current.cursorY;

      ctx.fillStyle = "#fafafa";
      ctx.strokeStyle = "#e4e4e7";
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, cardH, 12);
      ctx.fill();
      ctx.stroke();

      // Badge Categoria + Título em Português
      ctx.fillStyle = "#18181b";
      ctx.font = "bold 14px sans-serif";
      const badgeText = catLabel.toUpperCase();
      const badgeW = ctx.measureText(badgeText).width + 20;
      drawRoundedRect(ctx, MARGIN_X + 18, y + 16, badgeW, 24, 6);
      ctx.fill();

      ctx.fillStyle = "#0be80b";
      ctx.fillText(badgeText, MARGIN_X + 28, y + 33);

      ctx.fillStyle = "#09090b";
      ctx.font = "bold 20px sans-serif";
      const titleText = truncateTextToWidth(
        ctx,
        pt.titlePt,
        CONTENT_W - badgeW - 230
      );
      ctx.fillText(titleText, MARGIN_X + 28 + badgeW, y + 34);

      ctx.fillStyle = "#52525b";
      ctx.font = "15px sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(dateStr, A4_WIDTH - MARGIN_X - 18, y + 33);
      ctx.textAlign = "left";

      // Linha de responsável / perfil / IP
      ctx.fillStyle = "#3f3f46";
      ctx.font = "16px sans-serif";
      ctx.fillText(
        truncateTextToWidth(ctx, actorLine, CONTENT_W - 36),
        MARGIN_X + 18,
        y + 66
      );

      // Detalhes traduzidos
      if (detailLines.length > 0) {
        ctx.fillStyle = "#52525b";
        ctx.font = "15px sans-serif";
        detailLines.forEach((line, idx) => {
          ctx.fillText(line, MARGIN_X + 18, y + 92 + idx * 22);
        });
      }

      current.cursorY += cardH + 14;
    }
  }

  await finalizePage();
  const pdfBytes = buildMultiPagePdfFromJpegs(pages);
  triggerPdfDownload(
    pdfBytes,
    `auditoria-gcp-${new Date().toISOString().slice(0, 10)}.pdf`
  );
}
