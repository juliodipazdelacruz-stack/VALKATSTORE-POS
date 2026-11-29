// Rangos de fechas y resúmenes puros para reportes de ventas

export const RANGOS_REPORTE = [
  { id: 'hoy', etiqueta: 'Hoy', dias: 0 },
  { id: '7', etiqueta: 'Últimos 7 días', dias: 6 },
  { id: '30', etiqueta: 'Últimos 30 días', dias: 29 },
  { id: 'todo', etiqueta: 'Todo el historial', dias: null }
]

// Fecha de inicio del rango en el mismo formato de la BD (UTC sin zona)
export const inicioRango = (dias) => {
  if (dias === null) return null
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - dias)
  return d.toISOString().slice(0, 19)
}

// Ranking de productos y categorías a partir de filas de detalle_ventas
export const resumirTopProductos = (filas) => {
  const porProducto = {}
  const porCategoria = {}
  const idsVendidos = new Set()
  let totalUnidades = 0
  let totalImporte = 0

  filas.forEach(d => {
    if (d.productos?.id) idsVendidos.add(d.productos.id)
    const nombre = d.productos?.nombre || 'Producto eliminado'
    const marca = d.productos?.marca || ''
    const tipo = d.productos?.tipo || 'Sin categoría'
    const cantidad = Number(d.cantidad)
    const importe = Number(d.subtotal)
    const clave = nombre + '|' + marca

    if (!porProducto[clave]) porProducto[clave] = { nombre, marca, tipo, cantidad: 0, importe: 0 }
    porProducto[clave].cantidad += cantidad
    porProducto[clave].importe += importe

    if (!porCategoria[tipo]) porCategoria[tipo] = { tipo, cantidad: 0, importe: 0 }
    porCategoria[tipo].cantidad += cantidad
    porCategoria[tipo].importe += importe

    totalUnidades += cantidad
    totalImporte += importe
  })

  return {
    productos: Object.values(porProducto).sort((a, b) => b.cantidad - a.cantidad || b.importe - a.importe),
    categorias: Object.values(porCategoria).sort((a, b) => b.cantidad - a.cantidad),
    totalUnidades,
    totalImporte,
    idsVendidos
  }
}
