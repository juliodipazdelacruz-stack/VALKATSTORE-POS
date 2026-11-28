// src/features/asistencia/components/AsistenciaMarcador.jsx
import { useCallback, useEffect, useRef, useState } from 'react'
import { Clock, Delete, LogIn, LogOut, X, ArrowLeft, TriangleAlert } from 'lucide-react'
import { supabase } from '@/services/supabase'
import { formatoMin, horaLima, partesLima } from '../utils/asistenciaCalculos'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'viernes', 'sábado']

const iniciales = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()
const fechaLarga = (iso) => {
  const { fecha } = partesLima(iso)
  const [y, m, d] = fecha.split('-').map(Number)
  return `${DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} de ${MESES[m - 1]} de ${y}`
}

export default function AsistenciaMarcador({ onSalir, adminEmail, supabaseAuth, modoKioskoDedicado = false }) {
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

  // Estados para salida autorizada por administrador
  const [pedirClaveSalida, setPedirClaveSalida] = useState(false)
  const [correoAdmin, setCorreoAdmin] = useState(adminEmail || '')
  const [claveAdmin, setClaveAdmin] = useState('')
  const [errorClave, setErrorClave] = useState('')
  const [validandoSalida, setValidandoSalida] = useState(false)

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

  useEffect(() => {
    if (pantalla !== 'pin') return
    ultimaActividad.current = Date.now()
    const t = setInterval(() => { if (Date.now() - ultimaActividad.current > 30000) volverALista() }, 2000)
    return () => clearInterval(t)
  }, [pantalla, volverALista])

  useEffect(() => {
    if (pantalla !== 'resultado') return
    const t = setTimeout(volverALista, 6000)
    return () => clearTimeout(t)
  }, [pantalla, volverALista])

  const elegir = (e) => { setSel(e); setPin(''); setMensaje(''); setPantalla('pin') }

  const marcar = useCallback(async () => {
    if (!sel || enviando) return
    if (pin.length < 4) { setMensaje('El PIN tiene entre 4 y 6 dígitos.'); return }
    setEnviando(true); setMensaje('')
    const { data, error } = await supabase.rpc('asistencia_marcar', { p_usuario: sel.usuario, p_pin: pin })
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

  useEffect(() => {
    if (pantalla !== 'pin' || pedirClaveSalida) return
    const onKey = (ev) => {
      ultimaActividad.current = Date.now()
      if (/^\d$/.test(ev.key)) setPin((p) => (p.length < 6 ? p + ev.key : p))
      else if (ev.key === 'Backspace') setPin((p) => p.slice(0, -1))
      else if (ev.key === 'Enter') marcar()
      else if (ev.key === 'Escape') volverALista()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pantalla, pedirClaveSalida, marcar, volverALista])

  const abrirModalSalida = () => {
    setCorreoAdmin(adminEmail || '')
    setClaveAdmin('')
    setErrorClave('')
    setPedirClaveSalida(true)
  }

  const cerrarModalSalida = () => {
    if (validandoSalida) return
    setPedirClaveSalida(false)
    setClaveAdmin('')
    setErrorClave('')
  }

  const confirmarSalidaAdmin = async (e) => {
    e.preventDefault()
    const emailValidar = (modoKioskoDedicado ? correoAdmin : adminEmail)?.trim()
    if (!emailValidar || !supabaseAuth) {
      setErrorClave('Ingresa el correo y contraseña de un administrador.')
      return
    }
    setValidandoSalida(true)
    setErrorClave('')
    try {
      const { data: authData, error } = await supabaseAuth.auth.signInWithPassword({
        email: emailValidar,
        password: claveAdmin
      })
      if (error || !authData?.user) {
        setErrorClave('Credenciales incorrectas.')
        return
      }

      // Verificar que realmente tenga rol 'admin'
      const { data: userData } = await supabaseAuth
        .from('usuarios')
        .select('rol')
        .eq('id', authData.user.id)
        .maybeSingle()

      if (!userData || userData.rol !== 'admin') {
        setErrorClave('Esta cuenta no tiene permisos de administrador.')
        return
      }

      setPedirClaveSalida(false)
      setClaveAdmin('')
      onSalir()
    } catch {
      setErrorClave('No se pudo verificar la autorización.')
    } finally {
      await supabaseAuth.auth.signOut()
      setValidandoSalida(false)
    }
  }

  const reloj = partesLima(ahora)

  return (
    <div className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-zinc-50">
      {/* Cabecera */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <Clock className="h-6 w-6 text-zinc-500" />
          <div>
            <h1 className="text-lg font-bold text-zinc-800">Marcador de asistencia</h1>
            <p className="text-xs capitalize text-zinc-500">{fechaLarga(ahora)}</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <p className="font-mono text-3xl font-bold tabular-nums text-zinc-900">
            {reloj.hora}<span className="text-xl text-zinc-400">:{reloj.segundos}</span>
          </p>
          <button
            type="button"
            onClick={abrirModalSalida}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-600 transition hover:bg-zinc-100"
          >
            <X className="h-4 w-4" />{modoKioskoDedicado ? 'Cerrar kiosko' : 'Salir del marcador'}
          </button>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center p-6">
        {pantalla === 'lista' && (
          <div className="w-full">
            <h2 className="mb-1 text-center text-xl font-bold text-zinc-800">¿Quién eres?</h2>
            <p className="mb-6 text-center text-sm text-zinc-500">Toca tu nombre para marcar tu entrada o tu salida.</p>
            {cargando && <p className="text-center text-sm text-zinc-500">Cargando…</p>}
            {errorCarga && (
              <p className="mx-auto max-w-md rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-sm text-amber-800">
                <TriangleAlert className="-mt-0.5 mr-1 inline h-4 w-4" />{errorCarga}
              </p>
            )}
            {!cargando && !errorCarga && empleados.length === 0 && (
              <p className="mx-auto max-w-md rounded-xl border border-zinc-200 bg-white p-4 text-center text-sm text-zinc-600">
                Aún no hay empleados con PIN. El administrador puede configurarlos en Asistencia → Empleados y horarios.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {empleados.map((e) => (
                <button
                  key={e.usuario}
                  type="button"
                  onClick={() => elegir(e)}
                  className="flex flex-col items-center gap-2 rounded-xl border border-zinc-200 bg-white p-4 text-center shadow-sm transition hover:border-zinc-400 hover:shadow"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-lg font-bold text-white">
                    {iniciales(e.nombre)}
                  </span>
                  <span className="text-sm font-semibold leading-tight text-zinc-800">{e.nombre}</span>
                  {e.dentro
                    ? <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">Dentro desde {horaLima(e.desde)}</span>
                    : <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-semibold text-zinc-500">Fuera</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {pantalla === 'pin' && sel && (
          <div className="w-full max-w-xs">
            <button type="button" onClick={volverALista} className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-500 hover:text-zinc-800">
              <ArrowLeft className="h-4 w-4" />Cambiar de persona
            </button>
            <div className="mb-5 text-center">
              <span className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-lg font-bold text-white">
                {iniciales(sel.nombre)}
              </span>
              <p className="text-base font-bold text-zinc-800">{sel.nombre}</p>
              <p className="text-xs text-zinc-500">{sel.dentro ? 'Vas a marcar tu SALIDA' : 'Vas a marcar tu ENTRADA'}</p>
            </div>
            <div className="mb-3 flex justify-center gap-2" aria-label="PIN">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} className={`h-3.5 w-3.5 rounded-full border ${i < pin.length ? 'border-zinc-900 bg-zinc-900' : 'border-zinc-300 bg-white'}`} />
              ))}
            </div>
            <p className={`mb-3 min-h-[2.5rem] text-center text-sm ${mensaje ? 'font-medium text-red-600' : 'text-zinc-400'}`}>
              {mensaje || 'Escribe tu PIN'}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => { ultimaActividad.current = Date.now(); setPin((p) => (p.length < 6 ? p + n : p)) }}
                  className="rounded-xl border border-zinc-200 bg-white py-4 text-xl font-bold text-zinc-800 shadow-sm transition hover:bg-zinc-100 active:bg-zinc-200"
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                aria-label="Borrar"
                onClick={() => setPin((p) => p.slice(0, -1))}
                className="flex items-center justify-center rounded-xl border border-zinc-200 bg-white py-4 text-zinc-600 shadow-sm transition hover:bg-zinc-100"
              >
                <Delete className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => { ultimaActividad.current = Date.now(); setPin((p) => (p.length < 6 ? p + '0' : p)) }}
                className="rounded-xl border border-zinc-200 bg-white py-4 text-xl font-bold text-zinc-800 shadow-sm transition hover:bg-zinc-100 active:bg-zinc-200"
              >
                0
              </button>
              <button
                type="button"
                onClick={marcar}
                disabled={enviando || pin.length < 4}
                className="rounded-xl bg-emerald-600 py-4 text-sm font-bold text-white shadow-md transition hover:bg-emerald-700 disabled:opacity-40"
              >
                {enviando ? '…' : 'Marcar'}
              </button>
            </div>
          </div>
        )}

        {pantalla === 'resultado' && resultado && (
          <button type="button" onClick={volverALista} className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-sm">
            <span className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${resultado.accion === 'entrada' ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-700'}`}>
              {resultado.accion === 'entrada' ? <LogIn className="h-8 w-8" /> : <LogOut className="h-8 w-8" />}
            </span>
            <h2 className="text-2xl font-bold text-zinc-900">{resultado.accion === 'entrada' ? 'Entrada registrada' : 'Salida registrada'}</h2>
            <p className="mt-1 text-sm text-zinc-600">{resultado.nombre}</p>
            <p className="mt-3 font-mono text-4xl font-bold tabular-nums text-zinc-900">{horaLima(resultado.hora)}</p>
            {resultado.accion === 'entrada' && resultado.minutos_tarde > 0 && (
              <p className={`mt-3 text-sm font-medium ${resultado.tarde ? 'text-amber-700' : 'text-zinc-500'}`}>
                {resultado.tarde ? `Llegaste ${formatoMin(resultado.minutos_tarde)} tarde.` : `Dentro de la tolerancia (${formatoMin(resultado.minutos_tarde)} después de la hora).`}
              </p>
            )}
            {resultado.accion === 'entrada' && resultado.minutos_tarde === 0 && resultado.con_horario && (
              <p className="mt-3 text-sm font-medium text-emerald-700">Llegaste a tiempo.</p>
            )}
            {resultado.accion === 'entrada' && !resultado.con_horario && (
              <p className="mt-3 text-sm text-zinc-500">Hoy no tienes un horario asignado.</p>
            )}
            {resultado.accion === 'salida' && (
              <p className="mt-3 text-sm text-zinc-600">Tiempo trabajado: <span className="font-semibold">{formatoMin(resultado.minutos_trabajados)}</span></p>
            )}
            <p className="mt-5 text-xs text-zinc-400">Toca para continuar</p>
          </button>
        )}
      </div>

      {/* Modal de autorización para salir */}
      {pedirClaveSalida && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-zinc-900">
              {modoKioskoDedicado ? 'Cerrar sesión de kiosko' : 'Salir del modo marcador'}
            </h3>
            <p className="mt-1 text-xs text-zinc-500">
              {modoKioskoDedicado
                ? 'Ingresa las credenciales de un administrador para cerrar el marcador.'
                : `Ingresa la contraseña del administrador (${adminEmail}) para volver al panel.`}
            </p>
            <form onSubmit={confirmarSalidaAdmin} autoComplete="off" className="mt-4 flex flex-col gap-3">
              {modoKioskoDedicado && (
                <input
                  type="email"
                  required
                  autoFocus
                  placeholder="Correo del administrador"
                  value={correoAdmin}
                  onChange={(e) => setCorreoAdmin(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
              )}
              <input
                type="password"
                required
                autoFocus={!modoKioskoDedicado}
                placeholder="Contraseña del administrador"
                value={claveAdmin}
                onChange={(e) => setClaveAdmin(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
              {errorClave && (
                <p className="text-xs font-medium text-red-600">{errorClave}</p>
              )}
              <div className="mt-1 flex gap-2">
                <button
                  type="button"
                  onClick={cerrarModalSalida}
                  disabled={validandoSalida}
                  className="w-1/2 rounded-lg bg-zinc-100 py-2.5 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={validandoSalida}
                  className="w-1/2 rounded-lg bg-zinc-900 py-2.5 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50"
                >
                  {validandoSalida ? 'Verificando…' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}