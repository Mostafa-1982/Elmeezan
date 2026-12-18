import {
  FINISHING_SUBSECTIONS,
  REFERENCE_BOQ_CATALOG,
  STANDARD_BOQ_CATEGORIES,
  getCatalogEntryByKeyOrSn,
  getCatalogOrderForKey,
  getCatalogSnForKey,
  matchReferenceCatalogItem,
  normalizeApprovedUnit,
  type ApprovedBoqUnit,
  type FinishingSubSectionId,
} from '../data/referenceCatalog';
import {
  evaluateDimensionFormula,
  extractPreservedAreaSqm,
} from '../services/formulaEvaluator';

export { FINISHING_SUBSECTIONS };
export type { ApprovedBoqUnit, FinishingSubSectionId };

export type EngineeringDiscipline =
  | 'general'
  | 'architectural'
  | 'structural'
  | 'plumbing'
  | 'electrical'
  | 'hvac'
  | 'civil_defense'
  | 'external';

export type BoqAuditStatus =
  | 'needs_audit'
  | 'estimated'
  | 'by_owner'
  | 'priced';

export type PricingResponsibility = 'priced' | 'by_owner';

export type QuantitySourceType =
  | 'جدول صريح'
  | 'بُعد مكتوب'
  | 'بند مقطوع قياسي'
  | 'غير مكتمل';

export type BoqZoneKey = 'mainBuilding' | 'annexes' | 'boundaryWall';

export interface BoqZones {
  mainBuilding: number;
  annexes: number;
  boundaryWall: number;
}

export interface ZoneSourceRecord {
  fileName: string;
  pageNumber: number;
  discipline: EngineeringDiscipline;
  quantitySource?: QuantitySourceType;
  titleBlock?: string;
  governingPriority?: 1 | 2 | 3;
}

export type BoqSourceShapeType = 'box' | 'polyline' | 'polygon' | 'points';

export interface BoqSourceBox {
  id?: string;
  zone: BoqZoneKey;
  fileName: string;
  page: number;
  box: [number, number, number, number]; // [ymin, xmin, ymax, xmax] normalized 0..1000
  label: string;
  isManual?: boolean;
  shapeType?: BoqSourceShapeType;
  points?: Array<[number, number]>; // normalized [x, y] in 0..1000
  cutouts?: Array<Array<[number, number]>>; // opening cutouts subtracted from polygon
  measuredValue?: number;
  unitLabel?: string;
  factorMeters?: number;
}

export type ProjectTypology = 'villa' | 'warehouse' | 'boundary_only';
export type TypologySelection = 'auto' | ProjectTypology;

export interface ProjectMetadata {
  clientName: string;
  consultantName: string;
  projectDescription: string;
}

export interface BoqCategoryMeta {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  defaultDiscipline: EngineeringDiscipline;
}

export interface BoqConflictOccurrence {
  fileName: string;
  pageNumber: number;
  discipline: EngineeringDiscipline;
  zone?: BoqZoneKey;
  detectedQuantity: number;
  quantitySource?: QuantitySourceType;
  dimensionFormula?: string;
  noteAr: string;
  noteEn: string;
}

export interface BoqItem {
  id: string;
  code: string;
  canonicalKey: string;
  categoryId: string;
  subCategory?: FinishingSubSectionId;
  discipline: EngineeringDiscipline;
  nameAr: string;
  nameEn: string;
  unit: string;
  quantity: number;
  zones: BoqZones;
  sourceBoxes: BoqSourceBox[];
  dimensionFormula?: string;
  quantitySource?: QuantitySourceType;
  missingDimensionNote?: string;
  possibleDuplicate?: boolean;
  isSectionPlaceholder?: boolean;
  governingPriority?: 1 | 2 | 3;
  titleBlockIdentity?: string;
  sheetDiscipline?: EngineeringDiscipline;
  zoneSources?: Partial<Record<BoqZoneKey, ZoneSourceRecord>>;
  extractedAreaSqm?: number;
  pendingDepthPrompt?: boolean;
  psPcRate: number | null;
  unitPrice: number;
  savedUnitPrice: number;
  responsibility: PricingResponsibility;
  auditStatus: BoqAuditStatus;
  sourceFile: {
    fileName: string;
    pageNumber: number;
  };
  conflicts: BoqConflictOccurrence[];
}

export interface ExtractedPdfItemPayload {
  code?: string;
  catalogKey?: string;
  canonicalKey?: string;
  categoryId?: string;
  subCategory?: string;
  discipline?: EngineeringDiscipline;
  sheetZone?: BoqZoneKey;
  titleBlockIdentity?: string;
  nameAr: string;
  nameEn: string;
  unit: string;
  quantity: number;
  zones?: Partial<BoqZones>;
  sourceBoxes?: Array<{
    zone?: string;
    fileName?: string;
    page?: number;
    box?: number[];
    label?: string;
  }>;
  dimensionFormula?: string;
  quantitySource?: QuantitySourceType;
  missingDimensionNote?: string;
  extractedAreaSqm?: number;
  pendingDepthPrompt?: boolean;
  psPcRate?: number | null;
  unitPrice: number;
  responsibility?: PricingResponsibility;
  auditStatus?: BoqAuditStatus;
  pageNumber: number;
  overlapNoteAr?: string;
  overlapNoteEn?: string;
}

export interface ProcessedPdfFile {
  id: string;
  fileName: string;
  sizeBytes: number;
  discipline: EngineeringDiscipline;
  extractedCount: number;
  conflictsDetected: number;
  processedAt: number;
  totalPages?: number;
  completedPages?: number;
}

export interface FailedPdfPage {
  id: string;
  fileId: string;
  fileName: string;
  sizeBytes: number;
  pageNumber: number;
  totalPages: number;
  discipline: EngineeringDiscipline;
  errorMessage: string;
  payloadBase64?: string;
  payloadMimeType?: 'application/pdf' | 'image/png';
  singlePagePdfBytes?: Uint8Array;
}

export type QueuedPdfStatus = 'queued' | 'processing' | 'paused' | 'completed';

export type PdfCompressionMode = 'Vector' | 'Scanned' | 'Original';

export interface QueuedPdfFile {
  id: string;
  fileName: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  compressedSizeBytes?: number;
  compressionMode?: PdfCompressionMode;
  compressionSavedPercent?: number;
  keptOriginal?: boolean;
  totalPages: number;
  completedPages: number;
  discipline: EngineeringDiscipline;
  status: QueuedPdfStatus;
}

export interface PdfProgressState {
  fileName: string;
  currentPage: number;
  totalPages: number;
  completedUnits: number;
  totalUnits: number;
  isSplitting?: boolean;
  convertedToPng?: boolean;
  retryInfo?: {
    attempt: number;
    maxRetries: number;
    delaySeconds: number;
  } | null;
}

export const BOQ_CATEGORIES: BoqCategoryMeta[] = STANDARD_BOQ_CATEGORIES;

export const DISCIPLINE_LABELS: Record<
  EngineeringDiscipline,
  { ar: string; en: string }
