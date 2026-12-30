// src/asistenciaCalculos.js
// Cálculos de asistencia compartidos (pantalla de Asistencia y Cuentas y pagos).
// Lima es UTC-5 todo el año (sin horario de verano), por eso se usa un desfase fijo.

const OFFSET_MS = -5 * 3600 * 1000
const pad = (n) => String(n).padStart(2, '0')

export function partesLima(iso) {
  const d = new Date(new Date(iso).getTime() + OFFSET_MS)
  return {
    fecha: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    hora: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    segundos: pad(d.getUTCSeconds())
  }
}
export const fechaLima = (iso) => partesLima(iso).fecha
export const horaLima = (iso) => (iso ? partesLima(iso).hora : '')
export const hoyLima = () => fechaLima(new Date().toISOString())

// 'YYYY-MM-DDTHH:MM' (hora de Lima)  <->  instante ISO
export const localAISO = (local) => new Date(`${local}:00-05:00`).toISOString()
export const isoALocal = (iso) => { const p = partesLima(iso); return `${p.fecha}T${p.hora}` }

const partesFecha = (f) => f.split('-').map(Number)
export function sumarDias(fecha, n) {
  const [y, m, d] = partesFecha(fecha)
  const x = new Date(Date.UTC(y, m - 1, d + n))
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`
}
// 1 = lunes … 7 = domingo
export function isodow(fecha) {
  const [y, m, d] = partesFecha(fecha)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return dow === 0 ? 7 : dow
}
// Lunes de la semana que contiene la fecha
export const inicioSemana = (fecha) => sumarDias(fecha, -(isodow(fecha) - 1))
export const diasDeSemana = (lunes) => Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i))
export function diasDelMes(mes) {
  const [y, m] = mes.split('-').map(Number)
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${mes}-${pad(i + 1)}`)
}

const aMin = (hhmm) => Number(String(hhmm).slice(0, 2)) * 60 + Number(String(hhmm).slice(3, 5))
export function duracionHorarioMin(h) {
  let d = aMin(h.hora_salida) - aMin(h.hora_entrada)
  if (d <= 0) d += 1440
  return d
}
// Jornada efectiva: el tiempo entre entrada y salida menos el refrigerio (10:00–19:00 con 60 min = 8 h)
export const jornadaNetaMin = (t) => Math.max(0, duracionHorarioMin(t) - (Number(t.refrigerio_min) || 0))

// Instantes programados de entrada y salida para una fecha según el horario del día
export function programarTurno(fecha, h) {
  if (!h) return { entrada_programada: null, salida_programada: null }
  const cruza = aMin(h.hora_salida) <= aMin(h.hora_entrada)
  return {
    entrada_programada: localAISO(`${fecha}T${String(h.hora_entrada).slice(0, 5)}`),
    salida_programada: localAISO(`${cruza ? sumarDias(fecha, 1) : fecha}T${String(h.hora_salida).slice(0, 5)}`)
  }
}

/**
 * ¿Qué le toca a un empleado cada día? La programación por fecha manda sobre el horario semanal base.
 *   { tipo: 'turno', hora_entrada, hora_salida, nombre, origen }  |  { tipo: 'descanso', origen }
 *   origen: 'programado' (fila de la programación) o 'base' (horario semanal; sin horario ese día = descanso)
 */
export function crearResolvedorTurnos(horarios = [], programacion = []) {
  const base = new Map(horarios.map((h) => [Number(h.dia_semana), h]))
  const prog = new Map(programacion.map((p) => [p.fecha, p]))
  const hhmm = (x) => String(x).slice(0, 5)
  return (fecha) => {
    const p = prog.get(fecha)
    if (p) {
      return p.tipo === 'descanso'
        ? { tipo: 'descanso', origen: 'programado' }
        : { tipo: 'turno', hora_entrada: hhmm(p.hora_entrada), hora_salida: hhmm(p.hora_salida), refrigerio_min: Number(p.refrigerio_min) || 0, nombre: p.turno_nombre || null, origen: 'programado' }
    }
    const h = base.get(isodow(fecha))
    return h
      ? { tipo: 'turno', hora_entrada: hhmm(h.hora_entrada), hora_salida: hhmm(h.hora_salida), refrigerio_min: Number(h.refrigerio_min) || 0, nombre: null, origen: 'base' }
      : { tipo: 'descanso', origen: 'base' }
  }
}
export const turnoDelDia = (fecha, horarios, programacion) => crearResolvedorTurnos(horarios, programacion)(fecha)

