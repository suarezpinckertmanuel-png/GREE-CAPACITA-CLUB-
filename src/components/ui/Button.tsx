import type { ButtonHTMLAttributes } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger'
  loading?: boolean
}

const variants = {
  primary: 'bg-gree-orange text-white disabled:bg-slate-300',
  secondary: 'bg-gree-blue text-white disabled:bg-slate-300',
  outline: 'border border-slate-300 bg-white text-slate-700 disabled:text-slate-400',
  danger: 'bg-red-600 text-white disabled:bg-slate-300',
}

export function Button({ variant = 'primary', loading = false, className, children, disabled, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3.5 text-base font-semibold transition-opacity active:opacity-90 disabled:cursor-not-allowed',
        variants[variant],
        className,
      )}
    >
      {loading && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}
