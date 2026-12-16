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

export interface QueuedPdfFile {
  id: string;
  fileName: string;
  sizeBytes: number;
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

export const BOQ_CATEGORIES: BoqCategoryMeta[] = [
  {
    id: '01',
    code: '01',
    nameAr: 'الأعمال التمهيدية وتجهيز الموقع',
    nameEn: 'Preliminaries & Site Preparation',
    defaultDiscipline: 'general',
  },
  {
    id: '02',
    code: '02',
    nameAr: 'أعمال الحفر والردم والأساسات الترابية',
    nameEn: 'Earthworks, Excavation & Backfilling',
    defaultDiscipline: 'structural',
  },
  {
    id: '03',
    code: '03',
    nameAr: 'أعمال الخرسانة العادية والمسلحة والحديد',
    nameEn: 'Plain & Reinforced Concrete & Steel',
    defaultDiscipline: 'structural',
  },
  {
    id: '04',
    code: '04',
    nameAr: 'أعمال المباني والطابوق والبلوك',
    nameEn: 'Masonry & Blockwork',
    defaultDiscipline: 'architectural',
  },
  {
    id: '05',
    code: '05',
    nameAr: 'أعمال العزل المائي والحراري',
    nameEn: 'Waterproofing & Thermal Insulation',
    defaultDiscipline: 'architectural',
  },
  {
    id: '06',
    code: '06',
    nameAr: 'أعمال اللياسة والبياض والأسقف الجبسية',
    nameEn: 'Plastering, Rendering & Gypsum Ceilings',
    defaultDiscipline: 'architectural',
  },
  {
    id: '07',
    code: '07',
    nameAr: 'أعمال الأرضيات والرخام والسيراميك',
    nameEn: 'Flooring, Marble & Ceramic Tiling',
    defaultDiscipline: 'architectural',
  },
  {
    id: '08',
    code: '08',
    nameAr: 'أعمال الأبواب والشبابيك والألمنيوم والزجاج',
    nameEn: 'Doors, Windows, Aluminum & Glazing',
    defaultDiscipline: 'architectural',
  },
  {
    id: '09',
    code: '09',
    nameAr: 'أعمال النجارة والمطابخ والخزائن الخشبية',
    nameEn: 'Joinery, Kitchens & Cabinetry',
    defaultDiscipline: 'architectural',
  },
  {
    id: '10',
    code: '10',
    nameAr: 'أعمال الدهانات والتشطيبات والواجهات',
    nameEn: 'Painting, Cladding & Final Finishes',
    defaultDiscipline: 'architectural',
  },
  {
    id: '11',
    code: '11',
    nameAr: 'الأعمال الصحية والتغذية والصرف والمناهيل',
    nameEn: 'Plumbing, Water Supply, Drainage & Manholes',
    defaultDiscipline: 'plumbing',
  },
  {
    id: '12',
    code: '12',
    nameAr: 'الأعمال الكهربائية والإنارة والتيار الخفيف',
    nameEn: 'Electrical, Lighting & Low Current',
    defaultDiscipline: 'electrical',
  },
  {
    id: '13',
    code: '13',
    nameAr: 'أعمال التكييف والتهوية الميكانيكية (HVAC)',
    nameEn: 'HVAC & Mechanical Ventilation',
    defaultDiscipline: 'hvac',
  },
  {
    id: '14',
    code: '14',
    nameAr: 'أعمال المصاعد والنقل الرأسي',
    nameEn: 'Elevators & Vertical Transportation',
    defaultDiscipline: 'general',
  },
  {
    id: '15',
    code: '15',
    nameAr: 'أعمال تنسيق الموقع والمسابح واللاندسكيب',
    nameEn: 'Hardscape, Swimming Pools & Landscaping',
    defaultDiscipline: 'external',
  },
  {
    id: '16',
    code: '16',
    nameAr: 'الأعمال الخارجية والسور وكواشف حصنتك (HASANTAK)',
    nameEn: 'External Works, Boundary Wall & HASANTAK Fire Alarm',
    defaultDiscipline: 'civil_defense',
  },
];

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

  const text = `${nameAr} ${nameEn}`.toLowerCase();
  if (
    text.includes('حصنتك') ||
    text.includes('hasantak') ||
    text.includes('السور') ||
    text.includes('boundary wall') ||
    text.includes('fence') ||
    text.includes('fire alarm') ||
    text.includes('دفاع مدني') ||
    discipline === 'civil_defense'
  ) {
    return '16';
  }
  if (discipline === 'hvac' || text.includes('تكييف') || text.includes('hvac')) {
    return '13';
  }
  if (
    discipline === 'electrical' ||
    text.includes('كهرب') ||
    text.includes('إنارة') ||
    text.includes('lighting')
  ) {
    return '12';
  }
  if (
    discipline === 'plumbing' ||
    text.includes('صحي') ||
    text.includes('منهول') ||
    text.includes('manhole') ||
    text.includes('صرف')
  ) {
    return '11';
  }
  if (discipline === 'structural' || text.includes('خرسانة') || text.includes('concrete')) {
    return '03';
  }
  if (discipline === 'external') {
    return '15';
  }
  return '04';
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
    const categoryId = resolveCategoryId(
      raw.categoryId,
      discipline,
      raw.nameAr,
      raw.nameEn
    );
    const canonicalKey = normalizeCanonicalKey(
      raw.canonicalKey,
      raw.nameAr,
      raw.nameEn,
      categoryId
    );
    const pageNumber = Math.max(1, Math.round(Number(raw.pageNumber) || 1));
    const quantity = Math.max(0, Number(raw.quantity) || 0);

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
          `تعارض رصد مشترك: ظهر البند أيضاً في ${fileName} (صفحة ${pageNumber}) بكمية ${quantity} ${raw.unit}. تم منع التكرار في الحساب.`;
        const conflictNoteEn =
          raw.overlapNoteEn ||
          `Shared item overlap: also detected in ${fileName} (Page ${pageNumber}) with qty ${quantity} ${raw.unit}. Duplicate prevented.`;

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

    const responsibility: PricingResponsibility =
      raw.responsibility === 'by_owner' ? 'by_owner' : 'priced';
    const rawRate = Math.max(0, Number(raw.unitPrice) || 0);
    const psPcRate =
      raw.psPcRate !== undefined &&
      raw.psPcRate !== null &&
      Number.isFinite(Number(raw.psPcRate)) &&
      Number(raw.psPcRate) > 0
        ? Number(raw.psPcRate)
        : null;

    const categoryItemsCount =
      next.filter((i) => i.categoryId === categoryId).length + 1;
    const code =
      raw.code && raw.code.trim().length > 0
        ? raw.code.trim()
        : `${categoryId}.${String(categoryItemsCount).padStart(2, '0')}`;

    const auditStatus: BoqAuditStatus =
      responsibility === 'by_owner'
        ? 'by_owner'
        : raw.auditStatus || (rawRate > 0 ? 'estimated' : 'needs_audit');

    next.push({
      id: `boq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      code,
      canonicalKey,
      categoryId,
      discipline,
      nameAr: raw.nameAr.trim(),
      nameEn: raw.nameEn.trim() || raw.nameAr.trim(),
      unit: raw.unit.trim() || 'LS',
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

  const coreBuildingCats = new Set(['04', '06', '07', '09', '13', '14']);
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

