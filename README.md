# Lumé — app web instalable para centros de estética

Lumé es una app web progresiva (PWA) para gestionar un centro de estética desde el celular o la compu. Se instala en Android con ícono propio, funciona sin conexión y no necesita Google Play.

Está hecha en HTML, CSS y JavaScript, sin frameworks ni pasos de compilación, para que sea fácil de leer y modificar.

Funciona de dos maneras:

| Modo | Cómo se activa | Para qué sirve |
| --- | --- | --- |
| **Local** | `js/config.js` vacío (viene así) | Demos y pruebas. Los datos quedan en un solo dispositivo. |
| **Nube (Supabase)** | Completar `js/config.js` | Uso real: todo el equipo comparte los datos en tiempo real y las reservas online entran directo a la agenda. |

## Qué incluye

| Sección | Qué hace |
| --- | --- |
| Agenda | Turnos por día y por profesional, alta de turnos con horarios libres, confirmar, cancelar, marcar ausente y cobrar |
| Recordatorios | Botón que abre WhatsApp con el mensaje de recordatorio ya escrito |
| Clientas | Buscador, ficha con alergias y notas, historial de turnos, total gastado y ausencias |
| Caja | Cobros del día por medio de pago, ventas de mostrador y anulaciones |
| Reportes | Ventas del mes, ticket promedio, ausencias, servicios más vendidos y comisiones por profesional |
| Ajustes | Datos del centro, horarios, profesionales, servicios, link de reservas y copias de seguridad |
| Reserva online | Página pública (`#/reservar`) donde la clienta elige servicio, profesional, día y horario |

Trae datos de ejemplo de un centro ficticio ("Bruma Estética") para probarla. Se borran desde Ajustes → Restablecer.

## Conectarla a Supabase (modo nube)

Supabase tiene un plan gratis que alcanza para empezar.

1. Creá una cuenta en <https://supabase.com> y un proyecto nuevo (región São Paulo, la más cercana a Argentina).
2. En el proyecto, abrí **SQL Editor → New query**, pegá todo `supabase/schema.sql` y tocá **Run**. Crea las tablas, las reglas de seguridad, las funciones de reserva y el tiempo real. Se puede volver a ejecutar sin romper nada.
3. En **Project Settings → API** copiá la **Project URL** y la clave **anon / publishable**, y pegalas en `js/config.js`. Nunca uses la clave `service_role` / `secret` en la app.
4. (Opcional, para probar más rápido) En **Authentication → Sign In / Providers → Email** desactivá *Confirm email*. Si lo dejás activo, cada persona confirma su cuenta desde el email que le llega.
5. En **Authentication → URL Configuration** poné en *Site URL* la dirección donde publiques la app.
6. Abrí la app, tocá **Crear cuenta nueva**, y después **Crear centro** (nombre y link de reservas). Esa cuenta queda como dueña.
7. Para sumar a alguien del equipo: esa persona crea su cuenta en la app, y la dueña la agrega en **Ajustes → Cuenta y equipo** con su email y su rol.

### Cómo funciona la sincronización

- La app trabaja sobre una copia en el celular, así responde al instante y **sigue funcionando sin conexión**. Los cambios se guardan en una cola y se envían cuando vuelve internet; el indicador de la barra superior muestra *En línea*, *Enviando…* o *Sin conexión*.
- Los cambios del resto del equipo llegan **en tiempo real**, sin recargar.
- La página de reservas (`#/reservar/tu-link`) no necesita cuenta. Solo ve el nombre del centro, los servicios, los profesionales y los horarios ocupados, **nunca datos de clientas**. La reserva se valida en el servidor: horario de atención, superposición con otros turnos y teléfono.
- Cada centro solo puede ver y modificar sus propios datos (reglas RLS en `supabase/schema.sql`). Solo la dueña o el dueño puede cambiar los datos del centro y el equipo.

## Probarla en tu compu

