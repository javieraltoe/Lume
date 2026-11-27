// Datos de la app.
//
// Modo local (js/config.js vacío): todo se guarda en este navegador (localStorage).
// Modo nube (js/config.js completo): los datos viven en Supabase y se comparten con el equipo.
//   - La app trabaja siempre sobre una copia en memoria (`data`), así responde al instante
//     y sigue funcionando sin conexión.
//   - Cada update() compara antes/después y manda solo lo que cambió a Supabase (por una
//     cola que se guarda en el dispositivo y se reintenta si no hay conexión).
//   - Los cambios del resto del equipo llegan en tiempo real y se aplican a la copia.

import { uid, hoy, sumarDias, aMin, aHora } from './util.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const modoNube = Boolean(SUPABASE_URL && SUPABASE_KEY);

const TABLAS = ['profesionales', 'servicios', 'clientas', 'turnos', 'ventas'];
const CAMPOS_CONFIG = ['nombre', 'direccion', 'apertura', 'cierre', 'intervalo', 'comision'];
const KEY_LOCAL = 'lume-datos-v1';
const KEY_COLA = 'lume-cola-v1';
const KEY_SESION = 'lume-nube-sesion';
const SUPABASE_JS = 'https://esm.sh/@supabase/supabase-js@2';

let data = vacio();
let publico = null;      // datos de la página pública de reservas (modo nube)
let sb = null;           // cliente de Supabase
let usuario = null;
let centroId = null;
let rol = null;
let cola = [];
let canal = null;
let enviando = false;

const avisos = { remoto: () => {}, estado: () => {}, error: () => {} };
/** Suscribirse a avisos: 'remoto' (llegó un cambio del equipo), 'estado' (sincronización), 'error'. */
export const escuchar = (tipo, fn) => { avisos[tipo] = fn; };

// ---------- Utilidades internas ----------

function vacio() {
  return {
    version: 1,
    config: { nombre: 'Mi centro', direccion: '', apertura: '09:00', cierre: '20:00', intervalo: 30, comision: 40 },
    profesionales: [], servicios: [], clientas: [], turnos: [], ventas: [],
  };
}

const leer = (k) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } };
const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('No se pudo guardar', k, e); } };
const borrar = (k) => { try { localStorage.removeItem(k); } catch { /* nada */ } };
const keyCache = () => `lume-nube-${centroId}`;
const elegir = (obj, campos) => Object.fromEntries(campos.map((c) => [c, obj?.[c]]));
const estable = (o) => JSON.stringify(o, Object.keys(o || {}).sort());

// camelCase (JS) <-> snake_case (base de datos)
const aSnake = (k) => k.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
const aCamel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const aFila = (obj) => {
  const fila = { centro_id: centroId };
  for (const [k, v] of Object.entries(obj)) fila[aSnake(k)] = v === undefined ? null : v;
  return fila;
};
const deFila = (fila) => {
  const obj = {};
  for (const [k, v] of Object.entries(fila || {})) if (k !== 'centro_id') obj[aCamel(k)] = v;
  return obj;
};

function guardarLocal() {
  if (!modoNube) escribir(KEY_LOCAL, data);
  else if (centroId) escribir(keyCache(), data);
}

function traducir(e) {
  const m = e?.message || String(e);
  if (/invalid login credentials/i.test(m)) return new Error('Email o contraseña incorrectos.');
  if (/email not confirmed/i.test(m)) return new Error('Confirmá tu email antes de ingresar (revisá tu casilla).');
  if (/already registered|already been registered/i.test(m)) return new Error('Ya existe una cuenta con ese email. Ingresá con tu contraseña.');
  if (/password should be|at least 6/i.test(m)) return new Error('La contraseña tiene que tener al menos 6 caracteres.');
  if (/duplicate key.*slug|centros_slug_key/i.test(m)) return new Error('Ese link ya lo usa otro centro. Elegí otro.');
  if (/centros_slug_check/i.test(m)) return new Error('El link solo puede tener letras minúsculas, números y guiones (3 a 40).');
  if (/failed to fetch|network/i.test(m)) return new Error('Sin conexión. Revisá internet y probá de nuevo.');
  return new Error(m);
}

const esDeRed = (e) => !navigator.onLine || /fetch|network|timeout|load failed/i.test(e?.message || '');

// ---------- Lectura ----------

