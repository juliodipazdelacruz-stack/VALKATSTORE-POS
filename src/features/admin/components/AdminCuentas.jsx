import { useEffect, useMemo, useState } from 'react'
import { supabase } from "@/services/supabase";
import { calcularMes, diasDelMes, hoyLima } from "@/features/asistencia/utils/asistenciaCalculos";
import { Paperclip, X, Upload, Eye, Pencil, Ban, RotateCcw, Trash2, Wallet, Receipt, FileText, History } from 'lucide-react'

const MEDIOS = ['Transferencia', 'Yape', 'Plin', 'Depósito bancario', 'Otro']
const soles = (n) => 'S/ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dolares = (n) => '$ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const fm = (n, m) => (m === 'USD' ? dolares(n) : soles(n))   // formatea según la moneda de la cuenta
const sumaMon = (lista, fn) => lista.reduce((a, x) => { a[x.moneda === 'USD' ? 'USD' : 'PEN'] += Number(fn(x)) || 0; return a }, { PEN: 0, USD: 0 })
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const hoyISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const sumarDias = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const fechaCorta = (iso) => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const venceEn = (m, dia) => { const [y, mo] = m.split('-').map(Number); const ult = new Date(y, mo, 0).getDate(); return `${m}-${String(Math.min(Number(dia) || 1, ult)).padStart(2, '0')}` }
const mesLargo = (m) => new Date(m + '-01T00:00:00').toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
const suma = (arr, f) => arr.reduce((a, x) => a + Number(f(x) || 0), 0)

const CHIP = {
  pendiente: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  parcial: 'bg-blue-50 text-blue-700 border-blue-200',
  vencida: 'bg-red-50 text-red-700 border-red-200',
  pagada: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  anulada: 'bg-zinc-50 text-zinc-400 border-zinc-200 line-through'
}
const ETIQ = { pendiente: 'Pendiente', parcial: 'Pago parcial', vencida: 'Vencida', pagada: 'Pagada', anulada: 'Anulada' }

const inp = 'w-full px-3.5 py-2 border border-zinc-200 rounded-lg text-sm text-zinc-900 bg-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-400 transition'
const lbl = 'block text-xs font-semibold text-zinc-600 mb-1'
const btnP = 'bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-lg transition text-sm shadow-sm disabled:opacity-50'
const btnS = 'bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-700 font-semibold py-2 px-4 rounded-lg transition text-sm'

function Campo({ label, children, className = '' }) {
  return <div className={className}><label className={lbl}>{label}</label>{children}</div>
}

function Modal({ titulo, onCerrar, children, ancho = 'max-w-xl' }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start md:items-center justify-center p-4 overflow-y-auto" onClick={onCerrar}>
      <div className={`bg-white rounded-xl shadow-xl w-full ${ancho} my-4`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200">
          <h3 className="text-lg font-bold text-zinc-800">{titulo}</h3>
          <button onClick={onCerrar} aria-label="Cerrar" className="text-zinc-400 hover:text-zinc-700 text-lg"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  )
}

// Muestra un total por moneda: soles arriba y dólares debajo (o ambos en una línea con enLinea)
function Montos({ t, className = '', secundario = 'text-sm font-semibold text-zinc-500', enLinea = false }) {
  const hayUsd = t.USD > 0, hayPen = t.PEN > 0 || !hayUsd
  if (enLinea) return <>{hayPen && soles(t.PEN)}{hayPen && hayUsd && ' · '}{hayUsd && dolares(t.USD)}</>
  return (
    <>
      {hayPen && <span className={`block ${className}`}>{soles(t.PEN)}</span>}
      {hayUsd && <span className={`block ${hayPen ? secundario : className}`}>{dolares(t.USD)}</span>}
    </>
  )
}

function Tarjeta({ titulo, valor, detalle, color = 'text-zinc-800' }) {
  return (
    <div className="bg-white border border-zinc-200 rounded-xl p-4 shadow-sm">
      <p className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">{titulo}</p>
      <p className={`text-2xl font-bold tracking-tight mt-1 ${color}`}>{valor !== null && typeof valor === 'object' ? <Montos t={valor} /> : valor}</p>
      {detalle && <p className="text-xs text-zinc-400 mt-1">{detalle}</p>}
    </div>
  )
}


const ABIERTAS = ['pendiente', 'parcial', 'vencida']
const LIMITE_MB = 5
const tamano = (b) => b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1) + ' MB'

// Botones de acción con un solo estilo en TODAS las pestañas
const bAcc = 'inline-flex items-center gap-1.5 font-semibold px-2.5 py-1.5 rounded-lg text-xs transition border disabled:opacity-50'
const bPagar = `${bAcc} bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-sm`
const bNeutro = `${bAcc} bg-white hover:bg-zinc-100 text-zinc-700 border-zinc-200`
const bPeligro = `${bAcc} bg-white hover:bg-red-50 text-red-600 border-zinc-200 hover:border-red-200`

