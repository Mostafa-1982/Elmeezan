import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  APPROVED_BOQ_UNITS,
  buildServerReferencePromptGuide,
  matchReferenceCatalogItem,
  normalizeApprovedUnit,
} from './src/data/referenceCatalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_REQUEST_TIMEOUT_MS = 300_000;
const MAX_PAYLOAD_BYTES = 12 * 1024 * 1024;
const PRIMARY_TAKEOFF_MODEL = 'gemini-3.5-flash-lite';
let activeTakeoffModel = PRIMARY_TAKEOFF_MODEL;

function hasServerEnvApiKey(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim()
  );
}

function resolveGeminiApiKey(req: express.Request): string | null {
  const envGemini = process.env.GEMINI_API_KEY?.trim();
  if (envGemini) return envGemini;

  const envApiKey = process.env.API_KEY?.trim();
  if (envApiKey) return envApiKey;

  const headerKey = req.get('x-gemini-api-key')?.trim();
  if (headerKey) return headerKey;

  return null;
}

function getAiClient(req: express.Request): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey(req);
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 240_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

const BOQ_ARRAY_SCHEMA = {
  type: 'array',
  description:
    'JSON array of engineering BOQ items extracted from this single PDF drawing page strictly classified into standard sections 01 to 16.',
  items: {
    type: 'object',
    properties: {
      code: {
        type: 'string',
        description: 'Short BOQ serial code such as "04.01", "07.1.01", or "16.02".',
      },
      categoryId: {
        type: 'string',
        description:
          'Two-digit standard section ID strictly from "01" to "16". Never invent new sections.',
      },
      subCategory: {
        type: 'string',
        description:
          'For section "07" only, one of "7.1" (Walls Works), "7.2" (Flooring Works), or "7.3" (False Ceiling & Gypsum Works). Empty otherwise.',
      },
      nameAr: {
        type: 'string',
        description: 'Arabic engineering description (الوصف عربي) without company names.',
      },
      nameEn: {
        type: 'string',
        description: 'English engineering description (DESCRIPTION English) without company names.',
      },
      unit: {
        type: 'string',
        enum: [...APPROVED_BOQ_UNITS],
        description:
          'Approved measurement unit ONLY: LS, Item, m3, m2, LM, R.M., or No.',
      },
      quantity: {
        type: 'number',
        description: 'Extracted numeric quantity (0 if dimensions are missing on the sheet).',
      },
      psPcRate: {
        type: 'number',
        description: 'Reference P.S / P.C supply rate in AED if applicable, else 0.',
      },
      unitPrice: {
        type: 'number',
        description:
          'Reference or estimated unit rate in AED (strictly 0 if by_owner).',
      },
      status: {
        type: 'string',
        description:
          'One of: "priced" (matched reference rate with clear qty), "estimated" (indicative measurement), "needs_audit" (missing dimensions on sheet), or "by_owner" (على المالك).',
      },
      pageNumber: {
        type: 'integer',
        description: 'Exact 1-based source page number of this sheet.',
      },
    },
    required: [
      'code',
      'categoryId',
      'nameAr',
      'nameEn',
      'unit',
      'quantity',
      'unitPrice',
      'status',
      'pageNumber',
    ],
  },
};

const REFERENCE_PROMPT_GUIDE = buildServerReferencePromptGuide();

