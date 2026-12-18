/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BimViewport } from './components/BimViewport';
import { BoqPdfPanel, type CommitPagePayload } from './components/BoqPdfPanel';
import { BoqPrintSheet } from './components/BoqPrintSheet';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { ApplyPdfMeasurementPayload } from './components/LiveDimensionPreviewPanel';
import { TopHeader } from './components/TopHeader';
import {
  REFERENCE_BOQ_CATALOG,
  getCatalogSnForKey,
} from './data/referenceCatalog';
import {
  TRANSLATIONS,
  type Language,
  type ThemeMode,
  type WorkspaceMode,
} from './i18n/translations';
import {
  clearAllManualSourceBoxes,
  deleteManualSourceBoxForItem,
  hydrateManualBoxesIntoItems,
  saveManualSourceBoxForItem,
} from './services/manualBoxesStorage';
import {
  clearAllQueuedPdfBytes,
  deleteQueuedPdfBytes,
} from './services/pdfQueueStorage';
import { exportBoqToExcel, exportBoqToPdf } from './services/reportExport';
import {
  BOQ_CATEGORIES,
  ensureAll16SectionsPopulated,
  isLumpSumDuplicateExempt,
  mergeExtractedBoqItems,
  roundZoneQty,
  type BoqItem,
  type BoqSourceBox,
  type BoqZoneKey,
  type FailedPdfPage,
  type ProcessedPdfFile,
  type ProjectMetadata,
  type QueuedPdfFile,
} from './types/boq';

const STORAGE_THEME_KEY = 'almeezan_theme';
const STORAGE_LANG_KEY = 'almeezan_lang';
const STORAGE_DRAFT_KEY = 'almeezan_boq_draft_v1';

const EMPTY_PROJECT_METADATA: ProjectMetadata = {
  clientName: '',
  consultantName: '',
  projectDescription: '',
};

interface SavedDraftState {
  boqItems: BoqItem[];
  processedFiles: ProcessedPdfFile[];
  queuedFiles: QueuedPdfFile[];
  failedPages: FailedPdfPage[];
  projectMetadata: ProjectMetadata;
  lastSavedAt: number | null;
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'dark';
}

function readInitialLang(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // ignore storage access issues
  }
  return 'ar';
}

