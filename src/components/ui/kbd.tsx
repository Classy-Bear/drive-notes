import * as React from 'react';
import { cn } from '@/lib/utils';

export const Kbd: React.FC<React.HTMLAttributes<HTMLElement>> = ({ className, ...props }) => (
  <kbd
    className={cn(
      'inline-flex items-center justify-center rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground',
      className
    )}
    {...props}
  />
);