> = {
  general: { ar: 'عام / مدمج', en: 'General / Combined' },
  architectural: { ar: 'معماري', en: 'Architectural' },
  structural: { ar: 'إنشائي', en: 'Structural' },
  plumbing: { ar: 'صحي', en: 'Plumbing' },
  electrical: { ar: 'كهرباء', en: 'Electrical' },
  hvac: { ar: 'تكييف HVAC', en: 'HVAC' },
  civil_defense: { ar: 'دفاع مدني / حصنتك', en: 'Civil Defense / HASANTAK' },
  external: { ar: 'أعمال خارجية', en: 'External Works' },
};

const VALID_CATEGORY_IDS = new Set(BOQ_CATEGORIES.map((c) => c.id));

export function resolveCategoryId(
  rawCategoryId: string | undefined,
  discipline: EngineeringDiscipline,
  nameAr: string,
  nameEn: string
): string {
  const normalized = (rawCategoryId || '').trim().padStart(2, '0');
  if (VALID_CATEGORY_IDS.has(normalized)) {
    return normalized;
  }

  const refMatch = matchReferenceCatalogItem(nameEn, nameAr);
  if (refMatch) {
    return refMatch.categoryId;
  }

  const text = `${nameAr} ${nameEn}`.toLowerCase();
  if (
    text.includes('حصنتك') ||
    text.includes('hasantak') ||
    text.includes('سور') ||
    text.includes('boundary wall') ||
    text.includes('compound') ||
    text.includes('interlock') ||
    text.includes('kerbstone') ||
    text.includes('gate') ||
    text.includes('spiral staircase') ||
    text.includes('vertical ladder') ||
    discipline === 'civil_defense' ||
    discipline === 'external'
  ) {
    return '16';
  }
  if (discipline === 'hvac' || text.includes('تكييف') || text.includes('air conditioning') || text.includes('hvac')) {
    return '15';
  }
  if (text.includes('gas') || text.includes('غاز')) {
    return '14';
  }
  if (
    discipline === 'plumbing' ||
    text.includes('صحي') ||
    text.includes('منهول') ||
    text.includes('manhole') ||
    text.includes('صرف') ||
    text.includes('septic') ||
    text.includes('grundfos') ||
    text.includes('plumbing')
  ) {
    return '13';
  }
  if (text.includes('etisalat') || text.includes('telecom') || text.includes('اتصالات')) {
    return '12';
  }
  if (
    discipline === 'electrical' ||
    text.includes('كهرب') ||
    text.includes('إنارة') ||
    text.includes('etihadwe') ||
    text.includes('lighting') ||
    text.includes('electrical')
  ) {
    return '11';
  }
  if (
    text.includes('kitchen') ||
    text.includes('cabinet') ||
    text.includes('dressing') ||
    text.includes('entrance door') ||
    text.includes('bedroom') ||
    text.includes('majlis') ||
    text.includes('خزائن') ||
    text.includes('أبواب')
  ) {
    return '10';
  }
  if (text.includes('aluminum') || text.includes('ألمنيوم') || text.includes('handrail') || text.includes('درابزين')) {
    return '09';
  }
  if (text.includes('waterproof') || text.includes('combo roof') || text.includes('عزل')) {
    return '08';
  }
  if (
    text.includes('plaster') ||
    text.includes('paint') ||
    text.includes('marble') ||
    text.includes('ceramic') ||
    text.includes('porcelain') ||
    text.includes('gypsum') ||
    text.includes('false ceiling') ||
    text.includes('لياسة') ||
    text.includes('دهان') ||
    text.includes('سيراميك') ||
    text.includes('رخام') ||
    text.includes('جبس')
  ) {
    return '07';
  }
  if (text.includes('block') || text.includes('lintel') || text.includes('طابوق') || text.includes('عتب')) {
    return '06';
  }
  if (text.includes('shoring') || text.includes('dewatering') || text.includes('تدعيم') || text.includes('نزح')) {
    return '03';
  }
  if (text.includes('excavation') || text.includes('refill') || text.includes('road base') || text.includes('حفر') || text.includes('ردم')) {
    return '02';
  }
  if (
    discipline === 'structural' ||
    text.includes('footing') ||
    text.includes('tie beam') ||
    text.includes('neck column') ||
    text.includes('substructure')
  ) {
    return '04';
  }
  if (text.includes('column') || text.includes('beam') || text.includes('slab') || text.includes('parapet') || text.includes('خرسانة')) {
    return '05';
  }
  return '06';
}

export function normalizeCanonicalKey(
  rawKey: string | undefined,
  nameAr: string,
  nameEn: string,
  categoryId: string
): string {
  const refByKey = getCatalogEntryByKeyOrSn(rawKey);
  if (refByKey) return refByKey.key;

  const text = `${nameAr} ${nameEn}`.toLowerCase();
  if (text.includes('سور') || text.includes('boundary wall') || text.includes('perimeter wall')) {
    return '16_compound_boundary_wall';
  }
  if (text.includes('منهول') || text.includes('مناهيل') || text.includes('manhole')) {
    return '13_sanitary_telecom_electrical_manholes';
  }
  if (text.includes('حصنتك') || text.includes('hasantak')) {
    return '16_smoke_detector_hasantak';
  }
  if (text.includes('خزان أرضي') || text.includes('underground water tank') || text.includes('grundfos')) {
    return '13_water_tanks_grundfos_pumps';
  }

  const refMatch = matchReferenceCatalogItem(nameEn, nameAr, categoryId);
  if (refMatch) return refMatch.key;

  const cleaned = (rawKey || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleaned.length >= 3) {
    return `${categoryId}_${cleaned}`;
  }

  const fallback = nameEn
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `${categoryId}_${fallback || nameAr.trim().slice(0, 24)}`;
}

export function detectTitleBlockZoneHint(
  titleBlockIdentity?: string,
  contextText?: string
): BoqZoneKey | null {
  const text = `${titleBlockIdentity || ''} ${contextText || ''}`.toLowerCase();
  if (!text.trim()) return null;

  if (
    text.includes('boundary wall') ||
    text.includes('compound wall') ||
    text.includes('perimeter wall') ||
    text.includes('compound/boundary') ||
    text.includes('fence') ||
    text.includes('السور')
  ) {
    return 'boundaryWall';
  }

  if (
    text.includes('services block') ||
    text.includes('service block') ||
    text.includes('pro. gym') ||
    text.includes('pro gym') ||
    text.includes('gym') ||
    text.includes('driver') ||
    text.includes('maid') ||
    text.includes('guard') ||
    text.includes('annex') ||
    text.includes('outhouse') ||
    text.includes('external majlis') ||
    text.includes('external kitchen') ||
    text.includes('ملاحق') ||
    text.includes('ملحق') ||
    text.includes('غرفة حارس') ||
    text.includes('بلوك خدمات')
  ) {
    return 'annexes';
  }

  if (
    text.includes('gr villa') ||
    text.includes('main villa') ||
    text.includes('main building') ||
    text.includes('warehouse') ||
    text.includes('shed') ||
    text.includes('فيلا') ||
    text.includes('مبنى رئيسي')
  ) {
    return 'mainBuilding';
  }

  return null;
}