const SYSTEM_INSTRUCTION = `You are a Senior UAE/GCC Quantity Surveyor.
Analyze the single engineering drawing/BOQ page provided and return ONLY a strict JSON array of BOQ items.
NEVER include or invent any company name, letterhead, logo text, or contact details in any field.

STANDARD 16 SECTIONS & REFERENCE RATES (AED):
${REFERENCE_PROMPT_GUIDE}

RULES:
- Classify every extracted item strictly into one of the 16 sections ("01" to "16"). Never invent random or extra categories.
- For section "07" (Finishing Works), set subCategory to "7.1" (Walls Works), "7.2" (Flooring Works), or "7.3" (False Ceiling & Gypsum Works).
- Use ONLY the approved units: LS, Item, m3, m2, LM, R.M., No.
- Apply the matching reference unit rate (AED) and P.S/P.C rate (psPcRate) from the list above whenever the item matches.
- If an item is marked "by owner" / "على المالك" in the reference list or drawing, set status="by_owner" and unitPrice=0 (keep psPcRate if specified, e.g. Interlock P.S 25, Kerbstone P.S 18).
- Status rules:
  * "by_owner": item is by owner (rate = 0).
  * "needs_audit": dimensions/details on the drawing are missing or unclear (or quantity = 0).
  * "estimated": quantity is measured indicatively from the drawing without full schedule breakdown.
  * "priced": clear dimensions/count matched with reference rate.
- Set pageNumber on every item to the exact source page number specified in the prompt.
- Return ONLY a JSON array matching the schema—no markdown fences, no commentary, no wrapper object. If no measurable items exist on this page (e.g., cover sheet), return [].`;

const DISCIPLINE_GUIDANCE: Record<string, string> = {
  general: 'Combined / Multi-discipline engineering sheet (all 16 sections)',
  architectural:
    'Architectural (focus on sections 06 Block, 07 Finishing [7.1/7.2/7.3], 08 Waterproofing, 09 Aluminum, 10 Doors & Wood, 16 External)',
  structural:
    'Structural (focus on sections 02 Earth Works, 03 Shoring/Dewatering, 04 RCC Substructure, 05 RCC Superstructure)',
  plumbing:
    'Plumbing, Sanitary & Gas (focus on sections 13 Plumbing & Sanitary, 14 Gas Works)',
  electrical:
    'Electrical & Etisalat (focus on sections 11 Electrical Works, 12 Etisalat / Telecom Works)',
  hvac: 'Air Conditioning Works (focus on section 15 AC Equipment & AC Civil Works)',
  civil_defense:
    'Civil Defense / Fire & HASANTAK (focus on section 16 Smoke Detector HASANTAK & External Works)',
  external:
    'External Works & Boundary Wall (focus on section 16 Interlock, Kerbstone, Boundary Wall, Gates, Spiral Staircase)',
};

function stripMarkdownFences(raw: string): string {
  let text = raw.replace(/^\uFEFF/, '').trim();
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  if (fenceMatch && fenceMatch[1]) {
    text = fenceMatch[1].trim();
  }
  return text;
}

