import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type DragEvent,
  type SetStateAction,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  FileUp,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Language, TranslationBundle } from '../i18n/translations';
import {
  loadQueuedPdfBytes,
  saveQueuedPdfBytes,
} from '../services/pdfQueueStorage';
import {
  loadPdfHandleFromBytes,
  prepareSinglePagePayload,
  validateAndLoadPdf,
  type ValidatedPdfHandle,
} from '../services/pdfSplitter';
import {
  analyzeSinglePageWithRetry,
  TakeoffPausedError,
} from '../services/takeoffApi';
import {
  DISCIPLINE_LABELS,
  type BoqAuditStatus,
  type BoqItem,
  type EngineeringDiscipline,
  type ExtractedPdfItemPayload,
  type FailedPdfPage,
  type PdfProgressState,
  type ProcessedPdfFile,
  type QueuedPdfFile,
} from '../types/boq';
import { BoqCategoryAccordion, formatAed } from './BoqCategoryAccordion';

export interface CommitPagePayload {
  fileId: string;
  fileName: string;
  sizeBytes: number;
  discipline: EngineeringDiscipline;
  pageNumber: number;
  totalPages: number;
  extractedItems: ExtractedPdfItemPayload[];
}

interface BoqPdfPanelProps {
  t: TranslationBundle;
  lang: Language;
  compact?: boolean;
  items: BoqItem[];
  processedFiles: ProcessedPdfFile[];
  queuedFiles: QueuedPdfFile[];
  failedPages: FailedPdfPage[];
  lastSavedAt: number | null;
  expandedCategories: Record<string, boolean>;
  selectedItemId?: string | null;
  focusRequestKey?: number;
  onToggleCategory: (categoryId: string) => void;
  onExpandAll: (expand: boolean) => void;
  onSelectItem: (itemId: string) => void;
  onChangeQueuedFiles: Dispatch<SetStateAction<QueuedPdfFile[]>>;
  onRemoveQueuedFile: (fileId: string) => void;
  onCommitPageResult: (payload: CommitPagePayload) => void;
  onRecordFailedPage: (page: FailedPdfPage) => void;
  onRemoveFailedPage: (failedPageId: string) => void;
  onUpdateQuantity: (itemId: string, quantity: number) => void;
  onUpdateUnitPrice: (itemId: string, unitPrice: number) => void;
  onToggleResponsibility: (itemId: string) => void;
  onResolveAudit: (itemId: string) => void;
  onClearAll: () => void;
}

type FilterOption = 'all' | BoqAuditStatus;

const DISCIPLINE_OPTIONS: EngineeringDiscipline[] = [
  'general',
  'architectural',
  'structural',
  'plumbing',
  'electrical',
  'hvac',
  'civil_defense',
];

function formatFilesPagesSummary(
  fileCount: number,
  pageCount: number,
  lang: Language
): string {
  if (lang === 'en') {
    const fLabel = fileCount === 1 ? 'file' : 'files';
    const pLabel = pageCount === 1 ? 'page' : 'pages';
    return `${fileCount} ${fLabel} - ${pageCount} ${pLabel}`;
  }
  const fLabel =
    fileCount === 1
      ? 'ملف'
      : fileCount === 2
        ? 'ملفان'
        : fileCount >= 3 && fileCount <= 10
          ? 'ملفات'
          : 'ملف';
  const pLabel =
    pageCount === 1
      ? 'صفحة'
      : pageCount === 2
        ? 'صفحتان'
        : pageCount >= 3 && pageCount <= 10
          ? 'صفحات'
          : 'صفحة';
  return `${fileCount} ${fLabel} - ${pageCount} ${pLabel}`;
}

