import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Language } from '../i18n/translations';
import { BOQ_CATEGORIES, type BoqItem } from '../types/boq';

function fmt(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function computeSummary(items: BoqItem[]) {
  const subtotal = items.reduce(
    (sum, item) =>
      sum + (item.responsibility === 'by_owner' ? 0 : item.quantity * item.unitPrice),
    0
  );
  const vat = subtotal * 0.05;
  const grandTotal = subtotal + vat;
  return { subtotal, vat, grandTotal };
}

/**
 * Exports the final BOQ schedule with AL MEEZAN header, AED currency, and 5% VAT to Excel (.xlsx).
 */
export function exportBoqToExcel(items: BoqItem[], lang: Language) {
  const { subtotal, vat, grandTotal } = computeSummary(items);
  const dateStr = new Date().toISOString().slice(0, 10);

  const rows: (string | number)[][] = [
    ['منصة الميزان | AL MEEZAN — جدول الكميات الهندسية النهائي (Official BOQ)'],
    [`التاريخ / Date: ${dateStr}`, '', 'العملة / Currency: AED', 'ضريبة القيمة المضافة / VAT: 5%'],
    [],
    ['الملخص المالي / Financial Summary', 'القيمة / Amount (AED)'],
    ['الإجمالي قبل الضريبة / Subtotal (Excl. VAT)', Number(subtotal.toFixed(2))],
    ['ضريبة القيمة المضافة / VAT (5%)', Number(vat.toFixed(2))],
    ['الإجمالي الشامل / Grand Total (Incl. 5% VAT)', Number(grandTotal.toFixed(2))],
    [],
    [
      'الكود / Code',
      'الفئة / Category',
      'البند (عربي)',
      'Item (English)',
      'الوحدة / Unit',
      'الكمية / Qty',
      'مرجع PS/PC (AED)',
      'سعر الوحدة / Rate (AED)',
      'الحالة / Status',
      'الإجمالي / Total (AED)',
      'المصدر / Source Sheet',
    ],
  ];

  for (const cat of BOQ_CATEGORIES) {
    const catItems = items.filter((it) => it.categoryId === cat.id);
    if (catItems.length === 0) continue;

    rows.push([
      cat.code,
      `${cat.nameAr} | ${cat.nameEn}`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]);

    for (const item of catItems) {
      const isByOwner = item.responsibility === 'by_owner';
      const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
      rows.push([
        item.code,
        cat.nameEn,
        item.nameAr,
        item.nameEn,
        item.unit,
        item.quantity,
        item.psPcRate !== null ? Number(item.psPcRate.toFixed(2)) : '',
        isByOwner ? 0 : Number(item.unitPrice.toFixed(2)),
        isByOwner ? 'على المالك / By Owner' : 'مسعّر / Priced',
        Number(lineTotal.toFixed(2)),
        `${item.sourceFile.fileName} (p.${item.sourceFile.pageNumber})`,
      ]);
    }
  }

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 28 },
    { wch: 36 },
    { wch: 34 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 18 },
    { wch: 26 },
  ];
  ws['!views'] = [{ rightToLeft: lang === 'ar' }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'AL_MEEZAN_BOQ');
  XLSX.writeFile(wb, `AL_MEEZAN_BOQ_${dateStr}.xlsx`);
}

function drawAlMeezanEmblem(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 48;
  ctx.scale(s, s);

  // Hexagonal isometric outline
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, 4);
  ctx.lineTo(41.32, 14);
  ctx.lineTo(41.32, 34);
  ctx.lineTo(24, 44);
  ctx.lineTo(6.68, 34);
  ctx.lineTo(6.68, 14);
  ctx.closePath();
  ctx.stroke();

  // Gold scale mast & beam
  ctx.strokeStyle = '#C59B4E';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(24, 11);
  ctx.lineTo(24, 36);
  ctx.moveTo(17, 36);
  ctx.lineTo(31, 36);
  ctx.moveTo(11.5, 19.5);
  ctx.lineTo(36.5, 19.5);
  ctx.stroke();

  ctx.restore();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

