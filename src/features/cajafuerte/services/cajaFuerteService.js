// Acceso a datos de la caja fuerte (solo administrador). La pantalla no habla con Supabase directamente.
import { supabase } from '@/services/supabase'

export const DESTINOS = {
  retiro: ['Banco', 'Dueño', 'Proveedor', 'Otro'],
  deposito: ['Dueño', 'Banco', 'Otro']
}

// Devuelve todo lo que necesita la pantalla en una sola llamada.
// saldo: undefined = no se pudo leer, null = aún no hay turnos cerrados, número = saldo.
export async function cargarResumenCajaFuerte() {
  const [s, a, m, t] = await Promise.all([
    supabase.rpc('saldo_caja_fuerte'),
    supabase.from('caja_turnos').select('id', { count: 'exact', head: true }).eq('estado', 'Abierta'),
    supabase.from('caja_fuerte_movimientos')
      .select('id, tipo, monto, destino, motivo, created_at, usuarios(nombre_completo)')
      .order('created_at', { ascending: false }).limit(40),
    supabase.from('caja_turnos')
      .select('id, fecha_apertura, fecha_cierre, estado, monto_apertura, apertura_esperada, diferencia_apertura, nota_apertura, monto_cierre_esperado, monto_cierre_real, diferencia, usuarios(nombre_completo)')
      .order('fecha_apertura', { ascending: false }).limit(30)
  ])

  return {
    saldo: s.error ? undefined : (s.data === null ? null : Number(s.data)),
    errorSaldo: s.error?.message ?? null,
    errorDatos: a.error?.message || m.error?.message || t.error?.message || null,
    turnoAbierto: (a.count ?? 0) > 0,
    movimientos: m.data ?? [],
    turnos: t.data ?? []
  }
}

// Devuelve null si salió bien, o el mensaje de error.
export async function registrarMovimientoCajaFuerte({ tipo, monto, destino, motivo }) {
  const { error } = await supabase.rpc('registrar_mov_caja_fuerte', {
    p_tipo: tipo, p_monto: monto, p_destino: destino, p_motivo: motivo
  })
  return error ? error.message : null
}
