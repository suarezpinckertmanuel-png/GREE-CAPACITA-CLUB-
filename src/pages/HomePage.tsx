import { LogIn, LogOut, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { useAuth } from '@/features/auth/useAuth'
import { CompleteProfileForm } from '@/features/profile/CompleteProfileForm'
import { useMyProfile } from '@/features/profile/my-profile-context'
import { ProfileStatusView } from '@/features/profile/ProfileStatusView'
import { supabase } from '@/lib/supabase'
import { InstallHint } from '@/pwa/InstallHint'

function SignOutButton() {
  const { signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      variant="outline"
      loading={busy}
      onClick={async () => {
        setBusy(true)
        await signOut()
        setBusy(false)
      }}
    >
      <LogOut className="size-5" aria-hidden />
      Cerrar sesión
    </Button>
  )
}

function Welcome() {
  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bienvenido</h1>
        <p className="mt-1 text-sm text-slate-600">
          Programa de fidelización, capacitación y beneficios para técnicos y socios comerciales de GREE
          Bolivia.
        </p>
      </section>
      <Link
        to="/ingresar"
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-blue px-4 py-3.5 text-base font-semibold text-white active:opacity-90"
      >
        <LogIn className="size-5" aria-hidden />
        Ingresar o crear cuenta
      </Link>
      <InstallHint />
    </div>
  )
}

/** Nombre del tipo de usuario (los roles son visibles para usuarios con sesión). */
function useRoleName(code: string | undefined) {
  const [name, setName] = useState<string>()
  useEffect(() => {
    if (!supabase || !code) return
    void supabase
      .from('roles')
      .select('name')
      .eq('code', code)
      .maybeSingle()
      .then(({ data }) => setName(data?.name))
  }, [code])
  return name
}

export function HomePage() {
  const { status } = useAuth()
  const { state, profile, isAdmin, refresh } = useMyProfile()
  const roleName = useRoleName(profile?.role_code)

  if (status === 'loading') return <Spinner />
  if (status !== 'signed-in') return <Welcome />

  if (state === 'error') {
    return (
      <div className="space-y-4">
        <ErrorAlert message="No se pudo cargar tu perfil. Revisa tu conexión a internet." />
        <Button variant="secondary" onClick={() => void refresh()}>
          <RefreshCw className="size-5" aria-hidden />
          Reintentar
        </Button>
        <SignOutButton />
      </div>
    )
  }
  if (state !== 'ready') return <Spinner />

  return (
    <div className="space-y-6">
      {profile ? (
        <ProfileStatusView profile={profile} roleName={roleName} isAdmin={isAdmin} />
      ) : (
        <CompleteProfileForm />
      )}
      <InstallHint />
      <SignOutButton />
    </div>
  )
}
