/* Barrio Administración | Conexión exclusiva con Barrio Invent */
"use strict";

const BD_SUPABASE_URL = "https://xfckcrnwexbvdzajbxdt.supabase.co";
const BD_SUPABASE_KEY = "sb_publishable__EfZUx64lOuSVTHCg3yM_w_w2wvGfdz";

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

async function bdEsAdminPlataforma() {
  const { data, error } = await bdSupabase.rpc("bdinv_es_admin_plataforma");
  if (error) throw error;
  return data === true;
}

async function bdPuede(negocioId, permiso) {
  const { data, error } = await bdSupabase.rpc("bdinv_puede", {
    p_negocio_id: negocioId,
    p_permiso: permiso
  });
  if (error) throw error;
  return data === true;
}

async function bdRegistrarMovimiento(datos) {
  const { data, error } = await bdSupabase.rpc("bdinv_registrar_movimiento", {
    p_negocio_id: datos.negocio_id,
    p_producto_id: datos.producto_id,
    p_tipo: datos.tipo,
    p_cantidad: Number(datos.cantidad),
    p_observaciones: datos.observaciones || null,
    p_origen: datos.origen || "administracion",
    p_referencia: datos.referencia || null
  });
  if (error) throw error;
  return data;
}
