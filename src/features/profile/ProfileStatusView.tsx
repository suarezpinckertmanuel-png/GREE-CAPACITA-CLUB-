import { Ban, Clock, XCircle } from 'lucide-react'
import { formatPhone } from '@/features/auth/phone'
import type { Profile } from './types'

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{value}</dd>
    </div>
  )
}

export function ProfileData({ profile, roleName }: { profile: Profile; roleName?: string }) {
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

/** Lo que ve un usuario cuya cuenta aún no está aprobada (pendiente, rechazada o suspendida). */
export function ProfileStatusView({
  profile,
  roleName,
}: {
  profile: Profile
  roleName?: string
}) {
  // Los aprobados ven el inicio (Dashboard), no esta vista.
  if (profile.status === 'aprobado') return null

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
