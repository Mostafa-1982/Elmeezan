import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { Language } from '../i18n/translations';
import {
  BOQ_CATEGORIES,
  FINISHING_SUBSECTIONS,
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

function statusArabicLabel(item: BoqItem): string {
  if (item.responsibility === 'by_owner' || item.auditStatus === 'by_owner') {
    return 'على المالك';
  }
  switch (item.auditStatus) {
    case 'needs_audit':
      return 'يحتاج تدقيق';
    case 'estimated':
      return 'تقديري';
    case 'priced':
    default:
      return 'مسعّر';
  }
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

function setFormulaCell(
  ws: XLSX.WorkSheet,
  colLetter: string,
  rowOneBased: number,
  formula: string,
  cachedValue: number
) {
  const addr = `${colLetter}${rowOneBased}`;
  ws[addr] = {
    t: 'n',
    f: formula,
    v: Number(cachedValue.toFixed(2)),
    z: '#,##0.00',
  };
}

function setNumberCell(
  ws: XLSX.WorkSheet,
  colLetter: string,
  rowOneBased: number,
  value: number
) {
  const addr = `${colLetter}${rowOneBased}`;
  ws[addr] = {
    t: 'n',
    v: Number(value.toFixed(2)),
    z: '#,##0.00',
  };
}

/**
 * Builds the neutral Excel workbook (.xlsx) with:
 * - Project metadata header table ONLY (Client, Consultant, Project Description, Date; no contractor company/logo)
 * - Exact 10 columns
 * - Live Excel formulas for TOTAL AMOUNT (=F*G), section subtotals (SUMIF excluding على المالك),
 *   SUB TOTAL EXCLUDING VAT (=SUM of section subtotals), VAT 5%, and GRAND TOTAL INCLUDING 5% VAT
 * - RTL sheet support
 */
export function buildBoqExcelWorkbook(
  items: BoqItem[],
  lang: Language,
  projectInfo?: ProjectMetadata
): { workbook: XLSX.WorkBook; fileName: string } {
  const { subtotal, vat, grandTotal } = computeSummary(items);
  const meta = resolveDisplayProjectMetadata(projectInfo);
  const fileName = buildBoqFileName(projectInfo, 'xlsx', lang, meta.issueDate);

  const rows: (string | number)[][] = [
    ['BILL OF QUANTITIES (BOQ) | جدول الكميات الهندسية'],
    ['اسم العميل', meta.clientName],
    ['اسم الاستشاري', meta.consultantName],
    ['بيان المشروع', meta.projectDescription],
    ['تاريخ الإصدار', meta.issueDate],
    [],
    [
      'SN',
      'DESCRIPTION (English)',
      'الوصف (عربي)',
      'UNIT',
      'P.S / P.C Rate (AED)',
      'QTY',
      'RATE (AED)',
      'TOTAL AMOUNT (AED)',
      'الحالة',
      'رقم الصفحة المصدر',
    ],
  ];

  // Track formula placements using 1-based Excel row numbers
  const itemFormulaRows: Array<{
    excelRow: number;
    isByOwner: boolean;
    lineTotal: number;
    hasPsRate: boolean;
    psRate: number;
    unitPrice: number;
  }> = [];

  const sectionSubtotals: Array<{
    excelRow: number;
    startRow: number;
    endRow: number;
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

    // Category heading row
    rows.push([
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
    ]);

    const firstItemRowOneBased = rows.length + 1;

    const pushItemRow = (item: BoqItem, idx: number) => {
      const isByOwner = item.responsibility === 'by_owner';
      const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
      rows.push([
        item.code || `${cat.code}.${String(idx + 1).padStart(2, '0')}`,
        item.nameEn,
        item.nameAr,
        item.unit,
        item.psPcRate !== null ? Number(item.psPcRate.toFixed(2)) : '',
        item.quantity,
        isByOwner ? 0 : Number(item.unitPrice.toFixed(2)),
        Number(lineTotal.toFixed(2)),
        statusArabicLabel(item),
        `${item.sourceFile.fileName} (ص ${item.sourceFile.pageNumber})`,
      ]);
      const excelRow = rows.length;
      itemFormulaRows.push({
        excelRow,
        isByOwner,
        lineTotal,
        hasPsRate: item.psPcRate !== null,
        psRate: item.psPcRate ?? 0,
        unitPrice: isByOwner ? 0 : item.unitPrice,
      });
    };

    if (cat.id === '07') {
      const subGroups = groupCategory07ForExport(catItems);
      for (const sg of subGroups) {
        if (sg.label) {
          rows.push(['', sg.label, '', '', '', '', '', '', '', '']);
        }
        sg.rows.forEach((item, idx) => pushItemRow(item, idx));
      }
    } else {
      catItems.forEach((item, idx) => pushItemRow(item, idx));
    }

    const lastItemRowOneBased = rows.length;

    rows.push([
      '',
      `Section ${cat.code} Subtotal`,
      `إجمالي القسم ${cat.code}`,
      '',
      '',
      '',
      '',
      Number(catSubtotal.toFixed(2)),
      '',
      '',
    ]);
    sectionSubtotals.push({
      excelRow: rows.length,
      startRow: firstItemRowOneBased,
      endRow: lastItemRowOneBased,
      cachedTotal: catSubtotal,
    });
  }

  rows.push([]);
  rows.push([
    '',
    'SUB TOTAL EXCLUDING VAT',
    'المجموع الفرعي قبل الضريبة',
    '',
    '',
    '',
    '',
    Number(subtotal.toFixed(2)),
    '',
    '',
  ]);
  const subtotalExcelRow = rows.length;

  rows.push([
    '',
    'VAT 5%',
    'ضريبة القيمة المضافة 5%',
    '',
    '',
    '',
    '',
    Number(vat.toFixed(2)),
    '',
    '',
  ]);
  const vatExcelRow = rows.length;

  rows.push([
    '',
    'GRAND TOTAL INCLUDING 5% VAT',
    'الإجمالي النهائي شامل ضريبة 5%',
    '',
    '',
    '',
    '',
    Number(grandTotal.toFixed(2)),
    '',
    '',
  ]);
  const grandTotalExcelRow = rows.length;

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // Inject live Excel formulas into TOTAL AMOUNT (H), Section Subtotals, and VAT Summary
  for (const rowMeta of itemFormulaRows) {
    if (rowMeta.hasPsRate) {
      setNumberCell(ws, 'E', rowMeta.excelRow, rowMeta.psRate);
    }
    setNumberCell(ws, 'G', rowMeta.excelRow, rowMeta.unitPrice);
    if (rowMeta.isByOwner) {
      setNumberCell(ws, 'H', rowMeta.excelRow, 0);
    } else {
      setFormulaCell(
        ws,
        'H',
        rowMeta.excelRow,
        `F${rowMeta.excelRow}*G${rowMeta.excelRow}`,
        rowMeta.lineTotal
      );
    }
  }

  for (const sec of sectionSubtotals) {
    setFormulaCell(
      ws,
      'H',
      sec.excelRow,
      `SUMIF(I${sec.startRow}:I${sec.endRow},"<>على المالك",H${sec.startRow}:H${sec.endRow})`,
      sec.cachedTotal
    );
  }

  const subtotalFormula =
    sectionSubtotals.length > 0
      ? `SUM(${sectionSubtotals.map((s) => `H${s.excelRow}`).join(',')})`
      : '0';
  setFormulaCell(ws, 'H', subtotalExcelRow, subtotalFormula, subtotal);
  setFormulaCell(ws, 'H', vatExcelRow, `H${subtotalExcelRow}*0.05`, vat);
  setFormulaCell(
    ws,
    'H',
    grandTotalExcelRow,
    `H${subtotalExcelRow}+H${vatExcelRow}`,
    grandTotal
  );

  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 1 }, e: { r: 1, c: 9 } },
    { s: { r: 2, c: 1 }, e: { r: 2, c: 9 } },
    { s: { r: 3, c: 1 }, e: { r: 3, c: 9 } },
    { s: { r: 4, c: 1 }, e: { r: 4, c: 9 } },
  ];

  ws['!cols'] = [
    { wch: 16 },
    { wch: 42 },
    { wch: 38 },
    { wch: 10 },
    { wch: 18 },
    { wch: 11 },
    { wch: 14 },
    { wch: 20 },
    { wch: 14 },
    { wch: 24 },
  ];
  ws['!views'] = [{ rightToLeft: lang === 'ar' }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, ws, 'BOQ');

  return { workbook, fileName };
}

