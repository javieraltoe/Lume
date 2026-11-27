# Lumé: guía de uso

Esta guía explica cómo correr la app, cómo usarla en el día a día y cómo acceder a los datos en Supabase.
Para la parte técnica del código (estructura, cómo modificarlo, licencia), ver `README.md`.

---

## 1. Qué es Lumé

Lumé es una app web para centros de estética. Desde el celular o la compu se manejan:

- **Agenda:** turnos por día y por profesional.
- **Clientas:** fichas con alergias, notas e historial.
- **Caja:** cobros del día por medio de pago.
- **Reportes:** ventas del mes, servicios más vendidos y comisiones.
- **Reservas online:** las clientas reservan solas desde un link.

Se instala en Android como una app más y sigue funcionando sin conexión.

---

## 2. Correr la app en tu compu

**Con VS Code y Live Server (recomendado):**
1. Abrí la carpeta `lume-app` en VS Code (**Archivo → Abrir carpeta…**).
2. Instalá la extensión **Live Server** (de Ritwick Dey).
3. Hacé clic derecho en `index.html` y elegí **Open with Live Server**.
4. Se abre en `http://127.0.0.1:5500`.

**Desde la terminal** (dentro de `lume-app`):

```bash
python -m http.server 8080
```

y abrí `http://localhost:8080`.

No abras `index.html` con doble clic: el navegador bloquea la app si se abre como archivo.

**Si ves una versión vieja:** recargá con Ctrl+Shift+R. Si sigue igual, abrí F12, andá a **Application → Service workers**, tocá **Unregister** y recargá.

---

## 3. Primer ingreso

1. En la pantalla de ingreso escribí tu email y una contraseña de al menos 6 caracteres.
2. Tocá **Crear cuenta nueva** (la primera vez; después usás **Ingresar**).
3. En **Creá tu centro** poné el nombre y el link de reservas, por ejemplo `bruma-estetica`. Esa cuenta queda como **dueña o dueño** del centro.
4. Andá a **Ajustes** y cargá los **profesionales** y los **servicios** con su duración y su precio.

**Para sumar a alguien del equipo:**
1. Esa persona entra a la app y toca **Crear cuenta nueva** con su email.
2. La dueña va a **Ajustes → Cuenta y equipo**, escribe ese email, elige el rol y toca **Sumar al equipo**.
3. La otra persona toca **Ya me sumaron** y entra a la agenda del centro.

| Rol | Qué puede hacer |
| --- | --- |
| Dueña/o | Todo, incluido cambiar los datos del centro y el equipo |
| Recepción | Agenda, clientas, caja, reportes |
| Profesional | Lo mismo que recepción (todavía no hay límites por pantalla) |

---

## 4. Uso diario

### Agenda
- Con las flechas o el calendario cambiás de día. Con los botones de colores filtrás por profesional.
- **+ Turno** crea un turno: elegís clienta (o una nueva), servicio, profesional, fecha y un horario libre.
- En cada turno podés:
  - **Confirmar** un turno pendiente.
  - **Recordar:** abre WhatsApp con el mensaje de recordatorio escrito.
  - **Atendido y cobrar:** registra el pago y el medio (efectivo, transferencia, tarjeta o QR).
  - Marcar **Ausente** o **Cancelar**. Al cancelar, el horario vuelve a quedar libre.
- Los turnos que entraron por el link aparecen con la etiqueta **Reserva online** y estado **Pendiente**.

### Clientas
- Buscador por nombre o teléfono.
- En la ficha se cargan alergias y notas, y se ven el historial, el total gastado y las ausencias.
- Desde la ficha se puede pedir un turno o escribirle por WhatsApp.

### Caja
- Muestra los cobros del día y el total por medio de pago.
- **+ Venta** registra ventas de mostrador, como productos.
- La **X** anula un cobro; si era de un turno, el turno vuelve a quedar confirmado.

### Reportes
- Elegís el mes y ves las ventas, los turnos atendidos, el ticket promedio, el porcentaje de ausencias, los servicios más vendidos y la comisión de cada profesional. El porcentaje de comisión se configura en **Ajustes**.

### Reservas online
- El link para las clientas está en **Ajustes → Link de reservas**. Tiene esta forma:
  `https://DIRECCION-DE-LA-APP/#/reservar/bruma-estetica`
- Compartilo en Instagram, WhatsApp o Google.
- La clienta elige servicio, profesional, día y horario, y deja su nombre y teléfono. No necesita cuenta.
- Si el teléfono ya existe, el turno se suma a esa ficha; si no, se crea una clienta nueva.

### Instalar en el celular
- Abrí la app publicada en Chrome (con HTTPS) y tocá **Instalar**, o el menú ⋮ → **Instalar app**.
- Queda con ícono propio y funciona sin conexión.
- El indicador de arriba muestra **En línea**, **Enviando…** o **Sin conexión**. Sin conexión, los cambios se guardan en el celular y se envían solos cuando vuelve internet.

---

## 5. Datos de Supabase

### Conexión de la app

Ya está configurada en `js/config.js`:

| Dato | Valor |
| --- | --- |
| Project URL | `https://tjqifargkbmtzhcertte.supabase.co` |
| Clave pública (publishable) | `sb_publishable__3ivolNnGyD4NJIEdO8oZw_C_p8gWJT` |
| Panel del proyecto | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte |

La clave pública puede estar en el código sin problema: los datos los protegen las reglas de seguridad de la base.
**Nunca** pongas en la app ni compartas la clave **secret / service_role** ni la **contraseña de la base de datos**.

