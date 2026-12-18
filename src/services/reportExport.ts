import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { Language } from '../i18n/translations';
import {
  BOQ_CATEGORIES,
  FINISHING_SUBSECTIONS,
  ensureAll16SectionsPopulated,
  getCleanBoqStatusDisplay,
  type BoqItem,
  type ProjectMetadata,
  type QueuedPdfFile,
} from '../types/boq';
import { loadQueuedPdfBytes } from './pdfQueueStorage';

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

const DEFAULT_PROJECT_METADATA: ProjectMetadata = {
  clientName: '',
  consultantName: '',
  projectDescription: '',
};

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

function getCleanExportStatus(item: BoqItem, lang: Language) {
  return getCleanBoqStatusDisplay(item, lang);
}

export function sanitizeFileSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function resolveDisplayProjectMetadata(
  projectInfo?: ProjectMetadata
): {
  clientName: string;
  consultantName: string;
  projectDescription: string;
  issueDate: string;
} {
  const info = projectInfo || DEFAULT_PROJECT_METADATA;
  return {
    clientName: info.clientName.trim() || '—',
    consultantName: info.consultantName.trim() || '—',
    projectDescription: info.projectDescription.trim() || '—',
    issueDate: new Date().toISOString().slice(0, 10),
  };
}

export function buildBoqFileName(
  projectInfo: ProjectMetadata | undefined,
  ext: 'xlsx' | 'pdf',
  lang: Language,
  dateStr = new Date().toISOString().slice(0, 10)
): string {
  const safeClient =
    sanitizeFileSegment(projectInfo?.clientName || '') ||
    (lang === 'ar' ? 'عميل' : 'Client');
  return `BOQ_${safeClient}_${dateStr}.${ext}`;
}

export function buildProjectMetadataTextContent(
  projectInfo?: ProjectMetadata
): string {
  const meta = resolveDisplayProjectMetadata(projectInfo);
  return [
    `اسم العميل: ${meta.clientName}`,
    `اسم الاستشاري: ${meta.consultantName}`,
    `بيان المشروع: ${meta.projectDescription}`,
    `تاريخ الإصدار: ${meta.issueDate}`,
  ].join('\n');
}

function groupCategory07ForExport(catItems: BoqItem[]): Array<{
  label: string | null;
  rows: BoqItem[];
}> {
  const groups: Array<{ label: string | null; rows: BoqItem[] }> = [];
  for (const sub of FINISHING_SUBSECTIONS) {
    const matched = catItems.filter((it) => it.subCategory === sub.id);
    if (matched.length > 0) {
      groups.push({ label: `${sub.nameEn} | ${sub.nameAr}`, rows: matched });
    }
  }
  const rest = catItems.filter(
    (it) =>
      it.subCategory !== '7.1' &&
      it.subCategory !== '7.2' &&
      it.subCategory !== '7.3'
  );
  if (rest.length > 0) {
    groups.push({ label: null, rows: rest });
  }
  return groups;
}

function estimateWrappedLineCount(text: string, maxCharsPerLine: number): number {
  if (!text) return 1;
  const paragraphs = text.split('\n');
  let lines = 0;
  for (const p of paragraphs) {
    lines += Math.max(1, Math.ceil(p.length / Math.max(8, maxCharsPerLine)));
  }
  return Math.max(1, lines);
}

const EXCEL_THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

/**
 * Builds the neutral Excel workbook (.xlsx) via ExcelJS with:
 * - A4 Landscape orientation + RTL sheet view + wrapText on all cells
 * - Project metadata header table ONLY (Client, Consultant, Project Description, Date; no contractor company/logo)
 * - 12 standard columns including معادلة القياس والأبعاد and مصدر الرقم
 * - Live Excel formulas for TOTAL AMOUNT (=F*I in col J), section subtotals (SUMIF excluding على المالك),
 *   SUB TOTAL EXCLUDING VAT (=SUM of section subtotals), VAT 5%, and GRAND TOTAL INCLUDING 5% VAT
 */
