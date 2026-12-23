import React from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/utils'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon'

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1d4ed8] text-white border border-transparent hover:bg-[#1e40af] active:scale-[0.98]',
  secondary:
    'bg-white text-[#0f172a] border border-[#cbd5e1] hover:bg-[#f1f5f9] active:scale-[0.98]',
  ghost:
    'bg-transparent text-[#334155] border border-transparent hover:bg-[#f1f5f9] active:scale-[0.98]',
  danger:
    'bg-[#b91c1c] text-white border border-transparent hover:bg-[#991b1b] active:scale-[0.98]',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-sm gap-1.5',
  md: 'min-h-10 px-4 text-sm gap-2',
  lg: 'min-h-11 px-5 text-base gap-2',
  icon: 'size-10 p-0 justify-center',
}

export function buttonVariants({
  variant = 'secondary',
  size = 'md',
  className,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  className?: string
} = {}) {
  return cn(
    'inline-flex items-center justify-center rounded-lg font-medium select-none transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none whitespace-nowrap',
    variantClasses[variant],
    sizeClasses[size],
    className
  )
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  isLoading?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'secondary', size = 'md', isLoading = false, type = 'button', onClick, children, ...props }, ref) => {
    const isAriaDisabled = props['aria-disabled'] === true || props['aria-disabled'] === 'true'
    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isLoading || isAriaDisabled) {
        event.preventDefault()
        return
      }
      onClick?.(event)
    }

    return (
      <button
        ref={ref}
        type={type}
        {...props}
        aria-busy={isLoading || props['aria-busy'] || undefined}
        aria-disabled={isLoading || isAriaDisabled || undefined}
        onClick={handleClick}
        className={buttonVariants({ variant, size, className })}
      >
        {isLoading && <Loader2 className="size-4 animate-spin shrink-0" aria-hidden="true" />}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full min-h-10 rounded-lg border border-[#94a3b8] bg-white px-3 py-2 text-base sm:text-sm text-[#0f172a] placeholder:text-[#64748b] transition-colors duration-150 hover:border-[#64748b] read-only:bg-[#f8fafc] read-only:text-[#475569] disabled:bg-[#f1f5f9] disabled:text-[#64748b]',
        className
      )}
      {...props}
    />
  )
)
Input.displayName = 'Input'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'w-full min-h-[88px] rounded-lg border border-[#94a3b8] bg-white px-3 py-2 text-base sm:text-sm text-[#0f172a] placeholder:text-[#64748b] transition-colors duration-150 hover:border-[#64748b] resize-y',
        className
      )}
      {...props}
    />
  )
)
Textarea.displayName = 'Textarea'

export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'w-full min-h-10 rounded-lg border border-[#94a3b8] bg-white px-3 py-2 text-base sm:text-sm text-[#0f172a] transition-colors duration-150 hover:border-[#64748b]',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
)
NativeSelect.displayName = 'NativeSelect'

export function FieldLabel({
  htmlFor,
  required,
  children,
  hint,
  hintId,
}: {
  htmlFor: string
  required?: boolean
  children: React.ReactNode
  hint?: string
  hintId?: string
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-[#0f172a]">
        {children}
        {required && (
          <span className="text-[#b91c1c] ml-1" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {hint && (
        <p id={hintId} className="text-xs text-[#475569]">
          {hint}
        </p>
      )}
    </div>
  )
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  return (
    <p id={id} role={message ? 'alert' : undefined} className="min-h-5 text-xs text-[#b91c1c] mt-1">
      {message ?? ''}
    </p>
  )
}

export type BadgeTone = 'neutral' | 'blue' | 'green' | 'amber' | 'red'

const badgeClasses: Record<BadgeTone, string> = {
  neutral: 'bg-[#f1f5f9] text-[#334155] border-[#e2e8f0]',
  blue: 'bg-[#eff6ff] text-[#1e40af] border-[#bfdbfe]',
  green: 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0]',
  amber: 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]',
  red: 'bg-[#fef2f2] text-[#991b1b] border-[#fecaca]',
}

export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: BadgeTone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        badgeClasses[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

export function Card({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return <div className={cn('surface-card', className)}>{children}</div>
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-[#e2e8f0]', className)} aria-hidden="true" />
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#cbd5e1] bg-white px-6 py-12 text-center">
      <div className="mb-3 flex size-11 items-center justify-center rounded-lg bg-[#f1f5f9] text-[#475569]">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[#0f172a] text-balance">{title}</h3>
      <p className="mt-1.5 max-w-[48ch] text-sm text-[#475569] text-pretty">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
