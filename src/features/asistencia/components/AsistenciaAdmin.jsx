// src/AsistenciaAdmin.jsx
// Pantalla del administrador: asistencia de hoy, registros, resumen mensual, empleados/horarios y reglas.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Clock, Monitor, X, TriangleAlert, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { supabase } from "@/services/supabase";
import {
  DIAS_CORTOS, calcularMes, compensarTardanzas, crearResolvedorTurnos, diasDeSemana, diasDelMes, duracionHorarioMin, formatoMin, horaLima, hoyLima,
  inicioSemana, isoALocal, isodow, jornadaNetaMin, localAISO, minutosAntes, minutosExcesoRefrigerio, minutosTrabajados,
  partesLima, programarTurno, refrigerioReal, sumarDias
} from '../utils/asistenciaCalculos'
import { descargarReporteAsistencia } from '../utils/asistenciaExcel'

const inp = 'w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900 bg-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 transition disabled:bg-zinc-50 disabled:text-zinc-500'
const lbl = 'block text-xs font-medium text-zinc-600 mb-1'
const btnP = 'inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-3.5 rounded-lg transition text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50'
const btnS = 'inline-flex items-center justify-center gap-1.5 bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-700 font-semibold py-2 px-3.5 rounded-lg transition text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50'
const btnMini = 'rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400'
const th = 'px-4 py-3 font-medium'
// Celda de tardanza: lo que queda por descontar y, si hubo, lo compensado saliendo más tarde
const Tardanza = ({ t, tol }) => {
  if (!t?.tarde) return '—'
  return (
    <>
      {t.pendiente > tol ? <Pildora tono="aviso">{formatoMin(t.pendiente)}</Pildora> : t.pendiente > 0 ? <span className="text-xs text-zinc-500">{t.pendiente} min (tolerado)</span> : <Pildora tono="ok">Compensada</Pildora>}
      {t.compensado > 0 && <span className="block text-xs text-zinc-400">llegó {formatoMin(t.tarde)} tarde · repuso {formatoMin(t.compensado)}</span>}
    </>
  )
}
const soles = (n) => 'S/ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const iniciales = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesLargo = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`
const fechaCorta = (f) => { const [, m, d] = f.split('-'); return `${DIAS_CORTOS[isodow(f)]} ${Number(d)}/${Number(m)}` }
const TABS = [['hoy', 'Hoy'], ['programacion', 'Programación'], ['registros', 'Registros'], ['resumen', 'Resumen del mes'], ['empleados', 'Empleados y horarios'], ['reglas', 'Reglas y feriados']]
// Refrigerio obligatorio: turno de 9 h o más = 60 min; menos de 9 h = sin refrigerio
const JORNADA_COMPLETA_MIN = 9 * 60
const REFRIGERIO_OBLIGATORIO_MIN = 60
const refrigerioAuto = (e, s) => (e && s && duracionHorarioMin({ hora_entrada: e, hora_salida: s }) >= JORNADA_COMPLETA_MIN ? REFRIGERIO_OBLIGATORIO_MIN : 0)

const REGLAS_BASE = { tolerancia_min: 10, descontar_tardanza: true, descontar_falta: true, dias_base: 30, descontar_descanso: false, descanso_divisor: 30, descontar_salida_anticipada: false, descontar_exceso_refrigerio: false }