/** Todos los datos del centro (para cambiarlos usá update). */
export const db = () => data;
/** Datos que usa la página de reservas: los públicos del centro en modo nube, o los locales. */
export const fuenteReserva = () => (modoNube ? publico : data);
export const sesion = () => ({ modoNube, email: usuario?.email || '', rol, centroId, slug: data.config.slug || '' });
export const pendientes = () => cola.length;
export const estadoSync = () => ({ modoNube, online: navigator.onLine, pendientes: cola.length, enviando });

// ---------- Arranque ----------

/** Devuelve 'listo', 'login' o 'sin-centro'. */
export async function iniciar() {
  if (!modoNube) {
    data = leer(KEY_LOCAL) || seed();
    guardarLocal();
    return 'listo';
  }
  const { createClient } = await import(SUPABASE_JS);
  sb = createClient(SUPABASE_URL, SUPABASE_KEY);
  cola = leer(KEY_COLA) || [];
  window.addEventListener('online', async () => {
    avisarEstado();
    await flush();
    if (centroId && !cola.length) { try { await descargar(); avisos.remoto(); } catch { /* sigue offline */ } }
  });
  window.addEventListener('offline', avisarEstado);
  setInterval(() => { if (cola.length) flush(); }, 20000);

  const { data: s } = await sb.auth.getSession();
  usuario = s?.session?.user || null;
  if (!usuario) return 'login';
  return cargarCentro();
}

async function cargarCentro() {
  const guardada = leer(KEY_SESION);
  try {
    const { data: m, error } = await sb.from('miembros').select('centro_id, rol').eq('user_id', usuario.id).limit(1);
    if (error) throw error;
    if (!m.length) return 'sin-centro';
    centroId = m[0].centro_id;
    rol = m[0].rol;
    escribir(KEY_SESION, { centroId, rol, userId: usuario.id });
  } catch (e) {
    // Sin conexión: seguimos con lo último que se guardó en este dispositivo
    if (guardada?.userId !== usuario.id) throw traducir(e);
    centroId = guardada.centroId;
    rol = guardada.rol;
  }
  data = leer(keyCache()) || vacio();
  await flush();
  try { await descargar(); } catch (e) { console.warn('Uso la copia guardada', e); }
  suscribir();
  avisarEstado();
  return 'listo';
}

async function traerTabla(tabla) {
  const filas = [];
  for (let desde = 0; ; desde += 1000) {
    const { data: r, error } = await sb.from(tabla).select('*').eq('centro_id', centroId).range(desde, desde + 999);
    if (error) throw error;
    filas.push(...r);
    if (r.length < 1000) break;
  }
  return filas.map(deFila);
}

async function descargar() {
  const [centro, ...tablas] = await Promise.all([
    sb.from('centros').select('*').eq('id', centroId).single(),
    ...TABLAS.map(traerTabla),
  ]);
  if (centro.error) throw centro.error;
  const nuevo = { version: 1, config: deFila(centro.data) };
  TABLAS.forEach((t, i) => { nuevo[t] = tablas[i]; });
  data = nuevo;
  guardarLocal();
}

// ---------- Tiempo real ----------

function suscribir() {
  if (canal) sb.removeChannel(canal);
  canal = sb.channel(`centro-${centroId}`);
  for (const tabla of TABLAS) {
    const filtro = `centro_id=eq.${centroId}`;
    canal.on('postgres_changes', { event: 'INSERT', schema: 'public', table: tabla, filter: filtro }, (p) => aplicarRemoto(tabla, p));
    canal.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: tabla, filter: filtro }, (p) => aplicarRemoto(tabla, p));
    // Los borrados no se pueden filtrar por centro: llega solo el id y se ignora si no es nuestro
    canal.on('postgres_changes', { event: 'DELETE', schema: 'public', table: tabla }, (p) => aplicarRemoto(tabla, p));
  }
  canal.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'centros', filter: `id=eq.${centroId}` }, (p) => aplicarRemoto('centros', p));
  canal.subscribe();
}

