import { ArrowLeft, MessageSquareText, Smartphone } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { ErrorAlert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { authErrorMessage } from '@/features/auth/authErrors'
import { BOLIVIA_PREFIX, cleanLocalNumber, formatPhone, isValidBolivianMobile, toE164 } from '@/features/auth/phone'
import { useAuth } from '@/features/auth/useAuth'
import { supabase } from '@/lib/supabase'

/** Segundos de espera antes de poder pedir otro código (Supabase exige 60 s). */
const RESEND_SECONDS = 60
const CODE_LENGTH = 6

/**
 * Ingreso con código por SMS (OTP).
 *
 * NO está activo: el programa usa por ahora celular + contraseña (ver LoginPage).
 * Para activarlo más adelante: configurar Twilio en Supabase (Auth → Providers → Phone)
 * y usar esta pantalla en la ruta /ingresar. Los usuarios ya creados tienen su
 * celular registrado, así que podrán ingresar con SMS sin volver a registrarse.
 */
export function SmsLoginPage() {
  const { status } = useAuth()
  const [step, setStep] = useState<'phone' | 'code'>('phone')
  const [local, setLocal] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const codeInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  if (status === 'signed-in') return <Navigate to="/" replace />

  if (!supabase) {
    return <ErrorAlert message="La app todavía no está conectada al servidor." />
  }
  const client = supabase
  const phone = toE164(local)
  const phoneValid = isValidBolivianMobile(local)

  async function sendCode() {
    setError(null)
    setBusy(true)
    const { error: err } = await client.auth.signInWithOtp({ phone, options: { channel: 'sms' } })
    setBusy(false)
    if (err) {
      setError(authErrorMessage(err))
      return
    }
    setStep('code')
    setCode('')
    setCooldown(RESEND_SECONDS)
    setTimeout(() => codeInput.current?.focus(), 50)
  }

  async function onSubmitPhone(e: FormEvent) {
    e.preventDefault()
    if (!phoneValid || busy) return
    await sendCode()
  }

  async function onSubmitCode(e: FormEvent) {
    e.preventDefault()
    if (code.length !== CODE_LENGTH || busy) return
    setError(null)
    setBusy(true)
    const { error: err } = await client.auth.verifyOtp({ phone, token: code, type: 'sms' })
    setBusy(false)
    if (err) {
      setError(authErrorMessage(err))
      setCode('')
      codeInput.current?.focus()
    }
    // Si sale bien, AuthProvider recibe la sesión y esta pantalla redirige al inicio.
  }

  if (step === 'phone') {
    return (
      <form onSubmit={onSubmitPhone} className="space-y-6" noValidate>
        <div>
          <Smartphone className="size-8 text-gree-blue" aria-hidden />
          <h1 className="mt-3 text-2xl font-semibold tracking-tight">Ingresar</h1>
          <p className="mt-1 text-sm text-slate-600">
            Escribe tu número de celular. Te enviaremos un código por SMS.
          </p>
        </div>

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

        <ErrorAlert message={error} />

        <Button type="submit" disabled={!phoneValid} loading={busy}>
          Enviar código
        </Button>
      </form>
    )
  }

  return (
    <form onSubmit={onSubmitCode} className="space-y-6" noValidate>
      <div>
        <MessageSquareText className="size-8 text-gree-blue" aria-hidden />
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Escribe el código</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enviamos un código de {CODE_LENGTH} dígitos por SMS al <strong>{formatPhone(phone)}</strong>.
        </p>
      </div>

      <div>
        <label htmlFor="code" className="text-sm font-medium text-slate-700">
          Código
        </label>
        <input
          ref={codeInput}
          id="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH}
          placeholder="••••••"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3.5 text-center text-2xl tracking-[0.5em] outline-none focus:border-gree-blue focus:ring-2 focus:ring-gree-blue/20"
          required
        />
      </div>

      <ErrorAlert message={error} />

      <Button type="submit" disabled={code.length !== CODE_LENGTH} loading={busy}>
        Ingresar
      </Button>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            setStep('phone')
            setError(null)
          }}
          className="inline-flex items-center gap-1 py-2 text-sm font-medium text-slate-600"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Cambiar número
        </button>
        <button
          type="button"
          onClick={() => void sendCode()}
          disabled={cooldown > 0 || busy}
          className="py-2 text-sm font-medium text-gree-blue disabled:text-slate-400"
        >
          {cooldown > 0 ? `Reenviar en ${cooldown} s` : 'Reenviar código'}
        </button>
      </div>
    </form>
  )
}