export function normalizeQuantitySource(
  rawSource: unknown,
  quantity: number,
  unit: string,
  dimensionFormula?: string,
  missingDimensionNote?: string
): QuantitySourceType {
  if (unit === 'LS' || unit === 'Item') {
    return 'بند مقطوع قياسي';
  }
  if (missingDimensionNote && missingDimensionNote.trim().length > 0) {
    return 'غير مكتمل';
  }
  const s = String(rawSource ?? '').trim();
  if (s === 'بند مقطوع قياسي' || s.includes('مقطوع')) {
    return 'بند مقطوع قياسي';
  }
  if (s === 'جدول صريح' || s.includes('جدول') || s.toLowerCase().includes('schedule')) {
    return 'جدول صريح';
  }
  if (s === 'غير مكتمل' || s.includes('ناقص') || s.toLowerCase().includes('incomplete')) {
    return 'غير مكتمل';
  }
  if (s === 'بُعد مكتوب' || s === 'بعد مكتوب' || s.includes('مكتوب') || s.toLowerCase().includes('written')) {
    return 'بُعد مكتوب';
  }
  // Explicit zero non-applicable items (e.g. steel roof with 0 concrete slab) should not invent incomplete errors
  if (quantity === 0 && dimensionFormula && (dimensionFormula.includes('غير منطبق') || dimensionFormula.includes('حديد') || dimensionFormula.includes('truss') || dimensionFormula.includes('metal'))) {
    return 'بُعد مكتوب';
  }
  if (quantity <= 0 || !dimensionFormula || dimensionFormula.trim().length === 0) {
    return 'غير مكتمل';
  }
  return 'بُعد مكتوب';
}

function sourcePriorityRank(src?: QuantitySourceType, governingPriority?: 1 | 2 | 3): number {
  if (governingPriority === 1) return 5; // Manual calibrated PDF measurement
  if (governingPriority === 2) return 4; // Governing explicit schedule
  switch (src) {
    case 'جدول صريح':
      return 4;
    case 'بُعد مكتوب':
      return 3;
    case 'بند مقطوع قياسي':
      return 2;
    case 'غير مكتمل':
    default:
      return 1;
  }
}

function normalizeComparableText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function roundZoneQty(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.round(val * 1000) / 1000;
}

export function isLumpSumDuplicateExempt(unit: string, qty: number): boolean {
  const normalizedUnit = normalizeApprovedUnit(unit);
  if (normalizedUnit === 'LS') return true;
  if (normalizedUnit === 'Item' && Math.round(qty * 1000) === 1000) return true;
  return false;
}

function isDistinctIdScheduleFormula(formula?: string): boolean {
  if (!formula) return false;
  const matches = formula.match(/\b(?:MH|F|C|D|W|SD|B|TB|AC)\s*\d+[A-Za-z]?\b/gi);
  if (!matches) return false;
  const unique = new Set(matches.map((m) => m.toUpperCase().replace(/\s+/g, '')));
  return unique.size >= 2;
}

export interface CleanBoqStatusDisplay {
  text: string;
  tone: 'empty' | 'by_owner' | 'missing_dim' | 'conflict';
}

/**
 * Clean Status Rule:
 * - Leaves cell completely empty ("") for normal calculated or zero non-applicable items.
 * - Never shows «مُسعَّر» or «تقديري» anywhere.
 * - Shows «على المالك» strictly for by_owner items.
 * - Shows alert ONLY for true missing dimension on an existing drawing element,
 *   OR true conflict (different values in same zone + same governing sheet).
 */
export function getCleanBoqStatusDisplay(
  item: Pick<
    BoqItem,
    | 'responsibility'
    | 'unit'
    | 'quantity'
    | 'possibleDuplicate'
    | 'quantitySource'
    | 'missingDimensionNote'
    | 'auditStatus'
    | 'extractedAreaSqm'
    | 'pendingDepthPrompt'
  >,
  lang: 'ar' | 'en' = 'ar'
): CleanBoqStatusDisplay {
  if (item.responsibility === 'by_owner') {
    return {
      text: lang === 'en' ? 'By Owner' : 'على المالك',
      tone: 'by_owner',
    };
  }

  const lsExempt = isLumpSumDuplicateExempt(item.unit, item.quantity);

  if (!lsExempt && item.quantity > 0 && item.possibleDuplicate) {
    return {
      text: lang === 'en' ? 'Conflict - Review Sheet' : 'تعارض - راجع اللوحة',
      tone: 'conflict',
    };
  }

  if (item.pendingDepthPrompt && (item.extractedAreaSqm ?? 0) > 0 && item.quantity === 0) {
    return {
      text:
        lang === 'en'
          ? `Area ${item.extractedAreaSqm} m² — Enter Depth`
          : `مساحة ${item.extractedAreaSqm} م² — أدخل العمق`,
      tone: 'missing_dim',
    };
  }

  if (
    !lsExempt &&
    item.auditStatus === 'needs_audit' &&
    (item.quantitySource === 'غير مكتمل' || Boolean(item.missingDimensionNote))
  ) {
    return {
      text:
        item.missingDimensionNote ||
        (lang === 'en' ? 'Missing Dimension' : 'ينقص بُعد'),
      tone: 'missing_dim',
    };
  }

  return { text: '', tone: 'empty' };
}

function isBoundarySpecificItem(
  nameEn: string,
  nameAr: string,
  canonicalKey: string
): boolean {
  if (
    canonicalKey === '16_compound_boundary_wall' ||
    canonicalKey === '16_passenger_gate' ||
    canonicalKey === '16_main_gate' ||
    canonicalKey === 'shared_boundary_wall'
  ) {
    return true;
  }
  const text = `${nameEn} ${nameAr}`.toLowerCase();
  return (
    text.includes('boundary wall') ||
    text.includes('compound/boundary') ||
    text.includes('perimeter wall') ||
    text.includes('passenger gate') ||
    text.includes('main gate') ||
    text.includes('السور الخارجي') ||
    text.includes('بوابة المشاة') ||
    text.includes('البوابة الرئيسية')
  );
}

function isAnnexSpecificItem(
  nameEn: string,
  nameAr: string,
  canonicalKey: string
): boolean {
  if (isBoundarySpecificItem(nameEn, nameAr, canonicalKey)) return false;
  if (canonicalKey === '16_vertical_ladder_service_blocks') return true;
  const text = `${nameEn} ${nameAr}`.toLowerCase();
  const hasAnnex =
    text.includes('annex') ||
    text.includes('service block') ||
    text.includes('guard room') ||
    text.includes('ملحق') ||
    text.includes('الملاحق') ||
    text.includes('ملاحق الخدمات') ||
    text.includes('غرفة حارس');
  const hasMain =
    text.includes('main building') ||
    text.includes('villa') ||
    text.includes('مبنى رئيسي') ||
    text.includes('فيلا');
  return hasAnnex && !hasMain;
}