export const minutosTarde = (entradaISO, programadaISO) =>
  programadaISO ? Math.max(0, Math.floor((new Date(entradaISO) - new Date(programadaISO)) / 60000)) : 0

/**
 * Tardanza de cada marcación y cuánto se compensó saliendo más tarde EL MISMO DÍA (si la regla está activa).
 * Devuelve un Map: marcación -> { tarde, compensado, pendiente }. Sin límite de minutos.
 */
export function compensarTardanzas(asistencias, reglas = {}) {
  const dias = new Map()
  for (const a of asistencias) {
    const clave = `${a.usuario_id}|${a.fecha}`
    if (!dias.has(clave)) dias.set(clave, [])
    dias.get(clave).push(a)
  }
  const res = new Map()
  for (const marcas of dias.values()) {
    // Minutos que se quedó después de su hora de salida (no cuenta si no marcó la salida)
    let extra = reglas.compensar_tardanza === true
      ? Math.max(0, ...marcas.map((a) => (a.salida && a.salida_programada && a.estado !== 'sin_salida'
        ? Math.floor((new Date(a.salida) - new Date(a.salida_programada)) / 60000) : 0)))
      : 0
    for (const a of [...marcas].sort((x, y) => new Date(x.entrada) - new Date(y.entrada))) {
      const tarde = minutosTarde(a.entrada, a.entrada_programada)
      const compensado = Math.min(tarde, extra)
      extra -= compensado
      res.set(a, { tarde, compensado, pendiente: tarde - compensado })
    }
  }
  return res
}

// Minutos que salió antes de la hora programada (no cuenta si el turno se cerró solo o la salida fue autorizada)
export const minutosAntes = (a) =>
  a.salida && a.salida_programada && a.estado !== 'sin_salida' && !a.salida_autorizada
    ? Math.max(0, Math.floor((new Date(a.salida_programada) - new Date(a.salida)) / 60000))
    : 0

// Refrigerio realmente tomado (si marcó inicio y fin); si no marcó, null
export const refrigerioReal = (a) =>
  a.refrigerio_inicio && a.refrigerio_fin
    ? Math.max(0, Math.round((new Date(a.refrigerio_fin) - new Date(a.refrigerio_inicio)) / 60000))
    : null
// Minutos de refrigerio que se restan: el real si lo marcó; si no, el programado
export const minutosRefrigerio = (a) => { const r = refrigerioReal(a); return r !== null ? r : Number(a.refrigerio_programado_min) || 0 }
// Minutos que se pasó del refrigerio programado (solo si marcó inicio y fin)
export const minutosExcesoRefrigerio = (a) => { const r = refrigerioReal(a); return r === null ? 0 : Math.max(0, r - (Number(a.refrigerio_programado_min) || 0)) }

export const minutosTrabajados = (a) =>
  a.salida && a.estado !== 'sin_salida'
    ? Math.max(0, Math.round((new Date(a.salida) - new Date(a.entrada)) / 60000) - minutosRefrigerio(a))
    : 0

export function formatoMin(min) {
  const m = Math.max(0, Math.round(min || 0))
  const h = Math.floor(m / 60), r = m % 60
  return h ? `${h} h ${pad(r)} min` : `${r} min`
}

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100
export const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/**
 * Resumen de asistencia de un empleado en un mes.
 *  - Falta: día con turno ya cerrado (anterior a hoy), sin marcación, sin feriado ni justificación.
 *  - Descanso: si la regla está activa, cada falta descuenta además 1/divisor de un día (la semana debe tener descanso).
 *  - Tardanza, salida anticipada y exceso de refrigerio: pasada la tolerancia cuentan todos los minutos.
 *  - Compensación: si la regla está activa, salir más tarde el mismo día reduce la tardanza.
 *  - Horas trabajadas y valor del minuto usan la jornada NETA (se resta el refrigerio).
 *  - Descuento: falta = 1 día de sueldo (sueldo ÷ días base); minutos × valor del minuto.
 */