function recoverTruncatedJsonArray(text: string): unknown[] | null {
  const startIdx = text.indexOf('[');
  if (startIdx === -1) return null;

  const slice = text.slice(startIdx);
  let inString = false;
  let escaped = false;
  let objectDepth = 0;
  let lastCompleteObjEnd = -1;

  for (let i = 1; i < slice.length; i++) {
    const ch = slice[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      objectDepth++;
    } else if (ch === '}') {
      if (objectDepth > 0) {
        objectDepth--;
        if (objectDepth === 0) {
          lastCompleteObjEnd = i;
        }
      }
    }
  }

  if (lastCompleteObjEnd === -1) {
    return null;
  }

  const repaired = `${slice.slice(0, lastCompleteObjEnd + 1)}]`;
  try {
    const parsed = JSON.parse(repaired);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function normalizeAuditStatus(
  rawStatus: unknown,
  unitPrice: number
): {
  auditStatus: 'needs_audit' | 'estimated' | 'by_owner' | 'priced';
  responsibility: 'priced' | 'by_owner';
} {
  const s = String(rawStatus ?? '')
    .trim()
    .toLowerCase();

  if (
    s === 'by_owner' ||
    s.includes('owner') ||
    s.includes('المالك')
  ) {
    return { auditStatus: 'by_owner', responsibility: 'by_owner' };
  }
  if (
    s === 'needs_audit' ||
    s.includes('audit') ||
    s.includes('تدقيق')
  ) {
    return { auditStatus: 'needs_audit', responsibility: 'priced' };
  }
  if (
    s === 'priced' ||
    s.includes('مسع') ||
    s.includes('مسقر')
  ) {
    return { auditStatus: 'priced', responsibility: 'priced' };
  }
  if (s === 'estimated' || s.includes('تقدير')) {
    return { auditStatus: 'estimated', responsibility: 'priced' };
  }

  return {
    auditStatus: unitPrice > 0 ? 'estimated' : 'needs_audit',
    responsibility: 'priced',
  };
}

function safeParseBoqItems(
  rawText: string,
  fallbackPageNumber: number,
  fallbackDiscipline: string
) {
  const cleaned = stripMarkdownFences(rawText);
  let rawArray: unknown[] | null = null;
  let recoveredPartial = false;

  try {
    const direct = JSON.parse(cleaned);
    if (Array.isArray(direct)) {
      rawArray = direct;
    } else if (direct && typeof direct === 'object' && Array.isArray((direct as { items?: unknown[] }).items)) {
      rawArray = (direct as { items: unknown[] }).items;
    }
  } catch {
    const bracketStart = cleaned.indexOf('[');
    const bracketEnd = cleaned.lastIndexOf(']');
    if (bracketStart !== -1 && bracketEnd > bracketStart) {
      try {
        const sub = JSON.parse(cleaned.slice(bracketStart, bracketEnd + 1));
        if (Array.isArray(sub)) rawArray = sub;
      } catch {
        rawArray = null;
      }
    }
    if (!rawArray) {
      rawArray = recoverTruncatedJsonArray(cleaned);
      if (rawArray) {
        recoveredPartial = true;
      }
    }
  }

  if (!rawArray) {
    throw new Error('JSON_PARSE_FAILED');
  }

  const normalized = rawArray
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry, idx) => {
      const nameAr = String(entry.nameAr ?? entry.name ?? '').trim();
      const nameEn = String(entry.nameEn ?? entry.name ?? nameAr).trim();
      const rawCat = String(entry.categoryId ?? '').trim().padStart(2, '0');
      const catNum = Number(rawCat);
      const parsedCatId =
        Number.isInteger(catNum) && catNum >= 1 && catNum <= 16
          ? String(catNum).padStart(2, '0')
          : undefined;

      const refMatch = matchReferenceCatalogItem(nameEn, nameAr, parsedCatId);
      const categoryId = refMatch?.categoryId ?? parsedCatId;
      const rawSubCat = String(entry.subCategory ?? '').trim();
      const subCategory =
        categoryId === '07'
          ? rawSubCat === '7.1' || rawSubCat === '7.2' || rawSubCat === '7.3'
            ? rawSubCat
            : refMatch?.subCategory
          : undefined;

      const quantity = Math.max(0, Number(entry.quantity) || 0);
      const rawPrice = Math.max(0, Number(entry.unitPrice) || 0);
      const rawPsPc = Number(entry.psPcRate);

      let { auditStatus, responsibility } = normalizeAuditStatus(
        entry.status ?? entry.auditStatus ?? entry.responsibility,
        rawPrice
      );
      let finalRate = responsibility === 'by_owner' ? 0 : rawPrice;
      let finalPsPc: number | null =
        Number.isFinite(rawPsPc) && rawPsPc > 0 ? rawPsPc : null;
      let finalUnit = normalizeApprovedUnit(entry.unit);

      if (refMatch) {
        finalUnit = refMatch.unit;
        if (refMatch.psRate !== null) {
          finalPsPc = refMatch.psRate;
        }
        if (refMatch.byOwner) {
          responsibility = 'by_owner';
          auditStatus = 'by_owner';
          finalRate = 0;
        } else if (responsibility !== 'by_owner') {
          finalRate = refMatch.rate;
          if (quantity === 0) {
            auditStatus = 'needs_audit';
          } else if (auditStatus !== 'needs_audit' && auditStatus !== 'estimated') {
            auditStatus = 'priced';
          }
        }
      } else if (responsibility !== 'by_owner' && quantity === 0) {
        auditStatus = 'needs_audit';
      }

      const pageNumber = Math.max(
        1,
        Math.round(Number(entry.pageNumber) || fallbackPageNumber)
      );

      return {
        code:
          String(entry.code ?? '').trim() ||
          `${subCategory ?? categoryId ?? '06'}.${String(idx + 1).padStart(2, '0')}`,
        canonicalKey: refMatch?.key,
        categoryId,
        subCategory,
        discipline: fallbackDiscipline,
        nameAr: nameAr || refMatch?.nameAr || nameEn || `بند هندسي #${idx + 1}`,
        nameEn: nameEn || refMatch?.nameEn || nameAr || `Engineering Item #${idx + 1}`,
        unit: finalUnit,
        quantity,
        psPcRate: finalPsPc,
        unitPrice: finalRate,
        responsibility,
        auditStatus,
        pageNumber,
      };
    })
    .filter((item) => item.nameAr.length > 0 || item.nameEn.length > 0);

  return { items: normalized, recoveredPartial };
}

