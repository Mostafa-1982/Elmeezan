import { Fragment, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
} from 'lucide-react';
import type { Language, TranslationBundle } from '../i18n/translations';
import {
  BOQ_CATEGORIES,
  FINISHING_SUBSECTIONS,
  getCleanBoqStatusDisplay,
  type BoqItem,
  type BoqZoneKey,
} from '../types/boq';
import {
  ZONE_COLORS,
  type PreviewMode,
  type PreviewZoneFilter,
} from './LiveDimensionPreviewPanel';

interface BoqCategoryAccordionProps {
  t: TranslationBundle;
  lang: Language;
  items: BoqItem[];
  expandedCategories: Record<string, boolean>;
  showEmptyCategories: boolean;
  selectedItemId?: string | null;
  focusRequestKey?: number;
  onToggleCategory: (categoryId: string) => void;
  onSelectItem?: (itemId: string) => void;
  onUpdateQuantity: (itemId: string, quantity: number) => void;
  onUpdateZoneQuantity: (
    itemId: string,
    zone: BoqZoneKey,
    quantity: number
  ) => void;
  onOpenLiveLink: (
    itemId: string,
    zone: PreviewZoneFilter,
    mode?: PreviewMode
  ) => void;
  onUpdateUnitPrice: (itemId: string, unitPrice: number) => void;
  onToggleResponsibility: (itemId: string) => void;
  onResolveAudit: (itemId: string) => void;
  onApplyExcavationDepth?: (
    itemId: string,
    depthMeters: number,
    targetZone?: BoqZoneKey
  ) => void;
}

export function formatAed(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function sourceBadgeClass(source?: BoqItem['quantitySource']): string {
  switch (source) {
    case 'جدول صريح':
      return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'بند مقطوع قياسي':
      return 'border-[#C59B4E]/50 bg-[#C59B4E]/15 text-[#9A732B] dark:text-[#C59B4E]';
    case 'غير مكتمل':
      return 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300';
    case 'بُعد مكتوب':
    default:
      return 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]';
  }
}

function groupCategory07Rows(catItems: BoqItem[]): Array<{
  subId: string | null;
  label: string | null;
  rows: BoqItem[];
}> {
  const groups: Array<{
    subId: string | null;
    label: string | null;
    rows: BoqItem[];
  }> = [];
  for (const sub of FINISHING_SUBSECTIONS) {
    const matched = catItems.filter((it) => it.subCategory === sub.id);
    if (matched.length > 0) {
      groups.push({
        subId: sub.id,
        label: `${sub.nameEn} | ${sub.nameAr}`,
        rows: matched,
      });
    }
  }
  const rest = catItems.filter(
    (it) =>
      it.subCategory !== '7.1' &&
      it.subCategory !== '7.2' &&
      it.subCategory !== '7.3'
  );
  if (rest.length > 0) {
    groups.push({ subId: null, label: null, rows: rest });
  }
  return groups;
}

const ZONE_KEYS: BoqZoneKey[] = ['mainBuilding', 'annexes', 'boundaryWall'];

