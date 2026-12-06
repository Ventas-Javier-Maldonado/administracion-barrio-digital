
/* BARRIO DIGITAL | CONEXIÓN ÚNICA */
"use strict";

const BD_SUPABASE_URL =
  "https://ujcdbtxsdqzteterqgzx.supabase.co";

const BD_SUPABASE_KEY =
  "sb_publishable_EaTIwSrBCov2hLpj-7uCGA_qD-6tu82";

/* Un solo cliente para toda la plataforma */
const bdSupabase = window.supabase.createClient(
  BD_SUPABASE_URL,
  BD_SUPABASE_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true
    }
  }
);

/* Compatibilidad con las llamadas anteriores del app.js */
const bdCatalogosSupabase = bdSupabase;

window.bdSupabase = bdSupabase;
window.bdCatalogosSupabase = bdSupabase;

/* Usuario actual */
async function bdUsuarioActual() {
  const { data, error } = await bdSupabase.auth.getUser();

  if (error) throw error;

  return data.user;
}

/* Iniciar sesión */
async function bdIniciarSesion(correo, contrasena) {
  const { data, error } = await bdSupabase.auth.signInWithPassword({
    email: correo,
    password: contrasena
  });

  if (error) throw error;

  return data;
}

/* Cerrar sesión */
async function bdCerrarSesion() {
  const { error } = await bdSupabase.auth.signOut();

  if (error) throw error;

  return true;
}

/* Compatibilidad de autenticación con Catálogos */
async function bdCatalogosUsuarioActual() {
  return bdUsuarioActual();
}

async function bdCatalogosIniciarSesion(correo, contrasena) {
  return bdIniciarSesion(correo, contrasena);
}

async function bdCatalogosCerrarSesion() {
  return bdCerrarSesion();
}

/* Comprobar administrador general */
async function bdEsAdminPlataforma() {
  const { data, error } = await bdSupabase.rpc(
    "bd_es_administrador_general"
  );

  if (error) throw error;

  return data === true;
}

/* Consultar permiso de usuario */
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

/* Compatibilidad con el nombre utilizado anteriormente */
async function bdPuede(negocioId, permiso) {
  return bdUsuarioTienePermiso(negocioId, permiso);
}
