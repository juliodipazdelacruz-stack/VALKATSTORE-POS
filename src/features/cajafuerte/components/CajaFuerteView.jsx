// src/features/cajafuerte/components/CajaFuerteView.jsx  (POS de Valkat — solo administrador)
// Saldo de la caja fuerte, retiros y depósitos (solo con los turnos cerrados),
// y el control de diferencias: lo contado al abrir contra lo esperado, y al cerrar.
import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { soles, fechaLocal } from '@/shared/lib/formatters'
import { claseCampo } from '@/shared/ui/estilos'
import { DESTINOS, cargarResumenCajaFuerte, registrarMovimientoCajaFuerte } from '../services/cajaFuerteService'

// fechaLocal respeta la convención de la BD (columnas sin zona = UTC) y también acepta fechas con zona
const fecha = (t) => {
  const d = fechaLocal(t)
  return d ? d.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '—'
}

function Dif({ valor }) {
  const v = Number(valor)
  if (valor === null || valor === undefined || Number.isNaN(v)) return <span className="text-zinc-300">—</span>
  if (Math.abs(v) < 0.005) return <span className="text-emerald-700">Cuadra</span>
  return <b className={v > 0 ? 'text-blue-700' : 'text-red-700'}>{v > 0 ? '+' : '−'}{soles(Math.abs(v))}</b>
}