export async function buildBoqExcelWorkbook(
  rawItems: BoqItem[],
  lang: Language,
  projectInfo?: ProjectMetadata
): Promise<{ arrayBuffer: ArrayBuffer; fileName: string }> {
  const items = ensureAll16SectionsPopulated(rawItems);
  const { subtotal, vat, grandTotal } = computeSummary(items);
  const meta = resolveDisplayProjectMetadata(projectInfo);
  const fileName = buildBoqFileName(projectInfo, 'xlsx', lang, meta.issueDate);

  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('BOQ', {
    views: [{ rightToLeft: lang === 'ar' }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const colWidths = [
    14, // A: SN
    34, // B: DESCRIPTION (English)
    34, // C: الوصف (عربي)
    10, // D: UNIT
    16, // E: P.S / P.C Rate (AED)
    13, // F: مبنى رئيسي
    13, // G: ملاحق
    13, // H: سور
    12, // I: QTY (=SUM(F:H))
    36, // J: معادلة القياس والأبعاد
    18, // K: مصدر الرقم
    14, // L: RATE (AED)
    19, // M: TOTAL AMOUNT (AED) (=I*L)
    20, // N: الحالة
    28, // O: رقم الصفحة المصدر
  ];
  ws.columns = colWidths.map((wch) => ({ width: wch }));

  // Row 1: Title Banner
  const titleRow = ws.addRow(['BILL OF QUANTITIES (BOQ) | جدول الكميات الهندسية']);
  ws.mergeCells('A1:O1');
  titleRow.height = 28;
  titleRow.getCell(1).font = { bold: true, size: 13, color: { argb: 'FF0F172A' } };
  titleRow.getCell(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF8FAFC' },
  };
  titleRow.getCell(1).alignment = {
    horizontal: lang === 'ar' ? 'right' : 'left',
    vertical: 'middle',
    wrapText: true,
  };
  for (let c = 1; c <= 15; c++) {
    titleRow.getCell(c).border = EXCEL_THIN_BORDER;
  }

  // Rows 2-5: Neutral Project Metadata Table ONLY
  const metaRows: Array<[string, string]> = [
    ['اسم العميل', meta.clientName],
    ['اسم الاستشاري', meta.consultantName],
    ['بيان المشروع', meta.projectDescription],
    ['تاريخ الإصدار', meta.issueDate],
  ];
  metaRows.forEach(([label, value], idx) => {
    const rIdx = idx + 2;
    const row = ws.addRow([label, value]);
    ws.mergeCells(`B${rIdx}:O${rIdx}`);
    row.height = Math.max(22, estimateWrappedLineCount(value, 85) * 16 + 6);
    const c1 = row.getCell(1);
    c1.font = { bold: true, size: 10.5, color: { argb: 'FF0F172A' } };
    c1.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF1F5F9' },
    };
    c1.alignment = {
      horizontal: lang === 'ar' ? 'right' : 'left',
      vertical: 'middle',
      wrapText: true,
    };

    const c2 = row.getCell(2);
    c2.font = { bold: idx === 0, size: 10.5, color: { argb: 'FF1E293B' } };
    c2.alignment = {
      horizontal: idx === 3 ? 'left' : lang === 'ar' ? 'right' : 'left',
      vertical: 'middle',
      wrapText: true,
    };
    for (let c = 1; c <= 15; c++) {
      row.getCell(c).border = EXCEL_THIN_BORDER;
    }
  });

  // Row 6: Spacer
  ws.addRow([]);

  // Row 7: 15-Column Table Header (with 3 zones immediately before QTY)
  const headerRow = ws.addRow([
    'SN',
    'DESCRIPTION (English)',
    'الوصف (عربي)',
    'UNIT',
    'P.S / P.C Rate (AED)',
    'مبنى رئيسي',
    'ملاحق',
    'سور',
    'QTY',
    'معادلة القياس والأبعاد',
    'مصدر الرقم',
    'RATE (AED)',
    'TOTAL AMOUNT (AED)',
    'الحالة',
    'رقم الصفحة المصدر',
  ]);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = EXCEL_THIN_BORDER;
  });

  const sectionSubtotals: Array<{
    excelRow: number;
    cachedTotal: number;
  }> = [];

  for (const cat of BOQ_CATEGORIES) {
    const catItems = items.filter((it) => it.categoryId === cat.id);
    if (catItems.length === 0) continue;

    const catSubtotal = catItems.reduce(
      (s, it) =>
        s + (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
      0
    );

    const catRow = ws.addRow([
      cat.code,
      cat.nameEn,
      cat.nameAr,
      '',
      '',
      '',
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
    catRow.height = 24;
    for (let c = 1; c <= 15; c++) {
      const cell = catRow.getCell(c);
      cell.font = { bold: true, size: 10.5, color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEEF2F6' },
      };
      cell.alignment = {
        horizontal: c === 1 ? 'center' : c === 3 ? 'right' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = EXCEL_THIN_BORDER;
    }

    const firstItemRowOneBased = ws.rowCount + 1;

    const pushItemRow = (item: BoqItem, idx: number) => {
      const isByOwner = item.responsibility === 'by_owner';
      const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
      const cleanStatus = getCleanExportStatus(item, lang);
      const isConflict = cleanStatus.tone === 'conflict';
      const isMissingDim = cleanStatus.tone === 'missing_dim';
      const baseFormula =
        item.dimensionFormula?.trim() ||
        item.missingDimensionNote?.trim() ||
        '—';
      const formulaOut = isConflict
        ? `${baseFormula} [تعارض - راجع اللوحة]`
        : baseFormula;
      const sourceOut =
        item.quantitySource ||
        (item.quantity === 0 &&
        !item.dimensionFormula &&
        !item.missingDimensionNote
          ? '—'
          : 'بُعد مكتوب');
      const sourcePageOut =
        item.sourceFile.fileName && item.sourceFile.pageNumber > 0
          ? `${item.sourceFile.fileName} - ص ${item.sourceFile.pageNumber}`
          : '—';
      const sn = item.code || `${cat.code}.${String(idx + 1).padStart(2, '0')}`;
      const unitRate = isByOwner ? 0 : Number(item.unitPrice.toFixed(2));
      const mainQty = Number(
        (item.zones?.mainBuilding ?? item.quantity).toFixed(3)
      );
      const annexQty = Number((item.zones?.annexes ?? 0).toFixed(3));
      const boundaryQty = Number((item.zones?.boundaryWall ?? 0).toFixed(3));

      const row = ws.addRow([
        sn,
        item.nameEn,
        item.nameAr,
        item.unit,
        item.psPcRate !== null ? Number(item.psPcRate.toFixed(2)) : '',
        mainQty,
        annexQty,
        boundaryQty,
        null, // I: =SUM(F:H)
        formulaOut,
        sourceOut,
        unitRate,
        null, // M: =I*L
        cleanStatus.text,
        sourcePageOut,
      ]);

      const excelRowNum = row.number;
      const qtyCell = row.getCell(9);
      qtyCell.value = {
        formula: `SUM(F${excelRowNum}:H${excelRowNum})`,
        result: item.quantity,
      };

      const totalCell = row.getCell(13);
      if (isByOwner) {
        totalCell.value = 0;
      } else {
        totalCell.value = {
          formula: `I${excelRowNum}*L${excelRowNum}`,
          result: Number(lineTotal.toFixed(2)),
        };
      }
      totalCell.numFmt = '#,##0.00';

      if (item.psPcRate !== null) {
        row.getCell(5).numFmt = '#,##0.00';
      }
      row.getCell(12).numFmt = '#,##0.00';

      const maxLines = Math.max(
        estimateWrappedLineCount(item.nameEn, 30),
        estimateWrappedLineCount(item.nameAr, 28),
        estimateWrappedLineCount(formulaOut, 30),
        estimateWrappedLineCount(sourcePageOut, 24)
      );
      row.height = Math.max(24, maxLines * 15 + 8);

      const isNeedsAuditRow = isConflict || isMissingDim;
      for (let c = 1; c <= 15; c++) {
        const cell = row.getCell(c);
        cell.font = {
          size: 10,
          bold: c === 9 || c === 13 || (c === 14 && cleanStatus.tone !== 'empty'),
          color: {
            argb:
              c === 11 && sourceOut === 'غير مكتمل'
                ? 'FFDC2626'
                : c === 14 && isMissingDim
                  ? 'FFDC2626'
                  : c === 14 && isConflict
                    ? 'FFB45309'
                    : c === 14 && isByOwner
                      ? 'FF64748B'
                      : 'FF0F172A',
          },
        };
        if (isNeedsAuditRow) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFFFBEB' },
          };
        }
        cell.alignment = {
          horizontal:
            c === 1 || c === 4 || c === 11 || c === 14
              ? 'center'
              : c === 5 ||
                  c === 6 ||
                  c === 7 ||
                  c === 8 ||
                  c === 9 ||
                  c === 12 ||
                  c === 13
                ? 'right'
                : c === 3 || c === 10
                  ? 'right'
                  : 'left',
          vertical: 'middle',
          wrapText: true,
        };
        cell.border = EXCEL_THIN_BORDER;
      }
    };

    if (cat.id === '07') {
      const subGroups = groupCategory07ForExport(catItems);
      for (const sg of subGroups) {
        if (sg.label) {
          const subRow = ws.addRow([
            '',
            sg.label,
            '',
            '',
            '',
            '',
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
          subRow.height = 22;
          for (let c = 1; c <= 15; c++) {
            const cell = subRow.getCell(c);
            cell.font = { bold: true, size: 10, color: { argb: 'FF0284C7' } };
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FFF8FAFC' },
            };
            cell.alignment = {
              horizontal: 'left',
              vertical: 'middle',
              wrapText: true,
            };
            cell.border = EXCEL_THIN_BORDER;
          }
        }
        sg.rows.forEach((item, idx) => pushItemRow(item, idx));
      }
    } else {
      catItems.forEach((item, idx) => pushItemRow(item, idx));
    }

    const lastItemRowOneBased = ws.rowCount;
    const secSubRow = ws.addRow([
      '',
      `Section ${cat.code} Subtotal`,
      `إجمالي القسم ${cat.code}`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      null,
      '',
      '',
    ]);
    secSubRow.height = 24;
    const secSubTotalCell = secSubRow.getCell(13);
    const ownerFilterLabel = lang === 'en' ? 'By Owner' : 'على المالك';
    secSubTotalCell.value = {
      formula: `SUMIF(N${firstItemRowOneBased}:N${lastItemRowOneBased},"<>${ownerFilterLabel}",M${firstItemRowOneBased}:M${lastItemRowOneBased})`,
      result: Number(catSubtotal.toFixed(2)),
    };
    secSubTotalCell.numFmt = '#,##0.00';

    for (let c = 1; c <= 15; c++) {
      const cell = secSubRow.getCell(c);
      cell.font = {
        bold: true,
        size: 10,
        color: { argb: c === 13 ? 'FF9A732B' : 'FF334155' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' },
      };
      cell.alignment = {
        horizontal: c === 13 ? 'right' : c === 3 ? 'right' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = EXCEL_THIN_BORDER;
    }

    sectionSubtotals.push({
      excelRow: secSubRow.number,
      cachedTotal: catSubtotal,
    });
  }

  ws.addRow([]);

  const subtotalRow = ws.addRow([
    '',
    'SUB TOTAL EXCLUDING VAT',
    'المجموع الفرعي قبل الضريبة',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    null,
    '',
    '',
  ]);
  subtotalRow.height = 24;
  const subtotalFormula =
    sectionSubtotals.length > 0
      ? `SUM(${sectionSubtotals.map((s) => `M${s.excelRow}`).join(',')})`
      : '0';
  subtotalRow.getCell(13).value = {
    formula: subtotalFormula,
    result: Number(subtotal.toFixed(2)),
  };
  subtotalRow.getCell(13).numFmt = '#,##0.00';

  const vatRow = ws.addRow([
    '',
    'VAT 5%',
    'ضريبة القيمة المضافة 5%',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    null,
    '',
    '',
  ]);
  vatRow.height = 24;
  vatRow.getCell(13).value = {
    formula: `M${subtotalRow.number}*0.05`,
    result: Number(vat.toFixed(2)),
  };
  vatRow.getCell(13).numFmt = '#,##0.00';

  const grandRow = ws.addRow([
    '',
    'GRAND TOTAL INCLUDING 5% VAT',
    'الإجمالي النهائي شامل ضريبة 5%',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    null,
    '',
    '',
  ]);
  grandRow.height = 26;
  grandRow.getCell(13).value = {
    formula: `M${subtotalRow.number}+M${vatRow.number}`,
    result: Number(grandTotal.toFixed(2)),
  };
  grandRow.getCell(13).numFmt = '#,##0.00';

  [
    { row: subtotalRow, bg: 'FFF8FAFC', valColor: 'FF0F172A' },
    { row: vatRow, bg: 'FFF0F9FF', valColor: 'FF0284C7' },
    { row: grandRow, bg: 'FFFEF3C7', valColor: 'FF9A732B' },
  ].forEach(({ row, bg, valColor }) => {
    for (let c = 1; c <= 15; c++) {
      const cell = row.getCell(c);
      cell.font = {
        bold: true,
        size: 10.5,
        color: { argb: c === 13 ? valColor : 'FF0F172A' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: bg },
      };
      cell.alignment = {
        horizontal: c === 13 ? 'right' : c === 3 ? 'right' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = EXCEL_THIN_BORDER;
    }
  });

  const buffer = (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
  return { arrayBuffer: buffer, fileName };
}

export async function exportBoqToExcel(
  items: BoqItem[],
  lang: Language,
  projectInfo?: ProjectMetadata
): Promise<string> {
  const { arrayBuffer, fileName } = await buildBoqExcelWorkbook(
    items,
    lang,
    projectInfo
  );
  const xlsxBlob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlobDirectly(xlsxBlob, fileName);
  return fileName;
}

export interface SaveToClientFolderResult {
  status: 'directory' | 'download_fallback' | 'cancelled';
  fileName: string;
  folderPathLabel?: string;
}

function downloadBlobDirectly(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves the BOQ Excel workbook directly into local path `المشاريع / [اسم العميل]`
 * alongside `بيانات_المشروع.txt` and any available queued/compressed PDFs via
 * `window.showDirectoryPicker`, with automatic direct browser download fallback
 * if folder access is unavailable or blocked.
 */
export async function saveBoqToClientDirectory(options: {
  items: BoqItem[];
  lang: Language;
  projectInfo?: ProjectMetadata;
  queuedFiles?: QueuedPdfFile[];
  getInMemoryPdfBytes?: (fileId: string) => Uint8Array | undefined;
}): Promise<SaveToClientFolderResult> {
  const { items, lang, projectInfo, queuedFiles = [], getInMemoryPdfBytes } =
    options;
  const { arrayBuffer, fileName } = await buildBoqExcelWorkbook(
    items,
    lang,
    projectInfo
  );
  const xlsxBlob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const safeClientFolder =
    sanitizeFileSegment(projectInfo?.clientName || '') ||
    (lang === 'ar' ? 'عميل' : 'Client');

  const pickerWin = window as DirectoryPickerWindow;
  if (typeof pickerWin.showDirectoryPicker !== 'function') {
    downloadBlobDirectly(xlsxBlob, fileName);
    return { status: 'download_fallback', fileName };
  }

  try {
    const pickedDir = await pickerWin.showDirectoryPicker({
      mode: 'readwrite',
    });

    // Resolve `المشاريع / [اسم العميل]` smartly without double-nesting
    let targetClientDir: FileSystemDirectoryHandle;
    if (pickedDir.name === safeClientFolder) {
      targetClientDir = pickedDir;
    } else if (pickedDir.name === 'المشاريع') {
      targetClientDir = await pickedDir.getDirectoryHandle(safeClientFolder, {
        create: true,
      });
    } else {
      const projectsRoot = await pickedDir.getDirectoryHandle('المشاريع', {
        create: true,
      });
      targetClientDir = await projectsRoot.getDirectoryHandle(
        safeClientFolder,
        { create: true }
      );
    }

    // 1. Write BOQ_[اسم العميل]_[YYYY-MM-DD].xlsx
    const boqHandle = await targetClientDir.getFileHandle(fileName, {
      create: true,
    });
    const boqWritable = await boqHandle.createWritable();
    await boqWritable.write(xlsxBlob);
    await boqWritable.close();

    // 2. Write / update بيانات_المشروع.txt
    const metaText = buildProjectMetadataTextContent(projectInfo);
    const metaHandle = await targetClientDir.getFileHandle(
      'بيانات_المشروع.txt',
      { create: true }
    );
    const metaWritable = await metaHandle.createWritable();
    await metaWritable.write(new Blob([metaText], { type: 'text/plain;charset=utf-8' }));
    await metaWritable.close();

    // 3. Save available queued/compressed drawing PDFs alongside BOQ if not already stored
    for (const qf of queuedFiles) {
      const bytes =
        getInMemoryPdfBytes?.(qf.id) || (await loadQueuedPdfBytes(qf.id));
      if (!bytes || bytes.length === 0) continue;
      const safePdfName = sanitizeFileSegment(
        qf.fileName.replace(/\.pdf$/i, '')
      );
      const pdfOutName = `${safePdfName || 'drawing'}.pdf`;
      try {
        const pdfHandle = await targetClientDir.getFileHandle(pdfOutName, {
          create: true,
        });
        const pdfWritable = await pdfHandle.createWritable();
        const copyBuffer = new Uint8Array(bytes).buffer;
        await pdfWritable.write(
          new Blob([copyBuffer], { type: 'application/pdf' })
        );
        await pdfWritable.close();
      } catch {
        // Non-fatal if an individual PDF copy fails
      }
    }

    return {
      status: 'directory',
      fileName,
      folderPathLabel: `المشاريع / ${safeClientFolder}`,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled', fileName };
    }
    // Cross-origin iframe SecurityError or unsupported filesystem operation -> fallback download
    downloadBlobDirectly(xlsxBlob, fileName);
    return { status: 'download_fallback', fileName };
  }
}

export function downloadSingleCompressedPdf(
  fileName: string,
  bytes: Uint8Array
): string {
  const baseName =
    sanitizeFileSegment(fileName.replace(/\.pdf$/i, '')) || 'drawing';
  const outName = `${baseName}_compressed.pdf`;
  const copyBuffer = new Uint8Array(bytes).buffer;
  downloadBlobDirectly(
    new Blob([copyBuffer], { type: 'application/pdf' }),
    outName
  );
  return outName;
}

export interface SaveCompressedPdfsResult {
  status: 'directory' | 'zip_fallback' | 'cancelled' | 'empty';
  fileName: string;
  folderPathLabel?: string;
  fileCount: number;
}

/**
 * Saves compressed PDF drawings + `بيانات_المشروع.txt` directly into
 * `المشاريع / [اسم العميل]` via `window.showDirectoryPicker`, OR falls back
 * automatically to downloading `[اسم العميل].zip`.
 */
export async function saveCompressedPdfsToDirectoryOrZip(options: {
  lang: Language;
  projectInfo?: ProjectMetadata;
  queuedFiles: QueuedPdfFile[];
  getInMemoryPdfBytes?: (fileId: string) => Uint8Array | undefined;
}): Promise<SaveCompressedPdfsResult> {
  const { lang, projectInfo, queuedFiles, getInMemoryPdfBytes } = options;

  const pdfEntries: Array<{ fileName: string; bytes: Uint8Array }> = [];
  const usedNames = new Set<string>();
  for (const qf of queuedFiles) {
    const bytes =
      getInMemoryPdfBytes?.(qf.id) || (await loadQueuedPdfBytes(qf.id));
    if (!bytes || bytes.length === 0) continue;
    const base =
      sanitizeFileSegment(qf.fileName.replace(/\.pdf$/i, '')) || 'drawing';
    let candidate = `${base}.pdf`;
    let suffix = 2;
    while (usedNames.has(candidate)) {
      candidate = `${base}_${suffix}.pdf`;
      suffix++;
    }
    usedNames.add(candidate);
    pdfEntries.push({ fileName: candidate, bytes });
  }

  const safeClientFolder =
    sanitizeFileSegment(projectInfo?.clientName || '') ||
    (lang === 'ar' ? 'عميل' : 'Client');
  const zipFileName = `${safeClientFolder}.zip`;

  if (pdfEntries.length === 0) {
    return { status: 'empty', fileName: zipFileName, fileCount: 0 };
  }

  const metaText = buildProjectMetadataTextContent(projectInfo);

  const buildAndDownloadZip = async (): Promise<SaveCompressedPdfsResult> => {
    const zip = new JSZip();
    const folder = zip.folder(safeClientFolder) || zip;
    folder.file('بيانات_المشروع.txt', metaText);
    for (const entry of pdfEntries) {
      folder.file(entry.fileName, entry.bytes);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlobDirectly(zipBlob, zipFileName);
    return {
      status: 'zip_fallback',
      fileName: zipFileName,
      fileCount: pdfEntries.length,
    };
  };

  const pickerWin = window as DirectoryPickerWindow;
  if (typeof pickerWin.showDirectoryPicker !== 'function') {
    return buildAndDownloadZip();
  }

  try {
    const pickedDir = await pickerWin.showDirectoryPicker({
      mode: 'readwrite',
    });

    let targetClientDir: FileSystemDirectoryHandle;
    if (pickedDir.name === safeClientFolder) {
      targetClientDir = pickedDir;
    } else if (pickedDir.name === 'المشاريع') {
      targetClientDir = await pickedDir.getDirectoryHandle(safeClientFolder, {
        create: true,
      });
    } else {
      const projectsRoot = await pickedDir.getDirectoryHandle('المشاريع', {
        create: true,
      });
      targetClientDir = await projectsRoot.getDirectoryHandle(
        safeClientFolder,
        { create: true }
      );
    }

    const metaHandle = await targetClientDir.getFileHandle(
      'بيانات_المشروع.txt',
      { create: true }
    );
    const metaWritable = await metaHandle.createWritable();
    await metaWritable.write(
      new Blob([metaText], { type: 'text/plain;charset=utf-8' })
    );
    await metaWritable.close();

    for (const entry of pdfEntries) {
      const pdfHandle = await targetClientDir.getFileHandle(entry.fileName, {
        create: true,
      });
      const pdfWritable = await pdfHandle.createWritable();
      const copyBuffer = new Uint8Array(entry.bytes).buffer;
      await pdfWritable.write(
        new Blob([copyBuffer], { type: 'application/pdf' })
      );
      await pdfWritable.close();
    }

    return {
      status: 'directory',
      fileName: zipFileName,
      folderPathLabel: `المشاريع / ${safeClientFolder}`,
      fileCount: pdfEntries.length,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        status: 'cancelled',
        fileName: zipFileName,
        fileCount: 0,
      };
    }
    return buildAndDownloadZip();
  }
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

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const raw = (text || '').trim();
  if (!raw) return ['—'];
  const lines: string[] = [];
  for (const para of raw.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = '';
        }
        // Break overly long unbroken tokens (such as long PDF filenames) cleanly without clipping
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            const nextChunk = chunk + ch;
            if (ctx.measureText(nextChunk).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines : ['—'];
}

/**
 * Exports a clean neutral bilingual Arabic/English BOQ PDF report (A4 Landscape)
 * with the 4-row Project Metadata header table (Client, Consultant, Project Description, Issue Date),
 * all 12 columns with full wrapText (zero filename/formula truncation), 16 standard sections,
 * section subtotals, and 5% VAT totals.
 */
export async function exportBoqToPdf(
  rawItems: BoqItem[],
  projectInfo?: ProjectMetadata,
  lang: Language = 'ar'
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const items = ensureAll16SectionsPopulated(rawItems);
  const { subtotal, vat, grandTotal } = computeSummary(items);
  const meta = resolveDisplayProjectMetadata(projectInfo);
  const pdfFileName = buildBoqFileName(
    projectInfo,
    'pdf',
    lang,
    meta.issueDate
  );

  // Landscape A4 proportion (1754 x 1240)
  const pageW = 1754;
  const pageH = 1240;
  const margin = 46;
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

  const drawTitleHeader = (ctx: CanvasRenderingContext2D, isFirstPage: boolean) => {
    const bannerH = isFirstPage ? 56 : 48;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(margin, margin, contentW, bannerH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(margin, margin, contentW, bannerH);

    ctx.fillStyle = '#0F172A';
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = 'bold 19px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      'BILL OF QUANTITIES (BOQ)  |  جدول الكميات الهندسية',
      margin + 18,
      margin + (isFirstPage ? 35 : 30)
    );

    ctx.fillStyle = '#334155';
    ctx.textAlign = 'right';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(
      `DATE: ${meta.issueDate}  |  CURRENCY: AED  |  VAT: 5%`,
      pageW - margin - 18,
      margin + (isFirstPage ? 35 : 30)
    );

    let nextY = margin + bannerH + 10;

    if (isFirstPage) {
      // 4-Row Project Metadata Table ONLY (no contracting company name or logo)
      const infoRows: Array<{ label: string; value: string }> = [
        { label: 'اسم العميل', value: meta.clientName },
        { label: 'اسم الاستشاري', value: meta.consultantName },
        { label: 'بيان المشروع', value: meta.projectDescription },
        { label: 'تاريخ الإصدار', value: meta.issueDate },
      ];
      const rowH = 26;
      const labelColW = 220;

      for (const row of infoRows) {
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(pageW - margin - labelColW, nextY, labelColW, rowH);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(margin, nextY, contentW - labelColW, rowH);

        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.strokeRect(margin, nextY, contentW, rowH);
        ctx.beginPath();
        ctx.moveTo(pageW - margin - labelColW, nextY);
        ctx.lineTo(pageW - margin - labelColW, nextY + rowH);
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 12px "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(row.label, pageW - margin - 12, nextY + 18);

        ctx.fillStyle = '#1E293B';
        ctx.font = '500 12px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          truncateText(ctx, row.value, contentW - labelColW - 28),
          pageW - margin - labelColW - 14,
          nextY + 18
        );

        nextY += rowH;
      }
      nextY += 12;
    } else {
      nextY += 4;
    }

    return nextY;
  };

  // Column X offsets across contentW (1662px) for 12 columns
  const col = {
    sn: margin + 6,
    descEn: margin + 74,
    descAr: margin + 332,
    unit: margin + 608,
    psRate: margin + 706,
    qty: margin + 776,
    formula: margin + 788,
    sourceType: margin + 1094,
    rate: margin + 1212,
    total: margin + 1344,
    status: margin + 1418,
    source: pageW - margin - 6,
  };

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number) => {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(margin, y, contentW, 38);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 11px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.direction = 'ltr';

    ctx.textAlign = 'left';
    ctx.fillText('SN', col.sn, y + 24);
    ctx.fillText('DESCRIPTION (En)', col.descEn, y + 24);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText('الوصف (عربي)', col.descAr + 242, y + 24);

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText('UNIT', col.unit, y + 24);

    ctx.textAlign = 'right';
    ctx.fillText('P.S/P.C', col.psRate, y + 24);
    ctx.fillText('QTY', col.qty, y + 24);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText('معادلة القياس والأبعاد', col.formula + 242, y + 24);
    ctx.textAlign = 'center';
    ctx.fillText('مصدر الرقم', col.sourceType, y + 24);

    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.fillText('RATE', col.rate, y + 24);
    ctx.fillText('TOTAL', col.total, y + 24);

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillText('الحالة', col.status, y + 24);
    ctx.textAlign = 'right';
    ctx.fillText('رقم الصفحة المصدر', col.source, y + 24);

    return y + 38;
  };

  let { canvas, ctx } = createPageCanvas();
  let y = drawTitleHeader(ctx, true);
  y = drawTableHeader(ctx, y);

  const maxY = pageH - 64;

  const pushAndStartNewPage = () => {
    pages.push(canvas.toDataURL('image/png'));
    const next = createPageCanvas();
    canvas = next.canvas;
    ctx = next.ctx;
    y = drawTitleHeader(ctx, false);
    y = drawTableHeader(ctx, y);
  };

  const drawItemRow = (item: BoqItem, idx: number, catCode: string) => {
    const isByOwner = item.responsibility === 'by_owner';
    const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
    const sn = item.code || `${catCode}.${String(idx + 1).padStart(2, '0')}`;
    const cleanStatus = getCleanExportStatus(item, lang);
    const isConflict = cleanStatus.tone === 'conflict';
    const isMissingDim = cleanStatus.tone === 'missing_dim';
    const baseFormula =
      item.dimensionFormula?.trim() ||
      item.missingDimensionNote?.trim() ||
      '—';
    const formulaText = isConflict
      ? `${baseFormula} [تعارض - راجع اللوحة]`
      : baseFormula;
    const sourceText =
      item.quantitySource ||
      (item.quantity === 0 &&
      !item.dimensionFormula &&
      !item.missingDimensionNote
        ? '—'
        : 'بُعد مكتوب');
    const sourcePageText =
      item.sourceFile.fileName && item.sourceFile.pageNumber > 0
        ? `${item.sourceFile.fileName} - ص ${item.sourceFile.pageNumber}`
        : '—';

    ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
    const enLines = wrapCanvasText(ctx, item.nameEn, 246);

    ctx.font = '500 10.5px "IBM Plex Sans Arabic", sans-serif';
    const arLines = wrapCanvasText(ctx, item.nameAr, 240);

    ctx.font = '500 10px "JetBrains Mono", "IBM Plex Sans Arabic", sans-serif';
    const formulaLines = wrapCanvasText(ctx, formulaText, 240);
    const sourceLines = wrapCanvasText(ctx, sourcePageText, 165);

    ctx.font = '600 10px "IBM Plex Sans Arabic", sans-serif';
    const statusLines = cleanStatus.text
      ? wrapCanvasText(ctx, cleanStatus.text, 112)
      : [];

    const maxLines = Math.max(
      enLines.length,
      arLines.length,
      formulaLines.length,
      sourceLines.length,
      statusLines.length,
      1
    );
    const lineH = 14.5;
    const rowH = Math.max(32, maxLines * lineH + 12);

    if (y + rowH > maxY) {
      pushAndStartNewPage();
    }

    ctx.fillStyle = isConflict || isMissingDim ? '#FFFBEB' : '#FFFFFF';
    ctx.fillRect(margin, y, contentW, rowH);
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(margin, y + rowH);
    ctx.lineTo(pageW - margin, y + rowH);
    ctx.stroke();

    // 1. SN
    ctx.fillStyle = '#334155';
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(sn, col.sn, y + 19);

    // 2. DESCRIPTION (English - wrapped)
    ctx.fillStyle = '#0F172A';
    ctx.font = '500 10.5px "Plus Jakarta Sans", sans-serif';
    enLines.forEach((ln, lIdx) => {
      ctx.fillText(ln, col.descEn, y + 18 + lIdx * lineH);
    });

    // 3. الوصف (عربي - wrapped)
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = '500 10.5px "IBM Plex Sans Arabic", sans-serif';
    arLines.forEach((ln, lIdx) => {
      ctx.fillText(ln, col.descAr + 242, y + 18 + lIdx * lineH);
    });

    // 4. UNIT
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.fillText(item.unit, col.unit, y + 19);

    // 5. P.S / P.C Rate (AED)
    ctx.textAlign = 'right';
    ctx.fillStyle = item.psPcRate !== null ? '#9A732B' : '#94A3B8';
    ctx.fillText(
      item.psPcRate !== null ? fmt(item.psPcRate) : '—',
      col.psRate,
      y + 19
    );

    // 6. QTY
    ctx.fillStyle = '#0F172A';
    ctx.fillText(String(item.quantity), col.qty, y + 19);

    // 7. معادلة القياس والأبعاد (wrapped)
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = sourceText === 'غير مكتمل' ? '#DC2626' : '#334155';
    ctx.font = '500 10px "JetBrains Mono", "IBM Plex Sans Arabic", sans-serif';
    formulaLines.forEach((ln, lIdx) => {
      ctx.fillText(ln, col.formula + 242, y + 18 + lIdx * lineH);
    });

    // 8. مصدر الرقم
    ctx.textAlign = 'center';
    ctx.font = '600 10px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillStyle =
      sourceText === 'جدول صريح'
        ? '#047857'
        : sourceText === 'بند مقطوع قياسي'
          ? '#9A732B'
          : sourceText === 'غير مكتمل'
            ? '#DC2626'
            : '#0284C7';
    ctx.fillText(sourceText, col.sourceType, y + 19);

    // 9. RATE (AED)
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.fillText(isByOwner ? '0.00' : fmt(item.unitPrice), col.rate, y + 19);

    // 10. TOTAL AMOUNT (AED)
    ctx.font = 'bold 10.5px "JetBrains Mono", monospace';
    ctx.fillStyle = isByOwner ? '#64748B' : '#0F172A';
    ctx.fillText(fmt(lineTotal), col.total, y + 19);

    // 11. الحالة (empty for normal/zero rows; wrapped for alerts/by_owner)
    if (statusLines.length > 0) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.font = '600 10px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillStyle = isByOwner
        ? '#64748B'
        : isMissingDim
          ? '#DC2626'
          : '#B45309';
      statusLines.forEach((ln, lIdx) => {
        ctx.fillText(ln, col.status, y + 18 + lIdx * lineH);
      });
    }

    // 12. رقم الصفحة المصدر (كامل مع التفاف النص بدون قص)
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0284C7';
    ctx.font = '600 10px "JetBrains Mono", "IBM Plex Sans Arabic", sans-serif';
    sourceLines.forEach((ln, lIdx) => {
      ctx.fillText(ln, col.source, y + 18 + lIdx * lineH);
    });

    y += rowH;
  };

  for (const cat of BOQ_CATEGORIES) {
    const catItems = items.filter((it) => it.categoryId === cat.id);
    if (catItems.length === 0) continue;

    if (y + 68 > maxY) {
      pushAndStartNewPage();
    }

    const catSubtotal = catItems.reduce(
      (s, it) =>
        s + (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
      0
    );

    // Category Band
    ctx.fillStyle = '#EEF2F6';
    ctx.fillRect(margin, y, contentW, 30);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(margin, y, contentW, 30);

    ctx.fillStyle = '#9A732B';
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.fillText(cat.code, margin + 10, y + 20);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 13px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      truncateText(ctx, `${cat.nameEn}  |  ${cat.nameAr}`, 1200),
      margin + 46,
      y + 20
    );

    y += 30;

    if (cat.id === '07') {
      const subGroups = groupCategory07ForExport(catItems);
      for (const sg of subGroups) {
        if (sg.label) {
          if (y + 26 > maxY) pushAndStartNewPage();
          ctx.fillStyle = '#F8FAFC';
          ctx.fillRect(margin, y, contentW, 24);
          ctx.fillStyle = '#0284C7';
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.font = 'bold 12px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
          ctx.fillText(sg.label, margin + 20, y + 17);
          y += 24;
        }
        sg.rows.forEach((item, idx) => drawItemRow(item, idx, cat.code));
      }
    } else {
      catItems.forEach((item, idx) => drawItemRow(item, idx, cat.code));
    }

    // Section Subtotal Row
    if (y + 28 > maxY) {
      pushAndStartNewPage();
    }
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(margin, y, contentW, 28);
    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(margin, y + 28);
    ctx.lineTo(pageW - margin, y + 28);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.font = 'bold 12px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `Section ${cat.code} Subtotal / إجمالي القسم ${cat.code}:`,
      col.rate,
      y + 19
    );

    ctx.fillStyle = '#9A732B';
    ctx.font = 'bold 13px "JetBrains Mono", monospace';
    ctx.fillText(`AED ${fmt(catSubtotal)}`, col.total, y + 19);
    y += 28;
  }

  // Final Totals Summary Block
  if (y + 116 > maxY) {
    pushAndStartNewPage();
  }
  y += 14;
  const summaryRows = [
    {
      label: 'SUB TOTAL EXCLUDING VAT  |  المجموع الفرعي قبل الضريبة',
      value: `AED ${fmt(subtotal)}`,
      bg: '#F8FAFC',
      textColor: '#0F172A',
    },
    {
      label: 'VAT 5%  |  ضريبة القيمة المضافة 5%',
      value: `AED ${fmt(vat)}`,
      bg: '#F0F9FF',
      textColor: '#0284C7',
    },
    {
      label: 'GRAND TOTAL INCLUDING 5% VAT  |  الإجمالي النهائي شامل ضريبة 5%',
      value: `AED ${fmt(grandTotal)}`,
      bg: '#FEF3C7',
      textColor: '#9A732B',
    },
  ];

  const summaryBoxW = 760;
  const summaryX = pageW - margin - summaryBoxW;
  for (const sr of summaryRows) {
    ctx.fillStyle = sr.bg;
    ctx.fillRect(summaryX, y, summaryBoxW, 32);
    ctx.strokeStyle = '#CBD5E1';
    ctx.strokeRect(summaryX, y, summaryBoxW, 32);

    ctx.fillStyle = '#0F172A';
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(sr.label, summaryX + 14, y + 21);

    ctx.fillStyle = sr.textColor;
    ctx.textAlign = 'right';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText(sr.value, summaryX + summaryBoxW - 14, y + 21);
    y += 32;
  }

  pages.push(canvas.toDataURL('image/png'));

  const pdf = new jsPDF({
    orientation: 'landscape',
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
    pdf.text(`Page ${idx + 1} of ${pages.length}`, pdfW - 32, pdfH - 16, {
      align: 'right',
    });
  });

  pdf.save(pdfFileName);
}
