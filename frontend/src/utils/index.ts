import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(cents: number | null | undefined, currency = 'usd'): string {
  const safeCents = typeof cents === 'number' && Number.isFinite(cents) ? cents : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(safeCents / 100);
}

/**
 * Strictly parse a human-entered USD dollar input (e.g. "10.55" or 10) into integer minor units (cents).
 * Rejects > 2 decimal places or non-numeric strings without silent rounding.
 */
export function parseUsdInputToCentsStrict(input: string | number): number {
  const raw = String(input ?? '').trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) {
    throw new Error('Enter a valid non-negative USD amount (e.g. 25.00).');
  }
  const [wholePart, fracPart = ''] = raw.split('.');
  if (fracPart.length > 2) {
    throw new Error('USD amounts cannot have more than 2 decimal places.');
  }
  const paddedFrac = fracPart.padEnd(2, '0');
  return Number(wholePart) * 100 + Number(paddedFrac);
}

export function formatCentsAsInput(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return '';
  return (cents / 100).toFixed(2);
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export function formatRelativeTime(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 30) return `${diffD}d ago`;
  return formatDate(dateStr);
}

export function getStatusColor(status: string): string {
  const colors: Record<string, string> = {
    active: 'badge-green', draft: 'badge-gray', paused: 'badge-yellow', archived: 'badge-red',
    in_progress: 'badge-blue', delivered: 'badge-purple', confirmed: 'badge-green',
    released: 'badge-green', paid_out: 'badge-green', disputed: 'badge-red',
    cancelled: 'badge-gray', refunded: 'badge-red', pending_payment: 'badge-yellow',
    awaiting_payment: 'badge-yellow', failed: 'badge-red',
    open: 'badge-yellow', under_review: 'badge-blue',
    resolved_refund: 'badge-green', resolved_release: 'badge-green', resolved_partial: 'badge-green',
  };
  return colors[status] || 'badge-gray';
}

export interface RefundStatusMeta {
  code: 'NONE' | 'PENDING_STRIPE_REFUND' | 'REFUNDED' | 'FAILED' | 'UNKNOWN';
  label: string;
  description: string;
  badgeClass: string;
  textClass: string;
  isComplete: boolean;
}

/**
 * Maps backend OrderResponse.refundStatus to honest user-facing copy.
 * Never reports a refund as complete unless the backend confirms REFUNDED.
 */
export function getRefundStatusMeta(status?: string | null): RefundStatusMeta {
  const normalized = (status ?? '').trim().toUpperCase();
  switch (normalized) {
    case 'NONE':
      return {
        code: 'NONE',
        label: 'No refund',
        description: 'No refund has been requested for this order.',
        badgeClass: 'badge-gray',
        textClass: 'text-slate-600 dark:text-slate-400',
        isComplete: false,
      };
    case 'PENDING_STRIPE_REFUND':
      return {
        code: 'PENDING_STRIPE_REFUND',
        label: 'Refund pending',
        description: 'Refund approved and being sent to your card; this can take several business days.',
        badgeClass: 'badge-yellow',
        textClass: 'text-amber-700 dark:text-amber-400',
        isComplete: false,
      };
    case 'REFUNDED':
      return {
        code: 'REFUNDED',
        label: 'Refunded',
        description: 'Refund confirmed by Stripe.',
        badgeClass: 'badge-green',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        isComplete: true,
      };
    case 'FAILED':
      return {
        code: 'FAILED',
        label: 'Refund failed',
        description: 'Refund failed, retry needed.',
        badgeClass: 'badge-red',
        textClass: 'text-red-700 dark:text-red-400',
        isComplete: false,
      };
    default:
      return {
        code: 'UNKNOWN',
        label: 'Status unavailable',
        description: 'Refund settlement status is unavailable.',
        badgeClass: 'badge-gray',
        textClass: 'text-slate-600 dark:text-slate-400',
        isComplete: false,
      };
  }
}

export function getInitials(name: string): string {
  return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

/**
 * Normalizes an uploaded or remote media URL.
 * Converts relative paths like /uploads/avatars/... into absolute URLs pointing to the backend.
 */
export function getMediaUrl(path?: string | null): string {
  if (!path) return '';
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:') ||
    path.startsWith('blob:')
  ) {
    return path;
  }
  const apiUrl = import.meta.env.VITE_API_URL || '';
  if (apiUrl && apiUrl.startsWith('http')) {
    const backendOrigin = apiUrl.replace(/\/api\/v1\/?$/, '').replace(/\/api\/?$/, '');
    return `${backendOrigin}${path.startsWith('/') ? '' : '/'}${path}`;
  }
  return path;
}