export default function CajaFuerteView({ onCerrar, enPagina = true }) {
  const [saldo, setSaldo] = useState(undefined) // undefined = cargando, null = sin cierres todavía
  const [turnoAbierto, setTurnoAbierto] = useState(false)
  const [movs, setMovs] = useState([])
  const [turnos, setTurnos] = useState([])
  const [f, setF] = useState({ tipo: 'retiro', monto: '', destino: 'Banco', motivo: '' })
  const [mensaje, setMensaje] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const set = (c) => (e) => setF({ ...f, [c]: e.target.value })

  const cargar = async () => {
    const r = await cargarResumenCajaFuerte()
    if (r.errorSaldo) setMensaje({ tipo: 'error', texto: 'No se pudo leer el saldo. ¿Ya ejecutaste 17_caja_fuerte.sql? ' + r.errorSaldo })
    else if (r.errorDatos) setMensaje({ tipo: 'error', texto: 'No se pudieron cargar algunos datos: ' + r.errorDatos })
    setSaldo(r.saldo)
    setTurnoAbierto(r.turnoAbierto)
    setMovs(r.movimientos)
    setTurnos(r.turnos)
  }
  useEffect(() => { cargar() }, []) // eslint-disable-line

  const registrar = async (e) => {
    e.preventDefault()
    const monto = parseFloat(f.monto)
    if (!(monto > 0)) return setMensaje({ tipo: 'error', texto: 'Ingresa un monto mayor a 0.' })
    setOcupado(true); setMensaje(null)
    const error = await registrarMovimientoCajaFuerte({ tipo: f.tipo, monto, destino: f.destino, motivo: f.motivo.trim() })
    setOcupado(false)
    if (error) return setMensaje({ tipo: 'error', texto: error })
    setF({ tipo: f.tipo, monto: '', destino: DESTINOS[f.tipo][0], motivo: '' })
    setMensaje({ tipo: 'ok', texto: 'Movimiento registrado.' })
    cargar()
  }

  const cuerpo = (
    <div className="space-y-5">
      {mensaje && (
        <p className={`rounded-lg p-2 text-sm ${mensaje.tipo === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{mensaje.texto}</p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-zinc-200 p-4">
          <p className="text-xs font-medium text-zinc-500">Saldo de la caja fuerte (según el sistema)</p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-zinc-900">
            {saldo === undefined ? '…' : saldo === null ? '—' : soles(saldo)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {saldo === null
              ? 'Aún no hay ningún turno cerrado: la primera apertura es libre.'
              : 'Último efectivo contado al cerrar, más depósitos y menos retiros posteriores.'}
          </p>
        </div>
        <div className={`rounded-xl border p-4 ${turnoAbierto ? 'border-amber-200 bg-amber-50' : 'border-zinc-200'}`}>
          <p className="text-xs font-medium text-zinc-500">Estado de la caja</p>
          <p className="mt-1 text-base font-semibold text-zinc-900">{turnoAbierto ? 'Hay un turno abierto' : 'Todos los turnos están cerrados'}</p>
          <p className="mt-1 text-xs text-zinc-500">
            {turnoAbierto
              ? 'El efectivo está en la caja de venta. Los movimientos de caja fuerte se habilitan al cerrar.'
              : 'El efectivo está en la caja fuerte: puedes registrar retiros y depósitos.'}
          </p>
        </div>
      </div>

      {/* Retirar o depositar */}
      <form onSubmit={registrar} className="rounded-xl border border-zinc-200 p-4">
        <p className="mb-3 text-sm font-semibold text-zinc-800">Retirar o depositar efectivo</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <label className="block text-xs font-medium text-zinc-600">Tipo
            <select className={`${claseCampo} mt-1 font-normal`} value={f.tipo}
              onChange={(e) => setF({ ...f, tipo: e.target.value, destino: DESTINOS[e.target.value][0] })}>
              <option value="retiro">Retiro (sale dinero)</option>
              <option value="deposito">Depósito (entra dinero)</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-zinc-600">Monto (S/)
            <input type="number" min="0.01" step="0.01" required className={`${claseCampo} mt-1 font-normal`} value={f.monto} onChange={set('monto')} />
          </label>
          <label className="block text-xs font-medium text-zinc-600">{f.tipo === 'retiro' ? 'Va a' : 'Viene de'}
            <select className={`${claseCampo} mt-1 font-normal`} value={f.destino} onChange={set('destino')}>
              {DESTINOS[f.tipo].map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
          <label className="col-span-2 block text-xs font-medium text-zinc-600 sm:col-span-1">Motivo (obligatorio)
            <input required className={`${claseCampo} mt-1 font-normal`} value={f.motivo} onChange={set('motivo')} placeholder="Ej. depósito al BCP" />
          </label>
        </div>
        <button disabled={ocupado || turnoAbierto}
          className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40">
          Registrar movimiento
        </button>
        {turnoAbierto && <span className="ml-3 text-xs text-amber-700">Disponible cuando cierren los turnos.</span>}
      </form>

      {/* Movimientos */}
      <div>
        <p className="mb-2 text-sm font-semibold text-zinc-800">Movimientos de la caja fuerte</p>
        {movs.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-zinc-400">Todavía no hay movimientos.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 text-sm">
            {movs.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${m.tipo === 'retiro' ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'}`}>
                  {m.tipo === 'retiro' ? 'Retiro' : 'Depósito'}
                </span>
                <b className="text-zinc-900">{soles(m.monto)}</b>
                <span className="flex-1 text-zinc-600">
                  {m.destino ? `${m.tipo === 'retiro' ? 'a' : 'de'} ${m.destino} · ` : ''}{m.motivo}
                </span>
                <span className="text-xs text-zinc-400">{m.usuarios?.nombre_completo ?? ''} · {fecha(m.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Control por turno */}
      <div>
        <p className="mb-2 text-sm font-semibold text-zinc-800">Control de los últimos turnos</p>
        <div className="overflow-x-auto rounded-xl border border-zinc-200">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
              <tr>
                <th className="px-3 py-2">Turno</th>
                <th className="px-3 py-2 text-right">Abrió con</th>
                <th className="px-3 py-2 text-right">Esperado</th>
                <th className="px-3 py-2 text-right">Dif. apertura</th>
                <th className="px-3 py-2 text-right">Cierre esperado</th>
                <th className="px-3 py-2 text-right">Contado</th>
                <th className="px-3 py-2 text-right">Dif. cierre</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {turnos.map((t) => (
                <tr key={t.id} className="align-top">
                  <td className="px-3 py-2 text-zinc-800">
                    {t.usuarios?.nombre_completo ?? 'Cajero'}
                    <span className="block text-xs text-zinc-400">{fecha(t.fecha_apertura)}{t.estado === 'Abierta' ? ' · abierto' : ''}</span>
                    {t.nota_apertura && <span className="block text-xs text-amber-700">Motivo: {t.nota_apertura}</span>}
                  </td>
                  <td className="px-3 py-2 text-right">{soles(t.monto_apertura)}</td>
                  <td className="px-3 py-2 text-right text-zinc-500">{t.apertura_esperada === null || t.apertura_esperada === undefined ? '—' : soles(t.apertura_esperada)}</td>
                  <td className="px-3 py-2 text-right"><Dif valor={t.diferencia_apertura} /></td>
                  <td className="px-3 py-2 text-right text-zinc-500">{t.estado === 'Abierta' ? '—' : soles(t.monto_cierre_esperado)}</td>
                  <td className="px-3 py-2 text-right">{t.estado === 'Abierta' ? '—' : soles(t.monto_cierre_real)}</td>
                  <td className="px-3 py-2 text-right">{t.estado === 'Abierta' ? <span className="text-zinc-300">—</span> : <Dif valor={t.diferencia} />}</td>
                </tr>
              ))}
              {!turnos.length && <tr><td colSpan={7} className="px-3 py-6 text-center text-zinc-400">Sin turnos.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )

  if (enPagina) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-zinc-200 overflow-hidden">
        <div className="p-6 border-b border-zinc-200 bg-zinc-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-zinc-800">Caja fuerte</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Saldo, retiros, depósitos y diferencias de caja por turno</p>
          </div>
          {onCerrar && <button type="button" onClick={onCerrar} className="text-zinc-500 hover:text-zinc-800 font-medium text-sm">← Volver</button>}
        </div>
        <div className="p-6">{cuerpo}</div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-zinc-900/40 backdrop-blur-[2px] p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-emerald-200 bg-white p-6 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-lg font-bold text-zinc-800"><Lock className="w-5 h-5 text-zinc-500" />Caja fuerte</h3>
          <button type="button" onClick={onCerrar} className="text-zinc-400 hover:text-zinc-700">✕</button>
        </div>
        {cuerpo}
      </div>
    </div>
  )
}
