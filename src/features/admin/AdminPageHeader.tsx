import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** Encabezado común de las pantallas del panel Mainter. */
export function AdminPageHeader({
  title,
  subtitle,
  back = { to: '/admin', label: 'Panel Mainter' },
}: {
  title: string
  subtitle?: ReactNode
  back?: { to: string; label: string }
}) {
  return (
    <div>
      <Link to={back.to} className="inline-flex items-center gap-1 text-sm font-medium text-slate-600">
        <ArrowLeft className="size-4" aria-hidden />
        {back.label}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
    </div>
  )
}