export function computeDefaultZones(params: {
  quantity: number;
  unit: string;
  nameEn: string;
  nameAr: string;
  canonicalKey: string;
  rawZones?: Partial<BoqZones> | null;
  sheetZone?: BoqZoneKey | null;
}): BoqZones {
  const qty = roundZoneQty(params.quantity);
  const raw = params.rawZones;
  if (raw && typeof raw === 'object') {
    const m = roundZoneQty(Number(raw.mainBuilding) || 0);
    const a = roundZoneQty(Number(raw.annexes) || 0);
    const b = roundZoneQty(Number(raw.boundaryWall) || 0);
    const sum = roundZoneQty(m + a + b);
    if (sum > 0) {
      return { mainBuilding: m, annexes: a, boundaryWall: b };
    }
  }

  if (qty <= 0) {
    return { mainBuilding: 0, annexes: 0, boundaryWall: 0 };
  }

  if (params.sheetZone === 'boundaryWall' || isBoundarySpecificItem(params.nameEn, params.nameAr, params.canonicalKey)) {
    return { mainBuilding: 0, annexes: 0, boundaryWall: qty };
  }
  if (params.sheetZone === 'annexes' || isAnnexSpecificItem(params.nameEn, params.nameAr, params.canonicalKey)) {
    return { mainBuilding: 0, annexes: qty, boundaryWall: 0 };
  }
  return { mainBuilding: qty, annexes: 0, boundaryWall: 0 };
}

export function normalizeBoqZoneKey(raw: unknown): BoqZoneKey {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (
    s === 'annexes' ||
    s === 'annex' ||
    s.includes('ملحق') ||
    s.includes('ملاحق') ||
    s.includes('service block') ||
    s.includes('gym')
  ) {
    return 'annexes';
  }
  if (
    s === 'boundarywall' ||
    s === 'boundary_wall' ||
    s === 'boundary' ||
    s.includes('سور')
  ) {
    return 'boundaryWall';
  }
  return 'mainBuilding';
}

function normalizeNormalizedPoints(raw: unknown): Array<[number, number]> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const pts: Array<[number, number]> = [];
  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length < 2) continue;
    const x = Number(entry[0]);
    const y = Number(entry[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    pts.push([
      Math.max(0, Math.min(1000, Math.round(x * 10) / 10)),
      Math.max(0, Math.min(1000, Math.round(y * 10) / 10)),
    ]);
  }
  return pts.length > 0 ? pts : undefined;
}

export function normalizeSourceBoxes(
  rawBoxes: unknown,
  fallbackFileName: string,
  fallbackPage: number
): BoqSourceBox[] {
  if (!Array.isArray(rawBoxes)) return [];
  const result: BoqSourceBox[] = [];

  for (let idx = 0; idx < rawBoxes.length; idx++) {
    const entry = rawBoxes[idx];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as {
      id?: unknown;
      zone?: unknown;
      fileName?: unknown;
      page?: unknown;
      box?: unknown;
      label?: unknown;
      isManual?: unknown;
      shapeType?: unknown;
      points?: unknown;
      cutouts?: unknown;
      measuredValue?: unknown;
      unitLabel?: unknown;
      factorMeters?: unknown;
    };

    if (!Array.isArray(rec.box) || rec.box.length < 4) continue;
    const nums = rec.box.slice(0, 4).map((v) => Number(v));
    if (nums.some((n) => !Number.isFinite(n))) continue;

    const ymin = Math.max(0, Math.min(1000, Math.round(nums[0])));
    const xmin = Math.max(0, Math.min(1000, Math.round(nums[1])));
    const ymax = Math.max(0, Math.min(1000, Math.round(nums[2])));
    const xmax = Math.max(0, Math.min(1000, Math.round(nums[3])));

    const shapeType: BoqSourceShapeType | undefined =
      rec.shapeType === 'polyline' ||
      rec.shapeType === 'polygon' ||
      rec.shapeType === 'points' ||
      rec.shapeType === 'box'
        ? rec.shapeType
        : undefined;

    const isLineOrPoints =
      shapeType === 'polyline' || shapeType === 'points';
    if (!isLineOrPoints && (ymax - ymin < 4 || xmax - xmin < 4)) continue;

    const fileName = String(rec.fileName ?? '').trim() || fallbackFileName;
    const page = Math.max(
      1,
      Math.round(Number(rec.page) || fallbackPage || 1)
    );
    const zone = normalizeBoqZoneKey(rec.zone);
    const label = String(rec.label ?? '').trim() || `Box ${idx + 1}`;
    const isManual = Boolean(rec.isManual);
    const id =
      typeof rec.id === 'string' && rec.id.trim().length > 0
        ? rec.id.trim()
        : `box_${page}_${ymin}_${xmin}_${ymax}_${xmax}_${idx}`;

    const points = normalizeNormalizedPoints(rec.points);
    const cutouts = Array.isArray(rec.cutouts)
      ? rec.cutouts
          .map((c) => normalizeNormalizedPoints(c))
          .filter((c): c is Array<[number, number]> => Boolean(c && c.length >= 3))
      : undefined;
    const measuredValue =
      typeof rec.measuredValue === 'number' && Number.isFinite(rec.measuredValue)
        ? rec.measuredValue
        : undefined;
    const unitLabel =
      typeof rec.unitLabel === 'string' && rec.unitLabel.trim().length > 0
        ? rec.unitLabel.trim()
        : undefined;
    const factorMeters =
      typeof rec.factorMeters === 'number' && Number.isFinite(rec.factorMeters)
        ? rec.factorMeters
        : undefined;

    result.push({
      id,
      zone,
      fileName,
      page,
      box: [ymin, xmin, ymax, xmax],
      label,
      ...(isManual ? { isManual: true } : {}),
      ...(shapeType ? { shapeType } : {}),
      ...(points ? { points } : {}),
      ...(cutouts && cutouts.length > 0 ? { cutouts } : {}),
      ...(measuredValue !== undefined ? { measuredValue } : {}),
      ...(unitLabel ? { unitLabel } : {}),
      ...(factorMeters !== undefined ? { factorMeters } : {}),
    });
  }

  return result;
}

export function mergeSourceBoxes(
  existing: BoqSourceBox[],
  incoming: BoqSourceBox[]
): BoqSourceBox[] {
  if (incoming.length === 0) return existing;
  const sig = (b: BoqSourceBox) =>
    `${b.zone}|${b.fileName}|${b.page}|${b.shapeType || 'box'}|${b.box.join(',')}|${b.points?.length || 0}|${b.isManual ? 'm' : 'a'}`;
  const seen = new Set(existing.map(sig));
  const merged = [...existing];
  for (const box of incoming) {
    const key = sig(box);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(box);
    }
  }
  return merged;
}

export function resolveCatalogEntryForItem(
  item: Pick<BoqItem, 'canonicalKey' | 'nameEn' | 'nameAr' | 'categoryId' | 'code'>
) {
  const byKeyOrSn = getCatalogEntryByKeyOrSn(item.canonicalKey, item.code);
  if (byKeyOrSn) return byKeyOrSn;

  if (item.canonicalKey === 'shared_boundary_wall') {
    return REFERENCE_BOQ_CATALOG.find(
      (e) => e.key === '16_compound_boundary_wall'
    );
  }
  if (item.canonicalKey === 'shared_manholes') {
    return REFERENCE_BOQ_CATALOG.find(
      (e) => e.key === '13_sanitary_telecom_electrical_manholes'
    );
  }
  if (item.canonicalKey === 'shared_hasantak_system') {
    return REFERENCE_BOQ_CATALOG.find(
      (e) => e.key === '16_smoke_detector_hasantak'
    );
  }
  if (item.canonicalKey === 'shared_underground_tank') {
    return REFERENCE_BOQ_CATALOG.find(
      (e) => e.key === '13_water_tanks_grundfos_pumps'
    );
  }

  return matchReferenceCatalogItem(item.nameEn, item.nameAr, item.categoryId);
}

