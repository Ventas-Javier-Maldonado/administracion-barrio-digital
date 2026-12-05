/* Barrio Administración | Inventario y Catálogos */
"use strict";

/* =========================================
   CONFIGURACIÓN GENERAL
========================================= */

const state = {
  user: null,
  isPlatformAdmin: false,
  isCatalogGeneralAdmin: false,
  businesses: [],
  business: null,
  permissions: {},
  products: [],
  categories: [],
  movements: [],
  activities: [],
  members: [],
  currentView: "dashboard"
};

const $ = id => document.getElementById(id);

const money = value =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN"
  }).format(Number(value || 0));

const dateTime = value =>
  value
    ? new Date(value).toLocaleString("es-MX", {
        dateStyle: "short",
        timeStyle: "short"
      })
    : "—";

const safe = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

const initials = value =>
  String(value || "BD")
    .split(/[let activeProject = BD_VALID_RECOVERY || "invent";s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(x => x[0].toUpperCase())
    .join("");

let activeProject =
  BD_VALID_RECOVERY ||
  localStorage.getItem("bd-admin-project") ||
  "invent";

if (!["invent", "catalogos"].includes(activeProject)) {
  activeProject = "invent";
}

// La recuperación conserva el sistema indicado por el enlace; no se guarda
// una selección permanente entre sesiones.

/* =========================================
   MENSAJES Y CONSULTAS
========================================= */

function notify(message, isError = false) {
  const el = $("notice");
  if (!el) return;

  el.textContent = message;
  el.hidden = false;
  el.style.borderColor = isError ? "#efc6c8" : "#f1d6a9";
  el.style.background = isError ? "#fff0f0" : "#fff8ed";
  el.style.color = isError ? "#a43d44" : "#95631d";

  window.clearTimeout(notify.timer);

  notify.timer = window.setTimeout(() => {
    el.hidden = true;
  }, 6000);
}

function showError(target, error) {
  const el = $(target);

  if (el) {
    el.textContent = error?.message || String(error);
  }

  console.error("Barrio Administración:", error);
}

async function queryOrThrow(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

/* =========================================
   SELECTOR DE SISTEMA
========================================= */

function installProjectSelector() {
  // El acceso a los sistemas se elige desde el portal principal.
}


/* =========================================
   RECUPERACIÓN DE CONTRASEÑA
========================================= */

function recoveryClient() {
  return activeProject === "catalogos"
    ? bdCatalogosSupabase
    : bdSupabase;
}

function showRecoveryRequest() {
  $("loginForm").hidden = true;
  $("recoveryUpdateForm").hidden = true;
  $("recoveryRequestForm").hidden = false;

  $("recoveryEmail").value = $("loginEmail").value.trim();
  $("recoveryRequestMessage").textContent = "";
}

function showRecoveryUpdate() {
  $("loginForm").hidden = true;
  $("recoveryRequestForm").hidden = true;
  $("recoveryUpdateForm").hidden = false;

  $("recoveryUpdateMessage").textContent = "";
}

function returnToLogin() {
  $("recoveryRequestForm").hidden = true;
  $("recoveryUpdateForm").hidden = true;
  $("loginForm").hidden = false;
  $("loginMessage").textContent = "";
}

$("forgotPasswordBtn").addEventListener("click", () => {
  showRecoveryRequest();
});

$("backToLoginBtn").addEventListener("click", () => {
  returnToLogin();
});

$("recoveryRequestForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = event.currentTarget.querySelector(
    'button[type="submit"]'
  );

  const email = $("recoveryEmail").value.trim();

  $("recoveryRequestMessage").textContent = "";
  button.disabled = true;

  try {
    const redirectUrl = new URL(
      window.location.pathname,
      window.location.origin
    );

    redirectUrl.searchParams.set("bd-recovery", activeProject);

    const { error } = await recoveryClient().auth.resetPasswordForEmail(
      email,
      {
        redirectTo: redirectUrl.toString()
      }
    );

    if (error) throw error;

    $("recoveryRequestMessage").style.color = "#25866a";
    $("recoveryRequestMessage").textContent =
      "Si el correo está registrado en este sistema, recibirás un enlace para restablecer tu contraseña.";
  } catch (error) {
    showError("recoveryRequestMessage", error);
  } finally {
    button.disabled = false;
  }
});

$("recoveryUpdateForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = event.currentTarget.querySelector(
    'button[type="submit"]'
  );

  const password = $("newPassword").value;
  const confirmation = $("confirmNewPassword").value;

  $("recoveryUpdateMessage").textContent = "";

  if (password.length < 8) {
    $("recoveryUpdateMessage").textContent =
      "La contraseña debe tener al menos 8 caracteres.";
    return;
  }

  if (password !== confirmation) {
    $("recoveryUpdateMessage").textContent =
      "Las contraseñas no coinciden.";
    return;
  }

  button.disabled = true;

  try {
    const client = recoveryClient();

    const { data, error: sessionError } =
      await client.auth.getSession();

    if (sessionError) throw sessionError;

    if (!data.session) {
      throw new Error(
        "El enlace no tiene una sesión válida. Solicita otro correo de recuperación."
      );
    }

    const { error } = await client.auth.updateUser({
      password
    });

    if (error) throw error;

    await client.auth.signOut();

    $("newPassword").value = "";
    $("confirmNewPassword").value = "";

    window.history.replaceState(
      {},
      document.title,
      window.location.pathname
    );

    $("recoveryUpdateForm").hidden = true;
    $("loginForm").hidden = false;
    $("loginPassword").value = "";

    $("loginMessage").style.color = "#25866a";
    $("loginMessage").textContent =
      "Contraseña actualizada. Ya puedes iniciar sesión.";
  } catch (error) {
    showError("recoveryUpdateMessage", error);
  } finally {
    button.disabled = false;
  }
});

/* =========================================
   BARRIO INVENTARIO
   NEGOCIOS
========================================= */

async function loadBusinesses() {
  state.businesses = await queryOrThrow(
    bdSupabase
      .from("bdinv_negocios")
      .select("id,nombre,slug,tipo_negocio,activo")
      .eq("activo", true)
      .order("nombre")
  );

  const select = $("businessSelect");

  select.innerHTML = state.businesses
    .map(b =>
      `<option value="${safe(b.id)}">${safe(b.nombre)}</option>`
    )
    .join("");

  if (!state.businesses.length) {
    select.innerHTML =
      "<option value=''>Sin negocios disponibles</option>";

    state.business = null;
    return;
  }

  const previous = state.business?.id;

  state.business =
    state.businesses.find(b => b.id === previous) ||
    state.businesses[0];

  select.value = state.business.id;
}

