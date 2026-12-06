
/* =========================================
   BARRIO DIGITAL
   CONEXIÓN ÚNICA
   CATALOGOS INVENTARIO BARRIO
========================================= */

"use strict";

/* =========================================
   DATOS DEL PROYECTO
========================================= */

const BD_SUPABASE_URL =
  "https://ujcdbtxsdqzteterqgzx.supabase.co";

const BD_SUPABASE_KEY =
  "sb_publishable_EaTIwSrBCov2hLpj-7uCGA_qD-6tu82";

/* =========================================
   CLIENTE ÚNICO SUPABASE
========================================= */

const bdSupabase = window.supabase.createClient(
  BD_SUPABASE_URL,
  BD_SUPABASE_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      storageKey: "barrio-digital-auth-v1"
    }
  }
);

/* =========================================
   COMPATIBILIDAD CON APP.JS
   AMBOS NOMBRES USAN EL MISMO CLIENTE
========================================= */

const bdCatalogosSupabase = bdSupabase;

window.bdSupabase = bdSupabase;
window.bdCatalogosSupabase = bdCatalogosSupabase;

/* =========================================
   AUTENTICACIÓN
========================================= */

async function bdUsuarioActual() {
  const { data, error } =
    await bdSupabase.auth.getUser();

  if (error) throw error;

  return data.user;
}

async function bdIniciarSesion(correo, contrasena) {
  const { data, error } =
    await bdSupabase.auth.signInWithPassword({
      email: correo.trim(),
      password: contrasena
    });

  if (error) throw error;

  return data.user;
}

async function bdCerrarSesion() {
  const { error } =
    await bdSupabase.auth.signOut();

  if (error) throw error;
}

/* =========================================
   COMPATIBILIDAD DE AUTENTICACIÓN
   CATÁLOGOS
========================================= */

async function bdCatalogosUsuarioActual() {
  return await bdUsuarioActual();
}

async function bdCatalogosIniciarSesion(
  correo,
  contrasena
) {
  return await bdIniciarSesion(
    correo,
    contrasena
  );
}

async function bdCatalogosCerrarSesion() {
  return await bdCerrarSesion();
}

/* =========================================
   PERMISOS DEL PROYECTO UNIFICADO
========================================= */

async function bdUsuarioTienePermiso(
  negocioId,
  permiso
) {
  if (!negocioId || !permiso) {
    return false;
  }

  const { data, error } =
    await bdSupabase.rpc(
      "bd_usuario_tiene_permiso",
      {
        p_negocio_id: negocioId,
        p_permiso: permiso
      }
    );

  if (error) throw error;

  return data === true;
}
