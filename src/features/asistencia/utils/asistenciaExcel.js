// src/utils/asistenciaExcel.js
// Reporte mensual de asistencia en Excel para contabilidad. Requiere: npm install exceljs
import {
  DIAS_CORTOS, compensarTardanzas, crearResolvedorTurnos, diasDelMes, horaLima, isodow, minutosAntes, minutosExcesoRefrigerio,
  minutosTrabajados, refrigerioReal
} from './asistenciaCalculos'

const EMPRESA = 'Valkat Store'
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const SOLES = '"S/ "#,##0.00;-"S/ "#,##0.00'
const HORAS = '0.00'
const fechaTxt = (f) => f.split('-').reverse().join('/')
const aHoras = (min) => Math.round((Number(min || 0) / 60) * 100) / 100
const redondear = (n) => Math.round(Number(n || 0) * 100) / 100
const borde = { style: 'thin', color: { argb: 'FFD4D4D8' } }
const BORDES = { top: borde, left: borde, bottom: borde, right: borde }
const relleno = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })

// Crea una hoja con título, subtítulo, encabezado fijo con filtro y filas
function hojaTabla(wb, nombre, titulo, subtitulo, columnas, filas) {
  const ws = wb.addWorksheet(nombre, {
    views: [{ state: 'frozen', ySplit: 4, xSplit: 1 }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: '4:4', margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } }
  })
  ws.getCell('A1').value = titulo
  ws.getCell('A1').font = { bold: true, size: 14 }
  ws.getCell('A2').value = subtitulo
  ws.getCell('A2').font = { size: 10, color: { argb: 'FF52525B' } }

  const cab = ws.getRow(4)
  columnas.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.ancho
    const celda = cab.getCell(i + 1)
    celda.value = c.titulo
    celda.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    celda.fill = relleno('FF18181B')
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
    celda.border = BORDES
  })
  cab.height = 46

  filas.forEach((f, n) => {
    const row = ws.getRow(5 + n)
    columnas.forEach((c, i) => {
      const celda = row.getCell(i + 1)
      celda.value = f[c.clave] ?? ''
      celda.border = BORDES
      celda.alignment = { vertical: 'top', wrapText: !!c.ajustar }
      if (c.formato) celda.numFmt = c.formato
      if (f._color) celda.fill = relleno(f._color)
    })
  })
  if (filas.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + filas.length, column: columnas.length } }
  return ws
}

