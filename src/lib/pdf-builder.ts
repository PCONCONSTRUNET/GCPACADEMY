import type { PaymentMethod } from "@/types/database";

export interface PdfJpegPage {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
}

export function loadLocalImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";

  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return "—";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export function drawMethodVector(
  ctx: CanvasRenderingContext2D,
  method: PaymentMethod,
  cx: number,
  cy: number
) {
  if (method === "pix") {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#14b8a6";
    drawRoundedRect(ctx, -13, -13, 26, 26, 6);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(6, 0);
    ctx.moveTo(0, -6);
    ctx.lineTo(0, 6);
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.fillStyle = "#18181b";
  drawRoundedRect(ctx, cx - 18, cy - 12, 36, 24, 5);
  ctx.fill();
  ctx.fillStyle = "#0be80b";
  ctx.fillRect(cx - 18, cy - 5, 36, 5);
  ctx.fillStyle = "#e4e4e7";
  ctx.fillRect(cx - 13, cy + 4, 12, 3);
  ctx.restore();
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function canvasToJpegPage(
  canvas: HTMLCanvasElement,
  quality = 0.94
): PdfJpegPage {
  const jpegDataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = jpegDataUrl.split(",")[1] || "";
  return {
    jpegBytes: base64ToUint8Array(base64),
    width: canvas.width,
    height: canvas.height,
  };
}

export function buildMultiPagePdfFromJpegs(pages: PdfJpegPage[]): Uint8Array {
  const safePages = pages.length > 0 ? pages : [];
  if (safePages.length === 0) {
    throw new Error("Nenhuma página gerada para o PDF.");
  }

  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  let currentOffset = 0;

  const pushBytes = (bytes: Uint8Array) => {
    parts.push(bytes);
    currentOffset += bytes.length;
  };
  const pushStr = (text: string) => pushBytes(encoder.encode(text));

  // Header PDF-1.4 com marcador binário padrão
  pushBytes(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3,
      0xcf, 0xd3, 0x0a,
    ])
  );

  const offsets: number[] = [];
  const pageObjIds = safePages.map((_, i) => 3 + i * 3);

  // Obj 1: Catalog
  offsets.push(currentOffset);
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // Obj 2: Pages
  offsets.push(currentOffset);
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds
      .map((id) => `${id} 0 R`)
      .join(" ")}] /Count ${safePages.length} >>\nendobj\n`
  );

  // Cada página A4: Obj Page + Obj Image + Obj Content Stream
  safePages.forEach((page, i) => {
    const pageObjId = 3 + i * 3;
    const imgObjId = 4 + i * 3;
    const contentObjId = 5 + i * 3;

    offsets.push(currentOffset);
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /XObject << /Im0 ${imgObjId} 0 R >> /ProcSet [/PDF /ImageC] >> /MediaBox [0 0 595.28 841.89] /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    offsets.push(currentOffset);
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr("\nendstream\nendobj\n");

    const drawCmd = "q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n";
    offsets.push(currentOffset);
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${drawCmd.length} >>\nstream\n${drawCmd}endstream\nendobj\n`
    );
  });

  const totalSize = 3 + safePages.length * 3;
  const xrefOffset = currentOffset;
  pushStr(`xref\n0 ${totalSize}\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, "0")} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${totalSize} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  const totalBytes = parts.reduce((acc, chunk) => acc + chunk.length, 0);
  const pdf = new Uint8Array(totalBytes);
  let pos = 0;
  for (const chunk of parts) {
    pdf.set(chunk, pos);
    pos += chunk.length;
  }
  return pdf;
}

export function triggerPdfDownload(pdfBytes: Uint8Array, filename: string): void {
  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], {
    type: "application/pdf",
  });
  const blobUrl = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}