/* =========================================
   BARRIO INVENTARIO
   PERMISOS
========================================= */

async function loadPermissions() {
  const keys = [
    "ver_inventario",
    "gestionar_productos",
    "registrar_movimientos",
    "ver_historial",
    "gestionar_usuarios",
    "gestionar_configuracion"
  ];

  const values = await Promise.all(
    keys.map(key => bdPuede(state.business.id, key))
  );

  state.permissions = Object.fromEntries(
    keys.map((key, index) => [
      key,
      state.isPlatformAdmin || values[index]
    ])
  );

  const canSeeProducts =
    state.permissions.ver_inventario ||
    state.permissions.gestionar_productos;

  document.querySelector('[data-view="products"]').hidden =
    !canSeeProducts;

  document.querySelector('[data-view="categories"]').hidden =
    !state.permissions.gestionar_productos;

  document.querySelector('[data-view="movements"]').hidden =
    !state.permissions.ver_historial &&
    !state.permissions.registrar_movimientos;

  document.querySelector('[data-view="activity"]').hidden =
    !state.permissions.ver_historial;

  document.querySelector('[data-view="users"]').hidden =
    !state.permissions.gestionar_usuarios;

  document.querySelector('[data-action="new-product"]').hidden =
    !state.permissions.gestionar_productos;

  document.querySelectorAll('[data-action="new-movement"]')
    .forEach(button => {
      button.hidden = !state.permissions.registrar_movimientos;
    });

  document.querySelector('[data-action="new-category"]').hidden =
    !state.permissions.gestionar_productos;
}

/* =========================================
   BARRIO INVENTARIO
   CARGA DE INFORMACIÓN
========================================= */

async function loadProducts() {
  if (
    !state.permissions.ver_inventario &&
    !state.permissions.gestionar_productos
  ) {
    state.products = [];
    return;
  }

  state.products = await queryOrThrow(
    bdSupabase
      .from("bdinv_productos")
      .select("*")
      .eq("negocio_id", state.business.id)
      .order("nombre")
  );
}

async function loadCategories() {
  if (
    !state.permissions.gestionar_productos &&
    !state.permissions.ver_inventario
  ) {
    state.categories = [];
    return;
  }

  state.categories = await queryOrThrow(
    bdSupabase
      .from("bdinv_categorias")
      .select("id,nombre,descripcion,activo,orden")
      .eq("negocio_id", state.business.id)
      .order("orden")
      .order("nombre")
  );
}

async function loadMovements() {
  if (!state.permissions.ver_historial) {
    state.movements = [];
    return;
  }

  state.movements = await queryOrThrow(
    bdSupabase
      .from("bdinv_movimientos")
      .select(`
        id,
        producto_id,
        tipo,
        cantidad,
        stock_anterior,
        stock_nuevo,
        origen,
        referencia,
        observaciones,
        creado_en,
        producto:bdinv_productos(nombre,codigo)
      `)
      .eq("negocio_id", state.business.id)
      .order("creado_en", { ascending: false })
      .limit(100)
  );
}

async function loadActivities() {
  if (!state.permissions.ver_historial) {
    state.activities = [];
    return;
  }

  state.activities = await queryOrThrow(
    bdSupabase
      .from("bdinv_actividad")
      .select("id,accion,entidad,descripcion,creado_en,usuario_id")
      .eq("negocio_id", state.business.id)
      .order("creado_en", { ascending: false })
      .limit(100)
  );
}

async function loadMembers() {
  if (!state.permissions.gestionar_usuarios) {
    state.members = [];
    return;
  }

  state.members = await queryOrThrow(
    bdSupabase
      .from("bdinv_usuarios_negocio")
      .select(`
        id,
        usuario_id,
        rol,
        activo,
        cargo,
        permiso_ver_inventario,
        permiso_gestionar_productos,
        permiso_registrar_movimientos,
        permiso_ver_historial,
        permiso_gestionar_usuarios,
        permiso_gestionar_configuracion
      `)
      .eq("negocio_id", state.business.id)
      .order("creado_en")
  );
}

async function refreshAll() {
  if (!state.business) return;

  await loadPermissions();

  await Promise.all([
    loadProducts(),
    loadCategories(),
    loadMovements(),
    loadActivities(),
    loadMembers()
  ]);

  renderAll();
}

/* =========================================
   BARRIO CATÁLOGOS
   AUTORIZACIÓN Y NEGOCIOS
========================================= */

async function catalogCheckGeneralAdmin() {
  const { data, error } =
    await bdCatalogosSupabase.rpc(
      "bd_es_administrador_general"
    );

  if (error) throw error;

  return data === true;
}

async function catalogCanManageBusiness(negocioId) {
  const { data, error } =
    await bdCatalogosSupabase.rpc(
      "bd_puede_administrar",
      {
        p_negocio_id: negocioId
      }
    );

  if (error) throw error;

  return data === true;
}

async function catalogLoadBusinesses() {
  state.user = await bdCatalogosUsuarioActual();

  if (!state.user) {
    throw new Error(
      "No hay una sesión activa de Barrio Catálogos."
    );
  }

  state.isCatalogGeneralAdmin =
    await catalogCheckGeneralAdmin();

  let businesses = [];

  if (state.isCatalogGeneralAdmin) {
    businesses = await queryOrThrow(
      bdCatalogosSupabase
        .from("bd_negocios")
        .select("*")
        .eq("activo", true)
        .order("nombre")
    );
  } else {
    const memberships = await queryOrThrow(
      bdCatalogosSupabase
        .from("bd_administradores")
        .select("negocio_id,rol,activo")
        .eq("usuario_id", state.user.id)
        .eq("activo", true)
    );

    const authorizedIds = [];

    for (const membership of memberships) {
      const allowed = await catalogCanManageBusiness(
        membership.negocio_id
      );

      if (allowed) {
        authorizedIds.push(membership.negocio_id);
      }
    }

    const ids = [...new Set(authorizedIds)];

    if (ids.length) {
      businesses = await queryOrThrow(
        bdCatalogosSupabase
          .from("bd_negocios")
          .select("*")
          .in("id", ids)
          .eq("activo", true)
          .order("nombre")
      );
    }
  }

  state.businesses = businesses;

  const select = $("businessSelect");

  select.innerHTML = businesses
    .map(b =>
      `<option value="${safe(b.id)}">${safe(b.nombre)}</option>`
    )
    .join("");

  if (!businesses.length) {
    select.innerHTML =
      "<option value=''>Sin negocios asignados</option>";

    state.business = null;
    return;
  }

  const previous = state.business?.id;

  state.business =
    businesses.find(b => b.id === previous) ||
    businesses[0];

  select.value = state.business.id;
}