// Detalle: una fila por empleado y día (o por marcación, si hubo varias en el día)
function filasDetalle({ mes, hoy, resumen, horarios, programacion, asistencias, excepciones, cfgDe, reglas }) {
  const filas = []
  const tol = Number(reglas.tolerancia_min) || 0
  const tardanzas = compensarTardanzas(asistencias, reglas)
  for (const { e, r } of resumen) {
    const resolver = crearResolvedorTurnos(horarios.filter((h) => h.usuario_id === e.id), programacion.filter((p) => p.usuario_id === e.id))
    const desde = cfgDe[e.id]?.control_desde
    const faltas = new Set(r.faltas)
    for (const fecha of diasDelMes(mes)) {
      const marcas = asistencias.filter((a) => a.usuario_id === e.id && a.fecha === fecha).sort((a, b) => new Date(a.entrada) - new Date(b.entrada))
      if (fecha > hoy && !marcas.length) continue
      const turno = resolver(fecha)
      const hayTurno = turno.tipo === 'turno'
      const feriado = excepciones.find((x) => x.fecha === fecha && x.tipo === 'feriado')
      const justif = excepciones.find((x) => x.fecha === fecha && x.tipo === 'justificada' && x.usuario_id === e.id)
      const base = {
        empleado: e.nombre_completo, fecha: fechaTxt(fecha), dia: DIAS_CORTOS[isodow(fecha)],
        horario: hayTurno ? `${turno.hora_entrada}–${turno.hora_salida}` : 'Descanso'
      }
      const obsDia = [feriado && `Feriado${feriado.nota ? ': ' + feriado.nota : ''}`, justif && `Justificación${justif.nota ? ': ' + justif.nota : ''}`].filter(Boolean)

      if (!marcas.length) {
        let estado, color
        if (desde && fecha < desde) estado = 'Antes del control'
        else if (faltas.has(fecha)) { estado = 'Falta'; color = 'FFFEE2E2' }
        else if (feriado) { estado = 'Feriado'; color = 'FFF4F4F5' }
        else if (justif) { estado = 'Falta justificada'; color = 'FFDCFCE7' }
        else if (!hayTurno) { estado = 'Descanso'; color = 'FFF4F4F5' }
        else estado = fecha >= hoy ? 'Pendiente' : 'Sin marcación'
        filas.push({ ...base, estado, obs: obsDia.join(' | '), _color: color })
        continue
      }

      for (const a of marcas) {
        const { tarde, compensado, pendiente } = tardanzas.get(a)
        const sinSalida = a.estado === 'sin_salida' || (!a.salida && fecha < hoy)
        const antes = minutosAntes(a)
        const exceso = minutosExcesoRefrigerio(a)
        const ref = refrigerioReal(a)
        const obs = [...obsDia]
        if (a.salida_autorizada) obs.push('Salida autorizada')
        if (a.origen === 'manual') obs.push('Registro manual')
        else if (a.corregido_en) obs.push('Corregido por administrador')
        if (a.nota) obs.push(`Motivo: ${a.nota}`)
        if (a.refrigerio_inicio && !a.refrigerio_fin) obs.push('Refrigerio sin cierre')
        filas.push({
          ...base,
          estado: sinSalida ? 'Sin salida (revisar)' : !a.salida ? 'En curso' : feriado ? 'Trabajó en feriado' : !hayTurno ? 'Trabajó en descanso' : 'Asistió',
          entrada: horaLima(a.entrada),
          refIni: a.refrigerio_inicio ? horaLima(a.refrigerio_inicio) : '',
          refFin: a.refrigerio_fin ? horaLima(a.refrigerio_fin) : '',
          salida: a.salida ? horaLima(a.salida) : '',
          refMin: ref === null ? '' : ref,
          horas: a.salida && !sinSalida ? aHoras(minutosTrabajados(a)) : '',
          tarde: tarde > 0 ? tarde : '',
          compensado: compensado > 0 ? compensado : '',
          pendiente: tarde > 0 ? pendiente : '',
          tardeSobre: pendiente > tol ? 'Sí' : pendiente > 0 ? 'No (tolerado)' : tarde > 0 ? 'No (compensada)' : '',
          antes: antes > 0 ? antes : '',
          exceso: exceso > 0 ? exceso : '',
          obs: obs.join(' | '),
          _color: sinSalida ? 'FFFEF3C7' : pendiente > tol ? 'FFFEF9C3' : undefined
        })
      }
    }
  }
  return filas
}