function aplicarRemoto(tabla, p) {
  if (tabla === 'centros') {
    const cfg = deFila(p.new);
    if (estable(cfg) === estable(data.config)) return;
    data.config = cfg;
  } else if (p.eventType === 'DELETE') {
    const i = data[tabla].findIndex((x) => x.id === p.old?.id);
    if (i < 0) return;
    data[tabla].splice(i, 1);
  } else {
    if (p.new?.centro_id !== centroId) return;
    const obj = deFila(p.new);
    const i = data[tabla].findIndex((x) => x.id === obj.id);
    if (i >= 0) {
      if (estable(data[tabla][i]) === estable(obj)) return; // es nuestro propio cambio que vuelve
      data[tabla][i] = obj;
    } else {
      data[tabla].push(obj);
    }
  }
  guardarLocal();
  avisos.remoto();
}

// ---------- Escritura ----------

/** Aplica un cambio y lo guarda. Ej: update(d => d.clientas.push({...})) */
export function update(fn) {
  const antes = modoNube ? foto() : null;
  fn(data);
  guardarLocal();
  if (antes) encolar(antes, foto());
}

function foto() {
  const f = { config: estable(elegir(data.config, CAMPOS_CONFIG)) };
  for (const t of TABLAS) f[t] = new Map(data[t].map((x) => [x.id, estable(x)]));
  return f;
}

function encolar(antes, despues) {
  if (antes.config !== despues.config) {
    cola.push({ op: 'config', centro: centroId, valores: elegir(data.config, CAMPOS_CONFIG) });
  }
  for (const t of TABLAS) {
    const cambiados = [...despues[t]].filter(([id, j]) => antes[t].get(id) !== j).map(([id]) => id);
    const borrados = [...antes[t].keys()].filter((id) => !despues[t].has(id));
    for (let i = 0; i < cambiados.length; i += 500) {
      const ids = new Set(cambiados.slice(i, i + 500));
      cola.push({ op: 'upsert', tabla: t, filas: data[t].filter((x) => ids.has(x.id)).map(aFila) });
    }
    for (let i = 0; i < borrados.length; i += 200) cola.push({ op: 'delete', tabla: t, ids: borrados.slice(i, i + 200) });
  }
  escribir(KEY_COLA, cola);
  avisarEstado();
  flush();
}

async function flush() {
  if (!sb || enviando || !cola.length) return;
  enviando = true;
  avisarEstado();
  try {
    while (cola.length) {
      const op = cola[0];
      let error;
      try {
        if (op.op === 'upsert') ({ error } = await sb.from(op.tabla).upsert(op.filas));
        else if (op.op === 'delete') ({ error } = await sb.from(op.tabla).delete().in('id', op.ids));
        else ({ error } = await sb.from('centros').update(op.valores).eq('id', op.centro));
      } catch (e) {
        error = e;
      }
      if (error) {
        if (esDeRed(error)) break; // se reintenta cuando vuelva la conexión
        console.error('Cambio rechazado por el servidor', op, error);
        avisos.error(`Un cambio no se pudo guardar en la nube: ${traducir(error).message}`);
      }
      cola.shift();
      escribir(KEY_COLA, cola);
    }
  } finally {
    enviando = false;
    avisarEstado();
  }
}

function avisarEstado() {
  avisos.estado(estadoSync());
}

export function reset() {
  const nuevo = seed();
  update((d) => {
    for (const t of TABLAS) d[t] = nuevo[t];
    if (!modoNube) d.config = nuevo.config;
  });
}

export function importar(obj) {
  if (!obj?.config || !TABLAS.every((t) => Array.isArray(obj[t]))) throw new Error('El archivo no es una copia de Lumé válida.');
  update((d) => {
    for (const t of TABLAS) d[t] = obj[t];
    Object.assign(d.config, elegir(obj.config, CAMPOS_CONFIG));
  });
}

export const exportar = () => JSON.stringify(data, null, 2);

// ---------- Cuentas y equipo (modo nube) ----------

export async function ingresar(email, clave) {
  const { data: r, error } = await sb.auth.signInWithPassword({ email, password: clave });
  if (error) throw traducir(error);
  usuario = r.user;
  return cargarCentro();
}

/** Devuelve 'confirmar' si Supabase pide confirmar el email antes de entrar. */
export async function registrarse(email, clave) {
  const { data: r, error } = await sb.auth.signUp({ email, password: clave });
  if (error) throw traducir(error);
  if (!r.session) return 'confirmar';
  usuario = r.user;
  return cargarCentro();
}

export async function salir() {
  borrar(KEY_SESION);
  if (centroId) borrar(keyCache());
  borrar(KEY_COLA);
  await sb.auth.signOut();
}