export function BoqPdfPanel({
  t,
  lang,
  compact = false,
  items,
  processedFiles,
  queuedFiles,
  failedPages,
  lastSavedAt,
  expandedCategories,
  selectedItemId = null,
  focusRequestKey = 0,
  onToggleCategory,
  onExpandAll,
  onSelectItem,
  onChangeQueuedFiles,
  onRemoveQueuedFile,
  onCommitPageResult,
  onRecordFailedPage,
  onRemoveFailedPage,
  onUpdateQuantity,
  onUpdateUnitPrice,
  onToggleResponsibility,
  onResolveAudit,
  onClearAll,
}: BoqPdfPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reattachInputRef = useRef<HTMLInputElement | null>(null);
  const reattachTargetIdRef = useRef<string | null>(null);

  const itemsRef = useRef<BoqItem[]>(items);
  itemsRef.current = items;

  const queuedFilesRef = useRef<QueuedPdfFile[]>(queuedFiles);
  queuedFilesRef.current = queuedFiles;

  const handlesRef = useRef<Map<string, ValidatedPdfHandle>>(new Map());
  const pauseRequestedRef = useRef<boolean>(false);
  const runAbortControllerRef = useRef<AbortController | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedDiscipline, setSelectedDiscipline] =
    useState<EngineeringDiscipline>('general');
  const [isValidatingFiles, setIsValidatingFiles] = useState(false);
  const [progressState, setProgressState] = useState<PdfProgressState | null>(
    null
  );
  const [isPausedBannerVisible, setIsPausedBannerVisible] = useState(false);
  const [pendingDuplicates, setPendingDuplicates] = useState<
    ValidatedPdfHandle[]
  >([]);
  const [missingHandleIds, setMissingHandleIds] = useState<
    Record<string, boolean>
  >({});
  const [retryingPageId, setRetryingPageId] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);

  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmptyCategories, setShowEmptyCategories] = useState(true);

  const isBusy = Boolean(progressState);

  // Rehydrate queued PDF handles from IndexedDB after page reloads
  useEffect(() => {
    let cancelled = false;
    const activeIds = new Set(queuedFiles.map((q) => q.id));

    for (const existingKey of Array.from(handlesRef.current.keys())) {
      if (!activeIds.has(existingKey)) {
        handlesRef.current.delete(existingKey);
      }
    }

    const unfinishedMissing = queuedFiles.filter(
      (q) => q.completedPages < q.totalPages && !handlesRef.current.has(q.id)
    );
    if (unfinishedMissing.length === 0) {
      return;
    }

    const hydrate = async () => {
      const updates: Record<string, boolean> = {};
      for (const qf of unfinishedMissing) {
        if (cancelled) return;
        const bytes = await loadQueuedPdfBytes(qf.id);
        if (!bytes) {
          updates[qf.id] = true;
          continue;
        }
        try {
          const handle = await loadPdfHandleFromBytes(
            qf.fileName,
            qf.sizeBytes,
            bytes
          );
          if (!cancelled) {
            handlesRef.current.set(qf.id, handle);
            updates[qf.id] = false;
          }
        } catch {
          updates[qf.id] = true;
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setMissingHandleIds((prev) => ({ ...prev, ...updates }));
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [queuedFiles]);

  // Ensure an item clicked from the 3D model is never hidden by active search/status filters
  useEffect(() => {
    if (!selectedItemId || focusRequestKey === 0) return;
    const target = items.find((it) => it.id === selectedItemId);
    if (!target) return;
    if (activeFilter !== 'all' && target.auditStatus !== activeFilter) {
      setActiveFilter('all');
    }
    if (searchQuery.trim().length > 0) {
      setSearchQuery('');
    }
  }, [selectedItemId, focusRequestKey]);

  // Compute live financial KPIs in AED (5% UAE VAT)
  const { subtotal, vatAmount, grandTotal, totalConflicts, filterCounts } =
    useMemo(() => {
      let sub = 0;
      let conflicts = 0;
      const counts: Record<FilterOption, number> = {
        all: items.length,
        needs_audit: 0,
        estimated: 0,
        by_owner: 0,
        priced: 0,
      };

      for (const item of items) {
        if (item.responsibility !== 'by_owner') {
          sub += item.quantity * item.unitPrice;
        }
        conflicts += item.conflicts.length;
        counts[item.auditStatus] = (counts[item.auditStatus] || 0) + 1;
      }

      const vat = sub * 0.05;
      return {
        subtotal: sub,
        vatAmount: vat,
        grandTotal: sub + vat,
        totalConflicts: conflicts,
        filterCounts: counts,
      };
    }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter !== 'all' && item.auditStatus !== activeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.nameAr.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.sourceFile.fileName.toLowerCase().includes(q)
      );
    });
  }, [items, activeFilter, searchQuery]);

  const { totalQueuedPages, remainingQueuedPages, hasPausedFiles } =
    useMemo(() => {
      let totalPages = 0;
      let remaining = 0;
      let anyPaused = false;
      for (const qf of queuedFiles) {
        totalPages += qf.totalPages;
        remaining += Math.max(0, qf.totalPages - qf.completedPages);
        if (qf.status === 'paused' && qf.completedPages < qf.totalPages) {
          anyPaused = true;
        }
      }
      return {
        totalQueuedPages: totalPages,
        remainingQueuedPages: remaining,
        hasPausedFiles: anyPaused,
      };
    }, [queuedFiles]);

  const addValidatedHandleToQueue = (
    handle: ValidatedPdfHandle,
    discipline: EngineeringDiscipline
  ) => {
    const fileId = `pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    handlesRef.current.set(fileId, handle);
    void saveQueuedPdfBytes(fileId, handle.rawBytes);

    const entry: QueuedPdfFile = {
      id: fileId,
      fileName: handle.fileName,
      sizeBytes: handle.sizeBytes,
      totalPages: handle.totalPages,
      completedPages: 0,
      discipline,
      status: 'queued',
    };

    onChangeQueuedFiles((prev) => [...prev, entry]);
    setMissingHandleIds((prev) => {
      if (!prev[fileId]) return prev;
      const next = { ...prev };
      delete next[fileId];
      return next;
    });
  };

  // Validate selected/dropped PDFs locally via pdf-lib and add to queue ONLY (no API calls)
  const enqueuePdfFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0 || isBusy || isValidatingFiles) return;

    setUploadErrors([]);
    setIsValidatingFiles(true);

    const validationErrors: string[] = [];
    const nonDuplicateEntries: Array<{
      id: string;
      handle: ValidatedPdfHandle;
      entry: QueuedPdfFile;
    }> = [];
    const duplicatesFound: ValidatedPdfHandle[] = [];

    // Track already-queued signatures + batch signatures to catch duplicates in same drop too
    const knownSignatures = new Set(
      queuedFilesRef.current.map((f) => `${f.fileName}__${f.sizeBytes}`)
    );

    for (const file of files) {
      try {
        const handle = await validateAndLoadPdf(file);
        const sig = `${handle.fileName}__${handle.sizeBytes}`;
        if (knownSignatures.has(sig)) {
          duplicatesFound.push(handle);
        } else {
          knownSignatures.add(sig);
          const fileId = `pdf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
          nonDuplicateEntries.push({
            id: fileId,
            handle,
            entry: {
              id: fileId,
              fileName: handle.fileName,
              sizeBytes: handle.sizeBytes,
              totalPages: handle.totalPages,
              completedPages: 0,
              discipline: selectedDiscipline,
              status: 'queued',
            },
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : `تعذر التحقق من الملف «${file.name}».`;
        validationErrors.push(msg);
      }
    }

    if (validationErrors.length > 0) {
      setUploadErrors(validationErrors);
    }

    if (nonDuplicateEntries.length > 0) {
      for (const item of nonDuplicateEntries) {
        handlesRef.current.set(item.id, item.handle);
        void saveQueuedPdfBytes(item.id, item.handle.rawBytes);
      }
      onChangeQueuedFiles((prev) => [
        ...prev,
        ...nonDuplicateEntries.map((item) => item.entry),
      ]);
      setIsPausedBannerVisible(false);
    }

    if (duplicatesFound.length > 0) {
      setPendingDuplicates((prev) => [...prev, ...duplicatesFound]);
    }

    setIsValidatingFiles(false);
  };

  const handleConfirmPendingDuplicates = () => {
    for (const handle of pendingDuplicates) {
      addValidatedHandleToQueue(handle, selectedDiscipline);
    }
    setPendingDuplicates([]);
  };

  const handleSkipPendingDuplicates = () => {
    setPendingDuplicates([]);
  };

  const handleUpdateQueuedFileDiscipline = (
    fileId: string,
    discipline: EngineeringDiscipline
  ) => {
    if (isBusy) return;
    onChangeQueuedFiles((prev) =>
      prev.map((qf) => (qf.id === fileId ? { ...qf, discipline } : qf))
    );
  };

  const handleDeleteQueuedFile = (fileId: string) => {
    if (isBusy) return;
    handlesRef.current.delete(fileId);
    setMissingHandleIds((prev) => {
      if (!prev[fileId]) return prev;
      const next = { ...prev };
      delete next[fileId];
      return next;
    });
    onRemoveQueuedFile(fileId);
  };

  const handleTriggerReattach = (fileId: string) => {
    if (isBusy) return;
    reattachTargetIdRef.current = fileId;
    reattachInputRef.current?.click();
  };

  const handleReattachFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = reattachTargetIdRef.current;
    e.target.value = '';
    reattachTargetIdRef.current = null;
    if (!file || !targetId) return;

    try {
      const handle = await validateAndLoadPdf(file);
      handlesRef.current.set(targetId, handle);
      void saveQueuedPdfBytes(targetId, handle.rawBytes);
      setMissingHandleIds((prev) => ({ ...prev, [targetId]: false }));
      onChangeQueuedFiles((prev) =>
        prev.map((qf) =>
          qf.id === targetId
            ? {
                ...qf,
                fileName: handle.fileName,
                sizeBytes: handle.sizeBytes,
                totalPages: handle.totalPages,
                completedPages: Math.min(qf.completedPages, handle.totalPages),
              }
            : qf
        )
      );
      setUploadErrors([]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : `تعذر إعادة إرفاق الملف «${file.name}».`;
      setUploadErrors([msg]);
    }
  };

  const handlePauseTakeoff = () => {
    pauseRequestedRef.current = true;
    runAbortControllerRef.current?.abort();
  };

  // Manual start / resume of the entire queued batch sequentially
  const handleStartQueueTakeoff = async () => {
    if (isBusy || isValidatingFiles) return;
    const queueSnapshot = queuedFilesRef.current;
    const pendingFiles = queueSnapshot.filter(
      (f) => f.completedPages < f.totalPages
    );
    if (pendingFiles.length === 0) return;

    setUploadErrors([]);
    setIsPausedBannerVisible(false);
    pauseRequestedRef.current = false;

    const abortController = new AbortController();
    runAbortControllerRef.current = abortController;

    const totalUnits = queueSnapshot.reduce((sum, f) => sum + f.totalPages, 0);
    let completedUnits = queueSnapshot.reduce(
      (sum, f) => sum + Math.min(f.completedPages, f.totalPages),
      0
    );

    const missingErrors: string[] = [];

    try {
      for (const queuedItem of queueSnapshot) {
        if (pauseRequestedRef.current) break;

        // Read latest status/completedPages/discipline
        const latestAtStart =
          queuedFilesRef.current.find((f) => f.id === queuedItem.id) ||
          queuedItem;

        if (latestAtStart.completedPages >= latestAtStart.totalPages) {
          continue;
        }

        let handle = handlesRef.current.get(latestAtStart.id);
        if (!handle) {
          const cachedBytes = await loadQueuedPdfBytes(latestAtStart.id);
          if (cachedBytes) {
            try {
              handle = await loadPdfHandleFromBytes(
                latestAtStart.fileName,
                latestAtStart.sizeBytes,
                cachedBytes
              );
              handlesRef.current.set(latestAtStart.id, handle);
            } catch {
              handle = undefined;
            }
          }
        }

        if (!handle) {
          setMissingHandleIds((prev) => ({
            ...prev,
            [latestAtStart.id]: true,
          }));
          missingErrors.push(
            `الملف «${latestAtStart.fileName}» يحتاج إعادة إرفاق من جهازك لاستئناف الصفحات المتبقية بعد تحديث الصفحة.`
          );
          onChangeQueuedFiles((prev) =>
            prev.map((qf) =>
              qf.id === latestAtStart.id ? { ...qf, status: 'paused' } : qf
            )
          );
          continue;
        }

        onChangeQueuedFiles((prev) =>
          prev.map((qf) =>
            qf.id === latestAtStart.id ? { ...qf, status: 'processing' } : qf
          )
        );

        let pausedDuringFile = false;

        for (
          let pageIdx = latestAtStart.completedPages;
          pageIdx < handle.totalPages;
          pageIdx++
        ) {
          if (pauseRequestedRef.current) {
            pausedDuringFile = true;
            break;
          }

          const latestItem =
            queuedFilesRef.current.find((f) => f.id === latestAtStart.id) ||
            latestAtStart;
          const fileDiscipline = latestItem.discipline;
          const pageNumber = pageIdx + 1;

          let preparedPayload;
          try {
            setProgressState({
              fileName: handle.fileName,
              currentPage: pageNumber,
              totalPages: handle.totalPages,
              completedUnits,
              totalUnits,
              isSplitting: true,
              retryInfo: null,
            });
            preparedPayload = await prepareSinglePagePayload(handle, pageIdx);
          } catch (prepErr) {
            const reason =
              prepErr instanceof Error
                ? prepErr.message
                : 'تعذر فصل أو تجهيز هذه الصفحة من الملف.';
            onRecordFailedPage({
              id: `fail_${latestAtStart.id}_p${pageNumber}`,
              fileId: latestAtStart.id,
              fileName: handle.fileName,
              sizeBytes: handle.sizeBytes,
              pageNumber,
              totalPages: handle.totalPages,
              discipline: fileDiscipline,
              errorMessage: reason,
            });
            completedUnits++;
            onChangeQueuedFiles((prev) =>
              prev.map((qf) =>
                qf.id === latestAtStart.id
                  ? {
                      ...qf,
                      completedPages: pageNumber,
                      status:
                        pageNumber >= handle.totalPages
                          ? 'completed'
                          : 'processing',
                    }
                  : qf
              )
            );
            continue;
          }

          if (pauseRequestedRef.current) {
            pausedDuringFile = true;
            break;
          }

          setProgressState({
            fileName: handle.fileName,
            currentPage: pageNumber,
            totalPages: handle.totalPages,
            completedUnits,
            totalUnits,
            isSplitting: false,
            convertedToPng: preparedPayload.convertedToPng,
            retryInfo: null,
          });

          try {
            const { response } = await analyzeSinglePageWithRetry({
              fileName: handle.fileName,
              pageNumber,
              totalPages: handle.totalPages,
              disciplineHint: fileDiscipline,
              payloadBase64: preparedPayload.payloadBase64,
              payloadMimeType: preparedPayload.payloadMimeType,
              singlePagePdfBytes: preparedPayload.singlePagePdfBytes,
              existingItems: itemsRef.current,
              signal: abortController.signal,
              onRetryScheduled: ({ attempt, maxRetries, delayMs }) => {
                setProgressState((prev) =>
                  prev
                    ? {
                        ...prev,
                        retryInfo: {
                          attempt,
                          maxRetries,
                          delaySeconds: Math.round(delayMs / 1000),
                        },
                      }
                    : null
                );
              },
            });

            onCommitPageResult({
              fileId: latestAtStart.id,
              fileName: handle.fileName,
              sizeBytes: handle.sizeBytes,
              discipline:
                fileDiscipline === 'general'
                  ? response.detectedDiscipline || 'general'
                  : fileDiscipline,
              pageNumber,
              totalPages: handle.totalPages,
              extractedItems: response.items,
            });
          } catch (pageErr) {
            if (
              pageErr instanceof TakeoffPausedError ||
              pauseRequestedRef.current
            ) {
              pausedDuringFile = true;
              break;
            }

            const reason =
              pageErr instanceof Error
                ? pageErr.message
                : 'تعذر تحليل هذه الصفحة عبر الخادم.';
            onRecordFailedPage({
              id: `fail_${latestAtStart.id}_p${pageNumber}`,
              fileId: latestAtStart.id,
              fileName: handle.fileName,
              sizeBytes: handle.sizeBytes,
              pageNumber,
              totalPages: handle.totalPages,
              discipline: fileDiscipline,
              errorMessage: reason,
              payloadBase64: preparedPayload.payloadBase64,
              payloadMimeType: preparedPayload.payloadMimeType,
              singlePagePdfBytes: preparedPayload.singlePagePdfBytes,
            });
          }

          completedUnits++;
          onChangeQueuedFiles((prev) =>
            prev.map((qf) =>
              qf.id === latestAtStart.id
                ? {
                    ...qf,
                    completedPages: pageNumber,
                    status:
                      pageNumber >= handle.totalPages
                        ? 'completed'
                        : 'processing',
                  }
                : qf
            )
          );
          setProgressState((prev) =>
            prev ? { ...prev, completedUnits, retryInfo: null } : null
          );
        }

        if (pausedDuringFile || pauseRequestedRef.current) {
          onChangeQueuedFiles((prev) =>
            prev.map((qf) => {
              if (qf.id === latestAtStart.id) {
                return {
                  ...qf,
                  status:
                    qf.completedPages >= qf.totalPages ? 'completed' : 'paused',
                };
              }
              return qf;
            })
          );
          setIsPausedBannerVisible(true);
          break;
        } else {
          onChangeQueuedFiles((prev) =>
            prev.map((qf) =>
              qf.id === latestAtStart.id
                ? {
                    ...qf,
                    completedPages: handle.totalPages,
                    status: 'completed',
                  }
                : qf
            )
          );
        }
      }
    } finally {
      if (missingErrors.length > 0) {
        setUploadErrors(missingErrors);
      }
      runAbortControllerRef.current = null;
      setProgressState(null);
    }
  };

  const handleRetrySingleFailedPage = async (fp: FailedPdfPage) => {
    if (isBusy || retryingPageId) return;

    let payloadBase64 = fp.payloadBase64;
    let payloadMimeType = fp.payloadMimeType;
    let singlePagePdfBytes = fp.singlePagePdfBytes;

    // Reconstruct page payload seamlessly from in-memory handle or IndexedDB after reload
    if (!payloadBase64 || !payloadMimeType) {
      let handle = handlesRef.current.get(fp.fileId);
      if (!handle) {
        const cachedBytes = await loadQueuedPdfBytes(fp.fileId);
        if (cachedBytes) {
          try {
            handle = await loadPdfHandleFromBytes(
              fp.fileName,
              fp.sizeBytes,
              cachedBytes
            );
            handlesRef.current.set(fp.fileId, handle);
          } catch {
            handle = undefined;
          }
        }
      }

      if (handle && fp.pageNumber >= 1 && fp.pageNumber <= handle.totalPages) {
        try {
          const prepared = await prepareSinglePagePayload(
            handle,
            fp.pageNumber - 1
          );
          payloadBase64 = prepared.payloadBase64;
          payloadMimeType = prepared.payloadMimeType;
          singlePagePdfBytes = prepared.singlePagePdfBytes;
        } catch {
          // fall through to message below
        }
      }
    }

    if (!payloadBase64 || !payloadMimeType) {
      onRecordFailedPage({
        ...fp,
        errorMessage:
          'انتهت جلسة المتصفح السابقة لهذه الصفحة. يرجى إعادة إرفاق الملف وسيتم تحليل الصفحة ودمجها دون مسح البنود الحالية.',
      });
      return;
    }

    setRetryingPageId(fp.id);
    try {
      const { response, finalPayloadBase64, finalPayloadMimeType } =
        await analyzeSinglePageWithRetry({
          fileName: fp.fileName,
          pageNumber: fp.pageNumber,
          totalPages: fp.totalPages,
          disciplineHint: fp.discipline,
          payloadBase64,
          payloadMimeType,
          singlePagePdfBytes,
          existingItems: itemsRef.current,
        });

      onCommitPageResult({
        fileId: fp.fileId,
        fileName: fp.fileName,
        sizeBytes: fp.sizeBytes,
        discipline:
          fp.discipline === 'general'
            ? response.detectedDiscipline || 'general'
            : fp.discipline,
        pageNumber: fp.pageNumber,
        totalPages: fp.totalPages,
        extractedItems: response.items,
      });
      onRemoveFailedPage(fp.id);

      void finalPayloadBase64;
      void finalPayloadMimeType;
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'فشلت إعادة تحليل الصفحة.';
      onRecordFailedPage({
        ...fp,
        payloadBase64,
        payloadMimeType,
        singlePagePdfBytes,
        errorMessage: reason,
      });
    } finally {
      setRetryingPageId(null);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void enqueuePdfFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) {
      void enqueuePdfFiles(e.target.files);
    }
    e.target.value = '';
  };

  const filterKeys: FilterOption[] = [
    'all',
    'needs_audit',
    'estimated',
    'by_owner',
    'priced',
  ];

  const progressPercent = progressState
    ? progressState.totalUnits > 0
      ? Math.min(
          100,
          Math.round(
            (progressState.completedUnits / progressState.totalUnits) * 100
          )
        )
      : 0
    : 0;

  const hasAnyDraftData =
    items.length > 0 ||
    processedFiles.length > 0 ||
    queuedFiles.length > 0 ||
    failedPages.length > 0;

  const canStartTakeoff =
    queuedFiles.length > 0 &&
    remainingQueuedPages > 0 &&
    !isBusy &&
    !isValidatingFiles;

  return (
    <section
      aria-label={t.boq.sectionTitle}
      className="h-full flex flex-col gap-5 overflow-y-auto"
    >
      {/* Section Heading & Draft Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {t.boq.sectionTitle}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {t.boq.sectionSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {lastSavedAt && hasAnyDraftData && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{t.boq.draftSavedLabel}</span>
            </span>
          )}

          {hasAnyDraftData && (
            <div>
              {!confirmClear ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111827] text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.boq.clearDraftBtn}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handlesRef.current.clear();
                      setPendingDuplicates([]);
                      setMissingHandleIds({});
                      setIsPausedBannerVisible(false);
                      onClearAll();
                      setUploadErrors([]);
                      setConfirmClear(false);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                  >
                    {t.boq.confirmClearDraftText}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          compact ? 'xl:grid-cols-4' : 'lg:grid-cols-4'
        } gap-4`}
      >
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.boq.kpiTotalItems}
          </p>
          <div className="flex items-baseline justify-between gap-2">
            <span
              dir="ltr"
              className="text-xl font-mono tabular-nums font-bold text-slate-900 dark:text-white"
            >
              {items.length}
            </span>
            {totalConflicts > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-3 h-3" />
                <span dir="ltr" className="font-mono tabular-nums">
                  {totalConflicts}
                </span>{' '}
                {t.boq.conflictsUnit}
              </span>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.boq.kpiSubtotal}
          </p>
          <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
            <span dir="ltr" className="font-mono tabular-nums">
              AED {formatAed(subtotal)}
            </span>
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.boq.kpiVat}
          </p>
          <p className="text-lg font-bold text-[#38BDF8]">
            <span dir="ltr" className="font-mono tabular-nums">
              AED {formatAed(vatAmount)}
            </span>
          </p>
        </div>

        <div className="bg-white dark:bg-[#111827] border border-[#C59B4E]/50 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.boq.kpiGrandTotal}
          </p>
          <p className="text-xl font-bold text-[#C59B4E]">
            <span dir="ltr" className="font-mono tabular-nums">
              AED {formatAed(grandTotal)}
            </span>
          </p>
        </div>
      </div>

      {/* Multi-PDF Drag & Drop Intake Card + Manual Queue + Per-Page Progress */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>{t.boq.disciplineLabel}:</span>
            <select
              value={selectedDiscipline}
              disabled={isBusy}
              onChange={(e) =>
                setSelectedDiscipline(e.target.value as EngineeringDiscipline)
              }
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8]"
            >
              {DISCIPLINE_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {DISCIPLINE_LABELS[d][lang]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />

        <input
          ref={reattachInputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(e) => void handleReattachFileChange(e)}
          className="hidden"
        />

        <div
          role="button"
          tabIndex={0}
          onClick={() => {
            if (!isBusy && !isValidatingFiles) fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (
              (e.key === 'Enter' || e.key === ' ') &&
              !isBusy &&
              !isValidatingFiles
            ) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-5 flex flex-col sm:flex-row items-center justify-between gap-4 transition-colors ${
            isBusy || isValidatingFiles
              ? 'opacity-65 cursor-wait border-slate-300 dark:border-slate-700'
              : isDragging
                ? 'border-[#38BDF8] bg-[#38BDF8]/10 cursor-pointer'
                : 'border-slate-300 dark:border-slate-700 hover:border-[#C59B4E] bg-slate-50/70 dark:bg-[#090D16]/60 cursor-pointer'
          }`}
        >
          <div className="flex items-center gap-4 text-center sm:text-start">
            <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] flex items-center justify-center text-[#C59B4E] shrink-0">
              {isValidatingFiles ? (
                <Loader2 className="w-5 h-5 animate-spin text-[#38BDF8]" />
              ) : (
                <FileUp className="w-5 h-5" />
              )}
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isValidatingFiles ? t.boq.queueValidating : t.boq.dropTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.boq.dropHint}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy || isValidatingFiles}
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.boq.browseBtn}
          </button>
        </div>

        {/* Duplicate File Confirmation Banner */}
        {pendingDuplicates.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t.boq.duplicatePromptTitle}</span>
              </div>
              <p
                dir="ltr"
                className="font-mono text-[11px] text-slate-700 dark:text-slate-200 truncate"
              >
                {pendingDuplicates
                  .map((d) => `${d.fileName} (${d.totalPages} p.)`)
                  .join(' , ')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmPendingDuplicates}
                className="px-3 py-1.5 rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] font-semibold whitespace-nowrap cursor-pointer"
              >
                {t.boq.addDuplicateBtn}
              </button>
              <button
                type="button"
                onClick={handleSkipPendingDuplicates}
                className="px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20 font-medium whitespace-nowrap cursor-pointer"
              >
                {t.boq.skipDuplicateBtn}
              </button>
            </div>
          </div>
        )}

        {/* Queued Files List (Manual Queue Before/During Analysis) */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#090D16]/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#C59B4E] shrink-0" />
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.boq.queueTitle}
              </h3>
              {queuedFiles.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-[#38BDF8]">
                  {formatFilesPagesSummary(
                    queuedFiles.length,
                    totalQueuedPages,
                    lang
                  )}
                </span>
              )}
            </div>
          </div>

          {queuedFiles.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.boq.queueEmptyHint}
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {queuedFiles.map((qf) => {
                const isDone = qf.completedPages >= qf.totalPages;
                const effectiveStatus = isDone ? 'completed' : qf.status;
                const needsReattach = Boolean(
                  missingHandleIds[qf.id] && !isDone
                );

                return (
                  <div
                    key={qf.id}
                    className="py-2.5 first:pt-1 last:pb-1 flex flex-col md:flex-row md:items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <span
                        dir="ltr"
                        className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[260px] sm:max-w-sm"
                        title={qf.fileName}
                      >
                        {qf.fileName}
                      </span>

                      <span className="px-2 py-0.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {qf.completedPages > 0 && !isDone ? (
                          <>
                            <span dir="ltr">
                              {qf.completedPages}/{qf.totalPages}
                            </span>{' '}
                            {t.boq.pagesCountUnit}
                          </>
                        ) : (
                          <>
                            <span dir="ltr">{qf.totalPages}</span>{' '}
                            {t.boq.pagesCountUnit}
                          </>
                        )}
                      </span>

                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          effectiveStatus === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : effectiveStatus === 'processing'
                              ? 'bg-[#38BDF8]/15 text-[#38BDF8]'
                              : effectiveStatus === 'paused'
                                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {t.boq.queueStatuses[effectiveStatus]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {needsReattach && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleTriggerReattach(qf.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-[11px] font-semibold cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{t.boq.reattachFileBtn}</span>
                        </button>
                      )}

                      <select
                        aria-label={`${t.boq.disciplineLabel} - ${qf.fileName}`}
                        value={qf.discipline}
                        disabled={isBusy}
                        onChange={(e) =>
                          handleUpdateQueuedFileDiscipline(
                            qf.id,
                            e.target.value as EngineeringDiscipline
                          )
                        }
                        className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#38BDF8] disabled:opacity-60"
                      >
                        {DISCIPLINE_OPTIONS.map((d) => (
                          <option key={d} value={d}>
                            {DISCIPLINE_LABELS[d][lang]}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteQueuedFile(qf.id)}
                        title={t.boq.removeQueuedBtn}
                        aria-label={t.boq.removeQueuedBtn}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-300 dark:text-slate-400 dark:hover:text-red-400 dark:hover:border-red-900/70 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Primary Manual Start Button + Summary + Pause Control */}
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!canStartTakeoff}
                onClick={() => void handleStartQueueTakeoff()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>{t.boq.startTakeoffBtn}</span>
              </button>

              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {formatFilesPagesSummary(
                  queuedFiles.length,
                  totalQueuedPages,
                  lang
                )}
              </span>
            </div>

            {isBusy && (
              <button
                type="button"
                onClick={handlePauseTakeoff}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl border border-amber-500/60 bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5 shrink-0" />
                <span>{t.boq.pauseTakeoffBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Paused Notification Banner */}
        {!isBusy && (isPausedBannerVisible || hasPausedFiles) && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
            <Pause className="w-4 h-4 shrink-0" />
            <span>{t.boq.pausedStatusBanner}</span>
          </div>
        )}

        {/* Sequential Per-Page Progress Bar */}
        {progressState && (
          <div className="rounded-xl border border-[#38BDF8]/40 bg-[#38BDF8]/5 dark:bg-[#090D16] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8] shrink-0" />
                {progressState.isSplitting && progressState.totalPages === 0 ? (
                  <span>{t.boq.progressSplitting}</span>
                ) : (
                  <span>
                    {t.boq.progressLabelPrefix}{' '}
                    <span dir="ltr" className="font-mono text-[#38BDF8]">
                      {progressState.fileName}
                    </span>{' '}
                    - {t.boq.progressPageOf}{' '}
                    <span dir="ltr" className="font-mono tabular-nums font-bold">
                      {progressState.currentPage} / {progressState.totalPages}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span
                  dir="ltr"
                  className="font-mono tabular-nums font-bold text-xs text-[#C59B4E]"
                >
                  {progressPercent}%
                </span>
                <button
                  type="button"
                  onClick={handlePauseTakeoff}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-[11px] font-semibold cursor-pointer"
                >
                  <Pause className="w-3 h-3" />
                  <span>{t.boq.pauseTakeoffBtn}</span>
                </button>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-[#38BDF8] transition-all duration-300"
                style={{ width: `${Math.max(4, progressPercent)}%` }}
              />
            </div>

            {(progressState.convertedToPng || progressState.retryInfo) && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {progressState.convertedToPng && (
                  <span className="text-[#38BDF8] font-medium">
                    {t.boq.progressPngMode}
                  </span>
                )}
                {progressState.retryInfo && (
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    {t.boq.progressRetrying} (
                    <span dir="ltr" className="font-mono tabular-nums">
                      {progressState.retryInfo.attempt}/
                      {progressState.retryInfo.maxRetries}
                    </span>
                    ) —{' '}
                    <span dir="ltr" className="font-mono tabular-nums">
                      {progressState.retryInfo.delaySeconds}s
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Pre-Validation / File Errors */}
        {uploadErrors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/30 p-3.5 space-y-1.5 text-xs text-red-700 dark:text-red-300"
          >
            {uploadErrors.map((errMsg, idx) => (
              <p key={idx} className="leading-relaxed font-medium">
                {errMsg}
              </p>
            ))}
          </div>
        )}

        {/* Failed Individual Pages List with Retry This Page Only */}
        {failedPages.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t.boq.failedPagesTitle}</span>
            </div>

            <div className="divide-y divide-amber-500/20 space-y-2">
              {failedPages.map((fp) => {
                const isRetryingThis = retryingPageId === fp.id;
                return (
                  <div
                    key={fp.id}
                    className="pt-2 first:pt-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                        <span dir="ltr" className="font-mono text-[#38BDF8]">
                          {fp.fileName}
                        </span>
                        <span
                          dir="ltr"
                          className="font-mono tabular-nums text-amber-700 dark:text-amber-300"
                        >
                          {t.boq.pageLabel} {fp.pageNumber} / {fp.totalPages}
                        </span>
                      </div>
                      <p className="text-[11px] text-amber-900 dark:text-amber-200/90 leading-snug">
                        {fp.errorMessage}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy || Boolean(retryingPageId)}
                        onClick={() => void handleRetrySingleFailedPage(fp)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] disabled:opacity-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {isRetryingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isRetryingThis
                            ? t.boq.retryingPageText
                            : t.boq.retryFailedPageBtn}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isRetryingThis}
                        onClick={() => onRemoveFailedPage(fp.id)}
                        title={t.boq.dismissFailedPageBtn}
                        aria-label={t.boq.dismissFailedPageBtn}
                        className="p-1.5 rounded-lg border border-amber-500/40 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {processedFiles.length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {t.boq.uploadedFilesTitle} (
              <span dir="ltr" className="font-mono tabular-nums">
                {processedFiles.length}
              </span>
              )
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {processedFiles.map((pf) => (
                <div
                  key={pf.id}
                  className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                    <span
                      dir="ltr"
                      className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate"
                    >
                      {pf.fileName}
                    </span>
                    <span className="text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {DISCIPLINE_LABELS[pf.discipline][lang]}
                    </span>
                    {pf.totalPages ? (
                      <span
                        dir="ltr"
                        className="font-mono tabular-nums text-[11px] text-slate-400"
                      >
                        ({pf.completedPages ?? pf.totalPages}/{pf.totalPages} p.)
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 shrink-0">
                    <span>
                      +
                      <span
                        dir="ltr"
                        className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {pf.extractedCount}
                      </span>{' '}
                      {t.boq.itemsUnit}
                    </span>
                    {pf.conflictsDetected > 0 && (
                      <span className="text-amber-600 dark:text-amber-400 font-medium">
                        <span dir="ltr" className="font-mono tabular-nums">
                          {pf.conflictsDetected}
                        </span>{' '}
                        {t.boq.conflictsUnit}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Filters & 16-Category Accordion Workspace */}
      <div className="flex-1 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
        {/* Toolbar: 5 Status Filters + Search + Accordion Controls */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="BOQ status filters"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#090D16] rounded-lg"
            >
              {filterKeys.map((fk) => {
                const active = activeFilter === fk;
                return (
                  <button
                    key={fk}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveFilter(fk)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
                    }`}
                  >
                    <span>{t.boq.filters[fk]}</span>
                    <span
                      dir="ltr"
                      className="font-mono tabular-nums text-[11px] text-[#C59B4E]"
                    >
                      {filterCounts[fk]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.boq.searchPlaceholder}
                className="w-full ps-8 pe-3 py-1.5 text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#38BDF8]"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowEmptyCategories((prev) => !prev)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#38BDF8] transition-colors whitespace-nowrap cursor-pointer"
            >
              {showEmptyCategories ? t.boq.hideEmptyCats : t.boq.showEmptyCats}
            </button>

            <button
              type="button"
              onClick={() => onExpandAll(true)}
              title={t.boq.expandAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#C59B4E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <ChevronsUpDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.boq.expandAll}</span>
            </button>

            <button
              type="button"
              onClick={() => onExpandAll(false)}
              title={t.boq.collapseAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#C59B4E] transition-colors whitespace-nowrap cursor-pointer"
            >
              <ChevronsDownUp className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.boq.collapseAll}</span>
            </button>
          </div>
        </div>

        {/* 16-Category Accordion List */}
        <BoqCategoryAccordion
          t={t}
          lang={lang}
          items={filteredItems}
          expandedCategories={expandedCategories}
          showEmptyCategories={showEmptyCategories}
          selectedItemId={selectedItemId}
          focusRequestKey={focusRequestKey}
          onToggleCategory={onToggleCategory}
          onSelectItem={onSelectItem}
          onUpdateQuantity={onUpdateQuantity}
          onUpdateUnitPrice={onUpdateUnitPrice}
          onToggleResponsibility={onToggleResponsibility}
          onResolveAudit={onResolveAudit}
        />
      </div>
    </section>
  );
}
