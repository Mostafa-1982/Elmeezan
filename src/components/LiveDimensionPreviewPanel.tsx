import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  AlertTriangle,
  Box,
  Check,
  Crosshair,
  FileText,
  Hexagon,
  Loader2,
  Magnet,
  MapPin,
  MousePointer,
  Pencil,
  Plus,
  Ruler,
  Scissors,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  REFERENCE_BOQ_CATALOG,
  STANDARD_BOQ_CATEGORIES,
  getCatalogSnForKey,
} from '../data/referenceCatalog';
import type { Language, ThemeMode, TranslationBundle } from '../i18n/translations';
import { loadQueuedPdfBytes } from '../services/pdfQueueStorage';
import {
  addDetailScaleForPage,
  deleteDetailScaleForPage,
  getPageScaleProfile,
  resolveActiveScaleEntry,
  saveMainScaleForPage,
  setActiveScaleIdForPage,
  type PageScaleProfile,
} from '../services/pdfScaleStorage';
import {
  computeBoundingBoxFromPoints,
  computePageWidthMetersFromCalibration,
  computePolygonAreaSqMeters,
  computePolylineLengthMeters,
  extractVectorGeometryFromPage,
  findNearestSnapTarget,
  type PageVectorGeometry,
  type SnapResult,
} from '../services/pdfVectorGeometry';
import {
  isLumpSumDuplicateExempt,
  roundZoneQty,
  type BoqItem,
  type BoqSourceBox,
  type BoqZoneKey,
  type QueuedPdfFile,
} from '../types/boq';
import { BimViewport } from './BimViewport';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PreviewMode = 'pdf' | 'bim';
export type PreviewZoneFilter = 'all' | BoqZoneKey;
export type MeasureToolMode =
  | 'select'
  | 'draw_box'
  | 'calibrate'
  | 'polyline'
  | 'polygon'
  | 'opening'
  | 'count';

export const ZONE_COLORS: Record<BoqZoneKey, string> = {
  mainBuilding: '#22D3EE',
  annexes: '#F59E0B',
  boundaryWall: '#10B981',
};

export interface ApplyPdfMeasurementPayload {
  catalogKey: string;
  existingItemId?: string;
  zone: BoqZoneKey;
  deltaQuantity: number;
  formulaSegment: string;
  sourceBox: BoqSourceBox;
}

interface LiveDimensionPreviewPanelProps {
  t: TranslationBundle;
  lang: Language;
  theme: ThemeMode;
  items: BoqItem[];
  selectedItem: BoqItem | null;
  initialFileName?: string;
  activeZone: PreviewZoneFilter;
  previewMode: PreviewMode;
  queuedFiles: QueuedPdfFile[];
  getPdfBytesByFileName: (fileName: string) => Uint8Array | undefined;
  onChangeZone: (zone: PreviewZoneFilter) => void;
  onChangePreviewMode: (mode: PreviewMode) => void;
  onClose: () => void;
  onJumpToBoqItem: (itemId: string, categoryId: string) => void;
  onAddManualSourceBox: (itemId: string, box: BoqSourceBox) => void;
  onDeleteSourceBox: (itemId: string, boxId: string) => void;
  onResolveAudit: (itemId: string) => void;
  onAttachPdfForFileName: (targetFileName: string) => void;
  onApplyPdfMeasurement: (payload: ApplyPdfMeasurementPayload) => void;
  onApplyExcavationDepth?: (
    itemId: string,
    depthMeters: number,
    targetZone?: BoqZoneKey
  ) => void;
}

interface OverlayBoxEntry {
  ownerItem: BoqItem;
  sourceBox: BoqSourceBox;
  isSelectedItemBox: boolean;
  matchesZone: boolean;
}

function buildSvgPolygonWithHolesPath(
  outer: Array<[number, number]>,
  holes?: Array<Array<[number, number]>>
): string {
  const ringToPath = (ring: Array<[number, number]>) => {
    if (ring.length === 0) return '';
    const cmds = ring.map(
      ([x, y], idx) => `${idx === 0 ? 'M' : 'L'} ${x} ${y}`
    );
    return `${cmds.join(' ')} Z`;
  };
  const parts = [ringToPath(outer)];
  if (holes && holes.length > 0) {
    for (const hole of holes) {
      if (hole.length >= 3) {
        parts.push(ringToPath(hole));
      }
    }
  }
  return parts.filter(Boolean).join(' ');
}

