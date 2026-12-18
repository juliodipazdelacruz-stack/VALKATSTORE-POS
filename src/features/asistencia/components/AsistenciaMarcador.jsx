// src/AsistenciaMarcador.jsx
// Marcador de entrada, refrigerio y salida para la PC compartida del local.
// Se abre con la sesión del cajero o del administrador; cada empleado elige su nombre y pone su PIN.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Clock, Coffee, Delete, LogIn, LogOut, X, ArrowLeft, TriangleAlert } from 'lucide-react'
import { supabase } from "@/services/supabase";
import { formatoMin, horaLima, partesLima } from '../utils/asistenciaCalculos'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

// Qué le toca marcar: entrada → (refrigerio) → salida
const accionPorDefecto = (e) => (!e.dentro ? 'entrada' : e.en_refrigerio ? 'refrigerio_fin' : 'salida')
const hayEleccion = (e) => !!e && e.dentro && !e.en_refrigerio && e.refrigerio_disponible   // puede elegir refrigerio o salida
const etiquetaAccion = (e) => (!e.dentro ? 'Marcar entrada' : e.en_refrigerio ? 'Terminar refrigerio' : 'Marcar salida')
const TITULOS = { entrada: 'Entrada registrada', refrigerio_inicio: 'Refrigerio iniciado', refrigerio_fin: 'Refrigerio terminado', salida: 'Salida registrada' }

const FOCO = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2'
const TECLA = `h-16 rounded-xl border border-zinc-200 bg-white text-2xl font-semibold text-zinc-800 transition hover:bg-zinc-50 active:bg-zinc-100 ${FOCO}`
const ACCION = `inline-flex items-center justify-center gap-2 rounded-xl py-3.5 text-base font-semibold text-white transition disabled:opacity-40 ${FOCO}`
const CAMPO = 'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20'

