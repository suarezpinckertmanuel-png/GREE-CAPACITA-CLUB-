// Función del servidor: crea una cuenta nueva con celular + contraseña.
//
// Por qué existe: así la cuenta se crea ya confirmada, sin enviar SMS (no hay proveedor
// de SMS todavía) ni correos a direcciones internas. Usa la clave secreta del servidor,
// que Supabase entrega aquí automáticamente y NUNCA llega al navegador.
//
// La cuenta nueva no tiene perfil ni permisos: el perfil se completa y Mainter lo
// aprueba (Fase 5). Hasta entonces, las reglas RLS no le dejan ver nada.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// Debe coincidir con src/features/auth/credentials.ts
const AUTH_EMAIL_DOMAIN = 'usuarios.gree-capacita.app'
const PASSWORD_MIN = 8
const PASSWORD_MAX = 72

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function passwordOk(password: string) {
  return (
    password.length >= PASSWORD_MIN &&
    password.length <= PASSWORD_MAX &&
    /[A-Za-zÁÉÍÓÚÑáéíóúñ]/.test(password) &&
    /\d/.test(password)
  )
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reply(405, { code: 'method_not_allowed' })

  let phone = ''
  let password = ''
  try {
    const body = await req.json()
    phone = typeof body?.phone === 'string' ? body.phone.trim() : ''
    password = typeof body?.password === 'string' ? body.password : ''
  } catch {
    return reply(400, { code: 'invalid_request' })
  }

  // Solo celulares de Bolivia: +591 y 8 dígitos que empiezan con 6 o 7.
  if (!/^\+591[67]\d{7}$/.test(phone)) return reply(400, { code: 'invalid_phone' })
  if (!passwordOk(password)) return reply(400, { code: 'weak_password' })

  const digits = phone.slice(1)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { error } = await admin.auth.admin.createUser({
    email: `${digits}@${AUTH_EMAIL_DOMAIN}`,
    email_confirm: true,
    // El celular queda guardado y confirmado para poder activar SMS más adelante.
    phone: digits,
    phone_confirm: true,
    password,
    app_metadata: { signup_method: 'phone_password' },
  })

  if (error) {
    const code = (error as { code?: string }).code ?? ''
    if (
      ['email_exists', 'phone_exists', 'user_already_exists'].includes(code) ||
      /already (been )?registered|already exists/i.test(error.message)
    ) {
      return reply(409, { code: 'already_registered' })
    }
    if (code === 'weak_password') return reply(400, { code: 'weak_password' })
    console.error('register: createUser failed', error.status, code, error.message)
    return reply(500, { code: 'server_error' })
  }

  return reply(201, { ok: true })
})
