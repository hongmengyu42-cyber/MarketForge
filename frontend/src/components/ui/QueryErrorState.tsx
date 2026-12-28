import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export interface QueryErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

export function QueryErrorState({
  title = 'Unable to load data',
  description = 'Something went wrong while fetching this view. Please try again.',
  onRetry,
  className = '',
}: QueryErrorStateProps) {
  return (
    <div
      role="alert"
      className={`rounded-2xl border border-border-subtle bg-surface p-8 text-center space-y-3 ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
        <AlertTriangle size={24} aria-hidden="true" />
      </div>
      <h3 className="text-base font-bold text-fg">{title}</h3>
      <p className="text-sm text-fg-muted max-w-sm mx-auto">{description}</p>
      {onRetry && (
        <div className="pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}
    </div>
  );
}