export function BoqCategoryAccordion({
  t,
  lang,
  items,
  expandedCategories,
  showEmptyCategories,
  selectedItemId = null,
  focusRequestKey = 0,
  onToggleCategory,
  onSelectItem,
  onUpdateQuantity,
  onUpdateZoneQuantity,
  onOpenLiveLink,
  onUpdateUnitPrice,
  onToggleResponsibility,
  onResolveAudit,
  onApplyExcavationDepth,
}: BoqCategoryAccordionProps) {
  const [expandedZones, setExpandedZones] = useState<Record<string, boolean>>(
    {}
  );
  const [depthInputs, setDepthInputs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!selectedItemId || focusRequestKey === 0) return;
    const timer = window.setTimeout(() => {
      const row = document.getElementById(`boq-row-${selectedItemId}`);
      row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [selectedItemId, focusRequestKey]);

  const categoriesToRender = showEmptyCategories
    ? BOQ_CATEGORIES
    : BOQ_CATEGORIES.filter((cat) =>
        items.some((item) => item.categoryId === cat.id)
      );

  const subTotalExcludingVat = items.reduce(
    (sum, it) =>
      sum + (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
    0
  );
  const vatFivePercent = subTotalExcludingVat * 0.05;
  const grandTotalIncludingVat = subTotalExcludingVat + vatFivePercent;

  if (categoriesToRender.length === 0) {
    return (
      <div className="py-12 px-6 text-center space-y-2">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          {t.boq.boqEmptyTitle}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
          {t.boq.boqEmptyDesc}
        </p>
      </div>
    );
  }

  const toggleItemZones = (itemId: string) => {
    setExpandedZones((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const renderItemRow = (item: BoqItem, serialIndex: number) => {
    const isByOwner = item.responsibility === 'by_owner';
    const isSelected = selectedItemId === item.id;
    const cleanStatus = getCleanBoqStatusDisplay(item, lang);
    const isDuplicateAlert = cleanStatus.tone === 'conflict';
    const needsReview =
      cleanStatus.tone === 'missing_dim' || cleanStatus.tone === 'conflict';
    const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
    const displaySn = item.code || String(serialIndex + 1);
    const resolvedSource = item.quantitySource || 'بُعد مكتوب';
    const formulaText =
      item.dimensionFormula?.trim() ||
      item.missingDimensionNote?.trim() ||
      '—';
    const isZoneExpanded = Boolean(expandedZones[item.id]);

    const activeZonesCount = ZONE_KEYS.filter(
      (zKey) => (item.zones?.[zKey] ?? 0) > 0
    ).length;

    return (
      <Fragment key={item.id}>
        <tr
          id={`boq-row-${item.id}`}
          onClick={() => onSelectItem?.(item.id)}
          className={`group align-top transition-colors ${
            isSelected
              ? 'bg-[#C59B4E]/15 dark:bg-[#C59B4E]/15 ring-1 ring-inset ring-[#C59B4E]'
              : needsReview
                ? 'bg-amber-500/[0.04] hover:bg-amber-500/[0.08]'
                : 'hover:bg-slate-50/70 dark:hover:bg-[#090D16]/40'
          }`}
        >
          {/* 1. SN + Collapsible 3-Zone Toggle */}
          <td className="py-2.5 px-3 whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-expanded={isZoneExpanded}
                title={t.boq.zones.expandZonesHint}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleItemZones(item.id);
                }}
                className={`p-1 rounded border transition-colors cursor-pointer ${
                  isZoneExpanded
                    ? 'border-[#C59B4E] bg-[#C59B4E]/15 text-[#C59B4E]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {isZoneExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : lang === 'ar' ? (
                  <ChevronLeft className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
              <span
                dir="ltr"
                className="font-mono font-semibold text-slate-700 dark:text-slate-300"
              >
                {displaySn}
              </span>
            </div>
          </td>

          {/* 2. DESCRIPTION (English) + Compact Single-Line Duplicate Badge */}
          <td className="py-2.5 px-3 space-y-1.5 min-w-[200px]">
            <p
              dir="ltr"
              className="font-semibold text-slate-900 dark:text-slate-100 leading-snug text-start"
            >
              {item.nameEn}
            </p>

            {isDuplicateAlert && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLiveLink(item.id, 'all', 'pdf');
                }}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-amber-500/50 bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap cursor-pointer transition-colors"
              >
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{t.boq.possibleDuplicateBadge}</span>
              </button>
            )}
          </td>

          {/* 3. الوصف (عربي) */}
          <td className="py-2.5 px-3 min-w-[200px] space-y-1">
            <p
              dir="rtl"
              className="font-semibold text-slate-900 dark:text-slate-100 leading-snug text-start"
            >
              {item.nameAr}
            </p>
            {item.missingDimensionNote && (
              <p
                dir="rtl"
                className="text-[11px] font-semibold text-red-600 dark:text-red-400 leading-snug"
              >
                {item.missingDimensionNote}
              </p>
            )}
          </td>

          {/* 4. UNIT */}
          <td className="py-2.5 px-3 whitespace-nowrap">
            <span
              dir="ltr"
              className="font-mono font-medium text-slate-700 dark:text-slate-300"
            >
              {item.unit}
            </span>
          </td>

          {/* 5. P.S / P.C Rate (AED) */}
          <td className="py-2.5 px-3 text-end whitespace-nowrap">
            {item.psPcRate !== null ? (
              <span
                dir="ltr"
                className="font-mono tabular-nums font-medium text-[#C59B4E]"
              >
                {formatAed(item.psPcRate)}
              </span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </td>

          {/* 6. QTY (Click opens Live Dimension Link + Compact Zone Breakdown Trigger) */}
          <td className="py-2.5 px-3 text-end whitespace-nowrap space-y-1">
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={0}
                step="any"
                dir="ltr"
                aria-label={`${t.boq.colQty} - ${item.nameEn}`}
                value={item.quantity}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLiveLink(item.id, 'all', 'pdf');
                }}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  onUpdateQuantity(
                    item.id,
                    Number.isFinite(val) && val >= 0 ? val : 0
                  );
                }}
                className="w-24 px-2 py-1 text-end font-mono tabular-nums text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-[#38BDF8] cursor-pointer"
              />
              <button
                type="button"
                title={t.boq.liveLink.panelTitle}
                aria-label={t.boq.liveLink.panelTitle}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLiveLink(item.id, 'all', 'pdf');
                }}
                className={`p-1 rounded-md border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                    : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-[#38BDF8] hover:border-[#38BDF8]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeZonesCount > 0 && (
              <div className="flex items-center justify-end gap-1">
                {ZONE_KEYS.map((zKey) => {
                  const zVal = item.zones?.[zKey] ?? 0;
                  if (zVal <= 0) return null;
                  return (
                    <button
                      key={zKey}
                      type="button"
                      title={`${t.boq.zones[zKey]}: ${zVal}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedZones((prev) => ({
                          ...prev,
                          [item.id]: true,
                        }));
                        onOpenLiveLink(item.id, zKey, 'pdf');
                      }}
                      className="inline-flex items-center gap-1 px-1 py-0.5 rounded text-[10px] font-mono tabular-nums border border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-slate-400 cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-xs shrink-0"
                        style={{ backgroundColor: ZONE_COLORS[zKey] }}
                      />
                      <span>{zVal}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </td>

          {/* 7. معادلة القياس والأبعاد */}
          <td className="py-2.5 px-3 min-w-[210px] max-w-[280px] space-y-1.5">
            <p
              dir="auto"
              className={`text-[11px] leading-snug font-mono ${
                resolvedSource === 'غير مكتمل'
                  ? 'text-red-600 dark:text-red-400 font-semibold'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {formulaText}
            </p>
            {item.pendingDepthPrompt &&
              item.extractedAreaSqm &&
              item.extractedAreaSqm > 0 &&
              onApplyExcavationDepth && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-wrap items-center gap-1 pt-0.5"
                >
                  <input
                    type="number"
                    step="0.05"
                    min="0.05"
                    dir="ltr"
                    value={depthInputs[item.id] ?? ''}
                    onChange={(e) =>
                      setDepthInputs((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    placeholder={lang === 'ar' ? 'العمق (م)' : 'Depth (m)'}
                    className="w-20 px-1.5 py-0.5 rounded border border-amber-500/60 bg-white dark:bg-[#090D16] font-mono tabular-nums text-[11px] text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B4E]"
                  />
                  <button
                    type="button"
                    disabled={!(parseFloat(depthInputs[item.id] ?? '') > 0)}
                    onClick={() => {
                      const d = parseFloat(depthInputs[item.id] ?? '');
                      if (d > 0) {
                        onApplyExcavationDepth(item.id, d, 'mainBuilding');
                        setDepthInputs((prev) => {
                          const next = { ...prev };
                          delete next[item.id];
                          return next;
                        });
                      }
                    }}
                    className="px-2 py-0.5 rounded bg-[#C59B4E] text-[#090D16] hover:bg-[#b58c41] disabled:opacity-40 text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {lang === 'ar' ? 'احتساب م³' : 'Apply m³'}
                  </button>
                </div>
              )}
          </td>

          {/* 8. مصدر الرقم */}
          <td className="py-2.5 px-3 whitespace-nowrap">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${sourceBadgeClass(
                resolvedSource
              )}`}
            >
              {resolvedSource}
            </span>
          </td>

          {/* 9. RATE (AED) */}
          <td className="py-2.5 px-3 text-end whitespace-nowrap">
            <input
              type="number"
              min={0}
              step="any"
              dir="ltr"
              disabled={isByOwner}
              aria-label={`${t.boq.colUnitPrice} - ${item.nameEn}`}
              value={isByOwner ? 0 : item.unitPrice}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                onUpdateUnitPrice(
                  item.id,
                  Number.isFinite(val) && val >= 0 ? val : 0
                );
              }}
              className="w-24 px-2 py-1 text-end font-mono tabular-nums text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-[#C59B4E] disabled:opacity-50"
            />
          </td>

          {/* 10. TOTAL AMOUNT (AED) */}
          <td className="py-2.5 px-3 text-end whitespace-nowrap">
            <span
              dir="ltr"
              className={`font-mono tabular-nums font-bold ${
                isByOwner
                  ? 'text-slate-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {formatAed(lineTotal)}
            </span>
          </td>

          {/* 11. الحالة — Clean: empty for normal/zero items, على المالك for by_owner, alert only on missing_dim/conflict */}
          <td className="py-2.5 px-3 whitespace-nowrap space-y-1">
            {cleanStatus.tone === 'by_owner' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleResponsibility(item.id);
                }}
                className="px-2.5 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#090D16] text-slate-700 dark:text-slate-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                {cleanStatus.text}
              </button>
            )}

            {(cleanStatus.tone === 'missing_dim' ||
              cleanStatus.tone === 'conflict') && (
              <div className="space-y-1">
                <div
                  className={`text-[11px] font-semibold ${
                    cleanStatus.tone === 'conflict'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {cleanStatus.text}
                </div>
                {!item.pendingDepthPrompt && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onResolveAudit(item.id);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3 h-3" />
                    <span>{t.boq.confirmAuditBtn}</span>
                  </button>
                )}
              </div>
            )}

            {cleanStatus.tone === 'empty' && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleResponsibility(item.id);
                }}
                title={t.boq.statusPricedBtn}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:border-[#C59B4E] hover:text-[#C59B4E] transition-opacity cursor-pointer whitespace-nowrap"
              >
                {t.boq.statusByOwnerBtn}
              </button>
            )}
          </td>

          {/* 12. رقم الصفحة المصدر */}
          <td className="py-2.5 px-3 min-w-[170px] max-w-[260px] text-[11px] text-slate-600 dark:text-slate-300 whitespace-normal break-words">
            <span
              dir="auto"
              className="font-mono font-semibold text-[#38BDF8] whitespace-normal break-words leading-snug"
            >
              {item.sourceFile.fileName} - {t.boq.pageLabel}{' '}
              {item.sourceFile.pageNumber}
            </span>
          </td>
        </tr>

        {/* Collapsible Inline 3-Zone Breakdown Sub-Row (Main Building / Annexes / Boundary Wall) */}
        {isZoneExpanded && (
          <tr className="bg-slate-50/90 dark:bg-[#090D16]/75">
            <td
              colSpan={12}
              className="px-4 py-3 border-b border-slate-200 dark:border-slate-800"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {t.boq.zones.expandZonesHint} —{' '}
                    <span dir="ltr" className="font-mono text-[#C59B4E]">
                      {displaySn}
                    </span>{' '}
                    ·{' '}
                    <span dir="ltr" className="font-mono tabular-nums">
                      ({item.quantity} {item.unit})
                    </span>
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLiveLink(item.id, 'all', 'pdf');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8] hover:bg-[#38BDF8]/20 font-semibold cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>{t.boq.liveLink.tabPdf}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenLiveLink(item.id, 'all', 'bim');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#C59B4E]/50 bg-[#C59B4E]/15 text-[#9A732B] dark:text-[#C59B4E] hover:bg-[#C59B4E]/25 font-semibold cursor-pointer"
                    >
                      <Box className="w-3 h-3" />
                      <span>{t.boq.liveLink.tabBim}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {ZONE_KEYS.map((zKey) => {
                    const color = ZONE_COLORS[zKey];
                    const zoneVal = item.zones?.[zKey] ?? 0;
                    return (
                      <div
                        key={zKey}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenLiveLink(item.id, zKey, 'pdf');
                          }}
                          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:underline cursor-pointer"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span>{t.boq.zones[zKey]}</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            dir="ltr"
                            aria-label={`${t.boq.zones[zKey]} - ${item.nameEn}`}
                            value={zoneVal}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenLiveLink(item.id, zKey, 'pdf');
                            }}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              onUpdateZoneQuantity(
                                item.id,
                                zKey,
                                Number.isFinite(parsed) && parsed >= 0
                                  ? parsed
                                  : 0
                              );
                            }}
                            className="w-24 px-2 py-1 text-end font-mono tabular-nums text-xs bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-700 rounded-md focus:outline-none focus:border-[#38BDF8]"
                          />
                          <span
                            dir="ltr"
                            className="font-mono text-[10px] text-slate-400"
                          >
                            {item.unit}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800">
      {categoriesToRender.map((cat) => {
        const catItems = items.filter((item) => item.categoryId === cat.id);
        const isExpanded = Boolean(expandedCategories[cat.id]);
        const catSubtotal = catItems.reduce(
          (sum, it) =>
            sum +
            (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
          0
        );
        const catConflicts = catItems.reduce(
          (sum, it) =>
            sum +
            (getCleanBoqStatusDisplay(it, lang).tone === 'conflict' ? 1 : 0),
          0
        );

        return (
          <div key={cat.id} id={`boq-category-${cat.id}`}>
            {/* Accordion Category Header */}
            <button
              type="button"
              onClick={() => onToggleCategory(cat.id)}
              aria-expanded={isExpanded}
              className="w-full px-4 sm:px-5 py-3 bg-slate-50/80 dark:bg-[#090D16]/70 hover:bg-slate-100 dark:hover:bg-[#090D16] flex items-center justify-between gap-4 text-start transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                {isExpanded ? (
                  <ChevronDown className="w-4 h-4 text-[#C59B4E] shrink-0" />
                ) : lang === 'ar' ? (
                  <ChevronLeft className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}

                <span
                  dir="ltr"
                  className="font-mono text-xs font-bold text-[#C59B4E] shrink-0"
                >
                  {cat.code}
                </span>

                <div className="min-w-0 flex flex-wrap items-baseline gap-x-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                    {lang === 'ar' ? cat.nameAr : cat.nameEn}
                  </span>
                  <span className="hidden md:inline text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {lang === 'ar' ? cat.nameEn : cat.nameAr}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 sm:gap-5 shrink-0 text-xs">
                {catConflicts > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span dir="ltr" className="font-mono tabular-nums">
                      {catConflicts}
                    </span>
                  </span>
                )}

                <span className="text-slate-500 dark:text-slate-400">
                  <span
                    dir="ltr"
                    className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {catItems.length}
                  </span>{' '}
                  {t.boq.itemsUnit}
                </span>

                <span
                  dir="ltr"
                  className="font-mono tabular-nums font-bold text-slate-900 dark:text-white min-w-[115px] text-end"
                >
                  AED {formatAed(catSubtotal)}
                </span>
              </div>
            </button>

            {/* Category Rows */}
            {isExpanded && (
              <div className="overflow-x-auto bg-white dark:bg-[#111827]">
                {catItems.length === 0 ? (
                  <div className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'ar'
                      ? 'لا توجد بنود مستخلصة ضمن هذا القسم حتى الآن.'
                      : 'No extracted line items in this section yet.'}
                  </div>
                ) : (
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-y border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-white dark:bg-[#111827]">
                        <th className="py-2 px-3 font-semibold text-start whitespace-nowrap">
                          {t.boq.colCode}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start min-w-[200px]">
                          {t.boq.colDescEn}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start min-w-[200px]">
                          {t.boq.colDescAr}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start whitespace-nowrap">
                          {t.boq.colUnit}
                        </th>
                        <th className="py-2 px-3 font-semibold text-end whitespace-nowrap">
                          {t.boq.colPsPc}
                        </th>
                        <th className="py-2 px-3 font-semibold text-end whitespace-nowrap">
                          {t.boq.colQty}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start min-w-[210px]">
                          {t.boq.colDimensionFormula}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start whitespace-nowrap">
                          {t.boq.colQuantitySource}
                        </th>
                        <th className="py-2 px-3 font-semibold text-end whitespace-nowrap">
                          {t.boq.colUnitPrice}
                        </th>
                        <th className="py-2 px-3 font-semibold text-end whitespace-nowrap">
                          {t.boq.colTotal}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start whitespace-nowrap">
                          {t.boq.colStatusToggle}
                        </th>
                        <th className="py-2 px-3 font-semibold text-start whitespace-nowrap">
                          {t.boq.colSourcePage}
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {cat.id === '07'
                        ? groupCategory07Rows(catItems).map((group, gIdx) => (
                            <Fragment key={group.subId ?? `rest-${gIdx}`}>
                              {group.label && (
                                <tr className="bg-slate-100/70 dark:bg-[#090D16]/60">
                                  <td
                                    colSpan={12}
                                    className="py-1.5 px-3 text-[11px] font-bold text-[#38BDF8]"
                                  >
                                    {group.label}
                                  </td>
                                </tr>
                              )}
                              {group.rows.map((item, idx) =>
                                renderItemRow(item, idx)
                              )}
                            </Fragment>
                          ))
                        : catItems.map((item, idx) => renderItemRow(item, idx))}
                    </tbody>

                    <tfoot>
                      <tr className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#090D16]/50">
                        <td
                          colSpan={9}
                          className="py-2 px-3 text-end text-xs font-bold text-slate-700 dark:text-slate-300"
                        >
                          {t.boq.sectionTotalLabel} ({cat.code})
                        </td>
                        <td className="py-2 px-3 text-end whitespace-nowrap">
                          <span
                            dir="ltr"
                            className="font-mono tabular-nums font-bold text-xs text-[#C59B4E]"
                          >
                            AED {formatAed(catSubtotal)}
                          </span>
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Overall BOQ Financial Totals Summary Bar */}
      {items.length > 0 && (
        <div className="p-4 sm:p-5 bg-slate-50/90 dark:bg-[#090D16]/90 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-xl ms-auto space-y-2 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {t.boq.subTotalExclVatLabel}
              </span>
              <span
                dir="ltr"
                className="font-mono tabular-nums font-bold text-sm text-slate-900 dark:text-white"
              >
                AED {formatAed(subTotalExcludingVat)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {t.boq.vat5Label}
              </span>
              <span
                dir="ltr"
                className="font-mono tabular-nums font-bold text-sm text-[#38BDF8]"
              >
                AED {formatAed(vatFivePercent)}
              </span>
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-4">
              <span className="font-bold text-slate-900 dark:text-white">
                {t.boq.grandTotalInclVatLabel}
              </span>
              <span
                dir="ltr"
                className="font-mono tabular-nums font-bold text-base text-[#C59B4E]"
              >
                AED {formatAed(grandTotalIncludingVat)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
