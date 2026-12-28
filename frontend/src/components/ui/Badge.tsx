import type { HTMLAttributes } from 'react';
import { cn } from '@/utils';

export type BadgeVariant = 'gray' | 'green' | 'yellow' | 'red' | 'blue' | 'purple';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const badgeVariantClasses: Record<BadgeVariant, string> = {
  gray: 'badge-gray',
  green: 'badge-green',
  yellow: 'badge-yellow',
  red: 'badge-red',
  blue: 'badge-blue',
  purple: 'badge-purple',
};

export function Badge({ className, variant = 'gray', ...props }: BadgeProps) {
  return <span className={cn(badgeVariantClasses[variant], className)} {...props} />;
}
