import { AlertTriangle, RotateCw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error.message, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-2xl border border-negative/25 bg-surface p-6 shadow-card">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-negative" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">
                {this.props.fallbackTitle ?? 'Something went wrong rendering this section'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">{this.state.error.message}</p>
              <Button
                className="mt-4"
                onClick={() => this.setState({ error: null })}
              >
                <RotateCw size={13} /> Retry
              </Button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
