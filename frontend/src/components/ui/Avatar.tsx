import { useState, useEffect } from 'react';
import { cn, getInitials, getMediaUrl } from '@/utils';

export interface AvatarProps {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeMap = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-base',
};

export function Avatar({ src, name, size = 'md', className }: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={getMediaUrl(src)}
        alt={name}
        onError={() => setFailed(true)}
        className={cn('rounded-full object-cover shrink-0 ring-1 ring-border-subtle', sizeMap[size], className)}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={cn(
        'rounded-full bg-primary-100 dark:bg-primary-950 text-primary-700 dark:text-primary-300 font-bold flex items-center justify-center shrink-0',
        sizeMap[size],
        className,
      )}
    >
      {getInitials(name || 'U')}
    </div>
  );
}
