-- =====================================================================
-- Lumé — base de datos en Supabase
-- Cómo usarlo: en tu proyecto de Supabase, abrí SQL Editor → New query,
-- pegá TODO este archivo y tocá Run. Se puede volver a ejecutar sin romper nada.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tablas ----------

create table if not exists public.centros (
  id         text primary key default gen_random_uuid()::text,
  slug       text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  nombre     text not null,
  direccion  text not null default '',
  apertura   text not null default '09:00',
  cierre     text not null default '20:00',
  intervalo  int  not null default 30,
  comision   numeric not null default 40,
  creado     timestamptz not null default now()
);

create table if not exists public.miembros (
  centro_id  text not null references public.centros(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  rol        text not null default 'recepcion' check (rol in ('dueno', 'recepcion', 'profesional')),
  primary key (centro_id, user_id)
);

create table if not exists public.profesionales (
  id           text primary key default gen_random_uuid()::text,
  centro_id    text not null references public.centros(id) on delete cascade,
  nombre       text not null,
  especialidad text not null default '',
  color        text not null default '#C2335E'
);

create table if not exists public.servicios (
  id        text primary key default gen_random_uuid()::text,
  centro_id text not null references public.centros(id) on delete cascade,
  nombre    text not null,
  duracion  int not null default 60 check (duracion between 5 and 600),
  precio    numeric not null default 0,
  prof_ids  text[] not null default '{}'
);

create table if not exists public.clientas (
  id        text primary key default gen_random_uuid()::text,
  centro_id text not null references public.centros(id) on delete cascade,
  nombre    text not null,
  telefono  text not null default '',
  email     text not null default '',
  alergias  text not null default '',
  notas     text not null default '',
  creada    date not null default current_date
);

create table if not exists public.turnos (
  id          text primary key default gen_random_uuid()::text,
  centro_id   text not null references public.centros(id) on delete cascade,
  fecha       date not null,
  hora        text not null check (hora ~ '^\d{2}:\d{2}$'),
  prof_id     text,
  servicio_id text,
  clienta_id  text,
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'confirmado', 'atendido', 'cancelado', 'ausente')),
  sena        boolean not null default false,
  origen      text not null default 'local',
  notas       text not null default ''
);

create table if not exists public.ventas (
  id          text primary key default gen_random_uuid()::text,
  centro_id   text not null references public.centros(id) on delete cascade,
  fecha       date not null,
  hora        text,
  turno_id    text,
  clienta_id  text,
  prof_id     text,
  servicio_id text,
  concepto    text not null,
  monto       numeric not null default 0,
  medio       text not null
);

create index if not exists turnos_centro_fecha on public.turnos (centro_id, fecha);
create index if not exists ventas_centro_fecha on public.ventas (centro_id, fecha);
create index if not exists clientas_centro on public.clientas (centro_id);

-- ---------- Funciones de ayuda ----------

create or replace function public.hhmm_a_min(h text) returns int
language sql immutable as $$
  select split_part(h, ':', 1)::int * 60 + split_part(h, ':', 2)::int
$$;

create or replace function public.es_miembro(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros where centro_id = c and user_id = auth.uid())
$$;

create or replace function public.es_dueno(c text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros where centro_id = c and user_id = auth.uid() and rol = 'dueno')
$$;

-- ---------- Seguridad: cada centro solo ve sus datos ----------

alter table public.centros       enable row level security;
alter table public.miembros      enable row level security;
alter table public.profesionales enable row level security;
alter table public.servicios     enable row level security;
alter table public.clientas      enable row level security;
alter table public.turnos        enable row level security;
alter table public.ventas        enable row level security;

drop policy if exists "centro: ver" on public.centros;
create policy "centro: ver" on public.centros for select to authenticated using (public.es_miembro(id));
drop policy if exists "centro: editar (dueño)" on public.centros;
create policy "centro: editar (dueño)" on public.centros for update to authenticated
  using (public.es_dueno(id)) with check (public.es_dueno(id));

drop policy if exists "miembros: ver los propios" on public.miembros;
create policy "miembros: ver los propios" on public.miembros for select to authenticated
  using (user_id = auth.uid() or public.es_miembro(centro_id));

