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
// Instantes programados de entrada y salida para una fecha según el horario del día
export function programarTurno(fecha, h) {
  if (!h) return { entrada_programada: null, salida_programada: null }
  const cruza = aMin(h.hora_salida) <= aMin(h.hora_entrada)
  return {
    entrada_programada: localAISO(`${fecha}T${String(h.hora_entrada).slice(0, 5)}`),
    salida_programada: localAISO(`${cruza ? sumarDias(fecha, 1) : fecha}T${String(h.hora_salida).slice(0, 5)}`)
  }
}

export const minutosTarde = (entradaISO, programadaISO) =>
  programadaISO ? Math.max(0, Math.floor((new Date(entradaISO) - new Date(programadaISO)) / 60000)) : 0

export const minutosTrabajados = (a) =>
  a.salida && a.estado !== 'sin_salida' ? Math.max(0, Math.round((new Date(a.salida) - new Date(a.entrada)) / 60000)) : 0

export function formatoMin(min) {
  const m = Math.max(0, Math.round(min || 0))
  const h = Math.floor(m / 60), r = m % 60
  return h ? `${h} h ${pad(r)} min` : `${r} min`
}

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100
export const DIAS_CORTOS = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

/**
 * Resumen de asistencia de un empleado en un mes.
 *  - Falta: día con horario ya cerrado (anterior a hoy), sin marcación, sin feriado ni justificación.
 *  - Tardanza: si llega pasada la tolerancia, cuentan todos los minutos de atraso.
 *  - Descuento: falta = 1 día de sueldo (sueldo ÷ días base); tardanza = minutos × valor del minuto.
 */
export function calcularMes({ mes, hoy, usuarioId, control_desde, horarios = [], asistencias = [], excepciones = [], reglas = {}, sueldo = 0 }) {
  const tol = Number(reglas.tolerancia_min ?? 10)
  const dias = diasDelMes(mes)
  const desde = control_desde && control_desde > dias[0] ? control_desde : dias[0]
  const horarioDe = new Map(horarios.map((h) => [Number(h.dia_semana), h]))
  const excDe = (f) => excepciones.filter((e) => e.fecha === f && (!e.usuario_id || e.usuario_id === usuarioId))
  const fechasConEntrada = new Set(asistencias.map((a) => a.fecha))

  let programados = 0, justificadas = 0
  const faltas = []
  for (const f of dias) {
    if (f < desde || f >= hoy) continue
    if (!horarioDe.get(isodow(f))) continue
    const ex = excDe(f)
    if (ex.some((e) => e.tipo === 'feriado')) continue
    programados++
    if (fechasConEntrada.has(f)) continue
    if (ex.some((e) => e.tipo === 'justificada')) { justificadas++; continue }
    faltas.push(f)
  }

  let cantidad = 0, minutosEfectivos = 0, minutosBrutos = 0, trabajados = 0, sinSalida = 0
  for (const a of asistencias) {
    const t = minutosTarde(a.entrada, a.entrada_programada)
    minutosBrutos += t
    if (t > tol) { cantidad++; minutosEfectivos += t }
    trabajados += minutosTrabajados(a)
    if (a.estado === 'sin_salida') sinSalida++
  }

  const base = Number(reglas.dias_base) || 30
  const jornadaMin = horarios.length ? Math.round(horarios.reduce((s, h) => s + duracionHorarioMin(h), 0) / horarios.length) : 480
  const valorDia = sueldo > 0 ? sueldo / base : 0
  const valorMinuto = valorDia / jornadaMin
  const descuentoFaltas = reglas.descontar_falta === false ? 0 : r2(faltas.length * valorDia)
  const descuentoTardanza = reglas.descontar_tardanza === false ? 0 : r2(minutosEfectivos * valorMinuto)
  const descuentoTotal = Math.min(r2(descuentoFaltas + descuentoTardanza), r2(sueldo))

  return {
    mes, programados, asistidos: fechasConEntrada.size, faltas, justificadas,
    tardanzas: { cantidad, minutosEfectivos, minutosBrutos },
    minutosTrabajados: trabajados, sinSalida,
    valorDia: r2(valorDia), valorMinuto: Math.round(valorMinuto * 10000) / 10000,
    descuentoFaltas, descuentoTardanza, descuentoTotal
  }
}
