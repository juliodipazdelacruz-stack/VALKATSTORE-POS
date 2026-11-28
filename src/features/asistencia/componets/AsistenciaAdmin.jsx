// src/AsistenciaAdmin.jsx
// Pantalla del administrador: asistencia de hoy, registros, resumen mensual, empleados/horarios y reglas.
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Monitor, X, TriangleAlert } from 'lucide-react'
import { supabase } from "@/services/supabase";
import {
  DIAS_CORTOS, calcularMes, diasDelMes, formatoMin, horaLima, hoyLima, isoALocal, isodow,
  localAISO, minutosTarde, minutosTrabajados, partesLima, programarTurno
} from '../utils/asistenciaCalculos'

const inp = 'w-full px-3.5 py-2 border border-zinc-200 rounded-lg text-sm text-zinc-900 bg-white placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-400 transition'
const lbl = 'block text-xs font-semibold text-zinc-600 mb-1'
const btnP = 'bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-4 rounded-lg transition text-sm shadow-sm disabled:opacity-50'
const btnS = 'bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-700 font-semibold py-2 px-4 rounded-lg transition text-sm'
const btnMini = 'rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100'
const th = 'p-3 font-semibold'
const soles = (n) => 'S/ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesLargo = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`
const fechaCorta = (f) => { const [, m, d] = f.split('-'); return `${DIAS_CORTOS[isodow(f)]} ${Number(d)}/${Number(m)}` }
const TABS = [['hoy', 'Hoy'], ['registros', 'Registros'], ['resumen', 'Resumen del mes'], ['empleados', 'Empleados y horarios'], ['reglas', 'Reglas y feriados']]
const REGLAS_BASE = { tolerancia_min: 10, descontar_tardanza: true, descontar_falta: true, dias_base: 30 }