/* =========================================
   BARRIO CATÁLOGOS
   PRODUCTOS
========================================= */

async function catalogLoadProducts() {
  if (!state.business) {
    state.products = [];
    return;
  }

  state.products = await queryOrThrow(
    bdCatalogosSupabase
      .from("bd_productos")
      .select("*")
      .eq("negocio_id", state.business.id)
      .order("nombre")
  );
}

async function catalogRefreshAll() {
  if (!state.business) return;

  const allowed = state.isCatalogGeneralAdmin
    ? true
    : await catalogCanManageBusiness(state.business.id);

  if (!allowed) {
    state.business = null;
    state.products = [];
    throw new Error(
      "No tienes autorización para administrar este negocio."
    );
  }

  await catalogLoadProducts();
  renderAll();
}

function catalogRenderDashboard() {
  const active = state.products.filter(
    p => p.activo && p.disponible
  );

  $("statProducts").textContent = active.length;
  $("statStock").textContent = "—";
  $("statLow").textContent = "—";
  $("statMovements").textContent = "—";

  $("welcomeTitle").textContent =
    state.business?.nombre || "Barrio Catálogos";

  $("lowStockList").innerHTML =
    `<div class="empty-state">
      Catálogo de productos y disponibilidad.
    </div>`;

  $("recentMovements").innerHTML =
    `<div class="empty-state">
      Los productos de Catálogos se administran de forma independiente.
    </div>`;
}

