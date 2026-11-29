// Búsqueda de productos: sin tildes, varias palabras, apodos, código de barras y ficha
import { quitaTildes } from '@/shared/lib/formatters'

export function buscarProductos(lista, fichas, texto) {
  const tokens = quitaTildes(texto).split(/[\s,]+/).filter(Boolean)
  if (!tokens.length) return lista
  const res = []
  for (const p of lista) {
    const f = fichas[p.id]
    const specs = f?.especificaciones ? Object.entries(f.especificaciones).map(([k, v]) => `${k} ${v}`).join(' ') : ''
    const principal = quitaTildes(`${p.nombre} ${p.marca || ''}`)
    const otros = quitaTildes(`${p.tipo || ''} ${f?.apodos || ''} ${f?.codigo_barras || ''} ${specs}`)
    let puntos = 0, ok = true
    for (const t of tokens) {
      if (principal.includes(t)) puntos += (principal.startsWith(t) || principal.includes(' ' + t)) ? 3 : 2
      else if (otros.includes(t)) puntos += 1
      else { ok = false; break }
    }
    if (ok) res.push({ p, puntos })
  }
  return res.sort((a, b) => b.puntos - a.puntos).map(x => x.p)
}
