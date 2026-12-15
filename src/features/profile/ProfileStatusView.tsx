import { Ban, BadgeCheck, Clock, Plus, Receipt, ShieldCheck, XCircle } from 'lucide-react'
import { Link } from 'react-router'
import { formatPhone } from '@/features/auth/phone'
import { PointsSummaryCard } from '@/features/points/PointsSummaryCard'
import { useCanRegisterSales } from '@/features/sales/useCanRegisterSales'
import type { Profile } from './types'

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{value}</dd>
    </div>
  )
}

function ProfileData({ profile, roleName }: { profile: Profile; roleName?: string }) {
  return (
    <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4">
      <DataRow label="Nombre" value={profile.full_name} />
      <DataRow label="CI" value={profile.ci} />
      <DataRow label="Celular" value={formatPhone(profile.phone)} />
      <DataRow label="Ciudad" value={profile.city} />
      {roleName && <DataRow label="Participa como" value={roleName} />}
    </dl>
  )
}

/** Lo que ve el usuario según el estado de aprobación de su perfil. */
export function ProfileStatusView({
  profile,
  roleName,
  isAdmin,
}: {
  profile: Profile
  roleName?: string
  isAdmin: boolean
}) {
  if (profile.status === 'aprobado') {
    const firstName = profile.full_name.split(/\s+/)[0]
    return (
      <div className="space-y-6">
        <div>
          <BadgeCheck className="size-8 text-emerald-600" aria-hidden />
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">¡Hola, {firstName}!</h1>
          <p className="mt-1 text-sm text-slate-600">Tu cuenta está aprobada en GREE Capacita.</p>
        </div>
        <div className="rounded-xl bg-gree-blue p-5 text-white">
          <p className="text-xs tracking-wide text-white/70 uppercase">Tu código de socio</p>
          <p className="mt-1 font-mono text-3xl font-bold tracking-wider">{profile.member_code}</p>
        </div>
        <PointsSummaryCard userId={profile.id} level={profile.level} />
        <SalesLinks />
        {isAdmin && (
          <Link
            to="/admin"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-blue px-4 py-3.5 text-base font-semibold text-white active:opacity-90"
          >
            <ShieldCheck className="size-5" aria-hidden />
            Panel Mainter
          </Link>
        )}
        <ProfileData profile={profile} roleName={roleName} />
      </div>
    )
  }

  const views = {
    pendiente: {
      icon: <Clock className="size-8 text-gree-orange" aria-hidden />,
      title: 'Tu cuenta está pendiente de aprobación',
      text: 'Mainter Proyectos revisará tus datos. Cuando te aprueben, al abrir la app verás tu código de socio.',
    },
    rechazado: {
      icon: <XCircle className="size-8 text-red-600" aria-hidden />,
      title: 'Tu solicitud no fue aprobada',
      text: 'Si crees que es un error, comunícate con Mainter Proyectos.',
    },
    suspendido: {
      icon: <Ban className="size-8 text-red-600" aria-hidden />,
      title: 'Tu cuenta está suspendida',
      text: 'Mientras esté suspendida no puedes usar el programa. Comunícate con Mainter Proyectos.',
    },
  } as const
  const v = views[profile.status]

  return (
    <div className="space-y-6">
      <div>
        {v.icon}
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">{v.title}</h1>
        <p className="mt-1 text-sm text-slate-600">{v.text}</p>
      </div>
      {profile.status_reason && profile.status !== 'pendiente' && (
        <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
          <span className="font-medium">Motivo: </span>
          {profile.status_reason}
        </p>
      )}
      <ProfileData profile={profile} roleName={roleName} />
    </div>
  )
}

/** Botón principal para registrar ventas (solo si el tipo de usuario puede). */
function SalesLinks() {
  const canRegister = useCanRegisterSales()
  if (!canRegister) return null
  return (
    <div className="space-y-2">
      <Link
        to="/ventas/nueva"
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-orange px-4 py-4 text-lg font-semibold text-white active:opacity-90"
      >
        <Plus className="size-6" aria-hidden />
        REGISTRAR VENTA
      </Link>
      <Link
        to="/ventas"
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3.5 font-semibold text-slate-700"
      >
        <Receipt className="size-5" aria-hidden />
        Mis ventas
      </Link>
    </div>
  )
}
