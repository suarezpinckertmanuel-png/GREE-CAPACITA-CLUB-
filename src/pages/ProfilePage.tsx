import { Award, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Spinner } from '@/components/ui/Spinner'
import { SignOutButton } from '@/features/auth/SignOutButton'
import { levelLabels } from '@/features/points/types'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { ProfileData } from '@/features/profile/ProfileStatusView'
import { useRoleName } from '@/features/profile/useRoleName'
import { InstallHint } from '@/pwa/InstallHint'

/** Mi perfil: datos personales, nivel, código de socio y cierre de sesión. */
export function ProfilePage() {
  const { state, profile, isAdmin } = useMyProfile()
  const roleName = useRoleName(profile?.role_code)

  if (state !== 'ready' && state !== 'error') return <Spinner />

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Mi perfil</h1>

      {state === 'error' ? (
        <ErrorAlert message="No se pudo cargar tu perfil. Revisa tu conexión a internet." />
      ) : profile ? (
        <>
          <div className="rounded-xl bg-gree-blue p-5 text-white">
            <p className="text-xs tracking-wide text-white/70 uppercase">Tu código de socio</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-wider">{profile.member_code}</p>
            <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-semibold">
              <Award className="size-3.5" aria-hidden />
              Nivel {levelLabels[profile.level]}
            </p>
          </div>
          <ProfileData profile={profile} roleName={roleName} />
          <p className="text-xs text-slate-500">
            Para corregir tus datos, comunícate con Mainter Proyectos.
          </p>
        </>
      ) : (
        <p className="text-sm text-slate-600">
          Aún no completaste tu perfil. <Link to="/" className="font-semibold text-gree-blue underline">Complétalo aquí</Link>.
        </p>
      )}

      {isAdmin && (
        <Link
          to="/admin"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-blue px-4 py-3.5 text-base font-semibold text-white active:opacity-90"
        >
          <ShieldCheck className="size-5" aria-hidden />
          Panel Mainter
        </Link>
      )}
      <InstallHint />
      <SignOutButton />
      <p className="text-center text-xs text-slate-400">GREE Capacita · versión {__APP_VERSION__}</p>
    </div>
  )
}
