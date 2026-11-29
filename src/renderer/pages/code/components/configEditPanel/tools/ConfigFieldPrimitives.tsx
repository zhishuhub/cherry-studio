import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@cherrystudio/ui'
import { cn } from '@renderer/utils/style'

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 flex-1', className)}>
      <span className="mb-1 block text-[10px] text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

export interface ConfigSelectOption {
  value: string
  label: string
}

const UNSET_SELECT_VALUE = '__cherry_unset__'

/** Keeps a saved value pickable (and shown) when the option list lacks it: a select renders blank otherwise. */
export function withCurrentOption(options: ConfigSelectOption[], value: string | undefined): ConfigSelectOption[] {
  return value && !options.some((option) => option.value === value) ? [{ value, label: value }, ...options] : options
}

interface ConfigSelectProps {
  ariaLabel: string
  value?: string
  placeholder?: string
  options: ConfigSelectOption[]
  unsetLabel?: string
  onChange: (value: string | undefined) => void
}

/** The select behind `ConfigSelectField`, for places that label it themselves. */
export function ConfigSelect({ ariaLabel, value, placeholder, options, unsetLabel, onChange }: ConfigSelectProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const selectOptions = unsetLabel ? [{ value: UNSET_SELECT_VALUE, label: unsetLabel }, ...options] : options

  useEffect(() => {
    if (!open) return undefined

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) return
      setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [open])

  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      value={value ?? (unsetLabel ? UNSET_SELECT_VALUE : undefined)}
      onValueChange={(nextValue) => {
        onChange(nextValue === UNSET_SELECT_VALUE ? undefined : nextValue)
        setOpen(false)
      }}>
      <SelectTrigger ref={triggerRef} size="sm" className="h-8 w-full" aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent ref={contentRef}>
        {selectOptions.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function ConfigSelectField({
  label,
  className,
  ...select
}: Omit<ConfigSelectProps, 'ariaLabel'> & { label: string; className?: string }) {
  return (
    <Field label={label} className={cn('max-w-56 flex-none', className)}>
      <ConfigSelect ariaLabel={label} {...select} />
    </Field>
  )
}