export function calcularMes({ mes, hoy, usuarioId, control_desde, horarios = [], programacion = [], asistencias = [], excepciones = [], reglas = {}, sueldo = 0 }) {
  const tol = Number(reglas.tolerancia_min ?? 10)
  const dias = diasDelMes(mes)
  const desde = control_desde && control_desde > dias[0] ? control_desde : dias[0]
  const progUsuario = programacion.filter((p) => !p.usuario_id || p.usuario_id === usuarioId)
  const turnoDe = crearResolvedorTurnos(horarios, progUsuario)
  const excDe = (f) => excepciones.filter((e) => e.fecha === f && (!e.usuario_id || e.usuario_id === usuarioId))
  const fechasConEntrada = new Set(asistencias.map((a) => a.fecha))

  let programados = 0, justificadas = 0
  const faltas = []
  for (const f of dias) {
    if (f < desde || f >= hoy) continue
    if (turnoDe(f).tipo !== 'turno') continue
    const ex = excDe(f)
    if (ex.some((e) => e.tipo === 'feriado')) continue
    programados++
    if (fechasConEntrada.has(f)) continue
    if (ex.some((e) => e.tipo === 'justificada')) { justificadas++; continue }
    faltas.push(f)
  }

  const semanaTieneDescanso = (f) => diasDeSemana(inicioSemana(f)).some((d) => turnoDe(d).tipo === 'descanso')
  const faltasConDescanso = faltas.filter(semanaTieneDescanso).length

  let cantidad = 0, minutosEfectivos = 0, minutosBrutos = 0, trabajados = 0, sinSalida = 0
  let antCantidad = 0, antEfectivos = 0, antBrutos = 0
  let refCantidad = 0, refEfectivos = 0, refBrutos = 0
  const tardanzasDia = compensarTardanzas(asistencias, reglas)
  let compensados = 0
  for (const a of asistencias) {
    const { tarde, compensado, pendiente: t } = tardanzasDia.get(a)
    minutosBrutos += tarde
    compensados += compensado
    if (t > tol) { cantidad++; minutosEfectivos += t }
    const ant = minutosAntes(a)
    antBrutos += ant
    if (ant > tol) { antCantidad++; antEfectivos += ant }
    const exc = minutosExcesoRefrigerio(a)
    refBrutos += exc
    if (exc > tol) { refCantidad++; refEfectivos += exc }
    trabajados += minutosTrabajados(a)
    if (a.estado === 'sin_salida') sinSalida++
  }

  const base = Number(reglas.dias_base) || 30
  const durs = dias.map(turnoDe).filter((t) => t.tipo === 'turno').map(jornadaNetaMin)
  const jornadaMin = durs.length ? Math.round(durs.reduce((x, y) => x + y, 0) / durs.length) : 480
  const valorDia = sueldo > 0 ? sueldo / base : 0
  const valorMinuto = valorDia / jornadaMin
  const divisor = Number(reglas.descanso_divisor) || 30
  const descuentoFaltas = reglas.descontar_falta === false ? 0 : r2(faltas.length * valorDia)
  const descuentoDescanso = reglas.descontar_descanso === true ? r2(faltasConDescanso * valorDia / divisor) : 0
  const descuentoTardanza = reglas.descontar_tardanza === false ? 0 : r2(minutosEfectivos * valorMinuto)
  const descuentoSalidaAnticipada = reglas.descontar_salida_anticipada === true ? r2(antEfectivos * valorMinuto) : 0
  const descuentoExcesoRefrigerio = reglas.descontar_exceso_refrigerio === true ? r2(refEfectivos * valorMinuto) : 0
  const descuentoTotal = Math.min(r2(descuentoFaltas + descuentoDescanso + descuentoTardanza + descuentoSalidaAnticipada + descuentoExcesoRefrigerio), r2(sueldo))

  return {
    mes, programados, asistidos: fechasConEntrada.size, faltas, justificadas, faltasConDescanso,
    tardanzas: { cantidad, minutosEfectivos, minutosBrutos, minutosCompensados: compensados },
    salidasAnticipadas: { cantidad: antCantidad, minutosEfectivos: antEfectivos, minutosBrutos: antBrutos },
    refrigerioExcedido: { cantidad: refCantidad, minutosEfectivos: refEfectivos, minutosBrutos: refBrutos },
    minutosTrabajados: trabajados, sinSalida,
    valorDia: r2(valorDia), valorMinuto: Math.round(valorMinuto * 10000) / 10000,
    descuentoFaltas, descuentoDescanso, descuentoTardanza, descuentoSalidaAnticipada, descuentoExcesoRefrigerio, descuentoTotal
  }
}