function catalogRenderProducts() {
  const term = $("productSearch")
    .value
    .trim()
    .toLocaleLowerCase("es-MX");

  const status = $("productStatus").value;

  const rows = state.products.filter(p => {
    if (status === "active" && !p.activo) return false;
    if (status === "low") return false;

    return [
      p.nombre,
      p.codigo,
      p.categoria,
      p.descripcion
    ].some(value =>
      String(value || "")
        .toLocaleLowerCase("es-MX")
        .includes(term)
    );
  });

  $("productsBody").innerHTML = rows.length
    ? rows.map(p => `
      <tr>
        <td>
          <strong>${safe(p.nombre)}</strong>
          <br>
          <span class="muted">${safe(p.codigo || "")}</span>
        </td>
        <td>${safe(p.codigo || "—")}</td>
        <td>${safe(p.categoria || "—")}</td>
        <td>${money(p.precio)}</td>
        <td>—</td>
        <td>
          <span class="pill ${
            !p.activo
              ? "bad"
              : p.disponible
                ? "good"
                : "warn"
          }">
            ${
              !p.activo
                ? "Inactivo"
                : p.disponible
                  ? "Disponible"
                  : "No disponible"
            }
          </span>
        </td>
        <td>
          <div class="row-actions">
            <button
              class="small-action"
              data-action="edit-product"
              data-id="${safe(p.id)}"
            >Editar</button>
          </div>
        </td>
      </tr>
    `).join("")
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">No se encontraron productos.</div>
        </td>
      </tr>
    `;
}

/* =========================================
   BARRIO CATÁLOGOS
   NUEVO Y EDICIÓN DE PRODUCTOS
========================================= */

function catalogNewProduct(product = null) {
  const fields = [
    field("nombre", "Nombre del producto", "text", product?.nombre || "", {
      required: true,
      full: true
    }),
    field("codigo", "Código", "text", product?.codigo || ""),
    field("categoria", "Categoría", "text", product?.categoria || ""),
    field("precio", "Precio", "number", product?.precio ?? 0, {
      min: 0,
      step: "0.01"
    }),
    field("descripcion", "Descripción", "textarea", product?.descripcion || "", {
      full: true
    }),
    field(
      "colores",
      "Colores separados por coma",
      "text",
      Array.isArray(product?.colores)
        ? product.colores.join(", ")
        : product?.colores || ""
    ),
    field(
      "tamanos",
      "Tamaños separados por coma",
      "text",
      Array.isArray(product?.tamanos)
        ? product.tamanos.join(", ")
        : product?.tamanos || ""
    ),
    field("imagen_url", "URL de imagen", "text", product?.imagen_url || "", {
      full: true
    }),
    field("disponible", "Disponible", "checkbox", product?.disponible ?? true),
    field("activo", "Producto activo", "checkbox", product?.activo ?? true)
  ].join("");

  openModal(
    product
      ? "Editar producto de Catálogos"
      : "Nuevo producto de Catálogos",
    fields,
    async values => {
      const allowed = state.isCatalogGeneralAdmin
        ? true
        : await catalogCanManageBusiness(state.business.id);

      if (!allowed) {
        throw new Error(
          "No tienes permiso para modificar este catálogo."
        );
      }

      const payload = {
        negocio_id: state.business.id,
        nombre: values.nombre.trim(),
        codigo: values.codigo || null,
        categoria: values.categoria || null,
        precio: Number(values.precio || 0),
        descripcion: values.descripcion || null,
        colores: values.colores
          .split(",")
          .map(x => x.trim())
          .filter(Boolean),
        tamanos: values.tamanos
          .split(",")
          .map(x => x.trim())
          .filter(Boolean),
        imagen_url: values.imagen_url || null,
        disponible: !!values.disponible,
        activo: !!values.activo
      };

      const result = product
        ? await bdCatalogosSupabase
            .from("bd_productos")
            .update(payload)
            .eq("id", product.id)
            .eq("negocio_id", state.business.id)
        : await bdCatalogosSupabase
            .from("bd_productos")
            .insert(payload);

      if (result.error) throw result.error;
    }
  );
}

/* =========================================
   PANEL DE INVENTARIO
========================================= */

function renderDashboard() {
  if (activeProject === "catalogos") {
    catalogRenderDashboard();
    return;
  }

  const active = state.products.filter(p => p.activo);

  const low = active.filter(
    p =>
      p.controlar_stock &&
      Number(p.stock || 0) <= Number(p.stock_minimo || 0)
  );

  $("statProducts").textContent = active.length;

  $("statStock").textContent =
    new Intl.NumberFormat("es-MX", {
      maximumFractionDigits: 2
    }).format(
      active.reduce(
        (sum, p) => sum + Number(p.stock || 0),
        0
      )
    );

  $("statLow").textContent = low.length;
  $("statMovements").textContent = state.movements.length;

  $("welcomeTitle").textContent =
    state.business?.nombre || "Control de tu negocio";

  $("lowStockList").innerHTML = low.length
    ? low.slice(0, 6).map(p => `
      <div class="simple-row">
        <div>
          <strong>${safe(p.nombre)}</strong>
          <small>${safe(p.codigo || "Sin código")}</small>
        </div>
        <span class="pill warn">
          ${safe(p.stock)} / mín. ${safe(p.stock_minimo)}
        </span>
      </div>
    `).join("")
    : `<div class="empty-state">
        No hay productos por debajo del mínimo.
      </div>`;

  $("recentMovements").innerHTML = state.movements.length
    ? state.movements.slice(0, 6).map(m => `
      <div class="simple-row">
        <div>
          <strong>${safe(m.producto?.nombre || "Producto")}</strong>
          <small>${safe(m.tipo)} · ${dateTime(m.creado_en)}</small>
        </div>
        <span class="simple-value">${safe(m.cantidad)}</span>
      </div>
    `).join("")
    : `<div class="empty-state">
        Aún no hay movimientos disponibles.
      </div>`;
}

function renderProducts() {
  if (activeProject === "catalogos") {
    catalogRenderProducts();
    return;
  }

  const term = $("productSearch")
    .value
    .trim()
    .toLocaleLowerCase("es-MX");

  const status = $("productStatus").value;

  const rows = state.products.filter(p => {
    if (status === "active" && !p.activo) return false;

    if (
      status === "low" &&
      !(
        p.controlar_stock &&
        Number(p.stock || 0) <= Number(p.stock_minimo || 0)
      )
    ) {
      return false;
    }

    return [
      p.nombre,
      p.codigo,
      p.marca,
      p.codigo_barras
    ].some(v =>
      String(v || "")
        .toLocaleLowerCase("es-MX")
        .includes(term)
    );
  });

  $("productsBody").innerHTML = rows.length
    ? rows.map(p => {
        const cat =
          state.categories.find(c => c.id === p.categoria_id)?.nombre ||
          "—";

        const low =
          p.controlar_stock &&
          Number(p.stock || 0) <= Number(p.stock_minimo || 0);

        return `
          <tr>
            <td>
              <strong>${safe(p.nombre)}</strong>
              <br>
              <span class="muted">
                ${safe(p.marca || p.presentacion || "")}
              </span>
            </td>
            <td>${safe(p.codigo || "—")}</td>
            <td>${safe(cat)}</td>
            <td>${money(p.precio_venta)}</td>
            <td>${safe(p.stock)} ${safe(p.unidad_medida || "")}</td>
            <td>
              <span class="pill ${
                !p.activo ? "bad" : low ? "warn" : "good"
              }">
                ${
                  !p.activo
                    ? "Inactivo"
                    : low
                      ? "Stock bajo"
                      : "Disponible"
                }
              </span>
            </td>
            <td>
              <div class="row-actions">
                ${
                  state.permissions.gestionar_productos
                    ? `<button class="small-action" data-action="edit-product" data-id="${safe(p.id)}">Editar</button>`
                    : ""
                }
                ${
                  state.permissions.registrar_movimientos
                    ? `<button class="small-action" data-action="move-product" data-id="${safe(p.id)}">Mover</button>`
                    : ""
                }
              </div>
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">No se encontraron productos.</div>
        </td>
      </tr>
    `;
}

function renderCategories() {
  $("categoriesList").innerHTML = state.categories.length
    ? state.categories.map(c => `
      <article class="category-card">
        <strong>${safe(c.nombre)}</strong>
        <p>${safe(c.descripcion || "Sin descripción")}</p>
        <span class="pill ${c.activo ? "good" : "bad"}">
          ${c.activo ? "Activa" : "Inactiva"}
        </span>
        ${
          state.permissions.gestionar_productos
            ? `
              <div style="margin-top:12px">
                <button
                  class="small-action"
                  data-action="edit-category"
                  data-id="${safe(c.id)}"
                >Editar</button>
              </div>
            `
            : ""
        }
      </article>
    `).join("")
    : `<div class="empty-state">Todavía no hay categorías.</div>`;
}

function renderMovements() {
  const term = $("movementSearch")
    .value
    .trim()
    .toLocaleLowerCase("es-MX");

  const rows = state.movements.filter(m =>
    [
      m.producto?.nombre,
      m.referencia,
      m.observaciones
    ].some(v =>
      String(v || "")
        .toLocaleLowerCase("es-MX")
        .includes(term)
    )
  );

  $("movementsBody").innerHTML = rows.length
    ? rows.map(m => `
      <tr>
        <td>${dateTime(m.creado_en)}</td>
        <td><strong>${safe(m.producto?.nombre || "Producto")}</strong></td>
        <td>
          <span class="pill ${
            m.tipo === "ingreso"
              ? "good"
              : m.tipo === "salida"
                ? "warn"
                : ""
          }">${safe(m.tipo)}</span>
        </td>
        <td>${safe(m.cantidad)}</td>
        <td>${safe(m.stock_anterior)}</td>
        <td>${safe(m.stock_nuevo)}</td>
        <td>${safe(m.referencia || "—")}</td>
      </tr>
    `).join("")
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">No hay movimientos para mostrar.</div>
        </td>
      </tr>
    `;
}

function renderActivities() {
  $("activityList").innerHTML = state.activities.length
    ? state.activities.map(a => `
      <article class="activity-item">
        <span class="activity-mark"></span>
        <div>
          <strong>
            ${safe(a.accion || "Actividad")}
            ${a.entidad ? ` · ${safe(a.entidad)}` : ""}
          </strong>
          <p>${safe(a.descripcion || "Acción registrada")}</p>
          <small>
            ${dateTime(a.creado_en)} · ${safe(a.usuario_id || "")}
          </small>
        </div>
      </article>
    `).join("")
    : `<div class="empty-state">No hay actividad disponible.</div>`;
}

function renderMembers() {
  $("usersBody").innerHTML = state.members.length
    ? state.members.map(m => {
        const count = [
          m.permiso_ver_inventario,
          m.permiso_gestionar_productos,
          m.permiso_registrar_movimientos,
          m.permiso_ver_historial,
          m.permiso_gestionar_usuarios,
          m.permiso_gestionar_configuracion
        ].filter(Boolean).length;

        return `
          <tr>
            <td><strong>${safe(m.usuario_id)}</strong></td>
            <td>${safe(m.rol)}</td>
            <td>${safe(m.cargo || "—")}</td>
            <td>
              <span class="pill ${m.activo ? "good" : "bad"}">
                ${m.activo ? "Activo" : "Inactivo"}
              </span>
            </td>
            <td>${count} de 6</td>
            <td>
              <button
                class="small-action"
                data-action="toggle-member"
                data-id="${safe(m.usuario_id)}"
                data-active="${m.activo}"
              >${m.activo ? "Desactivar" : "Activar"}</button>
            </td>
          </tr>
        `;
      }).join("")
    : `
      <tr>
        <td colspan="6">
          <div class="empty-state">
            No hay usuarios o no tienes permiso para consultarlos.
          </div>
        </td>
      </tr>
    `;
}

