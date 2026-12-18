import type {
  BoqItem,
  BoqZoneKey,
  EngineeringDiscipline,
  ExtractedPdfItemPayload,
} from '../types/boq';
import { renderSinglePagePdfToPngBase64 } from './pdfSplitter';
import type { ShxTableCropPayload } from './pdfVectorText';

export interface AnalyzePageResponse {
  detectedDiscipline: EngineeringDiscipline;
  pageNumber: number;
  recoveredPartial?: boolean;
  items: ExtractedPdfItemPayload[];
}

export interface AnalyzePageParams {
  fileName: string;
  pageNumber: number;
  totalPages: number;
  disciplineHint: EngineeringDiscipline;
  payloadBase64: string;
  payloadMimeType: 'application/pdf' | 'image/png';
  singlePagePdfBytes?: Uint8Array;
  vectorTextSummary?: string;
  titleBlockHint?: string;
  zoneHint?: BoqZoneKey | null;
  shxTableCrops?: ShxTableCropPayload[];
  existingItems: BoqItem[];
  signal?: AbortSignal;
  onRetryScheduled?: (info: {
    attempt: number;
    maxRetries: number;
    delayMs: number;
    reason: string;
  }) => void;
}

const RETRY_DELAYS_MS = [2000, 4000, 8000];
const TRANSIENT_HTTP_CODES = new Set([429, 500, 502, 503, 504]);
const CLIENT_REQUEST_TIMEOUT_MS = 240_000;
const SESSION_KEY_STORAGE = 'almeezan_session_gemini_key';

export function getSessionGeminiKey(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function setSessionGeminiKey(rawKey: string): void {
  try {
    const trimmed = rawKey.trim();
    if (trimmed) {
      sessionStorage.setItem(SESSION_KEY_STORAGE, trimmed);
    } else {
      sessionStorage.removeItem(SESSION_KEY_STORAGE);
    }
  } catch {
    // ignore sessionStorage restriction
  }
}

export async function fetchServerKeyStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/takeoff/key-status', { method: 'GET' });
    if (!res.ok) return true;
    const data = (await res.json()) as { serverKeyConfigured?: boolean };
    return Boolean(data.serverKeyConfigured);
  } catch {
    return true;
  }
}

export class TakeoffRequestError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'TakeoffRequestError';
    this.status = status;
  }
}

export class MissingGeminiKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingGeminiKeyError';
  }
}

export class TakeoffPausedError extends Error {
  constructor() {
    super('تم إيقاف التحليل مؤقتاً بناءً على طلب المستخدم.');
    this.name = 'TakeoffPausedError';
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new TakeoffPausedError());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new TakeoffPausedError());
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function formatHttpErrorMessage(status: number, serverError?: string): string {
  if (serverError && serverError.trim().length > 0) {
    return serverError.trim();
  }
  switch (status) {
    case 400:
      return 'طلب غير صالح أو ملف تالف (HTTP 400).';
    case 413:
      return 'حجم الصفحة يتجاوز الحد المسموح للإرسال (HTTP 413).';
    case 429:
      return 'تم تجاوز معدل الطلبات المؤقت (HTTP 429).';
    case 500:
      return 'خطأ داخلي في الخادم أثناء تحليل الصفحة (HTTP 500).';
    case 502:
      return 'استجابة غير مكتملة من خادم الذكاء الاصطناعي (HTTP 502).';
    case 503:
      return 'الخدمة غير متاحة مؤقتاً بسبب الضغط (HTTP 503).';
    case 504:
      return 'انتهت مهلة الاتصال بالخادم أثناء تحليل الصفحة (HTTP 504).';
    default:
      return `فشل تحليل الصفحة برمز خطأ (HTTP ${status}).`;
  }
}

