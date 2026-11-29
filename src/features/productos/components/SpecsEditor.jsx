// src/features/productos/components/SpecsEditor.jsx (POS de Valkat)
import { useState } from 'react'
import { X } from 'lucide-react'

const PLANTILLAS = {
  'Cámaras': ['App móvil', 'Resolución', 'Lente', 'Conectividad', 'Visión nocturna', 'Audio',
              'Alimentación', 'Memoria 32GB', 'Memoria 64GB', 'Memoria 128GB', 'Memoria 256GB'],
  'Cámara Foco': ['App móvil', 'Resolución', 'Rosca', 'Conectividad', 'Visión nocturna',
                  'Memoria 32GB', 'Memoria 64GB', 'Memoria 128GB'],
  'NVR / Grabadores': ['App móvil', 'Canales', 'Resolución máxima', 'Disco duro máximo', 'Salida de video'],
  'Almacenamiento': ['Capacidad', 'Clase / velocidad', 'Uso recomendado'],
  'Networking': ['Puertos', 'Velocidad', 'Alcance'],
  'Accesorios': ['Compatible con', 'Material'],
  'Soportes y Paneles': ['Compatible con', 'Material'],
}

const normalizar = (str = '') =>
  str.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

const detectarPlantilla = (tipo) => {
  if (!tipo) return ''
  if (PLANTILLAS[tipo]) return tipo
  const norm = normalizar(tipo)
  const exacta = Object.keys(PLANTILLAS).find((k) => normalizar(k) === norm)
  if (exacta) return exacta
  if (norm.includes('foco')) return 'Cámara Foco'
  if (norm.includes('camara')) return 'Cámaras'
  if (norm.includes('nvr') || norm.includes('dvr') || norm.includes('grabador')) return 'NVR / Grabadores'
  if (norm.includes('memoria') || norm.includes('disco') || norm.includes('almacenamiento')) return 'Almacenamiento'
  if (norm.includes('red') || norm.includes('router') || norm.includes('switch') || norm.includes('network')) return 'Networking'
  if (norm.includes('soporte') || norm.includes('panel')) return 'Soportes y Paneles'
  if (norm.includes('accesorio')) return 'Accesorios'
  return ''
}

let contador = 0
const fila = (clave = '', valor = '') => ({ id: ++contador, clave, valor })

const objetoAFilas = (obj) => {
  const filas = Object.entries(obj ?? {}).map(([k, v]) =>
    fila(k, typeof v === 'object' ? JSON.stringify(v) : String(v))
  )
  return filas.length ? filas : [fila()]
}

const filasAObjeto = (filas) =>
  filas.reduce((obj, { clave, valor }) => {
    const k = clave.trim(), v = valor.trim()
    if (k && v) obj[k] = v
    return obj
  }, {})

export default function SpecsEditor({ inicial, tipo, onChange }) {
  const [filas, setFilas] = useState(() => objetoAFilas(inicial))
  const [plantillaElegida, setPlantillaElegida] = useState(() => detectarPlantilla(tipo) || 'Cámaras')
  const [tipoPrevio, setTipoPrevio] = useState(tipo)

  if (tipo !== tipoPrevio) {
    setTipoPrevio(tipo)
    const sugerida = detectarPlantilla(tipo)
    if (sugerida) setPlantillaElegida(sugerida)
  }

  const actualizar = (nuevas) => { setFilas(nuevas); onChange(filasAObjeto(nuevas)) }
  const editar = (id, campo, texto) =>
    actualizar(filas.map((f) => (f.id === id ? { ...f, [campo]: texto } : f)))
  const quitar = (id) => {
    const resto = filas.filter((f) => f.id !== id)
    actualizar(resto.length ? resto : [fila()])
  }

  const cargarPlantilla = () => {
    const claves = PLANTILLAS[plantillaElegida] ?? []
    if (!claves.length) return
    const existentes = new Set(filas.map((f) => f.clave.trim().toLowerCase()))
    const nuevas = claves
      .filter((k) => !existentes.has(k.toLowerCase()))
      .map((k) => fila(k, ''))
    const base = filas.filter((f) => f.clave.trim() || f.valor.trim())
    actualizar([...base, ...nuevas])
  }

  const input = 'w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs'

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-100">
        <span className="text-xs font-bold text-zinc-700">Ficha técnica</span>
        <div className="flex items-center gap-1.5">
          <select
            value={plantillaElegida}
            onChange={(e) => setPlantillaElegida(e.target.value)}
            aria-label="Seleccionar plantilla de ficha técnica"
            className="px-2 py-1 border border-zinc-200 rounded-lg text-xs bg-white text-zinc-700"
          >
            {Object.keys(PLANTILLAS).map((nombre) => (
              <option key={nombre} value={nombre}>{nombre}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={cargarPlantilla}
            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-700 transition"
          >
            Cargar plantilla
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {filas.map((f) => (
          <div key={f.id} className="flex gap-2 items-center">
            <input className={`${input} w-2/5 font-medium text-zinc-700`} placeholder="Ej. Memoria 64GB"
              value={f.clave} onChange={(e) => editar(f.id, 'clave', e.target.value)} />
            <input className={input} placeholder="Ej. 12 días de grabación"
              value={f.valor} onChange={(e) => editar(f.id, 'valor', e.target.value)} />
            <button type="button" onClick={() => quitar(f.id)} aria-label="Quitar detalle"
              className="p-1 text-zinc-400 hover:text-red-600 shrink-0"><X className="w-3.5 h-3.5" /></button>
          </div>
        ))}
      </div>

      <button type="button" onClick={() => actualizar([...filas, fila()])}
        className="text-xs font-bold text-emerald-700 hover:underline pt-1 inline-block">
        + Añadir detalle
      </button>
    </div>
  )
}

/* ---------- Helpers de Supabase ---------- */
export async function cargarFicha(supabase, productoId) {
  const { data } = await supabase
    .from('productos_ficha')
    .select('apodos, codigo_barras, especificaciones, imagen_url')
    .eq('producto_id', productoId)
    .maybeSingle()
  return data
}

export async function guardarFicha(supabase, productoId, { apodos, codigo, specs, imagen }) {
  const apodosLimpios = apodos.split(',').map((a) => a.trim()).filter(Boolean).join(', ')
  return supabase.from('productos_ficha').upsert({
    producto_id: productoId,
    apodos: apodosLimpios,
    codigo_barras: codigo.trim() || null,
    especificaciones: specs,
    imagen_url: imagen || null,
    updated_at: new Date().toISOString(),
  })
}