export function LiveDimensionPreviewPanel({
  t,
  lang,
  theme,
  items,
  selectedItem,
  initialFileName = '',
  activeZone,
  previewMode,
  queuedFiles,
  getPdfBytesByFileName,
  onChangeZone,
  onChangePreviewMode,
  onClose,
  onJumpToBoqItem,
  onAddManualSourceBox,
  onDeleteSourceBox,
  onResolveAudit,
  onAttachPdfForFileName,
  onApplyPdfMeasurement,
  onApplyExcavationDepth,
}: LiveDimensionPreviewPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [activeFileName, setActiveFileName] = useState<string>(
    initialFileName ||
      selectedItem?.sourceFile.fileName ||
      queuedFiles[0]?.fileName ||
      ''
  );
  const [activePage, setActivePage] = useState<number>(
    selectedItem?.sourceFile.pageNumber || 1
  );
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [isLoadingBytes, setIsLoadingBytes] = useState(false);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [totalPagesInSheet, setTotalPagesInSheet] = useState<number>(1);
  const [canvasDims, setCanvasDims] = useState<{ w: number; h: number }>({
    w: 1000,
    h: 700,
  });

  // Vector geometry + Magnetic snap state
  const [vectorGeo, setVectorGeo] = useState<PageVectorGeometry>({
    isVector: false,
    snapPoints: [],
    segments: [],
  });
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number } | null>(
    null
  );
  const [activeSnap, setActiveSnap] = useState<SnapResult | null>(null);

  // Scale calibration profile per (fileName, page)
  const [scaleProfile, setScaleProfile] = useState<PageScaleProfile>(() =>
    getPageScaleProfile(activeFileName, activePage)
  );
  const [calibrateAsDetail, setCalibrateAsDetail] = useState(false);
  const [calibrationPoints, setCalibrationPoints] = useState<
    Array<[number, number]>
  >([]);
  const [knownMetersInput, setKnownMetersInput] = useState('5.00');
  const [detailLabelInput, setDetailLabelInput] = useState('');

  // Measurement tool state
  const [toolMode, setToolMode] = useState<MeasureToolMode>('select');
  const [draftPoints, setDraftPoints] = useState<Array<[number, number]>>([]);
  const [shapeClosed, setShapeClosed] = useState(false);
  const [draftCutouts, setDraftCutouts] = useState<
    Array<Array<[number, number]>>
  >([]);
  const [activeCutoutPoints, setActiveCutoutPoints] = useState<
    Array<[number, number]>
  >([]);
  const [factorInput, setFactorInput] = useState('');
  const [excavationDepthInput, setExcavationDepthInput] = useState('');

  // Target BOQ Catalog Item & Zone assignment state
  const [catalogSearch, setCatalogSearch] = useState('');
  const [targetCatalogKey, setTargetCatalogKey] = useState<string>(
    selectedItem?.canonicalKey || REFERENCE_BOQ_CATALOG[0]?.key || ''
  );
  const [assignZone, setAssignZone] = useState<BoqZoneKey>(
    activeZone === 'all' ? 'mainBuilding' : activeZone
  );

  // 3D BIM isolation flag
  const [bimIsolated, setBimIsolated] = useState(true);

  // Manual rectangle bounding-box drag state (for 'draw_box' tool)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
    null
  );
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(
    null
  );

  // Switch immediately whenever user clicks "Preview & Measure" on a specific queued file
  useEffect(() => {
    if (initialFileName) {
      setActiveFileName(initialFileName);
      setActivePage(1);
    }
  }, [initialFileName]);

  // Sync file & page when a new BOQ item or zone is selected
  useEffect(() => {
    setBimIsolated(true);

    if (!selectedItem) return;

    const matchingZoneBoxes =
      activeZone === 'all'
        ? selectedItem.sourceBoxes
        : selectedItem.sourceBoxes.filter((b) => b.zone === activeZone);

    if (matchingZoneBoxes.length > 0) {
      setActiveFileName(matchingZoneBoxes[0].fileName);
      setActivePage(matchingZoneBoxes[0].page);
      return;
    }

    const fallbackFile =
      selectedItem.sourceFile.fileName &&
      selectedItem.sourceFile.fileName !== 'مراجعة الأقسام الـ 16'
        ? selectedItem.sourceFile.fileName
        : initialFileName || queuedFiles[0]?.fileName || '';
    const fallbackPage =
      selectedItem.sourceFile.fileName !== 'مراجعة الأقسام الـ 16'
        ? selectedItem.sourceFile.pageNumber || 1
        : 1;

    if (fallbackFile) {
      setActiveFileName(fallbackFile);
      setActivePage(fallbackPage);
    }
  }, [selectedItem?.id, activeZone, initialFileName]);

  // Keep target catalog selection & assign zone aligned when switching item/zone
  useEffect(() => {
    if (selectedItem) {
      setExcavationDepthInput('');
      const catEntry = REFERENCE_BOQ_CATALOG.find(
        (c) => c.key === selectedItem.canonicalKey
      );
      if (catEntry) {
        setTargetCatalogKey(catEntry.key);
      } else {
        setTargetCatalogKey(`existing::${selectedItem.id}`);
      }
    }
  }, [selectedItem?.id]);

  useEffect(() => {
    if (activeZone !== 'all') {
      setAssignZone(activeZone);
    }
  }, [activeZone]);

  // Reload scale profile when sheet or page changes, and reset transient geometry drafts
  useEffect(() => {
    setScaleProfile(getPageScaleProfile(activeFileName, activePage));
    setCalibrationPoints([]);
    setDraftPoints([]);
    setShapeClosed(false);
    setDraftCutouts([]);
    setActiveCutoutPoints([]);
    setHoverPoint(null);
    setActiveSnap(null);
  }, [activeFileName, activePage]);

  // Load PDF bytes from in-memory map or IndexedDB whenever activeFileName changes
  useEffect(() => {
    let cancelled = false;
    setRenderError(null);

    if (!activeFileName || activeFileName === 'مراجعة الأقسام الـ 16') {
      setPdfBytes(null);
      return;
    }

    const memBytes = getPdfBytesByFileName(activeFileName);
    if (memBytes && memBytes.byteLength > 0) {
      setPdfBytes(memBytes);
      return;
    }

    const matchedQueue = queuedFiles.find((q) => q.fileName === activeFileName);
    if (!matchedQueue) {
      setPdfBytes(null);
      return;
    }

    setIsLoadingBytes(true);
    void loadQueuedPdfBytes(matchedQueue.id)
      .then((loaded) => {
        if (!cancelled) {
          setPdfBytes(loaded && loaded.byteLength > 0 ? loaded : null);
        }
      })
      .catch(() => {
        if (!cancelled) setPdfBytes(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingBytes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeFileName, queuedFiles, getPdfBytesByFileName]);

  // Render active PDF page onto canvas + extract vector geometry via pdfjs-dist
  useEffect(() => {
    if (previewMode !== 'pdf' || !pdfBytes || pdfBytes.byteLength === 0) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const runRender = async () => {
      setIsRenderingPage(true);
      setRenderError(null);
      try {
        loadingTask = pdfjsLib.getDocument({
          data: pdfBytes.slice(),
        });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        setTotalPagesInSheet(pdfDoc.numPages);
        const safePage = Math.max(1, Math.min(activePage, pdfDoc.numPages));
        if (safePage !== activePage) {
          setActivePage(safePage);
        }

        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const baseVp = page.getViewport({ scale: 1 });
        const targetWidth = 1150;
        const scale = Math.min(2.2, Math.max(1.1, targetWidth / baseVp.width));
        const viewport = page.getViewport({ scale });

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        setCanvasDims({ w: canvas.width, h: canvas.height });

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        await renderTask.promise;
        if (cancelled) return;

        // Extract vector paths & snap points from the page operator list
        const extractedGeo = await extractVectorGeometryFromPage(page, viewport);
        if (!cancelled) {
          setVectorGeo(extractedGeo);
        }
      } catch (err) {
        if (!cancelled) {
          const msg =
            err instanceof Error ? err.message : 'Unable to render PDF sheet.';
          if (!msg.toLowerCase().includes('cancel')) {
            setRenderError(msg);
          }
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    };

    void runRender();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel errors
      }
      try {
        void loadingTask?.destroy();
      } catch {
        // ignore destroy errors
      }
    };
  }, [pdfBytes, activePage, previewMode]);

  const activeScale = useMemo(
    () => resolveActiveScaleEntry(scaleProfile),
    [scaleProfile]
  );

  // All SVG boxes/measurements visible on active (fileName, page)
  const pageOverlayBoxes = useMemo<OverlayBoxEntry[]>(() => {
    const entries: OverlayBoxEntry[] = [];
    for (const item of items) {
      for (const box of item.sourceBoxes) {
        const sameFile =
          !activeFileName ||
          box.fileName === activeFileName ||
          box.fileName === '';
        if (!sameFile || box.page !== activePage) continue;
        const isSelectedItemBox = Boolean(
          selectedItem && item.id === selectedItem.id
        );
        const matchesZone =
          activeZone === 'all' ? true : box.zone === activeZone;
        entries.push({
          ownerItem: item,
          sourceBox: box,
          isSelectedItemBox,
          matchesZone,
        });
      }
    }
    return entries.sort(
      (a, b) => Number(a.isSelectedItemBox) - Number(b.isSelectedItemBox)
    );
  }, [items, activeFileName, activePage, selectedItem?.id, activeZone]);

  const selectedItemManualBoxes = useMemo(() => {
    if (!selectedItem) return [];
    return selectedItem.sourceBoxes.filter(
      (b) =>
        b.isManual &&
        (!activeFileName || b.fileName === activeFileName) &&
        b.page === activePage
    );
  }, [selectedItem?.sourceBoxes, activeFileName, activePage]);

  const detectedOccurrences = useMemo(() => {
    if (!selectedItem) return [];
    const list: Array<{
      fileName: string;
      pageNumber: number;
      isPrimary: boolean;
      detail: string;
    }> = [];
    if (
      selectedItem.sourceFile.fileName &&
      selectedItem.sourceFile.fileName !== 'مراجعة الأقسام الـ 16'
    ) {
      list.push({
        fileName: selectedItem.sourceFile.fileName,
        pageNumber: selectedItem.sourceFile.pageNumber,
        isPrimary: true,
        detail: `${selectedItem.quantity} ${selectedItem.unit}`,
      });
    }
    for (const c of selectedItem.conflicts) {
      list.push({
        fileName: c.fileName,
        pageNumber: c.pageNumber,
        isPrimary: false,
        detail: lang === 'ar' ? c.noteAr : c.noteEn,
      });
    }
    return list;
  }, [selectedItem, lang]);

  // Catalog + existing non-placeholder items list for Target BOQ Item dropdown
  const selectableCatalogOptions = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list: Array<{
      optionKey: string;
      catalogKey: string;
      existingItemId?: string;
      sn: string;
      categoryId: string;
      nameAr: string;
      nameEn: string;
      unit: string;
    }> = [];

    const catByKey = new Map<string, BoqItem>();
    for (const it of items) {
      if (
        it.isSectionPlaceholder ||
        it.canonicalKey.startsWith('placeholder_section_')
      ) {
        continue;
      }
      if (it.canonicalKey) {
        catByKey.set(it.canonicalKey, it);
      }
    }

    for (const ref of REFERENCE_BOQ_CATALOG) {
      const existing = catByKey.get(ref.key);
      list.push({
        optionKey: ref.key,
        catalogKey: ref.key,
        existingItemId: existing?.id,
        sn: getCatalogSnForKey(ref.key) || `${Number(ref.categoryId)}.1`,
        categoryId: ref.categoryId,
        nameAr: ref.nameAr,
        nameEn: ref.nameEn,
        unit: ref.unit,
      });
    }

    const refKeys = new Set(REFERENCE_BOQ_CATALOG.map((r) => r.key));
    for (const it of items) {
      if (
        it.isSectionPlaceholder ||
        it.canonicalKey.startsWith('placeholder_section_')
      ) {
        continue;
      }
      if (!refKeys.has(it.canonicalKey)) {
        list.push({
          optionKey: `existing::${it.id}`,
          catalogKey: it.canonicalKey,
          existingItemId: it.id,
          sn: it.code,
          categoryId: it.categoryId,
          nameAr: it.nameAr,
          nameEn: it.nameEn,
          unit: it.unit,
        });
      }
    }

    if (!q) return list;
    return list.filter(
      (opt) =>
        opt.sn.toLowerCase().includes(q) ||
        opt.nameAr.toLowerCase().includes(q) ||
        opt.nameEn.toLowerCase().includes(q) ||
        opt.unit.toLowerCase().includes(q)
    );
  }, [items, catalogSearch]);

  // Live geometric calculation for active draft
  const measurementStats = useMemo(() => {
    const pageWidthMeters = activeScale?.pageWidthMeters || 0;
    const parsedFactor = parseFloat(factorInput);
    const factor =
      Number.isFinite(parsedFactor) && parsedFactor > 0 ? parsedFactor : 0;

    if (toolMode === 'polyline') {
      const { totalMeters, segmentsMeters } = computePolylineLengthMeters(
        draftPoints,
        pageWidthMeters,
        canvasDims
      );
      const hasShape = draftPoints.length >= 2;
      const finalQty =
        factor > 0
          ? roundZoneQty(totalMeters * factor)
          : roundZoneQty(totalMeters);
      const unitLabel = factor > 0 ? 'm²' : 'L.M.';
      let formula = '';
      if (hasShape && pageWidthMeters > 0) {
        const segDesc =
          segmentsMeters.length > 1 && segmentsMeters.length <= 5
            ? `(${segmentsMeters.map((s) => s.toFixed(2)).join(' + ')}) = ${totalMeters.toFixed(2)}`
            : `${totalMeters.toFixed(2)}`;
        formula =
          factor > 0
            ? `طول ${segDesc} م × ${factor.toFixed(2)} م = ${finalQty.toFixed(2)} م²`
            : `قياس طول من المخطط: ${segDesc} م.ط`;
      }
      return {
        hasShape,
        needsCalibration: hasShape && pageWidthMeters <= 0,
        rawPrimary: totalMeters,
        grossArea: 0,
        openingsArea: 0,
        netArea: 0,
        factor,
        finalQty,
        unitLabel,
        formula,
      };
    }

    if (toolMode === 'polygon' || toolMode === 'opening') {
      const grossArea = computePolygonAreaSqMeters(
        draftPoints,
        pageWidthMeters,
        canvasDims
      );
      let openingsArea = 0;
      for (const hole of draftCutouts) {
        openingsArea += computePolygonAreaSqMeters(
          hole,
          pageWidthMeters,
          canvasDims
        );
      }
      if (activeCutoutPoints.length >= 3) {
        openingsArea += computePolygonAreaSqMeters(
          activeCutoutPoints,
          pageWidthMeters,
          canvasDims
        );
      }
      openingsArea = Math.round(openingsArea * 1000) / 1000;
      const netArea = Math.max(
        0,
        Math.round((grossArea - openingsArea) * 1000) / 1000
      );
      const hasShape = draftPoints.length >= 3;
      const finalQty =
        factor > 0 ? roundZoneQty(netArea * factor) : roundZoneQty(netArea);
      const unitLabel = factor > 0 ? 'm³' : 'm²';

      let formula = '';
      if (hasShape && pageWidthMeters > 0) {
        const areaPart =
          openingsArea > 0
            ? `صافي (${grossArea.toFixed(2)} - ${openingsArea.toFixed(2)} فتحات) = ${netArea.toFixed(2)} م²`
            : `مساحة ${netArea.toFixed(2)} م²`;
        formula =
          factor > 0
            ? `${areaPart} × ${factor.toFixed(2)} م = ${finalQty.toFixed(2)} م³`
            : `قياس مساحة من المخطط: ${areaPart}`;
      }
      return {
        hasShape,
        needsCalibration: hasShape && pageWidthMeters <= 0,
        rawPrimary: netArea,
        grossArea,
        openingsArea,
        netArea,
        factor,
        finalQty,
        unitLabel,
        formula,
      };
    }

    if (toolMode === 'count') {
      const count = draftPoints.length;
      const hasShape = count >= 1;
      const finalQty = count;
      const unitLabel = 'No.';
      const formula = hasShape ? `عدّ عناصر من المخطط: ${count} عدد` : '';
      return {
        hasShape,
        needsCalibration: false,
        rawPrimary: count,
        grossArea: 0,
        openingsArea: 0,
        netArea: 0,
        factor: 0,
        finalQty,
        unitLabel,
        formula,
      };
    }

    return {
      hasShape: false,
      needsCalibration: false,
      rawPrimary: 0,
      grossArea: 0,
      openingsArea: 0,
      netArea: 0,
      factor: 0,
      finalQty: 0,
      unitLabel: '',
      formula: '',
    };
  }, [
    toolMode,
    draftPoints,
    draftCutouts,
    activeCutoutPoints,
    activeScale,
    factorInput,
    canvasDims,
  ]);

  const toRawSvgCoords = (
    clientX: number,
    clientY: number
  ): { x: number; y: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(
      0,
      Math.min(1000, Math.round(((clientX - rect.left) / rect.width) * 10000) / 10)
    );
    const y = Math.max(
      0,
      Math.min(1000, Math.round(((clientY - rect.top) / rect.height) * 10000) / 10)
    );
    return { x, y };
  };

  const resolveSnappedCoords = (
    clientX: number,
    clientY: number
  ): { pt: { x: number; y: number }; snap: SnapResult | null } | null => {
    const raw = toRawSvgCoords(clientX, clientY);
    if (!raw) return null;
    if (vectorGeo.isVector && snapEnabled && toolMode !== 'draw_box') {
      const snap = findNearestSnapTarget(
        raw,
        vectorGeo.snapPoints,
        vectorGeo.segments,
        14
      );
      if (snap) {
        return { pt: { x: snap.x, y: snap.y }, snap };
      }
    }
    return { pt: raw, snap: null };
  };

  const resetCurrentDraft = () => {
    setDraftPoints([]);
    setShapeClosed(false);
    setDraftCutouts([]);
    setActiveCutoutPoints([]);
    setDragStart(null);
    setDragCurrent(null);
  };

  const switchToolMode = (nextMode: MeasureToolMode) => {
    if (nextMode === 'opening') {
      if (toolMode === 'polygon' && draftPoints.length >= 3) {
        setShapeClosed(true);
        setActiveCutoutPoints([]);
        setToolMode('opening');
      }
      return;
    }

    if (nextMode === 'calibrate') {
      setCalibrationPoints([]);
      setToolMode('calibrate');
      return;
    }

    resetCurrentDraft();
    setCalibrationPoints([]);
    setToolMode(nextMode);
  };

  const handleSvgPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !pdfBytes) return;

    if (toolMode === 'draw_box') {
      const raw = toRawSvgCoords(e.clientX, e.clientY);
      if (!raw) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragStart(raw);
      setDragCurrent(raw);
      return;
    }

    const resolved = resolveSnappedCoords(e.clientX, e.clientY);
    if (!resolved) return;
    const { pt } = resolved;

    if (toolMode === 'calibrate') {
      setCalibrationPoints((prev) => {
        if (prev.length >= 2) return [[pt.x, pt.y]];
        return [...prev, [pt.x, pt.y]];
      });
      return;
    }

    if (toolMode === 'polyline') {
      if (shapeClosed) {
        setDraftPoints([[pt.x, pt.y]]);
        setShapeClosed(false);
      } else {
        setDraftPoints((prev) => [...prev, [pt.x, pt.y]]);
      }
      return;
    }

    if (toolMode === 'polygon') {
      if (shapeClosed) {
        setDraftPoints([[pt.x, pt.y]]);
        setDraftCutouts([]);
        setActiveCutoutPoints([]);
        setShapeClosed(false);
      } else {
        setDraftPoints((prev) => [...prev, [pt.x, pt.y]]);
      }
      return;
    }

    if (toolMode === 'opening') {
      setActiveCutoutPoints((prev) => [...prev, [pt.x, pt.y]]);
      return;
    }

    if (toolMode === 'count') {
      setDraftPoints((prev) => [...prev, [pt.x, pt.y]]);
    }
  };

  const handleSvgPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!pdfBytes) return;

    if (toolMode === 'draw_box') {
      if (!dragStart) return;
      const raw = toRawSvgCoords(e.clientX, e.clientY);
      if (raw) setDragCurrent(raw);
      return;
    }

    if (toolMode === 'select') {
      if (hoverPoint) {
        setHoverPoint(null);
        setActiveSnap(null);
      }
      return;
    }

    const resolved = resolveSnappedCoords(e.clientX, e.clientY);
    if (!resolved) return;
    setHoverPoint(resolved.pt);
    setActiveSnap(resolved.snap);
  };

  const handleSvgPointerLeave = () => {
    setHoverPoint(null);
    setActiveSnap(null);
  };

  const handleSvgPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (toolMode !== 'draw_box' || !dragStart || !dragCurrent) {
      return;
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const ymin = Math.min(dragStart.y, dragCurrent.y);
    const ymax = Math.max(dragStart.y, dragCurrent.y);
    const xmin = Math.min(dragStart.x, dragCurrent.x);
    const xmax = Math.max(dragStart.x, dragCurrent.x);

    setDragStart(null);
    setDragCurrent(null);

    if (ymax - ymin < 12 || xmax - xmin < 12 || !selectedItem) {
      return;
    }

    const targetZone: BoqZoneKey =
      activeZone === 'all' ? 'mainBuilding' : activeZone;
    const zoneLabel = t.boq.zones[targetZone];
    const newBox: BoqSourceBox = {
      id: `manual_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      zone: targetZone,
      fileName:
        activeFileName || selectedItem.sourceFile.fileName || 'drawing.pdf',
      page: activePage,
      box: [ymin, xmin, ymax, xmax],
      label: `${selectedItem.code} (${zoneLabel})`,
      isManual: true,
      shapeType: 'box',
    };

    onAddManualSourceBox(selectedItem.id, newBox);
    setToolMode('select');
  };

  const handleSvgDoubleClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (toolMode === 'polyline' && draftPoints.length >= 2) {
      e.preventDefault();
      setShapeClosed(true);
    } else if (toolMode === 'polygon' && draftPoints.length >= 3) {
      e.preventDefault();
      setShapeClosed(true);
    } else if (toolMode === 'opening' && activeCutoutPoints.length >= 3) {
      e.preventDefault();
      setDraftCutouts((prev) => [...prev, activeCutoutPoints]);
      setActiveCutoutPoints([]);
      setToolMode('polygon');
    }
  };

  const handleUndoPoint = () => {
    if (toolMode === 'calibrate') {
      setCalibrationPoints((prev) => prev.slice(0, -1));
    } else if (toolMode === 'opening') {
      if (activeCutoutPoints.length > 0) {
        setActiveCutoutPoints((prev) => prev.slice(0, -1));
      } else if (draftCutouts.length > 0) {
        setDraftCutouts((prev) => prev.slice(0, -1));
      }
    } else {
      setDraftPoints((prev) => prev.slice(0, -1));
      setShapeClosed(false);
    }
  };

  const handleFinishShape = () => {
    if (toolMode === 'polyline' && draftPoints.length >= 2) {
      setShapeClosed(true);
    } else if (toolMode === 'polygon' && draftPoints.length >= 3) {
      setShapeClosed(true);
    } else if (toolMode === 'opening' && activeCutoutPoints.length >= 3) {
      setDraftCutouts((prev) => [...prev, activeCutoutPoints]);
      setActiveCutoutPoints([]);
      setToolMode('polygon');
    }
  };

  const handleConfirmCalibration = () => {
    if (calibrationPoints.length < 2) return;
    const knownMeters = parseFloat(knownMetersInput);
    if (!Number.isFinite(knownMeters) || knownMeters <= 0) return;

    const p1 = { x: calibrationPoints[0][0], y: calibrationPoints[0][1] };
    const p2 = { x: calibrationPoints[1][0], y: calibrationPoints[1][1] };
    const pageWidthMeters = computePageWidthMetersFromCalibration(
      p1,
      p2,
      knownMeters,
      canvasDims
    );
    if (pageWidthMeters <= 0) return;

    const sheetFile = activeFileName || 'drawing.pdf';
    if (calibrateAsDetail) {
      const nextIndex = scaleProfile.detailScales.length + 1;
      const label =
        detailLabelInput.trim() ||
        `${t.boq.measure.detailDefaultPrefix} ${nextIndex}`;
      const updated = addDetailScaleForPage(sheetFile, activePage, {
        label,
        pageWidthMeters,
        knownMeters,
        calibrationLine: [calibrationPoints[0], calibrationPoints[1]],
      });
      setScaleProfile(updated);
    } else {
      const updated = saveMainScaleForPage(sheetFile, activePage, {
        label: t.boq.measure.mainScaleLabel,
        pageWidthMeters,
        knownMeters,
        calibrationLine: [calibrationPoints[0], calibrationPoints[1]],
      });
      setScaleProfile(updated);
    }

    setCalibrationPoints([]);
    setDetailLabelInput('');
    setCalibrateAsDetail(false);
    setToolMode('polyline');
  };

  const handleApplyToBoq = () => {
    if (!measurementStats.hasShape || measurementStats.finalQty <= 0) return;
    const chosenOpt =
      selectableCatalogOptions.find(
        (opt) => opt.optionKey === targetCatalogKey
      ) ||
      selectableCatalogOptions[0];
    if (!chosenOpt) return;

    const allCutouts =
      activeCutoutPoints.length >= 3
        ? [...draftCutouts, activeCutoutPoints]
        : draftCutouts;

    const shapeType: BoqSourceBox['shapeType'] =
      toolMode === 'polyline'
        ? 'polyline'
        : toolMode === 'polygon' || toolMode === 'opening'
          ? 'polygon'
          : 'points';

    const bbox = computeBoundingBoxFromPoints(draftPoints);
    const zoneLabel = t.boq.zones[assignZone];
    const sheetFile =
      activeFileName ||
      selectedItem?.sourceFile.fileName ||
      queuedFiles[0]?.fileName ||
      'drawing.pdf';

    const boxId = `measure_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const newBox: BoqSourceBox = {
      id: boxId,
      zone: assignZone,
      fileName: sheetFile,
      page: activePage,
      box: bbox,
      label: `${chosenOpt.sn} · ${measurementStats.finalQty} ${measurementStats.unitLabel} (${zoneLabel})`,
      isManual: true,
      shapeType,
      points: draftPoints,
      ...(shapeType === 'polygon' && allCutouts.length > 0
        ? { cutouts: allCutouts }
        : {}),
      measuredValue: measurementStats.finalQty,
      unitLabel: measurementStats.unitLabel,
      ...(measurementStats.factor > 0
        ? { factorMeters: measurementStats.factor }
        : {}),
    };

    onApplyPdfMeasurement({
      catalogKey: chosenOpt.catalogKey,
      existingItemId: chosenOpt.existingItemId,
      zone: assignZone,
      deltaQuantity: measurementStats.finalQty,
      formulaSegment: measurementStats.formula,
      sourceBox: newBox,
    });

    resetCurrentDraft();
  };

  const drawingZone: BoqZoneKey =
    activeZone === 'all' ? assignZone : activeZone;
  const isDuplicateAlert = selectedItem
    ? selectedItem.auditStatus === 'needs_audit' ||
      (!isLumpSumDuplicateExempt(selectedItem.unit, selectedItem.quantity) &&
        Boolean(selectedItem.possibleDuplicate))
    : false;

  const isMeasureCanvasActive = toolMode !== 'select';
  const showMeasureAssignmentBar =
    measurementStats.hasShape &&
    (toolMode === 'polyline' ||
      toolMode === 'polygon' ||
      toolMode === 'opening' ||
      toolMode === 'count');

  const effectiveCutoutsForPreview = useMemo(() => {
    if (activeCutoutPoints.length >= 3) {
      return [...draftCutouts, activeCutoutPoints];
    }
    return draftCutouts;
  }, [draftCutouts, activeCutoutPoints]);

  return (
    <aside
      aria-label={t.boq.liveLink.panelTitle}
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden flex flex-col h-full min-h-[540px]"
    >
      {/* Top Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#090D16]/90 flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-[#C59B4E]">
              {t.boq.liveLink.panelTitle}
            </span>
            {selectedItem && (
              <span
                dir="ltr"
                className="px-1.5 py-0.5 rounded bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8] font-mono text-[11px] font-bold"
              >
                {selectedItem.code}
              </span>
            )}
          </div>
          {selectedItem ? (
            <>
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {lang === 'ar' ? selectedItem.nameAr : selectedItem.nameEn}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {lang === 'ar' ? selectedItem.nameEn : selectedItem.nameAr}
              </p>
            </>
          ) : (
            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {activeFileName || t.boq.measure.toolbarTitle}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          title={t.boq.liveLink.closePanel}
          aria-label={t.boq.liveLink.closePanel}
          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Tabs + 3-Zone Color Filter */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2.5 bg-white dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Live Preview Mode"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#090D16]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={previewMode === 'pdf'}
              onClick={() => onChangePreviewMode('pdf')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                previewMode === 'pdf'
                  ? 'bg-[#C59B4E] text-[#090D16]'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{t.boq.liveLink.tabPdf}</span>
            </button>
            {items.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'bim'}
                onClick={() => onChangePreviewMode('bim')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  previewMode === 'bim'
                    ? 'bg-[#C59B4E] text-[#090D16]'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
                <span>{t.boq.liveLink.tabBim}</span>
              </button>
            )}
          </div>

          {selectedItem && (
            <div className="flex items-center gap-2 text-xs">
              <span
                dir="ltr"
                className="font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100"
              >
                {selectedItem.quantity} {selectedItem.unit}
              </span>
              {isDuplicateAlert && (
                <button
                  type="button"
                  onClick={() => onResolveAudit(selectedItem.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  <span>{t.boq.confirmAuditBtn}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* 3-Zone Selector Strip */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => onChangeZone('all')}
            className={`px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeZone === 'all'
                ? 'border-slate-800 dark:border-slate-200 bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
            }`}
          >
            {t.boq.zones.allZones}
          </button>

          {(
            ['mainBuilding', 'annexes', 'boundaryWall'] as BoqZoneKey[]
          ).map((zKey) => {
            const active = activeZone === zKey;
            const color = ZONE_COLORS[zKey];
            const val = selectedItem?.zones?.[zKey] ?? 0;
            return (
              <button
                key={zKey}
                type="button"
                onClick={() => onChangeZone(zKey)}
                style={
                  active
                    ? {
                        borderColor: color,
                        backgroundColor: `${color}22`,
                      }
                    : undefined
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span>{t.boq.zones[zKey]}</span>
                {selectedItem && (
                  <span dir="ltr" className="font-mono tabular-nums opacity-80">
                    ({val})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Preserved Excavation Area -> Depth Input Bar (Section 02 when depth missing on drawing) */}
        {selectedItem?.pendingDepthPrompt &&
          selectedItem.extractedAreaSqm &&
          selectedItem.extractedAreaSqm > 0 &&
          onApplyExcavationDepth && (
            <div className="rounded-lg border border-amber-500/45 bg-amber-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 text-amber-900 dark:text-amber-200 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `مساحة الحفر المستخرجة: ${selectedItem.extractedAreaSqm.toFixed(2)} م² × العمق`
                    : `Extracted Excavation Area: ${selectedItem.extractedAreaSqm.toFixed(2)} m² × Depth`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  dir="ltr"
                  value={excavationDepthInput}
                  onChange={(e) => setExcavationDepthInput(e.target.value)}
                  placeholder={lang === 'ar' ? 'العمق (م)' : 'Depth (m)'}
                  className="w-24 px-2 py-1 rounded border border-amber-500/50 bg-white dark:bg-[#090D16] font-mono tabular-nums text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B4E]"
                />
                {parseFloat(excavationDepthInput) > 0 && (
                  <span
                    dir="ltr"
                    className="font-mono tabular-nums font-bold text-[#C59B4E]"
                  >
                    = {(selectedItem.extractedAreaSqm * parseFloat(excavationDepthInput)).toFixed(2)} m³
                  </span>
                )}
                <button
                  type="button"
                  disabled={!(parseFloat(excavationDepthInput) > 0)}
                  onClick={() => {
                    const d = parseFloat(excavationDepthInput);
                    if (d > 0) {
                      onApplyExcavationDepth(
                        selectedItem.id,
                        d,
                        activeZone === 'all' ? 'mainBuilding' : activeZone
                      );
                      setExcavationDepthInput('');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] disabled:opacity-40 font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  <span>{lang === 'ar' ? 'احتساب م³' : 'Apply m³'}</span>
                </button>
              </div>
            </div>
          )}
      </div>

      {/* Main Preview Content */}
      {previewMode === 'bim' && selectedItem ? (
        <div className="flex-1 p-3 min-h-[380px] flex flex-col">
          <BimViewport
            t={t}
            lang={lang}
            theme={theme}
            items={items}
            selectedItemId={selectedItem.id}
            compact
            isolatedMode={bimIsolated}
            onClearIsolation={() => setBimIsolated(false)}
            onSelectBoqItem={(itemId, categoryId) => {
              if (itemId && categoryId) {
                onJumpToBoqItem(itemId, categoryId);
              }
            }}
            onOpenBoqItem={onJumpToBoqItem}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-y-auto p-3 space-y-2.5">
          {/* Queued Files Quick Switcher when multiple PDFs exist */}
          {queuedFiles.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <select
                value={activeFileName}
                onChange={(e) => {
                  setActiveFileName(e.target.value);
                  setActivePage(1);
                }}
                dir="ltr"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] font-mono text-[11px] text-slate-800 dark:text-slate-100"
              >
                {queuedFiles.map((qf) => (
                  <option key={qf.id} value={qf.fileName}>
                    {qf.fileName} ({qf.totalPages} p.)
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Geometric PDF Takeoff & Scale Calibration Toolbar */}
          {pdfBytes && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#090D16]/80 p-2.5 space-y-2">
              {/* Row 1: Mode Status + Scale Selector + Calibrate Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${
                      vectorGeo.isVector
                        ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    <Crosshair className="w-3 h-3 shrink-0" />
                    <span>
                      {vectorGeo.isVector
                        ? t.boq.measure.vectorBadge
                        : t.boq.measure.scannedBadge}
                    </span>
                  </span>

                  {vectorGeo.isVector && (
                    <button
                      type="button"
                      onClick={() => setSnapEnabled((s) => !s)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        snapEnabled
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      <Magnet className="w-3 h-3 shrink-0" />
                      <span>{t.boq.measure.snapOnToggle}</span>
                    </button>
                  )}
                </div>

                {/* Scale Calibration Trigger + Sub-Scale Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeScale && (
                    <span
                      dir="ltr"
                      className="px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono tabular-nums font-semibold"
                    >
                      {activeScale.label}: {activeScale.knownMeters}m
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setCalibrateAsDetail(false);
                      switchToolMode('calibrate');
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      toolMode === 'calibrate' && !calibrateAsDetail
                        ? 'border-[#C59B4E] bg-[#C59B4E] text-[#090D16]'
                        : !activeScale
                          ? 'border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#C59B4E]'
                    }`}
                  >
                    <Ruler className="w-3 h-3 shrink-0" />
                    <span>{t.boq.measure.calibrateBtn}</span>
                  </button>

                  {scaleProfile.mainScale && (
                    <button
                      type="button"
                      onClick={() => {
                        setCalibrateAsDetail(true);
                        switchToolMode('calibrate');
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        toolMode === 'calibrate' && calibrateAsDetail
                          ? 'border-[#C59B4E] bg-[#C59B4E] text-[#090D16]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#38BDF8]'
                      }`}
                    >
                      <Plus className="w-3 h-3 shrink-0" />
                      <span>{t.boq.measure.addDetailScaleBtn}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Detail Sub-Scales Switcher Strip (if detail scales exist) */}
              {scaleProfile.detailScales.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      setScaleProfile(
                        setActiveScaleIdForPage(activeFileName, activePage, 'main')
                      )
                    }
                    className={`px-2 py-0.5 rounded border font-semibold cursor-pointer ${
                      scaleProfile.activeScaleId === 'main'
                        ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.boq.measure.mainScaleLabel}
                  </button>
                  {scaleProfile.detailScales.map((ds) => {
                    const active = scaleProfile.activeScaleId === ds.id;
                    return (
                      <div
                        key={ds.id}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-semibold ${
                          active
                            ? 'border-[#C59B4E] bg-[#C59B4E]/15 text-slate-900 dark:text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setScaleProfile(
                              setActiveScaleIdForPage(
                                activeFileName,
                                activePage,
                                ds.id
                              )
                            )
                          }
                          className="cursor-pointer"
                        >
                          {ds.label} ({ds.knownMeters}m)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setScaleProfile(
                              deleteDetailScaleForPage(
                                activeFileName,
                                activePage,
                                ds.id
                              )
                            )
                          }
                          className="text-slate-400 hover:text-red-500 cursor-pointer"
                          aria-label="Delete detail scale"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Row 2: Segmented Measurement Tools */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => switchToolMode('select')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    toolMode === 'select'
                      ? 'border-slate-800 dark:border-slate-200 bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <MousePointer className="w-3 h-3 shrink-0" />
                  <span>{t.boq.measure.toolSelect}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchToolMode('polyline')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    toolMode === 'polyline'
                      ? 'border-[#38BDF8] bg-[#38BDF8] text-[#090D16]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#38BDF8]'
                  }`}
                >
                  <Ruler className="w-3 h-3 shrink-0" />
                  <span>{t.boq.measure.toolPolyline}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchToolMode('polygon')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    toolMode === 'polygon'
                      ? 'border-[#C59B4E] bg-[#C59B4E] text-[#090D16]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#C59B4E]'
                  }`}
                >
                  <Hexagon className="w-3 h-3 shrink-0" />
                  <span>{t.boq.measure.toolPolygon}</span>
                </button>

                {(toolMode === 'polygon' || toolMode === 'opening') &&
                  draftPoints.length >= 3 && (
                    <button
                      type="button"
                      onClick={() => switchToolMode('opening')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        toolMode === 'opening'
                          ? 'border-red-500 bg-red-600 text-white'
                          : 'border-red-400/60 bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/20'
                      }`}
                    >
                      <Scissors className="w-3 h-3 shrink-0" />
                      <span>{t.boq.measure.toolDeductOpening}</span>
                    </button>
                  )}

                <button
                  type="button"
                  onClick={() => switchToolMode('count')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    toolMode === 'count'
                      ? 'border-emerald-500 bg-emerald-500 text-[#090D16]'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                  }`}
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>{t.boq.measure.toolCount}</span>
                </button>

                {selectedItem && (
                  <button
                    type="button"
                    onClick={() =>
                      switchToolMode(
                        toolMode === 'draw_box' ? 'select' : 'draw_box'
                      )
                    }
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      toolMode === 'draw_box'
                        ? 'border-[#C59B4E] bg-[#C59B4E] text-[#090D16]'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#C59B4E]'
                    }`}
                  >
                    <Pencil className="w-3 h-3 shrink-0" />
                    <span>{t.boq.liveLink.toggleDrawBtn}</span>
                  </button>
                )}
              </div>

              {/* Row 3: Optional Height / Thickness / Depth Factor + Active Editing Buttons */}
              {(toolMode === 'polyline' ||
                toolMode === 'polygon' ||
                toolMode === 'opening' ||
                toolMode === 'count') && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                  {toolMode !== 'count' ? (
                    <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-medium">
                      <span>
                        {targetCatalogKey === '02_excavation'
                          ? lang === 'ar'
                            ? 'عمق الحفر (م)'
                            : 'Excavation Depth (m)'
                          : t.boq.measure.factorLabel}
                        :
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        dir="ltr"
                        value={factorInput}
                        onChange={(e) => setFactorInput(e.target.value)}
                        placeholder="0.00"
                        className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] font-mono tabular-nums text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#38BDF8]"
                      />
                    </label>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      {t.boq.measure.countHint}
                    </span>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(draftPoints.length > 0 || activeCutoutPoints.length > 0) && (
                      <button
                        type="button"
                        onClick={handleUndoPoint}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-amber-500 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Undo2 className="w-3 h-3" />
                        <span>{t.boq.measure.undoPointBtn}</span>
                      </button>
                    )}

                    {((toolMode === 'polyline' &&
                      draftPoints.length >= 2 &&
                      !shapeClosed) ||
                      (toolMode === 'polygon' &&
                        draftPoints.length >= 3 &&
                        !shapeClosed) ||
                      (toolMode === 'opening' &&
                        activeCutoutPoints.length >= 3)) && (
                      <button
                        type="button"
                        onClick={handleFinishShape}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>{t.boq.measure.finishShapeBtn}</span>
                      </button>
                    )}

                    {(draftPoints.length > 0 || draftCutouts.length > 0) && (
                      <button
                        type="button"
                        onClick={resetCurrentDraft}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-300 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-500/10 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{t.boq.measure.clearDraftMeasureBtn}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Contextual Instruction / Calibration Prompt Strip */}
              {toolMode === 'calibrate' && (
                <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-800 space-y-2 text-[11px]">
                  <p className="text-amber-700 dark:text-amber-300 font-semibold">
                    {t.boq.measure.uncalibratedHint} (
                    <span dir="ltr" className="font-mono tabular-nums">
                      {calibrationPoints.length}/2
                    </span>
                    )
                  </p>
                  {calibrationPoints.length === 2 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                        <span>{t.boq.measure.knownLengthLabel}:</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          dir="ltr"
                          value={knownMetersInput}
                          onChange={(e) => setKnownMetersInput(e.target.value)}
                          className="w-24 px-2 py-1 rounded border border-[#C59B4E] bg-white dark:bg-[#111827] font-mono tabular-nums text-xs"
                        />
                      </label>
                      {calibrateAsDetail && (
                        <input
                          type="text"
                          value={detailLabelInput}
                          onChange={(e) => setDetailLabelInput(e.target.value)}
                          placeholder={t.boq.measure.scaleLabelInput}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs"
                        />
                      )}
                      <button
                        type="button"
                        onClick={handleConfirmCalibration}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#C59B4E] text-[#090D16] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t.boq.measure.saveScaleBtn}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {toolMode === 'polyline' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.boq.measure.polylineHint}
                </p>
              )}
              {toolMode === 'polygon' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.boq.measure.polygonHint}
                </p>
              )}
              {toolMode === 'opening' && (
                <p className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                  {t.boq.measure.openingHint}
                </p>
              )}
            </div>
          )}

          {/* Manual Box Delete Controls + Hint when draw_box active */}
          {selectedItemManualBoxes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              {selectedItemManualBoxes.map((mb) => (
                <button
                  key={mb.id}
                  type="button"
                  onClick={() =>
                    mb.id &&
                    selectedItem &&
                    onDeleteSourceBox(selectedItem.id, mb.id)
                  }
                  title={t.boq.liveLink.clearManualBoxesBtn}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-red-300 dark:border-red-900/60 text-red-700 dark:text-red-300 hover:bg-red-500/10 font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span className="truncate max-w-[180px]">{mb.label}</span>
                </button>
              ))}
            </div>
          )}

          {toolMode === 'draw_box' && pdfBytes && (
            <div className="px-3 py-2 rounded-lg border border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[11px] text-slate-800 dark:text-slate-200 flex items-center justify-between gap-2">
              <span>{t.boq.liveLink.drawHint}</span>
              <span
                className="inline-flex items-center gap-1 font-semibold whitespace-nowrap"
                style={{ color: ZONE_COLORS[drawingZone] }}
              >
                <span
                  className="w-2 h-2 rounded-xs"
                  style={{ backgroundColor: ZONE_COLORS[drawingZone] }}
                />
                {t.boq.zones[drawingZone]}
              </span>
            </div>
          )}

          {/* Warning if user drew a length/area shape before calibrating scale */}
          {measurementStats.needsCalibration && (
            <div className="px-3 py-2 rounded-lg border border-amber-500/50 bg-amber-500/10 text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{t.boq.measure.noScaleYetWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCalibrateAsDetail(false);
                  switchToolMode('calibrate');
                }}
                className="px-2.5 py-1 rounded bg-[#C59B4E] text-[#090D16] font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.boq.measure.calibrateBtn}
              </button>
            </div>
          )}

          {/* PDF Canvas + Interactive SVG Measurement & Overlay Layer */}
          <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#090D16] overflow-hidden min-h-[260px] flex items-center justify-center">
            {isLoadingBytes ? (
              <div className="p-8 flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" />
                <span>{t.boq.liveLink.pageLoading}</span>
              </div>
            ) : !pdfBytes ? (
              <div className="p-6 text-center space-y-2.5 max-w-xs">
                <FileText className="w-7 h-7 text-[#C59B4E] mx-auto" />
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  {t.boq.liveLink.noPdfBufferedTitle}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.boq.liveLink.noPdfBufferedDesc}
                </p>
                {activeFileName && activeFileName !== 'مراجعة الأقسام الـ 16' && (
                  <button
                    type="button"
                    onClick={() => onAttachPdfForFileName(activeFileName)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] text-xs font-semibold cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.boq.liveLink.reattachForPreviewBtn}</span>
                  </button>
                )}
              </div>
            ) : renderError ? (
              <div className="p-6 text-center text-xs text-red-600 dark:text-red-400">
                {renderError}
              </div>
            ) : (
              <div
                className="relative w-full"
                style={{
                  aspectRatio: `${canvasDims.w} / ${canvasDims.h}`,
                }}
              >
                <canvas
                  ref={canvasRef}
                  className="block w-full h-full bg-white"
                />

                {isRenderingPage && (
                  <div className="absolute inset-0 bg-white/60 dark:bg-slate-950/60 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#C59B4E]" />
                  </div>
                )}

                {/* Synchronized Normalized 0..1000 SVG Layer */}
                <svg
                  ref={svgRef}
                  viewBox="0 0 1000 1000"
                  preserveAspectRatio="none"
                  onPointerDown={handleSvgPointerDown}
                  onPointerMove={handleSvgPointerMove}
                  onPointerLeave={handleSvgPointerLeave}
                  onPointerUp={handleSvgPointerUp}
                  onDoubleClick={handleSvgDoubleClick}
                  className={`absolute inset-0 w-full h-full select-none ${
                    isMeasureCanvasActive ? 'cursor-crosshair' : ''
                  }`}
                >
                  {/* Saved AI Bounding Boxes + Saved Manual Measurements */}
                  {pageOverlayBoxes.map((entry, idx) => {
                    const sb = entry.sourceBox;
                    const [ymin, xmin, ymax, xmax] = sb.box;
                    const color = ZONE_COLORS[sb.zone];
                    const isActive =
                      entry.isSelectedItemBox && entry.matchesZone;
                    const strokeW = isActive ? 4 : 2;
                    const fillOpacity = isActive ? 0.24 : 0.08;
                    const strokeOpacity = isActive ? 1 : 0.5;
                    const w = Math.max(4, xmax - xmin);
                    const h = Math.max(4, ymax - ymin);

                    return (
                      <g
                        key={sb.id || `${entry.ownerItem.id}_${idx}`}
                        onClick={(e) => {
                          if (isMeasureCanvasActive) return;
                          e.stopPropagation();
                          onJumpToBoqItem(
                            entry.ownerItem.id,
                            entry.ownerItem.categoryId
                          );
                        }}
                        className={isMeasureCanvasActive ? '' : 'cursor-pointer'}
                      >
                        <title>
                          {`${entry.ownerItem.code} · ${
                            lang === 'ar'
                              ? entry.ownerItem.nameAr
                              : entry.ownerItem.nameEn
                          } — ${sb.label}`}
                        </title>

                        {sb.shapeType === 'polyline' &&
                        sb.points &&
                        sb.points.length >= 2 ? (
                          <g>
                            <polyline
                              points={sb.points.map((p) => p.join(',')).join(' ')}
                              fill="none"
                              stroke={color}
                              strokeOpacity={strokeOpacity}
                              strokeWidth={isActive ? 5 : 3}
                              vectorEffect="non-scaling-stroke"
                            />
                            {sb.points.map(([px, py], pIdx) => (
                              <circle
                                key={pIdx}
                                cx={px}
                                cy={py}
                                r={4.5}
                                fill={color}
                                fillOpacity={strokeOpacity}
                              />
                            ))}
                          </g>
                        ) : sb.shapeType === 'polygon' &&
                          sb.points &&
                          sb.points.length >= 3 ? (
                          <path
                            d={buildSvgPolygonWithHolesPath(sb.points, sb.cutouts)}
                            fillRule="evenodd"
                            fill={color}
                            fillOpacity={fillOpacity}
                            stroke={color}
                            strokeOpacity={strokeOpacity}
                            strokeWidth={strokeW}
                            vectorEffect="non-scaling-stroke"
                          />
                        ) : sb.shapeType === 'points' &&
                          sb.points &&
                          sb.points.length >= 1 ? (
                          <g>
                            {sb.points.map(([px, py], pIdx) => (
                              <g key={pIdx}>
                                <circle
                                  cx={px}
                                  cy={py}
                                  r={11}
                                  fill={color}
                                  fillOpacity={isActive ? 0.9 : 0.6}
                                  stroke="#090D16"
                                  strokeWidth={2}
                                  vectorEffect="non-scaling-stroke"
                                />
                                <text
                                  x={px}
                                  y={py + 4}
                                  textAnchor="middle"
                                  fill="#090D16"
                                  fontSize="12"
                                  fontWeight="bold"
                                >
                                  {pIdx + 1}
                                </text>
                              </g>
                            ))}
                          </g>
                        ) : (
                          <rect
                            x={xmin}
                            y={ymin}
                            width={w}
                            height={h}
                            fill={color}
                            fillOpacity={fillOpacity}
                            stroke={color}
                            strokeOpacity={strokeOpacity}
                            strokeWidth={strokeW}
                            vectorEffect="non-scaling-stroke"
                            rx={4}
                          />
                        )}

                        {isActive && (
                          <text
                            x={Math.min(980, xmin + 6)}
                            y={ymin > 24 ? ymin - 6 : ymin + 18}
                            fill={color}
                            fontSize="16"
                            fontWeight="bold"
                            stroke="#090D16"
                            strokeWidth="3"
                            paintOrder="stroke"
                          >
                            {sb.label}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Active Saved Calibration Reference Line */}
                  {activeScale?.calibrationLine && (
                    <line
                      x1={activeScale.calibrationLine[0][0]}
                      y1={activeScale.calibrationLine[0][1]}
                      x2={activeScale.calibrationLine[1][0]}
                      y2={activeScale.calibrationLine[1][1]}
                      stroke="#C59B4E"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}

                  {/* In-progress Calibration Line */}
                  {toolMode === 'calibrate' && calibrationPoints.length >= 1 && (
                    <g>
                      <line
                        x1={calibrationPoints[0][0]}
                        y1={calibrationPoints[0][1]}
                        x2={
                          calibrationPoints[1]
                            ? calibrationPoints[1][0]
                            : hoverPoint?.x ?? calibrationPoints[0][0]
                        }
                        y2={
                          calibrationPoints[1]
                            ? calibrationPoints[1][1]
                            : hoverPoint?.y ?? calibrationPoints[0][1]
                        }
                        stroke="#F59E0B"
                        strokeWidth={3.5}
                        vectorEffect="non-scaling-stroke"
                      />
                      {calibrationPoints.map(([cx, cy], idx) => (
                        <circle
                          key={idx}
                          cx={cx}
                          cy={cy}
                          r={6}
                          fill="#F59E0B"
                          stroke="#090D16"
                          strokeWidth={2}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  )}

                  {/* In-progress Polyline */}
                  {toolMode === 'polyline' && draftPoints.length >= 1 && (
                    <g>
                      <polyline
                        points={[
                          ...draftPoints,
                          ...(hoverPoint && !shapeClosed
                            ? [[hoverPoint.x, hoverPoint.y]]
                            : []),
                        ]
                          .map((p) => p.join(','))
                          .join(' ')}
                        fill="none"
                        stroke="#38BDF8"
                        strokeWidth={3.5}
                        vectorEffect="non-scaling-stroke"
                      />
                      {draftPoints.map(([px, py], idx) => (
                        <circle
                          key={idx}
                          cx={px}
                          cy={py}
                          r={5}
                          fill="#38BDF8"
                          stroke="#090D16"
                          strokeWidth={2}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  )}

                  {/* In-progress Polygon & Opening Cutouts */}
                  {(toolMode === 'polygon' || toolMode === 'opening') &&
                    draftPoints.length >= 1 && (
                      <g>
                        {draftPoints.length >= 3 ? (
                          <path
                            d={buildSvgPolygonWithHolesPath(
                              draftPoints,
                              effectiveCutoutsForPreview
                            )}
                            fillRule="evenodd"
                            fill={ZONE_COLORS[assignZone]}
                            fillOpacity={0.28}
                            stroke={ZONE_COLORS[assignZone]}
                            strokeWidth={3}
                            vectorEffect="non-scaling-stroke"
                          />
                        ) : (
                          <polyline
                            points={[
                              ...draftPoints,
                              ...(hoverPoint ? [[hoverPoint.x, hoverPoint.y]] : []),
                            ]
                              .map((p) => p.join(','))
                              .join(' ')}
                            fill="none"
                            stroke={ZONE_COLORS[assignZone]}
                            strokeWidth={3}
                            vectorEffect="non-scaling-stroke"
                          />
                        )}

                        {/* Live closing rubber-band edge when building polygon */}
                        {toolMode === 'polygon' &&
                          !shapeClosed &&
                          hoverPoint &&
                          draftPoints.length >= 2 && (
                            <line
                              x1={draftPoints[draftPoints.length - 1][0]}
                              y1={draftPoints[draftPoints.length - 1][1]}
                              x2={hoverPoint.x}
                              y2={hoverPoint.y}
                              stroke={ZONE_COLORS[assignZone]}
                              strokeWidth={2}
                              strokeDasharray="5 4"
                              vectorEffect="non-scaling-stroke"
                            />
                          )}

                        {draftPoints.map(([px, py], idx) => (
                          <circle
                            key={idx}
                            cx={px}
                            cy={py}
                            r={5}
                            fill={ZONE_COLORS[assignZone]}
                            stroke="#090D16"
                            strokeWidth={2}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}

                        {/* Active Opening Cutout Being Drawn */}
                        {toolMode === 'opening' &&
                          activeCutoutPoints.length >= 1 && (
                            <g>
                              <polyline
                                points={[
                                  ...activeCutoutPoints,
                                  ...(hoverPoint
                                    ? [[hoverPoint.x, hoverPoint.y]]
                                    : []),
                                ]
                                  .map((p) => p.join(','))
                                  .join(' ')}
                                fill="#EF4444"
                                fillOpacity={0.25}
                                stroke="#EF4444"
                                strokeWidth={2.5}
                                strokeDasharray="4 3"
                                vectorEffect="non-scaling-stroke"
                              />
                              {activeCutoutPoints.map(([px, py], idx) => (
                                <circle
                                  key={idx}
                                  cx={px}
                                  cy={py}
                                  r={4.5}
                                  fill="#EF4444"
                                  stroke="#FFFFFF"
                                  strokeWidth={1.5}
                                  vectorEffect="non-scaling-stroke"
                                />
                              ))}
                            </g>
                          )}
                      </g>
                    )}

                  {/* In-progress Point Counter Markers */}
                  {toolMode === 'count' && draftPoints.length >= 1 && (
                    <g>
                      {draftPoints.map(([px, py], idx) => (
                        <g key={idx}>
                          <circle
                            cx={px}
                            cy={py}
                            r={12}
                            fill="#10B981"
                            stroke="#090D16"
                            strokeWidth={2}
                            vectorEffect="non-scaling-stroke"
                          />
                          <text
                            x={px}
                            y={py + 4}
                            textAnchor="middle"
                            fill="#090D16"
                            fontSize="12"
                            fontWeight="bold"
                          >
                            {idx + 1}
                          </text>
                        </g>
                      ))}
                    </g>
                  )}

                  {/* Active User Drag-Draw Bounding Box Rect */}
                  {toolMode === 'draw_box' && dragStart && dragCurrent && (
                    <rect
                      x={Math.min(dragStart.x, dragCurrent.x)}
                      y={Math.min(dragStart.y, dragCurrent.y)}
                      width={Math.abs(dragCurrent.x - dragStart.x)}
                      height={Math.abs(dragCurrent.y - dragStart.y)}
                      fill={ZONE_COLORS[drawingZone]}
                      fillOpacity={0.22}
                      stroke={ZONE_COLORS[drawingZone]}
                      strokeWidth={3}
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}

                  {/* Magnetic Snap Reticle Indicator */}
                  {hoverPoint && isMeasureCanvasActive && toolMode !== 'draw_box' && (
                    <g pointerEvents="none">
                      {activeSnap ? (
                        <g>
                          <circle
                            cx={activeSnap.x}
                            cy={activeSnap.y}
                            r={11}
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth={2.5}
                            vectorEffect="non-scaling-stroke"
                          />
                          <rect
                            x={activeSnap.x - 4}
                            y={activeSnap.y - 4}
                            width={8}
                            height={8}
                            fill="#F59E0B"
                            fillOpacity={0.75}
                          />
                        </g>
                      ) : (
                        <circle
                          cx={hoverPoint.x}
                          cy={hoverPoint.y}
                          r={6}
                          fill="none"
                          stroke="#38BDF8"
                          strokeWidth={1.8}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </g>
                  )}
                </svg>
              </div>
            )}
          </div>

          {/* Direct Measurement Result & 67-Catalog Item + Zone Linking Bar */}
          {showMeasureAssignmentBar && !measurementStats.needsCalibration && (
            <div className="rounded-lg border border-[#C59B4E]/50 bg-[#C59B4E]/10 p-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {t.boq.measure.resultLabel}:
                    </span>
                    <span
                      dir="ltr"
                      className="px-2 py-0.5 rounded bg-[#090D16] text-[#C59B4E] font-mono tabular-nums font-bold"
                    >
                      {measurementStats.finalQty} {measurementStats.unitLabel}
                    </span>
                    {(toolMode === 'polygon' || toolMode === 'opening') &&
                      measurementStats.openingsArea > 0 && (
                        <span
                          dir="ltr"
                          className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300"
                        >
                          ({t.boq.measure.grossAreaLabel}{' '}
                          {measurementStats.grossArea.toFixed(2)} -{' '}
                          {t.boq.measure.openingsDeductedLabel}{' '}
                          {measurementStats.openingsArea.toFixed(2)} ={' '}
                          {measurementStats.netArea.toFixed(2)} m²)
                        </span>
                      )}
                  </div>
                  {measurementStats.formula && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      {measurementStats.formula}
                    </p>
                  )}
                </div>
              </div>

              {/* Searchable 67-Catalog Item Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {t.boq.measure.targetItemLabel}
                  </label>
                  <input
                    type="search"
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    placeholder={t.boq.measure.searchCatalogPlaceholder}
                    className="w-44 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
                  />
                </div>

                <select
                  value={targetCatalogKey}
                  onChange={(e) => setTargetCatalogKey(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#C59B4E]"
                >
                  {STANDARD_BOQ_CATEGORIES.map((cat) => {
                    const catOpts = selectableCatalogOptions.filter(
                      (o) => o.categoryId === cat.id
                    );
                    if (catOpts.length === 0) return null;
                    return (
                      <optgroup
                        key={cat.id}
                        label={`${Number(cat.id)}. ${
                          lang === 'ar' ? cat.nameAr : cat.nameEn
                        }`}
                      >
                        {catOpts.map((opt) => (
                          <option key={opt.optionKey} value={opt.optionKey}>
                            {opt.sn} —{' '}
                            {lang === 'ar' ? opt.nameAr : opt.nameEn} ({opt.unit})
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>

              {/* Target Zone Selector + Apply CTA */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {t.boq.measure.targetZoneLabel}:
                  </span>
                  {(
                    ['mainBuilding', 'annexes', 'boundaryWall'] as BoqZoneKey[]
                  ).map((zKey) => {
                    const active = assignZone === zKey;
                    const color = ZONE_COLORS[zKey];
                    return (
                      <button
                        key={zKey}
                        type="button"
                        onClick={() => setAssignZone(zKey)}
                        style={
                          active
                            ? {
                                borderColor: color,
                                backgroundColor: `${color}28`,
                              }
                            : undefined
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'text-slate-900 dark:text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-xs"
                          style={{ backgroundColor: color }}
                        />
                        <span>{t.boq.zones[zKey]}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={measurementStats.finalQty <= 0}
                  onClick={handleApplyToBoq}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] disabled:opacity-40 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{t.boq.measure.applyToBoqBtn}</span>
                </button>
              </div>
            </div>
          )}

          {/* Page Navigation Strip when a file is loaded */}
          {pdfBytes && totalPagesInSheet > 1 && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span dir="ltr" className="font-mono truncate">
                {activeFileName}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  &lt;
                </button>
                <span dir="ltr" className="font-mono tabular-nums font-semibold">
                  {activePage} / {totalPagesInSheet}
                </span>
                <button
                  type="button"
                  disabled={activePage >= totalPagesInSheet}
                  onClick={() =>
                    setActivePage((p) => Math.min(totalPagesInSheet, p + 1))
                  }
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  &gt;
                </button>
              </div>
            </div>
          )}

          {/* Detected Pages & Duplicate References List */}
          {detectedOccurrences.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090D16]/70 p-3 space-y-2">
              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                {t.boq.liveLink.detectedPagesTitle} (
                <span dir="ltr" className="font-mono tabular-nums">
                  {detectedOccurrences.length}
                </span>
                )
              </p>

              <div className="space-y-1.5">
                {detectedOccurrences.map((occ, idx) => {
                  const isCurrent =
                    occ.fileName === activeFileName &&
                    occ.pageNumber === activePage;
                  return (
                    <div
                      key={`${occ.fileName}_${occ.pageNumber}_${idx}`}
                      className={`rounded-md border px-2.5 py-2 text-[11px] flex items-start justify-between gap-2 ${
                        isCurrent
                          ? 'border-[#C59B4E] bg-[#C59B4E]/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]'
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            dir="ltr"
                            className="font-mono font-semibold text-[#38BDF8] truncate max-w-[200px]"
                          >
                            {occ.fileName} · {t.boq.pageLabel} {occ.pageNumber}
                          </span>
                          {occ.isPrimary && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                              {t.boq.liveLink.primarySourceTag}
                            </span>
                          )}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-snug">
                          {occ.detail}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveFileName(occ.fileName);
                          setActivePage(occ.pageNumber);
                        }}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {t.boq.liveLink.viewPageBtn}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
