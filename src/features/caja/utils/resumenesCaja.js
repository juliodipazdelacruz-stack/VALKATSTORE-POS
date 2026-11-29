// Funciones puras de caja: etiquetas y totales a partir de ventas ya cargadas (no consultan la BD)
import { soles } from '@/shared/lib/formatters'

export const etiquetaPago = (v) => {
  if (v.medio_pago === 'Mixto' && v.monto_efectivo != null) {
    return `Mixto (Efec. ${soles(v.monto_efectivo)} + Yape ${soles(Number(v.total) - Number(v.monto_efectivo))})`
  }
  return v.medio_pago
}

// Totales por medio de pago, descuentos y ranking de productos de un turno
export const resumirVentasTurno = (ventas) => {
  const r = { cantidad: ventas.length, total: 0, efectivo: 0, yape: 0, tarjeta: 0, mixtoSinDesglose: 0, descuento: 0, productos: [] }
  const porProducto = {}

  ventas.forEach(v => {
    const total = Number(v.total)
    const tieneEfectivo = v.monto_efectivo !== null && v.monto_efectivo !== undefined
    r.total += total

    if (v.medio_pago === 'Efectivo') {
      r.efectivo += tieneEfectivo ? Number(v.monto_efectivo) : total
    } else if (v.medio_pago === 'Yape / Plin') {
      r.yape += total
    } else if (v.medio_pago === 'Tarjeta POS') {
      r.tarjeta += total
    } else if (v.medio_pago === 'Mixto') {
      if (tieneEfectivo) {
        r.efectivo += Number(v.monto_efectivo)
        r.yape += total - Number(v.monto_efectivo)
      } else {
        r.mixtoSinDesglose += total
      }
    }

    const detalle = v.detalle_ventas || []
    const bruto = detalle.reduce((a, d) => a + Number(d.subtotal), 0)
    r.descuento += Math.max(0, bruto - total)

    detalle.forEach(d => {
      const nombre = d.productos?.nombre || 'Producto eliminado'
      const marca = d.productos?.marca || ''
      const clave = nombre + '|' + marca
      if (!porProducto[clave]) porProducto[clave] = { nombre, marca, cantidad: 0, importe: 0 }
      porProducto[clave].cantidad += Number(d.cantidad)
      porProducto[clave].importe += Number(d.subtotal)
    })
  })

  r.productos = Object.values(porProducto).sort((a, b) => b.cantidad - a.cantidad)
  return r
}

// Efectivo que realmente entró a la caja física con estas ventas
export const efectivoDeVentas = (filas) => (filas || []).reduce((acc, v) => acc + (
  v.monto_efectivo != null
    ? Number(v.monto_efectivo)
    : (v.medio_pago === 'Efectivo' ? Number(v.total) : 0)
), 0)
