// src/Despachos.jsx  (POS de Valkat — administrador y cajeros)
// Pedidos para entrega por motorizado, envío a provincia o recojo.
// Toda escritura pasa por funciones de la base (crear_pedido, actualizar_pedido,
// cambiar_estado_pedido): el precio sale del catálogo y el stock se reserva ahí.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Truck, Plus, X, Paperclip, TriangleAlert, Wallet, Check, Search } from 'lucide-react'

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const numeroPedido = (p) => `P-${String(p.numero ?? 0).padStart(4, '0')}`
const soles = (n) => `S/ ${Number(n || 0).toFixed(2)}`

const ESTADOS = {
  por_preparar: ['Por preparar', 'bg-zinc-100 text-zinc-700'],
  empacado: ['Empacado', 'bg-blue-50 text-blue-700'],
  en_ruta: ['En ruta', 'bg-amber-50 text-amber-700'],
  fallido: ['Entrega fallida', 'bg-red-50 text-red-700'],
  entregado: ['Entregado', 'bg-emerald-50 text-emerald-700'],
  devuelto: ['Devuelto', 'bg-purple-50 text-purple-700'],
  cancelado: ['Cancelado', 'bg-zinc-100 text-zinc-400'],
}
const TIPOS = { motorizado: 'Motorizado', provincia: 'Provincia', recojo: 'Recojo' }
const CANALES = { live: 'Live TikTok', whatsapp: 'WhatsApp', catalogo: 'Catálogo web', tienda: 'Tienda', otro: 'Otro' }
const VISTAS = {
  activos: ['por_preparar', 'empacado', 'en_ruta', 'fallido'],
  entregados: ['entregado'],
  cerrados: ['cancelado', 'devuelto'],
}
const NOMBRE_VISTA = { activos: 'Activos', entregados: 'Entregados', cerrados: 'Cancelados y devueltos' }
const AGENCIAS = ['Olva Courier', 'Shalom', 'Marvisur', 'Cruz del Sur Cargo', 'Otra']
const SELECT_PEDIDO = '*, pedido_items(producto_id, cantidad, precio_unitario), pedido_pagos(id, monto, concepto, medio, recibido_por, operacion, estado, nota, motivo_rechazo, created_at)'
const INBASE = 'rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-400 transition disabled:bg-zinc-50 disabled:text-zinc-500'
const IN = `w-full ${INBASE}`

function Campo({ etiqueta, className = '', children }) {
  return (
    <label className={`block text-xs font-bold text-zinc-600 ${className}`}>
      {etiqueta}
      <div className="mt-1 font-normal">{children}</div>
    </label>
  )
}

/* Guía de la agencia (provincia): se adjunta la foto o el PDF, el sistema lee el N.º de orden y el
   código, y TÚ confirmas antes de guardar. Los archivos van a un bucket PRIVADO (traen nombre y DNI). */
const traducirError = (m) => {
  const t = String(m)
  if (/pedidos_guia_uq/.test(t)) return 'Ese N.º de orden ya está registrado en otro pedido.'
  if (/pedido_pagos_operacion_uq/.test(t)) return 'Esa operación ya está registrada en otro pago.'
  return t
}

const palabrasNombre = (t) => sinTildes(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 3)

// Reduce la foto (máx. 1400 px, JPEG) para subirla y leerla rápido sin perder los dígitos
async function comprimirParaLeer(file, max = 1400) {
  const bmp = await createImageBitmap(file)
  const escala = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * escala)
  canvas.height = Math.round(bmp.height * escala)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, fallo) =>
    canvas.toBlob((b) => (b ? ok(b) : fallo(new Error('No se pudo procesar la imagen'))), 'image/jpeg', 0.85))
}

const aBase64 = (blob) => new Promise((ok, fallo) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1])
  r.onerror = () => fallo(new Error('No se pudo leer el archivo'))
  r.readAsDataURL(blob)
})