Para usar la app **sin** Supabase (modo local, con datos de ejemplo y solo en ese navegador), dejá vacías las dos líneas de `js/config.js`:

```js
export const SUPABASE_URL = '';
export const SUPABASE_KEY = '';
```

### Accesos rápidos del panel

| Qué | Link |
| --- | --- |
| Ver y editar tablas | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte/editor |
| Consultas SQL | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte/sql/new |
| Usuarios de la app | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte/auth/users |
| Confirmación de email | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte/auth/providers |
| Dirección del sitio (Site URL) | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte/auth/url-configuration |
| Claves de API | https://supabase.com/dashboard/project/tjqifargkbmtzhcertte/settings/api-keys |

Para entrar al panel se necesita la cuenta de supabase.com dueña del proyecto, o que el dueño te invite desde **Organization settings → Team**.

### Tablas

| Tabla | Qué guarda |
| --- | --- |
| `centros` | Nombre, link de reservas, horario de atención y comisión |
| `miembros` | Qué usuario pertenece a qué centro y con qué rol |
| `profesionales` | Nombre, especialidad y color en la agenda |
| `servicios` | Nombre, duración (min), precio y quién lo realiza (`prof_ids`) |
| `clientas` | Nombre, teléfono, email, alergias y notas |
| `turnos` | Fecha, hora, profesional, servicio, clienta, estado y si tiene seña |
| `ventas` | Cobros: fecha, monto, medio de pago y concepto |

Los usuarios y contraseñas están en `auth.users`, una tabla que maneja Supabase. Las contraseñas se guardan cifradas y nadie puede verlas.
Si alguien se olvida la suya, desde **Usuarios** se le envía un mail para restablecerla o se borra el usuario para que lo cree de nuevo.

### Consultas útiles (SQL Editor)

```sql
-- Clientas
select nombre, telefono, alergias, notas from clientas order by nombre;

-- Turnos de hoy
select t.hora, c.nombre as clienta, s.nombre as servicio, p.nombre as profesional, t.estado
from turnos t
left join clientas c on c.id = t.clienta_id
left join servicios s on s.id = t.servicio_id
left join profesionales p on p.id = t.prof_id
where t.fecha = current_date
order by t.hora;

-- Ventas del mes por medio de pago
select medio, sum(monto) as total
from ventas
where date_trunc('month', fecha) = date_trunc('month', current_date)
group by medio;

-- Subir todos los precios un 10 %
update servicios set precio = round(precio * 1.10);

-- Usuarios y su rol
select u.email, m.rol, c.nombre as centro
from miembros m
join auth.users u on u.id = m.user_id
join centros c on c.id = m.centro_id;
```

Los cambios hechos en el panel llegan al instante a la app.

### Conectarse desde otro programa (DBeaver, pgAdmin, VS Code)

1. En el panel, tocá **Connect** (arriba) y copiá la *connection string*.
2. Te pide la **contraseña de la base de datos**, la que se eligió al crear el proyecto. Si no se recuerda: **Project Settings → Database → Reset database password**.

### Estructura de la base

Todo se crea con `supabase/schema.sql`: se pega en el SQL Editor y se toca **Run**. Se puede volver a ejecutar sin perder datos.

---

## 6. Copias de seguridad

El plan gratis de Supabase **no incluye copias automáticas**. Hay dos formas de hacerlas:

- Desde la app: **Ajustes → Descargar copia** (un archivo `.json`). Para volver a cargarla: **Restaurar copia**, que reemplaza los datos de todo el equipo.
- Desde la terminal, con la connection string:
  ```bash
  pg_dump "CONNECTION_STRING" > lume-backup.sql
  ```

En el plan gratis, el proyecto **se pausa si pasa una semana sin uso**. Se reactiva desde el panel con **Resume project** y no se pierde nada.

---

## 7. Publicarla online

- **Netlify:** arrastrá la carpeta `lume-app` a https://app.netlify.com/drop.
- **GitHub Pages:** en el repo, andá a **Settings → Pages → Branch: main / (root)**.

Después de publicarla:
1. Poné la dirección nueva en **Site URL** de Supabase (link en la tabla de accesos rápidos).
2. Cada vez que cambies archivos, subí la `VERSION` en `sw.js` (por ejemplo de `lume-v2` a `lume-v3`) para que los celulares descarguen la versión nueva.

---

## 8. Problemas comunes

| Problema | Solución |
| --- | --- |
| "Invalid API key" | La clave de `js/config.js` está mal copiada. Copiala de nuevo con el botón **Copy** del panel (pestaña **API Keys** o **Legacy API Keys → anon**). |
| "Email o contraseña incorrectos" | Si es la primera vez, tocá **Crear cuenta nueva** en lugar de **Ingresar**. |
| Pide confirmar el email | Confirmá desde el mail o desactivá **Confirm email** en el panel. |
| "Ya existe una cuenta con ese email" | Ingresá con tu contraseña, o borrá el usuario en **Usuarios** y creala de nuevo. |
| Error al crear el centro | Falta ejecutar `supabase/schema.sql` en el SQL Editor. |
| Aparece la versión vieja | Ctrl+Shift+R; si sigue, F12 → **Application → Service workers → Unregister**. |
| No aparece "Instalar" en el celular | Solo funciona con la app publicada con HTTPS (Netlify o GitHub Pages), no por IP local. |
| La app no carga nada | El proyecto de Supabase puede estar pausado: reactivalo con **Resume project**. |

---

Contacto: Javier Altoé, Javier.altoe@gmail.com