/**
 * Exports a crisp, properly shaped bilingual Arabic/English PDF report
 * using browser-native Canvas font shaping + jsPDF A4 pagination.
 */
export async function exportBoqToPdf(items: BoqItem[]): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const { subtotal, vat, grandTotal } = computeSummary(items);
  const dateStr = new Date().toISOString().slice(0, 10);

  const pageW = 1240;
  const pageH = 1754;
  const margin = 56;
  const contentW = pageW - margin * 2;

  const pages: string[] = [];

  const createPageCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);
    return { canvas, ctx };
  };

  const drawHeaderBanner = (ctx: CanvasRenderingContext2D, isFirstPage: boolean) => {
    const bannerH = isFirstPage ? 128 : 88;
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, pageW, bannerH);

    // Gold bottom rule
    ctx.fillStyle = '#C59B4E';
    ctx.fillRect(0, bannerH - 4, pageW, 4);

    drawAlMeezanEmblem(ctx, margin, isFirstPage ? 30 : 18, isFirstPage ? 64 : 48);

    // Brand Title (RTL Arabic + EN)
    ctx.fillStyle = '#FFFFFF';
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText('AL MEEZAN  |  منصة الميزان', margin + (isFirstPage ? 82 : 62), isFirstPage ? 56 : 44);

    ctx.fillStyle = '#38BDF8';
    ctx.font = '500 15px "Plus Jakarta Sans", "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(
      'Official Quantity Takeoff & 5D BIM Valuation Report (AED)',
      margin + (isFirstPage ? 82 : 62),
      isFirstPage ? 84 : 68
    );

    // Right side metadata
    ctx.fillStyle = '#CBD5E1';
    ctx.textAlign = 'right';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(`DATE: ${dateStr}`, pageW - margin, isFirstPage ? 52 : 44);
    ctx.fillStyle = '#C59B4E';
    ctx.fillText('CURRENCY: AED  |  VAT: 5%', pageW - margin, isFirstPage ? 80 : 68);

    return bannerH + 28;
  };

  const drawSummaryCards = (ctx: CanvasRenderingContext2D, startY: number) => {
    const gap = 16;
    const cardW = (contentW - gap * 3) / 4;
    const cardH = 84;

    const cards = [
      {
        label: 'إجمالي البنود · Items',
        value: `${items.length}`,
        accent: '#090D16',
      },
      {
        label: 'قبل الضريبة · Subtotal',
        value: `AED ${fmt(subtotal)}`,
        accent: '#0F172A',
      },
      {
        label: 'ضريبة 5% · VAT (5%)',
        value: `AED ${fmt(vat)}`,
        accent: '#0284C7',
      },
      {
        label: 'الإجمالي الشامل · Total AED',
        value: `AED ${fmt(grandTotal)}`,
        accent: '#9A732B',
      },
    ];

    cards.forEach((c, idx) => {
      const x = margin + idx * (cardW + gap);
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(x, startY, cardW, cardH);
      ctx.strokeStyle = idx === 3 ? '#C59B4E' : '#CBD5E1';
      ctx.lineWidth = idx === 3 ? 2 : 1;
      ctx.strokeRect(x, startY, cardW, cardH);

      ctx.fillStyle = '#475569';
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.font = '600 14px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
      ctx.fillText(c.label, x + cardW - 14, startY + 28);

      ctx.fillStyle = c.accent;
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.font = 'bold 20px "JetBrains Mono", monospace';
      ctx.fillText(c.value, x + 14, startY + 62);
    });

    return startY + cardH + 26;
  };

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number) => {
    ctx.fillStyle = '#111827';
    ctx.fillRect(margin, y, contentW, 38);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 13px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.direction = 'ltr';

    ctx.textAlign = 'left';
    ctx.fillText('Code', margin + 12, y + 24);
    ctx.fillText('Description (AR / EN)', margin + 88, y + 24);
    ctx.textAlign = 'center';
    ctx.fillText('Unit', margin + 560, y + 24);
    ctx.textAlign = 'right';
    ctx.fillText('Qty', margin + 665, y + 24);
    ctx.fillText('Rate (AED)', margin + 805, y + 24);
    ctx.fillText('Status', margin + 935, y + 24);
    ctx.fillText('Total (AED)', pageW - margin - 12, y + 24);

    return y + 38;
  };

  let { canvas, ctx } = createPageCanvas();
  let y = drawHeaderBanner(ctx, true);
  y = drawSummaryCards(ctx, y);
  y = drawTableHeader(ctx, y);

  const maxY = pageH - 80;

  const pushAndStartNewPage = () => {
    pages.push(canvas.toDataURL('image/png'));
    const next = createPageCanvas();
    canvas = next.canvas;
    ctx = next.ctx;
    y = drawHeaderBanner(ctx, false);
    y = drawTableHeader(ctx, y);
  };

  for (const cat of BOQ_CATEGORIES) {
    const catItems = items.filter((it) => it.categoryId === cat.id);
    if (catItems.length === 0) continue;

    if (y + 42 > maxY) {
      pushAndStartNewPage();
    }

    // Category Band
    const catSubtotal = catItems.reduce(
      (s, it) => s + (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
      0
    );
    ctx.fillStyle = '#EEF2F6';
    ctx.fillRect(margin, y, contentW, 34);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(margin, y, contentW, 34);

    ctx.fillStyle = '#9A732B';
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText(cat.code, margin + 12, y + 22);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 14px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      truncateText(ctx, `${cat.nameEn}  —  ${cat.nameAr}`, 700),
      margin + 46,
      y + 22
    );

    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'right';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText(`AED ${fmt(catSubtotal)}`, pageW - margin - 12, y + 22);
    y += 34;

    for (const item of catItems) {
      const rowH = 50;
      if (y + rowH > maxY) {
        pushAndStartNewPage();
      }

      const isByOwner = item.responsibility === 'by_owner';
      const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(margin, y, contentW, rowH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(margin, y + rowH);
      ctx.lineTo(pageW - margin, y + rowH);
      ctx.stroke();

      // Code
      ctx.fillStyle = '#334155';
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(item.code, margin + 12, y + 22);

      // Arabic Name (RTL safe) & English Name
      ctx.fillStyle = '#0F172A';
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.font = '600 13px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(truncateText(ctx, item.nameAr, 420), margin + 520, y + 20);

      ctx.fillStyle = '#64748B';
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(truncateText(ctx, item.nameEn, 420), margin + 88, y + 39);

      // Unit
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.font = '500 13px "JetBrains Mono", monospace';
      ctx.fillText(item.unit, margin + 560, y + 28);

      // Quantity
      ctx.textAlign = 'right';
      ctx.fillText(String(item.quantity), margin + 665, y + 28);

      // Unit Rate
      ctx.fillText(isByOwner ? '0.00' : fmt(item.unitPrice), margin + 805, y + 28);

      // Responsibility Status
      ctx.fillStyle = isByOwner ? '#64748B' : '#047857';
      ctx.font = '600 12px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        isByOwner ? 'على المالك' : 'مسعّر',
        margin + 935,
        y + 28
      );

      // Line Total
      ctx.fillStyle = isByOwner ? '#64748B' : '#0F172A';
      ctx.font = 'bold 13px "JetBrains Mono", monospace';
      ctx.fillText(`AED ${fmt(lineTotal)}`, pageW - margin - 12, y + 28);

      y += rowH;
    }
  }

  pages.push(canvas.toDataURL('image/png'));

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();

  pages.forEach((dataUrl, idx) => {
    if (idx > 0) pdf.addPage();
    pdf.addImage(dataUrl, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
    pdf.setFontSize(9);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      `AL MEEZAN | Page ${idx + 1} of ${pages.length}`,
      pdfW - 40,
      pdfH - 18,
      { align: 'right' }
    );
  });

  pdf.save(`AL_MEEZAN_BOQ_${dateStr}.pdf`);
}
