// Consultas de caja a Supabase
import { efectivoDeVentas } from '../utils/resumenesCaja'

// Efectivo disponible en un turno: sencillo + ventas en efectivo + cobros - retiros.
// "cliente" permite consultar con la sesión del admin (supabaseAuth) o la actual (supabase).
export const calcularCajaTurno = async (cliente, turno) => {
  const [ventasRes, retirosRes, cobrosRes] = await Promise.all([
    cliente.from('ventas').select('total, medio_pago, monto_efectivo').eq('caja_turno_id', turno.id),
    cliente.from('retiros_caja').select('monto').eq('caja_turno_id', turno.id),
    // cobros en efectivo de pedidos que entraron a esta caja (si falla, se asume 0)
    cliente.from('pedido_pagos').select('monto').eq('caja_turno_id', turno.id).eq('medio', 'efectivo').neq('estado', 'rechazado')
  ])
  if (ventasRes.error) throw ventasRes.error
  if (retirosRes.error) throw retirosRes.error
  const ventasEfectivo = efectivoDeVentas(ventasRes.data)
  const retiros = (retirosRes.data || []).reduce((acc, r) => acc + Number(r.monto), 0)
  const cobros = cobrosRes.error ? 0 : (cobrosRes.data || []).reduce((acc, r) => acc + Number(r.monto), 0)
  return { ventasEfectivo, cobros, retiros, disponible: Number(turno.monto_apertura) + ventasEfectivo + cobros - retiros }
}
