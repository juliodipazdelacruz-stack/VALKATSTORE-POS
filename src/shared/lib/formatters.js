// Utilidades puras de formato (sin React ni Supabase)

export const soles = (n) => 'S/ ' + Number(n || 0).toFixed(2)

// Las columnas "timestamp without time zone" guardan hora UTC sin zona; se interpretan como UTC
export const fechaLocal = (f) => {
  if (!f) return null
  return new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(f) ? f : f + 'Z')
}

export const quitaTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
