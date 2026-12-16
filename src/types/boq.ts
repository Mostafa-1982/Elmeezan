import {
  FINISHING_SUBSECTIONS,
  REFERENCE_BOQ_CATALOG,
  STANDARD_BOQ_CATEGORIES,
  getCatalogOrderForKey,
  getCatalogSnForKey,
  matchReferenceCatalogItem,
  normalizeApprovedUnit,
  type ApprovedBoqUnit,
  type FinishingSubSectionId,
} from '../data/referenceCatalog';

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
  canonicalKey?: string;
  categoryId?: string;
  subCategory?: string;
  discipline?: EngineeringDiscipline;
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
  const text = `${nameAr} ${nameEn}`.toLowerCase();
  if (text.includes('سور') || text.includes('boundary wall') || text.includes('perimeter wall')) {
    return 'shared_boundary_wall';
  }
  if (text.includes('منهول') || text.includes('مناهيل') || text.includes('manhole')) {
    return 'shared_manholes';
  }
  if (text.includes('حصنتك') || text.includes('hasantak')) {
    return 'shared_hasantak_system';
  }
  if (text.includes('خزان أرضي') || text.includes('underground water tank')) {
    return 'shared_underground_tank';
  }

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
  if (quantity <= 0 || !dimensionFormula || dimensionFormula.trim().length === 0) {
    return 'غير مكتمل';
  }
  return 'بُعد مكتوب';
}