function classifyGeminiError(error: unknown): {
  status: number;
  code?: string;
  message: string;
} {
  const errObj = error as { status?: number; code?: number; message?: string };
  const rawMsg =
    error instanceof Error ? error.message : String(error ?? '');
  const lower = rawMsg.toLowerCase();
  const numericStatus = Number(errObj?.status || errObj?.code);

  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthenticated') ||
    lower.includes('invalid api key')
  ) {
    return {
      status: 401,
      code: 'MISSING_API_KEY',
      message:
        'مفتاح Gemini API غير صالح أو مفقود. تم إيقاف التحليل فوراً؛ يرجى التحقق من المفتاح أو إدخال مفتاح مؤقت.',
    };
  }
  if (rawMsg === 'JSON_PARSE_FAILED') {
    return {
      status: 502,
      message:
        'تعذر قراءة مخرجات الذكاء الاصطناعي لهذه الصفحة (JSON غير مكتمل). يمكنك إعادة تحليل هذه الصفحة فقط.',
    };
  }
  if (numericStatus === 429 || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('rate limit') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'تم تجاوز حد الطلبات المؤقت (429). سيُعاد الإرسال تلقائياً.',
    };
  }
  if (numericStatus === 413 || lower.includes('413') || lower.includes('payload too large') || lower.includes('request entity too large')) {
    return {
      status: 413,
      message: 'حجم بيانات هذه الصفحة كبير جداً (413). سيتم ضغطها تلقائياً كصورة وإعادة المحاولة.',
    };
  }
  if (numericStatus === 504 || lower.includes('504') || lower.includes('timeout') || lower.includes('timed out') || lower.includes('deadline')) {
    return {
      status: 504,
      message: 'انتهت مهلة معالجة هذه الصفحة على الخادم (504). يرجى إعادة المحاولة.',
    };
  }
  if (numericStatus === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      message: 'خدمة التحليل مشغولة مؤقتاً (503).',
    };
  }
  if (numericStatus === 400 || lower.includes('400') || lower.includes('invalid_argument')) {
    return {
      status: 400,
      message: 'تعذر قبول محتوى هذه الصفحة من خادم التحليل (400). تأكد أن الصفحة صالحة وغير تالفة.',
    };
  }
  if (numericStatus === 404 || lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: 'النموذج المطلوب في خدمة التحليل غير متاح حالياً (404).',
    };
  }

  return {
    status: 500,
    message: rawMsg
      ? `تعذر تحليل الصفحة عبر الخادم: ${rawMsg}`
      : 'حدث خطأ داخلي في الخادم أثناء تحليل الصفحة.',
  };
}

function isModelNotFoundError(error: unknown): boolean {
  const errObj = error as { status?: number; code?: number; message?: string };
  const rawMsg =
    error instanceof Error ? error.message : String(error ?? '');
  const lower = rawMsg.toLowerCase();
  const numericStatus = Number(errObj?.status || errObj?.code);

  return (
    numericStatus === 404 ||
    lower.includes('404') ||
    lower.includes('not_found') ||
    lower.includes('is not found') ||
    lower.includes('no longer available')
  );
}

const PREFERRED_FALLBACK_ORDER = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
  'gemini-3.1-flash-lite',
  'gemini-4-neon',
  'gemini-3.1-pro-preview',
  'gemini-pro-latest',
];

function scoreCandidateModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  const exactIdx = PREFERRED_FALLBACK_ORDER.indexOf(lower);
  if (exactIdx !== -1) {
    return 1000 - exactIdx * 20;
  }
  let score = 0;
  if (lower.includes('flash-lite')) score += 450;
  else if (lower.includes('flash')) score += 400;
  else if (lower.includes('hydrogen')) score += 380;
  else if (lower.includes('pro') || lower.includes('neon')) score += 300;
  if (lower.includes('latest')) score += 30;
  if (lower.includes('preview') || lower.includes('exp')) score -= 10;
  return score;
}

function isEligibleTakeoffModel(
  modelId: string,
  supportedActions?: string[]
): boolean {
  const lower = modelId.toLowerCase();
  if (!lower.startsWith('gemini-')) return false;

  const blockedTokens = [
    'gemini-1.0',
    'gemini-1.5',
    'gemini-2.0',
    'embedding',
    'imagen',
    'veo',
    'lyria',
    'tts',
    'transcribe',
    'live',
    'audio',
    'robotics',
    'genie',
    'decision',
    'aqa',
    'banana',
    '-image',
    'pro-vision',
  ];
  if (lower === 'gemini-pro' || blockedTokens.some((tok) => lower.includes(tok))) {
    return false;
  }

  if (Array.isArray(supportedActions) && supportedActions.length > 0) {
    const normalizedActions = supportedActions.map((a) => a.toLowerCase());
    const supportsGeneration = normalizedActions.some(
      (a) =>
        a === 'generatecontent' ||
        a === 'createinteraction' ||
        a === 'interactions'
    );
    if (!supportsGeneration) return false;
  }

  return true;
}

