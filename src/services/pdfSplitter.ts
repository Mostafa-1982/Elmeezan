import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { BoqZoneKey, PdfCompressionMode } from '../types/boq';
import {
  extractPageTextAndShxTableCrops,
  type ShxTableCropPayload,
} from './pdfVectorText';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// Safe threshold for direct single-page PDF upload (~2.4 MB raw -> ~3.2 MB base64)
// Prevents HTTP 413 Payload Too Large across Cloud Run / proxy gateways.
export const MAX_DIRECT_PDF_PAGE_BYTES = 2_400_000;
// Threshold above which a single Scanned PDF page is rasterized to 200 DPI
export const SCANNED_PAGE_COMPRESS_THRESHOLD_BYTES = 1_800_000;
const MAX_PNG_BYTES = 3_200_000;
const MAX_CANVAS_SIDE = 3200;
const MAX_SCANNED_CANVAS_SIDE = 4400;

export interface PreparedPagePayload {
  pageNumber: number;
  totalPages: number;
  payloadBase64: string;
  payloadMimeType: 'application/pdf' | 'image/png';
  convertedToPng: boolean;
  singlePagePdfBytes?: Uint8Array;
  vectorTextSummary?: string;
  titleBlockHint?: string;
  zoneHint?: BoqZoneKey | null;
  shxTableCrops?: ShxTableCropPayload[];
}

export interface PdfCompressionSummary {
  originalSizeBytes: number;
  compressedSizeBytes: number;
  compressionMode: PdfCompressionMode;
  compressionSavedPercent: number;
  keptOriginal: boolean;
}

export interface ValidatedPdfHandle {
  fileName: string;
  sizeBytes: number;
  totalPages: number;
  pdfDoc: PDFDocument;
  rawBytes: Uint8Array;
  originalBytes?: Uint8Array;
  compressionSummary?: PdfCompressionSummary;
}

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(''));
}

export function base64ToUint8(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function dataUrlToUint8(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
  return base64ToUint8(base64);
}

function stripPdfDocumentMetadata(doc: PDFDocument) {
  try {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setProducer('');
    doc.setCreator('');
  } catch {
    // Non-fatal on malformed metadata dictionaries
  }
}

export async function loadPdfHandleFromBytes(
  fileName: string,
  sizeBytes: number,
  rawBytes: Uint8Array
): Promise<ValidatedPdfHandle> {
  const header = String.fromCharCode(...rawBytes.subarray(0, 16));
  if (!header.includes('%PDF-')) {
    throw new Error(
      `الملف «${fileName}» تالف أو لا يحمل بنية PDF قياسية. يرجى إعادة طباعة الملف كـ PDF قياسي (Print to PDF) ثم رفعه.`
    );
  }

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(rawBytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      msg.includes('encrypt') ||
      msg.includes('password') ||
      msg.includes('cipher')
    ) {
      throw new Error(
        `الملف «${fileName}» محمي بكلمة مرور أو مشفّر. يرجى فك الحماية أو إعادة طباعته كملف PDF قياسي (Print to PDF) بدون كلمة مرور.`
      );
    }
    throw new Error(
      `الملف «${fileName}» تالف أو غير قابل للقراءة. يرجى إعادة حفظه أو طباعته كملف PDF قياسي ثم إعادة المحاولة.`
    );
  }

  if (pdfDoc.isEncrypted) {
    throw new Error(
      `الملف «${fileName}» محمي بكلمة مرور. يرجى فك الحماية أو إعادة طباعته كملف PDF قياسي ثم المحاولة.`
    );
  }

  const totalPages = pdfDoc.getPageCount();
  if (totalPages === 0) {
    throw new Error(
      `الملف «${fileName}» فارغ ولا يحتوي على أي صفحات. يرجى التحقق من الملف.`
    );
  }

  return {
    fileName,
    sizeBytes,
    totalPages,
    pdfDoc,
    rawBytes,
    originalBytes: rawBytes,
  };
}

/**
 * Validates that the uploaded PDF is non-empty, unencrypted, and contains >= 1 page
 * before sending anything to the server.
 */