export function construirReporte(ExcelJS, datos) {
  const { mes, hoy, resumen, sueldos, reglas, excepciones, nombre, asistencias } = datos
  const wb = new ExcelJS.Workbook()
  wb.creator = EMPRESA
  wb.created = new Date()

  const periodo = `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
  const ultimo = diasDelMes(mes).at(-1)
  const preliminar = hoy <= ultimo
  const subtitulo = `Periodo: 01/${mes.slice(5, 7)}/${mes.slice(0, 4)} al ${fechaTxt(ultimo)} · Generado el ${fechaTxt(hoy)}` +
    (preliminar ? ' · PRELIMINAR: el mes no ha cerrado (faltas contadas hasta ayer)' : '')
  const detalle = filasDetalle(datos)

  /* ---- Hoja 1: Resumen ---- */
  const contar = (emp, estado) => new Set(detalle.filter((f) => f.empleado === emp && f.estado === estado).map((f) => f.fecha)).size
  const columnas = [
    { titulo: 'Empleado', clave: 'empleado', ancho: 30 },
    { titulo: 'Días programados', clave: 'programados', ancho: 13 },
    { titulo: 'Días asistidos', clave: 'asistidos', ancho: 11 },
    { titulo: 'Faltas', clave: 'faltas', ancho: 9 },
    { titulo: 'Faltas justificadas', clave: 'justificadas', ancho: 13 },
    { titulo: 'Trabajó en feriado (días)', clave: 'feriados', ancho: 14 },
    { titulo: 'Trabajó en descanso (días)', clave: 'descansos', ancho: 14 },
    { titulo: 'Horas trabajadas', clave: 'horas', ancho: 12, formato: HORAS },
    { titulo: 'Tardanzas (veces)', clave: 'tardanzas', ancho: 12 },
    { titulo: 'Tardanza compensada (min)', clave: 'compensadoMin', ancho: 13 },
    { titulo: 'Tardanza a descontar (min)', clave: 'tardanzaMin', ancho: 13 },
    { titulo: 'Salidas anticipadas (veces)', clave: 'salidas', ancho: 14 },
    { titulo: 'Salida anticipada (min)', clave: 'salidasMin', ancho: 13 },
    { titulo: 'Exceso de refrigerio (min)', clave: 'excesoMin', ancho: 13 },
    { titulo: 'Marcaciones sin salida', clave: 'sinSalida', ancho: 13 },
    { titulo: 'Sueldo mensual', clave: 'sueldo', ancho: 15, formato: SOLES },
    { titulo: 'Desc. faltas', clave: 'dFaltas', ancho: 13, formato: SOLES },
    { titulo: 'Desc. descanso', clave: 'dDescanso', ancho: 13, formato: SOLES },
    { titulo: 'Desc. tardanzas', clave: 'dTardanza', ancho: 13, formato: SOLES },
    { titulo: 'Desc. salida anticipada', clave: 'dSalida', ancho: 14, formato: SOLES },
    { titulo: 'Desc. exceso refrigerio', clave: 'dExceso', ancho: 14, formato: SOLES },
    { titulo: 'Descuento total sugerido', clave: 'dTotal', ancho: 15, formato: SOLES },
    { titulo: 'Sueldo menos descuento', clave: 'neto', ancho: 16, formato: SOLES }
  ]
  const filas = resumen.map(({ e, r }) => {
    const sueldo = sueldos[e.id]
    return {
      empleado: e.nombre_completo, programados: r.programados, asistidos: r.asistidos, faltas: r.faltas.length, justificadas: r.justificadas,
      feriados: contar(e.nombre_completo, 'Trabajó en feriado'), descansos: contar(e.nombre_completo, 'Trabajó en descanso'),
      horas: aHoras(r.minutosTrabajados), tardanzas: r.tardanzas.cantidad, compensadoMin: r.tardanzas.minutosCompensados, tardanzaMin: r.tardanzas.minutosEfectivos,
      salidas: r.salidasAnticipadas.cantidad, salidasMin: r.salidasAnticipadas.minutosEfectivos,
      excesoMin: r.refrigerioExcedido.minutosEfectivos, sinSalida: r.sinSalida,
      sueldo: sueldo ? redondear(sueldo) : 'Sin sueldo',
      dFaltas: redondear(r.descuentoFaltas), dDescanso: redondear(r.descuentoDescanso), dTardanza: redondear(r.descuentoTardanza),
      dSalida: redondear(r.descuentoSalidaAnticipada), dExceso: redondear(r.descuentoExcesoRefrigerio), dTotal: redondear(r.descuentoTotal),
      neto: sueldo ? redondear(sueldo - r.descuentoTotal) : ''
    }
  })
  const wsR = hojaTabla(wb, 'Resumen', `${EMPRESA} · Asistencia de ${periodo}`, subtitulo, columnas, filas)

  // Neto como fórmula y fila de totales con SUMA, para que la contadora pueda revisar o ajustar
  const col = (clave) => wsR.getColumn(columnas.findIndex((c) => c.clave === clave) + 1).letter
  filas.forEach((f, i) => {
    const n = 5 + i
    if (f.neto !== '') wsR.getCell(`${col('neto')}${n}`).value = { formula: `${col('sueldo')}${n}-${col('dTotal')}${n}`, result: f.neto }
  })
  if (filas.length) {
    const fin = 4 + filas.length
    const total = wsR.getRow(fin + 1)
    columnas.forEach((c, i) => {
      const celda = total.getCell(i + 1)
      const letra = wsR.getColumn(i + 1).letter
      if (i === 0) celda.value = 'TOTAL'
      else celda.value = { formula: `SUM(${letra}5:${letra}${fin})`, result: redondear(filas.reduce((s, f) => s + (Number(f[c.clave]) || 0), 0)) }
      if (c.formato) celda.numFmt = c.formato
      celda.font = { bold: true }
      celda.border = BORDES
      celda.fill = relleno('FFE4E4E7')
    })
  }

  /* ---- Hoja 2: Detalle diario ---- */
  hojaTabla(wb, 'Detalle diario', `Detalle diario · ${periodo}`, subtitulo, [
    { titulo: 'Empleado', clave: 'empleado', ancho: 30 },
    { titulo: 'Fecha', clave: 'fecha', ancho: 12 },
    { titulo: 'Día', clave: 'dia', ancho: 6 },
    { titulo: 'Horario programado', clave: 'horario', ancho: 14 },
    { titulo: 'Estado', clave: 'estado', ancho: 21 },
    { titulo: 'Entrada', clave: 'entrada', ancho: 9 },
    { titulo: 'Inicio refrig.', clave: 'refIni', ancho: 9 },
    { titulo: 'Fin refrig.', clave: 'refFin', ancho: 9 },
    { titulo: 'Salida', clave: 'salida', ancho: 9 },
    { titulo: 'Refrig. (min)', clave: 'refMin', ancho: 9 },
    { titulo: 'Horas trabajadas', clave: 'horas', ancho: 11, formato: HORAS },
    { titulo: 'Tardanza (min)', clave: 'tarde', ancho: 10 },
    { titulo: 'Compensado (min)', clave: 'compensado', ancho: 12 },
    { titulo: 'Tardanza pendiente (min)', clave: 'pendiente', ancho: 12 },
    { titulo: 'Pasa tolerancia', clave: 'tardeSobre', ancho: 16 },
    { titulo: 'Salió antes (min)', clave: 'antes', ancho: 10 },
    { titulo: 'Exceso refrig. (min)', clave: 'exceso', ancho: 10 },
    { titulo: 'Observaciones', clave: 'obs', ancho: 50, ajustar: true }
  ], detalle)

  /* ---- Hoja 3: Feriados y justificaciones ---- */
  hojaTabla(wb, 'Feriados y justificaciones', `Feriados y justificaciones · ${periodo}`, subtitulo, [
    { titulo: 'Fecha', clave: 'fecha', ancho: 14 },
    { titulo: 'Tipo', clave: 'tipo', ancho: 20 },
    { titulo: 'Empleado', clave: 'empleado', ancho: 30 },
    { titulo: 'Motivo / nombre', clave: 'nota', ancho: 50, ajustar: true }
  ], excepciones.map((x) => ({
    fecha: fechaTxt(x.fecha), tipo: x.tipo === 'feriado' ? 'Feriado' : 'Falta justificada',
    empleado: x.tipo === 'feriado' ? 'Todos' : nombre[x.usuario_id] || '—', nota: x.nota || ''
  })))

  /* ---- Hoja 4: Criterios ---- */
  const si = (v) => (v ? 'Sí' : 'No')
  const incluidos = new Set(resumen.map(({ e }) => e.id))
  const fuera = [...new Set(asistencias.filter((a) => !incluidos.has(a.usuario_id)).map((a) => nombre[a.usuario_id] || '—'))]
  const criterios = [
    ['Tolerancia (minutos)', Number(reglas.tolerancia_min)],
    ['Días base del mes', Number(reglas.dias_base)],
    ['Descuenta faltas', si(reglas.descontar_falta)],
    ['Descuenta tardanzas', si(reglas.descontar_tardanza)],
    ['Descuenta día de descanso por falta', reglas.descontar_descanso ? `Sí (1/${reglas.descanso_divisor} de día)` : 'No'],
    ['Compensa tardanza saliendo más tarde', reglas.compensar_tardanza ? 'Sí (mismo día, sin límite)' : 'No'],
    ['Descuenta salida anticipada', si(reglas.descontar_salida_anticipada)],
    ['Descuenta exceso de refrigerio', si(reglas.descontar_exceso_refrigerio)],
    ['Alcance', 'Los descuentos son sugeridos según las reglas internas. No incluye pago de horas extra, sobretasa por feriado o descanso trabajado, aportes (AFP/ONP, EsSalud) ni impuestos.'],
    ['Sueldo', 'Monto registrado hoy en Cuentas y pagos (no es un histórico del periodo).'],
    ['Empleados con marcaciones no incluidos (asistencia desactivada)', fuera.join(', ') || 'Ninguno']
  ].map(([concepto, valor]) => ({ concepto, valor }))
  hojaTabla(wb, 'Criterios', 'Criterios de cálculo', subtitulo, [
    { titulo: 'Concepto', clave: 'concepto', ancho: 45, ajustar: true },
    { titulo: 'Valor', clave: 'valor', ancho: 80, ajustar: true }
  ], criterios)

  return wb
}

export async function descargarReporteAsistencia(datos) {
  const modulo = await import('exceljs')
  const wb = construirReporte(modulo.default || modulo, datos)
  const buffer = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `asistencia_${datos.mes}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
