import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// Safe threshold for direct single-page PDF upload (~2.4 MB raw -> ~3.2 MB base64)
// Prevents HTTP 413 Payload Too Large across Cloud Run / proxy gateways.
export const MAX_DIRECT_PDF_PAGE_BYTES = 2_400_000;
const MAX_PNG_BYTES = 3_200_000;
const MAX_CANVAS_SIDE = 3200;

export interface PreparedPagePayload {
  pageNumber: number;
  totalPages: number;
  payloadBase64: string;
  payloadMimeType: 'application/pdf' | 'image/png';
  convertedToPng: boolean;
  singlePagePdfBytes?: Uint8Array;
}

export interface ValidatedPdfHandle {
  fileName: string;
  sizeBytes: number;
  totalPages: number;
  pdfDoc: PDFDocument;
  rawBytes: Uint8Array;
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

export async function loadPdfHandleFromBytes(
  fileName: string,
  sizeBytes: number,
  rawBytes: Uint8Array
): Promise<ValidatedPdfHandle> {
  // Quick PDF header signature check (%PDF-)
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
 * Renders a 1-page PDF buffer to a crisp PNG at 150–200 DPI (default 175 DPI,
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
 * Extracts a single page using pdf-lib. Automatically converts the page to a
 * 150–200 DPI PNG if the extracted page exceeds MAX_DIRECT_PDF_PAGE_BYTES.
 */
export async function prepareSinglePagePayload(
  handle: ValidatedPdfHandle,
  pageIndex: number
): Promise<PreparedPagePayload> {
  const pageNumber = pageIndex + 1;
  const singleDoc = await PDFDocument.create();
  const [copiedPage] = await singleDoc.copyPages(handle.pdfDoc, [pageIndex]);
  singleDoc.addPage(copiedPage);

  const singleBytes = await singleDoc.save();

  if (singleBytes.byteLength <= MAX_DIRECT_PDF_PAGE_BYTES) {
    return {
      pageNumber,
      totalPages: handle.totalPages,
      payloadBase64: uint8ToBase64(singleBytes),
      payloadMimeType: 'application/pdf',
      convertedToPng: false,
      singlePagePdfBytes: singleBytes,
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
  };
}