function sourcePriorityRank(src?: QuantitySourceType): number {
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
  const text = `${nameEn} ${nameAr}`.toLowerCase();
  const hasAnnex =
    text.includes('annex') ||
    text.includes('guard room') ||
    text.includes('ملحق') ||
    text.includes('الملاحق') ||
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

  if (
    isBoundarySpecificItem(params.nameEn, params.nameAr, params.canonicalKey)
  ) {
    return { mainBuilding: 0, annexes: 0, boundaryWall: qty };
  }
  if (isAnnexSpecificItem(params.nameEn, params.nameAr, params.canonicalKey)) {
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
    s.includes('ملاحق')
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

    // Allow points or thin polylines (horizontal/vertical lines) while guarding degenerate empty boxes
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
  item: Pick<BoqItem, 'canonicalKey' | 'nameEn' | 'nameAr' | 'categoryId'>
) {
  if (item.canonicalKey) {
    const direct = REFERENCE_BOQ_CATALOG.find(
      (e) => e.key === item.canonicalKey
    );
    if (direct) return direct;
    if (item.canonicalKey === 'shared_boundary_wall') {
      return REFERENCE_BOQ_CATALOG.find(
        (e) => e.key === '16_compound_boundary_wall'
      );
    }
    if (item.canonicalKey === 'shared_manholes') {
      return REFERENCE_BOQ_CATALOG.find(
        (e) => e.key === '13_manholes_cover_frame'
      );
    }
    if (item.canonicalKey === 'shared_hasantak_system') {
      return REFERENCE_BOQ_CATALOG.find(
        (e) => e.key === '16_smoke_detector_hasantak'
      );
    }
    if (item.canonicalKey === 'shared_underground_tank') {
      return REFERENCE_BOQ_CATALOG.find(
        (e) => e.key === '13_underground_water_tank'
      );
    }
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

export function normalizeBoqItemFields(item: BoqItem): BoqItem {
  const isPlaceholder =
    Boolean(item.isSectionPlaceholder) ||
    item.canonicalKey.startsWith('placeholder_section_');

  if (isPlaceholder) {
    return {
      ...item,
      zones: item.zones || { mainBuilding: 0, annexes: 0, boundaryWall: 0 },
      sourceBoxes: Array.isArray(item.sourceBoxes) ? item.sourceBoxes : [],
      possibleDuplicate: false,
    };
  }

  const refMatch = resolveCatalogEntryForItem(item);
  const unit = refMatch?.unit ?? normalizeApprovedUnit(item.unit);
  const nameAr = refMatch?.nameAr ?? item.nameAr;
  const nameEn = refMatch?.nameEn ?? item.nameEn;
  const zones = computeDefaultZones({
    quantity: item.quantity,
    unit,
    nameEn,
    nameAr,
    canonicalKey: refMatch?.key ?? item.canonicalKey,
    rawZones: item.zones,
  });
  const quantity = roundZoneQty(
    zones.mainBuilding + zones.annexes + zones.boundaryWall
  );
  const sourceBoxes = normalizeSourceBoxes(
    item.sourceBoxes,
    item.sourceFile?.fileName || '',
    item.sourceFile?.pageNumber || 1
  );
  const lsExempt = isLumpSumDuplicateExempt(unit, quantity);
  const possibleDuplicate = lsExempt ? false : Boolean(item.possibleDuplicate);

  let auditStatus = item.auditStatus;
  if (lsExempt && item.responsibility !== 'by_owner' && auditStatus === 'needs_audit') {
    auditStatus = item.unitPrice > 0 ? 'priced' : 'estimated';
  }

  return {
    ...item,
    canonicalKey: refMatch?.key ?? item.canonicalKey,
    nameAr,
    nameEn,
    unit,
    zones,
    quantity,
    sourceBoxes,
    possibleDuplicate,
    auditStatus,
  };
}

/**
 * Merges newly extracted PDF items cumulatively into existing BOQ items
 * while strictly preventing automatic summing of cross-sheet duplicates,
 * prioritizing explicit schedules over plan dimensions, keeping catalog
 * descriptions/units/SNs verbatim, exempting lump-sum items from duplicate
 * alerts, and synchronizing 3-zone breakdowns & Live Dimension Link boxes.
 */
export function mergeExtractedBoqItems(
  existing: BoqItem[],
  incoming: ExtractedPdfItemPayload[],
  fileName: string,
  fallbackDiscipline: EngineeringDiscipline
): { merged: BoqItem[]; addedCount: number; conflictsDetected: number } {
  const next = existing.map((item) => {
    const normalized = normalizeBoqItemFields(item);
    return {
      ...normalized,
      zones: { ...normalized.zones },
      sourceBoxes: [...normalized.sourceBoxes],
      conflicts: [...normalized.conflicts],
    };
  });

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
    const refMatch = matchReferenceCatalogItem(
      raw.nameEn,
      raw.nameAr,
      initialCategoryId
    );
    const categoryId = refMatch?.categoryId ?? initialCategoryId;
    const subCategory: FinishingSubSectionId | undefined =
      categoryId === '07'
        ? raw.subCategory === '7.1' ||
          raw.subCategory === '7.2' ||
          raw.subCategory === '7.3'
          ? raw.subCategory
          : refMatch?.subCategory
        : undefined;

    const canonicalKey =
      refMatch?.key ??
      normalizeCanonicalKey(
        raw.canonicalKey,
        raw.nameAr,
        raw.nameEn,
        categoryId
      );
    const lockedNameAr =
      refMatch?.nameAr ?? (raw.nameAr.trim() || raw.nameEn.trim());
    const lockedNameEn =
      refMatch?.nameEn ?? (raw.nameEn.trim() || raw.nameAr.trim());

    const pageNumber = Math.max(1, Math.round(Number(raw.pageNumber) || 1));
    const normalizedUnit = refMatch?.unit ?? normalizeApprovedUnit(raw.unit);
    const isLumpSumUnit =
      normalizedUnit === 'LS' || normalizedUnit === 'Item';
    const missingDimensionNote = isLumpSumUnit
      ? undefined
      : raw.missingDimensionNote?.trim() || undefined;
    const dimensionFormula = raw.dimensionFormula?.trim() || undefined;
    const rawQuantity = Math.max(0, Number(raw.quantity) || 0);
    const quantitySource = normalizeQuantitySource(
      raw.quantitySource,
      rawQuantity,
      normalizedUnit,
      dimensionFormula,
      missingDimensionNote
    );
    const initialQty = isLumpSumUnit
      ? rawQuantity > 0
        ? rawQuantity
        : 1
      : quantitySource === 'غير مكتمل'
        ? 0
        : rawQuantity;

    const zones = computeDefaultZones({
      quantity: initialQty,
      unit: normalizedUnit,
      nameEn: lockedNameEn,
      nameAr: lockedNameAr,
      canonicalKey,
      rawZones: raw.zones,
    });
    const quantity = roundZoneQty(
      zones.mainBuilding + zones.annexes + zones.boundaryWall
    );
    const incomingBoxes = normalizeSourceBoxes(
      raw.sourceBoxes,
      fileName,
      pageNumber
    );
    const isLsExempt = isLumpSumDuplicateExempt(normalizedUnit, quantity);

    const incomingCodeNorm = (raw.code || '').trim().toLowerCase();
    const incomingArNorm = normalizeComparableText(lockedNameAr);
    const incomingEnNorm = normalizeComparableText(lockedNameEn);

    // Match by canonicalKey (or shared equivalents), explicit matching item code, or normalized Arabic/English description
    const matchIndex = next.findIndex((item) => {
      if (
        item.isSectionPlaceholder ||
        item.canonicalKey.startsWith('placeholder_section_')
      ) {
        return false;
      }
      if (item.canonicalKey === canonicalKey) return true;
      const existingRef = resolveCatalogEntryForItem(item);
      if (refMatch && existingRef && refMatch.key === existingRef.key) {
        return true;
      }
      const itemCodeNorm = item.code.trim().toLowerCase();
      if (
        incomingCodeNorm.length >= 2 &&
        itemCodeNorm.length >= 2 &&
        incomingCodeNorm === itemCodeNorm &&
        item.categoryId === categoryId
      ) {
        return true;
      }
      if (
        incomingArNorm.length >= 4 &&
        normalizeComparableText(item.nameAr) === incomingArNorm
      ) {
        return true;
      }
      if (
        incomingEnNorm.length >= 4 &&
        normalizeComparableText(item.nameEn) === incomingEnNorm
      ) {
        return true;
      }
      return false;
    });

    if (matchIndex !== -1) {
      const target = next[matchIndex];
      target.sourceBoxes = mergeSourceBoxes(target.sourceBoxes, incomingBoxes);

      const alreadyRecorded =
        (target.sourceFile.fileName === fileName &&
          target.sourceFile.pageNumber === pageNumber) ||
        target.conflicts.some(
          (c) => c.fileName === fileName && c.pageNumber === pageNumber
        );

      if (!alreadyRecorded) {
        const incomingRank = sourcePriorityRank(quantitySource);
        const existingRank = sourcePriorityRank(target.quantitySource);
        const adoptedSchedulePriority =
          incomingRank > existingRank && quantity > 0;

        if (adoptedSchedulePriority) {
          target.zones = zones;
          target.quantity = quantity;
          target.quantitySource = quantitySource;
          target.dimensionFormula = dimensionFormula || target.dimensionFormula;
          target.missingDimensionNote = missingDimensionNote;
        }

        const targetLsExempt = isLumpSumDuplicateExempt(
          target.unit,
          target.quantity
        );
        const conflictNoteAr =
          raw.overlapNoteAr ||
          (adoptedSchedulePriority
            ? `احتمال تكرار - راجع المرجع: رُصد البند أيضاً في ${fileName} (ص ${pageNumber}) بمصدر «${quantitySource}» (${quantity} ${normalizedUnit}). تم اعتماد أولوية الجدول الصريح دون جمع تلقائي.`
            : `احتمال تكرار - راجع المرجع: ظهر البند أيضاً في ${fileName} (ص ${pageNumber}) بمصدر «${quantitySource}» وكمية ${quantity} ${normalizedUnit}. تم منع الجمع التلقائي.`);
        const conflictNoteEn =
          raw.overlapNoteEn ||
          (adoptedSchedulePriority
            ? `Possible duplicate - Review Reference: also found in ${fileName} (p.${pageNumber}) via "${quantitySource}" (${quantity} ${normalizedUnit}). Explicit schedule prioritized without summing.`
            : `Possible duplicate - Review Reference: also found in ${fileName} (p.${pageNumber}) via "${quantitySource}" with qty ${quantity} ${normalizedUnit}. Auto-summing prevented.`);

        target.conflicts.push({
          fileName,
          pageNumber,
          discipline,
          detectedQuantity: quantity,
          quantitySource,
          dimensionFormula,
          noteAr: conflictNoteAr,
          noteEn: conflictNoteEn,
        });

        // Exempt Lump-Sum items (unit LS or Item === 1) from duplicate alerts in table
        if (targetLsExempt || isLsExempt) {
          target.possibleDuplicate = false;
        } else {
          target.possibleDuplicate = true;
          if (target.responsibility !== 'by_owner') {
            target.auditStatus = 'needs_audit';
          }
          conflictsDetected++;
        }
      }
      continue;
    }

    let responsibility: PricingResponsibility =
      raw.responsibility === 'by_owner' || refMatch?.byOwner
        ? 'by_owner'
        : 'priced';
    let rawRate = Math.max(0, Number(raw.unitPrice) || 0);
    let psPcRate =
      raw.psPcRate !== undefined &&
      raw.psPcRate !== null &&
      Number.isFinite(Number(raw.psPcRate)) &&
      Number(raw.psPcRate) > 0
        ? Number(raw.psPcRate)
        : null;

    if (refMatch) {
      if (refMatch.psRate !== null) {
        psPcRate = refMatch.psRate;
      }
      if (refMatch.byOwner) {
        responsibility = 'by_owner';
        rawRate = 0;
      } else if (responsibility !== 'by_owner') {
        rawRate = refMatch.rate;
      }
    }

    let auditStatus: BoqAuditStatus;
    if (responsibility === 'by_owner') {
      auditStatus = 'by_owner';
    } else if (isLumpSumUnit) {
      auditStatus = refMatch || rawRate > 0 ? 'priced' : 'estimated';
    } else if (
      quantity === 0 ||
      quantitySource === 'غير مكتمل' ||
      Boolean(missingDimensionNote) ||
      raw.auditStatus === 'needs_audit'
    ) {
      auditStatus = 'needs_audit';
    } else if (raw.auditStatus === 'estimated') {
      auditStatus = 'estimated';
    } else if (refMatch) {
      auditStatus = 'priced';
    } else {
      auditStatus = raw.auditStatus || (rawRate > 0 ? 'priced' : 'needs_audit');
    }

    const finalFormula = isLumpSumUnit
      ? dimensionFormula && !dimensionFormula.includes('ينقص')
        ? dimensionFormula
        : `بند مقطوع قياسي (${quantity} ${normalizedUnit})`
      : dimensionFormula ||
        missingDimensionNote ||
        (quantitySource === 'غير مكتمل'
          ? 'ينقص تحديد بُعد أو عدد صريح في اللوحة'
          : `${quantity} ${normalizedUnit}`);

    const catalogSn = refMatch ? getCatalogSnForKey(refMatch.key) : undefined;

    next.push({
      id: `boq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      code: catalogSn || `${Number(categoryId)}.0`,
      canonicalKey,
      categoryId,
      subCategory,
      discipline,
      nameAr: lockedNameAr,
      nameEn: lockedNameEn,
      unit: normalizedUnit,
      quantity,
      zones,
      sourceBoxes: incomingBoxes,
      dimensionFormula: finalFormula,
      quantitySource,
      missingDimensionNote,
      possibleDuplicate: false,
      isSectionPlaceholder: false,
      psPcRate,
      unitPrice: responsibility === 'by_owner' ? 0 : rawRate,
      savedUnitPrice: rawRate,
      responsibility,
      auditStatus,
      sourceFile: {
        fileName,
        pageNumber,
      },
      conflicts: [],
    });
    addedCount++;
  }

  return {
    merged: ensureAll16SectionsPopulated(next),
    addedCount,
    conflictsDetected,
  };
}

/**
 * Re-orders all items cleanly across standard sections 01..16 (and 7.1/7.2/7.3)
 * in exact catalog order, preserves canonical catalog SNs verbatim (1.1, 4.2,
 * 4.3, 4.5, 4.6, 4.9, 5.1..5.4, 6.1..6.4, 7.1.x, 16.6..16.8), and assigns
 * collision-free ascending codes to any uncatalogued or placeholder rows.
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

  const knownCatIds = new Set(BOQ_CATEGORIES.map((c) => c.id));
  const extraCatItems = items.filter((it) => !knownCatIds.has(it.categoryId));
  if (extraCatItems.length > 0) {
    assignBucketCodes('16', extraCatItems);
  }

  return ordered;
}

/**
 * Ensures all 16 standard sections are represented in order whenever the BOQ
 * has extracted items: removes untouched placeholders once real items exist
 * in a section, inserts a clear qty=0 / needs_audit reminder row for empty
 * sections, and guarantees preserved catalog SNs & unique extra codes.
 */
export function ensureAll16SectionsPopulated(items: BoqItem[]): BoqItem[] {
  if (items.length === 0) return [];

  const normalizedItems = items.map((it) => normalizeBoqItemFields(it));

  const categoriesWithRealItems = new Set(
    normalizedItems
      .filter(
        (it) =>
          !it.isSectionPlaceholder &&
          !it.canonicalKey.startsWith('placeholder_section_')
      )
      .map((it) => it.categoryId)
  );

  // Drop stale untouched placeholder rows when real items are present in the same section
  const cleaned = normalizedItems.filter((it) => {
    const isPlaceholder =
      Boolean(it.isSectionPlaceholder) ||
      it.canonicalKey.startsWith('placeholder_section_');
    if (!isPlaceholder) return true;
    const isUntouched = it.quantity === 0 && it.auditStatus === 'needs_audit';
    if (categoriesWithRealItems.has(it.categoryId) && isUntouched) {
      return false;
    }
    return true;
  });

  const populatedCats = new Set(cleaned.map((it) => it.categoryId));

  for (const cat of BOQ_CATEGORIES) {
    if (!populatedCats.has(cat.id)) {
      cleaned.push({
        id: `placeholder_sec_${cat.id}`,
        code: `${Number(cat.id)}.1`,
        canonicalKey: `placeholder_section_${cat.id}`,
        categoryId: cat.id,
        subCategory: cat.id === '07' ? '7.1' : undefined,
        discipline: cat.defaultDiscipline,
        nameAr: `بند مراجعة: لم تُستخرج بنود لقسم (${cat.nameAr}) — يرجى التحقق من المخطط`,
        nameEn: `Review Required: No items extracted for ${cat.nameEn}`,
        unit: 'LS',
        quantity: 0,
        zones: { mainBuilding: 0, annexes: 0, boundaryWall: 0 },
        sourceBoxes: [],
        dimensionFormula:
          'لم تُستخرج كميات من اللوحات — يرجى مراجعة القسم وإدخال الكمية أو اعتماد 0',
        quantitySource: 'غير مكتمل',
        missingDimensionNote: 'قسم فارغ في المخرجات — يتطلب مراجعة المهندس',
        possibleDuplicate: false,
        isSectionPlaceholder: true,
        psPcRate: null,
        unitPrice: 0,
        savedUnitPrice: 0,
        responsibility: 'priced',
        auditStatus: 'needs_audit',
        sourceFile: {
          fileName: 'مراجعة الأقسام الـ 16',
          pageNumber: 1,
        },
        conflicts: [],
      });
    }
  }

  return regenerateBoqSerialCodes(cleaned);
}

/**
 * Infers building typology ('villa' | 'warehouse' | 'boundary_only') from
 * extracted BOQ items when set to 'auto'.
 */
export function inferProjectTypology(
  items: BoqItem[],
  aiHint?: ProjectTypology | null
): ProjectTypology {
  const active = items.filter((i) => i.quantity > 0);
  if (active.length === 0) return aiHint || 'villa';

  const combinedText = active
    .map((i) => `${i.nameAr} ${i.nameEn} ${i.canonicalKey}`)
    .join(' ')
    .toLowerCase();

  const hasWarehouseSignals =
    combinedText.includes('portal frame') ||
    combinedText.includes('truss') ||
    combinedText.includes('شبرة') ||
    combinedText.includes('مستودع') ||
    combinedText.includes('جمالون') ||
    combinedText.includes('warehouse') ||
    combinedText.includes('loading') ||
    combinedText.includes('هيكل معدني') ||
    combinedText.includes('steel structure');

  if (hasWarehouseSignals) return 'warehouse';

  const coreBuildingCats = new Set(['05', '06', '07', '09', '10', '15']);
  const hasCoreBuildingItems = active.some((i) =>
    coreBuildingCats.has(i.categoryId)
  );
  const hasBoundarySignals =
    combinedText.includes('سور') ||
    combinedText.includes('boundary') ||
    combinedText.includes('fence') ||
    combinedText.includes('شداد') ||
    combinedText.includes('بواب');

  if (!hasCoreBuildingItems && hasBoundarySignals) {
    return 'boundary_only';
  }

  return aiHint || 'villa';
}