function getCatalogKeyForItem(item: BoqItem): string | undefined {
  if (item.isSectionPlaceholder || item.canonicalKey.startsWith('placeholder_section_')) {
    return undefined;
  }
  const ref = resolveCatalogEntryForItem(item);
  return ref?.key;
}

function scaleZonesToEvaluatedTotal(
  zones: BoqZones,
  targetTotal: number
): BoqZones {
  const cleanTarget = roundZoneQty(targetTotal);
  if (cleanTarget <= 0) {
    return { mainBuilding: 0, annexes: 0, boundaryWall: 0 };
  }
  const curSum = roundZoneQty(zones.mainBuilding + zones.annexes + zones.boundaryWall);
  if (curSum <= 0) {
    return { mainBuilding: cleanTarget, annexes: 0, boundaryWall: 0 };
  }
  if (Math.abs(curSum - cleanTarget) <= 0.01) {
    return zones;
  }
  const activeZones = (['mainBuilding', 'annexes', 'boundaryWall'] as BoqZoneKey[]).filter(
    (z) => zones[z] > 0
  );
  if (activeZones.length === 1) {
    return {
      mainBuilding: activeZones[0] === 'mainBuilding' ? cleanTarget : 0,
      annexes: activeZones[0] === 'annexes' ? cleanTarget : 0,
      boundaryWall: activeZones[0] === 'boundaryWall' ? cleanTarget : 0,
    };
  }
  const ratio = cleanTarget / curSum;
  const ann = roundZoneQty(zones.annexes * ratio);
  const bnd = roundZoneQty(zones.boundaryWall * ratio);
  const main = Math.max(0, roundZoneQty(cleanTarget - ann - bnd));
  return { mainBuilding: main, annexes: ann, boundaryWall: bnd };
}

export function normalizeBoqItemFields(item: BoqItem): BoqItem {
  const isPlaceholder =
    Boolean(item.isSectionPlaceholder) ||
    item.canonicalKey.startsWith('placeholder_section_');

  if (isPlaceholder) {
    return {
      ...item,
      zones: { mainBuilding: 0, annexes: 0, boundaryWall: 0 },
      sourceBoxes: Array.isArray(item.sourceBoxes) ? item.sourceBoxes : [],
      possibleDuplicate: false,
    };
  }

  const refMatch = resolveCatalogEntryForItem(item);
  const unit = refMatch?.unit ?? normalizeApprovedUnit(item.unit);
  const nameAr = refMatch?.nameAr ?? item.nameAr;
  const nameEn = refMatch?.nameEn ?? item.nameEn;
  const snCode = refMatch ? getCatalogSnForKey(refMatch.key) || item.code : item.code;

  let zones = computeDefaultZones({
    quantity: item.quantity,
    unit,
    nameEn,
    nameAr,
    canonicalKey: refMatch?.key ?? item.canonicalKey,
    rawZones: item.zones,
  });

  // Programmatically enforce arithmetic lock between dimensionFormula and QTY
  const isLs = unit === 'LS' || unit === 'Item';
  if (!isLs && item.dimensionFormula && item.quantitySource !== 'غير مكتمل') {
    const evaluated = evaluateDimensionFormula(item.dimensionFormula);
    const currentSum = roundZoneQty(
      zones.mainBuilding + zones.annexes + zones.boundaryWall
    );
    if (evaluated !== null && Math.abs(evaluated - currentSum) > 0.01) {
      zones = scaleZonesToEvaluatedTotal(zones, evaluated);
    }
  }

  const quantity = roundZoneQty(
    zones.mainBuilding + zones.annexes + zones.boundaryWall
  );
  const sourceBoxes = normalizeSourceBoxes(
    item.sourceBoxes,
    item.sourceFile?.fileName || '',
    item.sourceFile?.pageNumber || 1
  );
  const lsExempt = isLumpSumDuplicateExempt(unit, quantity);
  const possibleDuplicate =
    lsExempt || quantity <= 0 ? false : Boolean(item.possibleDuplicate);

  let responsibility: PricingResponsibility = item.responsibility;
  let unitPrice = item.unitPrice;
  let savedUnitPrice = item.savedUnitPrice;
  let psPcRate = item.psPcRate;

  if (refMatch) {
    if (refMatch.psRate !== null) {
      psPcRate = refMatch.psRate;
    }
    if (refMatch.byOwner) {
      responsibility = 'by_owner';
      unitPrice = 0;
      savedUnitPrice = 0;
    } else if (responsibility !== 'by_owner') {
      unitPrice = refMatch.rate;
      savedUnitPrice = refMatch.rate;
    } else {
      unitPrice = 0;
    }
  }

  let auditStatus = item.auditStatus;
  if (responsibility === 'by_owner') {
    auditStatus = 'by_owner';
  } else if (lsExempt || quantity === 0) {
    if (
      quantity === 0 &&
      !item.pendingDepthPrompt &&
      item.quantitySource !== 'غير مكتمل' &&
      !item.missingDimensionNote
    ) {
      auditStatus = 'priced';
    } else if (lsExempt && auditStatus === 'needs_audit') {
      auditStatus = 'priced';
    }
  }

  return {
    ...item,
    code: snCode,
    canonicalKey: refMatch?.key ?? item.canonicalKey,
    categoryId: refMatch?.categoryId ?? item.categoryId,
    subCategory: refMatch?.subCategory ?? item.subCategory,
    nameAr,
    nameEn,
    unit,
    zones,
    quantity,
    sourceBoxes,
    possibleDuplicate,
    psPcRate,
    unitPrice,
    savedUnitPrice,
    responsibility,
    auditStatus,
  };
}

function createEmptyCatalogItem(
  ref: (typeof REFERENCE_BOQ_CATALOG)[number]
): BoqItem {
  const sn = getCatalogSnForKey(ref.key) || `${Number(ref.categoryId)}.1`;
  const catMeta = BOQ_CATEGORIES.find((c) => c.id === ref.categoryId);
  const responsibility: PricingResponsibility = ref.byOwner ? 'by_owner' : 'priced';
  const rate = ref.byOwner ? 0 : ref.rate;

  return {
    id: `cat_${ref.key}`,
    code: sn,
    canonicalKey: ref.key,
    categoryId: ref.categoryId,
    subCategory: ref.subCategory,
    discipline: catMeta?.defaultDiscipline || 'general',
    nameAr: ref.nameAr,
    nameEn: ref.nameEn,
    unit: ref.unit,
    quantity: 0,
    zones: { mainBuilding: 0, annexes: 0, boundaryWall: 0 },
    sourceBoxes: [],
    dimensionFormula: '—',
    quantitySource: undefined,
    missingDimensionNote: undefined,
    possibleDuplicate: false,
    isSectionPlaceholder: false,
    psPcRate: ref.psRate,
    unitPrice: rate,
    savedUnitPrice: rate,
    responsibility,
    auditStatus: responsibility === 'by_owner' ? 'by_owner' : 'priced',
    sourceFile: {
      fileName: '—',
      pageNumber: 0,
    },
    conflicts: [],
  };
}