function EstadoChip({ o, conSaldo = false }) {
  const abierta = ABIERTAS.includes(o.situacion)
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-bold px-2 py-1 rounded-full border ${CHIP[o.situacion]}`}>
      {ETIQ[o.situacion]}{conSaldo && abierta ? ` · ${fm(o.saldo, o.moneda)}` : ''}
    </span>
  )
}

// Acciones de una cuenta: idénticas en Resumen, Por pagar, Empleados y Servicios
function AccionesObl({ o, pagosDe = [], onPagar, onPagos, onEditar, onAnular, etiquetaEditar = 'Editar' }) {
  const abierta = ABIERTAS.includes(o.situacion)
  return (
    <div className="flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
      {abierta && <button onClick={() => onPagar(o)} className={bPagar}><Wallet className="w-3.5 h-3.5" />Pagar</button>}
      {pagosDe.length > 0 && <button onClick={() => onPagos(o)} className={bNeutro}><History className="w-3.5 h-3.5" />Pagos ({pagosDe.length})</button>}
      {onEditar && o.situacion !== 'anulada' && <button onClick={() => onEditar(o)} className={bNeutro}><Pencil className="w-3.5 h-3.5" />{etiquetaEditar}</button>}
      {onAnular && (o.situacion === 'anulada'
        ? <button onClick={() => onAnular(o, false)} className={bNeutro}><RotateCcw className="w-3.5 h-3.5" />Reactivar</button>
        : o.situacion !== 'pagada' && <button onClick={() => onAnular(o)} className={bPeligro}><Ban className="w-3.5 h-3.5" />Anular</button>)}
    </div>
  )
}

// Acciones de un pago: ver / adjuntar / reemplazar comprobante, eliminar
function AccionesPago({ p, subiendo, onVer, onAdjuntar, onEliminar }) {
  return (
    <div className="flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
      {p.comprobante_path && <button onClick={() => onVer(p.comprobante_path)} className={bNeutro}><Eye className="w-3.5 h-3.5" />Ver</button>}
      <label className={bNeutro + ' cursor-pointer'}>
        <Paperclip className="w-3.5 h-3.5" />{subiendo === p.id ? 'Subiendo…' : p.comprobante_path ? 'Reemplazar' : 'Adjuntar comprobante'}
        <input type="file" hidden disabled={subiendo === p.id} accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onAdjuntar(p, f) }} />
      </label>
      <button onClick={() => onEliminar(p)} className={bPeligro} aria-label="Eliminar pago"><Trash2 className="w-3.5 h-3.5" /></button>
    </div>
  )
}

// Selector de comprobante (mismo en "Registrar pago" y en "Gasto ya pagado")
function ComprobanteInput({ archivo, onChange, notificar }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (archivo && archivo.type.startsWith('image/')) { const u = URL.createObjectURL(archivo); setUrl(u); return () => URL.revokeObjectURL(u) }
    setUrl(null)
  }, [archivo])
  const elegir = (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    if (f.size > LIMITE_MB * 1024 * 1024) return notificar(`El archivo pesa más de ${LIMITE_MB} MB.`, 'aviso')
    onChange(f)
  }
  return (
    <div>
      <label className={lbl}>Comprobante <span className="font-normal text-zinc-400">(recomendado · foto o PDF, máx. {LIMITE_MB} MB)</span></label>
      {archivo ? (
        <div className="flex items-center gap-3 border border-emerald-200 bg-emerald-50 rounded-lg p-2.5">
          {url ? <img src={url} alt="" className="w-12 h-12 object-cover rounded-md border border-emerald-200" />
               : <div className="w-12 h-12 rounded-md bg-white border border-emerald-200 flex items-center justify-center"><FileText className="w-6 h-6 text-emerald-600" /></div>}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-zinc-800 truncate">{archivo.name}</p>
            <p className="text-xs text-zinc-500">{tamano(archivo.size)}</p>
          </div>
          <label className={`${bNeutro} cursor-pointer`}>Cambiar<input type="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf" onChange={elegir} /></label>
          <button type="button" onClick={() => onChange(null)} aria-label="Quitar archivo" className="text-zinc-400 hover:text-red-600"><X className="w-4 h-4" /></button>
        </div>
      ) : (
        <label className="flex flex-col items-center justify-center gap-1 border-2 border-dashed border-zinc-300 hover:border-emerald-400 hover:bg-emerald-50/40 rounded-lg py-4 cursor-pointer transition text-center">
          <Upload className="w-5 h-5 text-zinc-400" />
          <span className="text-sm font-semibold text-zinc-700">Adjuntar comprobante (opcional)</span>
          <span className="text-xs text-zinc-400">Toca para elegir una foto o un PDF</span>
          <input type="file" hidden accept="image/jpeg,image/png,image/webp,application/pdf" onChange={elegir} />
        </label>
      )}
    </div>
  )
}

export default function AdminCuentas({ onVolver, notificar }) {
  const [tab, setTab] = useState('resumen')
  const [mes, setMes] = useState(hoyISO().slice(0, 7))
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [guardandoSueldo, setGuardandoSueldo] = useState(null)
  const [obls, setObls] = useState([])
  const [pagos, setPagos] = useState([])
  const [cats, setCats] = useState([])
  const [provs, setProvs] = useState([])
  const [recs, setRecs] = useState([])
  const [emps, setEmps] = useState([])
  const [modal, setModal] = useState(null)
  const [fSit, setFSit] = useState('abiertas')
  const [fGrupo, setFGrupo] = useState('todos')
  const [busca, setBusca] = useState('')
  const [edSueldo, setEdSueldo] = useState({})
  const [subiendo, setSubiendo] = useState(null)
  const [foco, setFoco] = useState(null)
  const [fComp, setFComp] = useState('todos') // todos | con | sin
  const [consultandoDoc, setConsultandoDoc] = useState(false)

  const cargar = async () => {
    const [o, p, c, v, r, e, u] = await Promise.all([
      supabase.from('v_cuentas_obligaciones').select('*').order('fecha_vencimiento', { ascending: false }).limit(1500),
      supabase.from('cuentas_pagos').select('*').order('fecha_pago', { ascending: false }).order('created_at', { ascending: false }).limit(1500),
      supabase.from('cuentas_categorias').select('*').order('nombre'),
      supabase.from('cuentas_proveedores').select('*').order('nombre'),
      supabase.from('cuentas_recurrentes').select('*').order('concepto'),
      supabase.from('usuarios').select('id, nombre_completo, rol').order('nombre_completo'),
      supabase.from('cuentas_obligaciones').select('id').eq('moneda', 'USD')   // si la columna no existe aún, se ignora el error
    ])
    const err = [o, p, c, v, r, e].find(x => x.error)
    if ((o.data?.length || 0) >= 1500 || (p.data?.length || 0) >= 1500) notificar('Hay 1500 o más registros: los más antiguos no se muestran y algunos totales pueden quedar incompletos.', 'aviso')
    if (err) notificar('No se pudo cargar Cuentas: ' + err.error.message + ' (¿ejecutaste 07_cuentas_admin.sql?)', 'error')
    const usdIds = new Set((u.error ? [] : u.data || []).map(x => x.id))
    const oblsM = (o.data || []).map(x => ({ ...x, moneda: usdIds.has(x.id) ? 'USD' : 'PEN' }))
    const monDe = Object.fromEntries(oblsM.map(x => [x.id, x.moneda]))
    setObls(oblsM); setPagos((p.data || []).map(x => ({ ...x, moneda: monDe[x.obligacion_id] || 'PEN' }))); setCats(c.data || [])
    setProvs(v.data || []); setRecs(r.data || []); setEmps(e.data || [])
    setCargando(false)
  }
  useEffect(() => { cargar() }, [])

  const hoy = hoyISO()
  const en7 = sumarDias(hoy, 7)
  const oblMap = useMemo(() => Object.fromEntries(obls.map(o => [o.id, o])), [obls])
  const catMap = useMemo(() => Object.fromEntries(cats.map(c => [c.id, c])), [cats])

  const pagosPorObl = useMemo(() => {
    const m = {}; pagos.forEach(p => { (m[p.obligacion_id] ||= []).push(p) }); return m
  }, [pagos])
  const pagosDe = (o) => (o ? pagosPorObl[o.id] || [] : [])
  const sinComp = pagos.filter(p => !p.comprobante_path && oblMap[p.obligacion_id])

  const abiertas = obls.filter(o => ['pendiente', 'parcial', 'vencida'].includes(o.situacion))
  const vencidas = abiertas.filter(o => o.situacion === 'vencida')
  const proximas = abiertas.filter(o => o.situacion !== 'vencida' && o.fecha_vencimiento <= en7)
  const delMes = obls.filter(o => o.situacion !== 'anulada' && (o.fecha_vencimiento || '').slice(0, 7) === mes)
  const pagosMes = pagos.filter(p => (p.fecha_pago || '').slice(0, 7) === mes && oblMap[p.obligacion_id])
  const soloSinComp = fComp === 'sin'
  const pagosLista = fComp === 'sin' ? sinComp : fComp === 'con' ? pagosMes.filter(p => p.comprobante_path) : pagosMes
  const porCategoria = Object.entries(pagosMes.reduce((acc, p) => {
    const n = oblMap[p.obligacion_id]?.categoria || 'Otros'
    ;(acc[n] ||= { PEN: 0, USD: 0 })[p.moneda === 'USD' ? 'USD' : 'PEN'] += Number(p.monto); return acc
  }, {})).sort((a, b) => (b[1].PEN + b[1].USD) - (a[1].PEN + a[1].USD))
  const totalPagadoMes = sumaMon(pagosMes, p => p.monto)

  /* ---------- Acciones ---------- */
  const abrirObl = (preset = {}) => setModal({ t: 'obl', d: {
    id: null, concepto: '', categoria_id: '', proveedor_id: '', empleado_id: '', monto_total: '', fecha_vencimiento: hoy,
    notas: '', yaPagada: false, fecha_pago: hoy, moneda: 'PEN', medio: 'Transferencia', cuenta_detalle: '', referencia: '', archivo: null, ...preset } })

  const editarObl = (o) => abrirObl({ id: o.id, concepto: o.concepto, categoria_id: o.categoria_id, proveedor_id: o.proveedor_id || '',
    empleado_id: o.empleado_id || '', monto_total: String(o.monto_total), fecha_vencimiento: o.fecha_vencimiento, notas: o.notas || '', moneda: o.moneda || 'PEN', _pagado: Number(o.pagado), _desc: Number(o.descuento) })

  const subirComprobante = async (obligacionId, archivo) => {
    const ruta = `${obligacionId}/${Date.now()}-${archivo.name.replace(/[^\w.-]/g, '_')}`
    const up = await supabase.storage.from('comprobantes').upload(ruta, archivo, { contentType: archivo.type })
    if (up.error) throw up.error
    return ruta
  }

  const guardarObl = async () => {
    const d = modal.d, usd = !d.id && d.moneda === 'USD', monto = Number(d.monto_total), g = catMap[d.categoria_id]?.grupo
    if (!d.concepto.trim()) return notificar('Escribe el concepto.', 'error')
    if (!d.categoria_id) return notificar('Elige la categoría.', 'error')
    if (!(monto > 0)) return notificar('El monto debe ser mayor a cero.', 'error')
    if (!d.fecha_vencimiento) return notificar('Indica la fecha de vencimiento.', 'error')
    if (g === 'personal' && !d.empleado_id) return notificar('Elige el empleado.', 'error')
    if (d.id && monto - (d._desc || 0) < (d._pagado || 0)) return notificar('El monto no puede ser menor a lo ya pagado (' + fm(d._pagado, d.moneda) + ').', 'error')
    setGuardando(true)
    const fila = { concepto: d.concepto.trim(), categoria_id: d.categoria_id, proveedor_id: g === 'personal' ? null : (d.proveedor_id || null), empleado_id: g === 'personal' ? (d.empleado_id || null) : null,
      monto_total: monto, fecha_vencimiento: d.fecha_vencimiento, periodo: d.fecha_vencimiento.slice(0, 7) + '-01', notas: d.notas.trim() || null,
      ...(usd ? { moneda: 'USD' } : {}),
      ...(d.recurrente_id && !d.id ? { recurrente_id: d.recurrente_id } : {}) }
    let res
    if (d.id) res = await supabase.from('cuentas_obligaciones').update(fila).eq('id', d.id)
    else res = await supabase.from('cuentas_obligaciones').insert([fila]).select().single()
    if (res.error) { setGuardando(false); return notificar('Error al guardar: ' + res.error.message + (usd ? ' (¿ejecutaste 08_cuentas_moneda.sql?)' : ''), 'error') }
    if (!d.id && d.yaPagada) {
      let ruta = null
      if (d.archivo) {
        try { ruta = await subirComprobante(res.data.id, d.archivo) }
        catch (e) { notificar('No se pudo subir el comprobante (' + e.message + '). Podrás adjuntarlo después desde "Pagos realizados".', 'aviso') }
      }
      const { error } = await supabase.from('cuentas_pagos').insert([{ obligacion_id: res.data.id, fecha_pago: d.fecha_pago, monto,
        medio: d.medio, cuenta_detalle: d.cuenta_detalle.trim() || null, referencia: d.referencia.trim() || null, comprobante_path: ruta }])
      if (error) { if (ruta) await supabase.storage.from('comprobantes').remove([ruta]); notificar('Se guardó la cuenta, pero falló el pago: ' + error.message, 'error') }
    }
    setGuardando(false); setModal(null); notificar('Guardado', 'exito'); cargar()
  }

  const anular = async (o, hacer = true) => {
    if (hacer && !window.confirm(`¿Anular "${o.concepto}"? Dejará de contar como cuenta por pagar${pagosDe(o).length ? '; los pagos ya registrados se mantienen en los totales de pagos' : ''}.`)) return
    const { error } = await supabase.from('cuentas_obligaciones').update({ estado: hacer ? 'anulada' : 'activa' }).eq('id', o.id)
    if (error) return notificar('Error: ' + error.message, 'error')
    notificar(hacer ? 'Cuenta anulada' : 'Cuenta reactivada', 'exito'); cargar()
  }

  // Asistencia del mes del sueldo (faltas y tardanzas → descuento sugerido)
  const cargarAsistenciaSueldo = async (o) => {
    const m = String(o.periodo || o.fecha_vencimiento || '').slice(0, 7)
    if (!m) return null
    const primero = `${m}-01`, ultimo = diasDelMes(m).at(-1)
    const [c, h, a, x, r, pr] = await Promise.all([
      supabase.from('asistencia_empleados').select('activo, control_desde').eq('usuario_id', o.empleado_id).maybeSingle(),
      supabase.from('asistencia_horarios').select('*').eq('usuario_id', o.empleado_id),
      supabase.from('asistencias').select('*').eq('usuario_id', o.empleado_id).gte('fecha', primero).lte('fecha', ultimo),
      supabase.from('asistencia_excepciones').select('*').gte('fecha', primero).lte('fecha', ultimo),
      supabase.from('asistencia_reglas').select('*').eq('id', 1).maybeSingle(),
      // programación por fecha (±1 semana por el descanso semanal); si aún no existe la tabla, se ignora
      supabase.from('asistencia_programacion').select('*').eq('usuario_id', o.empleado_id).gte('fecha', sumarDias(primero, -7)).lte('fecha', sumarDias(ultimo, 7))
    ])
    if ([c, h, a, x, r].some((z) => z.error)) return null              // aún no se ejecutó el SQL: no estorba
    const programacion = pr.error ? [] : pr.data || []
    if (!c.data?.activo || (!h.data?.length && !programacion.length)) return { sin: true, mes: m }
    return calcularMes({ mes: m, hoy: hoyLima(), usuarioId: o.empleado_id, control_desde: c.data.control_desde,
      horarios: h.data, programacion, asistencias: a.data || [], excepciones: x.data || [], reglas: r.data || {}, sueldo: Number(o.monto_total) })
  }
  const abrirPago = (o) => {
    setModal({ t: 'pago', d: { o, monto: String(Number(o.saldo).toFixed(2)), fecha_pago: hoy, medio: 'Transferencia',
      cuenta_detalle: '', referencia: '', notas: '', archivo: null, asis: null } })
    if (o.empleado_id && o.categoria === 'Sueldos') {
      cargarAsistenciaSueldo(o)
        .then((asis) => { if (asis) setModal((m) => (m && m.t === 'pago' && m.d.o.id === o.id ? { ...m, d: { ...m.d, asis } } : m)) })
        .catch(() => {})
    }
  }
  const aplicarDescuentoAsistencia = async (o, monto) => {
    const { error } = await supabase.from('cuentas_obligaciones').update({ descuento: monto }).eq('id', o.id)
    if (error) return notificar('No se pudo aplicar el descuento: ' + error.message, 'error')
    notificar('Descuento por asistencia aplicado', 'exito')
    await cargar()
    const saldo = Math.max(0, Number(o.monto_total) - monto - Number(o.pagado || 0))
    setModal((m) => (m && m.t === 'pago' && m.d.o.id === o.id
      ? { ...m, d: { ...m.d, o: { ...m.d.o, descuento: monto, saldo }, monto: saldo.toFixed(2) } } : m))
  }

  const guardarPago = async () => {
    const d = modal.d, monto = Number(d.monto)   // el pago va en la misma moneda de la cuenta
    if (!(monto > 0)) return notificar('El monto debe ser mayor a cero.', 'error')
    if (monto > Number(d.o.saldo) + 0.001) return notificar('El monto supera el saldo pendiente (' + fm(d.o.saldo, d.o.moneda) + ').', 'error')
    setGuardando(true)
    let ruta = null
    if (d.archivo) {
      try { ruta = await subirComprobante(d.o.id, d.archivo) }
      catch (e) { setGuardando(false); return notificar('No se pudo subir el comprobante: ' + e.message, 'error') }
    }
    const { error } = await supabase.from('cuentas_pagos').insert([{ obligacion_id: d.o.id, fecha_pago: d.fecha_pago, monto, medio: d.medio,
      cuenta_detalle: d.cuenta_detalle.trim() || null, referencia: d.referencia.trim() || null, comprobante_path: ruta, notas: d.notas.trim() || null }])
    setGuardando(false)
    if (error) {
      if (ruta) await supabase.storage.from('comprobantes').remove([ruta])
      return notificar('Error al registrar el pago: ' + error.message, 'error')
    }
    setModal(null); notificar(ruta ? 'Pago registrado con comprobante' : 'Pago registrado', 'exito'); cargar()
  }

  // Adjuntar o reemplazar el comprobante de un pago ya registrado
  const adjuntarAPago = async (p, archivo) => {
    if (archivo.size > LIMITE_MB * 1024 * 1024) return notificar(`El archivo pesa más de ${LIMITE_MB} MB.`, 'aviso')
    setSubiendo(p.id)
    try {
      const ruta = await subirComprobante(p.obligacion_id, archivo)
      const { error } = await supabase.from('cuentas_pagos').update({ comprobante_path: ruta }).eq('id', p.id)
      if (error) { await supabase.storage.from('comprobantes').remove([ruta]); throw error }
      if (p.comprobante_path) await supabase.storage.from('comprobantes').remove([p.comprobante_path])
      notificar('Comprobante guardado', 'exito'); await cargar()
    } catch (e) {
      notificar('No se pudo guardar el comprobante: ' + e.message + (/policy|permission|row-level/i.test(e.message) ? ' (falta permiso de edición en cuentas_pagos; revisa el SQL de políticas)' : ''), 'error')
    }
    setSubiendo(null)
  }

  const verComprobante = async (ruta) => {
    const { data, error } = await supabase.storage.from('comprobantes').createSignedUrl(ruta, 300)
    if (error) return notificar('No se pudo abrir el comprobante: ' + error.message, 'error')
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  const eliminarPago = async (p) => {
    if (!window.confirm(`¿Eliminar el pago de ${fm(p.monto, p.moneda)}? La cuenta volverá a tener saldo pendiente.`)) return
    const { error } = await supabase.from('cuentas_pagos').delete().eq('id', p.id)
    if (error) return notificar('Error: ' + error.message, 'error')
    if (p.comprobante_path) await supabase.storage.from('comprobantes').remove([p.comprobante_path])
    notificar('Pago eliminado', 'exito'); cargar()
  }

  const generarMes = async () => {
    const { data, error } = await supabase.rpc('generar_obligaciones_mes', { p_mes: mes + '-01' })
    if (error) return notificar('Error al generar: ' + error.message, 'error')
    notificar(data > 0 ? `Se generaron ${data} cuentas para ${mesLargo(mes)}` : `No había nada nuevo que generar para ${mesLargo(mes)}`, data > 0 ? 'exito' : 'aviso')
    cargar()
  }

  const guardarRec = async () => {
    const d = modal.d, monto = Number(d.monto), dia = Number(d.dia_vencimiento), g = catMap[d.categoria_id]?.grupo
    if (!d.concepto.trim() || !d.categoria_id) return notificar('Completa el concepto y la categoría.', 'error')
    if (!(monto > 0)) return notificar('El monto debe ser mayor a cero.', 'error')
    if (!(dia >= 1 && dia <= 31)) return notificar('El día de vencimiento debe estar entre 1 y 31.', 'error')
    if (g === 'personal' && !d.empleado_id) return notificar('Elige el empleado.', 'error')
    const fila = { concepto: d.concepto.trim(), categoria_id: d.categoria_id, proveedor_id: g === 'personal' ? null : (d.proveedor_id || null), empleado_id: g === 'personal' ? (d.empleado_id || null) : null,
      monto, dia_vencimiento: dia, activo: !!d.activo }
    setGuardando(true)
    const { error } = d.id ? await supabase.from('cuentas_recurrentes').update(fila).eq('id', d.id) : await supabase.from('cuentas_recurrentes').insert([fila])
    setGuardando(false)
    if (error) return notificar('Error al guardar: ' + error.message, 'error')
    setModal(null); notificar('Guardado', 'exito'); cargar()
  }

  // Trae el nombre / razón social desde RENIEC o SUNAT (misma Edge Function que usa el POS). Devuelve el nombre o null.
  const consultarDocProv = async (documento, idActual = null) => {
    const numero = String(documento || '').trim()
    const tipo = /^\d{8}$/.test(numero) ? 'dni' : /^\d{11}$/.test(numero) ? 'ruc' : null
    if (!tipo) { notificar('Ingresa un DNI de 8 dígitos o un RUC de 11 dígitos para consultar.', 'aviso'); return null }
    const existente = provs.find(p => p.documento === numero && p.id !== idActual)
    if (existente) { notificar(`${existente.nombre} ya está registrado con ese documento.`, 'aviso'); return null }
    setConsultandoDoc(true)
    try {
      const { data, error } = await supabase.functions.invoke('consulta-documento', { body: { tipo, numero } })
      if (error) throw error
      if (!data?.ok) { notificar((data?.mensaje || 'No se encontraron datos.') + ' Puedes escribir el nombre manualmente.', 'aviso'); return null }
      return data.nombre
    } catch (e) {
      notificar('No se pudo consultar el documento. Puedes escribir el nombre manualmente.', 'error'); return null
    } finally { setConsultandoDoc(false) }
  }

  const consultarProveedor = async () => {
    const nombre = await consultarDocProv(modal.d.documento, modal.d.id)
    if (nombre) setModal((m) => (m && m.t === 'prov' ? { ...m, d: { ...m.d, nombre, consultado: true } } : m))
  }

  // Alta rápida de proveedor desde el formulario de una cuenta o pago fijo
  const crearProveedorRapido = async (d, set) => {
    const nombre = (d.np_nombre || '').trim(), doc = (d.np_doc || '').trim()
    if (!nombre) return notificar('Escribe el nombre del proveedor.', 'error')
    if (doc && provs.some(p => p.documento === doc)) return notificar('Ya existe un proveedor con ese documento.', 'error')
    const { data, error } = await supabase.from('cuentas_proveedores').insert([{ nombre, documento: doc || null, activo: true }]).select().single()
    if (error) return notificar('Error: ' + (error.code === '23505' ? 'ya existe un proveedor con ese nombre.' : error.message), 'error')
    setProvs(l => [...l, data].sort((x, y) => x.nombre.localeCompare(y.nombre)))
    set({ proveedor_id: data.id, nuevoProv: false, np_doc: '', np_nombre: '', np_ok: false })
    notificar('Proveedor agregado y seleccionado', 'exito')
  }

  const guardarSimple = async (tabla, fila, id) => {
    const { error } = id ? await supabase.from(tabla).update(fila).eq('id', id) : await supabase.from(tabla).insert([fila])
    if (error) return notificar('Error: ' + (error.code === '23505' ? 'ya existe uno con ese nombre.' : error.message), 'error')
    setModal(null); notificar('Guardado', 'exito'); cargar()
  }

  /* ---------- Empleados (planilla) y servicios del mes ---------- */
  const catSueldos = cats.find(c => c.nombre === 'Sueldos')
  const esSueldoRec = (r) => !!r.empleado_id && r.categoria_id === catSueldos?.id
  const recDe = (uid) => recs.find(r => r.empleado_id === uid && r.categoria_id === catSueldos?.id)
  const oblDe = (r) => r ? obls.find(o => o.recurrente_id === r.id && (o.periodo || '').slice(0, 7) === mes) : undefined

  const asegurarObl = async (r, nombre) => {
    const ex = oblDe(r)
    const datos = { monto_total: Number(r.monto), fecha_vencimiento: venceEn(mes, r.dia_vencimiento) }
    if (!ex) return supabase.from('cuentas_obligaciones').insert([{ concepto: r.empleado_id ? `Sueldo · ${nombre}` : r.concepto,
      categoria_id: r.categoria_id, proveedor_id: r.proveedor_id || null, empleado_id: r.empleado_id || null, recurrente_id: r.id, periodo: mes + '-01', ...datos }])
    if (ex.estado === 'anulada' || ex.situacion === 'anulada') return supabase.from('cuentas_obligaciones').update({ estado: 'activa', ...datos }).eq('id', ex.id)
    if (Number(ex.pagado) === 0) return supabase.from('cuentas_obligaciones').update(datos).eq('id', ex.id)
    return { error: null }
  }

  const guardarSueldo = async (u) => {
    if (!catSueldos) return notificar('Falta la categoría "Sueldos". Ejecuta el SQL 07_cuentas_admin.sql.', 'error')
    const r0 = recDe(u.id), v = edSueldo[u.id] || {}
    const monto = Number(v.monto ?? r0?.monto), dia = Number(v.dia ?? r0?.dia_vencimiento ?? 30)
    if (!(monto > 0)) return notificar('Escribe el sueldo mensual de ' + u.nombre_completo + '.', 'error')
    if (!(dia >= 1 && dia <= 31)) return notificar('El día de pago debe estar entre 1 y 31.', 'error')
    setGuardandoSueldo(u.id)
    let rec = r0
    if (r0) {
      const { error } = await supabase.from('cuentas_recurrentes').update({ monto, dia_vencimiento: dia, activo: true }).eq('id', r0.id)
      if (error) { setGuardandoSueldo(null); return notificar('Error: ' + error.message, 'error') }
      rec = { ...r0, monto, dia_vencimiento: dia }
    } else {
      const { data, error } = await supabase.from('cuentas_recurrentes').insert([{ concepto: `Sueldo · ${u.nombre_completo}`, categoria_id: catSueldos.id,
        empleado_id: u.id, monto, dia_vencimiento: dia }]).select().single()
      if (error) { setGuardandoSueldo(null); return notificar('Error: ' + error.message, 'error') }
      rec = data
    }
    const { error: e2 } = await asegurarObl(rec, u.nombre_completo)
    setGuardandoSueldo(null)
    if (e2) return notificar('Se guardó el sueldo, pero no se pudo crear el pago pendiente: ' + e2.message, 'error')
    setEdSueldo(s => { const n = { ...s }; delete n[u.id]; return n })
    notificar(`Sueldo guardado. Pago pendiente de ${mesLargo(mes)} listo.`, 'exito'); cargar()
  }

  const generarSueldos = async () => {
    const lista = emps.map(u => [u, recDe(u.id)]).filter(([, r]) => r && r.activo && !oblDe(r))
    if (!emps.some(u => recDe(u.id))) return notificar('Asigna primero un sueldo a tus empleados.', 'aviso')
    if (!lista.length) return notificar('Los sueldos de ' + mesLargo(mes) + ' ya estaban generados.', 'aviso')
    setGuardando(true)
    for (const [u, r] of lista) {
      const { error } = await asegurarObl(r, u.nombre_completo)
      if (error) { setGuardando(false); return notificar('Error: ' + error.message, 'error') }
    }
    setGuardando(false); notificar(`Se generaron ${lista.length} sueldos pendientes de ${mesLargo(mes)}`, 'exito'); cargar()
  }

  /* ---------- Piezas de interfaz ---------- */
  const SelCat = ({ d, set }) => (
    <Campo label="Categoría">
      <select className={inp} value={d.categoria_id} onChange={(e) => set({ categoria_id: e.target.value })}>
        <option value="">— Elegir —</option>
        {cats.filter(c => (c.activa && c.nombre !== 'Adelantos') || c.id === d.categoria_id).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
    </Campo>
  )
  const Relacion = ({ d, set }) => {
    const g = catMap[d.categoria_id]?.grupo
    if (g === 'personal') return (
      <Campo label="Empleado">
        <select className={inp} value={d.empleado_id} onChange={(e) => set({ empleado_id: e.target.value })}>
          <option value="">— Elegir —</option>{emps.map(u => <option key={u.id} value={u.id}>{u.nombre_completo}</option>)}
        </select>
      </Campo>)
    if (g === 'proveedor') return (
      <Campo label="Proveedor" className={d.nuevoProv ? 'col-span-2' : ''}>
        <select className={inp} value={d.proveedor_id} onChange={(e) => set({ proveedor_id: e.target.value })}>
          <option value="">— Sin proveedor —</option>{provs.filter(p => p.activo || p.id === d.proveedor_id).map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
        {!d.nuevoProv
          ? <button type="button" onClick={() => set({ nuevoProv: true })} className="mt-1 text-xs font-semibold text-blue-600 hover:underline">+ Nuevo proveedor</button>
          : (
            <div className="mt-2 border border-zinc-200 rounded-lg p-3 bg-zinc-50 space-y-2">
              <div className="flex gap-2">
                <input className={inp} inputMode="numeric" placeholder="DNI (8) o RUC (11)" value={d.np_doc || ''}
                  onChange={(e) => set({ np_doc: e.target.value, np_ok: false })}
                  onKeyDown={async (e) => { if (e.key === 'Enter') { e.preventDefault(); const n = await consultarDocProv(d.np_doc); if (n) set({ np_nombre: n, np_ok: true }) } }} />
                <button type="button" disabled={consultandoDoc} onClick={async () => { const n = await consultarDocProv(d.np_doc); if (n) set({ np_nombre: n, np_ok: true }) }}
                  className="px-3 bg-zinc-900 hover:bg-zinc-700 disabled:bg-zinc-300 text-white text-xs font-bold rounded-lg whitespace-nowrap transition">{consultandoDoc ? 'Consultando…' : 'Consultar'}</button>
              </div>
              <input className={inp} placeholder="Nombre o razón social" value={d.np_nombre || ''} onChange={(e) => set({ np_nombre: e.target.value })} />
              {d.np_ok && <p className="text-[11px] font-semibold text-emerald-600">Datos obtenidos de RENIEC/SUNAT. Puedes corregirlos.</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => set({ nuevoProv: false })} className={btnS}>Cancelar</button>
                <button type="button" onClick={() => crearProveedorRapido(d, set)} className={btnP}>Guardar proveedor</button>
              </div>
            </div>)}
      </Campo>)
    return null
  }
  const CamposPago = ({ d, set }) => (
    <div className="grid grid-cols-2 gap-3">
      <Campo label="Fecha de pago"><input type="date" className={inp} value={d.fecha_pago} onChange={(e) => set({ fecha_pago: e.target.value })} /></Campo>
      <Campo label="Medio de pago">
        <select className={inp} value={d.medio} onChange={(e) => set({ medio: e.target.value })}>{MEDIOS.map(m => <option key={m}>{m}</option>)}</select>
      </Campo>
      <Campo label="Cuenta o número (opcional)"><input className={inp} value={d.cuenta_detalle} onChange={(e) => set({ cuenta_detalle: e.target.value })} placeholder="BCP cta. corriente, Yape 999…" /></Campo>
      <Campo label="N.º de operación (opcional)"><input className={inp} value={d.referencia} onChange={(e) => set({ referencia: e.target.value })} /></Campo>
      <div className="col-span-2"><ComprobanteInput archivo={d.archivo} onChange={(f) => set({ archivo: f })} notificar={notificar} /></div>
    </div>
  )

  const filas = obls.filter(o => {
    if (foco) return o.id === foco
    const sit = fSit === 'abiertas' ? ['pendiente', 'parcial', 'vencida'].includes(o.situacion) : fSit === 'todas' ? true : o.situacion === fSit
    const q = busca.trim().toLowerCase()
    return sit && (fGrupo === 'todos' || o.grupo === fGrupo) &&
      (!q || `${o.concepto} ${o.categoria} ${o.proveedor || ''} ${o.empleado || ''}`.toLowerCase().includes(q))
  }).sort((a, b) => fSit === 'pagada' || fSit === 'todas' ? b.fecha_vencimiento.localeCompare(a.fecha_vencimiento) : a.fecha_vencimiento.localeCompare(b.fecha_vencimiento))

  const FilaAtencion = ({ o }) => (
    <div className="flex items-center gap-3 py-2.5 border-b border-zinc-100 last:border-0">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-zinc-800 truncate">{o.concepto}{o.empleado ? ` · ${o.empleado}` : o.proveedor ? ` · ${o.proveedor}` : ''}</p>
        <p className={`text-xs ${o.situacion === 'vencida' ? 'text-red-600 font-semibold' : 'text-zinc-500'}`}>
          {o.situacion === 'vencida' ? 'Venció el ' : 'Vence el '}{fechaCorta(o.fecha_vencimiento)}</p>
      </div>
      <span className="font-bold text-zinc-800 text-sm">{fm(o.saldo, o.moneda)}</span>
      <button onClick={() => irAPagar(o)} className={bPagar}><Wallet className="w-3.5 h-3.5" />Ir a pagar</button>
    </div>
  )

  // El pago se hace SOLO en "Por pagar": las demás pestañas envían aquí
  const irAPagar = (o) => { setFoco(o.id); setBusca(''); setFSit('todas'); setFGrupo('todos'); setTab('porpagar') }

  // Un solo juego de acciones para todas las pestañas
  const acciones = (o, extra = {}) => (
    <AccionesObl o={o} pagosDe={pagosDe(o)} onPagar={abrirPago} onPagos={(x) => setModal({ t: 'detalle', id: x.id })}
      onEditar={editarObl} onAnular={anular} {...extra} />
  )

  if (cargando) return <p className="text-zinc-500">Cargando cuentas…</p>

  const TABS = [['resumen', 'Resumen'], ['porpagar', 'Por pagar', abiertas.length, vencidas.length ? 'rojo' : 'gris'], ['empleados', 'Empleados'], ['servicios', 'Servicios y alquiler'],
    ['pagos', 'Pagos realizados'], ['catalogos', 'Proveedores y categorías']]
  const BADGE = { rojo: 'bg-red-100 text-red-700', ambar: 'bg-amber-100 text-amber-700', gris: 'bg-zinc-100 text-zinc-600' }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-zinc-200 overflow-hidden">
      <div className="p-6 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3 bg-zinc-50">
        <div>
          <h2 className="text-xl font-bold text-zinc-800">Cuentas y pagos</h2>
          <p className="text-xs text-zinc-500 mt-1">Cuentas por pagar, sueldos, servicios y pagos realizados.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => abrirObl()} className={btnP}>+ Nueva cuenta por pagar</button>
          <button onClick={() => abrirObl({ yaPagada: true })} className={btnS}>+ Gasto ya pagado</button>
          <button onClick={onVolver} className="text-zinc-500 hover:text-zinc-800 font-medium text-sm ml-2">← Volver</button>
        </div>
      </div>

      <nav role="tablist" aria-label="Secciones de cuentas y pagos"
        className="flex gap-1 overflow-x-auto px-4 border-b border-zinc-200 bg-white [&::-webkit-scrollbar]:hidden"
        style={{ scrollbarWidth: 'none' }}>
        {TABS.map(([id, t, n, color]) => (
          <button key={id} role="tab" aria-selected={tab === id}
            onClick={(e) => { setFoco(null); setTab(id); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }}
            className={'shrink-0 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition ' + (tab === id ? 'border-zinc-900 text-zinc-900' : 'border-transparent text-zinc-500 hover:text-zinc-800 hover:border-zinc-300')}>
            {t}{n > 0 && <span className={`ml-2 text-[11px] font-bold px-1.5 py-0.5 rounded-full ${BADGE[color]}`}>{n}</span>}</button>
        ))}
      </nav>

      <div className="p-6">
      {cats.length === 0 && (
        <div className="mb-5 bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          No hay categorías de gasto cargadas. Ejecuta <b>07_cuentas_admin.sql</b> en Supabase y recarga la página.
        </div>
      )}

      {/* ---------- RESUMEN ---------- */}
      {tab === 'resumen' && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <label className="text-sm font-bold text-zinc-600">Mes</label>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg text-sm" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tarjeta titulo="Por pagar este mes" valor={sumaMon(delMes.filter(o => o.saldo > 0), o => o.saldo)} detalle={`${delMes.filter(o => o.saldo > 0).length} cuentas con saldo`} color="text-amber-600" />
            <Tarjeta titulo="Pagado este mes" valor={totalPagadoMes} detalle={`${pagosMes.length} pagos`} color="text-emerald-700" />
            <Tarjeta titulo="Vencido (todas)" valor={sumaMon(vencidas, o => o.saldo)} detalle={`${vencidas.length} cuentas vencidas`} color={vencidas.length ? 'text-red-600' : 'text-zinc-800'} />
            <Tarjeta titulo="Vence en 7 días" valor={sumaMon(proximas, o => o.saldo)} detalle={`${proximas.length} cuentas`} />
          </div>
          <div className="grid lg:grid-cols-2 gap-5">
            <div className="bg-white border border-zinc-200 rounded-xl p-5">
              <h3 className="font-bold text-zinc-800 mb-2">Requiere atención</h3>
              {[...vencidas, ...proximas].length === 0
                ? <p className="text-sm text-zinc-400 py-4">Todo al día. No hay cuentas vencidas ni por vencer esta semana.</p>
                : [...vencidas, ...proximas].slice(0, 8).map(o => <FilaAtencion key={o.id} o={o} />)}
            </div>
            <div className="bg-white border border-zinc-200 rounded-xl p-5">
              <h3 className="font-bold text-zinc-800 mb-3">Dónde se fue el dinero en {mesLargo(mes)}</h3>
              {porCategoria.length === 0 ? <p className="text-sm text-zinc-400 py-4">Aún no hay pagos registrados este mes.</p> : porCategoria.map(([n, m]) => (
                <div key={n} className="mb-3">
                  <div className="flex justify-between text-sm"><span className="font-medium text-zinc-700">{n}</span><span className="font-bold text-zinc-800 text-right"><Montos t={m} secundario="block text-xs font-semibold text-zinc-500" /></span></div>
                  <div className="h-2 bg-zinc-100 rounded-full mt-1"><div className="h-2 bg-emerald-500 rounded-full" style={{ width: `${Math.max(4, (m.PEN > 0 ? m.PEN / (totalPagadoMes.PEN || 1) : m.USD / (totalPagadoMes.USD || 1)) * 100)}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- POR PAGAR ---------- */}
      {tab === 'porpagar' && (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          {foco && oblMap[foco] && (
            <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center gap-3 text-sm">
              <span className="text-emerald-800">Mostrando solo: <b>{oblMap[foco].concepto}</b></span>
              <button onClick={() => { setFoco(null); setFSit('abiertas') }} className="ml-auto text-xs font-semibold text-emerald-700 underline">Ver todas las cuentas</button>
            </div>
          )}
          <div className="p-4 bg-zinc-50 border-b border-zinc-200 flex flex-col lg:flex-row gap-3">
            <input className={inp + ' flex-1'} placeholder="Buscar por concepto, proveedor o empleado…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select className={inp + ' lg:w-48'} value={fSit} onChange={(e) => setFSit(e.target.value)}>
              <option value="abiertas">Por pagar (abiertas)</option><option value="vencida">Solo vencidas</option>
              <option value="pagada">Pagadas</option><option value="anulada">Anuladas</option><option value="todas">Todas</option>
            </select>
            <select className={inp + ' lg:w-48'} value={fGrupo} onChange={(e) => setFGrupo(e.target.value)}>
              <option value="todos">Todos los tipos</option><option value="fijo">Gastos fijos</option><option value="personal">Personal</option>
              <option value="proveedor">Proveedores</option><option value="otro">Otros</option>
            </select>
          </div>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-500 text-[11px] uppercase tracking-wider border-b border-zinc-200 sticky top-0 z-10 shadow-sm"><tr>
                <th className="p-3 font-semibold">Vence</th><th className="p-3 font-semibold">Concepto</th><th className="p-3 font-semibold">Categoría</th>
                <th className="p-3 font-semibold text-right">Total</th><th className="p-3 font-semibold text-right">Saldo</th><th className="p-3 font-semibold">Estado</th><th className="p-3 font-semibold text-center">Acciones</th>
              </tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {filas.map(o => (
                  <tr key={o.id} className="hover:bg-zinc-50">
                    <td className="p-3 whitespace-nowrap text-zinc-600">{fechaCorta(o.fecha_vencimiento)}</td>
                    <td className="p-3 max-w-[11rem]"><p className="font-medium text-zinc-800 truncate" title={o.concepto}>{o.concepto}</p>
                      {(o.empleado || o.proveedor) && <p className="text-xs text-zinc-400 truncate" title={o.empleado || o.proveedor}>{o.empleado || o.proveedor}</p>}</td>
                    <td className="p-3 text-zinc-500 max-w-[8rem] truncate" title={o.categoria}>{o.categoria}</td>
                    <td className="p-3 text-right">{fm(Number(o.monto_total) - Number(o.descuento), o.moneda)}{Number(o.descuento) > 0 && <p className="text-[11px] text-amber-600">desc. {fm(o.descuento, o.moneda)}</p>}</td>
                    <td className="p-3 text-right font-bold">{fm(o.situacion === 'anulada' ? 0 : o.saldo, o.moneda)}</td>
                    <td className="p-3"><EstadoChip o={o} /></td>
                    <td className="p-3">{acciones(o)}</td>
                  </tr>
                ))}
                {filas.length === 0 && <tr><td colSpan="7" className="p-8 text-center text-zinc-400">No hay cuentas con esos filtros.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- PAGOS REALIZADOS ---------- */}
      {tab === 'pagos' && (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center gap-3">
            {!soloSinComp && <><label className="text-sm font-bold text-zinc-600">Mes</label>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg text-sm" /></>}
            <select aria-label="Filtrar por comprobante" className={inp + ' !w-auto !py-1.5 text-xs'} value={fComp} onChange={(e) => setFComp(e.target.value)}>
              <option value="todos">Comprobante: todos</option>
              <option value="con">Con comprobante</option>
              <option value="sin">Sin comprobante · todos los meses</option>
            </select>
            <span className="ml-auto text-sm text-zinc-600">{pagosLista.length} pagos · <b className="text-emerald-700"><Montos enLinea t={sumaMon(pagosLista, p => p.monto)} /></b></span>
          </div>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-500 text-[11px] uppercase tracking-wider border-b border-zinc-200 sticky top-0 z-10 shadow-sm"><tr>
                <th className="p-3 font-semibold">Fecha</th><th className="p-3 font-semibold">Concepto</th><th className="p-3 font-semibold">Medio</th>
                <th className="p-3 font-semibold">Operación</th><th className="p-3 font-semibold text-right">Monto</th><th className="p-3 font-semibold text-center">Acciones</th>
              </tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {pagosLista.map(p => { const o = oblMap[p.obligacion_id]; return (
                  <tr key={p.id} className="hover:bg-zinc-50">
                    <td className="p-3 whitespace-nowrap text-zinc-600">{fechaCorta(p.fecha_pago)}</td>
                    <td className="p-3 max-w-[11rem]"><p className="font-medium text-zinc-800 truncate" title={o?.concepto}>{o?.concepto || '—'}{o?.situacion === 'anulada' && <span className="ml-2 text-[11px] font-semibold text-zinc-400">(cuenta anulada)</span>}</p><p className="text-xs text-zinc-400">{o?.categoria}{o?.empleado ? ` · ${o.empleado}` : o?.proveedor ? ` · ${o.proveedor}` : ''}</p></td>
                    <td className="p-3 text-zinc-600">{p.medio}{p.cuenta_detalle && <p className="text-xs text-zinc-400">{p.cuenta_detalle}</p>}</td>
                    <td className="p-3 text-zinc-500">{p.referencia || '—'}</td>
                    <td className="p-3 text-right font-bold text-emerald-700">{fm(p.monto, p.moneda)}</td>
                    <td className="p-3">
                      <AccionesPago p={p} subiendo={subiendo} onVer={verComprobante} onAdjuntar={adjuntarAPago} onEliminar={eliminarPago} />
                    </td>
                  </tr>) })}
                {pagosLista.length === 0 && <tr><td colSpan="6" className="p-8 text-center text-zinc-400">{soloSinComp ? 'Todos los pagos tienen comprobante.' : 'No hay pagos registrados en este mes.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- EMPLEADOS ---------- */}
      {tab === 'empleados' && (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center gap-3">
            <p className="text-sm text-zinc-600 flex-1 min-w-[240px]">Asigna el sueldo mensual a cada empleado y guárdalo: queda como <b>pago pendiente</b> del mes. Los meses siguientes se generan con un clic. <b>Los pagos se registran en la pestaña “Por pagar”.</b></p>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg text-sm" />
            <button onClick={generarSueldos} disabled={guardando} className={btnP}>Generar sueldos de {mesLargo(mes)}</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-500 text-[11px] uppercase tracking-wider border-b border-zinc-200"><tr>
                <th className="p-3 font-semibold">Empleado</th><th className="p-3 font-semibold">Sueldo mensual (S/)</th><th className="p-3 font-semibold">Día de pago</th>
                <th className="p-3 font-semibold">Estado de {mesLargo(mes)}</th><th className="p-3 font-semibold text-center">Acciones</th>
              </tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {emps.map(u => {
                  const r = recDe(u.id), o = oblDe(r)
                  const vm = edSueldo[u.id]?.monto ?? (r ? String(r.monto) : ''), vd = edSueldo[u.id]?.dia ?? (r ? String(r.dia_vencimiento) : '30')
                  const cambio = !r || Number(vm) !== Number(r.monto) || Number(vd) !== Number(r.dia_vencimiento)
                  const set = (p) => setEdSueldo(s => ({ ...s, [u.id]: { monto: vm, dia: vd, ...(s[u.id] || {}), ...p } }))
                  return (
                    <tr key={u.id} className="hover:bg-zinc-50">
                      <td className="p-3 max-w-[11rem]"><p className="font-medium text-zinc-800 truncate" title={u.nombre_completo}>{u.nombre_completo}</p><p className="text-xs text-zinc-400 capitalize">{u.rol}</p></td>
                      <td className="p-3"><input type="number" step="0.01" min="0" placeholder="0.00" value={vm} onChange={(e) => set({ monto: e.target.value })} className="w-32 px-3 py-2 border border-zinc-200 rounded-lg text-sm" /></td>
                      <td className="p-3"><input type="number" min="1" max="31" value={vd} onChange={(e) => set({ dia: e.target.value })} className="w-20 px-3 py-2 border border-zinc-200 rounded-lg text-sm" /></td>
                      <td className="p-3">
                        {o ? <><EstadoChip o={o} conSaldo /></>
                           : <span className="text-xs text-zinc-400">{r ? 'Sin generar' : 'Sin sueldo asignado'}</span>}
                      </td>
                      <td className="p-3">
                        <div className="flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
                          <button onClick={() => guardarSueldo(u)} disabled={guardandoSueldo === u.id}
                            className={`${bAcc} ` + (cambio ? 'bg-zinc-900 hover:bg-zinc-700 text-white border-zinc-900' : 'bg-zinc-50 text-zinc-400 border-zinc-200')}>{guardandoSueldo === u.id ? '…' : 'Guardar sueldo'}</button>
                          {o && <button onClick={() => irAPagar(o)} className={ABIERTAS.includes(o.situacion) ? bPagar : bNeutro}>{ABIERTAS.includes(o.situacion) ? 'Ir a pagar →' : 'Ver pagos →'}</button>}
                        </div>
                      </td>
                    </tr>)
                })}
                {emps.length === 0 && <tr><td colSpan="5" className="p-8 text-center text-zinc-400">No hay usuarios registrados. Crea a tus empleados en “Gestión de Usuarios”.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- SERVICIOS Y ALQUILER ---------- */}
      {tab === 'servicios' && (
        <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
          <div className="p-4 bg-zinc-50 border-b border-zinc-200 flex flex-wrap items-center gap-3">
            <p className="text-sm text-zinc-600 flex-1 min-w-[240px]">Alquiler, luz, agua, internet… Cuando llegue el recibo, toca <b>Registrar recibo</b> y pon el monto real: queda como pago pendiente. <b>Los pagos se registran en la pestaña “Por pagar”.</b></p>
            <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} className="px-3 py-2 border border-zinc-200 rounded-lg text-sm" />
            <button onClick={generarMes} className={btnS}>Generar todos con monto habitual</button>
            <button onClick={() => setModal({ t: 'rec', d: { id: null, concepto: '', categoria_id: '', proveedor_id: '', empleado_id: '', monto: '', dia_vencimiento: '1', activo: true } })} className={btnP}>+ Nuevo servicio o gasto fijo</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-500 text-[11px] uppercase tracking-wider border-b border-zinc-200"><tr>
                <th className="p-3 font-semibold">Concepto</th><th className="p-3 font-semibold">Categoría</th><th className="p-3 font-semibold text-right">Monto habitual</th>
                <th className="p-3 font-semibold">Vence</th><th className="p-3 font-semibold">Estado de {mesLargo(mes)}</th><th className="p-3 font-semibold text-center">Acciones</th>
              </tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {recs.filter(r => !esSueldoRec(r)).map(r => {
                  const o = oblDe(r)
                  return (
                    <tr key={r.id} className={r.activo ? 'hover:bg-zinc-50' : 'bg-zinc-50 opacity-60'}>
                      <td className="p-3 max-w-[11rem]"><p className="font-medium text-zinc-800 truncate" title={r.concepto}>{r.concepto}</p><p className="text-xs text-zinc-400 truncate">{provs.find(p => p.id === r.proveedor_id)?.nombre || ''}{!r.activo && 'Pausado'}</p></td>
                      <td className="p-3 text-zinc-500">{catMap[r.categoria_id]?.nombre}</td>
                      <td className="p-3 text-right font-bold">{soles(r.monto)}</td>
                      <td className="p-3 text-zinc-600">Día {r.dia_vencimiento}</td>
                      <td className="p-3">{o ? <><EstadoChip o={o} conSaldo /></>
                        : <span className="text-xs text-zinc-400">Sin registrar</span>}</td>
                      <td className="p-3">
                        <div className="flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap">
                          {!o && <button onClick={() => abrirObl({ concepto: r.concepto, categoria_id: r.categoria_id, proveedor_id: r.proveedor_id || '', empleado_id: r.empleado_id || '', monto_total: String(r.monto),
                            fecha_vencimiento: venceEn(mes, r.dia_vencimiento), recurrente_id: r.id })} className={bPagar}><Receipt className="w-3.5 h-3.5" />Registrar recibo</button>}
                          {o && <button onClick={() => irAPagar(o)} className={ABIERTAS.includes(o.situacion) ? bPagar : bNeutro}>{ABIERTAS.includes(o.situacion) ? 'Ir a pagar →' : 'Ver pagos →'}</button>}
                          <button onClick={() => setModal({ t: 'rec', d: { ...r, monto: String(r.monto), dia_vencimiento: String(r.dia_vencimiento), proveedor_id: r.proveedor_id || '', empleado_id: r.empleado_id || '' } })} className={bNeutro}>Configurar</button>
                        </div>
                      </td>
                    </tr>)
                })}
                {recs.filter(r => !esSueldoRec(r)).length === 0 &&
                  <tr><td colSpan="6" className="p-8 text-center text-zinc-400">Aún no hay servicios. Toca “+ Nuevo servicio o gasto fijo” y agrega el alquiler, la luz, el agua, el internet…<br />Si prefieres, también puedes usar “+ Nueva cuenta por pagar” arriba para un recibo suelto.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------- PROVEEDORES Y CATEGORÍAS ---------- */}
      {tab === 'catalogos' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="bg-white border border-zinc-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3"><h3 className="font-bold text-zinc-800">Proveedores</h3>
              <button onClick={() => setModal({ t: 'prov', d: { id: null, nombre: '', documento: '', telefono: '', activo: true } })} className={btnS}>+ Agregar</button></div>
            {provs.length === 0 && <p className="text-sm text-zinc-400">Sin proveedores todavía.</p>}
            {provs.map(p => (
              <div key={p.id} className="flex items-center gap-3 py-2 border-b border-zinc-100 last:border-0">
                <div className="flex-1 min-w-0"><p className={`text-sm font-semibold truncate ${p.activo ? 'text-zinc-800' : 'text-zinc-400'}`} title={p.nombre}>{p.nombre}</p><p className="text-xs text-zinc-400 truncate">{[p.documento, p.telefono].filter(Boolean).join(' · ')}</p></div>
                <button onClick={() => setModal({ t: 'prov', d: { ...p, documento: p.documento || '', telefono: p.telefono || '' } })} className="text-xs font-semibold text-blue-600 hover:underline">Editar</button>
              </div>))}
          </div>
          <div className="bg-white border border-zinc-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3"><h3 className="font-bold text-zinc-800">Categorías de gasto</h3>
              <button onClick={() => setModal({ t: 'cat', d: { id: null, nombre: '', grupo: 'otro', activa: true } })} className={btnS}>+ Agregar</button></div>
            {cats.map(c => (
              <div key={c.id} className="flex items-center gap-3 py-2 border-b border-zinc-100 last:border-0">
                <div className="flex-1"><p className={`text-sm font-semibold ${c.activa ? 'text-zinc-800' : 'text-zinc-400'}`}>{c.nombre}</p>
                  <p className="text-xs text-zinc-400">{{ fijo: 'Gasto fijo', personal: 'Personal', proveedor: 'Proveedores', otro: 'Otros' }[c.grupo]}</p></div>
                <button onClick={() => setModal({ t: 'cat', d: { ...c, _g0: c.grupo } })} className="text-xs font-semibold text-blue-600 hover:underline">Editar</button>
              </div>))}
          </div>
        </div>
      )}

      </div>

      {/* ---------- MODALES ---------- */}
      {modal?.t === 'obl' && (() => {
        const d = modal.d, set = (p) => setModal({ ...modal, d: { ...d, ...p } })
        return (
          <Modal titulo={d.id ? 'Editar cuenta' : d.yaPagada ? 'Registrar gasto ya pagado' : 'Nueva cuenta por pagar'} onCerrar={() => setModal(null)}>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Concepto" className="col-span-2"><input className={inp} value={d.concepto} onChange={(e) => set({ concepto: e.target.value })} placeholder="Ej. Alquiler de noviembre, Factura F001-123" autoFocus /></Campo>
              {SelCat({ d, set })}
              {Relacion({ d, set })}
              {!d.id
                ? (
                  <Campo label="Moneda">
                    <select className={inp} value={d.moneda} onChange={(e) => set({ moneda: e.target.value })}>
                      <option value="PEN">Soles (S/)</option><option value="USD">Dólares ($)</option>
                    </select>
                  </Campo>)
                : d.moneda === 'USD' && <Campo label="Moneda"><p className="px-3 py-2 text-sm font-semibold text-zinc-700 bg-zinc-100 rounded-lg">Dólares ($)</p></Campo>}
              <Campo label={`Monto (${d.moneda === 'USD' ? '$' : 'S/'})`}><input type="number" step="0.01" min="0" className={inp} value={d.monto_total} onChange={(e) => set({ monto_total: e.target.value })} /></Campo>
              <Campo label="Fecha de vencimiento"><input type="date" className={inp} value={d.fecha_vencimiento} onChange={(e) => set({ fecha_vencimiento: e.target.value })} /></Campo>
              <Campo label="Notas (opcional)" className="col-span-2"><input className={inp} value={d.notas} onChange={(e) => set({ notas: e.target.value })} /></Campo>
            </div>
            {!d.id && (
              <div className="mt-4 border border-zinc-200 rounded-xl p-4 bg-zinc-50">
                <label className="flex items-center gap-2 text-sm font-bold text-zinc-700 mb-2">
                  <input type="checkbox" className="w-4 h-4" checked={d.yaPagada} onChange={(e) => set({ yaPagada: e.target.checked })} /> Ya lo pagué (registrar el pago ahora)
                </label>
                {d.yaPagada && CamposPago({ d, set })}
              </div>
            )}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setModal(null)} className={btnS}>Cancelar</button>
              <button onClick={guardarObl} disabled={guardando} className={btnP}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </Modal>)
      })()}

      {modal?.t === 'pago' && (() => {
        const d = modal.d, set = (p) => setModal({ ...modal, d: { ...d, ...p } }), o = d.o
        return (
          <Modal titulo="Registrar pago" onCerrar={() => setModal(null)}>
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 mb-4 text-sm">
              <p className="font-bold text-zinc-800">{o.concepto}{o.empleado ? ` · ${o.empleado}` : o.proveedor ? ` · ${o.proveedor}` : ''}</p>
              <p className="text-zinc-500">Vence {fechaCorta(o.fecha_vencimiento)} · Saldo pendiente <b className="text-zinc-800">{fm(o.saldo, o.moneda)}</b>{Number(o.pagado) > 0 && <> · Ya pagado {fm(o.pagado, o.moneda)}</>}</p>
            </div>
            {d.asis && (d.asis.sin ? (
              <p className="mb-4 text-xs text-zinc-500">Este empleado no tiene horario de asistencia configurado ({mesLargo(d.asis.mes)}).</p>
            ) : (
              <div className="mb-4 rounded-xl border border-zinc-200 p-3 text-sm">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Asistencia · {mesLargo(d.asis.mes)}</p>
                <p className="text-zinc-700">
                  {d.asis.faltas.length} falta{d.asis.faltas.length === 1 ? '' : 's'} · {d.asis.tardanzas.cantidad} tardanza{d.asis.tardanzas.cantidad === 1 ? '' : 's'}
                  {d.asis.tardanzas.cantidad > 0 && ` (${d.asis.tardanzas.minutosEfectivos} min)`}
                  {d.asis.salidasAnticipadas?.cantidad > 0 && ` · ${d.asis.salidasAnticipadas.cantidad} salida${d.asis.salidasAnticipadas.cantidad === 1 ? '' : 's'} anticipada${d.asis.salidasAnticipadas.cantidad === 1 ? '' : 's'} (${d.asis.salidasAnticipadas.minutosEfectivos} min)`}
                </p>
                {d.asis.descuentoTotal > 0 ? (
                  <>
                    <p className="mt-1 text-zinc-700">Descuento sugerido: <b className="text-red-600">{soles(d.asis.descuentoTotal)}</b>
                      <span className="text-xs text-zinc-500"> (faltas {soles(d.asis.descuentoFaltas)}
                        {d.asis.descuentoDescanso > 0 && <> + descanso {soles(d.asis.descuentoDescanso)}</>} + tardanzas {soles(d.asis.descuentoTardanza)}
                        {d.asis.descuentoSalidaAnticipada > 0 && <> + salida anticipada {soles(d.asis.descuentoSalidaAnticipada)}</>}
                        {d.asis.descuentoExcesoRefrigerio > 0 && <> + exceso de refrigerio {soles(d.asis.descuentoExcesoRefrigerio)}</>})</span></p>
                    {Math.abs(Number(o.descuento || 0) - d.asis.descuentoTotal) <= 0.009
                      ? <p className="mt-1 text-xs text-emerald-700">Ya está aplicado en esta cuenta.</p>
                      : (
                        <>
                          {Number(o.descuento) > 0 && <p className="mt-1 text-xs text-amber-700">Esta cuenta ya tiene un descuento de {soles(o.descuento)}; se reemplazará.</p>}
                          <button type="button" className={`${btnS} mt-2 !px-3 !py-1.5 text-xs`} onClick={() => aplicarDescuentoAsistencia(o, d.asis.descuentoTotal)}>Aplicar descuento al sueldo</button>
                        </>
                      )}
                  </>
                ) : <p className="mt-1 text-sm text-emerald-700">Sin descuentos por asistencia.</p>}
              </div>
            ))}
            <div className="mb-3">
              <Campo label={`Monto a pagar (${o.moneda === 'USD' ? '$' : 'S/'})`}><input type="number" step="0.01" min="0" className={inp} value={d.monto} onChange={(e) => set({ monto: e.target.value })} /></Campo>
            </div>
            {CamposPago({ d, set })}
            <div className="grid grid-cols-2 gap-3 mt-3">
              <Campo label="Notas (opcional)" className="col-span-2"><input className={inp} value={d.notas} onChange={(e) => set({ notas: e.target.value })} /></Campo>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setModal(null)} className={btnS}>Cancelar</button>
              <button onClick={guardarPago} disabled={guardando} className={btnP}>{guardando ? 'Guardando…' : 'Registrar pago'}</button>
            </div>
          </Modal>)
      })()}


      {modal?.t === 'detalle' && (() => {
        const o = oblMap[modal.id]
        if (!o) return null
        const lista = pagosDe(o)
        return (
          <Modal titulo="Pagos de la cuenta" ancho="max-w-2xl" onCerrar={() => setModal(null)}>
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 mb-4 text-sm flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="font-bold text-zinc-800 flex-1 min-w-[200px]">{o.concepto}{o.empleado ? ` · ${o.empleado}` : o.proveedor ? ` · ${o.proveedor}` : ''}</p>
              <EstadoChip o={o} />
              <p className="w-full text-zinc-500">Total {fm(Number(o.monto_total) - Number(o.descuento), o.moneda)} · Pagado <b className="text-emerald-700">{fm(o.pagado, o.moneda)}</b> · Saldo <b className="text-zinc-800">{fm(o.saldo, o.moneda)}</b></p>
            </div>
            {lista.length === 0 ? <p className="text-sm text-zinc-400 py-4 text-center">Todavía no hay pagos registrados.</p> : (
              <div className="space-y-2">
                {lista.map(p => (
                  <div key={p.id} className="border border-zinc-200 rounded-xl p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex-1 min-w-[160px]">
                        <p className="text-sm font-bold text-emerald-700">{fm(p.monto, p.moneda)}</p>
                        <p className="text-xs text-zinc-500">{fechaCorta(p.fecha_pago)} · {p.medio}{p.referencia ? ` · Op. ${p.referencia}` : ''}</p>
                      </div>
                    </div>
                    <div className="mt-2"><AccionesPago p={p} subiendo={subiendo} onVer={verComprobante} onAdjuntar={adjuntarAPago} onEliminar={eliminarPago} /></div>
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setModal(null)} className={btnS}>Cerrar</button>
              {ABIERTAS.includes(o.situacion) && <button onClick={() => abrirPago(o)} className={btnP}>Registrar otro pago</button>}
            </div>
          </Modal>)
      })()}

      {modal?.t === 'rec' && (() => {
        const d = modal.d, set = (p) => setModal({ ...modal, d: { ...d, ...p } })
        return (
          <Modal titulo={d.id ? 'Editar pago fijo' : 'Nuevo pago fijo mensual'} onCerrar={() => setModal(null)}>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Concepto" className="col-span-2"><input className={inp} value={d.concepto} onChange={(e) => set({ concepto: e.target.value })} placeholder="Ej. Alquiler del local, Sueldo mensual" autoFocus /></Campo>
              {SelCat({ d, set })}
              {Relacion({ d, set })}
              <Campo label="Monto mensual (S/)"><input type="number" step="0.01" min="0" className={inp} value={d.monto} onChange={(e) => set({ monto: e.target.value })} /></Campo>
              <Campo label="Día de vencimiento (1–31)"><input type="number" min="1" max="31" className={inp} value={d.dia_vencimiento} onChange={(e) => set({ dia_vencimiento: e.target.value })} /></Campo>
              <label className="col-span-2 flex items-center gap-2 text-sm font-semibold text-zinc-700"><input type="checkbox" className="w-4 h-4" checked={!!d.activo} onChange={(e) => set({ activo: e.target.checked })} /> Activo (se incluye al generar el mes)</label>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setModal(null)} className={btnS}>Cancelar</button>
              <button onClick={guardarRec} disabled={guardando} className={btnP}>{guardando ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </Modal>)
      })()}

      {modal?.t === 'prov' && (() => {
        const d = modal.d, set = (p) => setModal({ ...modal, d: { ...d, ...p } })
        return (
          <Modal titulo={d.id ? 'Editar proveedor' : 'Nuevo proveedor'} onCerrar={() => setModal(null)}>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Nombre o razón social" className="col-span-2"><input className={inp} value={d.nombre} onChange={(e) => set({ nombre: e.target.value })} autoFocus /></Campo>
              <Campo label="RUC o DNI (opcional)">
                <div className="flex gap-2">
                  <input className={inp} inputMode="numeric" value={d.documento} placeholder="DNI (8) o RUC (11)"
                    onChange={(e) => set({ documento: e.target.value, consultado: false })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); consultarProveedor() } }} />
                  <button type="button" onClick={consultarProveedor} disabled={consultandoDoc} className="px-3 bg-zinc-900 hover:bg-zinc-700 disabled:bg-zinc-300 text-white text-xs font-bold rounded-lg whitespace-nowrap transition">
                    {consultandoDoc ? 'Consultando…' : 'Consultar'}</button>
                </div>
                <p className={`text-[11px] mt-1 ${d.consultado ? 'text-emerald-600 font-semibold' : 'text-zinc-400'}`}>
                  {d.consultado ? 'Datos obtenidos de RENIEC/SUNAT. Puedes corregirlos.' : 'Pulsa Consultar para traer el nombre automáticamente.'}</p>
              </Campo>
              <Campo label="Teléfono (opcional)"><input className={inp} value={d.telefono} onChange={(e) => set({ telefono: e.target.value })} /></Campo>
              <label className="col-span-2 flex items-center gap-2 text-sm font-semibold text-zinc-700"><input type="checkbox" className="w-4 h-4" checked={!!d.activo} onChange={(e) => set({ activo: e.target.checked })} /> Activo</label>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setModal(null)} className={btnS}>Cancelar</button>
              <button onClick={() => d.documento.trim() && provs.some(p => p.documento === d.documento.trim() && p.id !== d.id) ? notificar('Ya existe un proveedor con ese documento.', 'error') : d.nombre.trim() ? guardarSimple('cuentas_proveedores', { nombre: d.nombre.trim(), documento: d.documento.trim() || null, telefono: d.telefono.trim() || null, activo: !!d.activo }, d.id) : notificar('Escribe el nombre.', 'error')} className={btnP}>Guardar</button>
            </div>
          </Modal>)
      })()}

      {modal?.t === 'cat' && (() => {
        const d = modal.d, set = (p) => setModal({ ...modal, d: { ...d, ...p } })
        return (
          <Modal titulo={d.id ? 'Editar categoría' : 'Nueva categoría'} onCerrar={() => setModal(null)}>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Nombre" className="col-span-2"><input className={inp} value={d.nombre} onChange={(e) => set({ nombre: e.target.value })} autoFocus /></Campo>
              <Campo label="Tipo" className="col-span-2">
                <select className={inp} value={d.grupo} onChange={(e) => set({ grupo: e.target.value })}>
                  <option value="fijo">Gasto fijo (alquiler, servicios)</option><option value="personal">Personal (pide elegir empleado)</option>
                  <option value="proveedor">Proveedores (pide elegir proveedor)</option><option value="otro">Otros</option>
                </select>
              </Campo>
              <label className="col-span-2 flex items-center gap-2 text-sm font-semibold text-zinc-700"><input type="checkbox" className="w-4 h-4" checked={!!d.activa} onChange={(e) => set({ activa: e.target.checked })} /> Activa</label>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button onClick={() => setModal(null)} className={btnS}>Cancelar</button>
              <button onClick={() => d.id && d._g0 && d._g0 !== d.grupo && !window.confirm('Cambiar el tipo afecta a todas las cuentas ya registradas con esta categoría. ¿Continuar?') ? null : d.nombre.trim() ? guardarSimple('cuentas_categorias', { nombre: d.nombre.trim(), grupo: d.grupo, activa: !!d.activa }, d.id) : notificar('Escribe el nombre.', 'error')} className={btnP}>Guardar</button>
            </div>
          </Modal>)
      })()}
    </div>
  )
}