function renderBusinesses() {
  $("businessesBody").innerHTML = state.businesses.length
    ? state.businesses.map(b => `
      <tr>
        <td><strong>${safe(b.nombre)}</strong></td>
        <td>${safe(b.slug)}</td>
        <td>${safe(b.tipo_negocio)}</td>
        <td>
          <span class="pill ${b.activo ? "good" : "bad"}">
            ${b.activo ? "Activo" : "Inactivo"}
          </span>
        </td>
        <td>
          <button
            class="small-action"
            data-action="select-business"
            data-id="${safe(b.id)}"
          >Abrir</button>
        </td>
      </tr>
    `).join("")
    : `
      <tr>
        <td colspan="5">
          <div class="empty-state">No hay negocios.</div>
        </td>
      </tr>
    `;
}

function renderAll() {
  if (activeProject === "catalogos") {
    catalogRenderDashboard();
    catalogRenderProducts();
    return;
  }

  renderDashboard();
  renderProducts();
  renderCategories();
  renderMovements();
  renderActivities();
  renderMembers();
  renderBusinesses();
}

/* =========================================
   NAVEGACIÓN
========================================= */

const viewTitles = {
  dashboard: ["PANEL DE CONTROL", "Resumen"],
  products: ["CATÁLOGO", "Productos"],
  categories: ["ORGANIZACIÓN", "Categorías"],
  movements: ["OPERACIÓN", "Movimientos"],
  activity: ["AUDITORÍA", "Actividad"],
  users: ["ACCESOS", "Usuarios y permisos"],
  businesses: ["PLATAFORMA", "Negocios"]
};

function openView(name) {
  if (!viewTitles[name]) return;

  if (
    activeProject === "catalogos" &&
    !["dashboard", "products"].includes(name)
  ) {
    return;
  }

  state.currentView = name;

  document.querySelectorAll(".view").forEach(el => {
    el.hidden = el.id !== `view-${name}`;
  });

  document.querySelectorAll(".nav-item").forEach(el => {
    el.classList.toggle(
      "active",
      el.dataset.view === name
    );
  });

  $("pageEyebrow").textContent = viewTitles[name][0];
  $("pageTitle").textContent = viewTitles[name][1];
  $("sidebar").classList.remove("open");
}

/* =========================================
   FORMULARIOS Y MODALES
========================================= */

function field(name, label, type = "text", value = "", options = {}) {
  const full = options.full ? " field-full" : "";
  const required = options.required ? "required" : "";
  const min =
    options.min !== undefined
      ? `min="${options.min}"`
      : "";

  const step =
    options.step
      ? `step="${options.step}"`
      : "";

  if (type === "select") {
    const opts = (options.choices || [])
      .map(item => `
        <option
          value="${safe(item.value)}"
          ${String(item.value) === String(value) ? "selected" : ""}
        >${safe(item.label)}</option>
      `)
      .join("");

    return `
      <div class="${full}">
        <label for="f-${name}">${label}</label>
        <select id="f-${name}" name="${name}" ${required}>
          ${opts}
        </select>
      </div>
    `;
  }

  if (type === "textarea") {
    return `
      <div class="${full}">
        <label for="f-${name}">${label}</label>
        <textarea id="f-${name}" name="${name}">${safe(value)}</textarea>
      </div>
    `;
  }

  if (type === "checkbox") {
    return `
      <label class="check-field ${full}">
        <input
          id="f-${name}"
          name="${name}"
          type="checkbox"
          ${value ? "checked" : ""}
        >
        ${label}
      </label>
    `;
  }

  return `
    <div class="${full}">
      <label for="f-${name}">${label}</label>
      <input
        id="f-${name}"
        name="${name}"
        type="${type}"
        value="${safe(value)}"
        ${required}
        ${min}
        ${step}
      >
    </div>
  `;
}

function openModal(title, fields, onSave, submitText = "Guardar") {
  $("modalTitle").textContent = title;
  $("modalFields").innerHTML = fields;
  $("modalMessage").textContent = "";
  $("modalSubmit").textContent = submitText;

  $("modal").showModal();

  $("modalForm").onsubmit = async event => {
    event.preventDefault();

    const form = new FormData($("modalForm"));
    const values = Object.fromEntries(form.entries());

    $("modalFields")
      .querySelectorAll('input[type="checkbox"]')
      .forEach(input => {
        values[input.name] = input.checked;
      });

    $("modalSubmit").disabled = true;

    try {
      await onSave(values);
      $("modal").close();

      if (activeProject === "catalogos") {
        await catalogRefreshAll();
      } else {
        await refreshAll();
      }

      notify("Cambios guardados correctamente.");
    } catch (error) {
      showError("modalMessage", error);
    } finally {
      $("modalSubmit").disabled = false;
    }
  };
}

/* =========================================
   INVENTARIO
   PRODUCTOS
========================================= */