export async function validateAndLoadPdf(file: File): Promise<ValidatedPdfHandle> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error(
      `الملف «${file.name}» ليس بصيغة PDF صالحة. يرجى اختيار ملفات PDF فقط.`
    );
  }

  if (file.size === 0) {
    throw new Error(
      `الملف «${file.name}» فارغ (0 بايت). يرجى التأكد من سلامة الملف أو إعادة تصديره كملف PDF قياسي.`
    );
  }

  let rawBytes: Uint8Array;
  try {
    const buffer = await file.arrayBuffer();
    rawBytes = new Uint8Array(buffer);
  } catch {
    throw new Error(
      `تعذر قراءة الملف «${file.name}» من المتصفح. يرجى إعادة المحاولة.`
    );
  }

  return loadPdfHandleFromBytes(file.name, file.size, rawBytes);
}

/**
 * Classifies each page of a PDF locally as 'Vector' (AutoCAD/CAD/native text+paths)
 * or 'Scanned' (raster-only page without vector CAD paths/text).
 */
async function detectPageKinds(
  rawBytes: Uint8Array,
  totalPages: number
): Promise<Array<'Vector' | 'Scanned'>> {
  const kinds: Array<'Vector' | 'Scanned'> = new Array(totalPages).fill('Vector');
  const OPS = pdfjsLib.OPS;
  const loadingTask = pdfjsLib.getDocument({
    data: rawBytes.slice(),
    useWorkerFetch: false,
  });

  try {
    const pdfProxy = await loadingTask.promise;
    for (let p = 1; p <= totalPages; p++) {
      try {
        const page = await pdfProxy.getPage(p);
        const [opList, textContent] = await Promise.all([
          page.getOperatorList(),
          page.getTextContent(),
        ]);

        let imageOps = 0;
        let vectorOps = 0;
        for (const fn of opList.fnArray) {
          if (
            fn === OPS.paintImageXObject ||
            fn === OPS.paintInlineImageXObject ||
            fn === OPS.paintImageMaskXObject ||
            fn === OPS.paintImageXObjectRepeat
          ) {
            imageOps++;
          } else if (
            fn === OPS.constructPath ||
            fn === OPS.stroke ||
            fn === OPS.fill ||
            fn === OPS.eoFill ||
            fn === OPS.fillStroke ||
            fn === OPS.eoFillStroke
          ) {
            vectorOps++;
          }
        }

        const textItems = textContent.items.filter(
          (it) => 'str' in it && String(it.str).trim().length > 0
        ).length;

        // Scanned page: contains raster image(s), practically zero CAD vector paths & zero text
        const isScanned = imageOps > 0 && textItems < 5 && vectorOps < 25;
        kinds[p - 1] = isScanned ? 'Scanned' : 'Vector';
      } catch {
        kinds[p - 1] = 'Vector';
      }
    }
  } catch {
    // Fallback conservatively to Vector so CAD lines are never rasterized on detection error
  } finally {
    await loadingTask.destroy();
  }

  return kinds;
}

