// src/IngresosStock.jsx  (POS de Valkat — administrador y cajeros)
// Ingreso de mercadería (compras, importaciones, devoluciones de proveedor…).
// Un empleado lo REGISTRA y el stock NO sube; un administrador lo CONFIRMA y recién ahí entra.
// Si lo registra un administrador, se confirma de una vez.
// Un error se corrige anulando el ingreso, nunca editando cantidades a mano.
import { useEffect, useMemo, useState } from 'react'
import { PackagePlus, Plus, X } from 'lucide-react'

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const numeroIngreso = (i) => `I-${String(i.numero ?? 0).padStart(4, '0')}`
const hoy = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
const ESTADOS = {
  por_confirmar: ['Por confirmar', 'bg-amber-100 text-amber-800'],
  confirmado: ['Confirmado', 'bg-emerald-100 text-emerald-800'],
  rechazado: ['Rechazado', 'bg-red-100 text-red-700'],
  anulado: ['Anulado', 'bg-zinc-100 text-zinc-500'],
}
const IN = 'w-full rounded-xl border bg-white px-3 py-2 text-sm'

export default function IngresosStock({ supabase, esAdmin, onCerrar, onCambio }) {
  const [locales, setLocales] = useState([])
  const [productos, setProductos] = useState([])
  const [ingresos, setIngresos] = useState([])
  const [vista, setVista] = useState('pendientes')
  const [borrador, setBorrador] = useState(null)
  const [buscaProd, setBuscaProd] = useState('')
  const [abierto, setAbierto] = useState(null)
  const [mensaje, setMensaje] = useState(null) // { tipo: 'ok' | 'error', texto }
  const [ocupado, setOcupado] = useState(false)

  const cargar = async () => {
    const [l, p, i] = await Promise.all([
      supabase.from('locales').select('id, nombre, es_principal')
        .eq('guarda_stock', true).eq('activo', true)
        .order('es_principal', { ascending: false }).order('nombre'),
      supabase.from('productos').select('id, nombre, marca').order('nombre'),
      supabase.from('ingresos').select('*, ingreso_items(producto_id, cantidad)')
        .order('created_at', { ascending: false }).limit(80),
    ])
    setLocales(l.data ?? []); setProductos(p.data ?? []); setIngresos(i.data ?? [])
    if (i.error) setMensaje({ tipo: 'error', texto: 'No se pudieron cargar los ingresos. ¿Ya ejecutaste 15_ingresos_y_stock_estricto.sql? ' + i.error.message })
  }
  useEffect(() => { cargar() }, []) // eslint-disable-line

  const nombreProducto = useMemo(() => Object.fromEntries(productos.map((p) => [p.id, p.nombre])), [productos])
  const nombreLocal = useMemo(() => Object.fromEntries(locales.map((l) => [l.id, l.nombre])), [locales])
  const proveedores = useMemo(
    () => [...new Set(ingresos.map((i) => i.proveedor_nombre).filter(Boolean))].sort(), [ingresos])
  const pendientes = ingresos.filter((i) => i.estado === 'por_confirmar')
  const visibles = vista === 'pendientes' ? pendientes : ingresos

  const sugerencias = useMemo(() => {
    if (!borrador || !buscaProd.trim()) return []
    const q = sinTildes(buscaProd).split(/\s+/).filter(Boolean)
    const usados = new Set(borrador.lineas.map((l) => l.producto_id))
    return productos
      .filter((p) => !usados.has(p.id) && q.every((w) => sinTildes(`${p.nombre} ${p.marca ?? ''}`).includes(w)))
      .slice(0, 8)
  }, [borrador, buscaProd, productos])

  const nuevo = () => {
    setMensaje(null); setBuscaProd('')
    setBorrador({ local: locales[0]?.id ?? '', proveedor: '', documento: '', fecha: hoy(), nota: '', lineas: [] })
  }

  const registrar = async (e) => {
    e.preventDefault()
    if (!borrador.lineas.length) return setMensaje({ tipo: 'error', texto: 'Agrega al menos un producto.' })
    setOcupado(true); setMensaje(null)
    const { error } = await supabase.rpc('registrar_ingreso', {
      p_local: borrador.local,
      p_proveedor: borrador.proveedor.trim() || null,
      p_documento: borrador.documento.trim() || null,
      p_fecha: borrador.fecha || null,
      p_nota: borrador.nota.trim() || null,
      p_items: borrador.lineas.map((l) => ({ producto_id: l.producto_id, cantidad: parseInt(l.cantidad, 10) })),
    })
    setOcupado(false)
    if (error) return setMensaje({ tipo: 'error', texto: error.message })
    setBorrador(null)
    setVista(esAdmin ? 'todos' : 'pendientes')
    setMensaje({
      tipo: 'ok',
      texto: esAdmin
        ? 'Ingreso registrado y confirmado: el stock ya subió.'
        : 'Ingreso registrado. El stock subirá cuando un administrador lo confirme.',
    })
    await cargar(); onCambio?.()
  }

  const accion = async (ingreso, rpc, args, pedirMotivo, textoMotivo) => {
    let motivo = null
    if (pedirMotivo) {
      motivo = window.prompt(textoMotivo)
      if (!motivo || !motivo.trim()) return
    }
    setOcupado(true); setMensaje(null)
    const { error } = await supabase.rpc(rpc, { ...args, ...(motivo ? { p_motivo: motivo.trim() } : {}) })
    setOcupado(false)
    if (error) return setMensaje({ tipo: 'error', texto: error.message })
    await cargar(); onCambio?.()
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-zinc-900/40 backdrop-blur-[2px] p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-emerald-200 bg-white p-6 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-bold text-zinc-800"><PackagePlus className="w-5 h-5 text-zinc-500" />Ingresos de mercadería</h3>
          <button type="button" onClick={onCerrar} className="text-zinc-400 hover:text-zinc-700"><X className="w-5 h-5" /></button>
        </div>

        {mensaje && (
          <p className={`mb-3 rounded-lg p-2 text-sm ${mensaje.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{mensaje.texto}</p>
        )}

        {!borrador && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setVista('pendientes')}
              className={`rounded-xl px-3 py-1.5 text-sm font-bold ${vista === 'pendientes' ? 'bg-amber-500 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
              Por confirmar ({pendientes.length})
            </button>
            <button type="button" onClick={() => setVista('todos')}
              className={`rounded-xl px-3 py-1.5 text-sm font-bold ${vista === 'todos' ? 'bg-zinc-700 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
              Historial
            </button>
            <button type="button" onClick={nuevo}
              className="ml-auto rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white hover:bg-emerald-700">
              <Plus className="inline w-4 h-4 -mt-0.5 mr-1" />Nuevo ingreso
            </button>
          </div>
        )}

        {/* Formulario */}
        {borrador && (
          <form onSubmit={registrar} className="mb-4 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <p className="text-sm font-bold text-zinc-800">Nuevo ingreso de mercadería</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-zinc-600">Entra a
                <select className={`${IN} mt-1 font-normal`} value={borrador.local} onChange={(e) => setBorrador({ ...borrador, local: e.target.value })}>
                  {locales.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
                </select>
              </label>
              <label className="block text-xs font-medium text-zinc-600">Fecha
                <input type="date" required className={`${IN} mt-1 font-normal`} value={borrador.fecha} onChange={(e) => setBorrador({ ...borrador, fecha: e.target.value })} />
              </label>
              <label className="block text-xs font-medium text-zinc-600">Proveedor
                <input className={`${IN} mt-1 font-normal`} list="lista-proveedores" value={borrador.proveedor} onChange={(e) => setBorrador({ ...borrador, proveedor: e.target.value })} />
                <datalist id="lista-proveedores">{proveedores.map((x) => <option key={x} value={x} />)}</datalist>
              </label>
              <label className="block text-xs font-medium text-zinc-600">N.º de factura o guía
                <input className={`${IN} mt-1 font-normal`} value={borrador.documento} onChange={(e) => setBorrador({ ...borrador, documento: e.target.value })} />
              </label>
              <label className="block text-xs font-medium text-zinc-600 sm:col-span-2">Nota (opcional)
                <input className={`${IN} mt-1 font-normal`} value={borrador.nota} onChange={(e) => setBorrador({ ...borrador, nota: e.target.value })} />
              </label>
            </div>

            <div className="relative">
              <input className={IN} placeholder="Buscar producto para agregar…" value={buscaProd} onChange={(e) => setBuscaProd(e.target.value)} />
              {sugerencias.length > 0 && (
                <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border bg-white shadow-lg">
                  {sugerencias.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-emerald-50"
                        onClick={() => { setBorrador({ ...borrador, lineas: [...borrador.lineas, { producto_id: p.id, cantidad: 1 }] }); setBuscaProd('') }}>
                        <span>{p.nombre} <span className="text-xs text-zinc-400">{p.marca}</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 text-[11px] text-zinc-500">Si el producto es nuevo, créalo primero en Productos (nace con stock 0) y luego regístralo aquí.</p>
            </div>

            {borrador.lineas.length > 0 && (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-zinc-500">
                  <tr><th className="py-1">Producto</th><th className="py-1 text-right">Cantidad</th><th /></tr>
                </thead>
                <tbody className="divide-y divide-emerald-100">
                  {borrador.lineas.map((l) => (
                    <tr key={l.producto_id}>
                      <td className="py-1 text-zinc-800">{nombreProducto[l.producto_id]}</td>
                      <td className="py-1 text-right">
                        <input type="number" min="1" required value={l.cantidad} className="w-24 rounded-lg border px-2 py-1 text-right"
                          onChange={(e) => setBorrador({ ...borrador, lineas: borrador.lineas.map((x) => (x.producto_id === l.producto_id ? { ...x, cantidad: e.target.value } : x)) })} />
                      </td>
                      <td className="py-1 pl-2 text-right">
                        <button type="button" onClick={() => setBorrador({ ...borrador, lineas: borrador.lineas.filter((x) => x.producto_id !== l.producto_id) })}
                          className="text-zinc-400 hover:text-red-600"><X className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <p className="text-[11px] text-zinc-500">
              {esAdmin ? 'Como administrador, el ingreso se confirma al guardarlo y el stock sube de inmediato.'
                : 'El stock NO sube todavía: un administrador debe confirmar el ingreso.'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setBorrador(null)} className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-700">Cancelar</button>
              <button disabled={ocupado} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Guardar ingreso</button>
            </div>
          </form>
        )}

        {/* Lista */}
        {visibles.length ? (
          <ul className="space-y-2">
            {visibles.map((i) => {
              const [etiqueta, color] = ESTADOS[i.estado]
              const items = i.ingreso_items ?? []
              const unidades = items.reduce((a, x) => a + x.cantidad, 0)
              return (
                <li key={i.id} className="rounded-xl border border-zinc-200 bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <button type="button" onClick={() => setAbierto(abierto === i.id ? null : i.id)} className="min-w-0 flex-1 text-left">
                      <b className="text-zinc-900">{numeroIngreso(i)}</b>
                      <span className="ml-2 text-zinc-700">entra a {nombreLocal[i.local_id] ?? '—'}</span>
                      <span className="mt-0.5 block truncate text-xs text-zinc-500">
                        {[i.proveedor_nombre, i.documento].filter(Boolean).join(' · ') || 'Sin proveedor'} · {items.length} prod. · {unidades} u. · {new Date(i.fecha + 'T00:00:00').toLocaleDateString()}
                      </span>
                    </button>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${color}`}>{etiqueta}</span>
                    {esAdmin && i.estado === 'por_confirmar' && (
                      <>
                        <button type="button" disabled={ocupado} onClick={() => accion(i, 'confirmar_ingreso', { p_ingreso: i.id })}
                          className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Confirmar</button>
                        <button type="button" disabled={ocupado} onClick={() => accion(i, 'rechazar_ingreso', { p_ingreso: i.id }, true, 'Motivo del rechazo:')}
                          className="text-xs font-bold text-red-600 hover:underline">Rechazar</button>
                      </>
                    )}
                    {esAdmin && i.estado === 'confirmado' && (
                      <button type="button" disabled={ocupado}
                        onClick={() => accion(i, 'anular_ingreso', { p_ingreso: i.id }, true, `Anular ${numeroIngreso(i)} descuenta esas unidades del stock. Motivo de la anulación:`)}
                        className="text-xs font-bold text-red-600 hover:underline">Anular</button>
                    )}
                  </div>
                  {abierto === i.id && (
                    <ul className="mt-2 divide-y divide-zinc-100 border-t pt-1 text-sm">
                      {items.map((x) => (
                        <li key={x.producto_id} className="flex justify-between py-1">
                          <span className="text-zinc-800">{nombreProducto[x.producto_id] ?? 'Producto'}</span><b>{x.cantidad}</b>
                        </li>
                      ))}
                      {i.nota && <li className="py-1 text-xs text-zinc-500">Nota: {i.nota}</li>}
                      {i.motivo && <li className="py-1 text-xs text-red-600">Motivo: {i.motivo}</li>}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-zinc-400">
            {vista === 'pendientes' ? 'No hay ingresos por confirmar.' : 'Aún no hay ingresos.'}
          </p>
        )}
      </div>
    </div>
  )
}