function newProduct(product = null) {
  const categories = state.categories.map(c => ({
    value: c.id,
    label: c.nombre
  }));

  const fields = [
    field("nombre", "Nombre del producto", "text", product?.nombre || "", {
      required: true,
      full: true
    }),
    field("codigo", "Código", "text", product?.codigo || ""),
    field("marca", "Marca", "text", product?.marca || ""),
    field(
      "categoria_id",
      "Categoría",
      "select",
      product?.categoria_id || "",
      {
        choices: [
          { value: "", label: "Sin categoría" },
          ...categories
        ]
      }
    ),
    field("presentacion", "Presentación", "text", product?.presentacion || ""),
    field("unidad_medida", "Unidad de medida", "text", product?.unidad_medida || "pieza"),
    field("precio_compra", "Precio de compra", "number", product?.precio_compra ?? 0, {
      min: 0,
      step: "0.01"
    }),
    field("precio_venta", "Precio de venta", "number", product?.precio_venta ?? 0, {
      min: 0,
      step: "0.01"
    }),
    field("stock_minimo", "Stock mínimo", "number", product?.stock_minimo ?? 0, {
      min: 0,
      step: "0.01"
    }),
    field("codigo_barras", "Código de barras", "text", product?.codigo_barras || ""),
    field("descripcion", "Descripción", "textarea", product?.descripcion || "", {
      full: true
    }),
    field("observaciones", "Observaciones", "textarea", product?.observaciones || "", {
      full: true
    }),
    field("controlar_stock", "Controlar existencias", "checkbox", product?.controlar_stock ?? true),
    field("mostrar_disponibilidad", "Mostrar disponibilidad", "checkbox", product?.mostrar_disponibilidad ?? true),
    field("disponible", "Disponible", "checkbox", product?.disponible ?? true),
    field("activo", "Producto activo", "checkbox", product?.activo ?? true)
  ].join("");

  openModal(
    product ? "Editar producto" : "Nuevo producto",
    fields,
    async values => {
      const payload = {
        negocio_id: state.business.id,
        nombre: values.nombre.trim(),
        codigo: values.codigo || null,
        marca: values.marca || null,
        categoria_id: values.categoria_id || null,
        presentacion: values.presentacion || null,
        unidad_medida: values.unidad_medida || "pieza",
        precio_compra: Number(values.precio_compra || 0),
        precio_venta: Number(values.precio_venta || 0),
        stock_minimo: Number(values.stock_minimo || 0),
        codigo_barras: values.codigo_barras || null,
        descripcion: values.descripcion || null,
        observaciones: values.observaciones || null,
        controlar_stock: !!values.controlar_stock,
        mostrar_disponibilidad: !!values.mostrar_disponibilidad,
        disponible: !!values.disponible,
        activo: !!values.activo
      };

      const result = product
        ? await bdSupabase
            .from("bdinv_productos")
            .update(payload)
            .eq("id", product.id)
            .eq("negocio_id", state.business.id)
        : await bdSupabase
            .from("bdinv_productos")
            .insert({
              ...payload,
              stock: 0
            });

      if (result.error) throw result.error;
    }
  );
}

/* =========================================
   INVENTARIO
   CATEGORÍAS
========================================= */

function newCategory(category = null) {
  const fields = [
    field("nombre", "Nombre", "text", category?.nombre || "", {
      required: true,
      full: true
    }),
    field("descripcion", "Descripción", "textarea", category?.descripcion || "", {
      full: true
    }),
    field("orden", "Orden", "number", category?.orden ?? 0, {
      min: 0
    }),
    field("activo", "Categoría activa", "checkbox", category?.activo ?? true)
  ].join("");

  openModal(
    category ? "Editar categoría" : "Nueva categoría",
    fields,
    async values => {
      const payload = {
        negocio_id: state.business.id,
        nombre: values.nombre.trim(),
        descripcion: values.descripcion || null,
        orden: Number(values.orden || 0),
        activo: !!values.activo
      };

      const result = category
        ? await bdSupabase
            .from("bdinv_categorias")
            .update(payload)
            .eq("id", category.id)
            .eq("negocio_id", state.business.id)
        : await bdSupabase
            .from("bdinv_categorias")
            .insert(payload);

      if (result.error) throw result.error;
    }
  );
}

/* =========================================
   INVENTARIO
   MOVIMIENTOS
========================================= */

function newMovement(product = null) {
  const products = state.products
    .filter(p => p.activo)
    .map(p => ({
      value: p.id,
      label: `${p.nombre} · stock ${p.stock}`
    }));

  const fields = [
    field("producto_id", "Producto", "select", product?.id || "", {
      choices: products,
      required: true,
      full: true
    }),
    field("tipo", "Tipo de movimiento", "select", "ingreso", {
      choices: [
        { value: "ingreso", label: "Ingreso" },
        { value: "salida", label: "Salida" },
        { value: "ajuste", label: "Ajuste" }
      ]
    }),
    field("cantidad", "Cantidad", "number", 1, {
      min: 0.01,
      step: "0.01",
      required: true
    }),
    field("referencia", "Referencia", "text", ""),
    field("observaciones", "Observaciones", "textarea", "", {
      full: true
    })
  ].join("");

  openModal(
    "Registrar movimiento",
    fields,
    async values => {
      await bdRegistrarMovimiento({
        negocio_id: state.business.id,
        producto_id: values.producto_id,
        tipo: values.tipo,
        cantidad: values.cantidad,
        observaciones: values.observaciones,
        origen: "administracion",
        referencia: values.referencia
      });
    },
    "Registrar"
  );
}

/* =========================================
   INVENTARIO
   USUARIOS
========================================= */

function newUser() {
  const permissionKeys = [
    "ver_inventario",
    "gestionar_productos",
    "registrar_movimientos",
    "ver_historial",
    "gestionar_usuarios",
    "gestionar_configuracion"
  ];

  const fields = [
    field("usuario_id", "UUID del usuario de Supabase", "text", "", {
      required: true,
      full: true
    }),
    field("rol", "Rol", "select", "operador", {
      choices: [
        "administrador",
        "encargado",
        "operador",
        "consulta"
      ].map(x => ({
        value: x,
        label: x
      }))
    }),
    field("cargo", "Cargo", "text", ""),
    permissionKeys.map(key =>
      field(
        key,
        key.replaceAll("_", " "),
        "checkbox",
        key === "ver_inventario" ||
        key === "registrar_movimientos"
      )
    ).join("")
  ].join("");

  openModal(
    "Asignar usuario",
    fields,
    async values => {
      const permissions = Object.fromEntries(
        permissionKeys.map(key => [
          key,
          !!values[key]
        ])
      );

      const { error } = await bdSupabase.rpc(
        "bdinv_asignar_usuario",
        {
          p_negocio_id: state.business.id,
          p_usuario_id: values.usuario_id.trim(),
          p_rol: values.rol,
          p_permisos: permissions,
          p_cargo: values.cargo || null
        }
      );

      if (error) throw error;
    },
    "Asignar"
  );
}

/* =========================================
   INVENTARIO
   CREAR NEGOCIO
========================================= */

function newBusiness() {
  const fields = [
    field("nombre", "Nombre del negocio", "text", "", {
      required: true,
      full: true
    }),
    field("slug", "Identificador (slug)", "text", "", {
      required: true
    }),
    field("tipo_negocio", "Tipo de negocio", "text", "comercio", {
      required: true
    }),
    field("propietario", "UUID del propietario", "text", "", {
      required: true,
      full: true
    })
  ].join("");

  openModal(
    "Crear negocio",
    fields,
    async values => {
      const { error } = await bdSupabase.rpc(
        "bdinv_crear_negocio",
        {
          p_nombre: values.nombre.trim(),
          p_slug: values.slug.trim().toLowerCase(),
          p_tipo_negocio: values.tipo_negocio.trim(),
          p_usuario_propietario: values.propietario.trim()
        }
      );

      if (error) throw error;
    },
    "Crear negocio"
  );
}

