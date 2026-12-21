import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Unhandled UI error:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      if (this.state.message.startsWith('{')) {
        try {
          const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string };
          friendlyMessage = parsed.error || `Permission or database error during ${parsed.operationType || 'request'}.`;
        } catch {
          // keep original
        }
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1117] px-6">
          <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111820] p-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/50 text-[#C2362B] dark:text-[#E86358]">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 break-words">
              {friendlyMessage}
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#0F6B4D] dark:bg-[#1FA879] px-4 py-2.5 text-sm font-medium text-white dark:text-[#0B1117] hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="h-4 w-4" />
              Reload application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