Necesita un servidor local, porque el service worker no funciona abriendo el archivo directo.

```bash
cd lume-app
python3 -m http.server 8080
# o bien: npx serve .
```

Abrí <http://localhost:8080>.

## Instalarla en un celular Android

1. Publicá la carpeta en un hosting con HTTPS (abajo hay opciones gratis).
2. Abrí el link en Chrome desde el celular.
3. Tocá **Instalar** en la barra superior, o el menú ⋮ → **Instalar app**.

## Publicarla gratis

- **GitHub Pages:** subí la carpeta a un repositorio y activá Pages en Settings → Pages (rama `main`, carpeta raíz).
- **Netlify:** arrastrá la carpeta a <https://app.netlify.com/drop>.
- **Vercel / Cloudflare Pages:** conectá el repositorio; no hace falta configurar build.

## Estructura

```
lume-app/
├── index.html            Estructura de la página, barra superior y pestañas
├── manifest.webmanifest  Nombre, colores e íconos de la app instalada
├── sw.js                 Service worker: modo sin conexión
├── css/styles.css        Estilos (colores de marca en :root)
├── js/config.js          URL y clave de Supabase (vacío = modo local)
├── js/app.js             Rutas, pantallas y acciones
├── js/store.js           Datos, sincronización con Supabase, horarios libres y datos de ejemplo
├── js/util.js            Fechas, dinero e íconos
├── icons/                Íconos de la app (192, 512 y maskable)
└── supabase/schema.sql   Base de datos: tablas, seguridad, reservas públicas y tiempo real
```

## Cómo modificarla

- **Colores y marca:** cambiá las variables de `:root` en `css/styles.css` y `theme_color` en `manifest.webmanifest`. Los íconos están en `icons/`.
- **Nombre del centro, horarios y comisión:** desde la pantalla Ajustes, o en `seed()` dentro de `js/store.js`.
- **Una pantalla nueva:** creá una función `vistaAlgo()` que devuelva HTML en `js/app.js`, sumala a `vistas` y `TITULOS`, y agregá la pestaña en `index.html`.
- **Un botón nuevo:** ponele `data-action="mi-accion"` y agregá `'mi-accion': (datos) => { ... }` en el objeto `acciones`.
- **Un campo nuevo (por ejemplo, fecha de nacimiento de la clienta):** agregalo en el formulario de `js/app.js` y, en modo nube, sumá la columna en Supabase con el mismo nombre en snake_case (`fechaNacimiento` → `fecha_nacimiento`): `alter table clientas add column fecha_nacimiento date;`. La sincronización convierte los nombres sola.
- **Medios de pago:** editá la lista `MEDIOS` en `js/app.js`.
- **Prefijo de WhatsApp:** está pensado para Argentina (`549`). Cambialo en la función `recordar()`.
- **Después de cambiar archivos:** subí la `VERSION` en `sw.js` (por ejemplo de `lume-v2` a `lume-v3`) para que los celulares descarguen la versión nueva.

## Limitaciones de esta versión

- Los roles todavía no limitan qué pantallas ve cada persona: recepción y profesionales ven la caja y los reportes. Solo los datos del centro y el equipo están restringidos a la dueña o el dueño.
- Si dos personas editan **el mismo** turno o ficha sin conexión, gana el último cambio que llega a la nube.
- La página de reservas no tiene captcha. Si recibe spam, se puede activar Cloudflare Turnstile o hCaptcha en Supabase.
- Seña con Mercado Pago, recordatorios automáticos por WhatsApp Business API y facturación con ARCA quedan para la siguiente fase (ver el PRD).

## Licencia

MIT. Podés usarlo, modificarlo y venderlo. Ver `LICENSE`.

Contacto: Javier Altoé — Javier.altoe@gmail.com

Supabase:
Proyecto:Lume
key supabase: sb_publishable_bOt7ccTliAwcHeY3cEOzeg_tpfjPYo-