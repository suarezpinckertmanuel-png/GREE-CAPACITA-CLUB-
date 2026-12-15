import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const inputClass =
  'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3.5 text-base outline-none focus:border-gree-blue focus:ring-2 focus:ring-gree-blue/20'

export function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string
  label: string
  help?: string
  error?: string | null
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {(error || help) && (
        <p className={cn('mt-1.5 text-xs', error ? 'text-red-600' : 'text-slate-500')}>{error ?? help}</p>
      )}
    </div>
  )
}