/**
 * Merges newly extracted PDF items cumulatively into existing BOQ items:
 * - Strictly locks to the canonical catalog (zero placeholder rows, zero random items)
 * - Binds page title block zone identity to isolate Main Building vs Annexes vs Boundary Wall
 * - Enforces Priority Hierarchy: (1) Manual PDF Measurement > (2) Explicit Governing Schedule > (3) Plan Dimensions
 * - Enforces programmatic formula-to-QTY alignment
 * - Only raises duplicate conflict inside the SAME zone AND SAME governing sheet/discipline with two differing values
 * - Preserves Excavation area when depth is missing so engineer can prompt/fill depth
 */
export function mergeExtractedBoqItems(
  existing: BoqItem[],
  incoming: ExtractedPdfItemPayload[],
  fileName: string,
  fallbackDiscipline: EngineeringDiscipline
): { merged: BoqItem[]; addedCount: number; conflictsDetected: number } {
  const lockedBase = ensureAll16SectionsPopulated(existing);
  const next = lockedBase.map((item) => ({
    ...item,
    zones: { ...item.zones },
    sourceBoxes: [...item.sourceBoxes],
    conflicts: [...item.conflicts],
    zoneSources: item.zoneSources ? { ...item.zoneSources } : {},
  }));

  let addedCount = 0;
  let conflictsDetected = 0;

  for (const raw of incoming) {
    const discipline = raw.discipline || fallbackDiscipline;
    const initialCategoryId = resolveCategoryId(
      raw.categoryId,
      discipline,
      raw.nameAr,
      raw.nameEn
    );

    const refMatch =
      getCatalogEntryByKeyOrSn(raw.catalogKey || raw.canonicalKey, raw.code) ||
      matchReferenceCatalogItem(raw.nameEn, raw.nameAr, initialCategoryId);

    // Strictly lock to catalog items only; skip unmappable noise rather than breaking 67-item lock
    if (!refMatch) continue;

    const categoryId = refMatch.categoryId;
    const canonicalKey = refMatch.key;
    const lockedNameAr = refMatch.nameAr;
    const lockedNameEn = refMatch.nameEn;
    const normalizedUnit = refMatch.unit;
    const pageNumber = Math.max(1, Math.round(Number(raw.pageNumber) || 1));

    const isLumpSumUnit =
      normalizedUnit === 'LS' || normalizedUnit === 'Item';
    const rawMissingNote = isLumpSumUnit
      ? undefined
      : raw.missingDimensionNote?.trim() || undefined;
    const dimensionFormula = raw.dimensionFormula?.trim() || undefined;

    // Evaluate arithmetic formula programmatically whenever available
    let evaluatedFormulaQty: number | null = null;
    if (!isLumpSumUnit && dimensionFormula) {
      evaluatedFormulaQty = evaluateDimensionFormula(dimensionFormula);
    }

    const rawScalarQty = Math.max(0, Number(raw.quantity) || 0);
    const preferredQty =
      evaluatedFormulaQty !== null && evaluatedFormulaQty > 0
        ? evaluatedFormulaQty
        : rawScalarQty;

    // Check explicit non-applicable zero (e.g., 5.3 RCC Slab / 8.2 Combo Roof on steel truss buildings)
    const isExplicitNonApplicableZero =
      !isLumpSumUnit &&
      preferredQty === 0 &&
      !rawMissingNote &&
      Boolean(
        dimensionFormula &&
          (dimensionFormula.includes('غير منطبق') ||
            dimensionFormula.includes('حديد') ||
            dimensionFormula.includes('معدني') ||
            dimensionFormula.includes('truss') ||
            dimensionFormula.includes('portal') ||
            dimensionFormula.includes('metal') ||
            dimensionFormula.includes('لا يوجد'))
      );

    const quantitySource = isExplicitNonApplicableZero
      ? 'بُعد مكتوب'
      : normalizeQuantitySource(
          raw.quantitySource,
          preferredQty,
          normalizedUnit,
          dimensionFormula,
          rawMissingNote
        );

    const missingDimensionNote = isExplicitNonApplicableZero
      ? undefined
      : rawMissingNote;

    // Excavation area preservation check (Section 02: 02_excavation)
    const preservedArea =
      canonicalKey === '02_excavation' &&
      (quantitySource === 'غير مكتمل' || preferredQty === 0)
        ? (typeof raw.extractedAreaSqm === 'number' && raw.extractedAreaSqm > 0
            ? roundZoneQty(raw.extractedAreaSqm)
            : extractPreservedAreaSqm(dimensionFormula, missingDimensionNote)) ?? undefined
        : undefined;
    const pendingDepthPrompt = Boolean(
      preservedArea && preservedArea > 0 && preferredQty === 0
    );

    const initialQty = isLumpSumUnit
      ? preferredQty > 0
        ? preferredQty
        : 1
      : quantitySource === 'غير مكتمل' || isExplicitNonApplicableZero
        ? 0
        : preferredQty;

    // Determine Zone from titleBlockIdentity -> sheetZone -> raw.zones -> catalog defaults
    const titleBlockZone = detectTitleBlockZoneHint(
      raw.titleBlockIdentity,
      `${raw.nameEn} ${raw.nameAr} ${dimensionFormula || ''}`
    );
    const resolvedSheetZone = raw.sheetZone || titleBlockZone;

    let incomingZones = computeDefaultZones({
      quantity: initialQty,
      unit: normalizedUnit,
      nameEn: lockedNameEn,
      nameAr: lockedNameAr,
      canonicalKey,
      rawZones: raw.zones,
      sheetZone: resolvedSheetZone,
    });

    if (
      !isLumpSumUnit &&
      evaluatedFormulaQty !== null &&
      evaluatedFormulaQty > 0 &&
      Math.abs(
        evaluatedFormulaQty -
          (incomingZones.mainBuilding +
            incomingZones.annexes +
            incomingZones.boundaryWall)
      ) > 0.01
    ) {
      incomingZones = scaleZonesToEvaluatedTotal(incomingZones, evaluatedFormulaQty);
    }

    const quantity = roundZoneQty(
      incomingZones.mainBuilding +
        incomingZones.annexes +
        incomingZones.boundaryWall
    );

    const incomingBoxes = normalizeSourceBoxes(
      raw.sourceBoxes,
      fileName,
      pageNumber
    ).map((b) => ({
      ...b,
      zone: resolvedSheetZone || b.zone,
    }));

    const targetIndex = next.findIndex((it) => it.canonicalKey === canonicalKey);
    if (targetIndex === -1) continue;

    const target = next[targetIndex];
    target.sourceBoxes = mergeSourceBoxes(target.sourceBoxes, incomingBoxes);
    if (raw.titleBlockIdentity && !target.titleBlockIdentity) {
      target.titleBlockIdentity = raw.titleBlockIdentity.trim();
    }

    if (pendingDepthPrompt && preservedArea) {
      target.extractedAreaSqm = preservedArea;
      target.pendingDepthPrompt = true;
      target.dimensionFormula =
        dimensionFormula ||
        `مساحة الحفر المقاسة = ${preservedArea} م² — أدخل العمق (م)`;
      target.missingDimensionNote =
        missingDimensionNote || `مساحة ${preservedArea} م² — أدخل العمق`;
      target.quantitySource = 'غير مكتمل';
      if (target.responsibility !== 'by_owner') {
        target.auditStatus = 'needs_audit';
      }
      if (target.sourceFile.fileName === '—') {
        target.sourceFile = { fileName, pageNumber };
        addedCount++;
      }
      continue;
    }

    // Check if target is currently untouched (initial empty catalog row)
    const isUntouchedTarget =
      target.quantity === 0 &&
      target.sourceFile.fileName === '—' &&
      target.sourceFile.pageNumber === 0 &&
      !target.pendingDepthPrompt;

    const incomingPriority: 2 | 3 = quantitySource === 'جدول صريح' ? 2 : 3;

    const finalFormula = isLumpSumUnit
      ? dimensionFormula && !dimensionFormula.includes('ينقص')
        ? dimensionFormula
        : `بند مقطوع قياسي (${quantity} ${normalizedUnit})`
      : isExplicitNonApplicableZero
        ? dimensionFormula || '0 (غير منطبق على الهيكل المعدني)'
        : dimensionFormula ||
          missingDimensionNote ||
          (quantitySource === 'غير مكتمل'
            ? 'ينقص تحديد بُعد أو عدد صريح في اللوحة'
            : `${quantity} ${normalizedUnit}`);

    if (isUntouchedTarget) {
      target.zones = incomingZones;
      target.quantity = quantity;
      target.quantitySource = quantitySource;
      target.dimensionFormula = finalFormula;
      target.missingDimensionNote = missingDimensionNote;
      target.governingPriority = incomingPriority;
      target.sheetDiscipline = discipline;
      target.sourceFile = { fileName, pageNumber };
      target.possibleDuplicate = false;

      (['mainBuilding', 'annexes', 'boundaryWall'] as BoqZoneKey[]).forEach((zk) => {
        if (incomingZones[zk] > 0) {
          target.zoneSources![zk] = {
            fileName,
            pageNumber,
            discipline,
            quantitySource,
            titleBlock: raw.titleBlockIdentity,
            governingPriority: incomingPriority,
          };
        }
      });

      if (target.responsibility === 'by_owner') {
        target.auditStatus = 'by_owner';
      } else if (isLumpSumUnit || isExplicitNonApplicableZero) {
        target.auditStatus = 'priced';
      } else if (quantitySource === 'غير مكتمل' || Boolean(missingDimensionNote)) {
        target.auditStatus = 'needs_audit';
      } else {
        target.auditStatus = 'priced';
      }

      if (quantity > 0 || isExplicitNonApplicableZero) {
        addedCount++;
      }
      continue;
    }

    // Target already had prior extraction/manual measurements — apply Zone-by-Zone Priority & Strict Conflict Check
    const targetLsExempt = isLumpSumDuplicateExempt(target.unit, target.quantity);
    const incomingLsExempt = isLumpSumDuplicateExempt(normalizedUnit, quantity);

    if (isExplicitNonApplicableZero && target.quantity === 0) {
      target.dimensionFormula = finalFormula;
      target.missingDimensionNote = undefined;
      target.quantitySource = 'بُعد مكتوب';
      if (target.responsibility !== 'by_owner') {
        target.auditStatus = 'priced';
      }
      continue;
    }

    if (quantity <= 0) {
      // Do NOT overwrite an already-extracted item with 0 or raise duplicate warnings on 0
      continue;
    }

    const activeZones: BoqZoneKey[] = (
      ['mainBuilding', 'annexes', 'boundaryWall'] as BoqZoneKey[]
    ).filter((zk) => incomingZones[zk] > 0);

    for (const zk of activeZones) {
      const incZoneQty = incomingZones[zk];
      const existingZoneQty = target.zones[zk] || 0;
      const existingZoneSrc = target.zoneSources?.[zk];

      // Rule 1: Manual calibrated measurement (Priority 1) is NEVER overwritten by AI
      if (existingZoneSrc?.governingPriority === 1) {
        continue;
      }

      // Zone was previously empty (e.g. Annexes added after Main Building!) -> add cleanly with NO duplicate warning!
      if (existingZoneQty <= 0) {
        target.zones[zk] = incZoneQty;
        target.zoneSources![zk] = {
          fileName,
          pageNumber,
          discipline,
          quantitySource,
          titleBlock: raw.titleBlockIdentity,
          governingPriority: incomingPriority,
        };
        target.quantity = roundZoneQty(
          target.zones.mainBuilding +
            target.zones.annexes +
            target.zones.boundaryWall
        );
        const zoneTag =
          zk === 'mainBuilding'
            ? 'مبنى رئيسي'
            : zk === 'annexes'
              ? 'ملاحق'
              : 'سور';
        target.dimensionFormula =
          target.dimensionFormula && target.dimensionFormula !== '—'
            ? `${target.dimensionFormula} | ${zoneTag}: ${finalFormula}`
            : `${zoneTag}: ${finalFormula}`;
        if (target.responsibility !== 'by_owner' && target.auditStatus === 'needs_audit' && !target.possibleDuplicate) {
          target.auditStatus = 'priced';
          target.missingDimensionNote = undefined;
        }
        addedCount++;
        continue;
      }

      // Same zone already has a value -> check same file+page idempotency
      const sameSourcePage =
        (existingZoneSrc?.fileName === fileName &&
          existingZoneSrc?.pageNumber === pageNumber) ||
        target.conflicts.some(
          (c) =>
            c.fileName === fileName &&
            c.pageNumber === pageNumber &&
            (!c.zone || c.zone === zk)
        );
      if (sameSourcePage) continue;

      // Exempt Lump-Sum or distinct-ID schedules
      if (
        targetLsExempt ||
        incomingLsExempt ||
        isDistinctIdScheduleFormula(finalFormula) ||
        isDistinctIdScheduleFormula(target.dimensionFormula)
      ) {
        continue;
      }

      // Priority check within the SAME zone: Explicit Schedule (2) > Plan Reading (3)
      const existingRank = sourcePriorityRank(
        existingZoneSrc?.quantitySource || target.quantitySource,
        existingZoneSrc?.governingPriority
      );
      const incomingRank = sourcePriorityRank(quantitySource, incomingPriority);

      if (incomingRank > existingRank) {
        target.zones[zk] = incZoneQty;
        target.zoneSources![zk] = {
          fileName,
          pageNumber,
          discipline,
          quantitySource,
          titleBlock: raw.titleBlockIdentity,
          governingPriority: incomingPriority,
        };
        target.quantity = roundZoneQty(
          target.zones.mainBuilding +
            target.zones.annexes +
            target.zones.boundaryWall
        );
        target.quantitySource = quantitySource;
        target.dimensionFormula = finalFormula;
        target.missingDimensionNote = missingDimensionNote;
        // Upgrading from lower priority plan reading to higher priority governing schedule cleanly resolves without false conflict
        continue;
      }

      // Strict conflict trigger: SAME zone + SAME discipline/governing role + genuinely DIFFERENT numbers
      const existingDiscipline =
        existingZoneSrc?.discipline || target.sheetDiscipline || target.discipline;
      const sameGoverningSheetType =
        existingDiscipline === discipline && incomingRank === existingRank;
      const isDifferentValue = Math.abs(incZoneQty - existingZoneQty) > 0.01;

      if (sameGoverningSheetType && isDifferentValue) {
        const zoneAr =
          zk === 'mainBuilding'
            ? 'المبنى الرئيسي'
            : zk === 'annexes'
              ? 'الملاحق'
              : 'السور';
        const zoneEn =
          zk === 'mainBuilding'
            ? 'Main Building'
            : zk === 'annexes'
              ? 'Annexes'
              : 'Boundary Wall';

        target.conflicts.push({
          fileName,
          pageNumber,
          discipline,
          zone: zk,
          detectedQuantity: incZoneQty,
          quantitySource,
          dimensionFormula: finalFormula,
          noteAr: `تعارض في نفس المنطقة (${zoneAr}) ونفس التخصص: قيمة ${incZoneQty} ${normalizedUnit} في ${fileName} (ص ${pageNumber}) مقابل ${existingZoneQty} ${normalizedUnit}.`,
          noteEn: `Same-zone (${zoneEn}) & same-sheet conflict: ${incZoneQty} ${normalizedUnit} in ${fileName} (p.${pageNumber}) vs ${existingZoneQty} ${normalizedUnit}.`,
        });
        target.possibleDuplicate = true;
        if (target.responsibility !== 'by_owner') {
          target.auditStatus = 'needs_audit';
        }
        conflictsDetected++;
      }
    }
  }

  return {
    merged: ensureAll16SectionsPopulated(next),
    addedCount,
    conflictsDetected,
  };
}

