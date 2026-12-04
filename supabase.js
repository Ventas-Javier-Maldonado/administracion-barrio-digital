/* Barrio Administración | Conexiones independientes */
"use strict";

/* =========================================
   IDENTIFICAR RECUPERACIÓN
========================================= */

const BD_RECOVERY_PROJECT =
  new URLSearchParams(window.location.search).get("bd-recovery");

const BD_VALID_RECOVERY =
  ["invent", "catalogos"].includes(BD_RECOVERY_PROJECT)
    ? BD_RECOVERY_PROJECT
    : null;

/* =========================================
   BARRIO INVENT
========================================= */

const BD_INVENT_URL = "https://xfckcrnwexbvdzajbxdt.supabase.co";
const BD_INVENT_KEY = "sb_publishable__EfZUx64lOuSVTHCg3yM_w_w2wvGfdz";

const bdSupabase = window.supabase.createClient(
  BD_INVENT_URL,
  BD_INVENT_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: BD_VALID_RECOVERY === "invent"
    }
  }
);

/* =========================================
   BARRIO CATÁLOGOS
========================================= */

const BD_CATALOGOS_URL = "https://epxbvaeantfeduhkolal.supabase.co";
const BD_CATALOGOS_KEY = "sb_publishable_jVso9pjnYOF-X6nBHDNEZg_IOurDgJ7";

const bdCatalogosSupabase = window.supabase.createClient(
  BD_CATALOGOS_URL,
  BD_CATALOGOS_KEY,
  {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: BD_VALID_RECOVERY === "catalogos",
      storageKey: "bd-catalogos-auth-v1"
    }
  }
);

/* =========================================
   AUTENTICACIÓN BARRIO INVENT
========================================= */

async function bdUsuarioActual() {
  const { data, error } = await bdSupabase.auth.getUser();
  if (error) throw error;
  return data.user;
}

async function bdIniciarSesion(correo, contrasena) {
  const { data, error } = await bdSupabase.auth.signInWithPassword({
    email: correo.trim(),
    password: contrasena
  });

  if (error) throw error;
  return data.user;
}

async function bdCerrarSesion() {
  const { error } = await bdSupabase.auth.signOut();
  if (error) throw error;
}

/* =========================================
   AUTENTICACIÓN BARRIO CATÁLOGOS
========================================= */

async function bdCatalogosUsuarioActual() {
  const { data, error } = await bdCatalogosSupabase.auth.getUser();
  if (error) throw error;
  return data.user;
}

async function bdCatalogosIniciarSesion(correo, contrasena) {
  const { data, error } = await bdCatalogosSupabase.auth.signInWithPassword({
    email: correo.trim(),
    password: contrasena
  });

  if (error) throw error;
  return data.user;
}

async function bdCatalogosCerrarSesion() {
  const { error } = await bdCatalogosSupabase.auth.signOut();
  if (error) throw error;
}

/* =========================================
   PERMISOS BARRIO INVENT
========================================= */

async function bdEsAdminPlataforma() {
  const { data, error } = await bdSupabase.rpc(
    "bdinv_es_admin_plataforma"
  );

  if (error) throw error;
  return data === true;
}

async function bdPuede(negocioId, permiso) {
  const { data, error } = await bdSupabase.rpc(
    "bdinv_puede",
    {
      p_negocio_id: negocioId,
      p_permiso: permiso
    }
  );

  if (error) throw error;
  return data === true;
}

/* =========================================
   MOVIMIENTOS BARRIO INVENT
========================================= */

async function bdRegistrarMovimiento(datos) {
  const { data, error } = await bdSupabase.rpc(
    "bdinv_registrar_movimiento",
    {
      p_negocio_id: datos.negocio_id,
      p_producto_id: datos.producto_id,
      p_tipo: datos.tipo,
      p_cantidad: Number(datos.cantidad),
      p_observaciones: datos.observaciones || null,
      p_origen: datos.origen || "administracion",
      p_referencia: datos.referencia || null
    }
  );

  if (error) throw error;
  return data;
}