/* =========================================
   INVENTARIO
   ESTADO DE USUARIOS
========================================= */

async function toggleMember(userId, active) {
  const { error } = await bdSupabase.rpc(
    "bdinv_cambiar_estado_usuario",
    {
      p_negocio_id: state.business.id,
      p_usuario_id: userId,
      p_activo: !active
    }
  );

  if (error) throw error;

  await refreshAll();
  notify("Estado del usuario actualizado.");
}

/* =========================================
   CAMBIO DE NEGOCIO
========================================= */

async function selectBusiness(id) {
  const business = state.businesses.find(
    item => item.id === id
  );

  if (!business) return;

  state.business = business;
  $("businessSelect").value = id;

  if (activeProject === "catalogos") {
    await catalogRefreshAll();
  } else {
    await refreshAll();
  }

  openView("dashboard");
}

/* =========================================
   INICIO DE BARRIO INVENTARIO
========================================= */

async function startApp() {
  state.user = await bdUsuarioActual();
  if (!state.user) return false;

  state.isPlatformAdmin = await bdEsAdminPlataforma();

  $("userEmail").textContent =
    state.user.email || state.user.id;

  $("userInitials").textContent =
    initials(state.user.email || state.user.id);

  $("userRole").textContent =
    state.isPlatformAdmin
      ? "Administración de plataforma"
      : "Cuenta de negocio";

  document.querySelectorAll(".platform-only")
    .forEach(el => {
      el.hidden = !state.isPlatformAdmin;
    });

  await loadBusinesses();

  if (!state.business) {
    $("loginView").hidden = true;
    $("appView").hidden = false;

    notify(
      "Tu cuenta todavía no tiene negocios asignados."
    );

    return true;
  }

  await refreshAll();

  $("loginView").hidden = true;
  $("appView").hidden = false;

  openView("dashboard");
  return true;
}

/* =========================================
   INICIO DE BARRIO CATÁLOGOS
========================================= */

async function catalogStartApp() {
  state.user = await bdCatalogosUsuarioActual();
  if (!state.user) return false;

  state.isPlatformAdmin = false;

  $("userEmail").textContent =
    state.user.email || state.user.id;

  $("userInitials").textContent =
    initials(state.user.email || state.user.id);

  await catalogLoadBusinesses();

  $("userRole").textContent =
    state.isCatalogGeneralAdmin
      ? "Administración general"
      : "Administrador de Catálogos";

  document.querySelectorAll(".nav-item").forEach(el => {
    el.hidden = !["dashboard", "products"].includes(
      el.dataset.view
    );
  });

  document.querySelectorAll(".platform-only").forEach(el => {
    el.hidden = true;
  });

  const newProductButton =
    document.querySelector('[data-action="new-product"]');

  if (newProductButton) {
    newProductButton.hidden = !(
      state.isCatalogGeneralAdmin ||
      state.business
    );
  }

  $("loginView").hidden = true;
  $("appView").hidden = false;

  if (!state.business) {
    state.products = [];
    renderAll();
    openView("dashboard");

    notify(
      "Esta cuenta todavía no tiene negocios autorizados en Catálogos.",
      true
    );

    return true;
  }

  await catalogRefreshAll();
  openView("dashboard");
  return true;
}

/* =========================================
   ACCESO
========================================= */

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  $("loginMessage").textContent = "";

  const button =
    event.currentTarget.querySelector("button[type='submit']");

  button.disabled = true;

  try {
    if (activeProject === "catalogos") {
      await bdCatalogosIniciarSesion(
        $("loginEmail").value,
        $("loginPassword").value
      );

      await catalogStartApp();
    } else {
      await bdIniciarSesion(
        $("loginEmail").value,
        $("loginPassword").value
      );

      await startApp();
    }
  } catch (error) {
    showError("loginMessage", error);
  } finally {
    button.disabled = false;
  }
});

/* =========================================
   MOSTRAR / OCULTAR CONTRASEÑA
========================================= */

$("togglePassword").addEventListener("click", () => {
  const input = $("loginPassword");

  input.type =
    input.type === "password"
      ? "text"
      : "password";

  $("togglePassword").textContent =
    input.type === "password"
      ? "Ver"
      : "Ocultar";
});

/* =========================================
   CERRAR SESIÓN
========================================= */

$("logoutBtn").addEventListener("click", async () => {
  try {
    if (activeProject === "catalogos") {
      await bdCatalogosCerrarSesion();
    } else {
      await bdCerrarSesion();
    }
  } catch (error) {
    notify(error.message, true);
  }

  location.reload();
});

/* =========================================
   EVENTOS GENERALES
========================================= */

$("businessSelect").addEventListener("change", event => {
  selectBusiness(event.target.value)
    .catch(error => notify(error.message, true));
});

$("menuToggle").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});

$("modalClose").addEventListener("click", () => {
  $("modal").close();
});

$("modalCancel").addEventListener("click", () => {
  $("modal").close();
});

$("productSearch").addEventListener("input", renderProducts);
$("productStatus").addEventListener("change", renderProducts);
$("movementSearch").addEventListener("input", renderMovements);

/* =========================================
   ACCIONES DE BOTONES
========================================= */

document.addEventListener("click", async event => {
  const viewButton = event.target.closest("[data-view]");

  if (viewButton) {
    openView(viewButton.dataset.view);
    return;
  }

  const button = event.target.closest("[data-action]");
  if (!button) return;

  const action = button.dataset.action;
  const id = button.dataset.id;

  try {
    if (action === "new-product") {
      if (activeProject === "catalogos") {
        catalogNewProduct();
      } else {
        newProduct();
      }
    }

    if (action === "edit-product") {
      const product = state.products.find(p => p.id === id);

      if (activeProject === "catalogos") {
        if (product) catalogNewProduct(product);
      } else {
        if (product) newProduct(product);
      }
    }

    if (action === "move-product") {
      newMovement(state.products.find(p => p.id === id));
    }

    if (action === "new-category") {
      newCategory();
    }

    if (action === "edit-category") {
      newCategory(state.categories.find(c => c.id === id));
    }

    if (action === "new-movement") {
      newMovement();
    }

    if (action === "new-user") {
      newUser();
    }

    if (action === "new-business") {
      newBusiness();
    }

    if (action === "toggle-member") {
      await toggleMember(
        id,
        button.dataset.active === "true"
      );
    }

    if (action === "select-business") {
      await selectBusiness(id);
    }
  } catch (error) {
    notify(error.message, true);
  }
});


/* =========================================
   PORTAL PRINCIPAL BARRIO ADMINISTRACIÓN
========================================= */