async function renderScannedPage200DpiJpeg(
  rawBytes: Uint8Array,
  pageNumber: number
): Promise<Uint8Array | null> {
  const loadingTask = pdfjsLib.getDocument({
    data: rawBytes.slice(),
    useWorkerFetch: false,
  });
  try {
    const pdfProxy = await loadingTask.promise;
    const page = await pdfProxy.getPage(pageNumber);
    let scale = 200 / 72; // 200 DPI for crisp dimensions & numbers
    const baseViewport = page.getViewport({ scale });
    const longestSide = Math.max(baseViewport.width, baseViewport.height);
    if (longestSide > MAX_SCANNED_CANVAS_SIDE) {
      scale = scale * (MAX_SCANNED_CANVAS_SIDE / longestSide);
    }

    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      canvas,
      viewport,
    }).promise;

    const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    return dataUrlToUint8(jpgDataUrl);
  } catch {
    return null;
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Smart local PDF compressor:
 * - Vector pages (AutoCAD/CAD) are NEVER converted to images: uses `useObjectStreams: true`
 *   and strips metadata to preserve 100% vector line & text precision.
 * - Scanned pages exceeding 1.8 MB per page are rendered at 200 DPI (preserving crisp digits)
 *   and re-embedded only if smaller.
 * - Automatically keeps the original file if compressed output is not smaller.
 */
export async function compressPdfSmart(
  sourceBytes: Uint8Array,
  fileName: string
): Promise<ValidatedPdfHandle> {
  const baseHandle = await loadPdfHandleFromBytes(
    fileName,
    sourceBytes.byteLength,
    sourceBytes
  );
  const originalSizeBytes = sourceBytes.byteLength;
  const pageKinds = await detectPageKinds(sourceBytes, baseHandle.totalPages);
  const hasAnyScanned = pageKinds.some((k) => k === 'Scanned');
  const overallMode: PdfCompressionMode = hasAnyScanned ? 'Scanned' : 'Vector';

  const outDoc = await PDFDocument.create({ updateMetadata: false });
  stripPdfDocumentMetadata(outDoc);

  for (let i = 0; i < baseHandle.totalPages; i++) {
    const kind = pageKinds[i];
    if (kind === 'Scanned') {
      // Measure isolated scanned page size before deciding whether 200 DPI compression is needed
      const singleCheckDoc = await PDFDocument.create({ updateMetadata: false });
      stripPdfDocumentMetadata(singleCheckDoc);
      const [checkPage] = await singleCheckDoc.copyPages(baseHandle.pdfDoc, [i]);
      singleCheckDoc.addPage(checkPage);
      const singleCheckBytes = await singleCheckDoc.save({
        useObjectStreams: true,
        addDefaultPage: false,
      });

      if (singleCheckBytes.byteLength > SCANNED_PAGE_COMPRESS_THRESHOLD_BYTES) {
        const jpgBytes = await renderScannedPage200DpiJpeg(sourceBytes, i + 1);
        if (jpgBytes && jpgBytes.byteLength < singleCheckBytes.byteLength) {
          const origPage = baseHandle.pdfDoc.getPage(i);
          const { width, height } = origPage.getSize();
          const jpgImage = await outDoc.embedJpg(jpgBytes);
          const newPage = outDoc.addPage([width, height]);
          newPage.drawImage(jpgImage, { x: 0, y: 0, width, height });
          continue;
        }
      }
    }

    // Vector page (or scanned page <= 1.8 MB / already optimal): preserve vector stream verbatim
    const [copiedPage] = await outDoc.copyPages(baseHandle.pdfDoc, [i]);
    outDoc.addPage(copiedPage);
  }

  const compressedBytes = await outDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
    objectsPerTick: 50,
  });

  if (compressedBytes.byteLength < originalSizeBytes) {
    const compressedDoc = await PDFDocument.load(compressedBytes, {
      ignoreEncryption: false,
      updateMetadata: false,
    });
    const savedPct = Math.max(
      1,
      Math.round(
        ((originalSizeBytes - compressedBytes.byteLength) / originalSizeBytes) *
          100
      )
    );
    return {
      fileName,
      sizeBytes: compressedBytes.byteLength,
      totalPages: compressedDoc.getPageCount(),
      pdfDoc: compressedDoc,
      rawBytes: compressedBytes,
      originalBytes: sourceBytes,
      compressionSummary: {
        originalSizeBytes,
        compressedSizeBytes: compressedBytes.byteLength,
        compressionMode: overallMode,
        compressionSavedPercent: savedPct,
        keptOriginal: false,
      },
    };
  }

  // Keep original automatically if compression did not shrink size
  return {
    ...baseHandle,
    originalBytes: sourceBytes,
    compressionSummary: {
      originalSizeBytes,
      compressedSizeBytes: originalSizeBytes,
      compressionMode: overallMode,
      compressionSavedPercent: 0,
      keptOriginal: true,
    },
  };
}

/**
 * Renders a 1-page PDF buffer to a crisp PNG at 150–200 DPI (default 180 DPI,
 * stepping down to 150 DPI if PNG exceeds safe transfer threshold).
 */