/**
 * Re-orders all items cleanly across standard sections 01..16 (and 7.1/7.2/7.3)
 * in exact catalog order, preserving canonical catalog SNs verbatim.
 */
export function regenerateBoqSerialCodes(items: BoqItem[]): BoqItem[] {
  const ordered: BoqItem[] = [];
  const usedCodes = new Set<string>();

  const sortBucketItems = (bucketItems: BoqItem[]) => {
    return [...bucketItems].sort((a, b) => {
      const orderA = getCatalogOrderForKey(getCatalogKeyForItem(a));
      const orderB = getCatalogOrderForKey(getCatalogKeyForItem(b));
      if (orderA !== orderB) return orderA - orderB;
      return a.nameEn.localeCompare(b.nameEn);
    });
  };

  const assignBucketCodes = (bucketPrefix: string, bucketItems: BoqItem[]) => {
    const sorted = sortBucketItems(bucketItems);
    let nextExtraIndex = 1;
    for (const item of sorted) {
      const normalizedItem = normalizeBoqItemFields(item);
      const catKey = getCatalogKeyForItem(normalizedItem);
      const catalogSn = catKey ? getCatalogSnForKey(catKey) : undefined;
      let finalCode = catalogSn;
      if (!finalCode || usedCodes.has(finalCode)) {
        let candidate = `${bucketPrefix}.${nextExtraIndex}`;
        while (usedCodes.has(candidate)) {
          nextExtraIndex++;
          candidate = `${bucketPrefix}.${nextExtraIndex}`;
        }
        finalCode = candidate;
        nextExtraIndex++;
      }
      usedCodes.add(finalCode);
      ordered.push({
        ...normalizedItem,
        code: finalCode,
      });
    }
  };

  for (const cat of BOQ_CATEGORIES) {
    const catItems = items.filter((it) => it.categoryId === cat.id);
    if (catItems.length === 0) continue;

    if (cat.id === '07') {
      for (const sub of FINISHING_SUBSECTIONS) {
        const subItems = catItems.filter((it) => it.subCategory === sub.id);
        if (subItems.length > 0) {
          assignBucketCodes(sub.id, subItems);
        }
      }
      const ungrouped = catItems.filter(
        (it) =>
          it.subCategory !== '7.1' &&
          it.subCategory !== '7.2' &&
          it.subCategory !== '7.3'
      );
      if (ungrouped.length > 0) {
        assignBucketCodes('7', ungrouped);
      }
    } else {
      assignBucketCodes(String(Number(cat.id)), catItems);
    }
  }

  return ordered;
}

