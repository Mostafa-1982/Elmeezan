import { Fragment } from 'react';
import type { Language } from '../i18n/translations';
import { resolveDisplayProjectMetadata } from '../services/reportExport';
import {
  BOQ_CATEGORIES,
  FINISHING_SUBSECTIONS,
  isLumpSumDuplicateExempt,
  type BoqItem,
  type ProjectMetadata,
} from '../types/boq';
import { formatAed } from './BoqCategoryAccordion';

interface BoqPrintSheetProps {
  items: BoqItem[];
  lang: Language;
  projectMetadata: ProjectMetadata;
}

function statusArabic(item: BoqItem): string {
  if (item.responsibility === 'by_owner' || item.auditStatus === 'by_owner') {
    return 'على المالك';
  }
  switch (item.auditStatus) {
    case 'needs_audit':
      return 'يحتاج تدقيق';
    case 'estimated':
      return 'تقديري';
    case 'priced':
    default:
      return 'مسعّر';
  }
}

export function BoqPrintSheet({
  items,
  lang,
  projectMetadata,
}: BoqPrintSheetProps) {
  const meta = resolveDisplayProjectMetadata(projectMetadata);

  const subTotalExcludingVat = items.reduce(
    (sum, it) =>
      sum + (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
    0
  );
  const vatFivePercent = subTotalExcludingVat * 0.05;
  const grandTotalIncludingVat = subTotalExcludingVat + vatFivePercent;

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="hidden print:block bg-white text-slate-900 p-4 text-xs"
    >
      {/* Neutral BOQ Document Title */}
      <div className="border border-slate-400 bg-slate-50 px-4 py-2.5 mb-3 flex items-center justify-between">
        <h1 className="text-base font-bold text-slate-900">
          BILL OF QUANTITIES (BOQ) | جدول الكميات الهندسية
        </h1>
        <span dir="ltr" className="font-mono text-[11px] font-semibold text-slate-700">
          CURRENCY: AED · VAT: 5%
        </span>
      </div>

      {/* Project Metadata Table ONLY (No contractor company name or logo) */}
      <table className="w-full border-collapse border border-slate-400 mb-4 text-xs">
        <tbody>
          <tr>
            <th className="border border-slate-300 bg-slate-100 px-3 py-1.5 text-start font-bold w-44">
              اسم العميل
            </th>
            <td className="border border-slate-300 px-3 py-1.5 font-semibold">
              {meta.clientName}
            </td>
          </tr>
          <tr>
            <th className="border border-slate-300 bg-slate-100 px-3 py-1.5 text-start font-bold">
              اسم الاستشاري
            </th>
            <td className="border border-slate-300 px-3 py-1.5">
              {meta.consultantName}
            </td>
          </tr>
          <tr>
            <th className="border border-slate-300 bg-slate-100 px-3 py-1.5 text-start font-bold">
              بيان المشروع
            </th>
            <td className="border border-slate-300 px-3 py-1.5">
              {meta.projectDescription}
            </td>
          </tr>
          <tr>
            <th className="border border-slate-300 bg-slate-100 px-3 py-1.5 text-start font-bold">
              تاريخ الإصدار
            </th>
            <td dir="ltr" className="border border-slate-300 px-3 py-1.5 font-mono text-start">
              {meta.issueDate}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Exact 12-Column BOQ Table */}
      <table className="w-full border-collapse border border-slate-400 text-[10.5px]">
        <thead>
          <tr className="bg-slate-900 text-white">
            <th className="border border-slate-500 px-2 py-1.5 text-start">SN</th>
            <th className="border border-slate-500 px-2 py-1.5 text-start">
              DESCRIPTION (English)
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-start">
              الوصف (عربي)
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-center">UNIT</th>
            <th className="border border-slate-500 px-2 py-1.5 text-end">
              P.S / P.C Rate (AED)
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-end">QTY</th>
            <th className="border border-slate-500 px-2 py-1.5 text-start">
              معادلة القياس والأبعاد
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-center">
              مصدر الرقم
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-end">
              RATE (AED)
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-end">
              TOTAL AMOUNT (AED)
            </th>
            <th className="border border-slate-500 px-2 py-1.5 text-center">الحالة</th>
            <th className="border border-slate-500 px-2 py-1.5 text-start">
              رقم الصفحة المصدر
            </th>
          </tr>
        </thead>
        <tbody>
          {BOQ_CATEGORIES.map((cat) => {
            const catItems = items.filter((it) => it.categoryId === cat.id);
            if (catItems.length === 0) return null;

            const catSubtotal = catItems.reduce(
              (s, it) =>
                s + (it.responsibility === 'by_owner' ? 0 : it.quantity * it.unitPrice),
              0
            );

            const renderRow = (item: BoqItem, idx: number) => {
              const isByOwner = item.responsibility === 'by_owner';
              const lineTotal = isByOwner ? 0 : item.quantity * item.unitPrice;
              const isDuplicateAlert =
                !isLumpSumDuplicateExempt(item.unit, item.quantity) &&
                Boolean(
                  item.possibleDuplicate ||
                    (item.conflicts.length > 0 && item.auditStatus === 'needs_audit')
                );
              const formulaText =
                item.dimensionFormula?.trim() ||
                item.missingDimensionNote?.trim() ||
                '—';
              const sourceText = item.quantitySource || 'بُعد مكتوب';

              return (
                <tr key={item.id} className="break-inside-avoid">
                  <td dir="ltr" className="border border-slate-300 px-2 py-1 font-mono">
                    {item.code || `${cat.code}.${String(idx + 1).padStart(2, '0')}`}
                  </td>
                  <td dir="ltr" className="border border-slate-300 px-2 py-1">
                    <div>{item.nameEn}</div>
                    {isDuplicateAlert && (
                      <div dir="rtl" className="text-[9.5px] font-bold text-amber-700 mt-0.5">
                        احتمال تكرار - راجع المرجع
                      </div>
                    )}
                  </td>
                  <td dir="rtl" className="border border-slate-300 px-2 py-1">
                    {item.nameAr}
                  </td>
                  <td dir="ltr" className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {item.unit}
                  </td>
                  <td dir="ltr" className="border border-slate-300 px-2 py-1 text-end font-mono">
                    {item.psPcRate !== null ? formatAed(item.psPcRate) : '—'}
                  </td>
                  <td dir="ltr" className="border border-slate-300 px-2 py-1 text-end font-mono">
                    {item.quantity}
                  </td>
                  <td dir="auto" className="border border-slate-300 px-2 py-1 font-mono text-[10px]">
                    {formulaText}
                  </td>
                  <td dir="rtl" className="border border-slate-300 px-2 py-1 text-center font-semibold">
                    {sourceText}
                  </td>
                  <td dir="ltr" className="border border-slate-300 px-2 py-1 text-end font-mono">
                    {isByOwner ? '0.00' : formatAed(item.unitPrice)}
                  </td>
                  <td dir="ltr" className="border border-slate-300 px-2 py-1 text-end font-mono font-bold">
                    {formatAed(lineTotal)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-center">
                    {statusArabic(item)}
                  </td>
                  <td
                    dir="auto"
                    className="border border-slate-300 px-2 py-1 font-mono text-[10px] whitespace-normal break-words"
                  >
                    {item.sourceFile.fileName} - ص {item.sourceFile.pageNumber}
                  </td>
                </tr>
              );
            };

            return (
              <Fragment key={cat.id}>
                <tr className="bg-slate-200 font-bold break-after-avoid">
                  <td colSpan={12} className="border border-slate-400 px-2.5 py-1.5">
                    <span dir="ltr" className="font-mono me-2">
                      {cat.code}
                    </span>
                    {cat.nameEn} | {cat.nameAr}
                  </td>
                </tr>
                {cat.id === '07' ? (
                  <>
                    {FINISHING_SUBSECTIONS.map((sub) => {
                      const subRows = catItems.filter(
                        (it) => it.subCategory === sub.id
                      );
                      if (subRows.length === 0) return null;
                      return (
                        <Fragment key={sub.id}>
                          <tr className="bg-slate-100 font-semibold">
                            <td
                              colSpan={12}
                              className="border border-slate-300 px-3 py-1 text-slate-700"
                            >
                              {sub.nameEn} | {sub.nameAr}
                            </td>
                          </tr>
                          {subRows.map((it, idx) => renderRow(it, idx))}
                        </Fragment>
                      );
                    })}
                    {catItems
                      .filter(
                        (it) =>
                          it.subCategory !== '7.1' &&
                          it.subCategory !== '7.2' &&
                          it.subCategory !== '7.3'
                      )
                      .map((it, idx) => renderRow(it, idx))}
                  </>
                ) : (
                  catItems.map((it, idx) => renderRow(it, idx))
                )}
                <tr className="bg-slate-50 font-bold">
                  <td
                    colSpan={9}
                    className="border border-slate-300 px-2.5 py-1.5 text-end"
                  >
                    Section {cat.code} Subtotal | إجمالي القسم {cat.code}
                  </td>
                  <td
                    dir="ltr"
                    className="border border-slate-300 px-2 py-1.5 text-end font-mono"
                  >
                    AED {formatAed(catSubtotal)}
                  </td>
                  <td colSpan={2} className="border border-slate-300" />
                </tr>
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-bold">
            <td colSpan={9} className="border border-slate-400 px-2.5 py-1.5 text-end">
              SUB TOTAL EXCLUDING VAT · المجموع الفرعي قبل الضريبة
            </td>
            <td dir="ltr" className="border border-slate-400 px-2 py-1.5 text-end font-mono">
              AED {formatAed(subTotalExcludingVat)}
            </td>
            <td colSpan={2} className="border border-slate-400" />
          </tr>
          <tr className="bg-slate-50 font-bold">
            <td colSpan={9} className="border border-slate-400 px-2.5 py-1.5 text-end">
              VAT 5% · ضريبة القيمة المضافة 5%
            </td>
            <td dir="ltr" className="border border-slate-400 px-2 py-1.5 text-end font-mono">
              AED {formatAed(vatFivePercent)}
            </td>
            <td colSpan={2} className="border border-slate-400" />
          </tr>
          <tr className="bg-amber-50 font-bold text-xs">
            <td colSpan={9} className="border border-slate-400 px-2.5 py-2 text-end">
              GRAND TOTAL INCLUDING 5% VAT · الإجمالي النهائي شامل ضريبة 5%
            </td>
            <td dir="ltr" className="border border-slate-400 px-2 py-2 text-end font-mono">
              AED {formatAed(grandTotalIncludingVat)}
            </td>
            <td colSpan={2} className="border border-slate-400" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
