// Lumé — app principal: rutas, vistas y acciones.
// Cada vista es una función que devuelve HTML. Los botones usan data-action="..."
// y se resuelven en el objeto `acciones` más abajo.

import {
  db, update, reset, importar, exportar, horariosLibres, finTurno, iniciar, escuchar, sesion, modoNube,
  fuenteReserva, cargarPublico, cargarOcupados, reservarPublico, ingresar, registrarse, salir, crearCentro,
  equipo, agregarMiembro, quitarMiembro, pendientes, estadoSync,
} from './store.js';
import {
  esc, pesos, uid, hoy, horaActual, sumarDias, fechaLarga, fechaCorta, nombreMes,
  iniciales, soloDigitos, icon,
} from './util.js';

const $ = (s, el = document) => el.querySelector(s);
const main = $('#main');
const modal = $('#modal');
const modalForm = $('#modal-form');

const ESTADOS = { pendiente: 'Pendiente', confirmado: 'Confirmado', atendido: 'Atendido', cancelado: 'Cancelado', ausente: 'Ausente' };
const MEDIOS = ['Efectivo', 'Transferencia', 'Tarjeta', 'QR / Mercado Pago'];
const TITULOS = { agenda: 'Agenda', clientas: 'Clientas', caja: 'Caja', reportes: 'Reportes', ajustes: 'Ajustes', reservar: 'Reservar turno' };
const TITULOS_INTERNOS = { login: 'Ingresar', 'sin-centro': 'Tu centro', cargando: 'Cargando', error: 'Sin conexión' };
const ROLES = { dueno: 'Dueña/o', recepcion: 'Recepción', profesional: 'Profesional' };

// 'cargando' | 'listo' | 'login' | 'sin-centro' | 'error'
let estadoApp = 'cargando';
let estadoPublico = { slug: null, estado: null };

// Estado de la interfaz (no se guarda)
const ui = {
  agenda: hoy(),
  caja: hoy(),
  prof: 'todos',
  busqueda: '',
  mes: hoy().slice(0, 7),
  rs: { paso: 1 },
};

const porId = (arr, id) => arr.find((x) => x.id === id);
const servicio = (id) => porId(db().servicios, id) || { nombre: 'Servicio eliminado', duracion: 60, precio: 0, profIds: [] };
const clienta = (id) => porId(db().clientas, id) || { id: '', nombre: 'Clienta eliminada', telefono: '' };
const profesional = (id) => porId(db().profesionales, id) || { nombre: 'Sin asignar', color: '#8A7A88', especialidad: '' };

// ---------- Router ----------

let rutaAnterior = '';

