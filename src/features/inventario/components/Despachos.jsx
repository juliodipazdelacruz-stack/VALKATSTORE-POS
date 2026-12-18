// src/Despachos.jsx  (POS de Valkat — administrador y cajeros)
// Pedidos para entrega por motorizado, envío a provincia o recojo.
// Toda escritura pasa por funciones de la base (crear_pedido, actualizar_pedido,
// cambiar_estado_pedido): el precio sale del catálogo y el stock se reserva ahí.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Truck, Plus, X, Paperclip, TriangleAlert, Wallet, Check, Search, Printer, Bike, Package, Store, ChevronDown, Calendar, ArrowLeft, Inbox } from 'lucide-react'

const sinTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const numeroPedido = (p) => `P-${String(p.numero ?? 0).padStart(4, '0')}`
const soles = (n) => `S/ ${Number(n || 0).toFixed(2)}`

const ESTADOS = {
  por_preparar: ['Por preparar', 'bg-zinc-100 text-zinc-700 ring-zinc-200'],
  empacado: ['Empacado', 'bg-blue-50 text-blue-700 ring-blue-200'],
  en_ruta: ['En ruta', 'bg-amber-50 text-amber-800 ring-amber-200'],
  fallido: ['Entrega fallida', 'bg-red-50 text-red-700 ring-red-200'],
  entregado: ['Entregado', 'bg-emerald-50 text-emerald-700 ring-emerald-200'],
  devuelto: ['Devuelto', 'bg-purple-50 text-purple-700 ring-purple-200'],
  cancelado: ['Cancelado', 'bg-zinc-100 text-zinc-400 ring-zinc-200'],
}
// Color de la barra lateral y del punto de cada estado
const ACENTO_ESTADO = {
  por_preparar: 'bg-zinc-400', empacado: 'bg-blue-500', en_ruta: 'bg-amber-500', fallido: 'bg-red-500',
  entregado: 'bg-emerald-500', devuelto: 'bg-purple-500', cancelado: 'bg-zinc-300',
}
const TIPOS = { motorizado: 'Motorizado', provincia: 'Provincia', recojo: 'Recojo' }
const CANALES = { live: 'Live TikTok', whatsapp: 'WhatsApp', catalogo: 'Catálogo web', tienda: 'Tienda', otro: 'Otro' }
const VISTAS = {
  activos: ['por_preparar', 'empacado', 'en_ruta', 'fallido'],
  entregados: ['entregado'],
  cerrados: ['cancelado', 'devuelto'],
}
const NOMBRE_VISTA = { activos: 'Activos', entregados: 'Entregados', cerrados: 'Cancelados y devueltos' }
// Fecha y hora en que se creó el pedido, ej. "18 dic 2026, 03:45 p. m."
const fechaHoraPedido = (iso) => (iso ? new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
// Fecha de envío (AAAA-MM-DD) en texto: "lun, 22 dic" (con año si conAnio)
const textoFechaEnvio = (f, conAnio = false) => (f
  ? new Date(`${f}T00:00:00`).toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short', ...(conAnio ? { year: 'numeric' } : {}) })
  : '')
const COMPROBANTES = { boleta: 'Boleta', factura: 'Factura' }
// Todo pedido lleva boleta o factura (si no se eligió, es boleta). Pendiente = aún sin documento adjunto
const tipoComprobante = (p) => p.comprobante_tipo ?? 'boleta'
const comprobantePendiente = (p) => !p.comprobante_ruta && !['cancelado', 'devuelto'].includes(p.estado)
const AGENCIAS = ['Olva Courier', 'Shalom', 'Marvisur', 'Cruz del Sur Cargo', 'Otra']

/* ---------------------------------------------------------------------- */
/*  Listas de ubicaciones (Lima Metropolitana/Callao y Provincias del Perú) */
/* ---------------------------------------------------------------------- */
const DISTRITOS_LIMA = [
  'Ancón', 'Ate', 'Barranco', 'Breña', 'Carabayllo', 'Cercado de Lima', 'Chaclacayo',
  'Chorrillos', 'Cieneguilla', 'Comas', 'El Agustino', 'Independencia', 'Jesús María',
  'La Molina', 'La Victoria', 'Lince', 'Los Olivos', 'Lurigancho-Chosica', 'Lurín',
  'Magdalena del Mar', 'Miraflores', 'Pachacámac', 'Pucusana', 'Pueblo Libre',
  'Puente Piedra', 'Punta Hermosa', 'Punta Negra', 'Rímac', 'San Bartolo', 'San Borja',
  'San Isidro', 'San Juan de Lurigancho', 'San Juan de Miraflores', 'San Luis',
  'San Martín de Porres', 'San Miguel', 'Santa Anita', 'Santa María del Mar',
  'Santa Rosa', 'Santiago de Surco', 'Surquillo', 'Villa El Salvador', 'Villa María del Triunfo',
]
const DISTRITOS_CALLAO = [
  'Bellavista', 'Callao', 'Carmen de la Legua Reynoso', 'La Perla', 'La Punta', 'Mi Perú', 'Ventanilla',
]
const TODOS_DISTRITOS_LIMA_CALLAO = new Set([...DISTRITOS_LIMA, ...DISTRITOS_CALLAO])

const PROVINCIAS_PERU = {
  'Amazonas': ['Bagua', 'Bongará', 'Chachapoyas', 'Condorcanqui', 'Luya', 'Rodríguez de Mendoza', 'Utcubamba'],
  'Áncash': ['Aija', 'Antonio Raymondi', 'Asunción', 'Bolognesi', 'Carhuaz', 'Carlos Fermín Fitzcarrald', 'Casma', 'Corongo', 'Huaraz', 'Huari', 'Huarmey', 'Huaylas', 'Mariscal Luzuriaga', 'Ocros', 'Pallasca', 'Pomabamba', 'Recuay', 'Santa', 'Sihuas', 'Yungay'],
  'Apurímac': ['Abancay', 'Andahuaylas', 'Antabamba', 'Aymaraes', 'Chincheros', 'Cotabambas', 'Grau'],
  'Arequipa': ['Arequipa', 'Camaná', 'Caravelí', 'Castilla', 'Caylloma', 'Condesuyos', 'Islay', 'La Unión'],
  'Ayacucho': ['Cangallo', 'Huamanga', 'Huanca Sancos', 'Huanta', 'La Mar', 'Lucanas', 'Parinacochas', 'Páucar del Sara Sara', 'Sucre', 'Víctor Fajardo', 'Vilcas Huamán'],
  'Cajamarca': ['Cajabamba', 'Cajamarca', 'Celendín', 'Chota', 'Contumazá', 'Cutervo', 'Hualgáyoc', 'Jaén', 'San Ignacio', 'San Marcos', 'San Miguel', 'San Pablo', 'Santa Cruz'],
  'Callao': ['Callao'],
  'Cusco': ['Acomayo', 'Anta', 'Calca', 'Canas', 'Canchis', 'Chumbivilcas', 'Cusco', 'Espinar', 'La Convención', 'Paruro', 'Paucartambo', 'Quispicanchi', 'Urubamba'],
  'Huancavelica': ['Acobamba', 'Angaraes', 'Castrovirreyna', 'Churcampa', 'Huancavelica', 'Huaytará', 'Tayacaja'],
  'Huánuco': ['Ambo', 'Dos de Mayo', 'Huacaybamba', 'Huamalíes', 'Huánuco', 'Lauricocha', 'Leoncio Prado', 'Marañón', 'Pachitea', 'Puerto Inca', 'Yarowilca'],
  'Ica': ['Chincha', 'Ica', 'Nasca', 'Palpa', 'Pisco'],
  'Junín': ['Chanchamayo', 'Chupaca', 'Concepción', 'Huancayo', 'Jauja', 'Junín', 'Satipo', 'Tarma', 'Yauli'],
  'La Libertad': ['Ascope', 'Bolívar', 'Chepén', 'Gran Chimú', 'Julcán', 'Otuzco', 'Pacasmayo', 'Pataz', 'Sánchez Carrión', 'Santiago de Chuco', 'Trujillo', 'Virú'],
  'Lambayeque': ['Chiclayo', 'Ferreñafe', 'Lambayeque'],
  'Lima': ['Barranca', 'Cajatambo', 'Canta', 'Cañete', 'Huaral', 'Huarochirí', 'Huaura', 'Lima', 'Oyón', 'Yauyos'],
  'Loreto': ['Alto Amazonas', 'Datem del Marañón', 'Loreto', 'Mariscal Ramón Castilla', 'Maynas', 'Putumayo', 'Requena', 'Ucayali'],
  'Madre de Dios': ['Manu', 'Tahuamanu', 'Tambopata'],
  'Moquegua': ['General Sánchez Cerro', 'Ilo', 'Mariscal Nieto'],
  'Pasco': ['Daniel Alcides Carrión', 'Oxapampa', 'Pasco'],
  'Piura': ['Ayabaca', 'Huancabamba', 'Morropón', 'Paita', 'Piura', 'Sechura', 'Sullana', 'Talara'],
  'Puno': ['Azángaro', 'Carabaya', 'Chucuito', 'El Collao', 'Huancané', 'Lampa', 'Melgar', 'Moho', 'Puno', 'San Antonio de Putina', 'San Román', 'Sandia', 'Yunguyo'],
  'San Martín': ['Bellavista', 'El Dorado', 'Huallaga', 'Lamas', 'Mariscal Cáceres', 'Moyobamba', 'Picota', 'Rioja', 'San Martín', 'Tocache'],
  'Tacna': ['Candarave', 'Jorge Basadre', 'Tacna', 'Tarata'],
  'Tumbes': ['Contralmirante Villar', 'Tumbes', 'Zarumilla'],
  'Ucayali': ['Atalaya', 'Coronel Portillo', 'Padre Abad', 'Purús'],
}
const DEPARTAMENTOS_PERU = Object.keys(PROVINCIAS_PERU)

const DISTRITOS_POR_PROVINCIA = {
  'Lima|Lima': DISTRITOS_LIMA,
  'Callao|Callao': DISTRITOS_CALLAO,
  'Arequipa|Arequipa': ['Alto Selva Alegre', 'Arequipa', 'Cayma', 'Cerro Colorado', 'Characato', 'Chiguata', 'Jacobo Hunter', 'José Luis Bustamante y Rivero', 'La Joya', 'Mariano Melgar', 'Miraflores', 'Mollebaya', 'Paucarpata', 'Pocsi', 'Polobaya', 'Quequeña', 'Sabandía', 'Sachaca', 'San Juan de Siguas', 'San Juan de Tarucani', 'Santa Isabel de Siguas', 'Santa Rita de Siguas', 'Socabaya', 'Tiabaya', 'Uchumayo', 'Vítor', 'Yanahuara', 'Yarabamba', 'Yura'],
  'La Libertad|Trujillo': ['El Porvenir', 'Florencia de Mora', 'Huanchaco', 'La Esperanza', 'Laredo', 'Moche', 'Poroto', 'Salaverry', 'Simbal', 'Trujillo', 'Víctor Larco Herrera'],
  'Lambayeque|Chiclayo': ['Cayaltí', 'Chiclayo', 'Chongoyape', 'Eten', 'Eten Puerto', 'José Leonardo Ortiz', 'La Victoria', 'Lagunas', 'Monsefú', 'Nueva Arica', 'Oyotún', 'Pátapo', 'Picsi', 'Pimentel', 'Pomalca', 'Pucalá', 'Reque', 'Santa Rosa', 'Saña', 'Tumán'],
  'Piura|Piura': ['Castilla', 'Catacaos', 'Cura Mori', 'El Tallán', 'La Arena', 'La Unión', 'Las Lomas', 'Piura', 'Tambo Grande', 'Veintiséis de Octubre'],
  'Cusco|Cusco': ['Ccorca', 'Cusco', 'Poroy', 'San Jerónimo', 'San Sebastián', 'Santiago', 'Saylla', 'Wanchaq'],
  'Junín|Huancayo': ['Carhuacallanga', 'Chacapampa', 'Chicche', 'Chilca', 'Chongos Alto', 'Chupuro', 'Colca', 'Cullhuas', 'El Tambo', 'Huacrapuquio', 'Hualhuas', 'Huancán', 'Huancayo', 'Huasicancha', 'Huayucachi', 'Ingenio', 'Pariahuanca', 'Pilcomayo', 'Pucará', 'Quichuay', 'Quilcas', 'San Agustín de Cajas', 'San Jerónimo de Tunán', 'Santo Domingo de Acobamba', 'Saño', 'Sapallanga', 'Sicaya', 'Viques'],
  'Ica|Ica': ['Ica', 'La Tinguiña', 'Los Aquijes', 'Ocucaje', 'Pachacútec', 'Parcona', 'Pueblo Nuevo', 'Salas', 'San José de Los Molinos', 'San Juan Bautista', 'Santiago', 'Subtanjalla', 'Tate', 'Yauca del Rosario'],
  'Ica|Chincha': ['Alto Larán', 'Chavín', 'Chincha Alta', 'Chincha Baja', 'El Carmen', 'Grocio Prado', 'Pueblo Nuevo', 'San Juan de Yanac', 'San Pedro de Huacarpana', 'Sunampe', 'Tambo de Mora'],
  'Ica|Pisco': ['Huancano', 'Humay', 'Independencia', 'Paracas', 'Pisco', 'San Andrés', 'San Clemente', 'Túpac Amaru Inca'],
  'Áncash|Santa': ['Cáceres del Perú', 'Chimbote', 'Coishco', 'Macate', 'Moro', 'Nepeña', 'Nuevo Chimbote', 'Samanco', 'Santa'],
  'Áncash|Huaraz': ['Cochabamba', 'Colcabamba', 'Huanchay', 'Huaraz', 'Independencia', 'Jangas', 'La Libertad', 'Olleros', 'Pampas Grande', 'Pariacoto', 'Pira', 'Tarica'],
  'Tacna|Tacna': ['Alto de la Alianza', 'Calana', 'Ciudad Nueva', 'Coronel Gregorio Albarracín Lanchipa', 'Inclán', 'La Yarada-Los Palos', 'Pachía', 'Palca', 'Pocollay', 'Sama', 'Tacna'],
  'Loreto|Maynas': ['Alto Nanay', 'Belén', 'Fernando Lores', 'Indiana', 'Iquitos', 'Las Amazonas', 'Mazan', 'Napo', 'Punchana', 'San Juan Bautista', 'Torres Causana'],
  'Ucayali|Coronel Portillo': ['Callería', 'Campoverde', 'Iparía', 'Manantay', 'Masisea', 'Nueva Requena', 'Yarinacocha'],
  'Puno|Puno': ['Acora', 'Amantaní', 'Atuncolla', 'Capachica', 'Chucuito', 'Coata', 'Huata', 'Mañazo', 'Paucarcolla', 'Pichacani', 'Platería', 'Puno', 'San Antonio', 'Tiquillaca', 'Vilque'],
  'Puno|San Román': ['Cabana', 'Cabanillas', 'Caracoto', 'Juliaca', 'San Miguel'],
  'Cajamarca|Cajamarca': ['Asunción', 'Cajamarca', 'Chetilla', 'Cospán', 'Encañada', 'Jesús', 'Llacanora', 'Los Baños del Inca', 'Magdalena', 'Matara', 'Namora', 'San Juan'],
  'Ayacucho|Huamanga': ['Acocro', 'Acos Vinchos', 'Andrés Avelino Cáceres Dorregaray', 'Ayacucho', 'Carmen Alto', 'Chiara', 'Jesús Nazareno', 'Ocros', 'Pacaycasa', 'Quinua', 'San José de Ticllas', 'San Juan Bautista', 'Santiago de Pischa', 'Socos', 'Tambillo', 'Vinchos'],
  'Huánuco|Huánuco': ['Amarilis', 'Chinchao', 'Churubamba', 'Huánuco', 'Margos', 'Pillco Marca', 'Quisqui', 'San Francisco de Cayrán', 'San Pablo de Pillao', 'San Pedro de Chaulán', 'Santa María del Valle', 'Yacus', 'Yarumayo'],
  'San Martín|San Martín': ['Alberto Leveau', 'Cacatachi', 'Chazuta', 'Chipurana', 'El Porvenir', 'Huimbayoc', 'Juan Guerra', 'La Banda de Shilcayo', 'Morales', 'Papaplaya', 'San Antonio', 'Sauce', 'Shapaja', 'Tarapoto'],
  'San Martín|Moyobamba': ['Calzada', 'Habana', 'Jepelacio', 'Moyobamba', 'Soritor', 'Yantaló'],
  'Tumbes|Tumbes': ['Corrales', 'La Cruz', 'Pampas de Hospital', 'San Jacinto', 'San Juan de la Virgen', 'Tumbes'],
  'Moquegua|Mariscal Nieto': ['Carumas', 'Cuchumbaya', 'Moquegua', 'Samegua', 'San Antonio', 'San Cristóbal', 'Torata'],
  'Moquegua|Ilo': ['El Algarrobal', 'Ilo', 'Pacocha'],
  'Madre de Dios|Tambopata': ['Inambari', 'Laberinto', 'Las Piedras', 'Tambopata'],
  'Lima|Cañete': ['Asia', 'Calango', 'Cerro Azul', 'Chilca', 'Coayllo', 'Imperial', 'Lunahuaná', 'Mala', 'Nuevo Imperial', 'Pacarán', 'Quilmaná', 'San Antonio', 'San Luis', 'San Vicente de Cañete', 'Santa Cruz de Flores', 'Zúñiga'],
  'Lima|Huaral': ['Atavillos Alto', 'Atavillos Bajo', 'Aucallama', 'Chancay', 'Huaral', 'Ihuarí', 'Lampián', 'Pacaraos', 'San Miguel de Acos', 'Santa Cruz de Andamarca', 'Sumbilca', 'Veintisiete de Noviembre'],
  'Lima|Huaura': ['Ámbar', 'Caleta de Carquín', 'Checras', 'Huacho', 'Hualmay', 'Huaura', 'Leoncio Prado', 'Paccho', 'Santa Leonor', 'Santa María', 'Sayán', 'Végueta'],
  'Lima|Barranca': ['Barranca', 'Paramonga', 'Pativilca', 'Supe', 'Supe Puerto'],
  'Apurímac|Abancay': ['Abancay', 'Chacoche', 'Circa', 'Curahuasi', 'Huanipaca', 'Lambrama', 'Pichirhua', 'San Pedro de Cachora', 'Tamburco'],
  'Apurímac|Andahuaylas': ['Andahuaylas', 'Andarapa', 'Chiara', 'Huancarama', 'Huancaray', 'Huayana', 'José María Arguedas', 'Kaquiabamba', 'Kishuará', 'Pacobamba', 'Pacucha', 'Pampachiri', 'Pomacocha', 'San Antonio de Cachi', 'San Jerónimo', 'San Miguel de Chaccrampa', 'Santa María de Chicmo', 'Talavera', 'Tumay Huaraca', 'Turpo'],
  'Huancavelica|Huancavelica': ['Acobambilla', 'Acoria', 'Ascensión', 'Conayca', 'Cuenca', 'Huachocolpa', 'Huancavelica', 'Huando', 'Huayllahuara', 'Izcuchaca', 'Laria', 'Manta', 'Mariscal Cáceres', 'Moya', 'Nuevo Occoro', 'Palca', 'Pilchaca', 'Vilca', 'Yauli'],
  'Pasco|Pasco': ['Chaupimarca', 'Huachón', 'Huariaca', 'Huayllay', 'Ninacaca', 'Pallanchacra', 'Paucartambo', 'San Francisco de Asís de Yarusyacán', 'Simón Bolívar', 'Ticlacayán', 'Tinyahuarco', 'Vicco', 'Yanacancha'],
  'Amazonas|Chachapoyas': ['Asunción', 'Balsas', 'Chachapoyas', 'Cheto', 'Chiliquín', 'Chuquibamba', 'Granada', 'Huancas', 'La Jalca', 'Leimebamba', 'Levanto', 'Magdalena', 'Mariscal Castilla', 'Molinopampa', 'Montevideo', 'Olleros', 'Quinjalca', 'San Francisco de Daguas', 'San Isidro de Maino', 'Soloco', 'Sonche'],
}

const parsearCiudadDestino = (valor) => {
  const txt = String(valor ?? '').trim()
  if (!txt) return { departamento: '', provincia: '', distrito: '' }
  const partes = txt.split(',').map((s) => s.trim()).filter(Boolean)
  if (partes.length >= 3) {
    const depMatch = DEPARTAMENTOS_PERU.find((d) => sinTildes(d) === sinTildes(partes[partes.length - 1]))
    if (depMatch) {
      const provTxt = partes[partes.length - 2]
      const provMatch = PROVINCIAS_PERU[depMatch].find((pr) => sinTildes(pr) === sinTildes(provTxt))
      return { departamento: depMatch, provincia: provMatch ?? provTxt, distrito: partes.slice(0, -2).join(', ') }
    }
  }
  if (partes.length === 2) {
    const depMatch = DEPARTAMENTOS_PERU.find((d) => sinTildes(d) === sinTildes(partes[1]))
    if (depMatch) {
      const provMatch = PROVINCIAS_PERU[depMatch].find((pr) => sinTildes(pr) === sinTildes(partes[0]))
      return { departamento: depMatch, provincia: provMatch ?? partes[0], distrito: '' }
    }
  }
  for (const [dep, provs] of Object.entries(PROVINCIAS_PERU)) {
    const provMatch = provs.find((pr) => sinTildes(pr) === sinTildes(txt))
    if (provMatch) return { departamento: dep, provincia: provMatch, distrito: '' }
    if (sinTildes(dep) === sinTildes(txt)) return { departamento: dep, provincia: provs[0] ?? '', distrito: '' }
  }
  return { departamento: '', provincia: txt, distrito: '' }
}

const armarCiudadDestino = (distrito, provincia, departamento) =>
  [distrito, provincia, departamento].map((s) => String(s ?? '').trim()).filter(Boolean).join(', ')

function SelectDistrito({ value, onChange, disabled, required }) {
  const extra = value && !TODOS_DISTRITOS_LIMA_CALLAO.has(value) ? value : ''
  return (
    <select className={IN} disabled={disabled} required={required} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Selecciona un distrito…</option>
      {extra && <option value={extra}>{extra}</option>}
      <optgroup label="Lima Metropolitana">
        {DISTRITOS_LIMA.map((d) => <option key={d} value={d}>{d}</option>)}
      </optgroup>
      <optgroup label="Callao">
        {DISTRITOS_CALLAO.map((d) => <option key={d} value={d}>{d}</option>)}
      </optgroup>
    </select>
  )
}

function SelectDestinoProvincia({ value, onChange, disabled, required, idPrefijo = 'prov' }) {
  const { departamento, provincia, distrito } = parsearCiudadDestino(value)
  const provincias = departamento ? (PROVINCIAS_PERU[departamento] ?? []) : []
  const extraProv = provincia && !provincias.includes(provincia) ? provincia : ''
  const clave = departamento && provincia ? `${departamento}|${provincia}` : ''
  const distritos = clave ? (DISTRITOS_POR_PROVINCIA[clave] ?? []) : []
  const listId = `lista-distritos-${idPrefijo}`

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <select
        className={IN}
        disabled={disabled}
        required={required}
        value={departamento}
        onChange={(e) => {
          const dep = e.target.value
          const primera = dep ? (PROVINCIAS_PERU[dep]?.[0] ?? '') : ''
          onChange(armarCiudadDestino('', primera, dep))
        }}
      >
        <option value="">Depto. / Región…</option>
        {DEPARTAMENTOS_PERU.map((d) => <option key={d} value={d}>{d}</option>)}
      </select>
      <select
        className={IN}
        disabled={disabled || !departamento}
        required={required}
        value={provincia}
        onChange={(e) => onChange(armarCiudadDestino('', e.target.value, departamento))}
      >
        <option value="">Provincia…</option>
        {extraProv && <option value={extraProv}>{extraProv}</option>}
        {provincias.map((pr) => <option key={pr} value={pr}>{pr}</option>)}
      </select>
      <div>
        <input
          className={IN}
          list={distritos.length ? listId : undefined}
          disabled={disabled || !provincia}
          placeholder="Distrito (opcional)…"
          value={distrito}
          onChange={(e) => onChange(armarCiudadDestino(e.target.value, provincia, departamento))}
        />
        {distritos.length > 0 && (
          <datalist id={listId}>
            {distritos.map((d) => <option key={d} value={d} />)}
          </datalist>
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------- */
/*  Generador de código de barras (Code 39 en SVG, sin dependencias)       */
/* ---------------------------------------------------------------------- */
const CODE39 = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
  'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
  'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
  'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
  'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
}
const svgCodigoBarras = (texto, alto = 56) => {
  const limpio = String(texto ?? '').toUpperCase().replace(/[^0-9A-Z\-.\s]/g, '').trim() || 'VALKAT'
  const seq = `*${limpio}*`
  const angosto = 2
  const ancho = 5
  let x = 8
  const barras = []
  for (const ch of seq) {
    const patron = CODE39[ch]
    if (!patron) continue
    for (let i = 0; i < patron.length; i++) {
      const w = patron[i] === 'w' ? ancho : angosto
      if (i % 2 === 0) barras.push(`<rect x="${x}" y="0" width="${w}" height="${alto}" fill="#2b2424"/>`)
      x += w
    }
    x += angosto
  }
  const totalW = x + 8
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${alto}" style="width:100%;max-width:300px;height:${alto}px;display:block;margin:0 auto">${barras.join('')}</svg>`
}

/* ---------------------------------------------------------------------- */
/*  Plantillas HTML de tickets de despacho (Lima/Motorizado y Provincia)   */
/* ---------------------------------------------------------------------- */
const LOGO_CAJA_SVG = (w = 54, h = 48) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 64 56" fill="none">
  <ellipse cx="32" cy="18" rx="16" ry="13" stroke="#1d5fa7" stroke-width="2.5" fill="#fff"/>
  <path d="M16 18h32M32 5v26M21 11c3.5 2 18.5 2 22 0M21 25c3.5-2 18.5-2 22 0" stroke="#1d5fa7" stroke-width="1.6"/>
  <polygon points="32,26 52,18 59,26 39,34" fill="#1d5fa7" stroke="#fff" stroke-width="1.2"/>
  <polygon points="32,26 12,18 5,26 25,34" fill="#1d5fa7" stroke="#fff" stroke-width="1.2"/>
  <polygon points="12,30 32,38 32,54 12,46" fill="#236bb5"/>
  <polygon points="52,30 32,38 32,54 52,46" fill="#154d8a"/>
</svg>`

const MOTO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="72" viewBox="0 0 96 84" fill="none">
  <rect x="8" y="8" width="44" height="66" rx="6" fill="#e2e8f0" stroke="#334155" stroke-width="2.5" transform="rotate(-7 30 41)"/>
  <rect x="13" y="15" width="34" height="50" rx="2" fill="#f8fafc" transform="rotate(-7 30 41)"/>
  <path d="M25 22c-6 0-10 4.5-10 10 0 7.5 10 16 10 16s10-8.5 10-16c0-5.5-4-10-10-10z" fill="#3b82f6"/>
  <circle cx="25" cy="32" r="4" fill="#fff"/>
  <rect x="29" y="45" width="19" height="17" rx="2" fill="#1d5fa7" stroke="#0f172a" stroke-width="1.2"/>
  <circle cx="62" cy="35" r="5.5" fill="#f1c27d"/>
  <path d="M56 33c0-4 3-6.5 6.5-6.5s6 2 6.5 5H56z" fill="#2563eb"/>
  <path d="M53 43c2-3 8-4 13-1l8 9-5 4-6-6v12h-11V43z" fill="#2563eb"/>
  <path d="M44 66c0-6 5-9 12-9h15c5 0 9 3 9 9H44z" fill="#1e88e5"/>
  <circle cx="49" cy="68" r="7" fill="#334155"/><circle cx="49" cy="68" r="3" fill="#cbd5e1"/>
  <circle cx="77" cy="68" r="7" fill="#334155"/><circle cx="77" cy="68" r="3" fill="#cbd5e1"/>
</svg>`

const CAMION_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="84" height="58" viewBox="0 0 110 72" fill="none">
  <rect x="2" y="10" width="22" height="5" rx="2" fill="#1e293b"/>
  <rect x="6" y="19" width="18" height="5" rx="2" fill="#1e293b"/>
  <rect x="10" y="28" width="14" height="5" rx="2" fill="#1e293b"/>
  <rect x="14" y="37" width="10" height="5" rx="2" fill="#1e293b"/>
  <rect x="24" y="8" width="44" height="44" rx="4" fill="#0b6e7f"/>
  <path d="M68 20h21l11 16v16H68V20z" fill="#1e3a8a"/>
  <path d="M74 25h12l8 11H74V25z" fill="#a7f3d0"/>
  <circle cx="40" cy="54" r="9" fill="#334155"/><circle cx="40" cy="54" r="4.5" fill="#94a3b8"/>
  <circle cx="84" cy="54" r="9" fill="#334155"/><circle cx="84" cy="54" r="4.5" fill="#94a3b8"/>
</svg>`

const ICON_TIKTOK = `<span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#000;color:#fff;font-size:11px;font-weight:900;vertical-align:middle;margin-right:3px">♪</span>`
const ICON_FB = `<span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:#1877f2;color:#fff;font-size:12px;font-weight:900;vertical-align:middle;margin-right:3px">f</span>`
const ICON_IG = `<span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:linear-gradient(135deg,#f58529,#dd2a7b,#8134af);color:#fff;font-size:10px;font-weight:900;vertical-align:middle;margin-right:3px">◎</span>`
const ICON_WA = `<span style="display:inline-flex;align-items:center;justify-content:center;width:19px;height:19px;border-radius:50%;background:#22c55e;color:#fff;font-size:11px;font-weight:900;vertical-align:middle;margin-right:4px">☎</span>`

const estilosTicket = (altoMm = 145) => `
  @page { size: 100mm ${altoMm}mm; margin: 4mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; padding: 12px; font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; display: flex; flex-direction: column; align-items: center; }
  .acciones { display: none; }
  .acciones button { padding: 8px 16px; border: none; border-radius: 8px; background: #0f5a73; color: #fff; font-weight: 700; cursor: pointer; font-size: 13px; }
  .acciones .sec { background: #e5e7eb; color: #111; }
  @media print { .acciones { display: none; } body { padding: 0; } }
`

const generarHtmlTicket = (p, { nombreLocal, nombreProducto = {} }) => {
  const num = numeroPedido(p)
  const itemsTicket = (p.pedido_items ?? []).filter((i) => Number(i.cantidad) > 0)
  // La hoja crece según la cantidad de productos para que la zona de recorte no pase a otra página
  const estilos = estilosTicket(145 + (itemsTicket.length ? 16 + itemsTicket.length * 6 : 0))
  const quien = (p.destinatario || p.cliente_nombre || '').trim()
  const cel = (p.cliente_telefono || '').trim()
  // Zona para recortar con la lista de productos del pedido
  const recorte = itemsTicket.length ? `<div style="width:360px;margin-top:12px;page-break-inside:avoid">
  <div style="display:flex;align-items:center;gap:6px;color:#444;font-size:15px;line-height:1">
    <span>✂</span><span style="flex:1;border-top:2px dashed #444"></span>
  </div>
  <div style="margin-top:6px;font-size:11px;font-weight:900;color:#0f5a73">${esc(num)}${quien ? ` · ${esc(quien)}` : ''}${p.fecha_envio ? ` · Envío ${esc(textoFechaEnvio(p.fecha_envio))}` : ''}</div>
  <ul style="list-style:none;margin:4px 0 0;padding:0;font-size:12px;font-weight:700;color:#111">
    ${itemsTicket.map((i) => `<li style="display:flex;gap:6px;padding:2px 0;border-bottom:1px dotted #bbb"><span style="min-width:30px;font-weight:900">${esc(i.cantidad)} ×</span><span style="flex:1;word-break:break-word">${esc(nombreProducto[i.producto_id] ?? 'Producto')}</span></li>`).join('')}
  </ul>
</div>` : ''
  const barcode = svgCodigoBarras(p.tipo_entrega === 'provincia' && p.guia ? p.guia : num, 54)
  const footer = `<div style="text-align:center;margin-top:4px;font-weight:800;color:#0f5a73;line-height:1.15">
    <div style="font-size:15px">RUC: 20610756957</div>
    <div style="font-size:13px">IMPORTACIONES ADRIELITO E.I.R.L.</div>
  </div>`

  if (p.tipo_entrega === 'motorizado') {
    const destinoLinea = [p.distrito, p.direccion].filter(Boolean).join(' — ')
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket ${num} — Lima</title>
<style>${estilos}</style></head><body>
<div class="acciones"><button onclick="window.print()">Imprimir ticket</button><button class="sec" onclick="window.close()">Cerrar</button></div>
<div style="width:360px;border:5px solid #0f5a73;border-radius:10px;padding:10px 12px 12px;background:#fff">
  <div style="display:flex;align-items:center;justify-content:center;gap:6px">
    <div style="flex:0 0 84px">${MOTO_SVG}</div>
    <div style="flex:1;text-align:center">
      <div style="display:flex;align-items:center;justify-content:center;gap:6px">
        ${LOGO_CAJA_SVG(46, 40)}
        <span style="font-size:34px;font-weight:900;letter-spacing:-1px;line-height:1">
          <span style="color:#1d5fa7">VAL</span><span style="color:#14b8b8">KAT</span>
        </span>
      </div>
      <div style="font-size:11.5px;font-weight:800;margin-top:2px;color:#111">ENVIOS A NIVEL NACIONAL</div>
      <div style="font-size:10.5px;font-weight:800;color:#111">SÍGUENOS EN NUESTRAS REDES SOCIALES:</div>
    </div>
  </div>
  <div style="display:flex;justify-content:center;gap:10px;font-size:10px;font-weight:800;margin-top:5px;color:#111">
    <span>${ICON_TIKTOK}VALKATSTORE</span>
    <span>${ICON_FB}VALKATSTORE</span>
    <span>${ICON_IG}VALKATSTORE</span>
  </div>
  <div style="text-align:center;font-size:11.5px;font-weight:800;margin-top:5px;color:#111">
    ${ICON_WA}973-229-089 &nbsp; 919-467-374 &nbsp; 919-467-291
  </div>
  <div style="text-align:center;font-size:9px;font-weight:700;font-style:italic;margin-top:4px;color:#111">
    TIENDA FISICA EN CC. MULTICENTRO SANTA CLARA - PUESTO R1 &nbsp; ATE-LIMA
  </div>
  <hr style="border:none;border-top:2px solid #222;margin:8px 0">
  <div style="text-align:center;min-height:66px;display:flex;flex-direction:column;justify-content:center">
    <div style="font-size:13px;font-weight:900;letter-spacing:0.3px">DESTINATARIO:</div>
    <div style="font-size:17px;font-weight:800;margin-top:4px;word-break:break-word">${esc(quien) || '&nbsp;'}</div>
  </div>
  <hr style="border:none;border-top:2px solid #222;margin:8px 0">
  <div style="text-align:center;min-height:76px;display:flex;flex-direction:column;justify-content:center">
    <div style="font-size:13px;font-weight:900;letter-spacing:0.3px">DESTINO:</div>
    <div style="font-size:15px;font-weight:800;margin-top:4px;word-break:break-word">${esc(destinoLinea) || '&nbsp;'}</div>
    ${p.referencia ? `<div style="font-size:11.5px;color:#333;margin-top:2px">Ref.: ${esc(p.referencia)}</div>` : ''}
  </div>
  <hr style="border:none;border-top:2px solid #222;margin:8px 0">
  <div style="text-align:center;min-height:54px;display:flex;flex-direction:column;justify-content:center">
    <div style="font-size:13px;font-weight:900;letter-spacing:0.3px">CELULAR:</div>
    <div style="font-size:19px;font-weight:900;margin-top:3px;letter-spacing:0.5px">${esc(cel) || '&nbsp;'}</div>
  </div>
  <hr style="border:none;border-top:1.5px solid #444;margin:8px 0 6px">
  ${barcode}
  <div style="text-align:center;font-size:10px;font-weight:700;color:#444;margin-top:2px">${esc(num)}${p.motorizado ? ` · Motorizado: ${esc(p.motorizado)}` : ''}</div>
  ${footer}
</div>${recorte}</body></html>`
  }

  if (p.tipo_entrega === 'provincia') {
    const dni = (p.destinatario_doc || '').trim()
    const destino = (p.ciudad_destino || '').trim()
    const extraAg = [p.agencia, p.guia ? `Orden ${p.guia}` : ''].filter(Boolean).join(' · ')
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket ${num} — Provincia</title>
<style>${estilos}</style></head><body>
<div class="acciones"><button onclick="window.print()">Imprimir ticket</button><button class="sec" onclick="window.close()">Cerrar</button></div>
<div style="width:360px;border:3px solid #0f5a73;border-radius:10px;padding:12px 14px 12px;background:#fff">
  <div style="text-align:center;font-size:28px;font-weight:900;color:#2563eb;letter-spacing:0.5px;line-height:1">VALKAT STORE</div>
  <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
    <div style="flex:0 0 84px">${CAMION_SVG}</div>
    <div style="flex:1;text-align:center;font-size:11px;font-weight:800;line-height:1.35;color:#111">
      <div>ENVIOS A NIVEL NACIONAL</div>
      <div>SÍGUENOS EN NUESTRAS REDES SOCIALES:</div>
      <div>TIK TOK, FACEBOOK E INSTAGRAM</div>
      <div style="margin-top:2px;font-size:12px">WHATSAPP: 973 229 089</div>
    </div>
  </div>
  <hr style="border:none;border-top:2px solid #222;margin:10px 0 8px">
  <div style="display:flex;min-height:86px">
    <div style="flex:1;padding-right:8px;text-align:center;border-right:2px solid #222;display:flex;flex-direction:column;justify-content:flex-start">
      <div style="font-size:13px;font-weight:900;color:#0f5a73">DESTINATARIO:</div>
      <div style="font-size:15px;font-weight:800;margin-top:10px;word-break:break-word">${esc(quien) || '&nbsp;'}</div>
    </div>
    <div style="flex:0 0 135px;padding-left:8px;text-align:center;display:flex;flex-direction:column;justify-content:flex-start">
      <div style="font-size:13px;font-weight:900;color:#0f5a73">DNI:</div>
      <div style="font-size:16px;font-weight:900;margin-top:10px;letter-spacing:0.5px">${esc(dni) || '&nbsp;'}</div>
    </div>
  </div>
  <hr style="border:none;border-top:2px solid #222;margin:8px 0 12px">
  <div style="width:144px;height:144px;margin:0 auto;background:linear-gradient(135deg,#1d5fa7,#10b2b5);border-radius:6px;display:flex;align-items:center;justify-content:center">
    <div style="width:128px;height:128px;background:#fff;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center">
      ${LOGO_CAJA_SVG(42, 36)}
      <div style="font-size:21px;font-weight:900;line-height:1;margin-top:2px">
        <span style="color:#1d5fa7">VAL</span><span style="color:#14b8b8">KAT</span>
      </div>
      <div style="margin-top:3px;background:#a1a1aa;color:#fff;font-size:9px;font-weight:800;letter-spacing:1.2px;padding:1px 8px;border-radius:3px">STORE</div>
    </div>
  </div>
  <hr style="border:none;border-top:2px solid #222;margin:12px 0 8px">
  <div style="display:flex;min-height:66px">
    <div style="flex:1;padding-right:8px;text-align:center;border-right:2px solid #222">
      <div style="font-size:13px;font-weight:900;color:#0f5a73">DESTINO:</div>
      <div style="font-size:13.5px;font-weight:800;margin-top:6px;word-break:break-word">${esc(destino) || '&nbsp;'}</div>
      ${extraAg ? `<div style="font-size:10px;color:#444;margin-top:2px">${esc(extraAg)}</div>` : ''}
    </div>
    <div style="flex:0 0 135px;padding-left:8px;text-align:center">
      <div style="font-size:13px;font-weight:900;color:#0f5a73">CELULAR:</div>
      <div style="font-size:16px;font-weight:900;margin-top:8px;letter-spacing:0.5px">${esc(cel) || '&nbsp;'}</div>
    </div>
  </div>
  <hr style="border:none;border-top:1.5px solid #444;margin:8px 0 6px">
  ${barcode}
  <div style="text-align:center;font-size:10px;font-weight:700;color:#444;margin-top:2px">${esc(num)}${p.guia ? ` · Orden ${esc(p.guia)}` : ''}</div>
  ${footer}
</div>${recorte}</body></html>`
  }

  // Recojo en tienda
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket ${num} — Recojo</title>
<style>${estilos}</style></head><body>
<div class="acciones"><button onclick="window.print()">Imprimir ticket</button><button class="sec" onclick="window.close()">Cerrar</button></div>
<div style="width:360px;border:4px solid #0f5a73;border-radius:10px;padding:12px 14px;background:#fff;text-align:center">
  <div style="font-size:26px;font-weight:900;line-height:1"><span style="color:#1d5fa7">VAL</span><span style="color:#14b8b8">KAT</span> <span style="font-size:16px;color:#555">STORE</span></div>
  <div style="font-size:12px;font-weight:800;margin-top:4px;color:#0f5a73">RECOJO EN TIENDA · ${esc(num)}</div>
  <hr style="border:none;border-top:2px solid #222;margin:10px 0">
  <div style="font-size:12px;font-weight:900">DESTINATARIO:</div>
  <div style="font-size:17px;font-weight:800;margin:4px 0 10px">${esc(quien)}</div>
  <div style="font-size:12px;font-weight:900">LOCAL:</div>
  <div style="font-size:15px;font-weight:800;margin:4px 0 10px">${esc(nombreLocal[p.local_origen_id] ?? 'Tienda')}</div>
  ${cel ? `<div style="font-size:12px;font-weight:900">CELULAR:</div><div style="font-size:17px;font-weight:900;margin:4px 0 8px">${esc(cel)}</div>` : ''}
  <hr style="border:none;border-top:1.5px solid #444;margin:8px 0 6px">
  ${barcode}
  ${footer}
</div>${recorte}</body></html>`
}

const SELECT_PEDIDO = '*, pedido_items(producto_id, cantidad, precio_unitario), pedido_pagos(id, monto, concepto, medio, recibido_por, operacion, estado, nota, motivo_rechazo, created_at)'
const INBASE = 'rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600 transition disabled:bg-zinc-50 disabled:text-zinc-500'
const IN = `w-full ${INBASE}`

// Botones: una sola escala. Verde = avanzar/confirmar, oscuro = guardar, contorno = secundario
const BTN = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50'
const BTN_SM = '!px-2.5 !py-1 !text-xs'
const BTN_PRIMARY = `${BTN} bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 focus-visible:ring-emerald-600`
const BTN_DARK = `${BTN} bg-zinc-900 text-white hover:bg-zinc-800 focus-visible:ring-zinc-900`
const BTN_OUTLINE = `${BTN} border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 focus-visible:ring-zinc-400`
// Etiquetas de estado (pagos, comprobante, agencia…)
const CHIP = 'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset'
const ICONOS_TIPO = { motorizado: Bike, provincia: Package, recojo: Store }

function Seccion({ titulo, children }) {
  return (
    <section className="space-y-3">
      <h4 className="border-b border-zinc-200 pb-1.5 text-sm font-semibold text-zinc-900">{titulo}</h4>
      {children}
    </section>
  )
}


/* ---------------------------------------------------------------------- */
/*  Modal de vista previa e impresión (no lo bloquea el navegador)          */
/* ---------------------------------------------------------------------- */
function TicketModal({ html, titulo, onCerrar }) {
  const iframeRef = useRef(null)

  const imprimir = () => {
    const win = iframeRef.current?.contentWindow
    if (!win) return
    win.focus()
    win.print()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-800">
            <Printer className="h-4 w-4 text-zinc-500" />
            <span>{titulo}</span>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar vista previa" className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-auto bg-zinc-100 p-3">
          <iframe
            ref={iframeRef}
            title={titulo}
            srcDoc={html}
            className="mx-auto block h-[600px] w-[390px] max-w-full rounded-lg border border-zinc-200 bg-white shadow-sm"
          />
        </div>
        <div className="flex justify-end gap-2 border-t border-zinc-200 bg-white px-4 py-3">
          <button type="button" onClick={onCerrar} className={BTN_OUTLINE}>
            Cerrar
          </button>
          <button type="button" onClick={imprimir} className={BTN_DARK}>
            <Printer className="h-4 w-4" />Imprimir
          </button>
        </div>
      </div>
    </div>
  )
}

function Campo({ etiqueta, className = '', children }) {
  return (
    <label className={`block text-xs font-medium text-zinc-600 ${className}`}>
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
    <div className="rounded-lg border border-dashed border-zinc-300 bg-white p-4">
      <p className="mb-2 text-sm font-semibold text-zinc-900">Guía de la agencia</p>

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
            <label className="block text-xs font-medium text-zinc-600">N.º de orden
              <input className={`${IN} mt-1 font-normal`} value={lectura.guia} inputMode="numeric"
                onChange={(e) => setLectura({ ...lectura, guia: e.target.value })} />
            </label>
            <label className="block text-xs font-medium text-zinc-600">Código de orden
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
            <button type="button" onClick={() => setLectura(null)} className={BTN_OUTLINE}>Cancelar</button>
            <button type="button" disabled={guardando} onClick={guardar}
              className={BTN_PRIMARY}>
              {lectura.guia.trim() || lectura.codigo.trim() ? 'Guardar en el pedido' : 'Adjuntar sin datos'}
            </button>
          </div>
        </div>
      )}

      {puedeEditar && !lectura && (
        <label className={`${BTN_DARK} ${BTN_SM} mt-2 cursor-pointer`}>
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
  por_confirmar: ['Por confirmar', 'bg-amber-50 text-amber-800 ring-amber-200'],
  confirmado: ['Confirmado', 'bg-emerald-50 text-emerald-700 ring-emerald-200'],
  rechazado: ['Rechazado', 'bg-red-50 text-red-700 ring-red-200'],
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
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-zinc-900">Pagos</p>
        <p className="text-xs tabular-nums text-zinc-600">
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
              <span className={`${CHIP} ${color}`}>{etiqueta}</span>
              {esAdmin && x.estado === 'por_confirmar' && (
                <>
                  <button type="button" disabled={ocupado} onClick={() => llamar('confirmar_pagos', { p_pagos: [x.id] })}
                    className={`${BTN_PRIMARY} ${BTN_SM}`}>
                    {x.recibido_por === 'motorizado' ? 'Confirmar rendición' : 'Confirmar pago'}
                  </button>
                  <button type="button" disabled={ocupado} onClick={() => rechazar(x)} className="text-xs font-semibold text-red-600 hover:underline">Rechazar</button>
                </>
              )}
            </li>
          )
        })}
      </ul>

      {/* En un pedido entregado solo se ofrece si aún falta registrar algún pago */}
      {!cerrado && !abierto && !(p.estado === 'entregado' && r.porCobrar < 0.01) && (
        <button type="button" onClick={abrir} className={`${BTN_DARK} ${BTN_SM} mt-3`}>
          <Plus className="h-3.5 w-3.5" />Registrar pago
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
            <button type="button" onClick={() => setAbierto(false)} className={BTN_OUTLINE}>Cancelar</button>
            <button disabled={ocupado} className={BTN_PRIMARY}>Guardar pago</button>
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
    <details open className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-amber-900">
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
                  className={`${BTN_PRIMARY} ${BTN_SM}`}>Confirmar</button>
                <button type="button" disabled={ocupado} onClick={() => rechazar(x)} className="text-xs font-semibold text-red-600 hover:underline">Rechazar</button>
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
                className={`${BTN_PRIMARY} ${BTN_SM}`}>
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

// Recuadro de solo lectura "Etiqueta: valor". Si el valor está vacío no se dibuja nada,
// salvo que el dato se complete después de crear el pedido (editable): entonces muestra el campo para llenarlo.
function Dato({ etiqueta, valor, className = '', editable = false, value, onChange, list }) {
  const lleno = String(valor ?? '').trim() !== ''
  if (lleno) {
    return (
      <div className={`min-w-0 ${className}`}>
        <p className="text-xs text-zinc-500">{etiqueta}</p>
        <p className="mt-0.5 break-words text-sm font-medium text-zinc-900">{valor}</p>
      </div>
    )
  }
  if (!editable) return null
  return (
    <Campo etiqueta={etiqueta} className={className}>
      <input className={IN} list={list} value={value} onChange={onChange} />
    </Campo>
  )
}

// Boleta o factura del pedido: se pide al crear (o después) y aquí solo se guarda el documento que se emitió fuera del sistema
function ComprobanteVenta({ supabase, p, onError, onRefrescar }) {
  const [numero, setNumero] = useState('')
  const [archivo, setArchivo] = useState(null)
  const [trabajando, setTrabajando] = useState(false)
  const [reemplazando, setReemplazando] = useState(false)
  const activo = !['cancelado', 'devuelto'].includes(p.estado)
  const registrado = !!p.comprobante_ruta
  const tipo = tipoComprobante(p)
  const nombreTipo = COMPROBANTES[tipo]

  const pedir = async (tipo) => {
    let doc = null
    let razon = null
    if (tipo === 'factura') {
      doc = window.prompt('RUC para la factura (11 dígitos):')?.trim()
      if (!doc) return
      razon = window.prompt('Razón social:')?.trim()
      if (!razon) return
    }
    setTrabajando(true)
    const { error } = await supabase.rpc('pedir_comprobante_pedido', { p_pedido: p.id, p_tipo: tipo, p_doc: doc, p_razon: razon })
    setTrabajando(false)
    if (error) return onError(traducirError(error.message))
    onRefrescar?.()
  }

  const guardar = async () => {
    if (!archivo) return onError('Selecciona el archivo de la boleta o factura.')
    if (!numero.trim()) return onError('Escribe la serie y número del comprobante (ej. B001-123).')
    if (archivo.size > 10 * 1024 * 1024) return onError('El archivo pesa más de 10 MB.')
    setTrabajando(true)
    const ruta = `pedidos/${p.id}/${tipo}-${Date.now()}-${archivo.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
    const { error: errSubida } = await supabase.storage.from('comprobantes').upload(ruta, archivo, { contentType: archivo.type || undefined })
    if (errSubida) { setTrabajando(false); return onError('No se pudo subir el archivo: ' + errSubida.message) }
    const { error } = await supabase.rpc('registrar_comprobante_pedido', {
      p_pedido: p.id, p_numero: numero.trim(), p_ruta: ruta, p_nombre: archivo.name,
    })
    setTrabajando(false)
    if (error) return onError(traducirError(error.message))
    setNumero(''); setArchivo(null); setReemplazando(false)
    onRefrescar?.()
  }

  const ver = async () => {
    const ventana = window.open('', '_blank') // se abre al instante para que no la bloquee el navegador
    const { data, error } = await supabase.storage.from('comprobantes').createSignedUrl(p.comprobante_ruta, 300)
    if (error || !data) { ventana?.close(); return onError('No se pudo abrir el archivo: ' + (error?.message ?? '')) }
    if (ventana) ventana.location = data.signedUrl
  }

  return (
    <div className={`space-y-3 rounded-lg border p-4 ${registrado ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/70'}`}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Dato etiqueta="Comprobante" valor={registrado ? nombreTipo : `${nombreTipo} — pendiente de adjuntar`} />
        <Dato etiqueta="RUC" valor={p.comprobante_doc} />
        <Dato etiqueta="Razón social" valor={p.comprobante_razon_social} className="sm:col-span-2" />
        {registrado && <Dato etiqueta="N.º" valor={p.comprobante_numero} />}
        {registrado && p.comprobante_emitido_at && <Dato etiqueta="Adjuntado" valor={new Date(p.comprobante_emitido_at).toLocaleDateString()} />}
      </div>

      {registrado && !reemplazando && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={ver}
            className={BTN_OUTLINE}>
            <Paperclip className="w-4 h-4 inline -mt-0.5 mr-1" />Ver {nombreTipo.toLowerCase()}
          </button>
          {activo && <button type="button" onClick={() => setReemplazando(true)} className="text-sm font-bold text-zinc-600 hover:underline">Reemplazar</button>}
        </div>
      )}

      {activo && (!registrado || reemplazando) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Campo etiqueta="Serie y número (ej. B001-123)">
            <input className={IN} value={numero} onChange={(e) => setNumero(e.target.value)} />
          </Campo>
          <Campo etiqueta={`Archivo de la ${nombreTipo.toLowerCase()} (PDF o foto)`}>
            <input type="file" accept="application/pdf,image/*" className={`${IN} file:mr-2 file:rounded file:border-0 file:bg-zinc-100 file:px-2 file:py-1 file:text-xs file:font-bold`}
              onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
          </Campo>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button type="button" disabled={trabajando} onClick={guardar}
              className={BTN_PRIMARY}>
              {trabajando ? 'Guardando…' : `Guardar ${nombreTipo.toLowerCase()}`}
            </button>
            {reemplazando && <button type="button" onClick={() => setReemplazando(false)} className="text-sm font-bold text-zinc-600 hover:underline">Cancelar</button>}
            {!registrado && (
              <button type="button" disabled={trabajando} onClick={() => pedir(tipo === 'boleta' ? 'factura' : 'boleta')}
                className="text-sm font-bold text-zinc-500 hover:underline">
                Cambiar a {tipo === 'boleta' ? 'factura' : 'boleta'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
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
  const [docCliente, setDocCliente] = useState('') // DNI/RUC del cliente registrado
  const [fechaEnvio, setFechaEnvio] = useState(p.fecha_envio ?? '')
  const [guardandoFecha, setGuardandoFecha] = useState(false)
  const [etiqueta, color] = ESTADOS[p.estado] ?? [p.estado, 'bg-zinc-100 text-zinc-600 ring-zinc-200']
  const TipoIcono = ICONOS_TIPO[p.tipo_entrega] ?? Package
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

  // El DNI/RUC que se escribe al crear el pedido queda en la ficha del cliente, no en el pedido
  useEffect(() => {
    if (!abierto || !p.cliente_id) return
    supabase.from('clientes').select('documento').eq('id', p.cliente_id).maybeSingle()
      .then(({ data }) => setDocCliente(String(data?.documento ?? '').trim()))
  }, [abierto, p.cliente_id]) // eslint-disable-line
  const docDestinatario = String(p.destinatario_doc ?? '').trim()
  const guardarFechaEnvio = async () => {
    setGuardandoFecha(true)
    const { error } = await supabase.rpc('fijar_fecha_envio', { p_pedido: p.id, p_fecha: fechaEnvio })
    setGuardandoFecha(false)
    if (error) return onError(traducirError(error.message))
    onRefrescar?.()
  }

  const puedeCancelar = esAdmin || (p.estado === 'por_preparar' && p.creado_por === userId)
  const secundarias = []
  if (p.estado === 'empacado') secundarias.push(['por_preparar', 'Volver a por preparar'])
  if (p.estado === 'en_ruta') secundarias.push(['fallido', 'No se pudo entregar'])
  if (puedeCancelar && ['por_preparar', 'empacado', 'fallido'].includes(p.estado)) secundarias.push(['cancelado', 'Cancelar pedido'])
  if (esAdmin && ['en_ruta', 'fallido'].includes(p.estado)) secundarias.push(['devuelto', 'Registrar devolución'])

  const set = (campo) => (e) => setEdit({ ...edit, [campo]: e.target.value })
  // Una vez creado el pedido solo se puede agregar nota y los datos que se conocen después (motorizado, orden, código, clave)
  const pendiente = (campo) => !cerrado && !String(p[campo] ?? '').trim()
  const hayCambios = edit.nota !== (p.nota ?? '')
    || ['motorizado', 'guia', 'codigo_agencia', 'clave_recojo'].some((c) => edit[c] !== (p[c] ?? ''))

  return (
    <li className="relative overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${ACENTO_ESTADO[p.estado] ?? 'bg-zinc-300'}`} />
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3 py-3.5 pl-5 pr-4">
        <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}
          className="min-w-0 flex-1 basis-72 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400">
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-sm font-semibold tabular-nums text-zinc-900">{numeroPedido(p)}</span>
            <span className="truncate text-sm font-medium text-zinc-800">{p.cliente_nombre}</span>
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-600">
              <TipoIcono className="h-3 w-3" />{TIPOS[p.tipo_entrega]}
            </span>
          </span>
          <span className="mt-1 block text-sm text-zinc-600">{resumenDestino(p, nombreLocal)}</span>
          <span className="mt-0.5 block text-xs text-zinc-500">
            {p.fecha_envio ? `Envío ${textoFechaEnvio(p.fecha_envio)} · ` : ''}{items.length} prod. · {unidades} u. · sale de {nombreLocal[p.local_origen_id] ?? '—'}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={`${CHIP} ${color}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${ACENTO_ESTADO[p.estado] ?? 'bg-zinc-400'}`} />{etiqueta}
            </span>
            {p.estado_agencia && (
              <span className={`${CHIP} bg-sky-50 text-sky-800 ring-sky-200`} title="Estado que reporta la agencia">
                Agencia: {p.estado_agencia}
              </span>
            )}
            {(() => {
              const r = resumenPagos(p)
              if (r.total <= 0 || p.estado === 'cancelado' || p.estado === 'devuelto') return null
              if (r.saldo < 0.01) return <span className={`${CHIP} bg-emerald-50 text-emerald-700 ring-emerald-200`}><Check className="h-3 w-3" />Pagado</span>
              if (r.porCobrar < 0.01) return <span className={`${CHIP} bg-amber-50 text-amber-800 ring-amber-200`} title="Hay pagos registrados que falta confirmar">Por confirmar {soles(r.porConfirmar)}</span>
              return <span className={`${CHIP} bg-rose-50 text-rose-700 ring-rose-200`}>Saldo {soles(r.saldo)}</span>
            })()}
            {p.comprobante_ruta
              ? <span className={`${CHIP} bg-emerald-50 text-emerald-700 ring-emerald-200`}><Check className="h-3 w-3" />{COMPROBANTES[tipoComprobante(p)]} {p.comprobante_numero}</span>
              : comprobantePendiente(p) && <span className={`${CHIP} bg-amber-50 text-amber-800 ring-amber-200`}>Falta {COMPROBANTES[tipoComprobante(p)].toLowerCase()}</span>}
          </span>
        </button>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <div className="flex items-center gap-1">
            <p className={`text-lg font-semibold tabular-nums ${p.estado === 'cancelado' ? 'text-zinc-400 line-through' : 'text-zinc-900'}`}>{soles(p.total)}</p>
            <button type="button" onClick={() => setAbierto(!abierto)} aria-label={abierto ? 'Ocultar detalle' : 'Ver detalle'}
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
              <ChevronDown className={`h-5 w-5 transition-transform ${abierto ? 'rotate-180' : ''}`} />
            </button>
          </div>
          {sig && (
            <button type="button" disabled={ocupado} onClick={() => onEstado(p, sig[0])} className={`${BTN_PRIMARY} ${BTN_SM}`}>
              {sig[1]}
            </button>
          )}
        </div>
      </div>

      {abierto && (
        <div className="space-y-4 border-t border-zinc-200 bg-zinc-50 px-5 py-4">
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white text-sm">
            {items.map((i) => (
              <li key={i.producto_id} className="flex justify-between gap-3 px-4 py-2">
                <span className="text-zinc-800">{i.cantidad} × {nombreProducto[i.producto_id] ?? 'Producto'}</span>
                <span className="tabular-nums text-zinc-600">{soles(i.cantidad * i.precio_unitario)}</span>
              </li>
            ))}
            <li className="flex flex-wrap justify-between gap-x-4 px-4 py-2 text-xs text-zinc-500">
              <span>Subtotal {soles(p.subtotal)}{p.descuento > 0 ? ` · descuento ${soles(p.descuento)}` : ''}</span>
              <span>Envío {soles(p.costo_envio)} ({p.envio_pagado_por === 'cliente' ? 'lo paga el cliente' : 'lo paga la empresa'})</span>
            </li>
            <li className="flex justify-between px-4 py-2.5 text-sm font-semibold text-zinc-900"><span>Total</span><span className="tabular-nums">{soles(p.total)}</span></li>
          </ul>

          <PagosPedido supabase={supabase} p={p} esAdmin={esAdmin} onError={onError} onCambio={onRefrescar} />

          <ComprobanteVenta supabase={supabase} p={p} onError={onError} onRefrescar={onRefrescar} />

          {p.tipo_entrega === 'provincia' && p.estado_agencia && (
            <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
              Según la agencia: <b>{p.estado_agencia}</b>
              {p.estado_agencia_at ? ` (actualizado el ${new Date(p.estado_agencia_at).toLocaleString()})` : ''}
            </p>
          )}

          {/* Datos del pedido: solo lectura. Los campos vacíos no aparecen; la nota siempre se puede agregar */}
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-lg border border-zinc-200 bg-white p-4 sm:grid-cols-2">
            {cerrado
              ? <Dato etiqueta="Fecha de envío" valor={textoFechaEnvio(p.fecha_envio, true)} className="sm:col-span-2" />
              : (
                <Campo etiqueta="Fecha de envío" className="sm:col-span-2">
                  <div className="flex gap-2">
                    <input type="date" className={`${INBASE} min-w-0 flex-1`} value={fechaEnvio} onChange={(e) => setFechaEnvio(e.target.value)} />
                    <button type="button" disabled={guardandoFecha || !fechaEnvio || fechaEnvio === (p.fecha_envio ?? '')} onClick={guardarFechaEnvio}
                      className={BTN_DARK}>Guardar fecha</button>
                  </div>
                </Campo>
              )}
            <Dato etiqueta="Creado" valor={fechaHoraPedido(p.created_at)} className="sm:col-span-2" />
            <Dato etiqueta="Cliente" valor={p.cliente_nombre} />
            <Dato etiqueta="Teléfono" valor={p.cliente_telefono} />
            {docCliente !== docDestinatario && <Dato etiqueta={docCliente.length === 11 ? 'RUC' : 'DNI'} valor={docCliente} />}

            {p.tipo_entrega === 'motorizado' && (
              <>
                <Dato etiqueta="Distrito" valor={p.distrito} />
                <Dato etiqueta="Motorizado" valor={p.motorizado} editable={pendiente('motorizado')}
                  value={edit.motorizado} onChange={set('motorizado')} list="lista-motorizados" />
                <Dato etiqueta="Dirección" valor={p.direccion} className="sm:col-span-2" />
                <Dato etiqueta="Referencia" valor={p.referencia} className="sm:col-span-2" />
                <datalist id="lista-motorizados">{motorizados.map((m) => <option key={m} value={m} />)}</datalist>
              </>
            )}

            {p.tipo_entrega === 'provincia' && (
              <>
                <Dato etiqueta="Agencia" valor={p.agencia} />
                <Dato etiqueta="Destino" valor={p.ciudad_destino} className="sm:col-span-2" />
                <Dato etiqueta="Quien recoge" valor={p.destinatario} />
                <Dato etiqueta="DNI" valor={p.destinatario_doc} />
                <Dato etiqueta="N.º de orden" valor={p.guia} editable={pendiente('guia')}
                  value={edit.guia} onChange={set('guia')} />
                <Dato etiqueta="Código de orden" valor={p.codigo_agencia} editable={pendiente('codigo_agencia')}
                  value={edit.codigo_agencia} onChange={set('codigo_agencia')} />
                <Dato etiqueta="Clave de retiro" valor={p.clave_recojo} editable={pendiente('clave_recojo')}
                  value={edit.clave_recojo} onChange={set('clave_recojo')} className="sm:col-span-2" />
              </>
            )}

            {puedeEditar
              ? <Campo etiqueta="Nota" className="sm:col-span-2"><input className={IN} value={edit.nota} onChange={set('nota')} placeholder="Agregar una nota…" /></Campo>
              : <Dato etiqueta="Nota" valor={p.nota} className="sm:col-span-2" />}
          </div>

          {p.tipo_entrega === 'provincia' && (
            <Comprobantes supabase={supabase} pedido={p} puedeEditar={puedeEditar} onError={onError}
              onGuardado={(c) => {
                // los campos de abajo deben reflejar lo recién guardado (si no, "Guardar cambios" lo pisaría)
                setEdit((e) => ({ ...e, guia: c.guia || e.guia, codigo_agencia: c.codigo || e.codigo_agencia }))
                onRefrescar?.()
              }} />
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 pt-4">
            {puedeEditar && (
              <button type="button" disabled={ocupado || !hayCambios} onClick={() => onGuardar(p, edit)} className={BTN_DARK}>
                Guardar cambios
              </button>
            )}
            <button type="button" onClick={() => onImprimir(p)} className={BTN_OUTLINE}><Printer className="h-4 w-4" />Imprimir ticket</button>
            <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1">
              {secundarias.map(([estado, texto]) => (
                <button key={estado} type="button" disabled={ocupado} onClick={() => onEstado(p, estado)}
                  className={`text-sm font-semibold hover:underline disabled:opacity-50 ${estado === 'cancelado' || estado === 'devuelto' ? 'text-red-600' : 'text-zinc-600'}`}>
                  {texto}
                </button>
              ))}
            </div>
          </div>

          {historial.length > 0 && (
            <ol className="space-y-2 border-l border-zinc-200 pl-4 text-xs text-zinc-500">
              {historial.map((h, i) => (
                <li key={i} className="relative">
                  <span aria-hidden className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-zinc-300 ring-2 ring-zinc-50" />
                  <span className="font-medium text-zinc-700">{(ESTADOS[h.estado_nuevo] ?? [h.estado_nuevo])[0]}</span>
                  {h.nota ? ` (${h.nota})` : ''} · {new Date(h.created_at).toLocaleString()}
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
    envio_pagado_por: 'cliente', descuento: '', nota: '', fecha_envio: hoyISO(), comprobante: 'boleta', comp_ruc: '', comp_razon: '', lineas: [],
  })
  const [buscaProd, setBuscaProd] = useState('')
  const [sugClientes, setSugClientes] = useState([])
  const [estadoDoc, setEstadoDoc] = useState(null)
  const [estadoDocRecoge, setEstadoDocRecoge] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const imprimirAlCrearRef = useRef(false)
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
    const imprimirAhora = imprimirAlCrearRef.current
    imprimirAlCrearRef.current = false
    if (!f.lineas.length) return onError('Agrega al menos un producto al pedido.')
    setOcupado(true)
    const { lineas, cliente_doc, mismo_receptor, comprobante, comp_ruc, comp_razon, fecha_envio, ...datos } = f
    // Factura: RUC y razón social (si el cliente ya se registró con RUC, se toman de ahí)
    const docCli = cliente_doc.trim()
    const compRuc = comp_ruc.trim() || (tipoDoc(docCli) === 'ruc' ? docCli : '')
    const compRazon = comp_razon.trim() || (tipoDoc(docCli) === 'ruc' ? datos.cliente_nombre.trim() : '')
    if (comprobante === 'factura' && (!/^\d{11}$/.test(compRuc) || !compRazon)) {
      setOcupado(false)
      return onError('Para la factura escribe el RUC (11 dígitos) y la razón social.')
    }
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
    if (fecha_envio) {
      const { error: errFecha } = await supabase.rpc('fijar_fecha_envio', { p_pedido: pedidoId, p_fecha: fecha_envio })
      if (errFecha) onError('El pedido se creó, pero no se pudo guardar la fecha de envío: ' + errFecha.message)
    }
    if (comprobante) {
      const { error: errComp } = await supabase.rpc('pedir_comprobante_pedido', {
        p_pedido: pedidoId, p_tipo: comprobante,
        p_doc: comprobante === 'factura' ? compRuc : null, p_razon: comprobante === 'factura' ? compRazon : null,
      })
      if (errComp) onError(`El pedido se creó, pero no se pudo registrar la ${comprobante}: ` + errComp.message)
    }
    setOcupado(false)
    onCreado(pedidoId, imprimirAhora, {
      ...datos,
      pedido_items: lineas.map((l) => ({ producto_id: l.producto_id, cantidad: parseInt(l.cantidad, 10), precio_unitario: porId[l.producto_id]?.precio ?? 0 })),
      fecha_envio,
      created_at: new Date().toISOString(),
    })
  }

  return (
    <form onSubmit={crear} className="mb-5 space-y-6 rounded-xl border border-zinc-200 bg-white p-5 shadow-sm">
      <h3 className="text-base font-semibold text-zinc-900">Nuevo pedido</h3>

      <Seccion titulo="Cliente">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="DNI o RUC">
          <div className="flex gap-2">
            <input className={`${INBASE} min-w-0 flex-1`} inputMode="numeric" maxLength={11} placeholder="DNI (8) o RUC (11)" value={f.cliente_doc}
              onChange={(e) => setF({ ...f, cliente_doc: e.target.value.replace(/\D/g, ''), cliente_id: null })}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscarCliente() } }} />
            <button type="button" onClick={buscarCliente} disabled={estadoDoc?.tipo === 'buscando'} aria-label="Buscar por DNI o RUC"
              className={`${BTN_DARK} shrink-0`}>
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
      </div>
      </Seccion>

      <Seccion titulo="Entrega">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Sale de" className="sm:col-span-2">
          <select className={IN} value={f.local_origen_id} onChange={(e) => setF({ ...f, local_origen_id: e.target.value, lineas: [] })}>
            {locales.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
          </select>
        </Campo>

        <Campo etiqueta="Tipo de entrega" className="sm:col-span-2">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tipo de entrega">
            {Object.entries(TIPOS).map(([k, v]) => {
              const Icono = ICONOS_TIPO[k]
              const activo = f.tipo_entrega === k
              return (
                <button key={k} type="button" role="radio" aria-checked={activo} onClick={() => setF({ ...f, tipo_entrega: k })}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition ${activo ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600' : 'border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50'}`}>
                  <Icono className="h-4 w-4" />{v}
                </button>
              )
            })}
          </div>
        </Campo>

        {f.tipo_entrega === 'motorizado' && (
          <>
            <Campo etiqueta="Distrito"><SelectDistrito required value={f.distrito} onChange={(v) => setF({ ...f, distrito: v })} /></Campo>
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
            <Campo etiqueta="Destino (Depto. / Provincia / Distrito)" className="sm:col-span-2"><SelectDestinoProvincia idPrefijo="nuevo" required value={f.ciudad_destino} onChange={(v) => setF({ ...f, ciudad_destino: v })} /></Campo>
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
                      className={`${BTN_DARK} shrink-0`}>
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
      </Seccion>

      <Seccion titulo="Productos">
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
        <div className="overflow-x-auto rounded-lg border border-zinc-200">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 text-left text-xs font-medium text-zinc-500">
              <tr><th className="px-3 py-2">Producto</th><th className="px-3 py-2 text-right">Precio</th><th className="px-3 py-2 text-right">Cantidad</th><th className="w-10" /></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {f.lineas.map((l) => (
                <tr key={l.producto_id}>
                  <td className="px-3 py-2 text-zinc-800">{porId[l.producto_id]?.nombre}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-zinc-500">{soles(porId[l.producto_id]?.precio)}</td>
                  <td className="px-3 py-2 text-right">
                    <input type="number" min="1" max={disponible(l.producto_id, f.local_origen_id)} required value={l.cantidad}
                      onChange={(e) => setF({ ...f, lineas: f.lineas.map((x) => (x.producto_id === l.producto_id ? { ...x, cantidad: e.target.value } : x)) })}
                      className={`${INBASE} w-20 !py-1 text-right`} />
                  </td>
                  <td className="py-2 pr-2 text-right">
                    <button type="button" aria-label="Quitar producto" onClick={() => setF({ ...f, lineas: f.lineas.filter((x) => x.producto_id !== l.producto_id) })}
                      className="rounded-md p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600"><X className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </Seccion>

      <Seccion titulo="Fecha y comprobante">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo etiqueta="Fecha de envío">
          <input type="date" required className={IN} value={f.fecha_envio} onChange={set('fecha_envio')} />
        </Campo>
        <Campo etiqueta="Comprobante de venta">
          <select className={IN} value={f.comprobante} onChange={set('comprobante')}>
            <option value="boleta">Boleta</option>
            <option value="factura">Factura</option>
          </select>
        </Campo>
        {esAdmin && (
          <Campo etiqueta="Descuento (S/, solo admin)"><input type="number" min="0" step="0.10" className={IN} value={f.descuento} onChange={set('descuento')} /></Campo>
        )}
        {f.comprobante === 'factura' && (
          <>
            <Campo etiqueta="RUC para la factura">
              <input className={IN} inputMode="numeric" maxLength={11} placeholder={tipoDoc(f.cliente_doc.trim()) === 'ruc' ? f.cliente_doc.trim() : '11 dígitos'}
                value={f.comp_ruc} onChange={(e) => setF({ ...f, comp_ruc: e.target.value.replace(/\D/g, '') })} />
            </Campo>
            <Campo etiqueta="Razón social">
              <input className={IN} placeholder={tipoDoc(f.cliente_doc.trim()) === 'ruc' ? f.cliente_nombre : ''} value={f.comp_razon} onChange={set('comp_razon')} />
            </Campo>
          </>
        )}
        <Campo etiqueta="Nota (opcional)" className="sm:col-span-2"><input className={IN} value={f.nota} onChange={set('nota')} /></Campo>
      </div>

      </Seccion>

      <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between text-zinc-600"><span>Subtotal</span><span className="tabular-nums">{soles(subtotal)}</span></div>
        {desc > 0 && <div className="flex justify-between text-zinc-600"><span>Descuento</span><span className="tabular-nums">− {soles(desc)}</span></div>}
        {envio > 0 && <div className="flex justify-between text-zinc-600"><span>Envío</span><span className="tabular-nums">+ {soles(envio)}</span></div>}
        <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-semibold text-zinc-900"><span>Total</span><span className="tabular-nums">{soles(total)}</span></div>
      </div>

      <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-200 pt-4">
        <button type="button" onClick={onCancelar} className={BTN_OUTLINE}>Cancelar</button>
        <button type="submit" disabled={ocupado} onClick={() => { imprimirAlCrearRef.current = false }} className={BTN_DARK}>
          Crear pedido
        </button>
        <button type="submit" disabled={ocupado} onClick={() => { imprimirAlCrearRef.current = true }} className={BTN_PRIMARY}>
          <Printer className="h-4 w-4" />Crear e imprimir ticket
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
  const [soloPendComp, setSoloPendComp] = useState(false)
  const [fecha, setFecha] = useState('') // fecha de envío; '' = todas, si no 'AAAA-MM-DD'
  const [nuevo, setNuevo] = useState(false)
  const [mensaje, setMensaje] = useState(null) // { tipo: 'ok' | 'error', texto }
  const [ocupado, setOcupado] = useState(false)
  const [versionPagos, setVersionPagos] = useState(0)
  const [ticketModal, setTicketModal] = useState(null) // { html, titulo }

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
    let q = supabase.from('pedidos').select(SELECT_PEDIDO).in('estado', VISTAS[vista])
    if (fecha) q = q.eq('fecha_envio', fecha)
    const { data, error } = await q.order('created_at', { ascending: false }).limit(fecha ? 500 : 150)
    if (error) setMensaje({ tipo: 'error', texto: 'No se pudieron cargar los pedidos. ¿Ya ejecutaste 10_pedidos.sql? ' + error.message })
    setPedidos(data ?? [])
  }

  useEffect(() => { cargarBase() }, []) // eslint-disable-line
  useEffect(() => { cargarPedidos() }, [vista, fecha]) // eslint-disable-line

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
      if (soloPendComp && !comprobantePendiente(p)) return false
      const hay = sinTildes(`${numeroPedido(p)} ${p.cliente_nombre} ${p.cliente_telefono ?? ''} ${p.guia ?? ''} ${p.destinatario ?? ''} ${p.ciudad_destino ?? ''} ${p.distrito ?? ''} ${p.motorizado ?? ''} ${p.comprobante_numero ?? ''}`)
      return q.every((w) => hay.includes(w))
    })
  }, [pedidos, filtroTipo, busqueda, soloPendComp])

  // Resumen de lo que se ve en pantalla (respeta búsqueda y filtros)
  const resumen = useMemo(() => {
    const vivos = visibles.filter((p) => !['cancelado', 'devuelto'].includes(p.estado))
    return {
      cantidad: visibles.length,
      porCobrar: vivos.reduce((a, p) => a + resumenPagos(p).saldo, 0),
      sinComprobante: visibles.filter(comprobantePendiente).length,
    }
  }, [visibles])

  const refrescar = async () => { await Promise.all([cargarPedidos(), cargarBase()]); setVersionPagos((v) => v + 1); onCambio?.() }

  const cambiarEstado = async (p, estado) => {
    const rp = resumenPagos(p)
    if (estado === 'entregado' && rp.porCobrar > 0.009
        && !window.confirm(`Faltan ${soles(rp.porCobrar)} por cobrar en este pedido. ¿Marcarlo como entregado igual?`)) return
    if (['cancelado', 'devuelto'].includes(estado) && rp.confirmado > 0.009
        && !window.confirm(`Este pedido tiene ${soles(rp.confirmado)} pagados. Acuerda la devolución con el cliente. ¿Continuar?`)) return
    if (estado === 'entregado' && comprobantePendiente(p)
        && !window.confirm(`Falta adjuntar la ${COMPROBANTES[tipoComprobante(p)].toLowerCase()} de este pedido. ¿Marcarlo como entregado igual?`)) return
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
    try {
      const html = generarHtmlTicket(p, { nombreLocal, nombreProducto })
      setTicketModal({ html, titulo: `Ticket ${numeroPedido(p)} — ${TIPOS[p.tipo_entrega] ?? ''}` })
    } catch (err) {
      setMensaje({ tipo: 'error', texto: 'No se pudo generar el ticket: ' + (err?.message ?? err) })
    }
  }

  const cabecera = (
    <div className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-4 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-zinc-900 text-white"><Truck className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight text-zinc-900">Despachos y pedidos</h2>
          <p className="text-sm text-zinc-500">Entregas por motorizado, envíos a provincia y recojos.</p>
        </div>
      </div>
      {enPagina
        ? <button type="button" onClick={onCerrar} className={BTN_OUTLINE}><ArrowLeft className="h-4 w-4" />Volver</button>
        : <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"><X className="h-5 w-5" /></button>}
    </div>
  )

  return (
    <div className={enPagina ? '' : 'fixed inset-0 z-[55] flex items-center justify-center bg-black/50 p-4'}>
      <div className={enPagina
        ? 'bg-white rounded-xl shadow-sm border border-zinc-200 overflow-hidden'
        : 'max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-zinc-200 bg-white shadow-xl'}>
        {cabecera}
        <div className="bg-zinc-50 p-4 sm:p-6">

        {mensaje && (
          <div role="status" className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${mensaje.tipo === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
            <span className="inline-flex items-center gap-2">
              {mensaje.tipo === 'ok' ? <Check className="h-4 w-4 shrink-0" /> : <TriangleAlert className="h-4 w-4 shrink-0" />}
              {mensaje.texto}
            </span>
            <span className="inline-flex items-center gap-2">
              {mensaje.pedido && (
                <button type="button" onClick={() => imprimirEtiqueta(mensaje.pedido)} className={`${BTN_OUTLINE} ${BTN_SM}`}>
                  <Printer className="h-3.5 w-3.5" />Imprimir ticket
                </button>
              )}
              <button type="button" onClick={() => setMensaje(null)} aria-label="Cerrar aviso" className="rounded-md p-1 opacity-60 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </span>
          </div>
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
            onCreado={async (pedidoId, imprimirAhora, datosFallback) => {
              setNuevo(false); setVista('activos')
              const id = typeof pedidoId === 'object' ? pedidoId?.id : pedidoId
              let creado = null
              if (id) {
                const { data } = await supabase.from('pedidos').select(SELECT_PEDIDO).eq('id', id).maybeSingle()
                creado = data ?? null
              }
              if (!creado && datosFallback) {
                creado = { ...datosFallback, id: id ?? undefined, numero: 0 }
              }
              setMensaje({ tipo: 'ok', texto: 'Pedido creado. Las unidades quedaron reservadas en el local de origen.', pedido: creado })
              if (imprimirAhora && creado) imprimirEtiqueta(creado)
              await refrescar()
            }} />
        )}

        <div className="mb-4 flex flex-wrap items-end gap-2 border-b border-zinc-200">
          {Object.keys(VISTAS).map((v) => (
            <button key={v} type="button" onClick={() => setVista(v)} aria-current={vista === v ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition ${vista === v ? 'border-zinc-900 text-zinc-900' : 'border-transparent text-zinc-500 hover:text-zinc-800'}`}>
              {NOMBRE_VISTA[v]}
            </button>
          ))}
          <button type="button" onClick={() => { setMensaje(null); setNuevo(true) }} className={`${BTN_PRIMARY} mb-2 ml-auto`}>
            <Plus className="h-4 w-4" />Nuevo pedido
          </button>
        </div>

        <div className="mb-4 grid grid-cols-3 divide-x divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white">
          <div className="px-4 py-3">
            <p className="text-xs text-zinc-500">Pedidos en pantalla</p>
            <p className="mt-0.5 text-xl font-semibold tabular-nums text-zinc-900">{resumen.cantidad}</p>
          </div>
          <div className="px-4 py-3">
            <p className="text-xs text-zinc-500">Saldo por cobrar</p>
            <p className={`mt-0.5 text-xl font-semibold tabular-nums ${resumen.porCobrar > 0.009 ? 'text-rose-700' : 'text-zinc-900'}`}>{soles(resumen.porCobrar)}</p>
          </div>
          <button type="button" onClick={() => setSoloPendComp(!soloPendComp)} aria-pressed={soloPendComp}
            title="Mostrar solo los pedidos sin boleta o factura"
            className={`px-4 py-3 text-left transition hover:bg-zinc-50 ${soloPendComp ? 'bg-amber-50' : ''}`}>
            <p className="text-xs text-zinc-500">Sin boleta/factura</p>
            <p className={`mt-0.5 text-xl font-semibold tabular-nums ${resumen.sinComprobante > 0 ? 'text-amber-700' : 'text-zinc-900'}`}>{resumen.sinComprobante}</p>
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-200 bg-white p-3">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por cliente, teléfono, N.º, guía…" className={`${INBASE} w-full pl-9`} />
          </div>
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} aria-label="Filtrar por tipo de entrega" className={`${INBASE} font-medium text-zinc-700`}>
            <option value="todos">Todos los tipos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <div className="inline-flex items-center gap-2">
            <Calendar className="h-4 w-4 text-zinc-400" aria-hidden />
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Filtrar por fecha de envío"
              className={`${INBASE} font-medium text-zinc-700`} />
            <button type="button" onClick={() => setFecha(hoyISO())} className={BTN_OUTLINE}>Hoy</button>
            {fecha && (
              <button type="button" onClick={() => setFecha('')} className="text-sm font-semibold text-zinc-600 hover:underline">
                Todas las fechas
              </button>
            )}
          </div>
        </div>

        {visibles.length ? (
          <ul className="space-y-3">
            {visibles.map((p) => (
              <PedidoCard key={p.id} p={p} supabase={supabase} nombreProducto={nombreProducto} nombreLocal={nombreLocal}
                motorizados={motorizados} esAdmin={esAdmin} userId={userId} ocupado={ocupado}
                onEstado={cambiarEstado} onGuardar={guardar} onImprimir={imprimirEtiqueta}
                onError={(texto) => setMensaje({ tipo: 'error', texto })} onRefrescar={refrescar} />
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
            <Inbox className="mx-auto h-8 w-8 text-zinc-300" aria-hidden />
            <p className="mt-3 text-sm font-medium text-zinc-700">{fecha ? 'No hay pedidos para esa fecha de envío en esta vista.' : 'No hay pedidos en esta vista.'}</p>
            {(busqueda || filtroTipo !== 'todos' || soloPendComp) && <p className="mt-1 text-sm text-zinc-500">Prueba con otra búsqueda o quita los filtros.</p>}
            {vista === 'activos' && !fecha && !nuevo && (
              <button type="button" onClick={() => { setMensaje(null); setNuevo(true) }} className={`${BTN_PRIMARY} mt-4`}>
                <Plus className="h-4 w-4" />Crear pedido
              </button>
            )}
          </div>
        )}
        {pedidos.length >= 150 && <p className="mt-3 text-xs text-zinc-500">Mostrando los 150 más recientes. Usa el buscador para acotar.</p>}
        </div>
      </div>
      {ticketModal && (
        <TicketModal
          html={ticketModal.html}
          titulo={ticketModal.titulo}
          onCerrar={() => setTicketModal(null)}
        />
      )}
    </div>
  )
}