drop policy if exists "profesionales: equipo" on public.profesionales;
create policy "profesionales: equipo" on public.profesionales for all to authenticated
  using (public.es_miembro(centro_id)) with check (public.es_miembro(centro_id));
drop policy if exists "servicios: equipo" on public.servicios;
create policy "servicios: equipo" on public.servicios for all to authenticated
  using (public.es_miembro(centro_id)) with check (public.es_miembro(centro_id));
drop policy if exists "clientas: equipo" on public.clientas;
create policy "clientas: equipo" on public.clientas for all to authenticated
  using (public.es_miembro(centro_id)) with check (public.es_miembro(centro_id));
drop policy if exists "turnos: equipo" on public.turnos;
create policy "turnos: equipo" on public.turnos for all to authenticated
  using (public.es_miembro(centro_id)) with check (public.es_miembro(centro_id));
drop policy if exists "ventas: equipo" on public.ventas;
create policy "ventas: equipo" on public.ventas for all to authenticated
  using (public.es_miembro(centro_id)) with check (public.es_miembro(centro_id));

-- ---------- Alta del centro y del equipo ----------

create or replace function public.crear_centro(p_nombre text, p_slug text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Tenés que iniciar sesión.'; end if;
  if exists (select 1 from miembros where user_id = auth.uid()) then
    raise exception 'Tu cuenta ya pertenece a un centro.';
  end if;
  insert into centros (nombre, slug) values (trim(p_nombre), lower(trim(p_slug))) returning id into v_id;
  insert into miembros (centro_id, user_id, rol) values (v_id, auth.uid(), 'dueno');
  return v_id;
end $$;

create or replace function public.equipo(p_centro text)
returns table (user_id uuid, email text, rol text)
language sql stable security definer set search_path = public as $$
  select m.user_id, u.email::text, m.rol
  from miembros m join auth.users u on u.id = m.user_id
  where m.centro_id = p_centro and public.es_miembro(p_centro)
  order by m.rol, u.email
$$;

create or replace function public.agregar_miembro(p_centro text, p_email text, p_rol text) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if not public.es_dueno(p_centro) then raise exception 'Solo la dueña o el dueño del centro puede sumar personas.'; end if;
  if p_rol not in ('dueno', 'recepcion', 'profesional') then raise exception 'Rol no válido.'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'Esa persona todavía no creó su cuenta en Lumé. Pedile que se registre con ese email.'; end if;
  if exists (select 1 from miembros where user_id = v_user and centro_id <> p_centro) then
    raise exception 'Esa cuenta ya pertenece a otro centro.';
  end if;
  insert into miembros (centro_id, user_id, rol) values (p_centro, v_user, p_rol)
  on conflict (centro_id, user_id) do update set rol = excluded.rol;
end $$;

create or replace function public.quitar_miembro(p_centro text, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.es_dueno(p_centro) then raise exception 'Solo la dueña o el dueño del centro puede quitar personas.'; end if;
  if p_user = auth.uid() then raise exception 'No podés quitarte a vos.'; end if;
  delete from miembros where centro_id = p_centro and user_id = p_user;
end $$;

-- ---------- Reservas online (página pública, sin cuenta) ----------

-- Datos públicos del centro: nombre, horarios, servicios y profesionales. Nada de clientas.
create or replace function public.centro_publico(p_slug text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'centro', json_build_object('id', c.id, 'slug', c.slug, 'nombre', c.nombre, 'direccion', c.direccion,
                                'apertura', c.apertura, 'cierre', c.cierre, 'intervalo', c.intervalo),
    'servicios', coalesce((select json_agg(json_build_object('id', s.id, 'nombre', s.nombre, 'duracion', s.duracion,
                                                             'precio', s.precio, 'prof_ids', s.prof_ids) order by s.nombre)
                           from servicios s where s.centro_id = c.id), '[]'::json),
    'profesionales', coalesce((select json_agg(json_build_object('id', p.id, 'nombre', p.nombre,
                                                                 'especialidad', p.especialidad, 'color', p.color) order by p.nombre)
                               from profesionales p where p.centro_id = c.id), '[]'::json)
  )
  from centros c where c.slug = lower(p_slug)
$$;

-- Horarios ocupados de un día (sin datos de las clientas).
create or replace function public.ocupados_publico(p_slug text, p_fecha date)
returns table (prof_id text, hora text, duracion int)
language sql stable security definer set search_path = public as $$
  select t.prof_id, t.hora, coalesce(s.duracion, 60)
  from turnos t
  join centros c on c.id = t.centro_id
  left join servicios s on s.id = t.servicio_id
  where c.slug = lower(p_slug) and t.fecha = p_fecha and t.estado <> 'cancelado'
$$;

-- Crea la reserva validando todo del lado del servidor.
create or replace function public.reservar_turno(
  p_slug text, p_servicio text, p_prof text, p_fecha date, p_hora text, p_nombre text, p_telefono text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  c centros;
  s servicios;
  v_ini int;
  v_fin int;
  v_tel text := regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g');
  v_clienta text;
  v_turno text;
begin
  select * into c from centros where slug = lower(p_slug);
  if not found then raise exception 'No encontramos el centro.'; end if;

  select * into s from servicios where id = p_servicio and centro_id = c.id;
  if not found then raise exception 'El servicio ya no está disponible.'; end if;
  if not exists (select 1 from profesionales where id = p_prof and centro_id = c.id)
     or (cardinality(s.prof_ids) > 0 and not (p_prof = any (s.prof_ids))) then
    raise exception 'Ese profesional no realiza este servicio.';
  end if;

  if length(trim(coalesce(p_nombre, ''))) not between 2 and 80 then raise exception 'Escribí tu nombre.'; end if;
  if length(v_tel) not between 8 and 15 then raise exception 'Escribí un teléfono válido.'; end if;
  if p_hora !~ '^\d{2}:\d{2}$' then raise exception 'Horario no válido.'; end if;
  if p_fecha < (now() at time zone 'America/Argentina/Buenos_Aires')::date
     or p_fecha > (now() at time zone 'America/Argentina/Buenos_Aires')::date + 120 then
    raise exception 'Elegí una fecha dentro de los próximos 4 meses.';
  end if;

  v_ini := public.hhmm_a_min(p_hora);
  v_fin := v_ini + s.duracion;
  if v_ini < public.hhmm_a_min(c.apertura) or v_fin > public.hhmm_a_min(c.cierre) then
    raise exception 'Ese horario está fuera del horario de atención.';
  end if;

  -- Evita que dos personas reserven el mismo horario al mismo tiempo
  perform pg_advisory_xact_lock(hashtext(c.id || p_prof || p_fecha::text));
  if exists (
    select 1 from turnos t left join servicios s2 on s2.id = t.servicio_id
    where t.centro_id = c.id and t.prof_id = p_prof and t.fecha = p_fecha and t.estado <> 'cancelado'
      and v_ini < public.hhmm_a_min(t.hora) + coalesce(s2.duracion, 60)
      and v_fin > public.hhmm_a_min(t.hora)
  ) then
    raise exception 'Ese horario ya está ocupado. Elegí otro.';
  end if;

  select id into v_clienta from clientas
  where centro_id = c.id and right(regexp_replace(telefono, '\D', '', 'g'), 8) = right(v_tel, 8)
  limit 1;
  if v_clienta is null then
    insert into clientas (centro_id, nombre, telefono) values (c.id, trim(p_nombre), trim(p_telefono))
    returning id into v_clienta;
  end if;

  insert into turnos (centro_id, fecha, hora, prof_id, servicio_id, clienta_id, estado, origen)
  values (c.id, p_fecha, p_hora, p_prof, p_servicio, v_clienta, 'pendiente', 'online')
  returning id into v_turno;
  return v_turno;
end $$;

-- Quién puede llamar a cada función
revoke execute on function public.crear_centro(text, text), public.equipo(text),
  public.agregar_miembro(text, text, text), public.quitar_miembro(text, uuid) from public, anon;
grant execute on function public.crear_centro(text, text), public.equipo(text),
  public.agregar_miembro(text, text, text), public.quitar_miembro(text, uuid) to authenticated;
grant execute on function public.centro_publico(text), public.ocupados_publico(text, date),
  public.reservar_turno(text, text, text, date, text, text, text) to anon, authenticated;

-- ---------- Tiempo real: los cambios llegan al instante a todo el equipo ----------

do $$
declare t text;
begin
  foreach t in array array['centros', 'profesionales', 'servicios', 'clientas', 'turnos', 'ventas'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
