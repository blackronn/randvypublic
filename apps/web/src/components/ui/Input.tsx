'use client';
import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, icon, ...rest }, ref) => (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-sm font-medium text-ink-mid">{label}</label>}
      <div className="relative">
        {icon && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-dim">{icon}</span>}
        <input
          ref={ref}
          className={cn(
            'h-11 w-full rounded-lg border border-border bg-white px-3 text-sm text-ink',
            'placeholder:text-ink-dim',
            'focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20',
            'disabled:bg-surface-low disabled:opacity-60',
            icon && 'pl-10',
            error && 'border-danger focus:border-danger focus:ring-danger/20',
            className,
          )}
          {...rest}
        />
      </div>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  ),
);
Input.displayName = 'Input';
