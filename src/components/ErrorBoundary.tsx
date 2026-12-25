import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[TIM TECH HUB ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              TIM TECH HUB — Đã gặp sự cố hiển thị
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Ứng dụng đã chặn lỗi để tránh màn hình trắng. Vui lòng tải lại trang hoặc kiểm tra trạng thái API.
            </p>
            <p className="text-xs font-mono text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#0B1E3B] dark:bg-blue-600 text-white px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
