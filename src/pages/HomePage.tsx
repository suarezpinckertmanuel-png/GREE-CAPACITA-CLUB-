import { CheckCircle2, CircleAlert, CircleDashed, Download, LogIn, LogOut, Share, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { formatPhone } from '@/features/auth/phone'
import { useAuth } from '@/features/auth/useAuth'
import { useSupabaseHealth } from '@/lib/useSupabaseHealth'
import { cn } from '@/lib/utils'
import { useInstallPrompt } from '@/pwa/useInstallPrompt'

type Tone = 'ok' | 'pending' | 'error'

const toneStyles: Record<Tone, { icon: LucideIcon; className: string }> = {
  ok: { icon: CheckCircle2, className: 'text-emerald-600' },
  pending: { icon: CircleDashed, className: 'text-slate-400' },
  error: { icon: CircleAlert, className: 'text-red-600' },
}

function StatusRow({ tone, title, detail }: { tone: Tone; title: string; detail: string }) {
  const { icon: Icon, className } = toneStyles[tone]
  return (
    <li className="flex gap-3 py-3">
      <Icon className={cn('mt-0.5 size-5 shrink-0', className)} aria-hidden />
      <div>
        <p className="text-sm font-medium text-slate-900">{title}</p>
        <p className="text-sm text-slate-500">{detail}</p>
      </div>
    </li>
  )
}

/**
 * Pantalla de inicio de la Fase 1: muestra el estado REAL de la base técnica.
 * Se reemplazará por la Home del usuario (puntos, sellos, nivel) en la Fase 9.
 */
export function HomePage() {
  const { status, user, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const { state: installState, install } = useInstallPrompt()

  const health = useSupabaseHealth()
  const server: { tone: Tone; detail: string } =
    health.state === 'ok'
      ? { tone: 'ok', detail: `Conectado a Supabase (${health.host}).` }
      : health.state === 'checking'
        ? { tone: 'pending', detail: 'Comprobando conexión…' }
        : health.state === 'unreachable'
          ? { tone: 'error', detail: `No responde ${health.host}. Revisa la URL y la clave.` }
          : health.state === 'invalid'
            ? { tone: 'error', detail: health.reason }
            : { tone: 'pending', detail: 'Pendiente: se configura en la Fase 2.' }

  const session =
    status === 'signed-in'
      ? `Sesión iniciada con ${user?.phone ? formatPhone(`+${user.phone.replace(/^\+/, '')}`) : 'tu celular'}.`
      : status === 'loading'
        ? 'Comprobando sesión…'
        : status === 'unconfigured'
          ? 'Disponible cuando el servidor esté configurado.'
          : 'Sin sesión.'

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bienvenido</h1>
        <p className="mt-1 text-sm text-slate-600">
          Programa de fidelización, capacitación y beneficios para técnicos y socios comerciales de GREE
          Bolivia.
        </p>
      </section>

      <section aria-labelledby="estado" className="rounded-xl border border-slate-200 px-4">
        <h2 id="estado" className="pt-4 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          Estado del sistema
        </h2>
        <ul className="divide-y divide-slate-100">
          <StatusRow tone="ok" title="Aplicación" detail="Base técnica lista (versión 0.1, Fase 1)." />
          <StatusRow
            tone={installState === 'installed' ? 'ok' : 'pending'}
            title="App instalable"
            detail={
              installState === 'installed'
                ? 'Estás usando GREE Capacita como app instalada.'
                : 'Puedes instalar GREE Capacita en este dispositivo.'
            }
          />
          <StatusRow tone={server.tone} title="Servidor" detail={server.detail} />
          <StatusRow tone={status === 'signed-in' ? 'ok' : 'pending'} title="Inicio de sesión" detail={session} />
        </ul>
      </section>

      {status === 'signed-out' && (
        <Link
          to="/ingresar"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-blue px-4 py-3.5 text-base font-semibold text-white active:opacity-90"
        >
          <LogIn className="size-5" aria-hidden />
          Ingresar con mi celular
        </Link>
      )}

      {status === 'signed-in' && (
        <Button
          variant="outline"
          loading={signingOut}
          onClick={async () => {
            setSigningOut(true)
            await signOut()
            setSigningOut(false)
          }}
        >
          <LogOut className="size-5" aria-hidden />
          Cerrar sesión
        </Button>
      )}

      {installState === 'available' && (
        <button
          type="button"
          onClick={() => void install()}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gree-orange px-4 py-3.5 text-base font-semibold text-white active:opacity-90"
        >
          <Download className="size-5" aria-hidden />
          Instalar GREE Capacita
        </button>
      )}

      {installState === 'ios' && (
        <p className="flex items-start gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <Share className="mt-0.5 size-4 shrink-0 text-gree-blue" aria-hidden />
          <span>
            Para instalar en iPhone: abre esta página en Safari, toca <strong>Compartir</strong> y luego{' '}
            <strong>Añadir a pantalla de inicio</strong>.
          </span>
        </p>
      )}
    </div>
  )
}
