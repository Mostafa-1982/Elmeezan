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
  getCatalogEntryByKeyOrSn,
  getCatalogSnForKey,
  matchReferenceCatalogItem,
  normalizeApprovedUnit,
} from './src/data/referenceCatalog.ts';
import {
  evaluateDimensionFormula,
  extractPreservedAreaSqm,
} from './src/services/formulaEvaluator.ts';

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
      catalogKey: {
        type: 'string',
        description:
          'Exact key from the catalog prompt guide (e.g. "04_rcc_footings_ground_beams_neck_columns", "02_excavation"). Strongly recommended for 100% locked catalog matching.',
      },
      code: {
        type: 'string',
        description: 'Exact catalog SN such as "1.1", "4.3", "7.1.2", or "16.3".',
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
      sheetZone: {
        type: 'string',
        enum: ['mainBuilding', 'annexes', 'boundaryWall'],
        description:
          'Building/zone identity read from the drawing Title Block (Drg. Title / Project): mainBuilding (GR VILLA / Main Building), annexes (Services Block / Pro. Gym / Maid / Guard), boundaryWall (Boundary Wall).',
      },
      titleBlockIdentity: {
        type: 'string',
        description:
          'Exact Drg. Title / Sheet Name read from the drawing Title Block (e.g. "GR VILLA - FOUNDATION LAYOUT", "SERVICES BLOCK - FOOTING SCHEDULE").',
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
        description:
          'Exact calculated numeric quantity ONLY from written dimensions/schedules (equal to zones.mainBuilding + zones.annexes + zones.boundaryWall). MUST be 0 if ANY dimension is missing or if item is non-applicable (e.g. steel roof vs RCC slab).',
      },
      extractedAreaSqm: {
        type: 'number',
        description:
          'Optional preserved footprint area in m2 when Excavation (2.1) depth is missing from the sheet so the user can input depth directly.',
      },
      zones: {
        type: 'object',
        description:
          '3-zone quantity breakdown so mainBuilding + annexes + boundaryWall equals quantity. Assign strictly based on the sheet Title Block identity (mainBuilding vs annexes vs boundaryWall).',
        properties: {
          mainBuilding: { type: 'number' },
          annexes: { type: 'number' },
          boundaryWall: { type: 'number' },
        },
      },
      sourceBoxes: {
        type: 'array',
        description:
          'Optional bounding boxes on the drawing/schedule locating each detected zone item. Return [] if unclear—never invent coordinates.',
        items: {
          type: 'object',
          properties: {
            zone: {
              type: 'string',
              enum: ['mainBuilding', 'annexes', 'boundaryWall'],
            },
            fileName: { type: 'string' },
            page: { type: 'integer' },
            box: {
              type: 'array',
              items: { type: 'integer' },
              description: '[ymin, xmin, ymax, xmax] normalized 0 to 1000.',
            },
            label: { type: 'string' },
          },
          required: ['zone', 'box', 'label'],
        },
      },
      dimensionFormula: {
        type: 'string',
        description:
          'Exact arithmetic formula with written dimensions read from the drawing (e.g., "4 قواعد × 1.80 × 1.80 × 0.50 = 6.48 م3"), OR explicit Arabic note explaining the missing dimension (with area preserved for 2.1) or non-applicability (e.g., Steel Truss roof).',
      },
      quantitySource: {
        type: 'string',
        enum: ['جدول صريح', 'بُعد مكتوب', 'بند مقطوع قياسي', 'غير مكتمل'],
        description:
          'Exact evidence source: "جدول صريح" (explicit schedule), "بُعد مكتوب" (explicit written dimensions on plan/section), "بند مقطوع قياسي" (for LS/Item lump-sum items present in project), or "غير مكتمل" (measured item missing dimension).',
      },
      missingDimensionNote: {
        type: 'string',
        description:
          'When quantitySource is "غير مكتمل", state the exact missing dimension in Arabic (e.g., "ينقص عمق الحفر" or "ينقص السُمك"). Empty string otherwise (always empty for LS/Item and for explicit non-applicable 0 like steel roof).',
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
          'One of: "priced" (clear schedule/written dims or non-applicable 0), "estimated" (indicative written measurement), "needs_audit" (missing ANY dimension), or "by_owner" (على المالك).',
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
      'dimensionFormula',
      'quantitySource',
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

1. TITLE BLOCK ZONE IDENTITY FIRST (MANDATORY):
   - ALWAYS inspect the Title Block (Drg. Title, Drawing Name, Project Zone) FIRST before reading elements, and set "titleBlockIdentity" and "sheetZone".
   - Map "sheetZone" strictly:
     * "mainBuilding": GR VILLA, MAIN VILLA, MAIN BUILDING, VILLA PLANS.
     * "annexes": SERVICES BLOCK / SERVICES BLOCKS, PRO. GYM, MAID ROOM, DRIVER ROOM, GUARD ROOM, MAJILIS ANNEX, OUTBUILDING.
     * "boundaryWall": BOUNDARY WALL, FENCE WALL, EXTERNAL COMPOUND WALL.
   - CRITICAL: Elements sharing identical tags (F1, F2, C1, TB1) across different buildings belong strictly to their Title Block's zone—NEVER let Services Block footings overwrite Main Villa footings or vice versa. Put each sheet's extracted quantities into the matching key inside "zones" ({ mainBuilding, annexes, boundaryWall }).

2. AUTOCAD SHX FONT & VISUAL SCHEDULE RECOVERY:
   - Extracted PDF text may show AutoCAD SHX font corruption where diameter symbol Ø renders as "0" (e.g. "08@150", "6012/m") or tables are drawn as vector strokes with sparse text.
   - Whenever high-contrast cropped table images ("SHX Schedule Crop") are attached alongside the full page, ALWAYS inspect those zoomed grayscale images visually to read every digit, row, spacing, and Ø rebar diameter accurately rather than trusting corrupted raw text characters.

3. STRICT ZERO-GUESSING & GOVERNING SOURCE PRIORITY:
   - NEVER invent, assume, or visually scale by eye any dimension not explicitly written on the sheet (ممنوع اختراع أي بُعد غير مكتوب).
   - Priority: (1) Explicit Schedules ("جدول صريح": Footing/Column/Beam/Slab/Door/Window/Manhole schedules) > (2) Explicit Written Dimensions on Plans/Sections ("بُعد مكتوب").
   - Write the complete arithmetic calculation in "dimensionFormula" (example: "F1: 4 × 1.80 × 1.80 × 0.50 = 6.48 م3") so the mathematical result equals "quantity".
   - If ANY required dimension is missing on a measured item, set quantity = 0, quantitySource = "غير مكتمل", status = "needs_audit", and state what is missing in "missingDimensionNote".

4. MANDATORY SECTION-BY-SECTION GOVERNING RULES (SECTIONS 01 TO 16):
   - Sec 02 (2.1 / 02_excavation): Separate Underground Water/Sewerage Tank excavation from Main Structural Footings excavation. If excavation footprint Area (m2) is readable from footing layout/tank dimensions but excavation Depth (m) is NOT written on the sheet, set quantity = 0, quantitySource = "غير مكتمل", extractedAreaSqm = <footprint area in m2>, missingDimensionNote = "ينقص عمق الحفر — المساحة المستخرجة: <area> م2", and state the preserved area in dimensionFormula.
   - Sec 04 (4.2 / 04_blinding_pcc): Follow drawing structural notes strictly (e.g., 75mm or 100mm PCC blinding thickness and 100mm/150mm projection beyond footing/ground-beam/tank edges).
   - Sec 04 (4.3 / 04_rcc_footings_ground_beams_neck_columns): Exclude underground concrete tanks from main footings unless explicitly included in the structural footings schedule.
   - Sec 05 (4.5 / 05_columns): Compute strictly from Column Schedule cross-section × floor-to-floor level difference × column count.
   - Sec 05 (5.1 & 5.2): Keep Tie Beams and Ground Floor Slab quantities strictly separated by zone (Main Building vs Annexes).
   - Sec 05 & 08 (5.3 Roof Slab & 8.2 Combo Roof System): If drawings show a Steel Truss / Metal Roof / Sandwich Panel roof instead of an RCC roof slab, return quantity = 0, quantitySource = "بُعد مكتوب", missingDimensionNote = "", status = "priced", and dimensionFormula = "غير منطبق — نظام السقف معدني (Steel Truss / Metal Roof) بدون بلاطة خرسانية".
   - Sec 06, 07, 08: Calculate net wall perimeter × clear height minus openings (doors/windows).
   - Sec 09: Use Window/Door schedule sizes × exact occurrences cross-checked on architectural floor plans.
   - Sec 10 (10.1, 10.2, 10.3, 10.4): Count EVERY door tag symbol occurrence across all rooms/plans (e.g. every D1, D2, D3 marker on floor plans)—NEVER report 1 merely because a door type appears once in a legend row.
   - Sec 13 (13.3 / 13_external_manholes): Count EVERY distinct manhole ID separately (e.g., MH1, MH2, MH3, MH4, MH4A, MH5 = 6) — never drop or merge distinct suffixes like MH4A.
   - Sec 14 (14.1 Gas) & Sec 16 (16.3 Landscaping): ALWAYS mark status = "by_owner", unitPrice = 0.
   - Lump-Sum items (LS / Item) present in the project: set quantity = 1, quantitySource = "بند مقطوع قياسي", missingDimensionNote = "", dimensionFormula = "بند مقطوع قياسي (1 LS)" (or Item). General project-wide LS items put 1 in mainBuilding.

5. ANTI-MULTIPLICATION & BOUNDING BOXES:
   - Rely ONLY on geometry, schedules, and written dimensions. NEVER multiply wall perimeter, slabs, or boundary wall by number of rooms/offices/shops.
   - For "sourceBoxes", use normalized 0..1000 coordinates matching the drawing/schedule row, or [] if uncertain.

STANDARD CATALOG (16 SECTIONS — LOCKED KEYS, SN, NAMES & UNITS):
${REFERENCE_PROMPT_GUIDE}

RULES:
- Set "catalogKey" and "code" (SN) strictly matching the [SN ... | key=...] entries above. NEVER invent, rename, merge, or delete catalog items.
- Use ONLY approved units: LS, Item, m3, m2, LM, R.M., No.
- Apply the matching reference unit rate (AED) and psPcRate from the list above (set unitPrice=0 if by_owner).
- Set pageNumber on every item to the exact pageNumber in the prompt.
- Return ONLY a JSON array matching the schema—no markdown fences, no commentary. Return [] if cover/notes page has no items.`;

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

function isExplicitZeroNonApplicableFormula(formula: string, note: string): boolean {
  const combined = `${formula} ${note}`.toLowerCase();
  return (
    combined.includes('غير منطبق') ||
    combined.includes('steel') ||
    combined.includes('truss') ||
    combined.includes('metal roof') ||
    combined.includes('سقف معدني') ||
    combined.includes('جملون') ||
    combined.includes('لا يوجد')
  );
}

function safeParseBoqItems(
  rawText: string,
  fallbackPageNumber: number,
  fallbackDiscipline: string,
  safeFileName: string,
  fallbackSheetZone?: 'mainBuilding' | 'annexes' | 'boundaryWall' | null,
  fallbackTitleBlock?: string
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

      const rawCatalogKey = String(entry.catalogKey ?? entry.canonicalKey ?? '').trim();
      const rawCode = String(entry.code ?? '').trim();

      const refMatch =
        getCatalogEntryByKeyOrSn(rawCatalogKey || undefined, rawCode || undefined) ??
        matchReferenceCatalogItem(nameEn, nameAr, parsedCatId);
      const categoryId = refMatch?.categoryId ?? parsedCatId;
      const rawSubCat = String(entry.subCategory ?? '').trim();
      const subCategory =
        categoryId === '07'
          ? rawSubCat === '7.1' || rawSubCat === '7.2' || rawSubCat === '7.3'
            ? rawSubCat
            : refMatch?.subCategory
          : undefined;

      let finalUnit = normalizeApprovedUnit(entry.unit);
      if (refMatch) {
        finalUnit = refMatch.unit;
      }

      const rawSheetZone = String(entry.sheetZone ?? '').trim();
      const sheetZone: 'mainBuilding' | 'annexes' | 'boundaryWall' | undefined =
        rawSheetZone === 'annexes' ||
        rawSheetZone === 'boundaryWall' ||
        rawSheetZone === 'mainBuilding'
          ? rawSheetZone
          : fallbackSheetZone ?? undefined;

      const titleBlockIdentity =
        String(entry.titleBlockIdentity ?? '').trim() || fallbackTitleBlock || undefined;

      const isLumpSumUnit = finalUnit === 'LS' || finalUnit === 'Item';
      let rawQuantity = Math.max(0, Number(entry.quantity) || 0);
      let missingDimensionNote = String(entry.missingDimensionNote ?? '').trim();
      const rawDimensionFormula = String(entry.dimensionFormula ?? '').trim();
      const rawSource = String(entry.quantitySource ?? '').trim();

      // Programmatic arithmetic lock via evaluateDimensionFormula
      if (!isLumpSumUnit && rawDimensionFormula) {
        const evaluatedQty = evaluateDimensionFormula(rawDimensionFormula);
        if (evaluatedQty !== null) {
          rawQuantity = evaluatedQty;
        }
      }

      const isExplicitNonApplicable =
        rawQuantity === 0 && isExplicitZeroNonApplicableFormula(rawDimensionFormula, missingDimensionNote);

      let quantitySource:
        | 'جدول صريح'
        | 'بُعد مكتوب'
        | 'بند مقطوع قياسي'
        | 'غير مكتمل';
      let initialQuantity: number;

      if (isLumpSumUnit) {
        quantitySource = 'بند مقطوع قياسي';
        initialQuantity = rawQuantity > 0 ? rawQuantity : 1;
        missingDimensionNote = '';
      } else if (isExplicitNonApplicable) {
        quantitySource = rawSource === 'جدول صريح' ? 'جدول صريح' : 'بُعد مكتوب';
        initialQuantity = 0;
        missingDimensionNote = '';
      } else {
        if (
          missingDimensionNote.length > 0 ||
          rawSource === 'غير مكتمل' ||
          rawSource.includes('ناقص') ||
          rawDimensionFormula.includes('ينقص')
        ) {
          quantitySource = 'غير مكتمل';
        } else if (rawSource === 'جدول صريح' || rawSource.includes('جدول')) {
          quantitySource = 'جدول صريح';
        } else if (
          rawSource === 'بُعد مكتوب' ||
          rawSource === 'بعد مكتوب' ||
          rawSource.includes('مكتوب')
        ) {
          quantitySource = 'بُعد مكتوب';
        } else if (rawQuantity <= 0 || rawDimensionFormula.length === 0) {
          quantitySource = 'غير مكتمل';
        } else {
          quantitySource = 'بُعد مكتوب';
        }
        initialQuantity = quantitySource === 'غير مكتمل' ? 0 : rawQuantity;
      }

      // Preserve extracted footprint area for Section 02 Excavation when depth is missing
      const rawExtractedArea = Number(entry.extractedAreaSqm);
      const extractedAreaSqm =
        Number.isFinite(rawExtractedArea) && rawExtractedArea > 0
          ? Math.round(rawExtractedArea * 1000) / 1000
          : extractPreservedAreaSqm(rawDimensionFormula, missingDimensionNote) ?? undefined;
      const pendingDepthPrompt =
        refMatch?.key === '02_excavation' &&
        quantitySource === 'غير مكتمل' &&
        initialQuantity === 0 &&
        Boolean(extractedAreaSqm && extractedAreaSqm > 0);

      // Sanitize zones while preserving quantity = mainBuilding + annexes + boundaryWall
      const roundZ = (v: number) =>
        !Number.isFinite(v) || v <= 0 ? 0 : Math.round(v * 1000) / 1000;
      const rawZonesObj =
        entry.zones && typeof entry.zones === 'object'
          ? (entry.zones as Record<string, unknown>)
          : null;
      let zMain = rawZonesObj ? roundZ(Number(rawZonesObj.mainBuilding) || 0) : 0;
      let zAnnex = rawZonesObj ? roundZ(Number(rawZonesObj.annexes) || 0) : 0;
      let zBoundary = rawZonesObj ? roundZ(Number(rawZonesObj.boundaryWall) || 0) : 0;
      if (zMain + zAnnex + zBoundary <= 0 && initialQuantity > 0) {
        const isBoundary =
          sheetZone === 'boundaryWall' ||
          refMatch?.key === '16_compound_boundary_wall' ||
          refMatch?.key === '16_passenger_gate' ||
          refMatch?.key === '16_main_gate';
        if (isBoundary) {
          zBoundary = roundZ(initialQuantity);
        } else if (sheetZone === 'annexes') {
          zAnnex = roundZ(initialQuantity);
        } else {
          zMain = roundZ(initialQuantity);
        }
      }
      const zoneTotal = roundZ(zMain + zAnnex + zBoundary);
      const quantity =
        quantitySource === 'غير مكتمل' || isExplicitNonApplicable
          ? 0
          : zoneTotal > 0
            ? zoneTotal
            : roundZ(initialQuantity);
      const zones =
        quantity === 0
          ? { mainBuilding: 0, annexes: 0, boundaryWall: 0 }
          : { mainBuilding: zMain, annexes: zAnnex, boundaryWall: zBoundary };

      const pageNumber = Math.max(
        1,
        Math.round(Number(entry.pageNumber) || fallbackPageNumber)
      );

      // Sanitize sourceBoxes (never invent coordinates; discard invalid/inverted ones)
      const sourceBoxes = Array.isArray(entry.sourceBoxes)
        ? entry.sourceBoxes
            .map((sb) => {
              if (!sb || typeof sb !== 'object') return null;
              const rec = sb as Record<string, unknown>;
              if (!Array.isArray(rec.box) || rec.box.length < 4) return null;
              const coords = rec.box.slice(0, 4).map((v) => Number(v));
              if (coords.some((n) => !Number.isFinite(n))) return null;
              const ymin = Math.max(0, Math.min(1000, Math.round(coords[0])));
              const xmin = Math.max(0, Math.min(1000, Math.round(coords[1])));
              const ymax = Math.max(0, Math.min(1000, Math.round(coords[2])));
              const xmax = Math.max(0, Math.min(1000, Math.round(coords[3])));
              if (ymax - ymin < 4 || xmax - xmin < 4) return null;
              const zRaw = String(rec.zone ?? '').trim();
              const zone =
                zRaw === 'annexes' || zRaw === 'boundaryWall' || zRaw === 'mainBuilding'
                  ? zRaw
                  : sheetZone ?? 'mainBuilding';
              return {
                zone,
                fileName: String(rec.fileName ?? '').trim() || safeFileName,
                page: Math.max(1, Math.round(Number(rec.page) || pageNumber)),
                box: [ymin, xmin, ymax, xmax] as [number, number, number, number],
                label:
                  String(rec.label ?? '').trim() ||
                  refMatch?.nameAr ||
                  nameAr ||
                  nameEn,
              };
            })
            .filter((b): b is NonNullable<typeof b> => b !== null)
        : [];

      const rawPrice = Math.max(0, Number(entry.unitPrice) || 0);
      const rawPsPc = Number(entry.psPcRate);

      let { auditStatus, responsibility } = normalizeAuditStatus(
        entry.status ?? entry.auditStatus ?? entry.responsibility,
        rawPrice
      );
      let finalRate = responsibility === 'by_owner' ? 0 : rawPrice;
      let finalPsPc: number | null =
        Number.isFinite(rawPsPc) && rawPsPc > 0 ? rawPsPc : null;

      if (refMatch) {
        if (refMatch.psRate !== null) {
          finalPsPc = refMatch.psRate;
        }
        if (refMatch.byOwner) {
          responsibility = 'by_owner';
          auditStatus = 'by_owner';
          finalRate = 0;
        } else if (responsibility !== 'by_owner') {
          finalRate = refMatch.rate;
          if (quantitySource === 'غير مكتمل') {
            auditStatus = 'needs_audit';
          } else if (isLumpSumUnit || isExplicitNonApplicable) {
            auditStatus = 'priced';
          } else if (quantity === 0) {
            auditStatus = 'needs_audit';
          } else if (auditStatus !== 'needs_audit' && auditStatus !== 'estimated') {
            auditStatus = 'priced';
          }
        }
      } else if (
        responsibility !== 'by_owner' &&
        (quantitySource === 'غير مكتمل' || (!isExplicitNonApplicable && quantity === 0))
      ) {
        auditStatus = 'needs_audit';
      } else if (
        (isLumpSumUnit || isExplicitNonApplicable) &&
        responsibility !== 'by_owner' &&
        auditStatus === 'needs_audit'
      ) {
        auditStatus = finalRate > 0 ? 'priced' : 'estimated';
      }

      const dimensionFormula = isLumpSumUnit
        ? rawDimensionFormula && !rawDimensionFormula.includes('ينقص')
          ? rawDimensionFormula
          : `بند مقطوع قياسي (${quantity} ${finalUnit})`
        : rawDimensionFormula ||
          missingDimensionNote ||
          (quantitySource === 'غير مكتمل'
            ? 'ينقص بُعد أو تفاصيل صريحة من اللوحة'
            : `${quantity} ${finalUnit}`);

      const lockedSn = refMatch ? getCatalogSnForKey(refMatch.key) : undefined;

      return {
        code:
          lockedSn ||
          rawCode ||
          `${subCategory ?? String(Number(categoryId || '6'))}.${idx + 1}`,
        catalogKey: refMatch?.key,
        canonicalKey: refMatch?.key,
        categoryId,
        subCategory,
        discipline: fallbackDiscipline,
        sheetZone,
        titleBlockIdentity,
        nameAr: refMatch?.nameAr || nameAr || nameEn || `بند هندسي #${idx + 1}`,
        nameEn: refMatch?.nameEn || nameEn || nameAr || `Engineering Item #${idx + 1}`,
        unit: finalUnit,
        quantity,
        zones,
        sourceBoxes,
        dimensionFormula,
        quantitySource,
        missingDimensionNote: missingDimensionNote || undefined,
        extractedAreaSqm,
        pendingDepthPrompt,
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
        vectorTextSummary?: string;
        titleBlockHint?: string;
        zoneHint?: 'mainBuilding' | 'annexes' | 'boundaryWall' | null;
        shxTableCrops?: Array<{
          label?: string;
          reason?: string;
          mimeType?: string;
          imageBase64?: string;
        }>;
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

      const titleBlockHint =
        typeof body.titleBlockHint === 'string' && body.titleBlockHint.trim().length > 0
          ? body.titleBlockHint.trim().slice(0, 500)
          : undefined;
      const zoneHint =
        body.zoneHint === 'mainBuilding' ||
        body.zoneHint === 'annexes' ||
        body.zoneHint === 'boundaryWall'
          ? body.zoneHint
          : null;
      const vectorTextSummary =
        typeof body.vectorTextSummary === 'string' && body.vectorTextSummary.trim().length > 0
          ? body.vectorTextSummary.trim().slice(0, 9500)
          : undefined;

      const validCrops = Array.isArray(body.shxTableCrops)
        ? body.shxTableCrops
            .filter(
              (c) =>
                c &&
                typeof c.imageBase64 === 'string' &&
                c.imageBase64.length > 0 &&
                c.imageBase64.length < 3_500_000
            )
            .slice(0, 2)
        : [];

      const existingContext =
        Array.isArray(body.existingItemsSummary) &&
        body.existingItemsSummary.length > 0
          ? `Previously extracted items summary (keep separate zones if Title Block belongs to a different building): ${JSON.stringify(
              body.existingItemsSummary.slice(0, 40).map((it) => it.nameAr)
            )}`
          : 'No prior items extracted yet.';

      const titleBlockContextLine = titleBlockHint
        ? `Detected Title Block Hint: "${titleBlockHint}"${zoneHint ? ` (Zone: ${zoneHint})` : ''}.`
        : 'Read the Title Block carefully to determine sheetZone (mainBuilding vs annexes vs boundaryWall).';

      const vectorContextBlock = vectorTextSummary
        ? `\n\n[EXTRACTED PDF VECTOR TEXT WITH COORDINATES]:\n${vectorTextSummary}`
        : '';

      const cropInstructions =
        validCrops.length > 0
          ? `\n\n[ATTACHED HIGH-CONTRAST SCHEDULE CROPS (${validCrops.length})]: ${validCrops
              .map((c, idx) => `Crop #${idx + 1}: ${c.label || 'Schedule'} (${c.reason || 'Visual verification'})`)
              .join(' | ')}`
          : '';

      // Strictly exclude project metadata (clientName, consultantName, projectDescription) from Gemini input
      const userPrompt = `File: "${safeFileName}" | Page ${pageNumber} of ${totalPages} | Selected Discipline: ${disciplineText}.
${titleBlockContextLine}
Extract every measurable BOQ line item visible on this single page only. Use pageNumber=${pageNumber} on all items.
${existingContext}${cropInstructions}${vectorContextBlock}`;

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

      const cropParts = validCrops.map((crop) => ({
        type: 'image' as const,
        mime_type: 'image/png' as const,
        data: crop.imageBase64!,
      }));

      const createTakeoffInteraction = (modelName: string) =>
        ai.interactions.create({
          model: modelName,
          system_instruction: SYSTEM_INSTRUCTION,
          input: [
            mediaPart,
            ...cropParts,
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
        discipline,
        safeFileName,
        zoneHint,
        titleBlockHint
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
