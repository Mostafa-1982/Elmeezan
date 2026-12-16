import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    const raw = error.message || '';
    const isQuotaError = raw.toLowerCase().includes('quota exceeded');
    const isPermissionError =
      raw.includes('Missing or insufficient permissions') ||
      raw.includes('operationType');

    let friendly = 'حدث خطأ غير متوقع في واجهة المنصة.';
    if (isQuotaError) {
      friendly =
        'تم تجاوز الحصة اليومية المجانية لقاعدة البيانات. يتم تجديد الحصة يومياً.';
    } else if (isPermissionError) {
      friendly =
        'تعذر تنفيذ العملية بسبب قيود الصلاحيات في قاعدة البيانات.';
    }

    return {
      hasError: true,
      errorMessage: friendly,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                تنبيه النظام الهندسي
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <div className="pt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#090D16] bg-[#C59B4E] rounded-lg hover:bg-[#b58c41] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>إعادة تحميل المنصة</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