export async function crearCentro(nombre, slug) {
  const { error } = await sb.rpc('crear_centro', { p_nombre: nombre, p_slug: slug });
  if (error) throw traducir(error);
  return cargarCentro();
}

export async function equipo() {
  const { data: r, error } = await sb.rpc('equipo', { p_centro: centroId });
  if (error) throw traducir(error);
  return r || [];
}

export async function agregarMiembro(email, nuevoRol) {
  const { error } = await sb.rpc('agregar_miembro', { p_centro: centroId, p_email: email, p_rol: nuevoRol });
  if (error) throw traducir(error);
}

export async function quitarMiembro(userId) {
  const { error } = await sb.rpc('quitar_miembro', { p_centro: centroId, p_user: userId });
  if (error) throw traducir(error);
}

// ---------- Reservas públicas (modo nube) ----------

/** Carga los datos públicos de un centro. Devuelve false si el link no existe. */
export async function cargarPublico(slug) {
  const { data: r, error } = await sb.rpc('centro_publico', { p_slug: slug });
  if (error) throw traducir(error);
  if (!r) return false;
  publico = {
    slug,
    config: deFila(r.centro),
    servicios: r.servicios.map(deFila),
    profesionales: r.profesionales.map(deFila),
    clientas: [], ventas: [], turnos: [],
    fechaCargada: null,
  };
  return true;
}

/** Trae los horarios ocupados de un día (sin datos de clientas). */
export async function cargarOcupados(fecha) {
  const { data: r, error } = await sb.rpc('ocupados_publico', { p_slug: publico.slug, p_fecha: fecha });
  if (error) throw traducir(error);
  publico.turnos = (r || []).map((o) => ({ id: uid(), fecha, hora: o.hora, profId: o.prof_id, duracion: o.duracion, estado: 'confirmado' }));
  publico.fechaCargada = fecha;
}

export async function reservarPublico({ servicioId, profId, fecha, hora, nombre, telefono }) {
  const { data: id, error } = await sb.rpc('reservar_turno', {
    p_slug: publico.slug, p_servicio: servicioId, p_prof: profId, p_fecha: fecha, p_hora: hora, p_nombre: nombre, p_telefono: telefono,
  });
  if (error) throw traducir(error);
  return id;
}

// ---------- Agenda: horarios ----------

/** Duración en minutos de un turno. */
export function duracionTurno(t, fuente = data) {
  return t.duracion || fuente.servicios.find((s) => s.id === t.servicioId)?.duracion || 60;
}

export const finTurno = (t) => aHora(aMin(t.hora) + duracionTurno(t));

/**
 * Horarios libres de un profesional para un servicio de `duracion` minutos.
 * Con pasados=false no ofrece horarios que ya pasaron hoy (para reservas online).
 */
export function horariosLibres(fecha, profId, duracion, { pasados = true, fuente = data } = {}) {
  const { config, turnos } = fuente;
  const ini = aMin(config.apertura);
  const fin = aMin(config.cierre);
  const paso = Number(config.intervalo) || 30;
  const ocupados = turnos
    .filter((t) => t.fecha === fecha && t.profId === profId && t.estado !== 'cancelado')
    .map((t) => [aMin(t.hora), aMin(t.hora) + duracionTurno(t, fuente)]);
  const ahora = new Date();
  const limite = !pasados && fecha === hoy() ? ahora.getHours() * 60 + ahora.getMinutes() : -1;
  const libres = [];
  for (let m = ini; m + duracion <= fin; m += paso) {
    if (m <= limite) continue;
    if (ocupados.some(([a, b]) => m < b && m + duracion > a)) continue;
    libres.push(aHora(m));
  }
  return libres;
}

// ---------- Datos de ejemplo ----------

