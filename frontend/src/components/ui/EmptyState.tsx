import type { ReactNode } from 'react';
import { cn } from '@/utils';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'bg-surface border border-dashed border-border-subtle rounded-2xl p-10 text-center space-y-3',
        className,
      )}
    >
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-surface-muted text-fg-muted flex items-center justify-center mx-auto">
          {icon}
        </div>
      )}
      <div className="space-y-1">
        <h3 className="text-base font-bold text-fg">{title}</h3>
        {description && (
          <p className="text-sm text-fg-muted max-w-md mx-auto leading-relaxed">{description}</p>
        )}
      </div>
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
