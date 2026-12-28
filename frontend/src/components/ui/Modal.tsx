import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/utils';

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  hideHeader?: boolean;
}

/**
 * Accessible modal primitive powered by Radix UI Dialog.
 * Provides role="dialog", aria-modal, labelled title/description,
 * focus trap, Escape to close, focus restoration, and body scroll lock.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  hideHeader = false,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in" />
        <Dialog.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg max-h-[90vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border-subtle bg-surface text-fg shadow-2xl focus:outline-none',
            className,
          )}
        >
          {hideHeader ? (
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
          ) : (
            <div className="modal-header">
              <div>
                <Dialog.Title className="text-lg font-bold text-fg">{title}</Dialog.Title>
                {description && (
                  <Dialog.Description className="text-xs text-fg-muted mt-0.5">
                    {description}
                  </Dialog.Description>
                )}
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close dialog"
                  className="p-1.5 rounded-lg text-fg-muted hover:text-fg hover:bg-surface-muted transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <X size={18} />
                </button>
              </Dialog.Close>
            </div>
          )}
          {hideHeader && description && (
            <Dialog.Description className="sr-only">{description}</Dialog.Description>
          )}
          <div className={hideHeader ? undefined : 'modal-body'}>{children}</div>
          {footer && <div className="modal-footer">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
