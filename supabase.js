/* BARRIO DIGITAL | CONEXIÓN ÚNICA SUPABASE */
"use strict";

const BD_SUPABASE_URL =
  "https://ujcdbtxsdqzteterqgzx.supabase.co";

const BD_SUPABASE_KEY =
  "sb_publishable_EaTIwSrBCov2hLpj-7uCGA_qD-6tu82";

if (!window.supabase?.createClient) {
  throw new Error(
    "No se cargó Supabase JS. Verifica el script CDN en index.html."
  );
}

/* Único cliente y única sesión para toda la plataforma. */
const bdSupabase = window.supabase.createClient(
  BD_SUPABASE_URL,
  BD_SUPABASE_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: "implicit"
    }
  }
);

window.bdSupabase = bdSupabase;

/* Autenticación única */
async function bdUsuarioActual() {
  const { data, error } = await bdSupabase.auth.getUser();

  if (error) throw error;

  return data.user;
}

async function bdIniciarSesion(correo, contrasena) {
  const { data, error } = await bdSupabase.auth.signInWithPassword({
    email: String(correo || "").trim(),
    password: String(contrasena || "")
  });

  if (error) throw error;

  return data;
}

async function bdCerrarSesion() {
  const { error } = await bdSupabase.auth.signOut();

  if (error) throw error;

  return true;
}

/* Recuperación de contraseña: utiliza el mismo cliente y proyecto. */
async function bdSolicitarRecuperacion(correo, redirectTo) {
  const { data, error } = await bdSupabase.auth.resetPasswordForEmail(
    String(correo || "").trim(),
    redirectTo ? { redirectTo } : undefined
  );

  if (error) throw error;

  return data;
}

async function bdActualizarContrasena(contrasena) {
  const { data, error } = await bdSupabase.auth.updateUser({
    password: String(contrasena || "")
  });

  if (error) throw error;

  return data;
}

/* Permiso granular existente del proyecto. */
async function bdUsuarioTienePermiso(negocioId, permiso) {
  const { data, error } = await bdSupabase.rpc(
    "bd_usuario_tiene_permiso",
    {
      p_negocio_id: negocioId,
      p_permiso: permiso
    }
  );

  if (error) throw error;

  return data === true;
}