function seed() {
  const P = [
    { id: uid(), nombre: 'Sofía Ruiz', especialidad: 'Faciales', color: '#C2335E' },
    { id: uid(), nombre: 'Carla Benítez', especialidad: 'Uñas', color: '#5B47C8' },
    { id: uid(), nombre: 'Martín Paz', especialidad: 'Depilación láser', color: '#1E7A66' },
  ];
  const S = [
    { id: uid(), nombre: 'Limpieza facial profunda', duracion: 60, precio: 28000, profIds: [P[0].id] },
    { id: uid(), nombre: 'Peeling químico', duracion: 45, precio: 32000, profIds: [P[0].id] },
    { id: uid(), nombre: 'Esmaltado semipermanente', duracion: 60, precio: 16000, profIds: [P[1].id] },
    { id: uid(), nombre: 'Uñas esculpidas', duracion: 90, precio: 24000, profIds: [P[1].id] },
    { id: uid(), nombre: 'Depilación láser (zona)', duracion: 30, precio: 19000, profIds: [P[2].id] },
    { id: uid(), nombre: 'Masaje descontracturante', duracion: 60, precio: 22000, profIds: [P[0].id, P[2].id] },
  ];
  const C = [
    ['Lucía Gómez', '1155550101', 'Piel mixta.', 'Ácido salicílico'],
    ['Valentina Rossi', '1155550102', '', ''],
    ['Micaela Sosa', '1155550103', 'Prefiere turnos a la tarde.', ''],
    ['Florencia Díaz', '1155550104', '', ''],
    ['Agustina López', '1155550105', 'Paquete de 6 sesiones de láser.', ''],
    ['Camila Herrera', '1155550106', '', ''],
    ['Julieta Morales', '1155550107', 'Piel sensible.', ''],
    ['Martina Castro', '1155550108', '', ''],
  ].map(([nombre, telefono, notas, alergias]) => ({
    id: uid(), nombre, telefono, email: '', alergias, notas, creada: sumarDias(hoy(), -60),
  }));

  const turnos = [];
  const ventas = [];
  const medios = ['Efectivo', 'Transferencia', 'Tarjeta', 'QR / Mercado Pago'];
  let semilla = 7;
  const azar = () => (semilla = (semilla * 9301 + 49297) % 233280) / 233280;
  const alguno = (arr) => arr[Math.floor(azar() * arr.length)];

  // Historial de los últimos 25 días
  for (let dia = 25; dia >= 1; dia--) {
    const fecha = sumarDias(hoy(), -dia);
    if (new Date(`${fecha}T12:00:00`).getDay() === 0) continue; // domingos cerrado
    for (const p of P) {
      const delProf = S.filter((s) => s.profIds.includes(p.id));
      let hora = 9 * 60 + Math.floor(azar() * 3) * 60;
      const cantidad = 2 + Math.floor(azar() * 3);
      for (let k = 0; k < cantidad; k++) {
        const s = alguno(delProf);
        const c = alguno(C);
        const ausente = azar() < 0.1;
        const t = {
          id: uid(), fecha, hora: aHora(hora), profId: p.id, servicioId: s.id, clientaId: c.id,
          estado: ausente ? 'ausente' : 'atendido', sena: azar() < 0.4, origen: azar() < 0.5 ? 'online' : 'local', notas: '',
        };
        turnos.push(t);
        if (!ausente) {
          ventas.push({
            id: uid(), fecha, hora: aHora(hora + s.duracion), turnoId: t.id, clientaId: c.id, profId: p.id,
            servicioId: s.id, concepto: s.nombre, monto: s.precio, medio: alguno(medios),
          });
        }
        hora += s.duracion + 30;
      }
    }
  }

  // Agenda de hoy y mañana: [día, hora, profesional, servicio, clienta, estado, seña]
  const agenda = [
    [0, '09:00', 0, 0, 0, 'confirmado', true],
    [0, '10:30', 0, 1, 1, 'pendiente', false],
    [0, '09:30', 1, 2, 2, 'confirmado', false],
    [0, '11:00', 1, 3, 3, 'pendiente', true],
    [0, '10:00', 2, 4, 4, 'confirmado', true],
    [0, '16:00', 2, 5, 5, 'pendiente', false],
    [1, '09:00', 0, 5, 6, 'pendiente', false],
    [1, '15:00', 1, 2, 7, 'confirmado', true],
  ];
  for (const [d, hora, p, s, c, estado, sena] of agenda) {
    turnos.push({
      id: uid(), fecha: sumarDias(hoy(), d), hora, profId: P[p].id, servicioId: S[s].id, clientaId: C[c].id,
      estado, sena, origen: sena ? 'online' : 'local', notas: '',
    });
  }

  return {
    version: 1,
    config: { nombre: 'Bruma Estética', direccion: 'Palermo, CABA', apertura: '09:00', cierre: '20:00', intervalo: 30, comision: 40 },
    profesionales: P, servicios: S, clientas: C, turnos, ventas,
  };
}