export async function renderSinglePagePdfToPngBase64(
  singlePagePdfBytes: Uint8Array
): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({
    data: singlePagePdfBytes.slice(),
    useWorkerFetch: false,
  });

  const pdfProxy = await loadingTask.promise;
  try {
    const page = await pdfProxy.getPage(1);
    const dpiSteps = [180, 150];

    for (const dpi of dpiSteps) {
      let scale = dpi / 72;
      const baseViewport = page.getViewport({ scale });
      const longestSide = Math.max(baseViewport.width, baseViewport.height);
      if (longestSide > MAX_CANVAS_SIDE) {
        scale = scale * (MAX_CANVAS_SIDE / longestSide);
      }

      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('تعذر تهيئة لوحة الرسم لتحويل الصفحة إلى صورة PNG.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        canvas,
        viewport,
      }).promise;

      const dataUrl = canvas.toDataURL('image/png');
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
      const estBytes = Math.floor((base64.length * 3) / 4);

      if (estBytes <= MAX_PNG_BYTES || dpi === dpiSteps[dpiSteps.length - 1]) {
        return base64;
      }
    }

    throw new Error('تعذر ضغط الصفحة إلى صورة PNG ضمن الحد المسموح.');
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Extracts a single page using pdf-lib with `useObjectStreams: true`.
 * Automatically converts the page to a 150–200 DPI PNG if the extracted page
 * exceeds MAX_DIRECT_PDF_PAGE_BYTES.
 */
export async function prepareSinglePagePayload(
  handle: ValidatedPdfHandle,
  pageIndex: number
): Promise<PreparedPagePayload> {
  const pageNumber = pageIndex + 1;
  const singleDoc = await PDFDocument.create({ updateMetadata: false });
  stripPdfDocumentMetadata(singleDoc);
  const [copiedPage] = await singleDoc.copyPages(handle.pdfDoc, [pageIndex]);
  singleDoc.addPage(copiedPage);

  const singleBytes = await singleDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  // Extract spatial PDF vector text, Title Block zone identity, and high-contrast grayscale SHX table crops
  let vectorTextSummary: string | undefined;
  let titleBlockHint: string | undefined;
  let zoneHint: BoqZoneKey | null | undefined;
  let shxTableCrops: ShxTableCropPayload[] | undefined;

  try {
    const textCtx = await extractPageTextAndShxTableCrops(singleBytes);
    vectorTextSummary = textCtx.vectorTextSummary || undefined;
    titleBlockHint = textCtx.titleBlockHint;
    zoneHint = textCtx.zoneHint;
    if (textCtx.shxTableCrops.length > 0) {
      shxTableCrops = textCtx.shxTableCrops;
    }
  } catch {
    // Non-fatal fallback: continue with pure visual/PDF payload
  }

  const trimCropsToBudget = (
    mainBase64Len: number,
    crops?: ShxTableCropPayload[]
  ): ShxTableCropPayload[] | undefined => {
    if (!crops || crops.length === 0) return undefined;
    const kept: ShxTableCropPayload[] = [];
    let runningB64 = mainBase64Len;
    // Keep total JSON body safely under Express 16 MB / gateway ~11 MB ceiling
    const MAX_TOTAL_B64_CHARS = 10_500_000;
    for (const crop of crops.slice(0, 2)) {
      if (runningB64 + crop.imageBase64.length <= MAX_TOTAL_B64_CHARS) {
        kept.push(crop);
        runningB64 += crop.imageBase64.length;
      }
    }
    return kept.length > 0 ? kept : undefined;
  };

  if (singleBytes.byteLength <= MAX_DIRECT_PDF_PAGE_BYTES) {
    const payloadBase64 = uint8ToBase64(singleBytes);
    return {
      pageNumber,
      totalPages: handle.totalPages,
      payloadBase64,
      payloadMimeType: 'application/pdf',
      convertedToPng: false,
      singlePagePdfBytes: singleBytes,
      vectorTextSummary,
      titleBlockHint,
      zoneHint,
      shxTableCrops: trimCropsToBudget(payloadBase64.length, shxTableCrops),
    };
  }

  const pngBase64 = await renderSinglePagePdfToPngBase64(singleBytes);
  return {
    pageNumber,
    totalPages: handle.totalPages,
    payloadBase64: pngBase64,
    payloadMimeType: 'image/png',
    convertedToPng: true,
    singlePagePdfBytes: singleBytes,
    vectorTextSummary,
    titleBlockHint,
    zoneHint,
    shxTableCrops: trimCropsToBudget(pngBase64.length, shxTableCrops),
  };
}
