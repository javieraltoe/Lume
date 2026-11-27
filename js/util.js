// Funciones de ayuda: formato de fechas, dinero, horas e íconos.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const pesos = (n) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(Number(n) || 0);

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ||
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const dos = (n) => String(n).padStart(2, '0');

export const fechaISO = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const hoy = () => fechaISO(new Date());
export const horaActual = () => { const d = new Date(); return `${dos(d.getHours())}:${dos(d.getMinutes())}`; };

export const sumarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return fechaISO(d);
};

export const fechaLarga = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

export const fechaCorta = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });

export const nombreMes = (yyyymm) =>
  new Date(`${yyyymm}-15T12:00:00`).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });

export const aMin = (h) => { const [a, b] = String(h).split(':').map(Number); return a * 60 + (b || 0); };
export const aHora = (m) => `${dos(Math.floor(m / 60))}:${dos(m % 60)}`;

export const iniciales = (nombre) =>
  String(nombre || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() || '').join('');

export const soloDigitos = (t) => String(t || '').replace(/\D/g, '');

const ICONOS = {
  mas: 'M12 5v14M5 12h14',
  izq: 'M15 18l-6-6 6-6',
  der: 'M9 18l6-6-6-6',
  check: 'M5 12l4 4L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  chat: 'M4 5h16v11H9l-5 4z',
  tel: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  editar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  basura: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  plata: 'M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6',
  descarga: 'M12 4v12M7 11l5 5 5-5M5 20h14',
};

export const icon = (nombre, tam = 20) =>
  `<svg class="ico" viewBox="0 0 24 24" width="${tam}" height="${tam}" aria-hidden="true"><path d="${ICONOS[nombre] || ''}"/></svg>`;