function readInitialDraft(): SavedDraftState {
  try {
    const raw = localStorage.getItem(STORAGE_DRAFT_KEY);
    if (!raw) {
      return {
        boqItems: [],
        processedFiles: [],
        queuedFiles: [],
        failedPages: [],
        projectMetadata: { ...EMPTY_PROJECT_METADATA },
        lastSavedAt: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<SavedDraftState>;
    const rawQueued = Array.isArray(parsed.queuedFiles)
      ? parsed.queuedFiles
      : [];
    const normalizedQueued: QueuedPdfFile[] = rawQueued.map((qf) => ({
      ...qf,
      status: qf.status === 'processing' ? 'paused' : qf.status || 'queued',
    }));

    const parsedMeta = parsed.projectMetadata;
    const projectMetadata: ProjectMetadata = {
      clientName:
        parsedMeta && typeof parsedMeta.clientName === 'string'
          ? parsedMeta.clientName
          : '',
      consultantName:
        parsedMeta && typeof parsedMeta.consultantName === 'string'
          ? parsedMeta.consultantName
          : '',
      projectDescription:
        parsedMeta && typeof parsedMeta.projectDescription === 'string'
          ? parsedMeta.projectDescription
          : '',
    };

    return {
      boqItems:
        Array.isArray(parsed.boqItems) && parsed.boqItems.length > 0
          ? hydrateManualBoxesIntoItems(
              ensureAll16SectionsPopulated(parsed.boqItems)
            )
          : [],
      processedFiles: Array.isArray(parsed.processedFiles)
        ? parsed.processedFiles
        : [],
      queuedFiles: normalizedQueued,
      failedPages: Array.isArray(parsed.failedPages) ? parsed.failedPages : [],
      projectMetadata,
      lastSavedAt:
        typeof parsed.lastSavedAt === 'number' ? parsed.lastSavedAt : null,
    };
  } catch {
    return {
      boqItems: [],
      processedFiles: [],
      queuedFiles: [],
      failedPages: [],
      projectMetadata: { ...EMPTY_PROJECT_METADATA },
      lastSavedAt: null,
    };
  }
}

function createDefaultExpandedMap(items: BoqItem[] = []): Record<string, boolean> {
  const initial: Record<string, boolean> = {};
  const populated = new Set(items.map((it) => it.categoryId));
  BOQ_CATEGORIES.forEach((c) => {
    initial[c.id] = populated.has(c.id);
  });
  return initial;
}

export default function App() {
  const initialDraft = useMemo(() => readInitialDraft(), []);

  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [lang, setLang] = useState<Language>(readInitialLang);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('boq');

  const [boqItems, setBoqItems] = useState<BoqItem[]>(initialDraft.boqItems);
  const [processedFiles, setProcessedFiles] = useState<ProcessedPdfFile[]>(
    initialDraft.processedFiles
  );
  const [queuedFiles, setQueuedFiles] = useState<QueuedPdfFile[]>(
    initialDraft.queuedFiles
  );
  const [failedPages, setFailedPages] = useState<FailedPdfPage[]>(
    initialDraft.failedPages
  );
  const [projectMetadata, setProjectMetadata] = useState<ProjectMetadata>(
    initialDraft.projectMetadata
  );
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(
    initialDraft.lastSavedAt
  );

  const [expandedCategories, setExpandedCategories] = useState<
    Record<string, boolean>
  >(() => createDefaultExpandedMap(initialDraft.boqItems));
  const [selectedBoqItemId, setSelectedBoqItemId] = useState<string | null>(null);
  const [focusRequestKey, setFocusRequestKey] = useState(0);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const boqItemsRef = useRef<BoqItem[]>(boqItems);
  boqItemsRef.current = boqItems;

  // Persist local draft automatically (BOQ items, project metadata, queue list, progress, failed pages)
  useEffect(() => {
    const hasMeta =
      projectMetadata.clientName.trim().length > 0 ||
      projectMetadata.consultantName.trim().length > 0 ||
      projectMetadata.projectDescription.trim().length > 0;
    if (
      boqItems.length === 0 &&
      processedFiles.length === 0 &&
      queuedFiles.length === 0 &&
      failedPages.length === 0 &&
      !hasMeta &&
      lastSavedAt === null
    ) {
      return;
    }
    const now = Date.now();
    const lightweightFailedPages: FailedPdfPage[] = failedPages.map(
      ({ singlePagePdfBytes: _bytes, payloadBase64: _b64, ...rest }) => rest
    );
    const payload: SavedDraftState = {
      boqItems,
      processedFiles,
      queuedFiles,
      failedPages: lightweightFailedPages,
      projectMetadata,
      lastSavedAt: now,
    };
    try {
      localStorage.setItem(STORAGE_DRAFT_KEY, JSON.stringify(payload));
      setLastSavedAt(now);
    } catch {
      // Fallback without failedPages if quota is tight
      try {
        localStorage.setItem(
          STORAGE_DRAFT_KEY,
          JSON.stringify({ ...payload, failedPages: [] })
        );
        setLastSavedAt(now);
      } catch {
        // ignore storage quota limits cleanly
      }
    }
  }, [boqItems, processedFiles, queuedFiles, failedPages, projectMetadata]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const handleCommitPageResult = useCallback((payload: CommitPagePayload) => {
    const currentItems = boqItemsRef.current;
    const { merged, addedCount, conflictsDetected } = mergeExtractedBoqItems(
      currentItems,
      payload.extractedItems,
      payload.fileName,
      payload.discipline
    );

    const hydratedMerged = hydrateManualBoxesIntoItems(merged);
    boqItemsRef.current = hydratedMerged;
    setBoqItems(hydratedMerged);

    const touchedCats = Array.from(
      new Set(
        merged
          .filter(
            (i) =>
              i.sourceFile.fileName === payload.fileName &&
              i.sourceFile.pageNumber === payload.pageNumber
          )
          .map((i) => i.categoryId)
      )
    );

    if (touchedCats.length > 0) {
      setExpandedCategories((prev) => {
        const next = { ...prev };
        touchedCats.forEach((cid) => {
          next[cid] = true;
        });
        return next;
      });
    }

    setProcessedFiles((prev) => {
      const idx = prev.findIndex((f) => f.id === payload.fileId);
      if (idx === -1) {
        const entry: ProcessedPdfFile = {
          id: payload.fileId,
          fileName: payload.fileName,
          sizeBytes: payload.sizeBytes,
          discipline: payload.discipline,
          extractedCount: addedCount,
          conflictsDetected,
          processedAt: Date.now(),
          totalPages: payload.totalPages,
          completedPages: 1,
        };
        return [entry, ...prev];
      }

      return prev.map((f, i) =>
        i === idx
          ? {
              ...f,
              extractedCount: f.extractedCount + addedCount,
              conflictsDetected: f.conflictsDetected + conflictsDetected,
              completedPages: Math.min(
                payload.totalPages,
                (f.completedPages ?? 0) + 1
              ),
              processedAt: Date.now(),
            }
          : f
      );
    });
  }, []);

  const handleRecordFailedPage = useCallback((page: FailedPdfPage) => {
    setFailedPages((prev) => {
      const existsIdx = prev.findIndex((p) => p.id === page.id);
      if (existsIdx !== -1) {
        return prev.map((p, idx) => (idx === existsIdx ? page : p));
      }
      return [...prev, page];
    });
  }, []);

  const handleRemoveFailedPage = useCallback((failedPageId: string) => {
    setFailedPages((prev) => prev.filter((p) => p.id !== failedPageId));
  }, []);

  const handleRemoveQueuedFile = useCallback((fileId: string) => {
    setQueuedFiles((prev) => prev.filter((f) => f.id !== fileId));
    void deleteQueuedPdfBytes(fileId);
  }, []);

  const handleUpdateQuantity = (itemId: string, quantity: number) => {
    const nextQty = roundZoneQty(quantity);
    setBoqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const currentZones = item.zones || {
          mainBuilding: item.quantity,
          annexes: 0,
          boundaryWall: 0,
        };
        const otherSum = roundZoneQty(
          currentZones.annexes + currentZones.boundaryWall
        );
        let nextZones = currentZones;
        if (otherSum === 0) {
          nextZones = { mainBuilding: nextQty, annexes: 0, boundaryWall: 0 };
        } else if (nextQty >= otherSum) {
          nextZones = {
            ...currentZones,
            mainBuilding: roundZoneQty(nextQty - otherSum),
          };
        } else {
          const curTotal = roundZoneQty(currentZones.mainBuilding + otherSum);
          const ratio = curTotal > 0 ? nextQty / curTotal : 0;
          const ann = roundZoneQty(currentZones.annexes * ratio);
          const bnd = roundZoneQty(currentZones.boundaryWall * ratio);
          const main = Math.max(0, roundZoneQty(nextQty - ann - bnd));
          nextZones = { mainBuilding: main, annexes: ann, boundaryWall: bnd };
        }
        return {
          ...item,
          quantity: nextQty,
          zones: nextZones,
        };
      })
    );
  };

  const handleUpdateZoneQuantity = (
    itemId: string,
    zone: BoqZoneKey,
    value: number
  ) => {
    const cleanVal = roundZoneQty(value);
    setBoqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextZones = {
          ...(item.zones || { mainBuilding: 0, annexes: 0, boundaryWall: 0 }),
          [zone]: cleanVal,
        };
        const nextQty = roundZoneQty(
          nextZones.mainBuilding + nextZones.annexes + nextZones.boundaryWall
        );
        const lsExempt = isLumpSumDuplicateExempt(item.unit, nextQty);
        const isDuplicate = !lsExempt && Boolean(item.possibleDuplicate);
        return {
          ...item,
          zones: nextZones,
          quantity: nextQty,
          possibleDuplicate: isDuplicate,
          auditStatus:
            item.responsibility === 'by_owner'
              ? 'by_owner'
              : nextQty > 0 &&
                  item.auditStatus === 'needs_audit' &&
                  !isDuplicate
                ? item.unitPrice > 0
                  ? 'priced'
                  : 'estimated'
                : item.auditStatus,
        };
      })
    );
  };

  const handleAddManualSourceBox = (itemId: string, box: BoqSourceBox) => {
    const target = boqItemsRef.current.find((i) => i.id === itemId);
    if (target) {
      saveManualSourceBoxForItem(target, box);
    }
    setBoqItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, sourceBoxes: [...item.sourceBoxes, box] }
          : item
      )
    );
  };

  const handleDeleteSourceBox = (itemId: string, boxId: string) => {
    const target = boqItemsRef.current.find((i) => i.id === itemId);
    if (target) {
      deleteManualSourceBoxForItem(target, boxId);
    }
    setBoqItems((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? {
              ...item,
              sourceBoxes: item.sourceBoxes.filter((b) => b.id !== boxId),
            }
          : item
      )
    );
  };

  const handleApplyPdfMeasurement = useCallback(
    (payload: ApplyPdfMeasurementPayload) => {
      const {
        catalogKey,
        existingItemId,
        zone,
        deltaQuantity,
        formulaSegment,
        sourceBox,
      } = payload;
      const cleanDelta = roundZoneQty(deltaQuantity);
      if (cleanDelta <= 0) return undefined;

      const currentItems = boqItemsRef.current;
      const existingTarget = currentItems.find(
        (it) =>
          !it.isSectionPlaceholder &&
          !it.canonicalKey.startsWith('placeholder_section_') &&
          ((existingItemId && it.id === existingItemId) ||
            it.canonicalKey === catalogKey)
      );

      if (existingTarget) {
        saveManualSourceBoxForItem(existingTarget, sourceBox);
        const updatedList = currentItems.map((item) => {
          if (item.id !== existingTarget.id) return item;
          const prevZones = item.zones || {
            mainBuilding: item.quantity,
            annexes: 0,
            boundaryWall: 0,
          };
          const nextZones = {
            ...prevZones,
            [zone]: roundZoneQty((prevZones[zone] || 0) + cleanDelta),
          };
          const nextQty = roundZoneQty(
            nextZones.mainBuilding +
              nextZones.annexes +
              nextZones.boundaryWall
          );
          const hasUsefulFormula =
            Boolean(item.dimensionFormula) &&
            item.quantity > 0 &&
            item.quantitySource !== 'غير مكتمل' &&
            !item.dimensionFormula?.includes('ينقص');
          const nextFormula = hasUsefulFormula
            ? `${item.dimensionFormula} + ${formulaSegment}`
            : formulaSegment;
          const nextSourceBoxes = [
            ...item.sourceBoxes,
            { ...sourceBox, isManual: true },
          ];

          return {
            ...item,
            zones: nextZones,
            quantity: nextQty,
            dimensionFormula: nextFormula,
            quantitySource: 'بُعد مكتوب' as const,
            missingDimensionNote: undefined,
            pendingDepthPrompt: false,
            possibleDuplicate: false,
            governingPriority: 1 as const,
            zoneSources: {
              ...(item.zoneSources || {}),
              [zone]: {
                fileName: sourceBox.fileName,
                pageNumber: sourceBox.page,
                discipline: item.discipline,
                quantitySource: 'بُعد مكتوب' as const,
                governingPriority: 1 as const,
              },
            },
            auditStatus:
              item.responsibility === 'by_owner'
                ? ('by_owner' as const)
                : item.unitPrice > 0
                  ? ('priced' as const)
                  : ('estimated' as const),
            sourceBoxes: nextSourceBoxes,
          };
        });

        boqItemsRef.current = updatedList;
        setBoqItems(updatedList);
        setSelectedBoqItemId(existingTarget.id);
        setExpandedCategories((prev) => ({
          ...prev,
          [existingTarget.categoryId]: true,
        }));
        setFocusRequestKey((k) => k + 1);
        return {
          itemId: existingTarget.id,
          categoryId: existingTarget.categoryId,
        };
      }

      const ref = REFERENCE_BOQ_CATALOG.find((c) => c.key === catalogKey);
      if (!ref) return undefined;

      const newId = `boq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const zones = {
        mainBuilding: zone === 'mainBuilding' ? cleanDelta : 0,
        annexes: zone === 'annexes' ? cleanDelta : 0,
        boundaryWall: zone === 'boundaryWall' ? cleanDelta : 0,
      };
      const responsibility = ref.byOwner ? ('by_owner' as const) : ('priced' as const);
      const unitPrice = ref.byOwner ? 0 : ref.rate;

      const newItem: BoqItem = {
        id: newId,
        code: getCatalogSnForKey(ref.key) || `${Number(ref.categoryId)}.1`,
        canonicalKey: ref.key,
        categoryId: ref.categoryId,
        subCategory: ref.subCategory,
        discipline: 'architectural',
        nameAr: ref.nameAr,
        nameEn: ref.nameEn,
        unit: ref.unit,
        quantity: cleanDelta,
        zones,
        sourceBoxes: [{ ...sourceBox, isManual: true }],
        dimensionFormula: formulaSegment,
        quantitySource: 'بُعد مكتوب',
        possibleDuplicate: false,
        governingPriority: 1,
        zoneSources: {
          [zone]: {
            fileName: sourceBox.fileName,
            pageNumber: sourceBox.page,
            discipline: 'architectural',
            quantitySource: 'بُعد مكتوب',
            governingPriority: 1,
          },
        },
        isSectionPlaceholder: false,
        psPcRate: ref.psRate,
        unitPrice,
        savedUnitPrice: unitPrice,
        responsibility,
        auditStatus:
          responsibility === 'by_owner'
            ? 'by_owner'
            : unitPrice > 0
              ? 'priced'
              : 'estimated',
        sourceFile: {
          fileName: sourceBox.fileName,
          pageNumber: sourceBox.page,
        },
        conflicts: [],
      };

      saveManualSourceBoxForItem(newItem, sourceBox);
      const populated = hydrateManualBoxesIntoItems(
        ensureAll16SectionsPopulated([...currentItems, newItem])
      );
      boqItemsRef.current = populated;
      setBoqItems(populated);
      setSelectedBoqItemId(newId);
      setExpandedCategories((prev) => ({ ...prev, [ref.categoryId]: true }));
      setFocusRequestKey((k) => k + 1);
      return { itemId: newId, categoryId: ref.categoryId };
    },
    []
  );

  const handleApplyExcavationDepth = useCallback(
    (itemId: string, depthMeters: number, targetZone: BoqZoneKey = 'mainBuilding') => {
      if (!Number.isFinite(depthMeters) || depthMeters <= 0) return;
      const cleanDepth = Math.round(depthMeters * 1000) / 1000;
      setBoqItems((prev) =>
        prev.map((item) => {
          if (item.id !== itemId) return item;
          const area = item.extractedAreaSqm;
          if (!area || area <= 0) return item;
          const volume = roundZoneQty(area * cleanDepth);
          const nextZones = {
            mainBuilding: targetZone === 'mainBuilding' ? volume : 0,
            annexes: targetZone === 'annexes' ? volume : 0,
            boundaryWall: targetZone === 'boundaryWall' ? volume : 0,
          };
          return {
            ...item,
            quantity: volume,
            zones: nextZones,
            dimensionFormula: `${area.toFixed(2)} م2 × ${cleanDepth.toFixed(2)} م = ${volume.toFixed(2)} م3`,
            quantitySource: 'بُعد مكتوب',
            missingDimensionNote: undefined,
            pendingDepthPrompt: false,
            possibleDuplicate: false,
            governingPriority: 1,
            auditStatus:
              item.responsibility === 'by_owner'
                ? 'by_owner'
                : item.unitPrice > 0
                  ? 'priced'
                  : 'estimated',
          };
        })
      );
    },
    []
  );

  const handleUpdateUnitPrice = (itemId: string, unitPrice: number) => {
    setBoqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          unitPrice,
          savedUnitPrice: unitPrice,
          auditStatus:
            item.conflicts.length > 0 && item.auditStatus === 'needs_audit'
              ? 'needs_audit'
              : 'priced',
        };
      })
    );
  };

  const handleToggleResponsibility = (itemId: string) => {
    setBoqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextResp =
          item.responsibility === 'priced' ? 'by_owner' : 'priced';
        const restoredRate =
          nextResp === 'priced' ? item.savedUnitPrice : 0;
        return {
          ...item,
          responsibility: nextResp,
          unitPrice: restoredRate,
          auditStatus:
            nextResp === 'by_owner'
              ? 'by_owner'
              : item.conflicts.length > 0
                ? 'needs_audit'
                : restoredRate > 0
                  ? 'priced'
                  : 'needs_audit',
        };
      })
    );
  };

  const handleResolveAudit = (itemId: string) => {
    setBoqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          possibleDuplicate: false,
          auditStatus:
            item.responsibility === 'by_owner'
              ? 'by_owner'
              : item.unitPrice > 0
                ? 'priced'
                : 'estimated',
        };
      })
    );
  };

  const handleClearAll = () => {
    boqItemsRef.current = [];
    setBoqItems([]);
    setProcessedFiles([]);
    setQueuedFiles([]);
    setFailedPages([]);
    setProjectMetadata({ ...EMPTY_PROJECT_METADATA });
    setSelectedBoqItemId(null);
    setLastSavedAt(null);
    setExpandedCategories(createDefaultExpandedMap());
    void clearAllQueuedPdfBytes();
    clearAllManualSourceBoxes();
    try {
      localStorage.removeItem(STORAGE_DRAFT_KEY);
    } catch {
      // ignore
    }
  };

  const handleToggleCategory = (categoryId: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [categoryId]: !prev[categoryId],
    }));
  };

  const handleExpandAll = (expand: boolean) => {
    const next: Record<string, boolean> = {};
    BOQ_CATEGORIES.forEach((c) => {
      next[c.id] = expand;
    });
    setExpandedCategories(next);
  };

  const handleSelectFrom3D = (itemId: string | null, categoryId?: string) => {
    setSelectedBoqItemId(itemId);
    if (itemId && categoryId) {
      setExpandedCategories((prev) => ({ ...prev, [categoryId]: true }));
      setFocusRequestKey((k) => k + 1);
    }
  };

  const handleOpenInTable = (itemId: string, categoryId: string) => {
    setSelectedBoqItemId(itemId);
    setExpandedCategories((prev) => ({ ...prev, [categoryId]: true }));
    setFocusRequestKey((k) => k + 1);
    if (workspaceMode === 'bim') {
      setWorkspaceMode('split');
    }
  };

  const handleExportExcel = () => {
    if (boqItems.length === 0) return;
    void exportBoqToExcel(boqItems, lang, projectMetadata);
  };

  const handleExportPdf = async () => {
    if (boqItems.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportBoqToPdf(boqItems, projectMetadata, lang);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintBoq = () => {
    if (boqItems.length === 0) return;
    window.print();
  };

  const t = TRANSLATIONS[lang];

  return (
    <ErrorBoundary>
      <div className="print:hidden min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 transition-colors duration-200">
        <TopHeader
          t={t}
          lang={lang}
          theme={theme}
          workspaceMode={workspaceMode}
          hasItems={boqItems.length > 0}
          isExportingPdf={isExportingPdf}
          onChangeMode={setWorkspaceMode}
          onExportExcel={handleExportExcel}
          onExportPdf={() => void handleExportPdf()}
          onPrintBoq={handlePrintBoq}
          onToggleTheme={() =>
            setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
          }
          onToggleLang={() =>
            setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))
          }
        />

        <main className="flex-1 w-full max-w-[1600px] mx-auto p-4 sm:p-6 lg:p-8 flex flex-col">
          {workspaceMode === 'boq' && (
            <div className="flex-1">
              <BoqPdfPanel
                t={t}
                lang={lang}
                theme={theme}
                items={boqItems}
                processedFiles={processedFiles}
                queuedFiles={queuedFiles}
                failedPages={failedPages}
                lastSavedAt={lastSavedAt}
                expandedCategories={expandedCategories}
                selectedItemId={selectedBoqItemId}
                focusRequestKey={focusRequestKey}
                projectMetadata={projectMetadata}
                onChangeProjectMetadata={setProjectMetadata}
                onToggleCategory={handleToggleCategory}
                onExpandAll={handleExpandAll}
                onSelectItem={(id) => setSelectedBoqItemId(id)}
                onChangeQueuedFiles={setQueuedFiles}
                onRemoveQueuedFile={handleRemoveQueuedFile}
                onCommitPageResult={handleCommitPageResult}
                onRecordFailedPage={handleRecordFailedPage}
                onRemoveFailedPage={handleRemoveFailedPage}
                onUpdateQuantity={handleUpdateQuantity}
                onUpdateZoneQuantity={handleUpdateZoneQuantity}
                onAddManualSourceBox={handleAddManualSourceBox}
                onDeleteSourceBox={handleDeleteSourceBox}
                onApplyPdfMeasurement={handleApplyPdfMeasurement}
                onApplyExcavationDepth={handleApplyExcavationDepth}
                onUpdateUnitPrice={handleUpdateUnitPrice}
                onToggleResponsibility={handleToggleResponsibility}
                onResolveAudit={handleResolveAudit}
                onClearAll={handleClearAll}
              />
            </div>
          )}

          {workspaceMode === 'bim' && (
            <div className="flex-1 min-h-[600px] flex flex-col">
              <BimViewport
                t={t}
                lang={lang}
                theme={theme}
                items={boqItems}
                selectedItemId={selectedBoqItemId}
                onSelectBoqItem={handleSelectFrom3D}
                onOpenBoqItem={handleOpenInTable}
              />
            </div>
          )}

          {workspaceMode === 'split' && (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 flex flex-col">
                <BoqPdfPanel
                  t={t}
                  lang={lang}
                  theme={theme}
                  compact
                  items={boqItems}
                  processedFiles={processedFiles}
                  queuedFiles={queuedFiles}
                  failedPages={failedPages}
                  lastSavedAt={lastSavedAt}
                  expandedCategories={expandedCategories}
                  selectedItemId={selectedBoqItemId}
                  focusRequestKey={focusRequestKey}
                  projectMetadata={projectMetadata}
                  onChangeProjectMetadata={setProjectMetadata}
                  onToggleCategory={handleToggleCategory}
                  onExpandAll={handleExpandAll}
                  onSelectItem={(id) => setSelectedBoqItemId(id)}
                  onChangeQueuedFiles={setQueuedFiles}
                  onRemoveQueuedFile={handleRemoveQueuedFile}
                  onCommitPageResult={handleCommitPageResult}
                  onRecordFailedPage={handleRecordFailedPage}
                  onRemoveFailedPage={handleRemoveFailedPage}
                  onUpdateQuantity={handleUpdateQuantity}
                  onUpdateZoneQuantity={handleUpdateZoneQuantity}
                  onAddManualSourceBox={handleAddManualSourceBox}
                  onDeleteSourceBox={handleDeleteSourceBox}
                  onApplyPdfMeasurement={handleApplyPdfMeasurement}
                  onApplyExcavationDepth={handleApplyExcavationDepth}
                  onUpdateUnitPrice={handleUpdateUnitPrice}
                  onToggleResponsibility={handleToggleResponsibility}
                  onResolveAudit={handleResolveAudit}
                  onClearAll={handleClearAll}
                />
              </div>
              <div className="lg:col-span-6 min-h-[560px] flex flex-col">
                <BimViewport
                  t={t}
                  lang={lang}
                  theme={theme}
                  items={boqItems}
                  selectedItemId={selectedBoqItemId}
                  onSelectBoqItem={handleSelectFrom3D}
                  onOpenBoqItem={handleOpenInTable}
                />
              </div>
            </div>
          )}
        </main>
      </div>

      <BoqPrintSheet
        items={boqItems}
        lang={lang}
        projectMetadata={projectMetadata}
      />
    </ErrorBoundary>
  );
}