function installMainPortal() {
  if (document.getElementById("bdMainPortal")) return;

  const style = document.createElement("style");
  style.id = "bdMainPortalStyles";
  style.textContent = `
    #bdMainPortal {
      position: fixed;
      inset: 0;
      z-index: 9999;
      overflow-y: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 28px 18px;
      background: #f3f5f8;
      color: #182230;
      font-family: inherit;
    }
    #bdMainPortal .bd-portal-shell {
      width: min(100%, 980px);
      margin: auto;
    }
    #bdMainPortal .bd-portal-heading {
      margin: 0 0 8px;
      font-size: clamp(28px, 5vw, 42px);
      line-height: 1.1;
      letter-spacing: -1.2px;
    }
    #bdMainPortal .bd-portal-subtitle {
      margin: 0 0 28px;
      color: #647184;
      font-size: 15px;
    }
    #bdMainPortal .bd-portal-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    #bdMainPortal .bd-portal-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      min-height: 170px;
      padding: 22px;
      border: 1px solid #e0e5ec;
      border-radius: 18px;
      background: #fff;
      box-shadow: 0 8px 26px rgba(22, 34, 51, .05);
      text-align: left;
    }
    #bdMainPortal .bd-portal-card h2 {
      margin: 0 0 8px;
      font-size: 19px;
    }
    #bdMainPortal .bd-portal-card p {
      flex: 1;
      margin: 0 0 18px;
      color: #667386;
      font-size: 14px;
      line-height: 1.5;
    }
    #bdMainPortal .bd-portal-card button {
      min-height: 42px;
      padding: 0 16px;
      border: 0;
      border-radius: 9px;
      background: #243b63;
      color: #fff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    #bdMainPortal .bd-portal-card button:disabled {
      background: #d9dee6;
      color: #596579;
      cursor: not-allowed;
    }
    #bdMainPortal .bd-portal-notice {
      margin-top: 18px;
      color: #667386;
      font-size: 13px;
      line-height: 1.5;
    }
    #bdPortalMessage {
      margin-top: 18px;
      padding: 12px 14px;
      border-radius: 10px;
      background: #fff8ed;
      color: #80591e;
      font-size: 14px;
    }
    #bdReturnPortal {
      margin: 0 0 16px;
      padding: 8px 12px;
      border: 1px solid #d8dee8;
      border-radius: 8px;
      background: #fff;
      color: #243b63;
      font: inherit;
      cursor: pointer;
    }
    @media (max-width: 620px) {
      #bdMainPortal .bd-portal-grid { grid-template-columns: 1fr; }
      #bdMainPortal .bd-portal-card { min-height: 145px; }
    }
  `;
  document.head.appendChild(style);

  const portal = document.createElement("section");
  portal.id = "bdMainPortal";
  portal.innerHTML = `
    <div class="bd-portal-shell">
      <h1 class="bd-portal-heading">Barrio Administración</h1>
      <p class="bd-portal-subtitle">Selecciona el sistema al que deseas ingresar.</p>
      <div class="bd-portal-grid">
        <article class="bd-portal-card">
          <h2>Barrio Administración</h2>
          <p>Acceso principal de administración de la plataforma.</p>
          <button type="button" data-portal-action="admin">Entrar</button>
        </article>
        <article class="bd-portal-card">
          <h2>Barrio Catálogos</h2>
          <p>Administración de productos y catálogos de los negocios autorizados.</p>
          <button type="button" data-portal-action="catalogos">Entrar a Catálogos</button>
        </article>
        <article class="bd-portal-card">
          <h2>Barrio Inventario</h2>
          <p>Control de existencias, movimientos, categorías y usuarios.</p>
          <button type="button" data-portal-action="invent">Entrar a Inventario</button>
        </article>
        <article class="bd-portal-card">
          <h2>Barrio Expedientes</h2>
          <p>Área privada de documentos. Se habilitará cuando estén listos el almacenamiento seguro y sus permisos.</p>
          <button type="button" disabled>Próximamente</button>
        </article>
      </div>
      <div id="bdPortalMessage" hidden></div>
      <p class="bd-portal-notice">Catálogos e Inventario conservan sus accesos y sesiones independientes. Expedientes permanece deshabilitado hasta contar con almacenamiento privado y políticas de seguridad.</p>
    </div>
  `;
  document.body.appendChild(portal);

  const loginView = $("loginView");
  if (loginView) loginView.hidden = true;
  const appView = $("appView");
  if (appView) appView.hidden = true;

  portal.addEventListener("click", event => {
    const button = event.target.closest("[data-portal-action]");
    if (!button) return;

    const action = button.dataset.portalAction;
    const message = $("bdPortalMessage");

    if (action === "admin") {
      message.textContent = "El panel de operaciones de administración central todavía está pendiente de integración. No se ha creado un tercer acceso ni una contraseña adicional.";
      message.hidden = false;
      return;
    }

    activeProject = action;
    if (loginView) loginView.hidden = false;
    portal.remove();

    const returnButton = document.createElement("button");
    returnButton.id = "bdReturnPortal";
    returnButton.type = "button";
    returnButton.textContent = "← Volver al portal";
    const form = $("loginForm");
    if (form && !document.getElementById("bdReturnPortal")) {
      form.parentNode.insertBefore(returnButton, form);
    }
    returnButton.addEventListener("click", () => {
      location.reload();
    });
    $("loginMessage").textContent = "";
  });
}

/* =========================================
   INICIALIZACIÓN
========================================= */

(async function init() {
  installProjectSelector();

  try {
    if (!BD_VALID_RECOVERY) {
      installMainPortal();
      return;
    }

    if (BD_VALID_RECOVERY) {
      const client = recoveryClient();

      const { data, error } = await client.auth.getSession();

      if (error) throw error;

      if (data.session) {
        showRecoveryUpdate();
      } else {
        returnToLogin();

        $("loginMessage").textContent =
          "El enlace de recuperación venció o no es válido. Solicita uno nuevo.";
      }

      return;
    }

    if (activeProject === "catalogos") {
      const user = await bdCatalogosUsuarioActual();

      if (user) {
        await catalogStartApp();
      }
    } else {
      const user = await bdUsuarioActual();

      if (user) {
        await startApp();
      }
    }
  } catch (error) {
    if (BD_VALID_RECOVERY) {
      returnToLogin();

      $("loginMessage").textContent =
        "No se pudo validar el enlace. Solicita uno nuevo.";
    } else {
      showError("loginMessage", error);
    }
  }
})();

/* =========================================
   SERVICE WORKER
========================================= */

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .catch(error => {
        console.warn("Service worker:", error);
      });
  });
}