async function listAvailableFallbackModels(
  ai: GoogleGenAI,
  excluded: Set<string>
): Promise<string[]> {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const pager = await ai.models.list({ config: { pageSize: 100 } });

  let inspected = 0;
  for await (const model of pager) {
    inspected += 1;
    const rawName = (model.name || '').trim();
    const modelId = rawName.replace(/^models\//, '');
    if (!modelId || seen.has(modelId) || excluded.has(modelId)) continue;
    seen.add(modelId);

    if (isEligibleTakeoffModel(modelId, model.supportedActions)) {
      candidates.push(modelId);
    }
    if (inspected >= 250) break;
  }

  candidates.sort((a, b) => scoreCandidateModel(b) - scoreCandidateModel(a));
  return candidates;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/takeoff/key-status', (_req, res) => {
    res.json({ serverKeyConfigured: hasServerEnvApiKey() });
  });

  app.post('/api/takeoff/analyze-pdf', async (req, res) => {
    req.setTimeout(MAX_REQUEST_TIMEOUT_MS);
    res.setTimeout(MAX_REQUEST_TIMEOUT_MS);

    try {
      const ai = getAiClient(req);
      if (!ai) {
        return res.status(401).json({
          code: 'MISSING_API_KEY',
          error:
            'مفتاح Gemini API غير مهيأ على الخادم (GEMINI_API_KEY / API_KEY) ولم يُمرر مفتاح مؤقت. يرجى إدخال مفتاح مؤقت للجلسة أو ضبط متغير البيئة.',
        });
      }

      const body = req.body as {
        fileName?: string;
        pageNumber?: number;
        totalPages?: number;
        disciplineHint?: string;
        payloadBase64?: string;
        payloadMimeType?: string;
        pdfBase64?: string;
        existingItemsSummary?: Array<{
          canonicalKey: string;
          nameAr: string;
          sourceFile: string;
          pageNumber: number;
        }>;
      };

      const rawBase64 = body.payloadBase64 || body.pdfBase64;
      const mimeType =
        body.payloadMimeType === 'image/png' || body.payloadMimeType === 'image/jpeg'
          ? body.payloadMimeType
          : 'application/pdf';

      if (!rawBase64 || typeof rawBase64 !== 'string') {
        return res.status(400).json({
          error: 'بيانات الصفحة المرفوعة غير مكتملة أو مفقودة (400).',
        });
      }

      const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
      if (estimatedBytes > MAX_PAYLOAD_BYTES) {
        return res.status(413).json({
          error:
            'تجاوز حجم الصفحة الحد المسموح للإرسال (413). يرجى تقليل دقة الصفحة.',
        });
      }

      const safeFileName = (body.fileName || 'drawing.pdf').slice(0, 180);
      const pageNumber = Math.max(1, Math.round(Number(body.pageNumber) || 1));
      const totalPages = Math.max(
        pageNumber,
        Math.round(Number(body.totalPages) || pageNumber)
      );
      const discipline = (body.disciplineHint || 'general').trim();
      const disciplineText =
        DISCIPLINE_GUIDANCE[discipline] || DISCIPLINE_GUIDANCE.general;

      const existingContext =
        Array.isArray(body.existingItemsSummary) &&
        body.existingItemsSummary.length > 0
          ? `Previously extracted items (do not duplicate if identical; keep exact pageNumber=${pageNumber}): ${JSON.stringify(
              body.existingItemsSummary.slice(0, 40).map((it) => it.nameAr)
            )}`
          : 'No prior items extracted yet.';

      const userPrompt = `File: "${safeFileName}" | Page ${pageNumber} of ${totalPages} | Selected Discipline: ${disciplineText}.
Extract every measurable BOQ line item visible on this single page only. Use pageNumber=${pageNumber} on all items.
${existingContext}`;

      const mediaPart =
        mimeType === 'application/pdf'
          ? {
              type: 'document' as const,
              mime_type: 'application/pdf' as const,
              data: rawBase64,
            }
          : {
              type: 'image' as const,
              mime_type: mimeType as 'image/png' | 'image/jpeg',
              data: rawBase64,
            };

      const createTakeoffInteraction = (modelName: string) =>
        ai.interactions.create({
          model: modelName,
          system_instruction: SYSTEM_INSTRUCTION,
          input: [
            mediaPart,
            {
              type: 'text',
              text: userPrompt,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: BOQ_ARRAY_SCHEMA,
          },
          store: false,
        });

      const triedModels = new Set<string>();
      let interaction;
      try {
        triedModels.add(activeTakeoffModel);
        interaction = await createTakeoffInteraction(activeTakeoffModel);
      } catch (primaryError) {
        if (!isModelNotFoundError(primaryError)) {
          throw primaryError;
        }

        console.warn(
          `[Takeoff] Model "${activeTakeoffModel}" returned 404. Querying ListModels for available fallback...`
        );

        let fallbackCandidates: string[] = [];
        try {
          fallbackCandidates = await listAvailableFallbackModels(ai, triedModels);
        } catch (listError) {
          console.error('[Takeoff] ListModels fallback lookup failed:', listError);
          throw primaryError;
        }

        if (fallbackCandidates.length === 0) {
          throw primaryError;
        }

        let lastError: unknown = primaryError;
        for (const candidate of fallbackCandidates.slice(0, 5)) {
          triedModels.add(candidate);
          try {
            interaction = await createTakeoffInteraction(candidate);
            activeTakeoffModel = candidate;
            console.warn(
              `[Takeoff] Switched active model automatically via ListModels to "${candidate}".`
            );
            break;
          } catch (candidateError) {
            lastError = candidateError;
            if (!isModelNotFoundError(candidateError)) {
              throw candidateError;
            }
          }
        }

        if (!interaction) {
          throw lastError;
        }
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error:
            'أعاد الذكاء الاصطناعي استجابة فارغة لهذه الصفحة. يمكنك إعادة تحليل هذه الصفحة فقط.',
        });
      }

      const { items, recoveredPartial } = safeParseBoqItems(
        rawText,
        pageNumber,
        discipline
      );

      return res.json({
        detectedDiscipline: discipline,
        pageNumber,
        recoveredPartial,
        items,
      });
    } catch (error) {
      console.error('PDF Takeoff API Error:', error);
      const mapped = classifyGeminiError(error);
      return res
        .status(mapped.status)
        .json({ error: mapped.message, ...(mapped.code ? { code: mapped.code } : {}) });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AL MEEZAN server listening on http://0.0.0.0:${PORT}`);
  });
  server.requestTimeout = MAX_REQUEST_TIMEOUT_MS;
  server.headersTimeout = MAX_REQUEST_TIMEOUT_MS + 5_000;
  server.keepAliveTimeout = 65_000;
}

void startServer();
