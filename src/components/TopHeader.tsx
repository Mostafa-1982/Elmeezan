import {
  Columns2,
  Cuboid,
  FileDown,
  FileSpreadsheet,
  Globe,
  Loader2,
  Moon,
  Printer,
  Sun,
} from 'lucide-react';
import type {
  Language,
  ThemeMode,
  TranslationBundle,
  WorkspaceMode,
} from '../i18n/translations';
import { AlMeezanLogo } from './AlMeezanLogo';

interface TopHeaderProps {
  t: TranslationBundle;
  lang: Language;
  theme: ThemeMode;
  workspaceMode: WorkspaceMode;
  hasItems: boolean;
  isExportingPdf: boolean;
  onChangeMode: (mode: WorkspaceMode) => void;
  onExportExcel: () => void;
  onExportPdf: () => void;
  onPrintBoq: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
}

export function TopHeader({
  t,
  lang,
  theme,
  workspaceMode,
  hasItems,
  isExportingPdf,
  onChangeMode,
  onExportExcel,
  onExportPdf,
  onPrintBoq,
  onToggleTheme,
  onToggleLang,
}: TopHeaderProps) {
  const modeItems: {
    id: WorkspaceMode;
    label: string;
    icon: typeof FileSpreadsheet;
  }[] = [
    { id: 'boq', label: t.modes.boq, icon: FileSpreadsheet },
    { id: 'bim', label: t.modes.bim, icon: Cuboid },
    { id: 'split', label: t.modes.split, icon: Columns2 },
  ];

  return (
    <header className="bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap xl:flex-nowrap items-center justify-between gap-3 lg:gap-6">
      {/* Zone 1: Brand Logo & Wordmark */}
      <div className="flex items-center gap-3 shrink-0">
        <AlMeezanLogo className="w-9 h-9 shrink-0" />
        <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          {lang === 'ar' ? (
            <>
              <span>{t.brandAr}</span>
              <span className="mx-2 text-[#C59B4E]" aria-hidden="true">
                |
              </span>
              <span
                dir="ltr"
                className="font-mono text-sm font-semibold tracking-wider text-[#C59B4E]"
              >
                {t.brandEn}
              </span>
            </>
          ) : (
            <>
              <span className="tracking-wide">{t.brandEn}</span>
              <span className="mx-2 text-[#C59B4E]" aria-hidden="true">
                |
              </span>
              <span className="text-sm font-semibold text-[#C59B4E]">
                {t.brandAr}
              </span>
            </>
          )}
        </span>
      </div>

      {/* Zone 2: Quick 3-Mode Switcher */}
      <nav
        aria-label="Workspace modes"
        className="order-3 xl:order-2 w-full xl:w-auto flex items-center justify-center p-1 bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto"
      >
        {modeItems.map((item) => {
          const Icon = item.icon;
          const active = workspaceMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeMode(item.id)}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-[#C59B4E]' : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Official Export Buttons + Theme & Language Controls */}
      <div className="order-2 xl:order-3 flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
        <button
          type="button"
          disabled={!hasItems}
          onClick={onExportExcel}
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
          <span>{t.exports.exportExcel}</span>
        </button>

        <button
          type="button"
          disabled={!hasItems || isExportingPdf}
          onClick={onExportPdf}
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-[#C59B4E]/60 bg-[#C59B4E]/15 text-[#9A732B] dark:text-[#C59B4E] hover:bg-[#C59B4E]/25 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isExportingPdf ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <FileDown className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{isExportingPdf ? t.exports.exportingPdf : t.exports.exportPdf}</span>
        </button>

        <button
          type="button"
          disabled={!hasItems}
          onClick={onPrintBoq}
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8] hover:bg-[#38BDF8]/20 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5 shrink-0" />
          <span>{t.exports.printBoq}</span>
        </button>

        <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:block" />

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? t.theme.toLight : t.theme.toDark}
          aria-label={theme === 'dark' ? t.theme.toLight : t.theme.toDark}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] text-slate-700 dark:text-slate-200 hover:border-[#C59B4E] hover:text-[#C59B4E] transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#090D16] text-xs font-mono font-semibold text-slate-700 dark:text-slate-200 hover:border-[#38BDF8] hover:text-[#38BDF8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span>{t.langToggle}</span>
        </button>
      </div>
    </header>
  );
}
