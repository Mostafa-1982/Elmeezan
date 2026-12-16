import {
  FINISHING_SUBSECTIONS,
  STANDARD_BOQ_CATEGORIES,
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

/**
 * Merges newly extracted PDF items cumulatively into existing BOQ items
 * while deduplicating shared cross-sheet elements and surfacing file+page conflict alerts.
 */
export function mergeExtractedBoqItems(
  existing: BoqItem[],
  incoming: ExtractedPdfItemPayload[],
  fileName: string,
  fallbackDiscipline: EngineeringDiscipline
): { merged: BoqItem[]; addedCount: number; conflictsDetected: number } {
  const next = existing.map((item) => ({
    ...item,
    conflicts: [...item.conflicts],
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

    const canonicalKey = normalizeCanonicalKey(
      raw.canonicalKey || refMatch?.key,
      raw.nameAr,
      raw.nameEn,
      categoryId
    );
    const pageNumber = Math.max(1, Math.round(Number(raw.pageNumber) || 1));
    const quantity = Math.max(0, Number(raw.quantity) || 0);
    const normalizedUnit = refMatch?.unit ?? normalizeApprovedUnit(raw.unit);

    // Check if an existing item matches this canonicalKey or highly similar name in same category
    const matchIndex = next.findIndex(
      (item) =>
        item.canonicalKey === canonicalKey ||
        (item.categoryId === categoryId &&
          item.nameAr.trim() === raw.nameAr.trim())
    );

    if (matchIndex !== -1) {
      const target = next[matchIndex];
      const alreadyRecorded =
        (target.sourceFile.fileName === fileName &&
          target.sourceFile.pageNumber === pageNumber) ||
        target.conflicts.some(
          (c) => c.fileName === fileName && c.pageNumber === pageNumber
        );

      if (!alreadyRecorded) {
        const conflictNoteAr =
          raw.overlapNoteAr ||
          `تعارض رصد مشترك: ظهر البند أيضاً في ${fileName} (صفحة ${pageNumber}) بكمية ${quantity} ${normalizedUnit}. تم منع التكرار في الحساب.`;
        const conflictNoteEn =
          raw.overlapNoteEn ||
          `Shared item overlap: also detected in ${fileName} (Page ${pageNumber}) with qty ${quantity} ${normalizedUnit}. Duplicate prevented.`;

        target.conflicts.push({
          fileName,
          pageNumber,
          discipline,
          detectedQuantity: quantity,
          noteAr: conflictNoteAr,
          noteEn: conflictNoteEn,
        });
        target.auditStatus = 'needs_audit';
        conflictsDetected++;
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

    const categoryItemsCount =
      next.filter((i) => i.categoryId === categoryId).length + 1;
    const code =
      raw.code && raw.code.trim().length > 0
        ? raw.code.trim()
        : `${subCategory ?? categoryId}.${String(categoryItemsCount).padStart(2, '0')}`;

    let auditStatus: BoqAuditStatus;
    if (responsibility === 'by_owner') {
      auditStatus = 'by_owner';
    } else if (quantity === 0 || raw.auditStatus === 'needs_audit') {
      auditStatus = 'needs_audit';
    } else if (raw.auditStatus === 'estimated') {
      auditStatus = 'estimated';
    } else if (refMatch) {
      auditStatus = 'priced';
    } else {
      auditStatus = raw.auditStatus || (rawRate > 0 ? 'estimated' : 'needs_audit');
    }

    next.push({
      id: `boq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      code,
      canonicalKey,
      categoryId,
      subCategory,
      discipline,
      nameAr: raw.nameAr.trim() || refMatch?.nameAr || raw.nameEn.trim(),
      nameEn: raw.nameEn.trim() || refMatch?.nameEn || raw.nameAr.trim(),
      unit: normalizedUnit,
      quantity,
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

  return { merged: next, addedCount, conflictsDetected };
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