function ruta() {
  const [, seccion = 'agenda', id] = location.hash.replace(/^#/, '').split('/');
  return { seccion: TITULOS[seccion] ? seccion : 'agenda', id };
}

function render() {
  const { seccion, id } = ruta();
  // En modo nube, sin sesión iniciada solo se ve la página pública de reservas
  const vista = seccion !== 'reservar' && estadoApp !== 'listo' ? estadoApp : seccion;
  const titulo = TITULOS[vista] || TITULOS_INTERNOS[vista];
  document.body.classList.toggle('publico', vista !== seccion || seccion === 'reservar');
  $('#titulo').textContent = vista === 'clientas' && id ? 'Ficha de clienta' : titulo;
  document.title = `${titulo} · Lumé`;
  document.querySelectorAll('.tabbar a').forEach((a) => {
    if (a.dataset.tab === seccion) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const vistas = {
    agenda: vistaAgenda, clientas: vistaClientas, caja: vistaCaja, reportes: vistaReportes, ajustes: vistaAjustes,
    reservar: vistaReservar, login: vistaLogin, 'sin-centro': vistaNuevoCentro, cargando: vistaCargando, error: vistaError,
  };
  main.innerHTML = vistas[vista](id);
  pintarEstado(estadoSync());
  const actual = location.hash;
  if (actual !== rutaAnterior) { window.scrollTo(0, 0); rutaAnterior = actual; }
}

window.addEventListener('hashchange', render);

// ---------- Componentes ----------

const vacio = (texto) => `<div class="vacio"><p>${esc(texto)}</p></div>`;

function barraFecha(scope) {
  const valor = ui[scope];
  return `
  <div class="barra-fecha">
    <button class="icono-btn" data-action="dia" data-scope="${scope}" data-n="-1" aria-label="Día anterior">${icon('izq')}</button>
    <div class="fecha-centro">
      <strong>${esc(fechaLarga(valor))}</strong>
      <input type="date" value="${valor}" data-change="fecha" data-scope="${scope}" aria-label="Elegir fecha">
    </div>
    <button class="icono-btn" data-action="dia" data-scope="${scope}" data-n="1" aria-label="Día siguiente">${icon('der')}</button>
  </div>
  ${valor !== hoy() ? `<p class="centrado"><button class="btn-link" data-action="hoy" data-scope="${scope}">Volver a hoy</button></p>` : ''}`;
}

function barras(filas) {
  if (!filas.length) return vacio('Sin datos para este período.');
  const max = Math.max(...filas.map((f) => f[1]), 1);
  return `<div class="barras">${filas.map(([nombre, valor, color]) => `
    <div class="barra">
      <span class="barra-nombre">${esc(nombre)}</span>
      <span class="barra-pista"><span style="width:${Math.max(3, (valor / max) * 100)}%;${color ? `background:${color}` : ''}"></span></span>
      <span class="barra-valor">${pesos(valor)}</span>
    </div>`).join('')}</div>`;
}

// ---------- Agenda ----------

function vistaAgenda() {
  const d = db();
  const delDia = d.turnos.filter((t) => t.fecha === ui.agenda);
  const lista = delDia
    .filter((t) => ui.prof === 'todos' || t.profId === ui.prof)
    .sort((a, b) => a.hora.localeCompare(b.hora) || a.profId.localeCompare(b.profId));
  const activos = lista.filter((t) => t.estado !== 'cancelado');
  const confirmados = activos.filter((t) => t.estado === 'confirmado').length;
  const estimado = activos.filter((t) => t.estado !== 'ausente').reduce((s, t) => s + servicio(t.servicioId).precio, 0);

  const chip = (id, nombre, color) =>
    `<button class="chip" data-action="filtro-prof" data-id="${id}" aria-pressed="${ui.prof === id}">${color ? `<i style="background:${color}"></i>` : ''}${esc(nombre)}</button>`;

  return `
  ${barraFecha('agenda')}
  <div class="chips" role="group" aria-label="Filtrar por profesional">
    ${chip('todos', 'Todos')}
    ${d.profesionales.map((p) => chip(p.id, p.nombre.split(' ')[0], p.color)).join('')}
  </div>
  <p class="resumen">${activos.length} turnos · ${confirmados} confirmados · ${pesos(estimado)} estimado</p>
  <div class="lista">${lista.length ? lista.map(tarjetaTurno).join('') : vacio('No hay turnos para este día.')}</div>
  <button class="fab" data-action="nuevo-turno">${icon('mas')}<span>Turno</span></button>`;
}

function tarjetaTurno(t) {
  const s = servicio(t.servicioId);
  const c = clienta(t.clientaId);
  const p = profesional(t.profId);
  const venta = db().ventas.find((v) => v.turnoId === t.id);
  const b = (accion, texto, extra = '', clase = 'btn-claro') =>
    `<button class="btn ${clase} btn-chico" data-action="${accion}" data-id="${t.id}" ${extra}>${texto}</button>`;

  let acciones = '';
  if (t.estado === 'pendiente') {
    acciones = b('estado', 'Confirmar', 'data-estado="confirmado"', 'btn-primario') + b('recordar', `${icon('chat', 16)} Recordar`) + b('estado', 'Cancelar', 'data-estado="cancelado"', 'btn-texto');
  } else if (t.estado === 'confirmado') {
    acciones = b('cobrar', 'Atendido y cobrar', '', 'btn-primario') + b('recordar', `${icon('chat', 16)} Recordar`) + b('estado', 'Ausente', 'data-estado="ausente"', 'btn-texto') + b('estado', 'Cancelar', 'data-estado="cancelado"', 'btn-texto');
  } else if (t.estado === 'atendido') {
    acciones = venta ? `<span class="cobrado">${icon('check', 16)} Cobrado ${pesos(venta.monto)} · ${esc(venta.medio)}</span>` : b('cobrar', 'Cobrar', '', 'btn-primario');
  } else {
    acciones = b('estado', 'Reabrir turno', 'data-estado="pendiente"', 'btn-texto');
  }

  return `
  <article class="turno estado-${t.estado}" style="--c:${p.color}">
    <div class="turno-hora"><strong>${t.hora}</strong><span>${finTurno(t)}</span></div>
    <div class="turno-info">
      <h3>${esc(s.nombre)}</h3>
      <p>${c.id ? `<a href="#/clientas/${c.id}">${esc(c.nombre)}</a>` : esc(c.nombre)} · ${esc(p.nombre)}</p>
      <p class="tags">
        <span class="tag tag-${t.estado}">${ESTADOS[t.estado]}</span>
        ${t.sena ? '<span class="tag">Seña pagada</span>' : ''}
        ${t.origen === 'online' ? '<span class="tag">Reserva online</span>' : ''}
      </p>
      ${t.notas ? `<p class="nota">${esc(t.notas)}</p>` : ''}
      <div class="acciones">${acciones}</div>
    </div>
  </article>`;
}

function opcionesProfesional(servicioId, seleccionado) {
  const s = servicio(servicioId);
  const lista = db().profesionales.filter((p) => !s.profIds?.length || s.profIds.includes(p.id));
  return lista.map((p) => `<option value="${p.id}" ${p.id === seleccionado ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('');
}

function opcionesHora(fecha, profId, servicioId, seleccionada, pasados = true) {
  const libres = profId ? horariosLibres(fecha, profId, servicio(servicioId).duracion, { pasados }) : [];
  if (!libres.length) return '<option value="">Sin horarios libres</option>';
  return libres.map((h) => `<option ${h === seleccionada ? 'selected' : ''}>${h}</option>`).join('');
}

function formTurno(pre = {}) {
  const d = db();
  if (!d.servicios.length || !d.profesionales.length) {
    toast('Primero cargá servicios y profesionales en Ajustes.');
    return;
  }
  const servicioId = pre.servicioId || d.servicios[0].id;
  const fecha = pre.fecha || ui.agenda;
  const profs = d.profesionales.filter((p) => !servicio(servicioId).profIds?.length || servicio(servicioId).profIds.includes(p.id));
  const profId = pre.profId || (ui.prof !== 'todos' && profs.some((p) => p.id === ui.prof) ? ui.prof : profs[0]?.id);
  const clientas = [...d.clientas].sort((a, b) => a.nombre.localeCompare(b.nombre));

  abrirModal('Nuevo turno', `
    <label>Clienta
      <select name="clientaId" required>
        <option value="">Elegí una clienta…</option>
        ${clientas.map((c) => `<option value="${c.id}" ${c.id === pre.clientaId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
        <option value="__nueva">+ Nueva clienta</option>
      </select>
    </label>
    <div id="nueva-clienta" class="grupo" hidden>
      <label>Nombre y apellido<input name="nuevoNombre" autocomplete="off"></label>
      <label>Teléfono (WhatsApp)<input name="nuevoTel" type="tel" inputmode="tel"></label>
    </div>
    <label>Servicio
      <select name="servicioId">
        ${d.servicios.map((s) => `<option value="${s.id}" ${s.id === servicioId ? 'selected' : ''}>${esc(s.nombre)} · ${s.duracion} min · ${pesos(s.precio)}</option>`).join('')}
      </select>
    </label>
    <label>Profesional<select name="profId">${opcionesProfesional(servicioId, profId)}</select></label>
    <div class="fila">
      <label>Fecha<input type="date" name="fecha" value="${fecha}" required></label>
      <label>Hora<select name="hora" required>${opcionesHora(fecha, profId, servicioId)}</select></label>
    </div>
    <label class="check"><input type="checkbox" name="sena"> Seña pagada</label>
    <label>Notas<textarea name="notas" rows="2" placeholder="Opcional"></textarea></label>
  `, (v) => {
    let clientaId = v.clientaId;
    if (!clientaId) return 'Elegí una clienta.';
    if (clientaId === '__nueva') {
      if (!v.nuevoNombre?.trim()) return 'Escribí el nombre de la clienta nueva.';
      clientaId = uid();
      update((d) => d.clientas.push({ id: clientaId, nombre: v.nuevoNombre.trim(), telefono: v.nuevoTel?.trim() || '', email: '', alergias: '', notas: '', creada: hoy() }));
    }
    if (!v.hora) return 'No hay horarios libres para ese día y profesional.';
    update((d) => d.turnos.push({
      id: uid(), fecha: v.fecha, hora: v.hora, profId: v.profId, servicioId: v.servicioId, clientaId,
      estado: 'confirmado', sena: !!v.sena, origen: 'local', notas: v.notas?.trim() || '',
    }));
    ui.agenda = v.fecha;
    toast('Turno agendado');
    if (ruta().seccion !== 'agenda') location.hash = '#/agenda';
  }, {
    alCambiar(form, e) {
      const n = e.target.name;
      if (n === 'clientaId') $('#nueva-clienta', form).hidden = e.target.value !== '__nueva';
      if (n === 'servicioId') form.profId.innerHTML = opcionesProfesional(form.servicioId.value, form.profId.value);
      if (['servicioId', 'profId', 'fecha'].includes(n)) {
        form.hora.innerHTML = opcionesHora(form.fecha.value, form.profId.value, form.servicioId.value, form.hora.value);
      }
    },
  });
}

function formCobro(turnoId) {
  const t = porId(db().turnos, turnoId);
  if (!t) return;
  const s = servicio(t.servicioId);
  const c = clienta(t.clientaId);
  abrirModal('Registrar cobro', `
    <p class="muted">${esc(s.nombre)} · ${esc(c.nombre)}${t.sena ? ' · tenía seña pagada' : ''}</p>
    <label>Monto a cobrar<input type="number" name="monto" min="0" step="1" inputmode="numeric" value="${s.precio}" required></label>
    <label>Medio de pago
      <select name="medio">${MEDIOS.map((m) => `<option>${m}</option>`).join('')}</select>
    </label>
  `, (v) => {
    const monto = Number(v.monto);
    if (!(monto >= 0)) return 'Ingresá un monto válido.';
    update((d) => {
      d.ventas.push({ id: uid(), fecha: hoy(), hora: horaActual(), turnoId: t.id, clientaId: t.clientaId, profId: t.profId,
        servicioId: t.servicioId, concepto: s.nombre, monto, medio: v.medio });
      porId(d.turnos, t.id).estado = 'atendido';
    });
    toast(`Cobro de ${pesos(monto)} registrado`);
  }, { textoBoton: 'Registrar cobro' });
}

function recordar(turnoId) {
  const t = porId(db().turnos, turnoId);
  const c = clienta(t.clientaId);
  const tel = soloDigitos(c.telefono);
  if (!tel) { toast('La clienta no tiene teléfono cargado.'); return; }
  const { nombre } = db().config;
  const msg = `¡Hola ${c.nombre.split(' ')[0]}! Te recordamos tu turno de ${servicio(t.servicioId).nombre} el ${fechaLarga(t.fecha)} a las ${t.hora} en ${nombre}. Respondé SÍ para confirmar o avisanos si no podés venir.`;
  // Argentina: 549 + número sin 0 ni 15. Ajustá el prefijo si trabajás en otro país.
  const numero = tel.startsWith('54') ? tel : `549${tel.replace(/^0/, '')}`;
  window.open(`https://wa.me/${numero}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
}

// ---------- Clientas ----------

function vistaClientas(id) {
  if (id) return fichaClienta(id);
  return `
  <div class="buscador">
    <input id="buscar" type="search" placeholder="Buscar por nombre o teléfono" value="${esc(ui.busqueda)}" aria-label="Buscar clientas" autocomplete="off">
  </div>
  <div id="lista-clientas" class="lista">${listaClientas()}</div>
  <button class="fab" data-action="nueva-clienta">${icon('mas')}<span>Clienta</span></button>`;
}

function listaClientas() {
  const q = ui.busqueda.trim().toLowerCase();
  const d = db();
  const lista = d.clientas
    .filter((c) => !q || c.nombre.toLowerCase().includes(q) || soloDigitos(c.telefono).includes(soloDigitos(q) || '§'))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  if (!lista.length) return vacio(q ? 'No encontramos clientas con esa búsqueda.' : 'Todavía no cargaste clientas.');
  return lista.map((c) => {
    const visitas = d.turnos.filter((t) => t.clientaId === c.id && t.estado === 'atendido').length;
    return `
    <a class="fila-clienta" href="#/clientas/${c.id}">
      <span class="avatar">${esc(iniciales(c.nombre))}</span>
      <span class="fila-texto"><strong>${esc(c.nombre)}</strong><small>${esc(c.telefono || 'Sin teléfono')} · ${visitas} ${visitas === 1 ? 'visita' : 'visitas'}</small></span>
      ${icon('der')}
    </a>`;
  }).join('');
}

function fichaClienta(id) {
  const d = db();
  const c = porId(d.clientas, id);
  if (!c) return `${vacio('No encontramos esta clienta.')}<p class="centrado"><a class="btn btn-claro" href="#/clientas">Volver</a></p>`;
  const turnos = d.turnos.filter((t) => t.clientaId === id).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
  const atendidos = turnos.filter((t) => t.estado === 'atendido');
  const gastado = d.ventas.filter((v) => v.clientaId === id).reduce((s, v) => s + v.monto, 0);
  const ausencias = turnos.filter((t) => t.estado === 'ausente').length;
  const proximo = turnos.filter((t) => t.fecha >= hoy() && ['pendiente', 'confirmado'].includes(t.estado)).pop();

  return `
  <p><a class="btn-link" href="#/clientas">${icon('izq', 16)} Todas las clientas</a></p>
  <section class="card ficha-cabecera">
    <span class="avatar avatar-grande">${esc(iniciales(c.nombre))}</span>
    <div>
      <h2>${esc(c.nombre)}</h2>
      <p class="muted">${esc(c.telefono || 'Sin teléfono')}${c.email ? ` · ${esc(c.email)}` : ''}</p>
    </div>
    <div class="acciones">
      <button class="btn btn-primario btn-chico" data-action="nuevo-turno" data-clienta="${c.id}">${icon('mas', 16)} Turno</button>
      ${c.telefono ? `<a class="btn btn-claro btn-chico" href="https://wa.me/${soloDigitos(c.telefono).startsWith('54') ? soloDigitos(c.telefono) : `549${soloDigitos(c.telefono)}`}" target="_blank" rel="noopener">${icon('chat', 16)} WhatsApp</a>` : ''}
      <button class="btn btn-claro btn-chico" data-action="editar-clienta" data-id="${c.id}">${icon('editar', 16)} Editar</button>
    </div>
  </section>

  <div class="kpis">
    <div class="kpi"><span>Visitas</span><strong>${atendidos.length}</strong></div>
    <div class="kpi"><span>Total gastado</span><strong>${pesos(gastado)}</strong></div>
    <div class="kpi"><span>Ausencias</span><strong>${ausencias}</strong></div>
    <div class="kpi"><span>Próximo turno</span><strong class="kpi-chico">${proximo ? `${fechaCorta(proximo.fecha)} ${proximo.hora}` : '—'}</strong></div>
  </div>

  <form class="card" data-submit="notas-clienta" data-id="${c.id}">
    <h2>Ficha</h2>
    <label>Alergias o contraindicaciones<input name="alergias" value="${esc(c.alergias)}" placeholder="Ej: alergia al ácido salicílico"></label>
    <label>Notas<textarea name="notas" rows="4" placeholder="Tipo de piel, preferencias, tratamientos…">${esc(c.notas)}</textarea></label>
    <button class="btn btn-primario" type="submit">Guardar ficha</button>
  </form>

  <section class="card">
    <h2>Historial</h2>
    ${turnos.length ? `<ul class="historial">${turnos.map((t) => `
      <li>
        <span><strong>${esc(servicio(t.servicioId).nombre)}</strong><small>${fechaCorta(t.fecha)} · ${t.hora} · ${esc(profesional(t.profId).nombre)}</small></span>
        <span class="tag tag-${t.estado}">${ESTADOS[t.estado]}</span>
      </li>`).join('')}</ul>` : vacio('Sin turnos todavía.')}
  </section>

  <p class="centrado"><button class="btn btn-texto peligro" data-action="borrar-clienta" data-id="${c.id}">${icon('basura', 16)} Eliminar clienta</button></p>`;
}

function formClienta(id) {
  const c = id ? porId(db().clientas, id) : { nombre: '', telefono: '', email: '', alergias: '', notas: '' };
  abrirModal(id ? 'Editar clienta' : 'Nueva clienta', `
    <label>Nombre y apellido<input name="nombre" value="${esc(c.nombre)}" required autocomplete="off"></label>
    <label>Teléfono (WhatsApp)<input name="telefono" type="tel" inputmode="tel" value="${esc(c.telefono)}" placeholder="11 5555 0000"></label>
    <label>Email<input name="email" type="email" value="${esc(c.email)}"></label>
    ${id ? '' : `<label>Alergias o contraindicaciones<input name="alergias"></label><label>Notas<textarea name="notas" rows="2"></textarea></label>`}
  `, (v) => {
    if (!v.nombre?.trim()) return 'El nombre es obligatorio.';
    if (id) {
      update((d) => Object.assign(porId(d.clientas, id), { nombre: v.nombre.trim(), telefono: v.telefono.trim(), email: v.email.trim() }));
      toast('Datos actualizados');
    } else {
      const nueva = { id: uid(), nombre: v.nombre.trim(), telefono: v.telefono.trim(), email: v.email.trim(), alergias: v.alergias?.trim() || '', notas: v.notas?.trim() || '', creada: hoy() };
      update((d) => d.clientas.push(nueva));
      toast('Clienta agregada');
      location.hash = `#/clientas/${nueva.id}`;
    }
  });
}

// ---------- Caja ----------

function vistaCaja() {
  const ventas = db().ventas.filter((v) => v.fecha === ui.caja).sort((a, b) => b.hora.localeCompare(a.hora));
  const total = ventas.reduce((s, v) => s + v.monto, 0);
  const porMedio = MEDIOS.map((m) => [m, ventas.filter((v) => v.medio === m).reduce((s, v) => s + v.monto, 0)]);

  return `
  ${barraFecha('caja')}
  <div class="kpis">
    <div class="kpi kpi-destacado"><span>Total del día</span><strong>${pesos(total)}</strong></div>
    <div class="kpi"><span>Cobros</span><strong>${ventas.length}</strong></div>
  </div>
  <section class="card">
    <h2>Por medio de pago</h2>
    <ul class="tabla-simple">${porMedio.map(([m, v]) => `<li><span>${m}</span><strong>${pesos(v)}</strong></li>`).join('')}</ul>
  </section>
  <section class="card">
    <h2>Movimientos</h2>
    ${ventas.length ? `<ul class="historial">${ventas.map((v) => `
      <li>
        <span><strong>${esc(v.concepto)}</strong><small>${v.hora} · ${esc(v.clientaId ? clienta(v.clientaId).nombre : 'Venta de mostrador')} · ${esc(v.medio)}</small></span>
        <span class="monto">${pesos(v.monto)}</span>
        <button class="icono-btn chico" data-action="anular-venta" data-id="${v.id}" aria-label="Anular ${esc(v.concepto)}">${icon('x', 16)}</button>
      </li>`).join('')}</ul>` : vacio('No hay cobros registrados este día.')}
  </section>
  <button class="fab" data-action="venta-manual">${icon('plata')}<span>Venta</span></button>`;
}

function formVenta() {
  const d = db();
  abrirModal('Venta de mostrador', `
    <label>Concepto<input name="concepto" placeholder="Ej: Crema hidratante" required></label>
    <div class="fila">
      <label>Monto<input type="number" name="monto" min="0" step="1" inputmode="numeric" required></label>
      <label>Medio de pago<select name="medio">${MEDIOS.map((m) => `<option>${m}</option>`).join('')}</select></label>
    </div>
    <label>Clienta (opcional)
      <select name="clientaId"><option value="">Sin clienta</option>${[...d.clientas].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select>
    </label>
  `, (v) => {
    if (!v.concepto?.trim()) return 'Escribí qué vendiste.';
    const monto = Number(v.monto);
    if (!(monto > 0)) return 'Ingresá un monto mayor a cero.';
    update((d) => d.ventas.push({ id: uid(), fecha: ui.caja, hora: horaActual(), turnoId: null, clientaId: v.clientaId || null,
      profId: null, servicioId: null, concepto: v.concepto.trim(), monto, medio: v.medio }));
    toast('Venta registrada');
  }, { textoBoton: 'Registrar venta' });
}

// ---------- Reportes ----------

function vistaReportes() {
  const d = db();
  const ventas = d.ventas.filter((v) => v.fecha.startsWith(ui.mes));
  const turnos = d.turnos.filter((t) => t.fecha.startsWith(ui.mes));
  const total = ventas.reduce((s, v) => s + v.monto, 0);
  const atendidos = turnos.filter((t) => t.estado === 'atendido').length;
  const ausentes = turnos.filter((t) => t.estado === 'ausente').length;
  const online = turnos.filter((t) => t.origen === 'online').length;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  const agrupar = (clave) => {
    const m = new Map();
    for (const v of ventas) m.set(clave(v), (m.get(clave(v)) || 0) + v.monto);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const porServicio = agrupar((v) => v.concepto).slice(0, 8);
  const comision = Number(d.config.comision) || 0;
  const porProf = d.profesionales.map((p) => {
    const monto = ventas.filter((v) => v.profId === p.id).reduce((s, v) => s + v.monto, 0);
    return { p, monto, turnos: turnos.filter((t) => t.profId === p.id && t.estado === 'atendido').length };
  }).sort((a, b) => b.monto - a.monto);

  return `
  <label class="selector-mes">Mes
    <input type="month" value="${ui.mes}" data-change="mes">
  </label>
  <p class="resumen">${esc(nombreMes(ui.mes))}</p>
  <div class="kpis kpis-4">
    <div class="kpi kpi-destacado"><span>Ventas</span><strong>${pesos(total)}</strong></div>
    <div class="kpi"><span>Turnos atendidos</span><strong>${atendidos}</strong></div>
    <div class="kpi"><span>Ticket promedio</span><strong>${pesos(ventas.length ? total / ventas.length : 0)}</strong></div>
    <div class="kpi"><span>Ausencias</span><strong>${pct(ausentes, atendidos + ausentes)}%</strong></div>
  </div>
  <section class="card">
    <h2>Servicios más vendidos</h2>
    ${barras(porServicio)}
  </section>
  <section class="card">
    <h2>Por profesional</h2>
    <p class="muted">Comisión configurada: ${comision}% de lo que factura cada profesional.</p>
    <div class="tabla-scroll">
      <table class="tabla">
        <thead><tr><th scope="col">Profesional</th><th scope="col">Turnos</th><th scope="col">Facturado</th><th scope="col">Comisión</th></tr></thead>
        <tbody>${porProf.map(({ p, monto, turnos: n }) => `
          <tr><td><i class="punto" style="background:${p.color}"></i>${esc(p.nombre)}</td><td>${n}</td><td>${pesos(monto)}</td><td>${pesos((monto * comision) / 100)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  </section>
  <section class="card">
    <h2>Reservas online</h2>
    <p><strong>${pct(online, turnos.length)}%</strong> de los turnos del mes llegaron por el link de reservas (${online} de ${turnos.length}).</p>
  </section>`;
}

// ---------- Ajustes ----------

function vistaAjustes() {
  const d = db();
  const c = d.config;
  const link = linkReservas();
  const esDueno = !modoNube || sesion().rol === 'dueno';
  return `
  ${modoNube ? tarjetaCuenta() : ''}
  <form class="card" data-submit="config">
    ${esDueno ? '' : '<p class="muted">Solo la dueña o el dueño puede cambiar estos datos.</p>'}
    <h2>Tu centro</h2>
    <label>Nombre del centro<input name="nombre" value="${esc(c.nombre)}" required></label>
    <label>Dirección<input name="direccion" value="${esc(c.direccion)}"></label>
    <div class="fila">
      <label>Abre<input type="time" name="apertura" value="${c.apertura}" required></label>
      <label>Cierra<input type="time" name="cierre" value="${c.cierre}" required></label>
    </div>
    <div class="fila">
      <label>Turnos cada
        <select name="intervalo">${[15, 30, 60].map((m) => `<option value="${m}" ${Number(c.intervalo) === m ? 'selected' : ''}>${m} min</option>`).join('')}</select>
      </label>
      <label>Comisión profesionales (%)<input type="number" name="comision" min="0" max="100" value="${c.comision}"></label>
    </div>
    <button class="btn btn-primario" type="submit">Guardar</button>
  </form>

  <section class="card">
    <h2>Link de reservas online</h2>
    <p class="muted">Compartilo en Instagram, WhatsApp o Google para que tus clientas reserven solas.</p>
    <p class="link-reservas">${esc(link)}</p>
    <div class="acciones">
      <button class="btn btn-claro btn-chico" data-action="copiar-link">${icon('link', 16)} Copiar link</button>
      <a class="btn btn-claro btn-chico" href="#/reservar">Ver como clienta</a>
    </div>
  </section>

  <section class="card">
    <div class="card-titulo"><h2>Profesionales</h2><button class="btn btn-claro btn-chico" data-action="form-prof">${icon('mas', 16)} Agregar</button></div>
    <ul class="historial">${d.profesionales.map((p) => `
      <li>
        <span><strong><i class="punto" style="background:${p.color}"></i>${esc(p.nombre)}</strong><small>${esc(p.especialidad || 'Sin especialidad')}</small></span>
        <button class="icono-btn chico" data-action="form-prof" data-id="${p.id}" aria-label="Editar ${esc(p.nombre)}">${icon('editar', 16)}</button>
        <button class="icono-btn chico" data-action="borrar-prof" data-id="${p.id}" aria-label="Eliminar ${esc(p.nombre)}">${icon('basura', 16)}</button>
      </li>`).join('') || '<li>Todavía no hay profesionales.</li>'}</ul>
  </section>

  <section class="card">
    <div class="card-titulo"><h2>Servicios</h2><button class="btn btn-claro btn-chico" data-action="form-servicio">${icon('mas', 16)} Agregar</button></div>
    <ul class="historial">${d.servicios.map((s) => `
      <li>
        <span><strong>${esc(s.nombre)}</strong><small>${s.duracion} min · ${pesos(s.precio)}</small></span>
        <button class="icono-btn chico" data-action="form-servicio" data-id="${s.id}" aria-label="Editar ${esc(s.nombre)}">${icon('editar', 16)}</button>
        <button class="icono-btn chico" data-action="borrar-servicio" data-id="${s.id}" aria-label="Eliminar ${esc(s.nombre)}">${icon('basura', 16)}</button>
      </li>`).join('') || '<li>Todavía no hay servicios.</li>'}</ul>
  </section>

  <section class="card">
    <h2>Instalar en el celular</h2>
    <p class="muted">En Android, abrí esta página en Chrome y tocá <strong>Instalar</strong> (o el menú ⋮ → <em>Instalar app</em>). Queda con ícono propio y funciona sin conexión.</p>
    <button class="btn btn-claro btn-chico" data-action="instalar">${icon('descarga', 16)} Instalar Lumé</button>
  </section>

  <section class="card">
    <h2>Copia de seguridad</h2>
    <p class="muted">${modoNube
      ? 'Los datos están en la nube. Restaurar una copia o cargar los datos de ejemplo reemplaza los datos de todo el equipo.'
      : 'Los datos se guardan en este dispositivo. Descargá una copia seguido para no perderlos.'}</p>
    <div class="acciones">
      <button class="btn btn-claro btn-chico" data-action="exportar">${icon('descarga', 16)} Descargar copia</button>
      <label class="btn btn-claro btn-chico archivo">Restaurar copia<input type="file" accept="application/json,.json" data-change="importar"></label>
      <button class="btn btn-texto btn-chico peligro" data-action="reset">Restablecer datos de ejemplo</button>
    </div>
  </section>
  <p class="centrado muted chico">Lumé · código abierto (licencia MIT)</p>`;
}

function formProfesional(id) {
  const p = id ? porId(db().profesionales, id) : { nombre: '', especialidad: '', color: '#C2335E' };
  abrirModal(id ? 'Editar profesional' : 'Nuevo profesional', `
    <label>Nombre y apellido<input name="nombre" value="${esc(p.nombre)}" required></label>
    <label>Especialidad<input name="especialidad" value="${esc(p.especialidad)}" placeholder="Ej: Faciales"></label>
    <label>Color en la agenda<input type="color" name="color" value="${p.color}"></label>
  `, (v) => {
    if (!v.nombre?.trim()) return 'El nombre es obligatorio.';
    update((d) => {
      if (id) Object.assign(porId(d.profesionales, id), { nombre: v.nombre.trim(), especialidad: v.especialidad.trim(), color: v.color });
      else d.profesionales.push({ id: uid(), nombre: v.nombre.trim(), especialidad: v.especialidad.trim(), color: v.color });
    });
    toast('Profesional guardado');
  });
}

function formServicio(id) {
  const d = db();
  const s = id ? porId(d.servicios, id) : { nombre: '', duracion: 60, precio: 0, profIds: d.profesionales.map((p) => p.id) };
  abrirModal(id ? 'Editar servicio' : 'Nuevo servicio', `
    <label>Nombre<input name="nombre" value="${esc(s.nombre)}" required></label>
    <div class="fila">
      <label>Duración (min)<input type="number" name="duracion" min="5" step="5" value="${s.duracion}" required></label>
      <label>Precio ($)<input type="number" name="precio" min="0" step="1" value="${s.precio}" required></label>
    </div>
    <fieldset><legend>Lo realizan</legend>
      ${d.profesionales.map((p) => `<label class="check"><input type="checkbox" name="profIds" value="${p.id}" ${s.profIds?.includes(p.id) ? 'checked' : ''}> ${esc(p.nombre)}</label>`).join('')}
    </fieldset>
  `, (v, fd) => {
    if (!v.nombre?.trim()) return 'El nombre es obligatorio.';
    const profIds = fd.getAll('profIds');
    if (!profIds.length) return 'Elegí al menos un profesional.';
    const datos = { nombre: v.nombre.trim(), duracion: Number(v.duracion) || 60, precio: Number(v.precio) || 0, profIds };
    update((d) => {
      if (id) Object.assign(porId(d.servicios, id), datos);
      else d.servicios.push({ id: uid(), ...datos });
    });
    toast('Servicio guardado');
  });
}

// ---------- Cuenta, equipo y acceso (modo nube) ----------

function linkReservas() {
  const base = `${location.origin}${location.pathname}#/reservar`;
  return modoNube ? `${base}/${sesion().slug}` : base;
}

function tarjetaCuenta() {
  const s = sesion();
  const esDueno = s.rol === 'dueno';
  if (ui.equipo === undefined) {
    ui.equipo = null;
    equipo().then((l) => { ui.equipo = l; render(); }).catch((e) => { ui.equipo = []; toast(e.message); });
  }
  const lista = ui.equipo === null
    ? '<p class="muted">Cargando equipo…</p>'
    : `<ul class="historial">${ui.equipo.map((m) => `
      <li>
        <span><strong>${esc(m.email)}</strong><small>${ROLES[m.rol] || esc(m.rol)}${m.email === s.email ? ' · vos' : ''}</small></span>
        ${esDueno && m.email !== s.email ? `<button class="icono-btn chico" data-action="quitar-miembro" data-id="${m.user_id}" aria-label="Quitar a ${esc(m.email)}">${icon('basura', 16)}</button>` : ''}
      </li>`).join('')}</ul>`;
  return `
  <section class="card">
    <h2>Cuenta y equipo</h2>
    <p class="muted">Ingresaste como <strong>${esc(s.email)}</strong> (${ROLES[s.rol] || s.rol}).</p>
    ${lista}
    ${esDueno ? `
    <form data-submit="agregar-miembro" class="grupo">
      <p class="chico muted">Para sumar a alguien, primero tiene que crear su cuenta en esta app con su email. Después la agregás acá.</p>
      <label>Email<input type="email" name="email" required autocomplete="off"></label>
      <label>Rol
        <select name="rol"><option value="recepcion">Recepción</option><option value="profesional">Profesional</option><option value="dueno">Dueña/o</option></select>
      </label>
      <button class="btn btn-claro" type="submit">${icon('mas', 16)} Sumar al equipo</button>
    </form>` : ''}
    <div class="acciones"><button class="btn btn-texto btn-chico" data-action="salir">Cerrar sesión</button></div>
  </section>`;
}

const logoGrande = `<span class="logo logo-grande" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><path d="M12 3c1.5 4 4.5 6 8 7-3.5 1-6.5 3-8 7-1.5-4-4.5-6-8-7 3.5-1 6.5-3 8-7z"/></svg></span>`;

function vistaLogin() {
  return `
  <section class="reserva acceso">
    <header class="reserva-cabecera">${logoGrande}<div><h2>Lumé</h2><p class="muted">Ingresá con la cuenta de tu centro</p></div></header>
    <form data-submit="ingresar">
      <label>Email<input type="email" name="email" required autocomplete="email"></label>
      <label>Contraseña<input type="password" name="clave" required minlength="6" autocomplete="current-password"></label>
      <p class="error" role="alert" hidden></p>
      <button class="btn btn-primario btn-ancho" type="submit" name="modo" value="ingresar">Ingresar</button>
      <button class="btn btn-claro btn-ancho" type="submit" name="modo" value="registrarse">Crear cuenta nueva</button>
    </form>
  </section>`;
}

function vistaNuevoCentro() {
  return `
  <section class="reserva acceso">
    <header class="reserva-cabecera">${logoGrande}<div><h2>Creá tu centro</h2><p class="muted">Tu cuenta todavía no pertenece a ningún centro.</p></div></header>
    <form data-submit="crear-centro">
      <label>Nombre del centro<input name="nombre" required data-change="auto-slug" placeholder="Ej: Bruma Estética"></label>
      <label>Link de reservas
        <input name="slug" required pattern="[a-z0-9\-]{3,40}" placeholder="bruma-estetica">
      </label>
      <p class="chico muted">Tus clientas van a reservar en …/#/reservar/<strong>tu-link</strong>. Solo minúsculas, números y guiones.</p>
      <p class="error" role="alert" hidden></p>
      <button class="btn btn-primario btn-ancho" type="submit">Crear centro</button>
    </form>
    <p class="chico muted">¿Trabajás en un centro que ya usa Lumé? Pedile a la dueña o al dueño que te sume con tu email (${esc(sesion().email)}) y volvé a entrar.</p>
    <div class="acciones"><button class="btn btn-claro btn-chico" data-action="recargar">Ya me sumaron</button><button class="btn btn-texto btn-chico" data-action="salir">Cerrar sesión</button></div>
  </section>`;
}

const vistaCargando = () => '<div class="vacio"><p>Cargando…</p></div>';

const vistaError = () => `
  <div class="vacio">
    <p><strong>No pudimos conectarnos.</strong></p>
    <p>Revisá tu conexión a internet y probá de nuevo.</p>
    <p style="margin-top:12px"><button class="btn btn-primario" data-action="recargar">Reintentar</button></p>
  </div>`;

function mostrarError(form, texto) {
  const el = $('.error', form);
  if (!el) { toast(texto); return; }
  el.textContent = texto;
  el.hidden = !texto;
}

function ocupado(form, si, texto) {
  form.querySelectorAll('button').forEach((b) => { b.disabled = si; });
  const b = form.querySelector('button[type=submit]');
  if (si) { b.dataset.texto = b.textContent; b.textContent = texto; } else if (b.dataset.texto) b.textContent = b.dataset.texto;
}

// ---------- Reserva online (vista pública) ----------

function vistaReservar(slug) {
  if (modoNube) {
    if (estadoApp === 'cargando') return vistaCargando(); // todavía no se conectó a Supabase
    if (!slug) return vacio('Este link de reservas está incompleto. Pedile al centro el link correcto.');
    const pub = fuenteReserva();
    if (!pub || pub.slug !== slug) {
      if (estadoPublico.slug !== slug) {
        estadoPublico = { slug, estado: 'cargando' };
        cargarPublico(slug)
          .then((ok) => { estadoPublico.estado = ok ? 'ok' : 'no-existe'; ui.rs = { paso: 1 }; render(); })
          .catch(() => { estadoPublico.estado = 'error'; render(); });
      }
      if (estadoPublico.estado === 'no-existe') return vacio('No encontramos este centro. Revisá el link.');
      if (estadoPublico.estado === 'error') return vistaError();
      return vistaCargando();
    }
  }

  const d = fuenteReserva();
  const r = ui.rs;
  const s = porId(d.servicios, r.servicioId);
  const p = porId(d.profesionales, r.profId);
  if (r.paso > 1 && r.paso < 5 && (!s || (r.paso > 2 && !p))) r.paso = 1; // algo cambió mientras reservaba
  const pasos = ['Servicio', 'Profesional', 'Día y hora', 'Tus datos'];
  const atras = r.paso > 1 && r.paso < 5 ? `<button class="btn-link" data-action="rs-atras">${icon('izq', 16)} Atrás</button>` : '';

  let cuerpo = '';
  if (r.paso === 1) {
    cuerpo = d.servicios.length ? `<h2>¿Qué te querés hacer?</h2><div class="opciones">${d.servicios.map((x) => `
      <button class="opcion" data-action="rs" data-k="servicioId" data-v="${x.id}" data-paso="2">
        <strong>${esc(x.nombre)}</strong><span>${x.duracion} min · ${pesos(x.precio)}</span>
      </button>`).join('')}</div>` : vacio('Este centro todavía no cargó sus servicios.');
  } else if (r.paso === 2) {
    const profs = d.profesionales.filter((x) => !s.profIds?.length || s.profIds.includes(x.id));
    cuerpo = `<h2>¿Con quién?</h2><div class="opciones">${profs.map((x) => `
      <button class="opcion" data-action="rs" data-k="profId" data-v="${x.id}" data-paso="3">
        <strong><i class="punto" style="background:${x.color}"></i>${esc(x.nombre)}</strong><span>${esc(x.especialidad)}</span>
      </button>`).join('')}</div>`;
  } else if (r.paso === 3) {
    const fecha = r.fecha || hoy();
    let horarios;
    if (modoNube && d.fechaCargada !== fecha) {
      if (r.cargandoFecha !== fecha) {
        r.cargandoFecha = fecha;
        cargarOcupados(fecha)
          .then(() => { r.cargandoFecha = null; render(); })
          .catch((e) => { r.cargandoFecha = null; toast(e.message); });
      }
      horarios = '<p class="muted">Buscando horarios libres…</p>';
    } else {
      const libres = horariosLibres(fecha, r.profId, s.duracion, { pasados: false, fuente: d });
      horarios = libres.length
        ? `<div class="horarios">${libres.map((h) => `<button class="chip" data-action="rs" data-k="hora" data-v="${h}" data-paso="4">${h}</button>`).join('')}</div>`
        : vacio('No quedan horarios libres este día. Probá con otra fecha.');
    }
    cuerpo = `<h2>Elegí día y horario</h2>
      <label>Día<input type="date" min="${hoy()}" value="${fecha}" data-change="rs-fecha"></label>
      <p class="muted">${esc(fechaLarga(fecha))}</p>
      ${horarios}`;
  } else if (r.paso === 4) {
    cuerpo = `<h2>Tus datos</h2>
      <div class="resumen-reserva">
        <p><strong>${esc(s.nombre)}</strong> con ${esc(p.nombre)}</p>
        <p>${esc(fechaLarga(r.fecha || hoy()))} · ${r.hora} hs · ${pesos(s.precio)}</p>
      </div>
      <form data-submit="reserva">
        <label>Nombre y apellido<input name="nombre" required autocomplete="name"></label>
        <label>Teléfono (WhatsApp)<input name="telefono" type="tel" inputmode="tel" required autocomplete="tel"></label>
        <p class="muted chico">Próximamente: pago de seña con Mercado Pago para confirmar el turno.</p>
        <button class="btn btn-primario btn-ancho" type="submit">Confirmar reserva</button>
      </form>`;
  } else {
    const x = r.resumen;
    cuerpo = `<div class="exito">
      <span class="exito-icono">${icon('check', 32)}</span>
      <h2>¡Listo, reservaste tu turno!</h2>
      ${x ? `<p>${esc(x.servicio)} con ${esc(x.prof)}<br>${esc(fechaLarga(x.fecha))} a las ${x.hora} hs</p>` : ''}
      <p class="muted">Te vamos a escribir por WhatsApp para confirmarlo.</p>
      <button class="btn btn-claro" data-action="rs-reiniciar">Hacer otra reserva</button>
    </div>`;
  }

  return `
  <section class="reserva">
    <header class="reserva-cabecera">
      <span class="avatar avatar-grande">${esc(iniciales(d.config.nombre))}</span>
      <div><h2>${esc(d.config.nombre)}</h2><p class="muted">${esc(d.config.direccion)}</p></div>
    </header>
    ${r.paso < 5 ? `<ol class="pasos">${pasos.map((n, i) => `<li ${i + 1 === r.paso ? 'aria-current="step"' : ''} class="${i + 1 < r.paso ? 'hecho' : ''}">${n}</li>`).join('')}</ol>` : ''}
    ${atras}
    ${cuerpo}
  </section>
  ${modoNube ? '' : '<p class="centrado chico"><a href="#/agenda" class="muted">Panel del centro</a></p>'}`;
}

// ---------- Modal ----------

let modalAlEnviar = null;
let modalAlCambiar = null;

function abrirModal(titulo, cuerpo, alEnviar, { textoBoton = 'Guardar', alCambiar = null } = {}) {
  modalForm.innerHTML = `
    <header class="modal-cabecera">
      <h2 id="modal-titulo">${esc(titulo)}</h2>
      <button type="button" class="icono-btn" data-action="cerrar-modal" aria-label="Cerrar">${icon('x')}</button>
    </header>
    <div class="modal-cuerpo">${cuerpo}<p class="error" role="alert" hidden></p></div>
    <footer class="modal-pie">
      <button type="button" class="btn btn-texto" data-action="cerrar-modal">Cancelar</button>
      <button type="submit" class="btn btn-primario">${esc(textoBoton)}</button>
    </footer>`;
  modalAlEnviar = alEnviar;
  modalAlCambiar = alCambiar;
  modal.showModal();
  modalForm.querySelector('input:not([type=hidden]), select, textarea')?.focus();
}

modalForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(modalForm);
  const error = modalAlEnviar?.(Object.fromEntries(fd), fd);
  if (typeof error === 'string') {
    const el = $('.error', modalForm);
    el.textContent = error;
    el.hidden = false;
    return;
  }
  modal.close();
  render();
});

modalForm.addEventListener('change', (e) => modalAlCambiar?.(modalForm, e));
modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });

// ---------- Acciones ----------

const acciones = {
  dia: ({ scope, n }) => { ui[scope] = sumarDias(ui[scope], Number(n)); render(); },
  hoy: ({ scope }) => { ui[scope] = hoy(); render(); },
  'filtro-prof': ({ id }) => { ui.prof = id; render(); },
  'nuevo-turno': ({ clienta: clientaId }) => formTurno({ clientaId }),
  estado: ({ id, estado }) => {
    if (estado === 'cancelado' && !confirm('¿Cancelar este turno? El horario queda libre.')) return;
    update((d) => { porId(d.turnos, id).estado = estado; });
    toast(`Turno ${ESTADOS[estado].toLowerCase()}`);
    render();
  },
  cobrar: ({ id }) => formCobro(id),
  recordar: ({ id }) => recordar(id),
  'nueva-clienta': () => formClienta(),
  'editar-clienta': ({ id }) => formClienta(id),
  'borrar-clienta': ({ id }) => {
    if (!confirm('¿Eliminar esta clienta? Sus turnos quedan en la agenda.')) return;
    update((d) => { d.clientas = d.clientas.filter((c) => c.id !== id); });
    toast('Clienta eliminada');
    location.hash = '#/clientas';
  },
  'venta-manual': () => formVenta(),
  'anular-venta': ({ id }) => {
    if (!confirm('¿Anular este cobro?')) return;
    update((d) => {
      const v = porId(d.ventas, id);
      const t = v?.turnoId && porId(d.turnos, v.turnoId);
      if (t) t.estado = 'confirmado';
      d.ventas = d.ventas.filter((x) => x.id !== id);
    });
    toast('Cobro anulado');
    render();
  },
  'form-prof': ({ id }) => formProfesional(id),
  'borrar-prof': ({ id }) => {
    if (!confirm('¿Eliminar este profesional? Sus turnos quedan como "Sin asignar".')) return;
    update((d) => {
      d.profesionales = d.profesionales.filter((p) => p.id !== id);
      d.servicios.forEach((s) => { s.profIds = (s.profIds || []).filter((x) => x !== id); });
    });
    if (ui.prof === id) ui.prof = 'todos';
    render();
  },
  'form-servicio': ({ id }) => formServicio(id),
  'borrar-servicio': ({ id }) => {
    if (!confirm('¿Eliminar este servicio?')) return;
    update((d) => { d.servicios = d.servicios.filter((s) => s.id !== id); });
    render();
  },
  'copiar-link': async () => {
    const link = linkReservas();
    try { await navigator.clipboard.writeText(link); toast('Link copiado'); } catch { toast(link); }
  },
  exportar: () => {
    const blob = new Blob([exportar()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `lume-copia-${hoy()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  },
  reset: () => {
    const aviso = modoNube
      ? 'Se borran los turnos, clientas, servicios y ventas de TODO el equipo y se cargan datos de ejemplo. ¿Seguir?'
      : 'Se borran todos tus datos y se cargan los de ejemplo. ¿Seguir?';
    if (!confirm(aviso)) return;
    reset();
    toast('Datos de ejemplo cargados');
    render();
  },
  instalar: async () => {
    if (!promptInstalar) { toast('Usá el menú del navegador → "Instalar app" o "Agregar a inicio".'); return; }
    promptInstalar.prompt();
    await promptInstalar.userChoice;
    promptInstalar = null;
    $('#btn-instalar').hidden = true;
  },
  'cerrar-modal': () => modal.close(),
  rs: ({ k, v, paso }) => {
    ui.rs[k] = v;
    ui.rs.paso = Number(paso);
    if (k === 'profId' && !ui.rs.fecha) ui.rs.fecha = hoy();
    if (ui.rs.paso === 3 && modoNube) fuenteReserva().fechaCargada = null; // horarios siempre frescos
    render();
  },
  'rs-atras': () => { ui.rs.paso -= 1; render(); },
  'rs-reiniciar': () => { ui.rs = { paso: 1 }; render(); },
  recargar: () => location.reload(),
  salir: async () => {
    const n = pendientes();
    if (n && !confirm(`Hay ${n} cambios que todavía no se enviaron a la nube y se van a perder. ¿Cerrar sesión igual?`)) return;
    await salir();
    location.hash = '#/agenda';
    location.reload();
  },
  'quitar-miembro': async ({ id }) => {
    if (!confirm('¿Quitar a esta persona del equipo? Ya no va a poder ver los datos del centro.')) return;
    try { await quitarMiembro(id); toast('Persona quitada del equipo'); } catch (e) { toast(e.message); }
    ui.equipo = undefined;
    render();
  },
};

const cambios = {
  fecha: (el) => { if (el.value) { ui[el.dataset.scope] = el.value; render(); } },
  mes: (el) => { if (el.value) { ui.mes = el.value; render(); } },
  'rs-fecha': (el) => { if (el.value) { ui.rs.fecha = el.value; render(); } },
  'auto-slug': (el) => {
    const slug = el.form.slug;
    if (slug.value) return;
    slug.value = el.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  },
  importar: async (el) => {
    const archivo = el.files?.[0];
    if (!archivo) return;
    try {
      importar(JSON.parse(await archivo.text()));
      toast('Copia restaurada');
      render();
    } catch (e) {
      toast(e.message || 'No se pudo leer el archivo.');
    }
  },
};

const envios = {
  config: (v) => {
    if (modoNube && sesion().rol !== 'dueno') { toast('Solo la dueña o el dueño puede cambiar los datos del centro.'); return; }
    if (v.apertura >= v.cierre) { toast('La hora de cierre tiene que ser posterior a la de apertura.'); return; }
    update((d) => Object.assign(d.config, { nombre: v.nombre.trim(), direccion: v.direccion.trim(), apertura: v.apertura,
      cierre: v.cierre, intervalo: Number(v.intervalo), comision: Number(v.comision) || 0 }));
    toast('Ajustes guardados');
    render();
  },
  'notas-clienta': (v, form) => {
    update((d) => Object.assign(porId(d.clientas, form.dataset.id), { alergias: v.alergias.trim(), notas: v.notas.trim() }));
    toast('Ficha guardada');
  },
  reserva: async (v, form) => {
    const nombre = v.nombre?.trim();
    const tel = soloDigitos(v.telefono);
    if (!nombre || tel.length < 8) { toast('Completá tu nombre y un teléfono válido.'); return; }
    const r = ui.rs;
    const d = fuenteReserva();
    const s = porId(d.servicios, r.servicioId);
    const resumen = { servicio: s.nombre, prof: porId(d.profesionales, r.profId)?.nombre || '', fecha: r.fecha, hora: r.hora };

    if (modoNube) {
      ocupado(form, true, 'Reservando…');
      try {
        await reservarPublico({ ...r, nombre, telefono: v.telefono.trim() });
        ui.rs = { paso: 5, resumen };
        render();
      } catch (e) {
        ocupado(form, false);
        toast(e.message);
        if (/ocupado/i.test(e.message)) { ui.rs.paso = 3; d.fechaCargada = null; render(); }
      }
      return;
    }

    if (!horariosLibres(r.fecha, r.profId, s.duracion, { pasados: false }).includes(r.hora)) {
      toast('Ese horario se acaba de ocupar. Elegí otro.');
      ui.rs.paso = 3;
      render();
      return;
    }
    let c = db().clientas.find((x) => soloDigitos(x.telefono).endsWith(tel.slice(-8)));
    update((dd) => {
      if (!c) {
        c = { id: uid(), nombre, telefono: v.telefono.trim(), email: '', alergias: '', notas: '', creada: hoy() };
        dd.clientas.push(c);
      }
      dd.turnos.push({ id: uid(), fecha: r.fecha, hora: r.hora, profId: r.profId, servicioId: r.servicioId, clientaId: c.id,
        estado: 'pendiente', sena: false, origen: 'online', notas: '' });
    });
    ui.rs = { paso: 5, resumen };
    render();
  },
  ingresar: async (v, form) => {
    mostrarError(form, '');
    const registro = v.modo === 'registrarse';
    ocupado(form, true, registro ? 'Creando cuenta…' : 'Ingresando…');
    try {
      const r = registro ? await registrarse(v.email.trim(), v.clave) : await ingresar(v.email.trim(), v.clave);
      if (r === 'confirmar') {
        ocupado(form, false);
        mostrarError(form, 'Te mandamos un email para confirmar la cuenta. Confirmala y después ingresá acá.');
        return;
      }
      estadoApp = r;
      render();
    } catch (e) {
      ocupado(form, false);
      mostrarError(form, e.message);
    }
  },
  'crear-centro': async (v, form) => {
    mostrarError(form, '');
    ocupado(form, true, 'Creando…');
    try {
      estadoApp = await crearCentro(v.nombre.trim(), v.slug.trim().toLowerCase());
      toast('¡Centro creado! Empezá cargando servicios y profesionales en Ajustes.');
      location.hash = '#/ajustes';
      render();
    } catch (e) {
      ocupado(form, false);
      mostrarError(form, e.message);
    }
  },
  'agregar-miembro': async (v, form) => {
    ocupado(form, true, 'Sumando…');
    try {
      await agregarMiembro(v.email.trim(), v.rol);
      toast('Persona sumada al equipo');
      ui.equipo = undefined;
      render();
    } catch (e) {
      ocupado(form, false);
      toast(e.message);
    }
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = acciones[el.dataset.action];
  if (fn) { e.preventDefault(); fn({ ...el.dataset }, el); }
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el) cambios[el.dataset.change]?.(el);
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-submit]');
  if (!form) return;
  e.preventDefault();
  envios[form.dataset.submit]?.(Object.fromEntries(new FormData(form, e.submitter)), form);
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'buscar') {
    ui.busqueda = e.target.value;
    $('#lista-clientas').innerHTML = listaClientas();
  }
});

// ---------- Avisos ----------

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 2800);
}

// ---------- Instalación (PWA) ----------

let promptInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  promptInstalar = e;
  $('#btn-instalar').hidden = false;
});
window.addEventListener('appinstalled', () => {
  $('#btn-instalar').hidden = true;
  toast('¡Lumé quedó instalada!');
});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// ---------- Sincronización (modo nube) ----------

// Si llega un cambio del equipo mientras alguien escribe, se espera a que termine
let renderPendiente = false;
const escribiendo = () => modal.open || (main.contains(document.activeElement) && document.activeElement.matches('input, textarea, select'));

escuchar('remoto', () => {
  if (estadoApp !== 'listo') return;
  if (escribiendo()) { renderPendiente = true; return; }
  render();
});
const renderSiQuedo = () => setTimeout(() => {
  if (renderPendiente && !escribiendo()) { renderPendiente = false; render(); }
}, 50);
main.addEventListener('focusout', renderSiQuedo);
modal.addEventListener('close', renderSiQuedo);

function pintarEstado({ online, pendientes: n }) {
  const el = $('#estado-sync');
  if (!modoNube || estadoApp !== 'listo') { el.hidden = true; return; }
  el.hidden = false;
  el.className = `estado-sync ${!online ? 'offline' : n ? 'pendiente' : 'ok'}`;
  el.textContent = !online ? 'Sin conexión' : n ? `Enviando ${n}…` : 'En línea';
  el.title = !online ? 'Los cambios se guardan en este celular y se envían al volver la conexión' : '';
}
escuchar('estado', pintarEstado);
escuchar('error', (msg) => toast(msg));

// ---------- Arranque ----------

async function arrancar() {
  if (modoNube) render(); // muestra "Cargando…"
  try {
    estadoApp = await iniciar();
  } catch (e) {
    console.error(e);
    estadoApp = 'error';
  }
  render();
}

arrancar();