function Modal({ titulo, onClose, children, ancho = 'max-w-xl' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div className={`my-4 w-full ${ancho} rounded-xl bg-white p-6 shadow-xl`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between border-b border-zinc-200 pb-3">
          <h3 className="text-lg font-semibold text-zinc-900">{titulo}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
const Campo = ({ label, children, className = '' }) => <div className={className}><label className={lbl}>{label}</label>{children}</div>
const Pildora = ({ tono, children }) => {
  const c = { ok: 'bg-emerald-50 text-emerald-700 ring-emerald-200', aviso: 'bg-amber-50 text-amber-800 ring-amber-200', malo: 'bg-red-50 text-red-700 ring-red-200', neutro: 'bg-zinc-100 text-zinc-600 ring-zinc-200' }[tono] || 'bg-zinc-100 text-zinc-600 ring-zinc-200'
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${c}`}>{children}</span>
}
// Nombre con avatar de iniciales (igual que en el marcador)
const Persona = ({ nombre, sub }) => (
  <span className="flex items-center gap-3">
    <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">{iniciales(nombre)}</span>
    <span className="min-w-0">
      <span className="block truncate font-medium text-zinc-900">{nombre}</span>
      {sub && <span className="block text-xs capitalize text-zinc-500">{sub}</span>}
    </span>
  </span>
)

export default function AsistenciaAdmin({ notificar = () => {}, onAbrirMarcador }) {
  const [tab, setTab] = useState('hoy')
  const [mes, setMes] = useState(() => hoyLima().slice(0, 7))
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [emps, setEmps] = useState([])
  const [cfg, setCfg] = useState([])
  const [horarios, setHorarios] = useState([])
  const [asist, setAsist] = useState([])
  const [asistHoy, setAsistHoy] = useState([])
  const [excep, setExcep] = useState([])
  const [reglas, setReglas] = useState(REGLAS_BASE)
  const [programacion, setProgramacion] = useState([])
  const [turnos, setTurnos] = useState([])
  const [semana, setSemana] = useState(() => inicioSemana(hoyLima()))
  const [sql2, setSql2] = useState(true)
  const [sql3, setSql3] = useState(true)
  const [sql4, setSql4] = useState(false) // columna compensar_tardanza
  const [celdaOcupada, setCeldaOcupada] = useState(null)
  const [sueldos, setSueldos] = useState({})
  const [modal, setModal] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [filtroEmp, setFiltroEmp] = useState('')
  const [abierto, setAbierto] = useState(null)
  const [mesCargado, setMesCargado] = useState('') // mes al que pertenecen los datos en pantalla
  const [exportando, setExportando] = useState(false)
  const hoy = hoyLima()

  // Rango de fechas de programación: el mes (±1 semana, por el descanso semanal) y la semana que se está editando
  const rangoProg = useCallback(() => {
    const primero = `${mes}-01`, ultimo = diasDelMes(mes).at(-1)
    // Siempre incluye hoy, para que la pestaña Hoy lea la programación correcta aunque se mire otro mes
    return [[sumarDias(primero, -7), semana, hoy].sort()[0], [sumarDias(ultimo, 7), sumarDias(semana, 6), hoy].sort().at(-1)]
  }, [mes, semana, hoy])

  const cargarProgramacion = useCallback(async () => {
    const [d, hasta] = rangoProg()
    const { data, error: e } = await supabase.from('asistencia_programacion').select('*').gte('fecha', d).lte('fecha', hasta)
    if (!e) setProgramacion(data || [])
    return !e
  }, [rangoProg])

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true)
    const primero = `${mes}-01`, ultimo = diasDelMes(mes).at(-1)
    const [pd, ph] = rangoProg()
    const [u, c, h, a, ah, x, r, cat, pr, tu, pb, pc] = await Promise.all([
      supabase.from('usuarios').select('id, nombre_completo, rol').order('nombre_completo'),
      supabase.from('asistencia_empleados').select('usuario_id, activo, tiene_pin, control_desde'),
      supabase.from('asistencia_horarios').select('*'),
      supabase.from('asistencias').select('*').gte('fecha', primero).lte('fecha', ultimo).order('entrada', { ascending: false }).limit(3000),
      supabase.from('asistencias').select('*').or(`fecha.eq.${hoyLima()},salida.is.null`),
      supabase.from('asistencia_excepciones').select('*').gte('fecha', primero).lte('fecha', ultimo).order('fecha'),
      supabase.from('asistencia_reglas').select('*').eq('id', 1).maybeSingle(),
      supabase.from('cuentas_categorias').select('id').eq('nombre', 'Sueldos').maybeSingle(),
      supabase.from('asistencia_programacion').select('*').gte('fecha', pd).lte('fecha', ph),
      supabase.from('asistencia_turnos').select('*').order('orden').order('hora_entrada'),
      supabase.from('asistencia_horarios').select('refrigerio_min').limit(1),   // ¿ya existe la columna de refrigerio?
      supabase.from('asistencia_reglas').select('compensar_tardanza').limit(1)
    ])
    const fallo = [u, c, h, a, ah, x, r].find((z) => z.error)
    if (fallo) {
      setError(/relation|does not exist|schema cache|permission/i.test(fallo.error.message)
        ? 'Falta ejecutar el archivo asistencia_empleados.sql en Supabase (SQL Editor).'
        : 'No se pudo cargar: ' + fallo.error.message)
      setCargando(false)
      return
    }
    setError('')
    setMesCargado('')
    // La parte 2 del SQL (programación) puede no estar instalada aún: lo demás sigue funcionando
    const hayProg = !pr.error && !tu.error
    setSql2(hayProg)
    setSql3(hayProg && !pb.error)
    setSql4(!pc.error)
    setProgramacion(hayProg ? pr.data || [] : [])
    setTurnos(hayProg ? tu.data || [] : [])
    setEmps(u.data || []); setCfg(c.data || []); setHorarios(h.data || []); setAsist(a.data || [])
    setAsistHoy(ah.data || []); setExcep(x.data || []); setReglas({ ...REGLAS_BASE, ...(r.data || {}) })
    if (cat.data?.id) {
      const { data: rec } = await supabase.from('cuentas_recurrentes').select('empleado_id, monto, activo').eq('categoria_id', cat.data.id)
      const mapa = {}
      ;(rec || []).filter((z) => z.empleado_id && z.activo !== false).forEach((z) => { mapa[z.empleado_id] = Number(z.monto) })
      setSueldos(mapa)
    }
    setMesCargado(mes)
    setCargando(false)
  }, [mes, rangoProg])

  const primeraCarga = useRef(true)
  useEffect(() => { cargar(!primeraCarga.current); primeraCarga.current = false }, [cargar])
  useEffect(() => {
    const t = setInterval(() => { if (['hoy', 'registros', 'resumen'].includes(tab) && !modal) cargar(true) }, 60000)
    return () => clearInterval(t)
  }, [tab, modal, cargar])

  const nombre = useMemo(() => Object.fromEntries(emps.map((e) => [e.id, e.nombre_completo])), [emps])
  const cfgDe = useMemo(() => Object.fromEntries(cfg.map((c) => [c.usuario_id, c])), [cfg])
  const horariosDe = (id) => horarios.filter((h) => h.usuario_id === id)
  const activos = emps.filter((e) => cfgDe[e.id]?.activo)

  const guardar = async (fn) => {
    setGuardando(true)
    try { await fn() } catch (e) { notificar(e.message || String(e), 'error') }
    setGuardando(false)
  }
  const traducir = (err) => (err?.code === '23505' ? 'Ese empleado ya tiene un turno abierto (sin salida). Ciérralo primero.' : err?.message || 'Error')

  /* ---------------- Resumen mensual ---------------- */
  const resumen = useMemo(() => activos.map((e) => ({
    e,
    r: calcularMes({
      mes, hoy, usuarioId: e.id, control_desde: cfgDe[e.id]?.control_desde, horarios: horariosDe(e.id),
      programacion, asistencias: asist.filter((a) => a.usuario_id === e.id), excepciones: excep, reglas, sueldo: sueldos[e.id] || 0
    })
  })), [activos, mes, hoy, cfgDe, horarios, programacion, asist, excep, reglas, sueldos]) // eslint-disable-line

  const descargarExcel = async () => {
    setExportando(true)
    try {
      await descargarReporteAsistencia({ mes, hoy, resumen, horarios, programacion, asistencias: asist, excepciones: excep, reglas, sueldos, cfgDe, nombre })
    } catch (e) {
      notificar('No se pudo generar el Excel: ' + (e.message || e), 'error')
    }
    setExportando(false)
  }

  /* ---------------- Acciones ---------------- */
  const abrirRegistro = async (reg) => {
    // El empleado pudo marcar (p. ej. el refrigerio) después de que se cargó la pantalla: se trae el registro actual
    let a = reg
    if (reg?.id) {
      const { data } = await supabase.from('asistencias').select('*').eq('id', reg.id).maybeSingle()
      if (data) a = data
    }
    const base = a
      ? { id: a.id, usuario_id: a.usuario_id, entrada: isoALocal(a.entrada), salida: a.salida ? isoALocal(a.salida) : '', ref_ini: a.refrigerio_inicio ? isoALocal(a.refrigerio_inicio) : '', ref_fin: a.refrigerio_fin ? isoALocal(a.refrigerio_fin) : '', nota: a.nota || '', estado: a.estado, salida_autorizada: !!a.salida_autorizada, entrada_programada: a.entrada_programada, salida_programada: a.salida_programada, fechaOriginal: a.fecha }
      : { usuario_id: activos[0]?.id || emps[0]?.id || '', entrada: `${hoy}T08:00`, salida: '', nota: '' }
    setModal({ t: 'registro', d: base })
  }
  const guardarRegistro = () => guardar(async () => {
    const d = modal.d
    if (!d.usuario_id || !d.entrada) return notificar('Elige empleado y hora de entrada.', 'error')
    if (!d.nota.trim()) return notificar('Escribe el motivo de este registro o corrección.', 'error')
    const entradaISO = localAISO(d.entrada), salidaISO = d.salida ? localAISO(d.salida) : null
    if (salidaISO && salidaISO < entradaISO) return notificar('La salida no puede ser antes de la entrada.', 'error')
    const fecha = partesLima(entradaISO).fecha
    const turnoDia = crearResolvedorTurnos(horariosDe(d.usuario_id), programacion.filter((x) => x.usuario_id === d.usuario_id))(fecha)
    const prog = { ...programarTurno(fecha, turnoDia.tipo === 'turno' ? turnoDia : null), ...(sql3 ? { refrigerio_programado_min: turnoDia.tipo === 'turno' ? turnoDia.refrigerio_min : 0 } : {}) }
    const refIni = sql3 && d.ref_ini ? localAISO(d.ref_ini) : null, refFin = sql3 && d.ref_fin ? localAISO(d.ref_fin) : null
    if (refFin && !refIni) return notificar('Falta la hora de inicio del refrigerio.', 'error')
    if (refIni && refFin && refFin < refIni) return notificar('El fin del refrigerio no puede ser antes del inicio.', 'error')
    if (refIni && (refIni < entradaISO || (salidaISO && (refFin || refIni) > salidaISO))) return notificar('El refrigerio debe estar entre la entrada y la salida.', 'error')
    const { data: au } = await supabase.auth.getUser()
    const fila = {
      fecha, entrada: entradaISO, salida: salidaISO, nota: d.nota.trim(),
      estado: salidaISO ? 'ok' : (d.estado === 'sin_salida' ? 'sin_salida' : 'ok'),
      ...(sql2 ? { salida_autorizada: !!d.salida_autorizada } : {}),
      ...(sql3 ? { refrigerio_inicio: refIni, refrigerio_fin: refFin } : {}),
      corregido_por: au?.user?.id || null, corregido_en: new Date().toISOString()
    }
    let res
    if (d.id) {
      const cambioFecha = fecha !== d.fechaOriginal
      // Aunque la fecha no cambie, se recalcula el refrigerio según el turno con el que se registró
      const refProg = sql3 && d.entrada_programada && d.salida_programada
        ? { refrigerio_programado_min: (new Date(d.salida_programada) - new Date(d.entrada_programada)) / 60000 >= JORNADA_COMPLETA_MIN ? REFRIGERIO_OBLIGATORIO_MIN : 0 }
        : {}
      res = await supabase.from('asistencias').update({ ...fila, ...(cambioFecha ? prog : refProg) }).eq('id', d.id)
    } else {
      res = await supabase.from('asistencias').insert([{ ...fila, usuario_id: d.usuario_id, origen: 'manual', ...prog }])
    }
    if (res.error) return notificar(traducir(res.error), 'error')
    notificar('Registro guardado', 'exito'); setModal(null); await cargar(true)
  })
  const eliminarRegistro = () => guardar(async () => {
    if (!window.confirm('¿Eliminar este registro de asistencia?')) return
    const { error: e } = await supabase.from('asistencias').delete().eq('id', modal.d.id)
    if (e) return notificar(traducir(e), 'error')
    notificar('Registro eliminado', 'exito'); setModal(null); await cargar(true)
  })

  const alternarActivo = (u) => guardar(async () => {
    const { error: e } = await supabase.from('asistencia_empleados').upsert({ usuario_id: u.id, activo: !cfgDe[u.id]?.activo }, { onConflict: 'usuario_id' })
    if (e) return notificar(traducir(e), 'error')
    await cargar(true)
  })
  const guardarPin = () => guardar(async () => {
    const { error: e } = await supabase.rpc('asistencia_set_pin', { p_usuario: modal.d.usuario_id, p_pin: modal.d.pin })
    if (e) return notificar(e.message, 'error')
    notificar('PIN guardado', 'exito'); setModal(null); await cargar(true)
  })

  const abrirHorario = (u) => {
    const dias = {}
    for (let d = 1; d <= 7; d++) {
      const h = horariosDe(u.id).find((x) => Number(x.dia_semana) === d)
      dias[d] = h ? { on: true, e: String(h.hora_entrada).slice(0, 5), s: String(h.hora_salida).slice(0, 5), r: String(h.refrigerio_min || 0) } : { on: false, e: '08:00', s: '17:00', r: '0' }
    }
    setModal({ t: 'horario', d: { usuario_id: u.id, nombre: u.nombre_completo, dias, control_desde: cfgDe[u.id]?.control_desde || hoy } })
  }
  const guardarHorario = () => guardar(async () => {
    const d = modal.d
    const filas = [], libres = []
    for (let n = 1; n <= 7; n++) {
      const x = d.dias[n]
      if (x.on) {
        if (!x.e || !x.s) return notificar(`Completa la hora de ${DIAS_CORTOS[n]}.`, 'error')
        const ref = refrigerioAuto(x.e, x.s)
        filas.push({ usuario_id: d.usuario_id, dia_semana: n, hora_entrada: x.e, hora_salida: x.s, ...(sql3 ? { refrigerio_min: ref } : {}) })
      } else libres.push(n)
    }
    const a = await supabase.from('asistencia_empleados').upsert({ usuario_id: d.usuario_id, activo: cfgDe[d.usuario_id]?.activo ?? true, control_desde: d.control_desde || hoy }, { onConflict: 'usuario_id' })
    if (a.error) return notificar(traducir(a.error), 'error')
    if (filas.length) {
      const b = await supabase.from('asistencia_horarios').upsert(filas, { onConflict: 'usuario_id,dia_semana' })
      if (b.error) return notificar(traducir(b.error), 'error')
    }
    if (libres.length) {
      const c = await supabase.from('asistencia_horarios').delete().eq('usuario_id', d.usuario_id).in('dia_semana', libres)
      if (c.error) return notificar(traducir(c.error), 'error')
    }
    notificar('Horario guardado', 'exito'); setModal(null); await cargar(true)
  })

  const guardarReglas = () => guardar(async () => {
    const t = Number(reglas.tolerancia_min), b = Number(reglas.dias_base)
    if (!(t >= 0) || !(b >= 1 && b <= 31)) return notificar('Revisa la tolerancia y los días base.', 'error')
    const div = Number(reglas.descanso_divisor)
    if (sql2 && !(div >= 1)) return notificar('El divisor del descanso debe ser 1 o más.', 'error')
    const nuevas = sql2 ? { descontar_descanso: !!reglas.descontar_descanso, descanso_divisor: div, descontar_salida_anticipada: !!reglas.descontar_salida_anticipada, ...(sql3 ? { descontar_exceso_refrigerio: !!reglas.descontar_exceso_refrigerio } : {}) } : {}
    const { error: e } = await supabase.from('asistencia_reglas').upsert({ id: 1, tolerancia_min: t, dias_base: b, descontar_tardanza: !!reglas.descontar_tardanza, descontar_falta: !!reglas.descontar_falta, ...nuevas, ...(sql4 ? { compensar_tardanza: !!reglas.compensar_tardanza } : {}) }, { onConflict: 'id' })
    if (e) return notificar(traducir(e), 'error')
    notificar('Reglas guardadas', 'exito'); await cargar(true)
  })
  const guardarExcepcion = () => guardar(async () => {
    const d = modal.d
    if (!d.fecha) return notificar('Elige la fecha.', 'error')
    if (d.tipo === 'justificada' && !d.usuario_id) return notificar('Falta el empleado.', 'error')
    const { error: e } = await supabase.from('asistencia_excepciones').insert([{ fecha: d.fecha, tipo: d.tipo, usuario_id: d.tipo === 'feriado' ? null : d.usuario_id, nota: d.nota?.trim() || null }])
    if (e) return notificar(traducir(e), 'error')
    notificar(d.tipo === 'feriado' ? 'Feriado agregado' : 'Falta justificada', 'exito'); setModal(null); await cargar(true)
  })
  const quitarExcepcion = (x) => guardar(async () => {
    if (!window.confirm('¿Quitar este registro?')) return
    const { error: e } = await supabase.from('asistencia_excepciones').delete().eq('id', x.id)
    if (e) return notificar(traducir(e), 'error')
    await cargar(true)
  })

  /* ---------------- Vistas ---------------- */
  const resumenHorario = (id) => {
    const hs = horariosDe(id).slice().sort((a, b) => a.dia_semana - b.dia_semana)
    if (!hs.length) return null
    const mismo = hs.every((h) => h.hora_entrada === hs[0].hora_entrada && h.hora_salida === hs[0].hora_salida)
    const dias = hs.map((h) => DIAS_CORTOS[h.dia_semana]).join(' ')
    const desc = [1, 2, 3, 4, 5, 6, 7].filter((n) => !hs.some((h) => Number(h.dia_semana) === n)).map((n) => DIAS_CORTOS[n]).join(' ')
    const refTxt = mismo && Number(hs[0].refrigerio_min) > 0 ? ` · refrig. ${hs[0].refrigerio_min} min` : ''
    const base = mismo ? `${dias} · ${String(hs[0].hora_entrada).slice(0, 5)}–${String(hs[0].hora_salida).slice(0, 5)}${refTxt}` : `${dias} (horarios distintos)`
    return desc ? `${base} · Descanso: ${desc}` : base
  }

  /* ---------------- Programación semanal ---------------- */
  const progDe = (id) => programacion.filter((x) => x.usuario_id === id)
  const turnoDe = (id, fecha) => crearResolvedorTurnos(horariosDe(id), progDe(id))(fecha)
  const hh = (x) => String(x).slice(0, 5)
  const valorCelda = (id, fecha) => {
    const pr = progDe(id).find((x) => x.fecha === fecha)
    if (!pr) return ''
    if (pr.tipo === 'descanso') return 'descanso'
    const t = turnos.find((x) => hh(x.hora_entrada) === hh(pr.hora_entrada) && hh(x.hora_salida) === hh(pr.hora_salida) && (Number(x.refrigerio_min) || 0) === (Number(pr.refrigerio_min) || 0))
    return t ? `t:${t.id}` : 'x'
  }
  const claseCelda = (v) => 'w-full rounded-lg border px-1.5 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-600/20 disabled:opacity-50 ' +
    (v === 'descanso' ? 'border-zinc-200 bg-zinc-100 text-zinc-500' : v !== '' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-zinc-200 bg-white text-zinc-600')

  const cambiarCelda = async (usuario_id, fecha, valor) => {
    if (valor === 'x') return
    if (fecha < hoy && !window.confirm('Esa fecha ya pasó. Cambiarla recalcula las faltas, tardanzas y descuentos de ese día. ¿Continuar?')) return
    setCeldaOcupada(`${usuario_id}|${fecha}`)
    let res
    if (valor === '') {
      res = await supabase.from('asistencia_programacion').delete().eq('usuario_id', usuario_id).eq('fecha', fecha)
    } else if (valor === 'descanso') {
      res = await supabase.from('asistencia_programacion').upsert({ usuario_id, fecha, tipo: 'descanso', turno_nombre: null, hora_entrada: null, hora_salida: null }, { onConflict: 'usuario_id,fecha' })
    } else {
      const t = turnos.find((x) => `t:${x.id}` === valor)
      if (!t) { setCeldaOcupada(null); return }
      res = await supabase.from('asistencia_programacion').upsert({ usuario_id, fecha, tipo: 'turno', turno_nombre: t.nombre, hora_entrada: t.hora_entrada, hora_salida: t.hora_salida, ...(sql3 ? { refrigerio_min: Number(t.refrigerio_min) || 0 } : {}) }, { onConflict: 'usuario_id,fecha' })
    }
    if (res.error) notificar(traducir(res.error), 'error')
    else await cargarProgramacion()
    setCeldaOcupada(null)
  }

  // Copia la programación de una semana a una o varias semanas (reemplaza lo que hubiera en las de destino)
  const copiarSemana = (origenLunes, destinosLunes, mensaje) => guardar(async () => {
    const ids = activos.map((e) => e.id)
    if (!ids.length) return notificar('No hay empleados con asistencia activa.', 'error')
    if (!window.confirm(mensaje)) return
    const { data: src, error: e1 } = await supabase.from('asistencia_programacion').select('*').in('usuario_id', ids)
      .gte('fecha', origenLunes).lte('fecha', sumarDias(origenLunes, 6))
    if (e1) return notificar(traducir(e1), 'error')
    const semanaOrigen = diasDeSemana(origenLunes)
    const filas = []
    for (const dest of destinosLunes) {
      for (const r of src || []) {
        filas.push({ usuario_id: r.usuario_id, fecha: sumarDias(dest, semanaOrigen.indexOf(r.fecha)), tipo: r.tipo, turno_nombre: r.turno_nombre, hora_entrada: r.hora_entrada, hora_salida: r.hora_salida, ...(sql3 ? { refrigerio_min: r.refrigerio_min ?? 0 } : {}) })
      }
    }
    const minD = [...destinosLunes].sort()[0], maxD = sumarDias([...destinosLunes].sort().at(-1), 6)
    const del = await supabase.from('asistencia_programacion').delete().in('usuario_id', ids).gte('fecha', minD).lte('fecha', maxD)
    if (del.error) return notificar(traducir(del.error), 'error')
    if (filas.length) {
      const ins = await supabase.from('asistencia_programacion').insert(filas)
      if (ins.error) return notificar(traducir(ins.error), 'error')
    }
    notificar('Programación copiada', 'exito'); await cargarProgramacion()
  })
  const limpiarSemana = () => guardar(async () => {
    const ids = activos.map((e) => e.id)
    if (!ids.length) return
    if (!window.confirm('Se quitará lo programado esta semana y volverán al horario base. ¿Continuar?')) return
    const { error: e } = await supabase.from('asistencia_programacion').delete().in('usuario_id', ids).gte('fecha', semana).lte('fecha', sumarDias(semana, 6))
    if (e) return notificar(traducir(e), 'error')
    notificar('Semana restablecida al horario base', 'exito'); await cargarProgramacion()
  })

  const guardarTurno = () => guardar(async () => {
    const d = modal.d
    if (!d.nombre.trim() || !d.e || !d.s) return notificar('Completa el nombre y las horas del turno.', 'error')
    const ref = refrigerioAuto(d.e, d.s)
    const { error: e } = await supabase.from('asistencia_turnos').insert([{ nombre: d.nombre.trim(), hora_entrada: d.e, hora_salida: d.s, orden: turnos.length, ...(sql3 ? { refrigerio_min: ref } : {}) }])
    if (e) return notificar(traducir(e), 'error')
    setModal({ t: 'turnos', d: { nombre: '', e: '08:00', s: '17:00', r: '0' } }); await cargar(true)
  })
  const eliminarTurno = (t) => guardar(async () => {
    if (!window.confirm(`¿Eliminar el turno "${t.nombre}"? Lo ya programado no cambia.`)) return
    const { error: e } = await supabase.from('asistencia_turnos').delete().eq('id', t.id)
    if (e) return notificar(traducir(e), 'error')
    await cargar(true)
  })

  const vistaProgramacion = () => {
    if (!sql2) {
      return (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <TriangleAlert className="-mt-0.5 mr-1 inline h-4 w-4" />Falta ejecutar el archivo asistencia_programacion.sql en Supabase (SQL Editor).
        </p>
      )
    }
    const dias = diasDeSemana(semana)
    return (
      <>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button type="button" className={btnS} onClick={() => setSemana(sumarDias(semana, -7))} aria-label="Semana anterior"><ChevronLeft className="h-4 w-4" /></button>
          <div className="min-w-[13rem] text-center text-sm font-semibold tabular-nums text-zinc-900">{fechaCorta(dias[0])} – {fechaCorta(dias[6])}</div>
          <button type="button" className={btnS} onClick={() => setSemana(sumarDias(semana, 7))} aria-label="Semana siguiente"><ChevronRight className="h-4 w-4" /></button>
          <button type="button" className={btnMini} onClick={() => setSemana(inicioSemana(hoy))}>Esta semana</button>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={btnS} onClick={() => setModal({ t: 'turnos', d: { nombre: '', e: '08:00', s: '17:00', r: '0' } })}>Turnos</button>
            <button type="button" disabled={guardando} className={btnS} onClick={() => copiarSemana(sumarDias(semana, -7), [semana], 'Se reemplazará la programación de esta semana con la de la semana anterior (solo empleados con asistencia activa). ¿Continuar?')}>Copiar semana anterior</button>
            <button type="button" disabled={guardando} className={btnS} onClick={() => copiarSemana(semana, [7, 14, 21, 28].map((n) => sumarDias(semana, n)), 'Se copiará esta semana a las próximas 4 semanas y se reemplazará lo que ya estuviera programado en ellas. ¿Continuar?')}>Repetir 4 semanas</button>
            <button type="button" disabled={guardando} className={btnS} onClick={limpiarSemana}>Volver al horario base</button>
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
              <tr>
                <th className={th}>Empleado</th>
                {dias.map((f) => (
                  <th key={f} className={`${th} ${f === hoy ? 'text-emerald-700' : ''}`}>
                    {DIAS_CORTOS[isodow(f)]} {Number(f.slice(8))}
                    {excep.some((x) => x.fecha === f && x.tipo === 'feriado') && <span className="block text-[10px] font-semibold normal-case text-amber-600">Feriado</span>}
                  </th>
                ))}
                <th className={`${th} text-right`}>Horas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {activos.map((e) => {
                const horasSemana = dias.map((f) => turnoDe(e.id, f)).filter((t) => t.tipo === 'turno').reduce((acc, t) => acc + jornadaNetaMin(t), 0)
                return (
                  <tr key={e.id}>
                    <td className="px-4 py-3"><Persona nombre={e.nombre_completo} /></td>
                    {dias.map((f) => {
                      const v = valorCelda(e.id, f)
                      const base = (() => { const b = crearResolvedorTurnos(horariosDe(e.id), [])(f); return b.tipo === 'turno' ? `${b.hora_entrada}–${b.hora_salida}${b.refrigerio_min > 0 ? ` · ref. ${b.refrigerio_min}` : ''}` : 'Descanso' })()
                      const pr = progDe(e.id).find((x) => x.fecha === f)
                      return (
                        <td key={f} className="p-2">
                          <select className={claseCelda(v)} value={v} disabled={celdaOcupada === `${e.id}|${f}`} onChange={(ev) => cambiarCelda(e.id, f, ev.target.value)} aria-label={`${e.nombre_completo} ${fechaCorta(f)}`}>
                            <option value="">Base · {base}</option>
                            <option value="descanso">Descanso</option>
                            {turnos.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.nombre} {hh(t.hora_entrada)}–{hh(t.hora_salida)}{Number(t.refrigerio_min) > 0 ? ` · ref. ${t.refrigerio_min}` : ''}</option>)}
                            {v === 'x' && pr && <option value="x">{pr.turno_nombre || 'Personalizado'} {hh(pr.hora_entrada)}–{hh(pr.hora_salida)}</option>}
                          </select>
                        </td>
                      )
                    })}
                    <td className="px-4 py-3 text-right text-xs font-semibold tabular-nums text-zinc-600">{formatoMin(horasSemana)}</td>
                  </tr>
                )
              })}
              {!activos.length && <tr><td colSpan="9" className="px-4 py-10 text-center text-zinc-500">Aún no hay empleados con asistencia activa. Ve a "Empleados y horarios".</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          "Base" usa el horario semanal de Empleados y horarios (los días sin turno ahí son descanso). Lo que programes aquí manda sobre el base. Cada cambio se guarda al instante. Las horas del final descuentan el refrigerio (10:00–19:00 con 60 min = 8 h).
          Una rotación se arma programando la semana y usando "Repetir 4 semanas".
        </p>
      </>
    )
  }

  const vistaHoy = () => {
    const filas = activos.map((e) => {
      const rows = asistHoy.filter((a) => a.usuario_id === e.id).sort((a, b) => new Date(a.entrada) - new Date(b.entrada))
      const abiertoTurno = rows.find((a) => !a.salida)
      const ultima = rows.at(-1)
      const h = crearResolvedorTurnos(horariosDe(e.id), programacion.filter((x) => x.usuario_id === e.id))(hoy)
      const tarde = ultima ? compensarTardanzas(rows, reglas).get(ultima) : null
      let estado, tono
      if (abiertoTurno) {
        if (abiertoTurno.refrigerio_inicio && !abiertoTurno.refrigerio_fin) { estado = 'En refrigerio'; tono = 'aviso' } else { estado = 'Dentro'; tono = 'ok' }
      }
      else if (ultima) { estado = 'Salió'; tono = 'neutro' }
      else if (h.tipo !== 'turno') { estado = 'Descanso'; tono = 'neutro' }
      else if (partesLima(new Date().toISOString()).hora >= h.hora_entrada) { estado = 'Sin marcar'; tono = 'malo' }
      else { estado = 'Aún no empieza'; tono = 'neutro' }
      const antes = ultima ? minutosAntes(ultima) : 0
      const excRef = ultima ? minutosExcesoRefrigerio(ultima) : 0
      return { e, ultima, abiertoTurno, h, tarde, antes, excRef, estado, tono }
    })
    const cuenta = (s) => filas.filter((f) => f.estado === s).length
    return (
      <>
        <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 sm:grid-cols-5">
          {[['Dentro', cuenta('Dentro'), 'text-emerald-700'], ['En refrigerio', cuenta('En refrigerio'), 'text-amber-600'], ['Sin marcar', cuenta('Sin marcar'), 'text-red-600'], ['Ya salieron', cuenta('Salió'), 'text-zinc-700'], ['Empleados', filas.length, 'text-zinc-700']].map(([t, n, c]) => (
            <div key={t} className="bg-white px-4 py-3">
              <p className="text-xs text-zinc-500">{t}</p>
              <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${c}`}>{n}</p>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
              <tr><th className={th}>Empleado</th><th className={th}>Horario de hoy</th><th className={th}>Entrada</th><th className={th}>Salida</th><th className={th}>Tardanza</th><th className={th}>Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filas.map(({ e, ultima, h, tarde, antes, excRef, estado, tono, abiertoTurno }) => (
                <tr key={e.id} className={`hover:bg-zinc-50 ${estado === 'Sin marcar' ? 'bg-red-50/50' : ''}`}>
                  <td className="px-4 py-3"><Persona nombre={e.nombre_completo} /></td>
                  <td className="px-4 py-3 text-zinc-600">{h.tipo === 'turno' ? <>{h.hora_entrada}–{h.hora_salida}{h.nombre && <span className="ml-1 text-xs text-zinc-400">{h.nombre}</span>}</> : 'Descanso'}</td>
                  <td className="px-4 py-3 tabular-nums">{ultima ? horaLima(ultima.entrada) : '—'}</td>
                  <td className="px-4 py-3 tabular-nums">{ultima?.salida ? horaLima(ultima.salida) : '—'}</td>
                  <td className="px-4 py-3"><Tardanza t={tarde} tol={reglas.tolerancia_min} /></td>
                  <td className="px-4 py-3">
                    <Pildora tono={tono}>{estado}</Pildora>
                    {antes > reglas.tolerancia_min && <span className="ml-1"><Pildora tono="aviso">Salió {formatoMin(antes)} antes</Pildora></span>}
                    {excRef > reglas.tolerancia_min && <span className="ml-1"><Pildora tono="aviso">Refrigerio +{formatoMin(excRef)}</Pildora></span>}
                    {abiertoTurno && abiertoTurno.fecha !== hoy && <span className="ml-1"><Pildora tono="aviso">turno de {fechaCorta(abiertoTurno.fecha)} sin cerrar</Pildora></span>}
                  </td>
                </tr>
              ))}
              {!filas.length && <tr><td colSpan="6" className="px-4 py-10 text-center text-zinc-500">Aún no hay empleados con asistencia activa. Ve a "Empleados y horarios".</td></tr>}
            </tbody>
          </table>
        </div>
      </>
    )
  }

  const vistaRegistros = () => {
    const lista = asist.filter((a) => !filtroEmp || a.usuario_id === filtroEmp)
    const tardanzas = compensarTardanzas(asist, reglas)
    return (
      <>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Campo label="Mes"><input type="month" className={inp} value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></Campo>
          <Campo label="Empleado">
            <select className={inp} value={filtroEmp} onChange={(e) => setFiltroEmp(e.target.value)}>
              <option value="">Todos</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.nombre_completo}</option>)}
            </select>
          </Campo>
          <button type="button" onClick={() => cargar(true)} className={btnS}>Actualizar</button>
          <button type="button" onClick={() => abrirRegistro(null)} className={`${btnP} ml-auto`}>+ Registro manual</button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
              <tr><th className={th}>Fecha</th><th className={th}>Empleado</th><th className={th}>Entrada</th><th className={th}>Salida</th><th className={th}>Horas</th><th className={th}>Tardanza</th><th className={th}>Detalle</th><th className={th}></th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {lista.map((a) => {
                return (
                  <tr key={a.id} className="hover:bg-zinc-50">
                    <td className="px-4 py-3 whitespace-nowrap">{fechaCorta(a.fecha)}</td>
                    <td className="px-4 py-3 font-medium text-zinc-900">{nombre[a.usuario_id] || '—'}</td>
                    <td className="px-4 py-3 tabular-nums">{horaLima(a.entrada)}</td>
                    <td className="px-4 py-3 tabular-nums">{a.salida ? horaLima(a.salida) : <span className="text-emerald-700">en curso</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{a.estado === 'sin_salida' ? '—' : a.salida ? formatoMin(minutosTrabajados(a)) : ''}</td>
                    <td className="px-4 py-3"><Tardanza t={tardanzas.get(a)} tol={reglas.tolerancia_min} /></td>
                    <td className="px-4 py-3 text-xs text-zinc-500">
                      {a.estado === 'sin_salida' && <Pildora tono="malo">Sin salida: revisar</Pildora>}{' '}
                      {a.origen === 'manual' && <Pildora tono="neutro">Manual</Pildora>}{' '}
                      {minutosAntes(a) > reglas.tolerancia_min && <Pildora tono="aviso">Salió {formatoMin(minutosAntes(a))} antes</Pildora>}
                      {a.salida_autorizada && <Pildora tono="ok">Salida autorizada</Pildora>}
                      {a.refrigerio_inicio && !a.refrigerio_fin && <Pildora tono="aviso">{a.salida ? 'Refrigerio sin terminar' : `En refrigerio desde ${horaLima(a.refrigerio_inicio)}`}</Pildora>}
                      {refrigerioReal(a) !== null && <Pildora tono={minutosExcesoRefrigerio(a) > reglas.tolerancia_min ? 'aviso' : 'neutro'}>Refrigerio {formatoMin(refrigerioReal(a))}</Pildora>}
                      {a.nota && <span className="ml-1">{a.nota}</span>}
                    </td>
                    <td className="px-4 py-3 text-right"><button type="button" className={btnMini} onClick={() => abrirRegistro(a)}>Editar</button></td>
                  </tr>
                )
              })}
              {!lista.length && <tr><td colSpan="8" className="px-4 py-10 text-center text-zinc-500">No hay registros en {mesLargo(mes)}.</td></tr>}
            </tbody>
          </table>
        </div>
      </>
    )
  }

  const vistaResumen = () => (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Campo label="Mes"><input type="month" className={inp} value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></Campo>
        <p className="max-w-xl pb-2 text-xs text-zinc-500">
          Las faltas se cuentan hasta ayer. El descuento sugerido se aplica desde <b>Cuentas y pagos → Pagar sueldo</b>, donde puedes revisarlo antes de confirmar.
        </p>
        <button type="button" onClick={descargarExcel} disabled={exportando || mesCargado !== mes || !resumen.length} className={`${btnP} ml-auto`}>
          <Download className="h-4 w-4" />{exportando ? 'Generando…' : 'Descargar Excel'}
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
            <tr><th className={th}>Empleado</th><th className={th}>Días con horario</th><th className={th}>Asistió</th><th className={th}>Faltas</th><th className={th}>Tardanzas</th><th className={th}>Sal. anticipadas</th><th className={th}>Horas</th><th className={th}>Sueldo</th><th className={`${th} text-right`}>Descuento sugerido</th><th className={th}></th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {resumen.map(({ e, r }) => (
              <Fragment key={e.id}>
                <tr className="hover:bg-zinc-50">
                  <td className="px-4 py-3"><Persona nombre={e.nombre_completo} /></td>
                  <td className="px-4 py-3 tabular-nums">{r.programados}</td>
                  <td className="px-4 py-3 tabular-nums">{r.asistidos}</td>
                  <td className="px-4 py-3">{r.faltas.length ? <Pildora tono="malo">{r.faltas.length}</Pildora> : '0'}{r.justificadas > 0 && <span className="ml-1 text-xs text-zinc-500">+{r.justificadas} justif.</span>}</td>
                  <td className="px-4 py-3">{r.tardanzas.cantidad ? <Pildora tono="aviso">{r.tardanzas.cantidad} · {formatoMin(r.tardanzas.minutosEfectivos)}</Pildora> : '0'}{r.tardanzas.minutosCompensados > 0 && <span className="block text-xs text-zinc-400">repuso {formatoMin(r.tardanzas.minutosCompensados)}</span>}</td>
                  <td className="px-4 py-3">{r.salidasAnticipadas.cantidad ? <Pildora tono="aviso">{r.salidasAnticipadas.cantidad} · {formatoMin(r.salidasAnticipadas.minutosEfectivos)}</Pildora> : '0'}</td>
                  <td className="px-4 py-3 tabular-nums">{formatoMin(r.minutosTrabajados)}</td>
                  <td className="px-4 py-3 tabular-nums">{sueldos[e.id] ? soles(sueldos[e.id]) : <span className="text-xs text-zinc-400">sin sueldo</span>}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-red-600" title={`Faltas ${soles(r.descuentoFaltas)} + tardanzas ${soles(r.descuentoTardanza)}`}>
                    {r.descuentoTotal > 0 ? '− ' + soles(r.descuentoTotal) : '—'}
                  </td>
                  <td className="px-4 py-3 text-right">{(r.faltas.length > 0 || r.sinSalida > 0 || r.descuentoTotal > 0 || r.refrigerioExcedido.cantidad > 0) && <button type="button" className={btnMini} onClick={() => setAbierto(abierto === e.id ? null : e.id)}>{abierto === e.id ? 'Ocultar' : 'Detalle'}</button>}</td>
                </tr>
                {abierto === e.id && (
                  <tr className="bg-zinc-50">
                    <td colSpan="10" className="p-4">
                      {r.sinSalida > 0 && <p className="mb-2 text-xs text-amber-700"><TriangleAlert className="-mt-0.5 mr-1 inline h-3.5 w-3.5" />{r.sinSalida} marcación(es) sin salida: corrígelas en Registros para que cuenten las horas.</p>}
                      {r.descuentoTotal > 0 && (
                        <p className="mb-3 text-xs text-zinc-600">
                          <span className="font-semibold">Desglose del descuento:</span>{' '}
                          faltas {soles(r.descuentoFaltas)}
                          {reglas.descontar_descanso && <> · descanso {soles(r.descuentoDescanso)}</>}
                          {' '}· tardanzas {soles(r.descuentoTardanza)}
                          {reglas.descontar_salida_anticipada && <> · salida anticipada {soles(r.descuentoSalidaAnticipada)}</>}
                          {reglas.descontar_exceso_refrigerio && <> · exceso de refrigerio {soles(r.descuentoExcesoRefrigerio)}</>}
                        </p>
                      )}
                      {r.refrigerioExcedido.cantidad > 0 && (
                        <p className="mb-3 text-xs text-amber-700">Se pasó del refrigerio {r.refrigerioExcedido.cantidad} vez/veces ({formatoMin(r.refrigerioExcedido.minutosEfectivos)} en total){reglas.descontar_exceso_refrigerio ? '.' : ': solo informativo, no se descuenta.'}</p>
                      )}
                      <p className="mb-2 text-xs font-semibold text-zinc-600">Faltas sin justificar</p>
                      <div className="flex flex-wrap gap-2">
                        {r.faltas.map((f) => (
                          <span key={f} className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs">
                            {fechaCorta(f)}
                            <button type="button" className="font-semibold text-emerald-700 hover:underline" onClick={() => setModal({ t: 'excepcion', d: { tipo: 'justificada', usuario_id: e.id, fecha: f, nota: '' } })}>Justificar</button>
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!resumen.length && <tr><td colSpan="10" className="px-4 py-10 text-center text-zinc-500">Aún no hay empleados con asistencia activa.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )

  const vistaEmpleados = () => (
    <>
      <p className="mb-4 text-xs text-zinc-500">Los empleados salen de la sección Usuarios. Cada uno necesita un PIN de 4 a 6 dígitos y un horario para que se calculen tardanzas y faltas.</p>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-500">
            <tr><th className={th}>Empleado</th><th className={th}>Marcación</th><th className={th}>PIN</th><th className={th}>Horario</th><th className={th}>Control desde</th><th className={th}></th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {emps.map((u) => {
              const c = cfgDe[u.id], hs = resumenHorario(u.id)
              return (
                <tr key={u.id} className="hover:bg-zinc-50">
                  <td className="px-4 py-3"><Persona nombre={u.nombre_completo} sub={u.rol} /></td>
                  <td className="px-4 py-3">
                    <button type="button" disabled={guardando} onClick={() => alternarActivo(u)} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition ${c?.activo ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-zinc-200 bg-zinc-100 text-zinc-500'}`}>
                      {c?.activo ? 'Activa' : 'Desactivada'}
                    </button>
                  </td>
                  <td className="px-4 py-3">{c?.tiene_pin ? <Pildora tono="ok">Con PIN</Pildora> : <Pildora tono="aviso">Sin PIN</Pildora>}</td>
                  <td className="px-4 py-3 text-xs text-zinc-600">{hs || <Pildora tono="aviso">Sin horario</Pildora>}</td>
                  <td className="px-4 py-3 text-xs tabular-nums text-zinc-500">{c?.control_desde ? c.control_desde.split('-').reverse().join('/') : '—'}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button type="button" className={`${btnMini} mr-1`} onClick={() => setModal({ t: 'pin', d: { usuario_id: u.id, nombre: u.nombre_completo, pin: '' } })}>{c?.tiene_pin ? 'Cambiar PIN' : 'Asignar PIN'}</button>
                    <button type="button" className={btnMini} onClick={() => abrirHorario(u)}>Horario</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )

  const vistaReglas = () => (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <h3 className="mb-4 text-base font-semibold text-zinc-900">Reglas de tardanzas, faltas y descuentos</h3>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Tolerancia (minutos)"><input type="number" min="0" className={inp} value={reglas.tolerancia_min} onChange={(e) => setReglas({ ...reglas, tolerancia_min: e.target.value })} /></Campo>
          <Campo label="Días base del mes"><input type="number" min="1" max="31" className={inp} value={reglas.dias_base} onChange={(e) => setReglas({ ...reglas, dias_base: e.target.value })} /></Campo>
        </div>
        <label className="mt-4 flex items-start gap-2 text-sm text-zinc-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!reglas.descontar_tardanza} onChange={(e) => setReglas({ ...reglas, descontar_tardanza: e.target.checked })} />
          <span>Descontar tardanzas <span className="block text-xs text-zinc-500">Si llega pasada la tolerancia, se descuentan todos los minutos de atraso (sueldo ÷ días base ÷ minutos de la jornada).</span></span>
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm text-zinc-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!reglas.descontar_falta} onChange={(e) => setReglas({ ...reglas, descontar_falta: e.target.checked })} />
          <span>Descontar faltas <span className="block text-xs text-zinc-500">Cada día con horario sin marcación, sin feriado ni justificación, descuenta un día de sueldo (sueldo ÷ días base).</span></span>
        </label>
        {sql4 ? (
          <label className="mt-3 flex items-start gap-2 text-sm text-zinc-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!reglas.compensar_tardanza} onChange={(e) => setReglas({ ...reglas, compensar_tardanza: e.target.checked })} />
            <span>Permitir compensar la tardanza saliendo más tarde
              <span className="block text-xs text-zinc-500">Solo el mismo día y sin límite. Cada minuto después de la hora de salida repone un minuto de tardanza. Si lo que queda no pasa la tolerancia, no se descuenta.</span></span>
          </label>
        ) : <p className="mt-3 text-xs text-amber-700">Para permitir compensar tardanzas, ejecuta asistencia_compensacion.sql en Supabase.</p>}
        {sql2 && (
          <>
            <label className="mt-3 flex items-start gap-2 text-sm text-zinc-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!reglas.descontar_descanso} onChange={(e) => setReglas({ ...reglas, descontar_descanso: e.target.checked })} />
              <span>Descontar también el día de descanso por cada falta
                <span className="block text-xs text-zinc-500">Por cada falta, en una semana que tenga día de descanso, se descuenta además 1/N de un día de sueldo.</span></span>
            </label>
            {reglas.descontar_descanso && (
              <div className="ml-6 mt-2 max-w-[14rem]">
                <Campo label="N (1/N de un día por falta)"><input type="number" min="1" step="any" className={inp} value={reglas.descanso_divisor} onChange={(e) => setReglas({ ...reglas, descanso_divisor: e.target.value })} /></Campo>
                <p className="mt-1 text-xs text-zinc-500">Según el reglamento del DL 713: 30 si cobra mensual, 15 si cobra quincenal. Con 1 se descontaría un día completo. Confírmalo con tu contador.</p>
              </div>
            )}
            <label className="mt-3 flex items-start gap-2 text-sm text-zinc-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!reglas.descontar_salida_anticipada} onChange={(e) => setReglas({ ...reglas, descontar_salida_anticipada: e.target.checked })} />
              <span>Descontar salida anticipada
                <span className="block text-xs text-zinc-500">Si se va antes de su hora, pasada la tolerancia, se descuentan los minutos. Si no lo activas, solo se avisa. Una salida autorizada nunca se descuenta.</span></span>
            </label>
            {sql3 && (
              <label className="mt-3 flex items-start gap-2 text-sm text-zinc-700">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!reglas.descontar_exceso_refrigerio} onChange={(e) => setReglas({ ...reglas, descontar_exceso_refrigerio: e.target.checked })} />
                <span>Descontar el exceso de refrigerio
                  <span className="block text-xs text-zinc-500">Si se pasa del refrigerio programado (pasada la tolerancia), se descuentan los minutos de más. Si no lo activas, solo se muestra. El refrigerio se resta siempre de las horas trabajadas.</span></span>
              </label>
            )}
          </>
        )}
        <button type="button" disabled={guardando} onClick={guardarReglas} className={`${btnP} mt-5`}>Guardar reglas</button>
        <p className="mt-4 text-xs text-zinc-500">Son reglas de tu empresa. Confirma con tu contador o abogado laboral que los descuentos cumplan la normativa antes de aplicarlos.</p>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-semibold text-zinc-900">Feriados y justificaciones · {mesLargo(mes)}</h3>
          <button type="button" className={btnMini} onClick={() => setModal({ t: 'excepcion', d: { tipo: 'feriado', usuario_id: '', fecha: `${mes}-01`, nota: '' } })}>+ Feriado</button>
        </div>
        <div className="mb-3"><input type="month" className={inp} value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></div>
        <ul className="divide-y divide-zinc-100 text-sm">
          {excep.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-2 py-2">
              <span>
                <span className="font-semibold text-zinc-800">{fechaCorta(x.fecha)}</span>{' '}
                {x.tipo === 'feriado' ? <Pildora tono="neutro">Feriado · todos</Pildora> : <Pildora tono="ok">Justificada · {nombre[x.usuario_id] || '—'}</Pildora>}
                {x.nota && <span className="ml-1 text-xs text-zinc-500">{x.nota}</span>}
              </span>
              <button type="button" className="text-xs font-semibold text-red-600 hover:underline" onClick={() => quitarExcepcion(x)}>Quitar</button>
            </li>
          ))}
          {!excep.length && <li className="py-6 text-center text-sm text-zinc-500">Sin feriados ni justificaciones en este mes.</li>}
        </ul>
      </div>
    </div>
  )

  /* ---------------- Modales ---------------- */
  const setD = (campo, valor) => setModal((m) => ({ ...m, d: { ...m.d, [campo]: valor } }))
  const modalContenido = () => {
    if (!modal) return null
    const d = modal.d
    if (modal.t === 'registro') return (
      <Modal titulo={d.id ? 'Corregir registro' : 'Registro manual'} onClose={() => setModal(null)}>
        <div className="space-y-3">
          <Campo label="Empleado">
            <select className={inp} value={d.usuario_id} disabled={!!d.id} onChange={(e) => setD('usuario_id', e.target.value)}>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.nombre_completo}</option>)}
            </select>
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Entrada"><input type="datetime-local" className={inp} value={d.entrada} onChange={(e) => setD('entrada', e.target.value)} /></Campo>
            <Campo label="Salida (vacía = turno abierto)"><input type="datetime-local" className={inp} value={d.salida} onChange={(e) => setD('salida', e.target.value)} /></Campo>
          </div>
          <Campo label="Motivo (obligatorio)"><input className={inp} value={d.nota} placeholder="Ej: olvidó marcar la salida" onChange={(e) => setD('nota', e.target.value)} /></Campo>
          {sql3 && (
            <div className="grid grid-cols-2 gap-3">
              <Campo label="Inicio de refrigerio (opcional)"><input type="datetime-local" className={inp} value={d.ref_ini || ''} onChange={(e) => setD('ref_ini', e.target.value)} /></Campo>
              <Campo label="Fin de refrigerio (opcional)"><input type="datetime-local" className={inp} value={d.ref_fin || ''} onChange={(e) => setD('ref_fin', e.target.value)} /></Campo>
            </div>
          )}
          {sql2 && (
            <label className="flex items-start gap-2 text-sm text-zinc-700">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={!!d.salida_autorizada} onChange={(e) => setD('salida_autorizada', e.target.checked)} />
              <span>Salida autorizada <span className="block text-xs text-zinc-500">Permiso o cita: esta salida temprana no cuenta como salida anticipada ni se descuenta.</span></span>
            </label>
          )}
          <p className="text-xs text-zinc-500">Las horas están en hora de Lima. La tardanza se recalcula con el horario del día.</p>
        </div>
        <div className="mt-5 flex items-center justify-between">
          {d.id ? <button type="button" className="text-sm font-semibold text-red-600 hover:underline" onClick={eliminarRegistro}>Eliminar</button> : <span />}
          <div className="flex gap-2"><button type="button" className={btnS} onClick={() => setModal(null)}>Cancelar</button><button type="button" disabled={guardando} className={btnP} onClick={guardarRegistro}>Guardar</button></div>
        </div>
      </Modal>
    )
    if (modal.t === 'pin') return (
      <Modal titulo={`PIN de ${d.nombre}`} onClose={() => setModal(null)} ancho="max-w-sm">
        <Campo label="PIN nuevo (4 a 6 dígitos)">
          <input className={inp} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={d.pin} onChange={(e) => setD('pin', e.target.value.replace(/\D/g, ''))} />
        </Campo>
        <p className="mt-2 text-xs text-zinc-500">Dáselo solo al empleado. No se puede volver a ver; si lo olvida, asigna uno nuevo.</p>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setModal(null)}>Cancelar</button><button type="button" disabled={guardando || d.pin.length < 4} className={btnP} onClick={guardarPin}>Guardar PIN</button></div>
      </Modal>
    )
    if (modal.t === 'horario') return (
      <Modal titulo={`Horario de ${d.nombre}`} onClose={() => setModal(null)}>
        {sql3 && (
          <div className="mb-1 grid grid-cols-[4.5rem_1fr_1fr_5.5rem] gap-2 text-xs font-medium text-zinc-500">
            <span /><span>Entrada</span><span>Salida</span><span>Refrig. (min)</span>
          </div>
        )}
        <div className="space-y-2">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <div key={n} className={`grid ${sql3 ? 'grid-cols-[4.5rem_1fr_1fr_5.5rem]' : 'grid-cols-[4.5rem_1fr_1fr]'} items-center gap-2`}>
              <label className="flex items-center gap-2 text-sm font-semibold text-zinc-700">
                <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={d.dias[n].on} onChange={(e) => setD('dias', { ...d.dias, [n]: { ...d.dias[n], on: e.target.checked } })} />{DIAS_CORTOS[n]}
              </label>
              {d.dias[n].on ? (
                <>
                  <input type="time" className={inp} value={d.dias[n].e} onChange={(e) => setD('dias', { ...d.dias, [n]: { ...d.dias[n], e: e.target.value } })} />
                  <input type="time" className={inp} value={d.dias[n].s} onChange={(e) => setD('dias', { ...d.dias, [n]: { ...d.dias[n], s: e.target.value } })} />
                  {sql3 && <span className="text-center text-sm text-zinc-600">{refrigerioAuto(d.dias[n].e, d.dias[n].s)} min</span>}
                </>
              ) : <span className={`${sql3 ? 'col-span-3' : 'col-span-2'} rounded-lg bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-500`}>Descanso</span>}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnMini} onClick={() => { const b = d.dias[1]; const nd = {}; for (let n = 1; n <= 7; n++) nd[n] = n <= 5 ? { on: true, e: b.e, s: b.s, r: b.r } : d.dias[n]; setD('dias', nd) }}>Copiar el horario del lunes a lunes–viernes</button>
        </div>
        <Campo label="Controlar asistencia desde" className="mt-4">
          <input type="date" className={inp} value={d.control_desde} onChange={(e) => setD('control_desde', e.target.value)} />
        </Campo>
        <p className="mt-2 text-xs text-zinc-500">Las faltas solo se cuentan desde esa fecha. Los días sin marcar son días de descanso. El refrigerio es automático: 60 min en turnos de 9 h o más. Este es el horario base; para rotaciones usa la pestaña Programación. Un horario puede cruzar la medianoche (ej: 22:00 a 06:00).</p>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setModal(null)}>Cancelar</button><button type="button" disabled={guardando} className={btnP} onClick={guardarHorario}>Guardar horario</button></div>
      </Modal>
    )
    if (modal.t === 'turnos') return (
      <Modal titulo="Turnos" onClose={() => setModal(null)} ancho="max-w-lg">
        <p className="mb-3 text-xs text-zinc-500">Son plantillas rápidas para la grilla. Al programar un día se guarda una copia de las horas, así que cambiar o borrar un turno no altera lo ya programado.</p>
        <ul className="mb-4 divide-y divide-zinc-100 text-sm">
          {turnos.map((t) => (
            <li key={t.id} className="flex items-center justify-between py-2">
              <span><b className="text-zinc-800">{t.nombre}</b> <span className="text-zinc-500">{String(t.hora_entrada).slice(0, 5)}–{String(t.hora_salida).slice(0, 5)}{Number(t.refrigerio_min) > 0 && ` · refrigerio ${t.refrigerio_min} min`}</span></span>
              <button type="button" className="text-xs font-semibold text-red-600 hover:underline" onClick={() => eliminarTurno(t)}>Eliminar</button>
            </li>
          ))}
          {!turnos.length && <li className="py-4 text-center text-zinc-400">Aún no hay turnos. Crea el primero abajo.</li>}
        </ul>
        <div className={`grid ${sql3 ? 'grid-cols-[1fr_6rem_6rem_6rem]' : 'grid-cols-[1fr_6.5rem_6.5rem]'} items-end gap-2`}>
          <Campo label="Nombre"><input className={inp} value={d.nombre} placeholder="Mañana" onChange={(e) => setD('nombre', e.target.value)} /></Campo>
          <Campo label="Entrada"><input type="time" className={inp} value={d.e} onChange={(e) => setD('e', e.target.value)} /></Campo>
          <Campo label="Salida"><input type="time" className={inp} value={d.s} onChange={(e) => setD('s', e.target.value)} /></Campo>
          {sql3 && <Campo label="Refrig. (min)"><input readOnly disabled className={inp} value={refrigerioAuto(d.e, d.s)} /></Campo>}
        </div>
        <p className="mt-2 text-xs text-zinc-500">Un turno puede cruzar la medianoche (ej: 22:00 a 06:00). El refrigerio es automático (60 min en turnos de 9 h o más) y no cuenta como hora trabajada.</p>
        <div className="mt-4 flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setModal(null)}>Cerrar</button><button type="button" disabled={guardando} className={btnP} onClick={guardarTurno}>Agregar turno</button></div>
      </Modal>
    )
    if (modal.t === 'excepcion') return (
      <Modal titulo={d.tipo === 'feriado' ? 'Agregar feriado' : `Justificar falta · ${nombre[d.usuario_id] || ''}`} onClose={() => setModal(null)} ancho="max-w-md">
        <div className="space-y-3">
          <Campo label="Fecha"><input type="date" className={inp} value={d.fecha} onChange={(e) => setD('fecha', e.target.value)} /></Campo>
          <Campo label={d.tipo === 'feriado' ? 'Nombre del feriado (opcional)' : 'Motivo'}><input className={inp} value={d.nota} onChange={(e) => setD('nota', e.target.value)} /></Campo>
          {d.tipo === 'feriado' && <p className="text-xs text-zinc-500">Un feriado vale para todos: ese día no cuenta como falta.</p>}
        </div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setModal(null)}>Cancelar</button><button type="button" disabled={guardando} className={btnP} onClick={guardarExcepcion}>Guardar</button></div>
      </Modal>
    )
    return null
  }

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-zinc-900 text-white"><Clock className="h-5 w-5" /></span>
          <div>
            <h2 className="text-lg font-semibold leading-tight text-zinc-900">Asistencia</h2>
            <p className="text-sm text-zinc-500">Entradas y salidas, tardanzas, faltas y descuentos de sueldo.</p>
          </div>
        </div>
        {onAbrirMarcador && (
          <button type="button" onClick={onAbrirMarcador} className={btnP}>
            <Monitor className="h-4 w-4" />Abrir marcador
          </button>
        )}
      </div>

      <nav role="tablist" aria-label="Secciones de asistencia" className="flex gap-1 overflow-x-auto border-b border-zinc-200 bg-white px-4 [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
        {TABS.map(([id, t]) => (
          <button key={id} role="tab" aria-selected={tab === id} type="button"
            onClick={(e) => { setTab(id); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }}
            className={'-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition focus:outline-none focus-visible:bg-zinc-50 ' + (tab === id ? 'border-zinc-900 text-zinc-900' : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800')}>{t}</button>
        ))}
      </nav>

      <div className="bg-zinc-50 p-4 sm:p-6">
        {cargando && <p className="py-10 text-center text-sm text-zinc-500">Cargando…</p>}
        {!cargando && error && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><TriangleAlert className="-mt-0.5 mr-1 inline h-4 w-4" />{error}</p>
        )}
        {!cargando && !error && (
          <>
            {tab === 'hoy' && vistaHoy()}
            {tab === 'programacion' && vistaProgramacion()}
            {tab === 'registros' && vistaRegistros()}
            {tab === 'resumen' && vistaResumen()}
            {tab === 'empleados' && vistaEmpleados()}
            {tab === 'reglas' && vistaReglas()}
          </>
        )}
      </div>
      {modalContenido()}
    </div>
  )
}
