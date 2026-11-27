// ===================================================================
// Configuración de la nube (Supabase)
//
// Vacíos  → modo local: los datos quedan solo en este dispositivo.
// Completos → modo nube: todo el equipo comparte los datos en tiempo real
//             y las reservas online entran directo a la agenda.
//
// Dónde encontrarlos: Supabase → tu proyecto → Project Settings → API.
// La clave "anon" / "publishable" es pública por diseño: los datos
// los protegen las reglas de seguridad de supabase/schema.sql.
// NUNCA pongas acá la clave "service_role" / "secret".
// ===================================================================

export const SUPABASE_URL = 'https://tjqifargkbmtzhcertte.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_bOt7ccTliAwcHeY3cEOzeg_tpfjPYo-';