function Modal({ titulo, onClose, children, ancho = 'max-w-xl' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div className={`my-4 w-full ${ancho} rounded-xl bg-white p-6 shadow-xl`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-zinc-800">{titulo}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="text-zinc-400 hover:text-zinc-700"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
const Campo = ({ label, children, className = '' }) => <div className={className}><label className={lbl}>{label}</label>{children}</div>
const Pildora = ({ tono, children }) => {
  const c = { ok: 'bg-emerald-50 text-emerald-700 border-emerald-200', aviso: 'bg-amber-50 text-amber-700 border-amber-200', malo: 'bg-red-50 text-red-700 border-red-200', neutro: 'bg-zinc-100 text-zinc-600 border-zinc-200' }[tono]
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${c}`}>{children}</span>
}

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
  const [sueldos, setSueldos] = useState({})
  const [modal, setModal] = useState(null)
  const [guardando, setGuardando] = useState(false)
  const [filtroEmp, setFiltroEmp] = useState('')
  const [abierto, setAbierto] = useState(null)
  const hoy = hoyLima()

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true)
    const primero = `${mes}-01`, ultimo = diasDelMes(mes).at(-1)
    const [u, c, h, a, ah, x, r, cat] = await Promise.all([
      supabase.from('usuarios').select('id, nombre_completo, rol').order('nombre_completo'),
      supabase.from('asistencia_empleados').select('usuario_id, activo, tiene_pin, control_desde'),
      supabase.from('asistencia_horarios').select('*'),
      supabase.from('asistencias').select('*').gte('fecha', primero).lte('fecha', ultimo).order('entrada', { ascending: false }).limit(3000),
      supabase.from('asistencias').select('*').or(`fecha.eq.${hoyLima()},salida.is.null`),
      supabase.from('asistencia_excepciones').select('*').gte('fecha', primero).lte('fecha', ultimo).order('fecha'),
      supabase.from('asistencia_reglas').select('*').eq('id', 1).maybeSingle(),
      supabase.from('cuentas_categorias').select('id').eq('nombre', 'Sueldos').maybeSingle()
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
    setEmps(u.data || []); setCfg(c.data || []); setHorarios(h.data || []); setAsist(a.data || [])
    setAsistHoy(ah.data || []); setExcep(x.data || []); setReglas({ ...REGLAS_BASE, ...(r.data || {}) })
    if (cat.data?.id) {
      const { data: rec } = await supabase.from('cuentas_recurrentes').select('empleado_id, monto, activo').eq('categoria_id', cat.data.id)
      const mapa = {}
      ;(rec || []).filter((z) => z.empleado_id && z.activo !== false).forEach((z) => { mapa[z.empleado_id] = Number(z.monto) })
      setSueldos(mapa)
    }
    setCargando(false)
  }, [mes])

  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    const t = setInterval(() => { if (tab === 'hoy' && !modal) cargar(true) }, 60000)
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
      asistencias: asist.filter((a) => a.usuario_id === e.id), excepciones: excep, reglas, sueldo: sueldos[e.id] || 0
    })
  })), [activos, mes, hoy, cfgDe, horarios, asist, excep, reglas, sueldos]) // eslint-disable-line

  /* ---------------- Acciones ---------------- */
  const abrirRegistro = (a) => {
    const base = a
      ? { id: a.id, usuario_id: a.usuario_id, entrada: isoALocal(a.entrada), salida: a.salida ? isoALocal(a.salida) : '', nota: a.nota || '', estado: a.estado, entrada_programada: a.entrada_programada, salida_programada: a.salida_programada, fechaOriginal: a.fecha }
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
    const horarioDia = horariosDe(d.usuario_id).find((h) => Number(h.dia_semana) === isodow(fecha))
    const prog = programarTurno(fecha, horarioDia)
    const { data: au } = await supabase.auth.getUser()
    const fila = {
      fecha, entrada: entradaISO, salida: salidaISO, nota: d.nota.trim(),
      estado: salidaISO ? 'ok' : (d.estado === 'sin_salida' ? 'sin_salida' : 'ok'),
      corregido_por: au?.user?.id || null, corregido_en: new Date().toISOString()
    }
    let res
    if (d.id) {
      const cambioFecha = fecha !== d.fechaOriginal
      res = await supabase.from('asistencias').update({ ...fila, ...(cambioFecha ? prog : {}) }).eq('id', d.id)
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
      dias[d] = h ? { on: true, e: String(h.hora_entrada).slice(0, 5), s: String(h.hora_salida).slice(0, 5) } : { on: false, e: '08:00', s: '17:00' }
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
        filas.push({ usuario_id: d.usuario_id, dia_semana: n, hora_entrada: x.e, hora_salida: x.s })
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
    const { error: e } = await supabase.from('asistencia_reglas').upsert({ id: 1, tolerancia_min: t, dias_base: b, descontar_tardanza: !!reglas.descontar_tardanza, descontar_falta: !!reglas.descontar_falta }, { onConflict: 'id' })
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
    return mismo ? `${dias} · ${String(hs[0].hora_entrada).slice(0, 5)}–${String(hs[0].hora_salida).slice(0, 5)}` : `${dias} (horarios distintos)`
  }

  const vistaHoy = () => {
    const filas = activos.map((e) => {
      const rows = asistHoy.filter((a) => a.usuario_id === e.id).sort((a, b) => new Date(a.entrada) - new Date(b.entrada))
      const abiertoTurno = rows.find((a) => !a.salida)
      const ultima = rows.at(-1)
      const h = horariosDe(e.id).find((x) => Number(x.dia_semana) === isodow(hoy))
      const tarde = ultima ? minutosTarde(ultima.entrada, ultima.entrada_programada) : 0
      let estado, tono
      if (abiertoTurno) { estado = 'Dentro'; tono = 'ok' }
      else if (ultima) { estado = 'Salió'; tono = 'neutro' }
      else if (!h) { estado = 'Libre'; tono = 'neutro' }
      else if (partesLima(new Date().toISOString()).hora >= String(h.hora_entrada).slice(0, 5)) { estado = 'Sin marcar'; tono = 'malo' }
      else { estado = 'Aún no empieza'; tono = 'neutro' }
      return { e, ultima, abiertoTurno, h, tarde, estado, tono }
    })
    const cuenta = (s) => filas.filter((f) => f.estado === s).length
    return (
      <>
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Dentro', cuenta('Dentro'), 'text-emerald-700'], ['Sin marcar', cuenta('Sin marcar'), 'text-red-600'], ['Ya salieron', cuenta('Salió'), 'text-zinc-700'], ['Empleados', filas.length, 'text-zinc-700']].map(([t, n, c]) => (
            <div key={t} className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{t}</p>
              <p className={`mt-1 text-2xl font-bold tracking-tight ${c}`}>{n}</p>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr><th className={th}>Empleado</th><th className={th}>Horario de hoy</th><th className={th}>Entrada</th><th className={th}>Salida</th><th className={th}>Tardanza</th><th className={th}>Estado</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filas.map(({ e, ultima, h, tarde, estado, tono, abiertoTurno }) => (
                <tr key={e.id} className="hover:bg-zinc-50">
                  <td className="p-3 font-semibold text-zinc-800">{e.nombre_completo}</td>
                  <td className="p-3 text-zinc-600">{h ? `${String(h.hora_entrada).slice(0, 5)}–${String(h.hora_salida).slice(0, 5)}` : '—'}</td>
                  <td className="p-3 tabular-nums">{ultima ? horaLima(ultima.entrada) : '—'}</td>
                  <td className="p-3 tabular-nums">{ultima?.salida ? horaLima(ultima.salida) : '—'}</td>
                  <td className="p-3">{tarde > reglas.tolerancia_min ? <Pildora tono="aviso">{formatoMin(tarde)}</Pildora> : tarde > 0 ? <span className="text-xs text-zinc-500">{tarde} min (tolerado)</span> : '—'}</td>
                  <td className="p-3">
                    <Pildora tono={tono}>{estado}</Pildora>
                    {abiertoTurno && abiertoTurno.fecha !== hoy && <span className="ml-1"><Pildora tono="aviso">turno de {fechaCorta(abiertoTurno.fecha)} sin cerrar</Pildora></span>}
                  </td>
                </tr>
              ))}
              {!filas.length && <tr><td colSpan="6" className="p-8 text-center text-zinc-400">Aún no hay empleados con asistencia activa. Ve a "Empleados y horarios".</td></tr>}
            </tbody>
          </table>
        </div>
      </>
    )
  }

  const vistaRegistros = () => {
    const lista = asist.filter((a) => !filtroEmp || a.usuario_id === filtroEmp)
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
          <button type="button" onClick={() => abrirRegistro(null)} className={`${btnP} ml-auto`}>+ Registro manual</button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr><th className={th}>Fecha</th><th className={th}>Empleado</th><th className={th}>Entrada</th><th className={th}>Salida</th><th className={th}>Horas</th><th className={th}>Tardanza</th><th className={th}>Detalle</th><th className={th}></th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {lista.map((a) => {
                const t = minutosTarde(a.entrada, a.entrada_programada)
                return (
                  <tr key={a.id} className="hover:bg-zinc-50">
                    <td className="p-3 whitespace-nowrap">{fechaCorta(a.fecha)}</td>
                    <td className="p-3 font-semibold text-zinc-800">{nombre[a.usuario_id] || '—'}</td>
                    <td className="p-3 tabular-nums">{horaLima(a.entrada)}</td>
                    <td className="p-3 tabular-nums">{a.salida ? horaLima(a.salida) : <span className="text-emerald-700">en curso</span>}</td>
                    <td className="p-3 tabular-nums">{a.estado === 'sin_salida' ? '—' : a.salida ? formatoMin(minutosTrabajados(a)) : ''}</td>
                    <td className="p-3">{t > reglas.tolerancia_min ? <Pildora tono="aviso">{formatoMin(t)}</Pildora> : t > 0 ? <span className="text-xs text-zinc-500">{t} min (tolerado)</span> : '—'}</td>
                    <td className="p-3 text-xs text-zinc-500">
                      {a.estado === 'sin_salida' && <Pildora tono="malo">Sin salida: revisar</Pildora>}{' '}
                      {a.origen === 'manual' && <Pildora tono="neutro">Manual</Pildora>}
                      {a.nota && <span className="ml-1">{a.nota}</span>}
                    </td>
                    <td className="p-3 text-right"><button type="button" className={btnMini} onClick={() => abrirRegistro(a)}>Editar</button></td>
                  </tr>
                )
              })}
              {!lista.length && <tr><td colSpan="8" className="p-8 text-center text-zinc-400">No hay registros en {mesLargo(mes)}.</td></tr>}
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
      </div>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase tracking-wider text-zinc-500">
            <tr><th className={th}>Empleado</th><th className={th}>Días con horario</th><th className={th}>Asistió</th><th className={th}>Faltas</th><th className={th}>Tardanzas</th><th className={th}>Horas</th><th className={th}>Sueldo</th><th className={`${th} text-right`}>Descuento sugerido</th><th className={th}></th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {resumen.map(({ e, r }) => (
              <Fragment key={e.id}>
                <tr className="hover:bg-zinc-50">
                  <td className="p-3 font-semibold text-zinc-800">{e.nombre_completo}</td>
                  <td className="p-3 tabular-nums">{r.programados}</td>
                  <td className="p-3 tabular-nums">{r.asistidos}</td>
                  <td className="p-3">{r.faltas.length ? <Pildora tono="malo">{r.faltas.length}</Pildora> : '0'}{r.justificadas > 0 && <span className="ml-1 text-xs text-zinc-500">+{r.justificadas} justif.</span>}</td>
                  <td className="p-3">{r.tardanzas.cantidad ? <Pildora tono="aviso">{r.tardanzas.cantidad} · {formatoMin(r.tardanzas.minutosEfectivos)}</Pildora> : '0'}</td>
                  <td className="p-3 tabular-nums">{formatoMin(r.minutosTrabajados)}</td>
                  <td className="p-3 tabular-nums">{sueldos[e.id] ? soles(sueldos[e.id]) : <span className="text-xs text-zinc-400">sin sueldo</span>}</td>
                  <td className="p-3 text-right font-bold tabular-nums text-red-600" title={`Faltas ${soles(r.descuentoFaltas)} + tardanzas ${soles(r.descuentoTardanza)}`}>
                    {r.descuentoTotal > 0 ? '− ' + soles(r.descuentoTotal) : '—'}
                  </td>
                  <td className="p-3 text-right">{(r.faltas.length > 0 || r.sinSalida > 0) && <button type="button" className={btnMini} onClick={() => setAbierto(abierto === e.id ? null : e.id)}>{abierto === e.id ? 'Ocultar' : 'Detalle'}</button>}</td>
                </tr>
                {abierto === e.id && (
                  <tr className="bg-zinc-50">
                    <td colSpan="9" className="p-4">
                      {r.sinSalida > 0 && <p className="mb-2 text-xs text-amber-700"><TriangleAlert className="-mt-0.5 mr-1 inline h-3.5 w-3.5" />{r.sinSalida} marcación(es) sin salida: corrígelas en Registros para que cuenten las horas.</p>}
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
            {!resumen.length && <tr><td colSpan="9" className="p-8 text-center text-zinc-400">Aún no hay empleados con asistencia activa.</td></tr>}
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
          <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase tracking-wider text-zinc-500">
            <tr><th className={th}>Empleado</th><th className={th}>Marcación</th><th className={th}>PIN</th><th className={th}>Horario</th><th className={th}>Control desde</th><th className={th}></th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {emps.map((u) => {
              const c = cfgDe[u.id], hs = resumenHorario(u.id)
              return (
                <tr key={u.id} className="hover:bg-zinc-50">
                  <td className="p-3"><p className="font-semibold text-zinc-800">{u.nombre_completo}</p><p className="text-xs capitalize text-zinc-500">{u.rol}</p></td>
                  <td className="p-3">
                    <button type="button" disabled={guardando} onClick={() => alternarActivo(u)} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition ${c?.activo ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-zinc-200 bg-zinc-100 text-zinc-500'}`}>
                      {c?.activo ? 'Activa' : 'Desactivada'}
                    </button>
                  </td>
                  <td className="p-3">{c?.tiene_pin ? <Pildora tono="ok">Con PIN</Pildora> : <Pildora tono="aviso">Sin PIN</Pildora>}</td>
                  <td className="p-3 text-xs text-zinc-600">{hs || <Pildora tono="aviso">Sin horario</Pildora>}</td>
                  <td className="p-3 text-xs tabular-nums text-zinc-500">{c?.control_desde ? c.control_desde.split('-').reverse().join('/') : '—'}</td>
                  <td className="p-3 text-right whitespace-nowrap">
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
        <h3 className="mb-4 text-sm font-bold text-zinc-800">Reglas de tardanzas, faltas y descuentos</h3>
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
        <button type="button" disabled={guardando} onClick={guardarReglas} className={`${btnP} mt-5`}>Guardar reglas</button>
        <p className="mt-4 text-xs text-zinc-500">Son reglas de tu empresa. Confirma con tu contador o abogado laboral que los descuentos cumplan la normativa antes de aplicarlos.</p>
      </div>
      <div className="rounded-xl border border-zinc-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-800">Feriados y justificaciones · {mesLargo(mes)}</h3>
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
          {!excep.length && <li className="py-6 text-center text-sm text-zinc-400">Sin feriados ni justificaciones en este mes.</li>}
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
        <div className="space-y-2">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <div key={n} className="grid grid-cols-[4.5rem_1fr_1fr] items-center gap-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-zinc-700">
                <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={d.dias[n].on} onChange={(e) => setD('dias', { ...d.dias, [n]: { ...d.dias[n], on: e.target.checked } })} />{DIAS_CORTOS[n]}
              </label>
              <input type="time" className={inp} disabled={!d.dias[n].on} value={d.dias[n].e} onChange={(e) => setD('dias', { ...d.dias, [n]: { ...d.dias[n], e: e.target.value } })} />
              <input type="time" className={inp} disabled={!d.dias[n].on} value={d.dias[n].s} onChange={(e) => setD('dias', { ...d.dias, [n]: { ...d.dias[n], s: e.target.value } })} />
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={btnMini} onClick={() => { const b = d.dias[1]; const nd = {}; for (let n = 1; n <= 7; n++) nd[n] = n <= 5 ? { on: true, e: b.e, s: b.s } : d.dias[n]; setD('dias', nd) }}>Copiar el horario del lunes a lunes–viernes</button>
        </div>
        <Campo label="Controlar asistencia desde" className="mt-4">
          <input type="date" className={inp} value={d.control_desde} onChange={(e) => setD('control_desde', e.target.value)} />
        </Campo>
        <p className="mt-2 text-xs text-zinc-500">Las faltas solo se cuentan desde esa fecha. Los días sin marcar quedan como libres. Un horario puede cruzar la medianoche (ej: 22:00 a 06:00).</p>
        <div className="mt-5 flex justify-end gap-2"><button type="button" className={btnS} onClick={() => setModal(null)}>Cancelar</button><button type="button" disabled={guardando} className={btnP} onClick={guardarHorario}>Guardar horario</button></div>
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50 p-6">
        <div>
          <h2 className="text-xl font-bold text-zinc-800"><Clock className="-mt-0.5 mr-1.5 inline h-4 w-4 text-zinc-500" />Asistencia</h2>
          <p className="mt-1 text-xs text-zinc-500">Entradas y salidas, tardanzas, faltas y descuentos de sueldo.</p>
        </div>
        {onAbrirMarcador && (
          <button type="button" onClick={onAbrirMarcador} className={`${btnP} inline-flex items-center gap-2`}>
            <Monitor className="h-4 w-4" />Abrir marcador
          </button>
        )}
      </div>

      <nav role="tablist" aria-label="Secciones de asistencia" className="flex gap-1 overflow-x-auto border-b border-zinc-200 bg-white px-4 [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
        {TABS.map(([id, t]) => (
          <button key={id} role="tab" aria-selected={tab === id} type="button"
            onClick={(e) => { setTab(id); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }) }}
            className={'-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition ' + (tab === id ? 'border-zinc-900 text-zinc-900' : 'border-transparent text-zinc-500 hover:border-zinc-300 hover:text-zinc-800')}>{t}</button>
        ))}
      </nav>

      <div className="p-6">
        {cargando && <p className="text-zinc-500">Cargando…</p>}
        {!cargando && error && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><TriangleAlert className="-mt-0.5 mr-1 inline h-4 w-4" />{error}</p>
        )}
        {!cargando && !error && (
          <>
            {tab === 'hoy' && vistaHoy()}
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
