// src/AsistenciaMarcador.jsx
// Marcador de entrada, refrigerio y salida para la PC compartida del local.
// Se abre con la sesión del cajero o del administrador; cada empleado elige su nombre y pone su PIN.
// Por privacidad no se muestra quién está dentro, fuera o en refrigerio: eso se ve en Asistencia → Hoy.
import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Clock, X, TriangleAlert } from 'lucide-react'
import { supabase } from "@/services/supabase";
import { horaLima, partesLima } from '../utils/asistenciaCalculos'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

// Un solo botón: el sistema decide qué toca según lo ya marcado.
// Con refrigerio: entrada → inicio de refrigerio → fin de refrigerio → salida. Sin refrigerio: entrada → salida.
const siguienteAccion = (e) => (!e.dentro ? 'entrada' : e.en_refrigerio ? 'refrigerio_fin' : e.refrigerio_disponible ? 'refrigerio_inicio' : 'salida')
const TIPOS = { entrada: 'Entrada', refrigerio_inicio: 'Inicio de refrigerio', refrigerio_fin: 'Fin de refrigerio', salida: 'Salida' }

const FOCO = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2'
const CAMPO = 'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 transition focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20'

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
  const [pantalla, setPantalla] = useState('form') // form | resultado
  const [empleados, setEmpleados] = useState([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState('')
  const [usuario, setUsuario] = useState('')
  const [pin, setPin] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState(null)
  const [ahora, setAhora] = useState(() => new Date().toISOString())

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
    const t = setInterval(() => { if (pantalla === 'form') cargar() }, 30000)
    return () => clearInterval(t)
  }, [cargar, pantalla])

  const limpiar = useCallback(() => {
    setPantalla('form'); setUsuario(''); setPin(''); setMensaje(''); setResultado(null); cargar()
  }, [cargar])

  // Si alguien deja sus datos a medias, se borran a los 30 segundos
  useEffect(() => {
    if (pantalla !== 'form' || (!usuario && !pin)) return
    const t = setTimeout(limpiar, 30000)
    return () => clearTimeout(t)
  }, [pantalla, usuario, pin, limpiar])

  // Tras confirmar, vuelve sola al formulario
  useEffect(() => {
    if (pantalla !== 'resultado') return
    const t = setTimeout(limpiar, 6000)
    return () => clearTimeout(t)
  }, [pantalla, limpiar])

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

  const marcar = async (ev, accionElegida) => {
    ev.preventDefault()
    if (enviando) return
    if (!usuario) { setMensaje('Elige tu nombre.'); return }
    if (pin.length < 4) { setMensaje('El PIN tiene entre 4 y 6 dígitos.'); return }
    setEnviando(true); setMensaje('')
    // Estado actualizado antes de marcar, por si cambió desde la última carga
    const lista = await supabase.rpc('asistencia_kiosko_lista')
    const persona = lista.data?.find((e) => String(e.usuario) === usuario)
    if (!persona) { setEnviando(false); setMensaje('No se pudo verificar. Intenta de nuevo.'); return }
    const { data, error } = await supabase.rpc('asistencia_marcar', { p_usuario: persona.usuario, p_pin: pin, p_accion: accionElegida || siguienteAccion(persona) })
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
  }

  const reloj = partesLima(ahora)
  const elegido = empleados.find((e) => String(e.usuario) === usuario)
  const accion = elegido ? siguienteAccion(elegido) : null
  return (
    <div className="fixed inset-0 z-[80] flex flex-col overflow-y-auto bg-zinc-50">
      {/* Cabecera */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-6 py-3">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-zinc-900 text-white"><Clock className="h-5 w-5" /></span>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-zinc-900">Valkat Store</p>
            <h1 className="text-xs text-zinc-500">Control de asistencia</h1>
          </div>
        </div>
        <button type="button" onClick={intentarSalir}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 ${FOCO}`}>
          <X className="h-4 w-4" />Salir del marcador
        </button>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center p-6">
        <div className="mb-6 text-center">
          <p className="text-6xl font-semibold tracking-tight tabular-nums text-zinc-900">{reloj.hora}<span className="text-2xl text-zinc-400">:{reloj.segundos}</span></p>
          <p className="mt-1 text-sm text-zinc-500 first-letter:uppercase">{fechaLarga(ahora)}</p>
        </div>
        <div className="w-full max-w-sm">
        {/* ---------- Formulario ---------- */}
        {pantalla === 'form' && (
          <form onSubmit={marcar} autoComplete="off" className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
            {errorCarga && (
              <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <TriangleAlert className="-mt-0.5 mr-1 inline h-4 w-4" />{errorCarga}
              </p>
            )}
            {!cargando && !errorCarga && empleados.length === 0 && (
              <p className="mb-4 text-sm text-zinc-600">Aún no hay empleados con PIN. El administrador puede configurarlos en Asistencia → Empleados y horarios.</p>
            )}
            <label htmlFor="marcador-usuario" className="mb-1 block text-xs font-medium text-zinc-600">Usuario</label>
            <select id="marcador-usuario" value={usuario} disabled={cargando || enviando}
              onChange={(e) => { setUsuario(e.target.value); setPin(''); setMensaje('') }} className={`${CAMPO} mb-4 py-2.5`}>
              <option value="">{cargando ? 'Cargando…' : 'Selecciona tu nombre'}</option>
              {empleados.map((e) => <option key={e.usuario} value={e.usuario}>{e.nombre}</option>)}
            </select>
            <label htmlFor="marcador-pin" className="mb-1 block text-xs font-medium text-zinc-600">PIN</label>
            <input id="marcador-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} disabled={enviando}
              onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setMensaje('') }} placeholder="4 a 6 dígitos" className={`${CAMPO} py-2.5`} />
            <p role={mensaje ? 'alert' : undefined} className="my-2 min-h-[2.5rem] text-sm font-medium text-red-600">{mensaje}</p>
            <button type="submit" disabled={enviando || !usuario || pin.length < 4}
              className={`w-full rounded-lg bg-emerald-600 py-3.5 text-base font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40 ${FOCO}`}>
              {enviando ? 'Registrando…' : accion ? `Marcar: ${TIPOS[accion]}` : 'Marcar'}
            </button>
            {accion === 'refrigerio_inicio' && (
              <button type="button" onClick={(ev) => marcar(ev, 'salida')} disabled={enviando || pin.length < 4}
                className={`mt-2 w-full rounded-lg border border-zinc-300 bg-white py-3 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40 ${FOCO}`}>
                Marcar: Salida (ya me voy)
              </button>
            )}
          </form>
        )}

        {/* ---------- Resultado: solo confirma la marca; horas y tardanzas las ve el administrador ---------- */}
        {pantalla === 'resultado' && resultado && (
          <button type="button" onClick={limpiar} className={`w-full rounded-xl border border-zinc-200 bg-white p-8 text-center shadow-sm ${FOCO}`}>
            <span role="status" className="block">
              <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><CheckCircle2 className="h-9 w-9" /></span>
              <span className="block text-2xl font-semibold text-zinc-900">Marcación exitosa</span>
              <span className="mt-1 block text-base text-zinc-600">{resultado.nombre}</span>
              <span className="mt-4 block border-t border-zinc-100 pt-4 text-sm text-zinc-500">{TIPOS[resultado.accion] || 'Registro'} · <span className="font-semibold tabular-nums text-zinc-900">{horaLima(resultado.hora)}</span></span>
            </span>
          </button>
        )}
        </div>
      </main>

      {/* ---------- Autorización de administrador para salir ---------- */}
      {pidiendoAdmin && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={confirmarSalida} autoComplete="off" className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl">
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