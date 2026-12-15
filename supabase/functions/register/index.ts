// Función del servidor: crea una cuenta nueva con CI + celular + contraseña.
//
// Por qué existe: así la cuenta se crea ya confirmada, sin enviar SMS ni correos.
// Usa la clave secreta del servidor, que Supabase entrega aquí automáticamente y
// NUNCA llega al navegador.
//
// - Usuario para ingresar: el CI. Se guarda solo una huella (SHA-256) en el correo
//   interno, nunca el CI en texto plano.
// - El celular queda guardado y confirmado para poder activar SMS más adelante.
// - La cuenta nueva no tiene perfil ni permisos: el perfil se completa y Mainter lo
//   aprueba (Fase 5). Hasta entonces, las reglas RLS no le dejan ver nada.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// ---- Debe coincidir con src/features/auth/ci.ts y credentials.ts ----
const AUTH_EMAIL_DOMAIN = 'usuarios.gree-capacita.app'
const PASSWORD_MIN = 8
const PASSWORD_MAX = 72
const EXTENSIONS = ['LP', 'CB', 'SC', 'OR', 'PT', 'CH', 'TJ', 'BE', 'BN', 'PD', 'PA']
const extRe = new RegExp(`(${EXTENSIONS.join('|')})$`)

function normalizeCi(input: string): string | null {
  let s = input.toUpperCase().replace(/[\s.]/g, '')
  s = s.replace(extRe, '')
  const m = /^(\d{5,10})(?:-([0-9A-Z]{1,3}))?$/.exec(s)
  if (!m) return null
  return m[2] ? `${m[1]}-${m[2]}` : m[1]
}

async function ciToAuthEmail(ci: string) {
  const data = new TextEncoder().encode(`gree-capacita:ci:${ci}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 32)}@${AUTH_EMAIL_DOMAIN}`
}

function passwordOk(password: string) {
  return (
    password.length >= PASSWORD_MIN &&
    password.length <= PASSWORD_MAX &&
    /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(password) &&
    /\d/.test(password)
  )
}
// ----------------------------------------------------------------------

// Solo la app publicada (y sus vistas previas / desarrollo local) puede llamar
// a esta función desde un navegador.
const ALLOWED_ORIGIN = /^(https:\/\/gree-capacita-club\.netlify\.app|https:\/\/deploy-preview-\d+--gree-capacita-club\.netlify\.app|http:\/\/localhost:\d+)$/

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN.test(origin) ? origin : 'https://gree-capacita-club.netlify.app',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  }
}

function reply(req: Request, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

/** Huella de la conexión (IP) para el límite de registros: nunca se guarda la IP. */
async function ipHash(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'desconocida'
  const data = new TextEncoder().encode(`gree-capacita:register-ip:${ip}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return reply(req, 405, { code: 'method_not_allowed' })

  let ciRaw = ''
  let phone = ''
  let password = ''
  try {
    const body = await req.json()
    ciRaw = typeof body?.ci === 'string' ? body.ci : ''
    phone = typeof body?.phone === 'string' ? body.phone.trim() : ''
    password = typeof body?.password === 'string' ? body.password : ''
  } catch {
    return reply(req, 400, { code: 'invalid_request' })
  }

  const ci = normalizeCi(ciRaw)
  if (!ci) return reply(req, 400, { code: 'invalid_ci' })
  // Solo celulares de Bolivia: +591 y 8 dígitos que empiezan con 6 o 7.
  if (!/^\+591[67]\d{7}$/.test(phone)) return reply(req, 400, { code: 'invalid_phone' })
  if (!passwordOk(password)) return reply(req, 400, { code: 'weak_password' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Límite de cuentas nuevas por hora (configurable en Parámetros → security.*).
  const { data: allowed, error: throttleError } = await admin.rpc('register_throttle', { p_ip_hash: await ipHash(req) })
  if (throttleError) {
    console.error('register: throttle failed', throttleError.message)
    return reply(req, 500, { code: 'server_error' })
  }
  if (!allowed) return reply(req, 429, { code: 'too_many' })

  const { error } = await admin.auth.admin.createUser({
    email: await ciToAuthEmail(ci),
    email_confirm: true,
    phone: phone.slice(1),
    phone_confirm: true,
    password,
    app_metadata: { signup_method: 'ci_password' },
  })

  if (error) {
    const code = (error as { code?: string }).code ?? ''
    if (code === 'email_exists' || /email.*already/i.test(error.message)) return reply(req, 409, { code: 'ci_taken' })
    if (code === 'phone_exists' || /phone.*already/i.test(error.message)) return reply(req, 409, { code: 'phone_taken' })
    if (code === 'weak_password') return reply(req, 400, { code: 'weak_password' })
    console.error('register: createUser failed', error.status, code, error.message)
    return reply(req, 500, { code: 'server_error' })
  }

  return reply(req, 201, { ok: true })
})