/**
 * Locks BOQ strictly to the verbatim catalog entries across Sections 01..16.
 * NEVER creates "Review Required: No items extracted..." placeholder rows and
 * NEVER deletes or merges any canonical catalog item.
 */
export function ensureAll16SectionsPopulated(items: BoqItem[]): BoqItem[] {
  if (items.length === 0) return [];

  const nonPlaceholders = items.filter(
    (it) =>
      !it.isSectionPlaceholder &&
      !it.canonicalKey.startsWith('placeholder_section_')
  );

  // If draft only contained legacy placeholder rows and zero real items, return clean catalog
  const byCatalogKey = new Map<string, BoqItem>();
  for (const rawItem of nonPlaceholders) {
    const normalized = normalizeBoqItemFields(rawItem);
    const ref = resolveCatalogEntryForItem(normalized);
    if (!ref) continue;
    const existing = byCatalogKey.get(ref.key);
    if (!existing) {
      byCatalogKey.set(ref.key, normalized);
    } else if (normalized.quantity > existing.quantity) {
      byCatalogKey.set(ref.key, normalized);
    }
  }

  const lockedItems: BoqItem[] = REFERENCE_BOQ_CATALOG.map((ref) => {
    const matched = byCatalogKey.get(ref.key);
    if (matched) {
      return {
        ...matched,
        isSectionPlaceholder: false,
      };
    }
    return createEmptyCatalogItem(ref);
  });

  return regenerateBoqSerialCodes(lockedItems);
}

/**
 * Infers building structural system hint ('villa' | 'warehouse' | 'boundary_only')
 * strictly from actual BOQ quantities when needed by downstream reporting.
 */
export function inferProjectTypology(
  items: BoqItem[],
  aiHint?: ProjectTypology | null
): ProjectTypology {
  const active = items.filter((i) => i.quantity > 0);
  if (active.length === 0) return aiHint || 'villa';

  const combinedText = active
    .map((i) => `${i.nameAr} ${i.nameEn} ${i.canonicalKey} ${i.dimensionFormula || ''}`)
    .join(' ')
    .toLowerCase();

  const slabItem = items.find((i) => i.canonicalKey === '05_rcc_slabs');
  const hasSteelSignals =
    (slabItem &&
      slabItem.quantity === 0 &&
      Boolean(
        slabItem.dimensionFormula &&
          (slabItem.dimensionFormula.includes('حديد') ||
            slabItem.dimensionFormula.includes('portal') ||
            slabItem.dimensionFormula.includes('truss') ||
            slabItem.dimensionFormula.includes('metal'))
      )) ||
    combinedText.includes('portal frame') ||
    combinedText.includes('truss') ||
    combinedText.includes('شبرة') ||
    combinedText.includes('مستودع') ||
    combinedText.includes('جمالون') ||
    combinedText.includes('warehouse') ||
    combinedText.includes('هيكل معدني') ||
    combinedText.includes('steel structure');

  if (hasSteelSignals) return 'warehouse';

  const coreBuildingCats = new Set(['05', '06', '07', '09', '10', '15']);
  const hasCoreBuildingItems = active.some((i) =>
    coreBuildingCats.has(i.categoryId)
  );
  const hasBoundarySignals =
    combinedText.includes('سور') ||
    combinedText.includes('boundary') ||
    combinedText.includes('fence') ||
    combinedText.includes('بواب');

  if (!hasCoreBuildingItems && hasBoundarySignals) {
    return 'boundary_only';
  }

  return aiHint || 'villa';
}