function Comprobantes({ supabase, pedido, puedeEditar, onError, onGuardado }) {
  const [archivos, setArchivos] = useState([])
  const [lectura, setLectura] = useState(null) // { blob, nombre, mime, leyendo, guia, codigo, destinatario, remitente, avisos }
  const [guardando, setGuardando] = useState(false)

  const cargar = async () => {
    const { data } = await supabase.from('pedido_archivos').select('id, ruta, nombre, created_at')
      .eq('pedido_id', pedido.id).order('created_at')
    setArchivos(data ?? [])
  }
  useEffect(() => { cargar() }, [pedido.id]) // eslint-disable-line

  const ver = async (a) => {
    const ventana = window.open('', '_blank') // se abre al instante para que no la bloquee el navegador
    const { data, error } = await supabase.storage.from('comprobantes').createSignedUrl(a.ruta, 300)
    if (error || !data) { ventana?.close(); return onError('No se pudo abrir el archivo: ' + (error?.message ?? '')) }
    if (ventana) ventana.location = data.signedUrl
  }

  const elegir = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const esPdf = f.type === 'application/pdf'
    const esImagen = /^image\/(jpeg|png)$/.test(f.type)
    if (!esPdf && !esImagen) return onError('Adjunta un PDF o una imagen JPG o PNG.')
    if (esPdf && f.size > 3 * 1024 * 1024) return onError('El PDF supera los 3 MB.')
    if (esImagen && f.size > 15 * 1024 * 1024) return onError('La imagen es demasiado grande.')

    setLectura({ leyendo: true, nombre: f.name })
    try {
      const blob = esImagen ? await comprimirParaLeer(f) : f
      const mime = esImagen ? 'image/jpeg' : 'application/pdf'
      const base = f.name.replace(/\.[^.]+$/, '') || 'guia'
      const nombre = `${base}${esPdf ? '.pdf' : '.jpg'}`

      let leido = null
      let aviso = null
      const { data, error } = await supabase.functions.invoke('leer-guia', {
        body: { tipo: esPdf ? 'pdf' : 'imagen', mime, datos: await aBase64(blob) },
      })
      if (error) {
        aviso = 'No se pudo leer la guía automáticamente. Escribe los datos a mano.'
        try { const j = await error.context.json(); if (j?.error) aviso = j.error } catch { /* sin detalle */ }
      } else if (data?.error) aviso = data.error
      else leido = data

      setLectura({
        leyendo: false, blob, nombre, mime,
        guia: leido?.numero_orden ?? '', codigo: leido?.codigo_orden ?? '',
        destinatario: leido?.destinatario ?? '', remitente: leido?.remitente ?? '',
        avisos: [...(leido?.avisos ?? []), ...(aviso ? [aviso] : [])],
      })
    } catch (err) {
      setLectura(null)
      onError('No se pudo procesar el archivo: ' + (err.message || err))
    }
  }

  const guardar = async () => {
    setGuardando(true)
    const ruta = `pedidos/${pedido.id}/${Date.now()}-${lectura.nombre.replace(/[^a-zA-Z0-9._-]/g, '_')}`
    const { error } = await supabase.storage.from('comprobantes').upload(ruta, lectura.blob, { contentType: lectura.mime })
    if (error) { setGuardando(false); return onError('No se pudo subir el archivo: ' + error.message) }

    const conDatos = lectura.guia.trim() || lectura.codigo.trim()
    const { error: e2 } = conDatos
      ? await supabase.rpc('registrar_orden_agencia', {
          p_pedido: pedido.id, p_guia: lectura.guia, p_codigo: lectura.codigo,
          p_ruta: ruta, p_nombre: lectura.nombre, p_origen: 'el POS',
        })
      : await supabase.rpc('adjuntar_comprobante', { p_pedido: pedido.id, p_ruta: ruta, p_nombre: lectura.nombre })
    setGuardando(false)
    if (e2) return onError(traducirError(e2.message))

    const guardado = { guia: lectura.guia.trim(), codigo: lectura.codigo.trim() }
    setLectura(null)
    await cargar()
    onGuardado?.(guardado)
  }

  // ¿El destinatario de la guía se parece al del pedido?
  const nombrePedido = new Set([...palabrasNombre(pedido.destinatario), ...palabrasNombre(pedido.cliente_nombre)])
  const noCoincide = lectura && !lectura.leyendo && lectura.destinatario
    && !palabrasNombre(lectura.destinatario).some((w) => nombrePedido.has(w))
  const reemplaza = lectura && !lectura.leyendo && pedido.guia && lectura.guia.trim() && lectura.guia.trim() !== pedido.guia

  return (
    <div className="rounded-xl border border-dashed border-zinc-300 p-3">
      <p className="mb-1 text-xs font-bold text-zinc-600">Guía de la agencia</p>

      {archivos.length === 0 && !lectura && <p className="text-xs text-zinc-400">Todavía no hay guía adjunta.</p>}
      <ul className="space-y-1">
        {archivos.map((a) => (
          <li key={a.id} className="flex items-center gap-2 text-sm">
            <Paperclip className="w-4 h-4" />
            <button type="button" onClick={() => ver(a)} className="truncate text-blue-600 hover:underline">{a.nombre}</button>
            <span className="text-xs text-zinc-400">{new Date(a.created_at).toLocaleDateString()}</span>
          </li>
        ))}
      </ul>

      {lectura?.leyendo && <p className="mt-2 text-sm text-zinc-600">Leyendo la guía…</p>}

      {lectura && !lectura.leyendo && (
        <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm font-bold text-zinc-800">Revisa lo que se leyó de la guía</p>
          {lectura.avisos.map((a, i) => <p key={i} className="text-xs text-amber-800"><TriangleAlert className="w-3.5 h-3.5 inline -mt-0.5 mr-1" />{a}</p>)}
          {noCoincide && (
            <p className="text-xs font-bold text-red-700">
              <TriangleAlert className="w-3.5 h-3.5 inline -mt-0.5 mr-1" />El destinatario de la guía ({lectura.destinatario}) no se parece al del pedido. Verifica que sea la guía correcta.
            </p>
          )}
          {reemplaza && (
            <p className="text-xs font-bold text-red-700"><TriangleAlert className="w-3.5 h-3.5 inline -mt-0.5 mr-1" />Este pedido ya tiene la orden {pedido.guia}; al guardar se reemplazará.</p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="block text-xs font-bold text-zinc-600">N.º de orden
              <input className={`${IN} mt-1 font-normal`} value={lectura.guia} inputMode="numeric"
                onChange={(e) => setLectura({ ...lectura, guia: e.target.value })} />
            </label>
            <label className="block text-xs font-bold text-zinc-600">Código de orden
              <input className={`${IN} mt-1 font-normal`} value={lectura.codigo}
                onChange={(e) => setLectura({ ...lectura, codigo: e.target.value })} />
            </label>
          </div>
          {(lectura.destinatario || lectura.remitente) && (
            <p className="text-xs text-zinc-500">
              En la guía: {lectura.remitente ? `de ${lectura.remitente}` : ''}{lectura.remitente && lectura.destinatario ? ' · ' : ''}{lectura.destinatario ? `para ${lectura.destinatario}` : ''}
            </p>
          )}
          <p className="text-[11px] text-zinc-500">La IA puede confundir dígitos (por ejemplo 6 y 8): compara con la guía antes de guardar.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setLectura(null)} className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-700">Cancelar</button>
            <button type="button" disabled={guardando} onClick={guardar}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
              {lectura.guia.trim() || lectura.codigo.trim() ? 'Guardar en el pedido' : 'Adjuntar sin datos'}
            </button>
          </div>
        </div>
      )}

      {puedeEditar && !lectura && (
        <label className="mt-2 inline-block cursor-pointer rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800">
          Adjuntar guía (foto o PDF)
          <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={elegir} className="hidden" />
        </label>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------------- */
/*  Pagos: adelanto, saldo y cobro por motorizado                           */
/* ---------------------------------------------------------------------- */
const MEDIOS = { yape: 'Yape', plin: 'Plin', transferencia: 'Transferencia', efectivo: 'Efectivo', otro: 'Otro' }
const CONCEPTOS = { adelanto: 'Adelanto', saldo: 'Saldo', total: 'Pago total', envio: 'Envío (carrera)', otro: 'Otro' }
const ESTADO_PAGO = {
  por_confirmar: ['Por confirmar', 'bg-amber-50 text-amber-700'],
  confirmado: ['Confirmado', 'bg-emerald-50 text-emerald-700'],
  rechazado: ['Rechazado', 'bg-red-50 text-red-700'],
}

// saldo = total − pagos confirmados.  porCobrar = lo que ni siquiera está registrado todavía
const resumenPagos = (p) => {
  const pagos = p.pedido_pagos ?? []
  const suma = (f) => pagos.filter(f).reduce((a, x) => a + Number(x.monto), 0)
  const confirmado = suma((x) => x.estado === 'confirmado')
  const porConfirmar = suma((x) => x.estado === 'por_confirmar')
  const total = Number(p.total) || 0
  return {
    confirmado, porConfirmar, total,
    saldo: Math.max(total - confirmado, 0),
    porCobrar: Math.max(total - confirmado - porConfirmar, 0),
  }
}

function PagosPedido({ supabase, p, esAdmin, onError, onCambio }) {
  const r = resumenPagos(p)
  const cerrado = ['cancelado', 'devuelto'].includes(p.estado)
  const pagos = [...(p.pedido_pagos ?? [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
  const [abierto, setAbierto] = useState(false)
  const [f, setF] = useState({})
  const [ocupado, setOcupado] = useState(false)
  const set = (campo) => (e) => setF({ ...f, [campo]: e.target.value })

  const abrir = () => {
    setF({
      monto: r.porCobrar > 0.009 ? r.porCobrar.toFixed(2) : '',
      concepto: r.confirmado + r.porConfirmar > 0 ? 'saldo' : 'adelanto',
      medio: 'yape', recibido_por: 'empresa', operacion: '', nota: '',
    })
    setAbierto(true)
  }

  const llamar = async (rpc, args) => {
    setOcupado(true)
    const { error } = await supabase.rpc(rpc, args)
    setOcupado(false)
    if (error) { onError(traducirError(error.message)); return false }
    onCambio?.()
    return true
  }

  const registrar = async (e) => {
    e.preventDefault()
    const ok = await llamar('registrar_pago', {
      p_pedido: p.id, p_monto: parseFloat(f.monto), p_concepto: f.concepto, p_medio: f.medio,
      p_recibido_por: f.recibido_por, p_operacion: f.operacion.trim() || null, p_nota: f.nota.trim() || null,
    })
    if (ok) setAbierto(false)
  }
  const rechazar = (pago) => {
    const motivo = window.prompt('Motivo del rechazo:')
    if (!motivo || !motivo.trim()) return
    llamar('rechazar_pago', { p_pago: pago.id, p_motivo: motivo.trim() })
  }

  return (
    <div className="rounded-xl border border-zinc-200 p-3">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-zinc-600">Pagos</p>
        <p className="text-xs text-zinc-600">
          Total {soles(r.total)} · Confirmado {soles(r.confirmado)}
          {r.porConfirmar > 0 ? ` · Por confirmar ${soles(r.porConfirmar)}` : ''} ·{' '}
          <b className={r.saldo > 0.009 ? 'text-red-700' : 'text-emerald-700'}>Saldo {soles(r.saldo)}</b>
        </p>
      </div>

      {pagos.length === 0 && <p className="text-xs text-zinc-400">Sin pagos registrados.</p>}
      <ul className="divide-y divide-zinc-100 text-sm">
        {pagos.map((x) => {
          const [etiqueta, color] = ESTADO_PAGO[x.estado]
          return (
            <li key={x.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="flex-1 text-zinc-800">
                {CONCEPTOS[x.concepto]} · <b>{soles(x.monto)}</b> · {MEDIOS[x.medio]}{x.operacion ? ` #${x.operacion}` : ''}
                {x.recibido_por === 'motorizado' ? ' · cobró el motorizado' : ''}
                <span className="ml-2 text-xs text-zinc-400">{new Date(x.created_at).toLocaleDateString()}</span>
                {x.nota ? <span className="ml-2 text-xs text-zinc-500">({x.nota})</span> : null}
                {x.estado === 'rechazado' && x.motivo_rechazo ? <span className="ml-2 text-xs text-red-600">{x.motivo_rechazo}</span> : null}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${color}`}>{etiqueta}</span>
              {esAdmin && x.estado === 'por_confirmar' && (
                <>
                  <button type="button" disabled={ocupado} onClick={() => llamar('confirmar_pagos', { p_pagos: [x.id] })}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
                    {x.recibido_por === 'motorizado' ? 'Confirmar rendición' : 'Confirmar pago'}
                  </button>
                  <button type="button" disabled={ocupado} onClick={() => rechazar(x)} className="text-xs font-bold text-red-600 hover:underline">Rechazar</button>
                </>
              )}
            </li>
          )
        })}
      </ul>

      {!cerrado && !abierto && (
        <button type="button" onClick={abrir} className="mt-2 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-zinc-800">
          + Registrar pago
        </button>
      )}

      {abierto && (
        <form onSubmit={registrar} className="mt-3 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Campo etiqueta="Monto (S/)"><input type="number" min="0.01" step="0.01" required className={IN} value={f.monto} onChange={set('monto')} /></Campo>
            <Campo etiqueta="Concepto">
              <select className={IN} value={f.concepto} onChange={set('concepto')}>
                {Object.entries(CONCEPTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Campo>
            <Campo etiqueta="Medio">
              <select className={IN} value={f.medio} onChange={set('medio')}>
                {Object.entries(MEDIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Campo>
            {p.tipo_entrega === 'motorizado' ? (
              <Campo etiqueta="Lo recibió">
                <select className={IN} value={f.recibido_por} onChange={set('recibido_por')}>
                  <option value="empresa">La empresa</option>
                  <option value="motorizado">El motorizado</option>
                </select>
              </Campo>
            ) : <div />}
            <Campo etiqueta="N.º de operación" className="col-span-2">
              <input className={IN} value={f.operacion} onChange={set('operacion')} placeholder="Yape, transferencia…" />
            </Campo>
            <Campo etiqueta="Nota" className="col-span-2"><input className={IN} value={f.nota} onChange={set('nota')} /></Campo>
          </div>
          <p className="text-[11px] text-zinc-500">
            {esAdmin ? 'Un pago a la empresa registrado por ti queda confirmado.' : 'El pago queda por confirmar hasta que un administrador lo verifique.'}
            {' '}Si lo cobró el motorizado, queda por rendir hasta que entregue el dinero.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAbierto(false)} className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-bold text-zinc-700 hover:bg-zinc-100">Cancelar</button>
            <button disabled={ocupado} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Guardar pago</button>
          </div>
        </form>
      )}
    </div>
  )
}

// Panel del administrador: todo lo pendiente de confirmar, en un solo lugar
function PagosPendientes({ supabase, version, onError, onCambio }) {
  const [pagos, setPagos] = useState([])
  const [marcados, setMarcados] = useState({})
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    supabase.from('pedido_pagos')
      .select('id, monto, concepto, medio, recibido_por, operacion, created_at, pedidos(numero, cliente_nombre, motorizado)')
      .eq('estado', 'por_confirmar').order('created_at')
      .then(({ data }) => { setPagos(data ?? []); setMarcados({}) })
  }, [version]) // eslint-disable-line

  if (!pagos.length) return null

  const llamar = async (rpc, args) => {
    setOcupado(true)
    const { error } = await supabase.rpc(rpc, args)
    setOcupado(false)
    if (error) return onError(traducirError(error.message))
    onCambio?.()
  }
  const rechazar = (x) => {
    const motivo = window.prompt('Motivo del rechazo:')
    if (!motivo || !motivo.trim()) return
    llamar('rechazar_pago', { p_pago: x.id, p_motivo: motivo.trim() })
  }

  const aEmpresa = pagos.filter((x) => x.recibido_por === 'empresa')
  const porMotorizado = {}
  pagos.filter((x) => x.recibido_por === 'motorizado').forEach((x) => {
    const k = x.pedidos?.motorizado || 'Sin nombre'
    if (!porMotorizado[k]) porMotorizado[k] = []
    porMotorizado[k].push(x)
  })
  const totalPendiente = pagos.reduce((a, x) => a + Number(x.monto), 0)
  const linea = (x) => `P-${String(x.pedidos?.numero ?? 0).padStart(4, '0')} · ${x.pedidos?.cliente_nombre ?? ''} · ${CONCEPTOS[x.concepto]} ${soles(x.monto)} · ${MEDIOS[x.medio]}${x.operacion ? ` #${x.operacion}` : ''}`

  return (
    <details open className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <summary className="cursor-pointer text-sm font-bold text-amber-900">
        <Wallet className="w-4 h-4 inline -mt-0.5 mr-1.5" />Pagos por confirmar ({pagos.length}) · {soles(totalPendiente)}
      </summary>

      {aEmpresa.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-bold text-zinc-600">Por verificar (pagos a la empresa)</p>
          <ul className="space-y-1">
            {aEmpresa.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1 text-zinc-800">{linea(x)}</span>
                <button type="button" disabled={ocupado} onClick={() => llamar('confirmar_pagos', { p_pagos: [x.id] })}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60">Confirmar</button>
                <button type="button" disabled={ocupado} onClick={() => rechazar(x)} className="text-xs font-bold text-red-600 hover:underline">Rechazar</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {Object.entries(porMotorizado).map(([nombre, lista]) => {
        const elegidos = lista.filter((x) => marcados[x.id])
        const sumaElegidos = elegidos.reduce((a, x) => a + Number(x.monto), 0)
        const sumaTodos = lista.reduce((a, x) => a + Number(x.monto), 0)
        return (
          <div key={nombre} className="mt-3 rounded-lg border border-amber-200 bg-white p-2">
            <p className="mb-1 text-xs font-bold text-zinc-700">Por rendir — motorizado {nombre}: {soles(sumaTodos)} ({lista.length})</p>
            <ul className="space-y-0.5">
              {lista.map((x) => (
                <li key={x.id}>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-800">
                    <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={!!marcados[x.id]}
                      onChange={(e) => setMarcados({ ...marcados, [x.id]: e.target.checked })} />
                    {linea(x)}
                  </label>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="text-xs font-bold text-blue-600 hover:underline"
                onClick={() => setMarcados({ ...marcados, ...Object.fromEntries(lista.map((x) => [x.id, true])) })}>Marcar todos</button>
              <button type="button" disabled={ocupado || !elegidos.length}
                onClick={() => llamar('confirmar_pagos', { p_pagos: elegidos.map((x) => x.id) })}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">
                Confirmar rendición {elegidos.length ? `(${soles(sumaElegidos)})` : ''}
              </button>
            </div>
          </div>
        )
      })}
    </details>
  )
}

const resumenDestino = (p, nombreLocal) => {
  if (p.tipo_entrega === 'motorizado') return [p.distrito, p.direccion].filter(Boolean).join(' · ') || 'Sin dirección'
  if (p.tipo_entrega === 'provincia') return [p.agencia, p.ciudad_destino, p.guia ? `Orden ${p.guia}` : null].filter(Boolean).join(' · ')
  return `Recojo en ${nombreLocal[p.local_origen_id] ?? 'local'}`
}

// Acción principal según el estado actual
const siguiente = (p) => {
  if (p.estado === 'por_preparar') return ['empacado', 'Marcar empacado']
  if (p.estado === 'empacado') {
    if (p.tipo_entrega === 'recojo') return ['entregado', 'Entregado al cliente']
    return ['en_ruta', p.tipo_entrega === 'provincia' ? 'Marcar despachado' : 'Salió con el motorizado']
  }
  if (p.estado === 'en_ruta') return ['entregado', 'Marcar entregado']
  if (p.estado === 'fallido') return ['en_ruta', 'Reintentar envío']
  return null
}

const camposEditables = (p) => ({
  cliente_nombre: p.cliente_nombre ?? '', cliente_telefono: p.cliente_telefono ?? '',
  destinatario: p.destinatario ?? '', destinatario_doc: p.destinatario_doc ?? '',
  direccion: p.direccion ?? '', distrito: p.distrito ?? '', referencia: p.referencia ?? '',
  agencia: p.agencia ?? '', ciudad_destino: p.ciudad_destino ?? '', guia: p.guia ?? '', codigo_agencia: p.codigo_agencia ?? '', clave_recojo: p.clave_recojo ?? '',
  motorizado: p.motorizado ?? '', costo_envio: p.costo_envio ?? 0, envio_pagado_por: p.envio_pagado_por ?? 'cliente',
  descuento: p.descuento ?? 0, nota: p.nota ?? '',
})

/* ---------------------------------------------------------------------- */
/*  Tarjeta de pedido (resumen + detalle editable)                          */
/* ---------------------------------------------------------------------- */
function PedidoCard({ p, supabase, nombreProducto, nombreLocal, motorizados, esAdmin, userId, ocupado, onEstado, onGuardar, onImprimir, onError, onRefrescar }) {
  const [abierto, setAbierto] = useState(false)
  const [historial, setHistorial] = useState([])
  const [edit, setEdit] = useState(() => camposEditables(p))
  const [etiqueta, color] = ESTADOS[p.estado] ?? [p.estado, 'bg-zinc-100 text-zinc-600']
  const items = p.pedido_items ?? []
  const unidades = items.reduce((a, i) => a + i.cantidad, 0)
  const cerrado = ['entregado', 'cancelado', 'devuelto'].includes(p.estado)
  const puedeEditar = !cerrado || esAdmin
  const sig = siguiente(p)

  useEffect(() => {
    if (!abierto) return
    supabase.from('pedido_historial').select('estado_nuevo, nota, created_at')
      .eq('pedido_id', p.id).order('created_at')
      .then(({ data }) => setHistorial(data ?? []))
  }, [abierto, p.estado]) // eslint-disable-line

  const puedeCancelar = esAdmin || (p.estado === 'por_preparar' && p.creado_por === userId)
  const secundarias = []
  if (p.estado === 'empacado') secundarias.push(['por_preparar', 'Volver a por preparar'])
  if (p.estado === 'en_ruta') secundarias.push(['fallido', 'No se pudo entregar'])
  if (puedeCancelar && ['por_preparar', 'empacado', 'fallido'].includes(p.estado)) secundarias.push(['cancelado', 'Cancelar pedido'])
  if (esAdmin && ['en_ruta', 'fallido'].includes(p.estado)) secundarias.push(['devuelto', 'Registrar devolución'])

  const set = (campo) => (e) => setEdit({ ...edit, [campo]: e.target.value })

  return (
    <li className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => setAbierto(!abierto)} className="min-w-0 flex-1 text-left">
          <b className="text-zinc-900">{numeroPedido(p)}</b>
          <span className="ml-2 text-zinc-800">{p.cliente_nombre}</span>
          <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-bold text-zinc-600">{TIPOS[p.tipo_entrega]}</span>
          <span className="mt-0.5 block truncate text-xs text-zinc-500">
            {resumenDestino(p, nombreLocal)} · {items.length} prod. · {unidades} u. · {soles(p.total)} · sale de {nombreLocal[p.local_origen_id] ?? '—'}
          </span>
        </button>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${color}`}>{etiqueta}</span>
        {p.estado_agencia && (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-800" title="Estado que reporta la agencia">
            Agencia: {p.estado_agencia}
          </span>
        )}
        {(() => {
          const r = resumenPagos(p)
          if (r.total <= 0 || p.estado === 'cancelado' || p.estado === 'devuelto') return null
          if (r.saldo < 0.01) return <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700"><Check className="w-3 h-3 inline -mt-0.5 mr-0.5" />Pagado</span>
          if (r.porCobrar < 0.01) return <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700" title="Hay pagos registrados que falta confirmar">Por confirmar {soles(r.porConfirmar)}</span>
          return <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-bold text-rose-700">Saldo {soles(r.saldo)}</span>
        })()}
        {sig && (
          <button type="button" disabled={ocupado} onClick={() => onEstado(p, sig[0])}
            className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
            {sig[1]}
          </button>
        )}
      </div>

      {abierto && (
        <div className="mt-3 space-y-3 border-t pt-3">
          <ul className="divide-y divide-zinc-100 text-sm">
            {items.map((i) => (
              <li key={i.producto_id} className="flex justify-between py-1">
                <span className="text-zinc-800">{i.cantidad} × {nombreProducto[i.producto_id] ?? 'Producto'}</span>
                <span className="text-zinc-500">{soles(i.cantidad * i.precio_unitario)}</span>
              </li>
            ))}
            <li className="flex justify-between py-1 text-xs text-zinc-500">
              <span>Subtotal {soles(p.subtotal)}{p.descuento > 0 ? ` · descuento ${soles(p.descuento)}` : ''}</span>
              <span>Envío {soles(p.costo_envio)} ({p.envio_pagado_por === 'cliente' ? 'lo paga el cliente' : 'lo paga la empresa'})</span>
            </li>
            <li className="flex justify-between py-1 font-bold"><span>Total</span><span>{soles(p.total)}</span></li>
          </ul>

          <PagosPedido supabase={supabase} p={p} esAdmin={esAdmin} onError={onError} onCambio={onRefrescar} />

          {p.tipo_entrega === 'provincia' && p.estado_agencia && (
            <p className="text-xs text-sky-800">
              Según la agencia: <b>{p.estado_agencia}</b>
              {p.estado_agencia_at ? ` (actualizado el ${new Date(p.estado_agencia_at).toLocaleString()})` : ''}
            </p>
          )}

          {/* Datos editables */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Campo etiqueta="Cliente"><input className={IN} disabled={!puedeEditar} value={edit.cliente_nombre} onChange={set('cliente_nombre')} /></Campo>
            <Campo etiqueta="Teléfono"><input className={IN} disabled={!puedeEditar} value={edit.cliente_telefono} onChange={set('cliente_telefono')} /></Campo>

            {p.tipo_entrega === 'motorizado' && (
              <>
                <Campo etiqueta="Motorizado">
                  <input className={IN} list="lista-motorizados" disabled={!puedeEditar} value={edit.motorizado} onChange={set('motorizado')} />
                  <datalist id="lista-motorizados">{motorizados.map((m) => <option key={m} value={m} />)}</datalist>
                </Campo>
                <Campo etiqueta="Distrito"><input className={IN} disabled={!puedeEditar} value={edit.distrito} onChange={set('distrito')} /></Campo>
                <Campo etiqueta="Dirección" className="sm:col-span-2"><input className={IN} disabled={!puedeEditar} value={edit.direccion} onChange={set('direccion')} /></Campo>
                <Campo etiqueta="Referencia" className="sm:col-span-2"><input className={IN} disabled={!puedeEditar} value={edit.referencia} onChange={set('referencia')} /></Campo>
              </>
            )}

            {p.tipo_entrega === 'provincia' && (
              <>
                <Campo etiqueta="Agencia"><input className={IN} list="lista-agencias" disabled={!puedeEditar} value={edit.agencia} onChange={set('agencia')} />
                  <datalist id="lista-agencias">{AGENCIAS.map((a) => <option key={a} value={a} />)}</datalist></Campo>
                <Campo etiqueta="Ciudad de destino"><input className={IN} disabled={!puedeEditar} value={edit.ciudad_destino} onChange={set('ciudad_destino')} /></Campo>
                <Campo etiqueta="Quien recoge (nombre)"><input className={IN} disabled={!puedeEditar} value={edit.destinatario} onChange={set('destinatario')} /></Campo>
                <Campo etiqueta="DNI de quien recoge"><input className={IN} disabled={!puedeEditar} value={edit.destinatario_doc} onChange={set('destinatario_doc')} /></Campo>
                <Campo etiqueta="N.º de orden"><input className={IN} disabled={!puedeEditar} value={edit.guia} onChange={set('guia')} /></Campo>
                <Campo etiqueta="Código de orden (para rastrear)"><input className={IN} disabled={!puedeEditar} value={edit.codigo_agencia} onChange={set('codigo_agencia')} /></Campo>
                <Campo etiqueta="Clave de retiro (la da la agencia al pagar el saldo)" className="sm:col-span-2"><input className={IN} disabled={!puedeEditar} value={edit.clave_recojo} onChange={set('clave_recojo')} /></Campo>
              </>
            )}

            {p.tipo_entrega !== 'recojo' && (
              <>
                <Campo etiqueta="Costo de envío (S/)"><input type="number" min="0" step="0.10" className={IN} disabled={!puedeEditar} value={edit.costo_envio} onChange={set('costo_envio')} /></Campo>
                <Campo etiqueta="Quién paga el envío">
                  <select className={IN} disabled={!puedeEditar} value={edit.envio_pagado_por} onChange={set('envio_pagado_por')}>
                    <option value="cliente">El cliente</option><option value="empresa">La empresa</option>
                  </select>
                </Campo>
              </>
            )}
            {esAdmin && (
              <Campo etiqueta="Descuento (S/, solo admin)"><input type="number" min="0" step="0.10" className={IN} disabled={!puedeEditar} value={edit.descuento} onChange={set('descuento')} /></Campo>
            )}
            <Campo etiqueta="Nota" className="sm:col-span-2"><input className={IN} disabled={!puedeEditar} value={edit.nota} onChange={set('nota')} /></Campo>
          </div>

          {p.tipo_entrega === 'provincia' && (
            <Comprobantes supabase={supabase} pedido={p} puedeEditar={puedeEditar} onError={onError}
              onGuardado={(c) => {
                // los campos de abajo deben reflejar lo recién guardado (si no, "Guardar cambios" lo pisaría)
                setEdit((e) => ({ ...e, guia: c.guia || e.guia, codigo_agencia: c.codigo || e.codigo_agencia }))
                onRefrescar?.()
              }} />
          )}

          <div className="flex flex-wrap items-center gap-3">
            {puedeEditar && (
              <button type="button" disabled={ocupado} onClick={() => onGuardar(p, edit)}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60">
                Guardar cambios
              </button>
            )}
            <button type="button" onClick={() => onImprimir(p)} className="text-sm font-bold text-blue-600 hover:underline">Imprimir etiqueta</button>
            {secundarias.map(([estado, texto]) => (
              <button key={estado} type="button" disabled={ocupado} onClick={() => onEstado(p, estado)}
                className={`text-sm font-bold hover:underline ${estado === 'cancelado' || estado === 'devuelto' ? 'text-red-600' : 'text-zinc-600'}`}>
                {texto}
              </button>
            ))}
          </div>

          {historial.length > 0 && (
            <ol className="space-y-0.5 text-xs text-zinc-500">
              {historial.map((h, i) => (
                <li key={i}>
                  {new Date(h.created_at).toLocaleString()} — {(ESTADOS[h.estado_nuevo] ?? [h.estado_nuevo])[0]}{h.nota ? ` (${h.nota})` : ''}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  )
}

/* ---------------------------------------------------------------------- */
/*  Formulario de pedido nuevo                                              */
/* ---------------------------------------------------------------------- */
const tipoDoc = (n) => (/^\d{8}$/.test(n) ? 'dni' : /^\d{11}$/.test(n) ? 'ruc' : null)

// Arma el nombre completo (nombres + apellido paterno + materno) sin repetir apellidos,
// sea cual sea la forma en que responda la función de consulta
const nombreCompletoDe = (resp) => {
  const d = { ...(resp.data && typeof resp.data === 'object' ? resp.data : {}), ...resp }
  const completo = d.nombre_completo ?? d.nombreCompleto ?? d.full_name ?? d.razon_social ?? d.razonSocial
  if (completo) return String(completo).replace(/\s+/g, ' ').trim()
  let nombre = String(d.nombres ?? d.nombre ?? '').replace(/\s+/g, ' ').trim()
  for (const ap of [d.apellido_paterno ?? d.apellidoPaterno ?? d.paterno, d.apellido_materno ?? d.apellidoMaterno ?? d.materno]) {
    const a = String(ap ?? '').trim()
    if (a && !nombre.toUpperCase().includes(a.toUpperCase())) nombre = `${nombre} ${a}`.trim()
  }
  return nombre
}

// Igual que el POS: primero busca en clientes registrados (trae nombre y teléfono);
// si no está, consulta RENIEC/SUNAT con la función "consulta-documento" (trae el nombre completo)
async function buscarPorDocumento(supabase, numero) {
  const tipo = tipoDoc(numero)
  if (!tipo) return { origen: 'invalido' }
  const { data: reg } = await supabase.from('clientes').select('id, nombre, telefono, documento')
    .eq('documento', numero).limit(1)
  if (reg?.[0]) return { origen: 'registrado', ...reg[0] }
  try {
    const { data, error } = await supabase.functions.invoke('consulta-documento', { body: { tipo, numero } })
    const nombre = !error && data?.ok ? nombreCompletoDe(data) : ''
    if (nombre) return { origen: 'reniec', nombre }
  } catch { /* se escribe a mano */ }
  return { origen: 'noencontrado' }
}

const claseEstadoDoc = { buscando: 'text-zinc-500', ok: 'text-emerald-700', aviso: 'text-amber-700' }

function FormPedido({ supabase, locales, productos, disponible, esAdmin, motorizados, onCancelar, onCreado, onError }) {
  const [f, setF] = useState({
    cliente_id: null, cliente_doc: '', mismo_receptor: true, cliente_nombre: '', cliente_telefono: '', canal: 'whatsapp', tipo_entrega: 'motorizado',
    local_origen_id: locales[0]?.id ?? '', destinatario: '', destinatario_doc: '', direccion: '', distrito: '',
    referencia: '', motorizado: '', agencia: 'Olva Courier', ciudad_destino: '', guia: '', codigo_agencia: '', costo_envio: '',
    envio_pagado_por: 'cliente', descuento: '', nota: '', lineas: [],
  })
  const [buscaProd, setBuscaProd] = useState('')
  const [sugClientes, setSugClientes] = useState([])
  const [estadoDoc, setEstadoDoc] = useState(null)
  const [estadoDocRecoge, setEstadoDocRecoge] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const set = (campo) => (e) => setF({ ...f, [campo]: e.target.value })

  // Sugerencias de clientes ya registrados
  useEffect(() => {
    const q = f.cliente_nombre.trim().replace(/[,()%*]/g, ' ')
    if (f.cliente_id || q.length < 2 || tipoDoc(f.cliente_doc.trim())) { setSugClientes([]); return }
    const t = setTimeout(async () => {
      const { data } = await supabase.from('clientes').select('id, nombre, telefono, documento')
        .or(`nombre.ilike.%${q}%,telefono.ilike.%${q}%,documento.ilike.%${q}%`).limit(5)
      setSugClientes(data ?? [])
    }, 250)
    return () => clearTimeout(t)
  }, [f.cliente_nombre, f.cliente_id]) // eslint-disable-line

  // Busca por DNI/RUC: se ejecuta sola al completar el documento y también con el botón o Enter
  const reqCliente = useRef(0)
  const buscarCliente = async () => {
    const doc = f.cliente_doc.trim()
    if (!tipoDoc(doc)) { setEstadoDoc({ tipo: 'aviso', texto: 'Escribe un DNI de 8 dígitos o un RUC de 11.' }); return }
    const id = ++reqCliente.current
    setEstadoDoc({ tipo: 'buscando', texto: 'Buscando…' })
    const r = await buscarPorDocumento(supabase, doc)
    if (id !== reqCliente.current) return
    if (r.origen === 'registrado') {
      setF((x) => ({ ...x, cliente_id: r.id, cliente_nombre: r.nombre, cliente_telefono: r.telefono || x.cliente_telefono }))
      setEstadoDoc({ tipo: 'ok', texto: 'Cliente registrado.' })
    } else if (r.origen === 'reniec') {
      setF((x) => ({ ...x, cliente_nombre: r.nombre }))
      setEstadoDoc({ tipo: 'ok', texto: `Datos obtenidos de ${doc.length === 8 ? 'RENIEC' : 'SUNAT'}.` })
    } else {
      setEstadoDoc({ tipo: 'aviso', texto: 'No se encontraron datos. Escribe el nombre a mano.' })
    }
  }
  useEffect(() => {
    if (!tipoDoc(f.cliente_doc.trim())) { reqCliente.current++; setEstadoDoc(null); return }
    const t = setTimeout(buscarCliente, 300)
    return () => clearTimeout(t)
  }, [f.cliente_doc]) // eslint-disable-line

  // Lo mismo para el DNI de quien recoge (solo si NO es el mismo cliente)
  const reqRecoge = useRef(0)
  const buscarRecoge = async () => {
    const doc = f.destinatario_doc.trim()
    if (!/^\d{8}$/.test(doc)) { setEstadoDocRecoge({ tipo: 'aviso', texto: 'Escribe un DNI de 8 dígitos.' }); return }
    const id = ++reqRecoge.current
    setEstadoDocRecoge({ tipo: 'buscando', texto: 'Buscando…' })
    const r = await buscarPorDocumento(supabase, doc)
    if (id !== reqRecoge.current) return
    if (r.origen === 'registrado' || r.origen === 'reniec') {
      setF((x) => ({ ...x, destinatario: r.nombre }))
      setEstadoDocRecoge({ tipo: 'ok', texto: r.origen === 'registrado' ? 'Cliente registrado.' : 'Datos obtenidos de RENIEC.' })
    } else setEstadoDocRecoge({ tipo: 'aviso', texto: 'No se encontraron datos. Escribe el nombre a mano.' })
  }
  useEffect(() => {
    if (f.tipo_entrega !== 'provincia' || f.mismo_receptor || !/^\d{8}$/.test(f.destinatario_doc.trim())) { reqRecoge.current++; setEstadoDocRecoge(null); return }
    const t = setTimeout(buscarRecoge, 300)
    return () => clearTimeout(t)
  }, [f.destinatario_doc, f.mismo_receptor, f.tipo_entrega]) // eslint-disable-line

  const sugProductos = useMemo(() => {
    if (!buscaProd.trim()) return []
    const q = sinTildes(buscaProd).split(/\s+/).filter(Boolean)
    const usados = new Set(f.lineas.map((l) => l.producto_id))
    return productos
      .filter((p) => !usados.has(p.id) && disponible(p.id, f.local_origen_id) > 0
        && q.every((w) => sinTildes(`${p.nombre} ${p.marca ?? ''}`).includes(w)))
      .slice(0, 8)
  }, [buscaProd, productos, f.lineas, f.local_origen_id]) // eslint-disable-line

  const porId = useMemo(() => Object.fromEntries(productos.map((p) => [p.id, p])), [productos])
  const subtotal = f.lineas.reduce((a, l) => a + (porId[l.producto_id]?.precio ?? 0) * (parseInt(l.cantidad, 10) || 0), 0)
  const desc = esAdmin ? Number(f.descuento) || 0 : 0
  const envio = f.envio_pagado_por === 'cliente' && f.tipo_entrega !== 'recojo' ? Number(f.costo_envio) || 0 : 0
  const total = Math.max(subtotal - desc, 0) + envio

  const crear = async (e) => {
    e.preventDefault()
    if (!f.lineas.length) return onError('Agrega al menos un producto al pedido.')
    setOcupado(true)
    const { lineas, cliente_doc, mismo_receptor, ...datos } = f
    if (datos.tipo_entrega === 'recojo') datos.costo_envio = 0
    const doc = cliente_doc.trim()
    if (datos.tipo_entrega === 'provincia' && mismo_receptor) {
      datos.destinatario = datos.cliente_nombre.trim()
      datos.destinatario_doc = /^\d{8}$/.test(doc) ? doc : ''
    }
    // Cliente nuevo con DNI/RUC: se registra para que la próxima vez salga completo (como en el POS)
    if (!datos.cliente_id && tipoDoc(doc) && datos.cliente_nombre.trim()) {
      const { data: nuevo } = await supabase.from('clientes')
        .insert([{ nombre: datos.cliente_nombre.trim(), documento: doc, telefono: datos.cliente_telefono?.trim() || null }])
        .select('id').single()
      if (nuevo?.id) datos.cliente_id = nuevo.id
    }
    const { data: pedidoId, error } = await supabase.rpc('crear_pedido', {
      p_datos: datos,
      p_items: lineas.map((l) => ({ producto_id: l.producto_id, cantidad: parseInt(l.cantidad, 10) })),
    })
    if (error) { setOcupado(false); return onError(error.message) }

    // N.º de orden y código de recojo se guardan justo después de crear el pedido
    if (datos.tipo_entrega === 'provincia' && (datos.guia.trim() || datos.codigo_agencia.trim())) {
      const { error: errExtra } = await supabase.rpc('actualizar_pedido', {
        p_pedido: pedidoId, p_datos: { guia: datos.guia, codigo_agencia: datos.codigo_agencia },
      })
      if (errExtra) onError('El pedido se creó, pero no se guardó el N.º de orden o el código de orden: ' + errExtra.message)
    }
    setOcupado(false)
    onCreado()
  }

  return (
    <form onSubmit={crear} className="mb-4 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <p className="text-sm font-bold text-zinc-800">Nuevo pedido</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="DNI o RUC">
          <div className="flex gap-2">
            <input className={`${INBASE} min-w-0 flex-1`} inputMode="numeric" maxLength={11} placeholder="DNI (8) o RUC (11)" value={f.cliente_doc}
              onChange={(e) => setF({ ...f, cliente_doc: e.target.value.replace(/\D/g, ''), cliente_id: null })}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscarCliente() } }} />
            <button type="button" onClick={buscarCliente} disabled={estadoDoc?.tipo === 'buscando'} aria-label="Buscar por DNI o RUC"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60">
              <Search className="h-4 w-4" /><span className="hidden sm:inline">Buscar</span>
            </button>
          </div>
          {estadoDoc && <p className={`mt-1 text-[11px] ${claseEstadoDoc[estadoDoc.tipo]}`}>{estadoDoc.texto}</p>}
        </Campo>
        <Campo etiqueta="Cliente" className="relative">
          <input required className={IN} value={f.cliente_nombre}
            onChange={(e) => setF({ ...f, cliente_nombre: e.target.value, cliente_id: null })} />
          {sugClientes.length > 0 && (
            <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border bg-white shadow-lg">
              {sugClientes.map((c) => (
                <li key={c.id}>
                  <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm font-normal hover:bg-zinc-50"
                    onClick={() => setF({ ...f, cliente_id: c.id, cliente_doc: c.documento ?? f.cliente_doc, cliente_nombre: c.nombre, cliente_telefono: c.telefono ?? f.cliente_telefono })}>
                    <span>{c.nombre}</span><span className="text-xs text-zinc-400">{c.telefono}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Campo>
        <Campo etiqueta="Teléfono"><input className={IN} inputMode="tel" value={f.cliente_telefono} onChange={set('cliente_telefono')} /></Campo>

        <Campo etiqueta="Canal">
          <select className={IN} value={f.canal} onChange={set('canal')}>
            {Object.entries(CANALES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
        <Campo etiqueta="Sale de" className="sm:col-span-2">
          <select className={IN} value={f.local_origen_id} onChange={(e) => setF({ ...f, local_origen_id: e.target.value, lineas: [] })}>
            {locales.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </Campo>

        <Campo etiqueta="Tipo de entrega" className="sm:col-span-2">
          <div className="flex gap-2">
            {Object.entries(TIPOS).map(([k, v]) => (
              <button key={k} type="button" onClick={() => setF({ ...f, tipo_entrega: k })}
                className={`flex-1 rounded-xl py-2 text-sm font-bold ${f.tipo_entrega === k ? 'bg-emerald-600 text-white' : 'bg-white text-zinc-600 border'}`}>
                {v}
              </button>
            ))}
          </div>
        </Campo>

        {f.tipo_entrega === 'motorizado' && (
          <>
            <Campo etiqueta="Distrito"><input className={IN} value={f.distrito} onChange={set('distrito')} /></Campo>
            <Campo etiqueta="Motorizado (puedes asignarlo después)">
              <input className={IN} list="lista-motorizados-nuevo" value={f.motorizado} onChange={set('motorizado')} />
              <datalist id="lista-motorizados-nuevo">{motorizados.map((m) => <option key={m} value={m} />)}</datalist>
            </Campo>
            <Campo etiqueta="Dirección de entrega" className="sm:col-span-2"><input required className={IN} value={f.direccion} onChange={set('direccion')} /></Campo>
            <Campo etiqueta="Referencia" className="sm:col-span-2"><input className={IN} value={f.referencia} onChange={set('referencia')} /></Campo>
          </>
        )}
        {f.tipo_entrega === 'provincia' && (
          <>
            <Campo etiqueta="Agencia">
              <input required className={IN} list="lista-agencias-nuevo" value={f.agencia} onChange={set('agencia')} />
              <datalist id="lista-agencias-nuevo">{AGENCIAS.map((a) => <option key={a} value={a} />)}</datalist>
            </Campo>
            <Campo etiqueta="Ciudad de destino"><input required className={IN} value={f.ciudad_destino} onChange={set('ciudad_destino')} /></Campo>
            <label className="flex items-center gap-2 text-sm font-normal text-zinc-700 sm:col-span-2">
              <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={f.mismo_receptor}
                onChange={(e) => setF({ ...f, mismo_receptor: e.target.checked })} />
              <span>
                Quien recoge es el mismo cliente
                {f.mismo_receptor && f.cliente_nombre && (
                  <span className="text-xs text-zinc-500"> — {f.cliente_nombre}{/^\d{8}$/.test(f.cliente_doc.trim()) ? ` · DNI ${f.cliente_doc.trim()}` : ' · falta su DNI'}</span>
                )}
              </span>
            </label>
            {!f.mismo_receptor && (
              <>
                <Campo etiqueta="DNI de quien recoge">
                  <div className="flex gap-2">
                    <input className={`${INBASE} min-w-0 flex-1`} inputMode="numeric" maxLength={8} value={f.destinatario_doc}
                      onChange={(e) => setF({ ...f, destinatario_doc: e.target.value.replace(/\D/g, '') })}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscarRecoge() } }} />
                    <button type="button" onClick={buscarRecoge} disabled={estadoDocRecoge?.tipo === 'buscando'} aria-label="Buscar DNI de quien recoge"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60">
                      <Search className="h-4 w-4" /><span className="hidden sm:inline">Buscar</span>
                    </button>
                  </div>
                  {estadoDocRecoge && <p className={`mt-1 text-[11px] ${claseEstadoDoc[estadoDocRecoge.tipo]}`}>{estadoDocRecoge.texto}</p>}
                </Campo>
                <Campo etiqueta="Quien recoge (nombre)"><input className={IN} value={f.destinatario} onChange={set('destinatario')} /></Campo>
              </>
            )}
            <Campo etiqueta="N.º de orden (si ya lo tienes)"><input className={IN} value={f.guia} onChange={set('guia')} /></Campo>
            <Campo etiqueta="Código de orden (si ya lo tienes)"><input className={IN} value={f.codigo_agencia} onChange={set('codigo_agencia')} /></Campo>
          </>
        )}
        {f.tipo_entrega !== 'recojo' && (
          <>
            <Campo etiqueta="Costo de envío (S/)"><input type="number" min="0" step="0.10" className={IN} value={f.costo_envio} onChange={set('costo_envio')} /></Campo>
            <Campo etiqueta="Quién paga el envío">
              <select className={IN} value={f.envio_pagado_por} onChange={set('envio_pagado_por')}>
                <option value="cliente">El cliente</option><option value="empresa">La empresa</option>
              </select>
            </Campo>
          </>
        )}
      </div>

      {/* Productos */}
      <div className="relative">
        <input className={IN} placeholder="Buscar producto para agregar…" value={buscaProd} onChange={(e) => setBuscaProd(e.target.value)} />
        {sugProductos.length > 0 && (
          <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border bg-white shadow-lg">
            {sugProductos.map((p) => (
              <li key={p.id}>
                <button type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-zinc-50"
                  onClick={() => { setF({ ...f, lineas: [...f.lineas, { producto_id: p.id, cantidad: 1 }] }); setBuscaProd('') }}>
                  <span>{p.nombre} <span className="text-xs text-zinc-400">{p.marca}</span></span>
                  <span className="text-xs text-zinc-500">{soles(p.precio)} · disp. {disponible(p.id, f.local_origen_id)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-[11px] text-zinc-500">Solo aparecen productos con stock en el local desde el que sale el pedido. El precio sale del catálogo.</p>
      </div>

      {f.lineas.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr><th className="py-1">Producto</th><th className="py-1 text-right">Precio</th><th className="py-1 text-right">Cantidad</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {f.lineas.map((l) => (
              <tr key={l.producto_id}>
                <td className="py-1 text-zinc-800">{porId[l.producto_id]?.nombre}</td>
                <td className="py-1 text-right text-zinc-500">{soles(porId[l.producto_id]?.precio)}</td>
                <td className="py-1 text-right">
                  <input type="number" min="1" max={disponible(l.producto_id, f.local_origen_id)} required value={l.cantidad}
                    onChange={(e) => setF({ ...f, lineas: f.lineas.map((x) => (x.producto_id === l.producto_id ? { ...x, cantidad: e.target.value } : x)) })}
                    className="w-20 rounded-lg border px-2 py-1 text-right" />
                </td>
                <td className="py-1 pl-2 text-right">
                  <button type="button" onClick={() => setF({ ...f, lineas: f.lineas.filter((x) => x.producto_id !== l.producto_id) })}
                    className="text-zinc-400 hover:text-red-600"><X className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {esAdmin && (
          <Campo etiqueta="Descuento (S/, solo admin)"><input type="number" min="0" step="0.10" className={IN} value={f.descuento} onChange={set('descuento')} /></Campo>
        )}
        <Campo etiqueta="Nota (opcional)" className={esAdmin ? '' : 'sm:col-span-2'}><input className={IN} value={f.nota} onChange={set('nota')} /></Campo>
      </div>

      <p className="text-right text-sm text-zinc-700">
        Subtotal {soles(subtotal)}{desc > 0 ? ` − descuento ${soles(desc)}` : ''}{envio > 0 ? ` + envío ${soles(envio)}` : ''}
        {' '}= <b className="text-base text-zinc-900">{soles(total)}</b>
      </p>

      <div className="flex gap-2">
        <button type="button" onClick={onCancelar} className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-bold text-zinc-700">Cancelar</button>
        <button disabled={ocupado} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">
          Crear pedido
        </button>
      </div>
    </form>
  )
}

/* ---------------------------------------------------------------------- */
/*  Panel principal                                                         */
/* ---------------------------------------------------------------------- */
export default function Despachos({ supabase, userId, esAdmin, onCerrar, onCambio, enPagina = false }) {
  const [locales, setLocales] = useState([])
  const [productos, setProductos] = useState([])
  const [stock, setStock] = useState([])
  const [pedidos, setPedidos] = useState([])
  const [vista, setVista] = useState('activos')
  const [filtroTipo, setFiltroTipo] = useState('todos')
  const [busqueda, setBusqueda] = useState('')
  const [nuevo, setNuevo] = useState(false)
  const [mensaje, setMensaje] = useState(null) // { tipo: 'ok' | 'error', texto }
  const [ocupado, setOcupado] = useState(false)
  const [versionPagos, setVersionPagos] = useState(0)

  const cargarBase = async () => {
    const [l, p, s] = await Promise.all([
      supabase.from('locales').select('id, nombre, es_principal')
        .eq('guarda_stock', true).eq('despacha', true).eq('activo', true)
        .order('es_principal', { ascending: false }).order('nombre'),
      supabase.from('productos').select('id, nombre, marca, precio').order('nombre'),
      supabase.from('stock_local').select('producto_id, local_id, cantidad'),
    ])
    setLocales(l.data ?? []); setProductos(p.data ?? []); setStock(s.data ?? [])
  }

  const cargarPedidos = async () => {
    const { data, error } = await supabase.from('pedidos').select(SELECT_PEDIDO)
      .in('estado', VISTAS[vista]).order('created_at', { ascending: false }).limit(150)
    if (error) setMensaje({ tipo: 'error', texto: 'No se pudieron cargar los pedidos. ¿Ya ejecutaste 10_pedidos.sql? ' + error.message })
    setPedidos(data ?? [])
  }

  useEffect(() => { cargarBase() }, []) // eslint-disable-line
  useEffect(() => { cargarPedidos() }, [vista]) // eslint-disable-line

  const mapaStock = useMemo(() => {
    const m = {}
    stock.forEach((s) => { m[`${s.producto_id}|${s.local_id}`] = s.cantidad })
    return m
  }, [stock])
  const disponible = (pid, lid) => mapaStock[`${pid}|${lid}`] ?? 0
  const nombreProducto = useMemo(() => Object.fromEntries(productos.map((p) => [p.id, p.nombre])), [productos])
  const nombreLocal = useMemo(() => Object.fromEntries(locales.map((l) => [l.id, l.nombre])), [locales])
  const motorizados = useMemo(
    () => [...new Set(pedidos.map((p) => p.motorizado).filter(Boolean))].sort(), [pedidos])

  const visibles = useMemo(() => {
    const q = sinTildes(busqueda).split(/\s+/).filter(Boolean)
    return pedidos.filter((p) => {
      if (filtroTipo !== 'todos' && p.tipo_entrega !== filtroTipo) return false
      const hay = sinTildes(`${numeroPedido(p)} ${p.cliente_nombre} ${p.cliente_telefono ?? ''} ${p.guia ?? ''} ${p.destinatario ?? ''} ${p.ciudad_destino ?? ''} ${p.distrito ?? ''} ${p.motorizado ?? ''}`)
      return q.every((w) => hay.includes(w))
    })
  }, [pedidos, filtroTipo, busqueda])

  const refrescar = async () => { await Promise.all([cargarPedidos(), cargarBase()]); setVersionPagos((v) => v + 1); onCambio?.() }

  const cambiarEstado = async (p, estado) => {
    const rp = resumenPagos(p)
    if (estado === 'entregado' && rp.porCobrar > 0.009
        && !window.confirm(`Faltan ${soles(rp.porCobrar)} por cobrar en este pedido. ¿Marcarlo como entregado igual?`)) return
    if (['cancelado', 'devuelto'].includes(estado) && rp.confirmado > 0.009
        && !window.confirm(`Este pedido tiene ${soles(rp.confirmado)} pagados. Acuerda la devolución con el cliente. ¿Continuar?`)) return
    let nota = null
    if (['cancelado', 'devuelto', 'fallido'].includes(estado)) {
      nota = window.prompt(`Motivo (opcional) — pedido ${numeroPedido(p)}:`)
      if (nota === null) return
    }
    setOcupado(true); setMensaje(null)
    const { error } = await supabase.rpc('cambiar_estado_pedido', { p_pedido: p.id, p_estado: estado, p_nota: nota?.trim() || null })
    setOcupado(false)
    if (error) return setMensaje({ tipo: 'error', texto: error.message })
    await refrescar()
  }

  const guardar = async (p, datos) => {
    setOcupado(true); setMensaje(null)
    const { error } = await supabase.rpc('actualizar_pedido', { p_pedido: p.id, p_datos: datos })
    setOcupado(false)
    if (error) return setMensaje({ tipo: 'error', texto: traducirError(error.message) })
    setMensaje({ tipo: 'ok', texto: `Pedido ${numeroPedido(p)} actualizado.` })
    await cargarPedidos()
  }

  const imprimirEtiqueta = (p) => {
    const items = (p.pedido_items ?? []).map((i) => `<li>${i.cantidad} × ${esc(nombreProducto[i.producto_id] ?? 'Producto')}</li>`).join('')
    const quien = p.destinatario || p.cliente_nombre
    let destino = ''
    if (p.tipo_entrega === 'motorizado') {
      destino = `<p><b>Dirección:</b> ${esc(p.direccion)}</p>${p.distrito ? `<p><b>Distrito:</b> ${esc(p.distrito)}</p>` : ''}${p.referencia ? `<p><b>Referencia:</b> ${esc(p.referencia)}</p>` : ''}${p.motorizado ? `<p><b>Motorizado:</b> ${esc(p.motorizado)}</p>` : ''}`
    } else if (p.tipo_entrega === 'provincia') {
      destino = `<p><b>Agencia:</b> ${esc(p.agencia)} — ${esc(p.ciudad_destino)}</p>${p.destinatario_doc ? `<p><b>DNI:</b> ${esc(p.destinatario_doc)}</p>` : ''}${p.guia ? `<p><b>N.º de orden:</b> ${esc(p.guia)}</p>` : ''}`
    } else {
      destino = `<p><b>Recojo en:</b> ${esc(nombreLocal[p.local_origen_id] ?? 'local')}</p>`
    }
    const w = window.open('', '_blank')
    if (!w) return setMensaje({ tipo: 'error', texto: 'Permite las ventanas emergentes del navegador para imprimir.' })
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Pedido ${numeroPedido(p)}</title>
<style>body{font:15px Arial,sans-serif;color:#111;margin:24px;max-width:420px} h1{font-size:26px;margin:0}
p{margin:4px 0} ul{margin:8px 0;padding-left:20px} .t{border-top:2px dashed #999;margin-top:14px;padding-top:10px}</style></head><body>
<h1>${numeroPedido(p)}</h1><p>${esc(TIPOS[p.tipo_entrega])} · ${esc((ESTADOS[p.estado] ?? [p.estado])[0])}</p>
<div class="t"><p style="font-size:19px"><b>${esc(quien)}</b></p>${p.cliente_telefono ? `<p><b>Tel:</b> ${esc(p.cliente_telefono)}</p>` : ''}${destino}</div>
<div class="t"><p><b>Contenido</b></p><ul>${items}</ul>${p.nota ? `<p><b>Nota:</b> ${esc(p.nota)}</p>` : ''}</div>
<p class="t" style="font-size:12px;color:#555">Valkat Store · ${new Date(p.created_at).toLocaleDateString()}</p>
</body></html>`)
    w.document.close(); w.focus(); w.print()
  }

  const cabecera = (
    <div className="p-6 border-b border-zinc-200 flex justify-between items-center bg-zinc-50">
      <div>
        <h2 className="text-xl font-bold text-zinc-800"><Truck className="w-4 h-4 inline -mt-0.5 mr-1.5 text-zinc-500" />Despachos y pedidos</h2>
        <p className="text-xs text-zinc-500 mt-1">Entregas por motorizado, envíos a provincia y recojos.</p>
      </div>
      {enPagina
        ? <button type="button" onClick={onCerrar} className="text-zinc-500 hover:text-zinc-800 font-medium text-sm">← Volver</button>
        : <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-zinc-400 hover:text-zinc-700"><X className="w-5 h-5" /></button>}
    </div>
  )

  return (
    <div className={enPagina ? '' : 'fixed inset-0 z-[55] flex items-center justify-center bg-black/50 p-4'}>
      <div className={enPagina
        ? 'bg-white rounded-xl shadow-sm border border-zinc-200 overflow-hidden'
        : 'max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-xl'}>
        {cabecera}
        <div className="p-6">

        {mensaje && (
          <p className={`mb-3 rounded-lg p-2 text-sm ${mensaje.tipo === 'ok' ? 'border border-emerald-200 bg-emerald-50 text-emerald-800' : 'border border-red-200 bg-red-50 text-red-700'}`}>{mensaje.texto}</p>
        )}

        {esAdmin && (
          <PagosPendientes supabase={supabase} version={versionPagos}
            onError={(texto) => setMensaje({ tipo: 'error', texto })} onCambio={refrescar} />
        )}

        {nuevo && (
          <FormPedido supabase={supabase} locales={locales} productos={productos} disponible={disponible}
            esAdmin={esAdmin} motorizados={motorizados}
            onCancelar={() => setNuevo(false)}
            onError={(texto) => setMensaje({ tipo: 'error', texto })}
            onCreado={async () => {
              setNuevo(false); setVista('activos')
              setMensaje({ tipo: 'ok', texto: 'Pedido creado. Las unidades quedaron reservadas en el local de origen.' })
              await refrescar()
            }} />
        )}

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {Object.keys(VISTAS).map((v) => (
            <button key={v} type="button" onClick={() => setVista(v)}
              className={`rounded-xl px-3 py-1.5 text-sm font-bold ${vista === v ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'}`}>
              {NOMBRE_VISTA[v]}
            </button>
          ))}
          <button type="button" onClick={() => { setMensaje(null); setNuevo(true) }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-sm font-bold text-white shadow-md hover:bg-emerald-700 transition">
            <Plus className="w-4 h-4" />Nuevo pedido
          </button>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por cliente, teléfono, N.º, guía…" className={`${INBASE} flex-1`} />
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className={`${INBASE} font-medium text-zinc-700`}>
            <option value="todos">Todos los tipos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>

        {visibles.length ? (
          <ul className="space-y-2">
            {visibles.map((p) => (
              <PedidoCard key={p.id} p={p} supabase={supabase} nombreProducto={nombreProducto} nombreLocal={nombreLocal}
                motorizados={motorizados} esAdmin={esAdmin} userId={userId} ocupado={ocupado}
                onEstado={cambiarEstado} onGuardar={guardar} onImprimir={imprimirEtiqueta}
                onError={(texto) => setMensaje({ tipo: 'error', texto })} onRefrescar={refrescar} />
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-zinc-400">No hay pedidos en esta vista.</p>
        )}
        {pedidos.length >= 150 && <p className="mt-2 text-xs text-zinc-400">Mostrando los 150 más recientes. Usa el buscador para acotar.</p>}
        </div>
      </div>
    </div>
  )
}
