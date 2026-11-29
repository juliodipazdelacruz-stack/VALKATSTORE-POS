import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Cliente aparte y sin persistencia: sirve para validar contraseñas (admin / cajero)
// sin tocar la sesión activa del cajero.
export const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: 'valkat-auth-verificacion'
  }
})

// Cliente desechable (sin persistencia) para crear usuarios sin cerrar la sesión del admin.
export const crearClienteTemporal = () =>
  createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'valkat-auth-temporal'
    }
  })

// Comprueba una contraseña sin tocar la sesión activa. Devuelve true si es correcta.
export async function verificarPassword(email, password) {
  const { error } = await supabaseAuth.auth.signInWithPassword({ email, password })
  await supabaseAuth.auth.signOut()
  return !error
}
