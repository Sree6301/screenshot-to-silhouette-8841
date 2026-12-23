import React from 'react'
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import { X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { Button } from './primitives'

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export function DialogContent({
  title,
  description,
  className,
  children,
  preventOutsideClose = false,
}: {
  title: string
  description?: string
  className?: string
  children: React.ReactNode
  preventOutsideClose?: boolean
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-slate-950/40 data-[state=open]:opacity-100 transition-opacity duration-150" />
      <DialogPrimitive.Content
        onInteractOutside={(event) => {
          if (preventOutsideClose) event.preventDefault()
        }}
        className={cn(
          'dialog-scroll fixed left-1/2 top-1/2 z-50 w-[min(94vw,34rem)] max-h-[90dvh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-5 sm:p-6 shadow-xl border border-[#e2e8f0] max-[600px]:top-auto max-[600px]:bottom-0 max-[600px]:left-0 max-[600px]:w-full max-[600px]:translate-x-0 max-[600px]:translate-y-0 max-[600px]:rounded-b-none max-[600px]:max-h-[92dvh] pb-[max(1.25rem,env(safe-area-inset-bottom))]',
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#e2e8f0] pb-3 mb-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-lg font-semibold text-[#0f172a] leading-snug text-balance">
              {title}
            </DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="mt-1 text-sm text-[#475569] text-pretty">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon" aria-label="Close dialog" className="shrink-0 -mt-1 -mr-1">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export const AlertDialog = AlertDialogPrimitive.Root
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger

export function AlertDialogContent({
  title,
  description,
  cancelLabel = 'Cancel',
  confirmLabel,
  confirmVariant = 'danger',
  onConfirm,
  children,
}: {
  title: string
  description: string
  cancelLabel?: string
  confirmLabel: string
  confirmVariant?: 'danger' | 'primary'
  onConfirm: () => void
  children?: React.ReactNode
}) {
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay className="fixed inset-0 z-40 bg-slate-950/40" />
      <AlertDialogPrimitive.Content className="dialog-scroll fixed left-1/2 top-1/2 z-50 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-[#e2e8f0] bg-white p-6 shadow-xl">
        <AlertDialogPrimitive.Title className="text-lg font-semibold text-[#0f172a] text-balance">
          {title}
        </AlertDialogPrimitive.Title>
        <AlertDialogPrimitive.Description className="mt-2 text-sm text-[#475569] leading-relaxed text-pretty">
          {description}
        </AlertDialogPrimitive.Description>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex items-center justify-end gap-3">
          <AlertDialogPrimitive.Cancel asChild>
            <Button variant="secondary">{cancelLabel}</Button>
          </AlertDialogPrimitive.Cancel>
          <AlertDialogPrimitive.Action asChild>
            <Button variant={confirmVariant} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </AlertDialogPrimitive.Action>
        </div>
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  )
}

export const DropdownMenu = DropdownMenuPrimitive.Root
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger

export function DropdownMenuContent({
  className,
  align = 'end',
  children,
}: {
  className?: string
  align?: 'start' | 'end' | 'center'
  children: React.ReactNode
}) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        align={align}
        sideOffset={8}
        className={cn(
          'surface-popover z-30 min-w-52 rounded-lg p-1.5 text-sm text-[#0f172a] max-h-[80dvh] overflow-y-auto dialog-scroll',
          className
        )}
      >
        {children}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  )
}

export function DropdownMenuItem({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item>) {
  return (
    <DropdownMenuPrimitive.Item
      className={cn(
        'flex min-h-9 cursor-pointer select-none items-center gap-2.5 rounded-md px-3 py-1.5 text-sm text-[#0f172a] outline-none data-[highlighted]:bg-[#f1f5f9] data-[disabled]:opacity-50 data-[disabled]:pointer-events-none',
        className
      )}
      {...props}
    />
  )
}

export const DropdownMenuSeparator = () => (
  <DropdownMenuPrimitive.Separator className="my-1 h-px bg-[#e2e8f0]" />
)

export const Tabs = TabsPrimitive.Root

export function TabsList({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#e2e8f0] bg-[#f1f5f9] p-1',
        className
      )}
    >
      {children}
    </TabsPrimitive.List>
  )
}

export function TabsTrigger({
  value,
  children,
}: {
  value: string
  children: React.ReactNode
}) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className="min-h-9 rounded-md px-3 py-1.5 text-sm font-medium text-[#475569] transition-colors duration-150 cursor-pointer hover:text-[#0f172a] data-[state=active]:bg-white data-[state=active]:text-[#0f172a] data-[state=active]:shadow-xs"
    >
      {children}
    </TabsPrimitive.Trigger>
  )
}

export const TabsContent = TabsPrimitive.Content

export function Switch({
  checked,
  onCheckedChange,
  id,
  'aria-label': ariaLabel,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  id?: string
  'aria-label'?: string
}) {
  return (
    <SwitchPrimitive.Root
      id={id}
      aria-label={ariaLabel}
      checked={checked}
      onCheckedChange={onCheckedChange}
      className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-[#94a3b8] bg-[#e2e8f0] transition-colors duration-150 data-[state=checked]:border-[#1d4ed8] data-[state=checked]:bg-[#1d4ed8]"
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-4 translate-x-1 rounded-full bg-white shadow-xs transition-transform duration-150 data-[state=checked]:translate-x-5.5" />
    </SwitchPrimitive.Root>
  )
}
