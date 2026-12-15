import { Eye, EyeOff, LogIn, UserPlus } from 'lucide-react'
import { FunctionsHttpError, isAuthError } from '@supabase/supabase-js'
import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { authErrorMessage } from '@/features/auth/authErrors'
import { normalizeCi } from '@/features/auth/ci'
import { ciToAuthEmail, PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from '@/features/auth/credentials'
import { BOLIVIA_PREFIX, cleanLocalNumber, isValidBolivianMobile, toE164 } from '@/features/auth/phone'
import { useAuth } from '@/features/auth/useAuth'
import { supabase } from '@/lib/supabase'

type Mode = 'login' | 'register'

const registerErrors: Record<string, string> = {
  ci_taken: 'Ese CI ya tiene una cuenta. Usa "Ingresar".',
  phone_taken: 'Ese número de celular ya está registrado en otra cuenta.',
  invalid_ci: 'El CI no es válido.',
  invalid_phone: 'El número de celular no es válido.',
  weak_password: 'La contraseña no cumple las reglas.',
  too_many: 'Se crearon demasiadas cuentas desde esta conexión. Espera una hora e inténtalo de nuevo.',
}

/** Ingreso con CI + contraseña (sin SMS). El celular se pide al crear la cuenta. */
export function LoginPage() {
  const { status } = useAuth()
  const [mode, setMode] = useState<Mode>('login')
  const [ciInput, setCiInput] = useState('')
  const [local, setLocal] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (status === 'signed-in') return <Navigate to="/" replace />
  if (!supabase) return <ErrorAlert message="La app todavía no está conectada al servidor." />
  const client = supabase

  const ci = normalizeCi(ciInput)
  const ciIssue = ciInput.trim() && !ci ? 'Escribe solo el número del CI y, si tiene, su complemento (ej. 1234567-1B).' : null
  const phoneValid = isValidBolivianMobile(local)
  const passwordIssue = mode === 'register' && password ? passwordProblem(password) : null
  const confirmIssue = mode === 'register' && confirm && confirm !== password ? 'Las contraseñas no coinciden.' : null
  const canSubmit =
    ci !== null &&
    password.length > 0 &&
    (mode === 'login' || (phoneValid && !passwordProblem(password) && confirm === password))

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setPassword('')
    setConfirm('')
  }

  async function signIn(normalizedCi: string) {
    const email = await ciToAuthEmail(normalizedCi)
    const { error: err } = await client.auth.signInWithPassword({ email, password })
    if (err) {
      setError(
        isAuthError(err) && err.code === 'invalid_credentials'
          ? 'CI o contraseña incorrectos.'
          : authErrorMessage(err),
      )
      return false
    }
    return true
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit || !ci || busy) return
    setError(null)
    setBusy(true)
    try {
      if (mode === 'register') {
        const { error: err } = await client.functions.invoke('register', { body: { ci, phone: toE164(local), password } })
        if (err) {
          let code = ''
          if (err instanceof FunctionsHttpError) {
            code = ((await err.context.json().catch(() => ({}))) as { code?: string }).code ?? ''
          }
          setError(registerErrors[code] ?? 'No se pudo crear la cuenta. Inténtalo de nuevo en unos minutos.')
          return
        }
      }
      await signIn(ci)
      // Si sale bien, AuthProvider recibe la sesión y esta pantalla redirige al inicio.
    } finally {
      setBusy(false)
    }
  }

  const isRegister = mode === 'register'

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{isRegister ? 'Crear cuenta' : 'Ingresar'}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {isRegister
            ? 'Usa tu carnet de identidad (CI), tu celular y elige una contraseña.'
            : 'Ingresa con tu carnet de identidad (CI) y tu contraseña.'}
        </p>
      </div>

      <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-medium" role="tablist">
        {(['login', 'register'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => switchMode(m)}
            className={cn('rounded-lg py-2.5', mode === m ? 'bg-white text-gree-blue shadow-sm' : 'text-slate-600')}
          >
            {m === 'login' ? 'Ingresar' : 'Crear cuenta'}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        <div>
          <label htmlFor="ci" className="text-sm font-medium text-slate-700">
            Carnet de identidad (CI)
          </label>
          <input
            id="ci"
            type="text"
            autoComplete="username"
            autoCapitalize="characters"
            placeholder="1234567"
            maxLength={20}
            value={ciInput}
            onChange={(e) => setCiInput(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3.5 text-lg tracking-wider outline-none focus:border-gree-blue focus:ring-2 focus:ring-gree-blue/20"
            aria-describedby="ci-help"
            required
          />
          <p id="ci-help" className={cn('mt-1.5 text-xs', ciIssue ? 'text-red-600' : 'text-slate-500')}>
            {ciIssue ?? 'Solo el número. Si tu CI tiene complemento, escríbelo con guion: 1234567-1B.'}
          </p>
        </div>

        {isRegister && (
          <div>
            <label htmlFor="phone" className="text-sm font-medium text-slate-700">
              Número de celular
            </label>
            <div className="mt-1.5 flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-gree-blue focus-within:ring-2 focus-within:ring-gree-blue/20">
              <span className="border-r border-slate-200 px-3 py-3.5 text-base text-slate-500">{BOLIVIA_PREFIX}</span>
              <input
                id="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="7XXXXXXX"
                value={local}
                onChange={(e) => setLocal(cleanLocalNumber(e.target.value))}
                className="w-full rounded-r-xl bg-transparent px-3 py-3.5 text-lg tracking-wider outline-none"
                aria-describedby="phone-help"
                required
              />
            </div>
            <p id="phone-help" className="mt-1.5 text-xs text-slate-500">
              8 dígitos, empieza con 6 o 7.
            </p>
          </div>
        )}

        <div>
          <label htmlFor="password" className="text-sm font-medium text-slate-700">
            Contraseña
          </label>
          <div className="mt-1.5 flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-gree-blue focus-within:ring-2 focus-within:ring-gree-blue/20">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              maxLength={PASSWORD_MAX}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-l-xl bg-transparent px-3 py-3.5 text-base outline-none"
              aria-describedby={isRegister ? 'password-help' : undefined}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="px-3 py-3 text-slate-500"
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            >
              {showPassword ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
            </button>
          </div>
          {isRegister && (
            <p id="password-help" className={cn('mt-1.5 text-xs', passwordIssue ? 'text-red-600' : 'text-slate-500')}>
              {passwordIssue ?? `Al menos ${PASSWORD_MIN} caracteres, con letras y números.`}
            </p>
          )}
        </div>

        {isRegister && (
          <div>
            <label htmlFor="confirm" className="text-sm font-medium text-slate-700">
              Repite la contraseña
            </label>
            <input
              id="confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              maxLength={PASSWORD_MAX}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3.5 text-base outline-none focus:border-gree-blue focus:ring-2 focus:ring-gree-blue/20"
              required
            />
            {confirmIssue && <p className="mt-1.5 text-xs text-red-600">{confirmIssue}</p>}
          </div>
        )}
      </div>

      <ErrorAlert message={error} />

      <Button type="submit" disabled={!canSubmit} loading={busy}>
        {isRegister ? <UserPlus className="size-5" aria-hidden /> : <LogIn className="size-5" aria-hidden />}
        {isRegister ? 'Crear cuenta' : 'Ingresar'}
      </Button>

      {!isRegister && (
        <p className="text-center text-sm text-slate-500">
          ¿Olvidaste tu contraseña? Comunícate con Mainter Proyectos para restablecerla.
        </p>
      )}
    </form>
  )
}