// Color del avatar y etiqueta según dónde está la persona
const estadoEmpleado = (e) => (e.en_refrigerio
  ? { avatar: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800 ring-amber-200', texto: 'En refrigerio' }
  : e.dentro
    ? { avatar: 'bg-emerald-600', chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200', texto: `Dentro desde ${horaLima(e.desde)}` }
    : { avatar: 'bg-zinc-800', chip: 'bg-zinc-100 text-zinc-600 ring-zinc-200', texto: 'Fuera' })

const iniciales = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
const fechaLarga = (iso) => {
  const { fecha } = partesLima(iso)
  const [y, m, d] = fecha.split('-').map(Number)
  return `${DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} de ${MESES[m - 1]} de ${y}`
}

// exigirAdmin: pide credenciales de un administrador para salir (PC compartida / rol kiosko).
// Se pasa false cuando el propio admin abrió el marcador desde su panel (ya está autenticado).
export default function AsistenciaMarcador({ onSalir, supabaseAuth, exigirAdmin = true }) {
  const [pidiendoAdmin, setPidiendoAdmin] = useState(false)
  const [adminEmail, setAdminEmail] = useState('')
  const [adminPass, setAdminPass] = useState('')
  const [errorAdmin, setErrorAdmin] = useState('')
  const [validandoAdmin, setValidandoAdmin] = useState(false)
  const [pantalla, setPantalla] = useState('lista') // lista | pin | resultado
  const [empleados, setEmpleados] = useState([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState('')
  const [sel, setSel] = useState(null)
  const [pin, setPin] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState(null)
  const [ahora, setAhora] = useState(() => new Date().toISOString())
  const ultimaActividad = useRef(Date.now())

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.rpc('asistencia_kiosko_lista')
    if (error) {
      setErrorCarga(/function|does not exist|schema cache/i.test(error.message)
        ? 'Falta ejecutar el archivo asistencia_empleados.sql en Supabase.'
        : 'No se pudo cargar la lista: ' + error.message)
    } else {
      setErrorCarga('')
      setEmpleados(data || [])
    }
    setCargando(false)
  }, [])

  // Reloj y refresco de la lista
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date().toISOString()), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    cargar()
    const t = setInterval(() => { if (pantalla === 'lista') cargar() }, 30000)
    return () => clearInterval(t)
  }, [cargar, pantalla])

  const volverALista = useCallback(() => {
    setPantalla('lista'); setSel(null); setPin(''); setMensaje(''); setResultado(null); cargar()
  }, [cargar])

  // Si nadie toca nada, vuelve a la lista (protege el PIN a medio escribir)
  useEffect(() => {
    if (pantalla !== 'pin') return
    ultimaActividad.current = Date.now()
    const t = setInterval(() => { if (Date.now() - ultimaActividad.current > 30000) volverALista() }, 2000)
    return () => clearInterval(t)
  }, [pantalla, volverALista])

  // Tras confirmar, vuelve sola a la lista
  useEffect(() => {
    if (pantalla !== 'resultado') return
    const t = setTimeout(volverALista, 6000)
    return () => clearTimeout(t)
  }, [pantalla, volverALista])

  const elegir = (e) => { setSel(e); setPin(''); setMensaje(''); setPantalla('pin') }

  const cerrarModalAdmin = () => { setPidiendoAdmin(false); setErrorAdmin(''); setAdminEmail(''); setAdminPass('') }
  const intentarSalir = () => { if (exigirAdmin && supabaseAuth) setPidiendoAdmin(true); else onSalir() }

  // Valida con el cliente auxiliar: la sesión del kiosko no se reemplaza
  const confirmarSalida = async (e) => {
    e.preventDefault()
    setValidandoAdmin(true); setErrorAdmin('')
    try {
      const { data: auth, error } = await supabaseAuth.auth.signInWithPassword({ email: adminEmail.trim(), password: adminPass })
      if (error) { setErrorAdmin('Credenciales incorrectas.'); return }
      const { data: u } = await supabaseAuth.from('usuarios').select('rol').eq('id', auth.user.id).maybeSingle()
      await supabaseAuth.auth.signOut()
      if (u?.rol !== 'admin') { setErrorAdmin('Este usuario no es administrador.'); return }
      cerrarModalAdmin()
      onSalir()
    } catch {
      setErrorAdmin('No se pudo validar. Intenta de nuevo.')
    } finally {
      setValidandoAdmin(false)
    }
  }

  const marcar = useCallback(async (accion) => {
    if (!sel || enviando) return
    if (pin.length < 4) { setMensaje('El PIN tiene entre 4 y 6 dígitos.'); return }
    setEnviando(true); setMensaje('')
    const { data, error } = await supabase.rpc('asistencia_marcar', { p_usuario: sel.usuario, p_pin: pin, p_accion: accion })
    setEnviando(false)
    if (error) { setMensaje('No se pudo marcar: ' + error.message); setPin(''); return }
    if (!data?.ok) {
      setPin('')
      setMensaje(data?.error === 'pin_incorrecto'
        ? `PIN incorrecto. Te quedan ${data.restantes} intento${data.restantes === 1 ? '' : 's'}.`
        : data?.mensaje || 'No se pudo marcar.')
      return
    }
    setResultado(data)
    setPantalla('resultado')
  }, [sel, pin, enviando])

  // Teclado físico
  useEffect(() => {
    if (pantalla !== 'pin' || pidiendoAdmin) return
    const onKey = (ev) => {
      ultimaActividad.current = Date.now()
      if (/^\d$/.test(ev.key)) setPin((p) => (p.length < 6 ? p + ev.key : p))
      else if (ev.key === 'Backspace') setPin((p) => p.slice(0, -1))
      else if (ev.key === 'Enter') { if (!hayEleccion(sel)) marcar(accionPorDefecto(sel)) }
      else if (ev.key === 'Escape') volverALista()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pantalla, sel, marcar, volverALista, pidiendoAdmin])

  const reloj = partesLima(ahora)

  return (
    <div className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-zinc-50">
      {/* Cabecera */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-zinc-900 text-white"><Clock className="h-5 w-5" /></span>
          <div>
            <h1 className="text-lg font-semibold leading-tight text-zinc-900">Marcador de asistencia</h1>
            <p className="text-sm capitalize text-zinc-500">{fechaLarga(ahora)}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <p className="text-4xl font-semibold tabular-nums text-zinc-900">{reloj.hora}<span className="text-xl text-zinc-400">:{reloj.segundos}</span></p>
          <button type="button" onClick={intentarSalir}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 ${FOCO}`}>
            <X className="h-4 w-4" />Salir del marcador
          </button>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center p-6">
        {/* ---------- Lista de empleados ---------- */}
        {pantalla === 'lista' && (
          <div className="w-full">
            <h2 className="mb-1 text-center text-2xl font-semibold text-zinc-900">¿Quién eres?</h2>
            <p className="mb-8 text-center text-base text-zinc-500">Toca tu nombre para marcar tu entrada o tu salida.</p>
            {cargando && <p className="py-10 text-center text-sm text-zinc-500">Cargando…</p>}
            {errorCarga && (
              <p role="alert" className="mx-auto max-w-md rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-sm text-amber-800">
                <TriangleAlert className="-mt-0.5 mr-1 inline h-4 w-4" />{errorCarga}
              </p>
            )}
            {!cargando && !errorCarga && empleados.length === 0 && (
              <p className="mx-auto max-w-md rounded-xl border border-zinc-200 bg-white p-4 text-center text-sm text-zinc-600">
                Aún no hay empleados con PIN. El administrador puede configurarlos en Asistencia → Empleados y horarios.
              </p>
            )}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {empleados.map((e) => {
                const st = estadoEmpleado(e)
                return (
                  <button key={e.usuario} type="button" onClick={() => elegir(e)}
                    className={`flex flex-col items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-5 text-center shadow-sm transition hover:border-zinc-400 hover:shadow ${FOCO}`}>
                    <span className={`flex h-16 w-16 items-center justify-center rounded-full text-xl font-semibold text-white ${st.avatar}`}>{iniciales(e.nombre)}</span>
                    <span className="text-base font-semibold leading-tight text-zinc-900">{e.nombre}</span>
                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${st.chip}`}>{st.texto}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* ---------- PIN ---------- */}
        {pantalla === 'pin' && sel && (
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
            <button type="button" onClick={volverALista} className={`mb-4 inline-flex items-center gap-1 rounded-md text-sm font-medium text-zinc-500 hover:text-zinc-800 ${FOCO}`}>
              <ArrowLeft className="h-4 w-4" />Cambiar de persona
            </button>
            <div className="mb-5 text-center">
              <span className={`mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-full text-xl font-semibold text-white ${estadoEmpleado(sel).avatar}`}>{iniciales(sel.nombre)}</span>
              <p className="text-lg font-semibold text-zinc-900">{sel.nombre}</p>
              <p className="mt-0.5 text-sm text-zinc-500">{!sel.dentro ? 'Vas a marcar tu ENTRADA' : sel.en_refrigerio ? 'Vas a marcar el FIN de tu refrigerio' : hayEleccion(sel) ? 'Elige qué vas a marcar' : 'Vas a marcar tu SALIDA'}</p>
            </div>
            <div className="mb-3 flex justify-center gap-2" aria-label="PIN">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`h-4 w-4 rounded-full border ${i < pin.length ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-300 bg-white'}`} />
              ))}
            </div>
            <p role={mensaje ? 'alert' : undefined} className={`mb-3 min-h-[2.5rem] text-center text-sm ${mensaje ? 'font-medium text-red-600' : 'text-zinc-500'}`}>{mensaje || 'Escribe tu PIN'}</p>
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                <button key={n} type="button" onClick={() => { ultimaActividad.current = Date.now(); setPin((p) => (p.length < 6 ? p + n : p)) }}
                  className={TECLA}>{n}</button>
              ))}
              <button type="button" aria-label="Borrar" onClick={() => setPin((p) => p.slice(0, -1))}
                className={`flex h-16 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 transition hover:bg-zinc-100 active:bg-zinc-200 ${FOCO}`}><Delete className="h-6 w-6" /></button>
              <button type="button" onClick={() => { ultimaActividad.current = Date.now(); setPin((p) => (p.length < 6 ? p + '0' : p)) }}
                className={TECLA}>0</button>
              <span />
            </div>
            <div className="mt-4">
              {hayEleccion(sel) ? (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => marcar('refrigerio_inicio')} disabled={enviando || pin.length < 4}
                    className={`${ACCION} bg-zinc-900 hover:bg-zinc-800`}>
                    <Coffee className="h-5 w-5" />Refrigerio
                  </button>
                  <button type="button" onClick={() => marcar('salida')} disabled={enviando || pin.length < 4}
                    className={`${ACCION} bg-emerald-600 hover:bg-emerald-700`}>
                    <LogOut className="h-5 w-5" />Salida
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => marcar(accionPorDefecto(sel))} disabled={enviando || pin.length < 4}
                  className={`${ACCION} w-full bg-emerald-600 hover:bg-emerald-700`}>
                  {enviando ? '…' : etiquetaAccion(sel)}
                </button>
              )}
            </div>
          </div>
        )}

        {/* ---------- Resultado ---------- */}
        {pantalla === 'resultado' && resultado && (
          <button type="button" onClick={volverALista} className={`w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm ${FOCO}`}>
            <span className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${resultado.accion === 'entrada' ? 'bg-emerald-50 text-emerald-700' : resultado.accion.startsWith('refrigerio') ? 'bg-amber-50 text-amber-700' : 'bg-zinc-100 text-zinc-700'}`}>
              {resultado.accion === 'entrada' ? <LogIn className="h-8 w-8" /> : resultado.accion.startsWith('refrigerio') ? <Coffee className="h-8 w-8" /> : <LogOut className="h-8 w-8" />}
            </span>
            <h2 className="text-2xl font-semibold text-zinc-900">{TITULOS[resultado.accion] || 'Registrado'}</h2>
            <p className="mt-1 text-base text-zinc-600">{resultado.nombre}</p>
            <p className="mt-3 text-5xl font-semibold tabular-nums text-zinc-900">{horaLima(resultado.hora)}</p>
            {resultado.accion === 'entrada' && resultado.minutos_tarde > 0 && (
              <p className={`mt-3 text-sm font-medium ${resultado.tarde ? 'text-amber-700' : 'text-zinc-500'}`}>
                {resultado.tarde ? `Llegaste ${formatoMin(resultado.minutos_tarde)} tarde.` : `Dentro de la tolerancia (${formatoMin(resultado.minutos_tarde)} después de la hora).`}
              </p>
            )}
            {resultado.accion === 'entrada' && resultado.minutos_tarde === 0 && resultado.con_horario && (
              <p className="mt-3 text-sm font-medium text-emerald-700">Llegaste a tiempo.</p>
            )}
            {resultado.accion === 'entrada' && !resultado.con_horario && (
              <p className="mt-3 text-sm text-zinc-500">{resultado.descanso ? 'Hoy es tu día de descanso.' : 'Hoy no tienes un horario asignado.'}</p>
            )}
            {resultado.accion === 'entrada' && resultado.refrigerio_min > 0 && (
              <p className="mt-2 text-xs text-zinc-500">Tu refrigerio es de {formatoMin(resultado.refrigerio_min)}: márcalo al salir y al volver.</p>
            )}
            {resultado.accion === 'refrigerio_inicio' && (
              <p className="mt-3 text-sm text-zinc-600">Tienes <span className="font-semibold">{formatoMin(resultado.refrigerio_min)}</span> de refrigerio. Marca de nuevo al volver.</p>
            )}
            {resultado.accion === 'refrigerio_fin' && (
              <p className={`mt-3 text-sm font-medium ${resultado.excede ? 'text-amber-700' : 'text-zinc-600'}`}>
                {resultado.excede
                  ? `Tu refrigerio duró ${formatoMin(resultado.minutos_refrigerio)}: te pasaste ${formatoMin(resultado.exceso)}.`
                  : `Tu refrigerio duró ${formatoMin(resultado.minutos_refrigerio)}.`}
              </p>
            )}
            {resultado.accion === 'salida' && (
              <p className="mt-3 text-sm text-zinc-600">Tiempo trabajado: <span className="font-semibold">{formatoMin(resultado.minutos_trabajados)}</span></p>
            )}
            {resultado.accion === 'salida' && resultado.minutos_antes > 0 && (
              <p className={`mt-2 text-sm font-medium ${resultado.antes ? 'text-amber-700' : 'text-zinc-500'}`}>
                {resultado.antes ? `Estás saliendo ${formatoMin(resultado.minutos_antes)} antes de tu hora.` : `Sales ${formatoMin(resultado.minutos_antes)} antes de tu hora (dentro de la tolerancia).`}
              </p>
            )}
            <p className="mt-5 text-xs text-zinc-500">Toca para continuar</p>
          </button>
        )}
      </div>

      {/* ---------- Autorización de administrador para salir ---------- */}
      {pidiendoAdmin && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={confirmarSalida} autoComplete="off" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-zinc-900">Autorización requerida</h3>
            <p className="mb-4 mt-1 text-sm text-zinc-500">Un administrador debe ingresar sus credenciales para salir del marcador.</p>
            <input type="email" required autoFocus autoComplete="off" placeholder="Correo del administrador" value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className={`${CAMPO} mb-3`} />
            <input type="password" required autoComplete="new-password" placeholder="Contraseña" value={adminPass}
              onChange={(e) => setAdminPass(e.target.value)}
              className={CAMPO} />
            {errorAdmin && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{errorAdmin}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={cerrarModalAdmin}
                className={`rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 ${FOCO}`}>Cancelar</button>
              <button type="submit" disabled={validandoAdmin}
                className={`rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 ${FOCO}`}>
                {validandoAdmin ? 'Validando…' : 'Autorizar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}