export function exportBoqToExcel(
  items: BoqItem[],
  lang: Language,
  projectInfo?: ProjectMetadata
): string {
  const { workbook, fileName } = buildBoqExcelWorkbook(
    items,
    lang,
    projectInfo
  );
  XLSX.writeFile(workbook, fileName);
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
  const { workbook, fileName } = buildBoqExcelWorkbook(
    items,
    lang,
    projectInfo
  );
  const arrayOut = XLSX.write(workbook, {
    bookType: 'xlsx',
    type: 'array',
  }) as ArrayBuffer;
  const xlsxBlob = new Blob([arrayOut], {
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

/**
 * Exports a clean neutral bilingual Arabic/English BOQ PDF report (A4 Landscape)
 * with the 4-row Project Metadata header table (Client, Consultant, Project Description, Issue Date),
 * exact 10 columns, 16 standard sections, section subtotals, and 5% VAT totals,
 * with no company name, logo, or contact block.
 */
export async function exportBoqToPdf(
  items: BoqItem[],
  projectInfo?: ProjectMetadata,
  lang: Language = 'ar'
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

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
        // Right-aligned RTL label cell + value cell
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

  // Column X offsets across contentW (1662px)
  const col = {
    sn: margin + 10,
    descEn: margin + 84,
    descAr: margin + 455,
    unit: margin + 845,
    psRate: margin + 960,
    qty: margin + 1065,
    rate: margin + 1190,
    total: margin + 1345,
    status: margin + 1445,
    source: pageW - margin - 10,
  };

  const drawTableHeader = (ctx: CanvasRenderingContext2D, y: number) => {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(margin, y, contentW, 38);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 12px "IBM Plex Sans Arabic", "Plus Jakarta Sans", sans-serif';
    ctx.direction = 'ltr';

    ctx.textAlign = 'left';
    ctx.fillText('SN', col.sn, y + 24);
    ctx.fillText('DESCRIPTION (English)', col.descEn, y + 24);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText('الوصف (عربي)', col.descAr + 315, y + 24);

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillText('UNIT', col.unit, y + 24);

    ctx.textAlign = 'right';
    ctx.fillText('P.S / P.C (AED)', col.psRate, y + 24);
    ctx.fillText('QTY', col.qty, y + 24);
    ctx.fillText('RATE (AED)', col.rate, y + 24);
    ctx.fillText('TOTAL AMOUNT', col.total, y + 24);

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
    const rowH = 34;
    if (y + rowH > maxY) {
      pushAndStartNewPage();
    }

    const isByOwner = item.responsibility === 'by_owner';
    const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
    const sn = item.code || `${catCode}.${String(idx + 1).padStart(2, '0')}`;

    ctx.fillStyle = '#FFFFFF';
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
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(truncateText(ctx, sn, 66), col.sn, y + 22);

    // 2. DESCRIPTION (English)
    ctx.fillStyle = '#0F172A';
    ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(truncateText(ctx, item.nameEn, 355), col.descEn, y + 22);

    // 3. الوصف (عربي)
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = '500 12px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(truncateText(ctx, item.nameAr, 310), col.descAr + 315, y + 22);

    // 4. UNIT
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#334155';
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillText(item.unit, col.unit, y + 22);

    // 5. P.S / P.C Rate (AED)
    ctx.textAlign = 'right';
    ctx.fillStyle = item.psPcRate !== null ? '#9A732B' : '#94A3B8';
    ctx.fillText(
      item.psPcRate !== null ? fmt(item.psPcRate) : '—',
      col.psRate,
      y + 22
    );

    // 6. QTY
    ctx.fillStyle = '#0F172A';
    ctx.fillText(String(item.quantity), col.qty, y + 22);

    // 7. RATE (AED)
    ctx.fillText(isByOwner ? '0.00' : fmt(item.unitPrice), col.rate, y + 22);

    // 8. TOTAL AMOUNT (AED)
    ctx.font = 'bold 12px "JetBrains Mono", monospace';
    ctx.fillStyle = isByOwner ? '#64748B' : '#0F172A';
    ctx.fillText(fmt(lineTotal), col.total, y + 22);

    // 9. الحالة
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.font = '600 12px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillStyle = isByOwner ? '#64748B' : '#047857';
    ctx.fillText(statusArabicLabel(item), col.status, y + 22);

    // 10. رقم الصفحة المصدر
    ctx.direction = 'ltr';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#475569';
    ctx.font = '500 11px "JetBrains Mono", "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(
      truncateText(
        ctx,
        `${item.sourceFile.fileName} (p.${item.sourceFile.pageNumber})`,
        155
      ),
      col.source,
      y + 22
    );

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
