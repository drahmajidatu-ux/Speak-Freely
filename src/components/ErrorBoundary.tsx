import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function parseErrorMessage(error: Error | null): string {
  if (!error) return 'An unexpected error occurred. Please reload the page.';
  try {
    const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
    if (typeof parsed?.error === 'string') {
      if (parsed.error.toLowerCase().includes('quota exceeded')) {
        return 'The database daily free-tier limit has been reached. Quota resets daily at midnight Pacific time.';
      }
      if (parsed.error.toLowerCase().includes('insufficient permissions')) {
        return 'Access to this resource was denied. Please check your permissions or sign in as an authorised administrator.';
      }
      return parsed.error;
    }
  } catch {
    // Not JSON; fall through to plain message
  }
  return error.message || 'An unexpected error occurred.';
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: parseErrorMessage(error),
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application error boundary caught:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 text-center shadow-sm">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-700 border border-red-200">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-display text-xl font-bold text-navy-900">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-navy-900 px-5 text-sm font-semibold text-white hover:bg-navy-800 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