async function postSinglePageOnce(params: {
  fileName: string;
  pageNumber: number;
  totalPages: number;
  disciplineHint: EngineeringDiscipline;
  payloadBase64: string;
  payloadMimeType: 'application/pdf' | 'image/png';
  vectorTextSummary?: string;
  titleBlockHint?: string;
  zoneHint?: BoqZoneKey | null;
  shxTableCrops?: ShxTableCropPayload[];
  existingItemsSummary: Array<{
    canonicalKey: string;
    nameAr: string;
    sourceFile: string;
    pageNumber: number;
  }>;
  signal?: AbortSignal;
}): Promise<AnalyzePageResponse> {
  if (params.signal?.aborted) {
    throw new TakeoffPausedError();
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const timer = window.setTimeout(
    () => controller.abort(),
    CLIENT_REQUEST_TIMEOUT_MS
  );

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const sessionKey = getSessionGeminiKey();
    if (sessionKey) {
      headers['x-gemini-api-key'] = sessionKey;
    }

    const response = await fetch('/api/takeoff/analyze-pdf', {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        fileName: params.fileName,
        pageNumber: params.pageNumber,
        totalPages: params.totalPages,
        disciplineHint: params.disciplineHint,
        payloadBase64: params.payloadBase64,
        payloadMimeType: params.payloadMimeType,
        vectorTextSummary: params.vectorTextSummary,
        titleBlockHint: params.titleBlockHint,
        zoneHint: params.zoneHint,
        shxTableCrops: params.shxTableCrops,
        existingItemsSummary: params.existingItemsSummary,
      }),
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const serverMsg =
        typeof payload?.error === 'string' ? payload.error : undefined;
      if (
        payload?.code === 'MISSING_API_KEY' ||
        response.status === 401 ||
        response.status === 403
      ) {
        throw new MissingGeminiKeyError(
          serverMsg ||
            'مفتاح Gemini API غير مهيأ على الخادم أو غير صالح. يرجى إدخال مفتاح مؤقت للجلسة الحالية.'
        );
      }
      throw new TakeoffRequestError(
        formatHttpErrorMessage(response.status, serverMsg),
        response.status
      );
    }

    return {
      detectedDiscipline: payload.detectedDiscipline || params.disciplineHint,
      pageNumber: Number(payload.pageNumber) || params.pageNumber,
      recoveredPartial: Boolean(payload.recoveredPartial),
      items: Array.isArray(payload.items) ? payload.items : [],
    };
  } catch (err) {
    if (params.signal?.aborted) {
      throw new TakeoffPausedError();
    }
    if (
      err instanceof TakeoffPausedError ||
      err instanceof TakeoffRequestError ||
      err instanceof MissingGeminiKeyError
    ) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new TakeoffRequestError(
        'انتهت مهلة انتظار استجابة الخادم لهذه الصفحة (Timeout).',
        504
      );
    }
    throw new TakeoffRequestError(
      'انقطع الاتصال بالشبكة أو الخادم أثناء إرسال الصفحة. سيتم التحقق وإعادة المحاولة.',
      0
    );
  } finally {
    window.clearTimeout(timer);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Sends a single extracted page (PDF or 150-200 DPI PNG) sequentially with
 * automatic escalating backoff retries (2s -> 4s -> 8s) on transient failures
 * (429, 500, 502, 503, 504, or network disconnection) and auto-PNG fallback on 413.
 */
export async function analyzeSinglePageWithRetry(
  params: AnalyzePageParams
): Promise<{
  response: AnalyzePageResponse;
  finalPayloadBase64: string;
  finalPayloadMimeType: 'application/pdf' | 'image/png';
}> {
  let currentBase64 = params.payloadBase64;
  let currentMime = params.payloadMimeType;
  let convertedOn413 = false;

  const existingItemsSummary = params.existingItems.map((item) => ({
    canonicalKey: item.canonicalKey,
    nameAr: item.nameAr,
    sourceFile: item.sourceFile.fileName,
    pageNumber: item.sourceFile.pageNumber,
  }));

  const maxAttempts = 1 + RETRY_DELAYS_MS.length;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (params.signal?.aborted) {
      throw new TakeoffPausedError();
    }
    try {
      const response = await postSinglePageOnce({
        fileName: params.fileName,
        pageNumber: params.pageNumber,
        totalPages: params.totalPages,
        disciplineHint: params.disciplineHint,
        payloadBase64: currentBase64,
        payloadMimeType: currentMime,
        vectorTextSummary: params.vectorTextSummary,
        titleBlockHint: params.titleBlockHint,
        zoneHint: params.zoneHint,
        shxTableCrops: params.shxTableCrops,
        existingItemsSummary,
        signal: params.signal,
      });

      return {
        response,
        finalPayloadBase64: currentBase64,
        finalPayloadMimeType: currentMime,
      };
    } catch (err) {
      if (err instanceof TakeoffPausedError || params.signal?.aborted) {
        throw new TakeoffPausedError();
      }
      if (err instanceof MissingGeminiKeyError) {
        throw err;
      }

      const reqErr =
        err instanceof TakeoffRequestError
          ? err
          : new TakeoffRequestError(
              err instanceof Error ? err.message : 'فشل تحليل الصفحة.'
            );

      // Automatic 413 safety fallback: rasterize oversized PDF page to 150-200 DPI PNG
      if (
        reqErr.status === 413 &&
        currentMime === 'application/pdf' &&
        params.singlePagePdfBytes &&
        !convertedOn413
      ) {
        convertedOn413 = true;
        currentBase64 = await renderSinglePagePdfToPngBase64(
          params.singlePagePdfBytes
        );
        currentMime = 'image/png';
        continue;
      }

      const isTransient =
        reqErr.status === undefined ||
        reqErr.status === 0 ||
        TRANSIENT_HTTP_CODES.has(reqErr.status);

      if (!isTransient || attempt >= maxAttempts) {
        throw reqErr;
      }

      const delayMs = RETRY_DELAYS_MS[attempt - 1];
      params.onRetryScheduled?.({
        attempt,
        maxRetries: RETRY_DELAYS_MS.length,
        delayMs,
        reason: reqErr.message,
      });
      await sleep(delayMs, params.signal);
    }
  }

  throw new TakeoffRequestError('تعذر إكمال تحليل الصفحة بعد عدة محاولات.');
}
