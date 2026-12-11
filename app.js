/* Barrio Administración | Plataforma Unificada */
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
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(x => x[0].toUpperCase())
    .join("");

/* Una sola plataforma y una sola sesión Supabase. */
const activeProject = "barrio";

/* =========================================
   VALIDACIONES Y MENSAJES
========================================= */

function notify(message, isError = false) {
  const el = $("notice");
  if (!el) return;

  el.textContent = message;
  el.hidden = false;
  el.classList.toggle("notice-error", isError);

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

function requireBusiness() {
  if (!state.business?.id) {
    throw new Error("No hay un negocio seleccionado.");
  }

  return state.business.id;
}

function requirePermission(permission) {
  if (state.isPlatformAdmin) return;

  if (state.permissions[permission] !== true) {
    throw new Error("No tienes permiso para realizar esta acción.");
  }
}

/* =========================================
   RECUPERACIÓN DE CONTRASEÑA
========================================= */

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

$("forgotPasswordBtn")?.addEventListener("click", () => {
  showRecoveryRequest();
});

$("backToLoginBtn")?.addEventListener("click", () => {
  returnToLogin();
});

$("recoveryRequestForm")?.addEventListener("submit", async event => {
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

    redirectUrl.searchParams.set("bd-recovery", "1");

    const { error } = await bdSupabase.auth.resetPasswordForEmail(
      email,
      {
        redirectTo: redirectUrl.toString()
      }
    );

    if (error) throw error;

    $("recoveryRequestMessage").style.color = "#25866a";
    $("recoveryRequestMessage").textContent =
      "Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.";
  } catch (error) {
    showError("recoveryRequestMessage", error);
  } finally {
    button.disabled = false;
  }
});

$("recoveryUpdateForm")?.addEventListener("submit", async event => {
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
    const { data, error: sessionError } =
      await bdSupabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (!data.session) {
      throw new Error(
        "El enlace no tiene una sesión válida. Solicita otro correo de recuperación."
      );
    }

    const { error } = await bdSupabase.auth.updateUser({
      password
    });

    if (error) throw error;

    await bdCerrarSesion();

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
   NEGOCIOS
========================================= */

async function loadBusinesses() {
  const previousBusinessId = state.business?.id || null;

  state.businesses = await queryOrThrow(
    bdSupabase.rpc("bd_listar_negocios")
  );

  state.business =
    state.businesses.find(b => b.id === previousBusinessId) ||
    (state.businesses.length === 1 ? state.businesses[0] : null);

  const select = $("businessSelect");

  if (select) {
    select.innerHTML = [
      `<option value="">${state.businesses.length > 1 ? "Selecciona un negocio" : "Sin negocio asignado"}</option>`,
      ...state.businesses.map(b =>
        `<option value="${safe(b.id)}">${safe(b.nombre_comercial || "Negocio")}</option>`
      )
    ].join("");

    select.value = state.business?.id || "";
    select.disabled = state.businesses.length <= 1;
  }
}

function renderBusinesses() {
  const body = $("businessesBody");
  if (!body) return;

  body.innerHTML = state.businesses.length
    ? state.businesses.map(b => `
      <tr>
        <td><strong>${safe(b.nombre_comercial || "Negocio")}</strong></td>
        <td>${safe(b.estado || "—")}</td>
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
        <td colspan="3">
          <div class="empty-state">
            No hay negocios disponibles para esta cuenta.
          </div>
        </td>
      </tr>
    `;
}

/* =========================================
   PERMISOS
========================================= */

async function loadPermissions() {
  state.permissions = {};

  if (!state.business?.id) return;

  const keys = [
    "configuracion.ver",
    "configuracion.editar",
    "catalogos.ver",
    "catalogos.editar",
    "catalogos.publicar",
    "promociones.ver",
    "promociones.gestionar",
    "empleados.ver",
    "empleados.crear",
    "empleados.editar",
    "empleados.suspender",
    "empleados.asignar_roles",
    "inventario.ver",
    "inventario.editar",
    "inventario.movimientos",
    "caja.ver",
    "caja.abrir",
    "caja.cerrar",
    "caja.movimientos",
    "compras.ver",
    "compras.crear",
    "ventas.ver",
    "ventas.crear",
    "ventas.cancelar",
    "mesas.ver",
    "mesas.gestionar",
    "pedidos.ver",
    "pedidos.gestionar",
    "entregas.ver",
    "entregas.asignar",
    "entregas.actualizar",
    "finanzas.ver",
    "finanzas.gestionar",
    "reportes.ver"
  ];

  if (state.isPlatformAdmin) {
    state.permissions = Object.fromEntries(
      keys.map(key => [key, true])
    );
  } else {
    const results = await Promise.all(
      keys.map(async key => {
        try {
          return await bdUsuarioTienePermiso(
            state.business.id,
            key
          );
        } catch (error) {
          console.error(`Error consultando ${key}:`, error);
          return false;
        }
      })
    );

    state.permissions = Object.fromEntries(
      keys.map((key, index) => [key, results[index] === true])
    );
  }

  const canSeeEmployees =
    state.permissions["empleados.ver"] === true ||
    state.permissions["empleados.crear"] === true ||
    state.permissions["empleados.editar"] === true ||
    state.permissions["empleados.asignar_roles"] === true;

  const setHidden = (selector, hidden) => {
    document.querySelectorAll(selector).forEach(el => {
      el.hidden = hidden;
    });
  };

  const canSeeInventory =
    state.permissions["inventario.ver"] ||
    state.permissions["inventario.editar"] ||
    state.permissions["inventario.movimientos"];

  setHidden('[data-view="products"]', !canSeeInventory);
  setHidden('[data-view="categories"]', !state.permissions["inventario.editar"]);
  setHidden('[data-view="movements"]', !canSeeInventory);

  ensureTenantCatalogView();
  const canSeeCatalog = [
    "catalogos.ver",
    "catalogos.editar",
    "promociones.ver",
    "promociones.gestionar"
  ].some(key => state.permissions[key] === true);
  const catalogNav = $("tenantCatalogNav");
  if (catalogNav) catalogNav.hidden = !canSeeCatalog;

  /* No existe todavía una RPC/permiso de auditoría general confirmado. */
  setHidden('[data-view="activity"]', true);
  setHidden('[data-view="users"]', !canSeeEmployees);
  setHidden('[data-view="businesses"]', state.businesses.length === 0);

  setHidden('[data-action="new-product"]', !state.permissions["inventario.editar"]);
  setHidden('[data-action="new-category"]', !state.permissions["inventario.editar"]);
  setHidden('[data-action="new-movement"]', !state.permissions["inventario.movimientos"]);
  setHidden('[data-action="new-user"]', !(
    state.permissions["empleados.crear"] === true &&
    state.permissions["empleados.asignar_roles"] === true
  ));

  /* El alta de negocios requiere una RPC de plataforma aún no incluida. */
  setHidden('[data-action="new-business"]', true);
}

/* =========================================
   PRODUCTOS E INVENTARIO
========================================= */

async function loadProducts() {
  state.products = [];

  if (!state.business?.id) return;

  const canRead =
    state.permissions["inventario.ver"] ||
    state.permissions["inventario.editar"] ||
    state.permissions["inventario.movimientos"];

  if (!canRead) return;

  state.products = await queryOrThrow(
    bdSupabase.rpc("bd_listar_productos", {
      p_negocio_id: state.business.id
    })
  );
}

async function loadCategories() {
  state.categories = [];

  if (!state.business?.id) return;

  const canRead =
    state.permissions["inventario.ver"] ||
    state.permissions["inventario.editar"];

  if (!canRead) return;

  state.categories = await queryOrThrow(
    bdSupabase.rpc("bd_listar_categorias", {
      p_negocio_id: state.business.id
    })
  );
}

async function loadMovements() {
  state.movements = [];

  if (!state.business?.id) return;

  const canRead =
    state.permissions["inventario.ver"] ||
    state.permissions["inventario.movimientos"];

  if (!canRead) return;

  const rows = await queryOrThrow(
    bdSupabase.rpc("bd_listar_movimientos_inventario", {
      p_negocio_id: state.business.id
    })
  );

  state.movements = rows.map(m => ({
    ...m,
    tipo: String(m.tipo || "").toLowerCase(),
    producto: { nombre: m.producto_nombre || "Producto" },
    usuario: m.usuario_nombre || "Usuario"
  }));
}

async function loadActivities() {
  /* Se conserva vacía hasta disponer de una RPC de auditoría general. */
  state.activities = [];
}

async function loadMembers() {
  state.members = [];

  const canListEmployees =
    state.permissions["empleados.ver"] === true ||
    state.permissions["empleados.editar"] === true ||
    state.permissions["empleados.asignar_roles"] === true;

  if (!state.business?.id || !canListEmployees) {
    return;
  }

  state.members = await queryOrThrow(
    bdSupabase.rpc("bd_listar_empleados", {
      p_negocio_id: state.business.id,
      p_incluir_inactivos: true
    })
  );
}

async function refreshAll() {
  if (!state.business) {
    renderAll();
    return;
  }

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
   CATÁLOGO UNIFICADO
========================================= */

async function catalogLoadBusinesses() {
  await loadBusinesses();
}

async function catalogLoadProducts() {
  await loadProducts();
}

async function catalogRefreshAll() {
  await refreshAll();
}

function catalogRenderDashboard() {
  const products = state.products;

  if ($("statProducts")) {
    $("statProducts").textContent = products.length;
  }

  if ($("statStock")) {
    $("statStock").textContent = "—";
  }

  if ($("statLow")) {
    $("statLow").textContent = "—";
  }

  if ($("statMovements")) {
    $("statMovements").textContent = state.movements.length;
  }

  if ($("welcomeTitle")) {
    $("welcomeTitle").textContent =
      state.business?.nombre_comercial ||
      "Barrio Administración";
  }

  if ($("lowStockList")) {
    $("lowStockList").innerHTML = `
      <div class="empty-state">
        La información de inventario se mostrará cuando esté disponible
        mediante las funciones autorizadas del servidor.
      </div>
    `;
  }

  if ($("recentMovements")) {
    $("recentMovements").innerHTML = `
      <div class="empty-state">
        No hay movimientos cargados.
      </div>
    `;
  }
}

function catalogRenderProducts() {
  renderProducts();
}

function catalogNewProduct() {
  requirePermission("inventario.editar");
  newProduct();
}

/* =========================================
   PANEL DE CONTROL
========================================= */

function renderDashboard() {
  const active = state.products.filter(
    p => p.estado === "activo"
  );

  const low = active.filter(
    p =>
      Number(p.existencia_actual || 0) <=
      Number(p.existencia_minima || 0)
  );

  if ($("statProducts")) {
    $("statProducts").textContent = active.length;
  }

  if ($("statStock")) {
    $("statStock").textContent =
      new Intl.NumberFormat("es-MX", {
        maximumFractionDigits: 2
      }).format(
        active.reduce(
          (sum, p) =>
            sum + Number(p.existencia_actual || 0),
          0
        )
      );
  }

  if ($("statLow")) {
    $("statLow").textContent = low.length;
  }

  if ($("statMovements")) {
    $("statMovements").textContent = state.movements.length;
  }

  if ($("welcomeTitle")) {
    $("welcomeTitle").textContent =
      state.business?.nombre_comercial ||
      "Control de tu negocio";
  }

  if ($("lowStockList")) {
    $("lowStockList").innerHTML = low.length
      ? low.slice(0, 6).map(p => `
        <div class="simple-row">
          <div>
            <strong>${safe(p.nombre)}</strong>
            <small>${safe(p.sku || "Sin SKU")}</small>
          </div>
          <span class="pill warn">
            ${safe(p.existencia_actual)} /
            mín. ${safe(p.existencia_minima)}
          </span>
        </div>
      `).join("")
      : `
        <div class="empty-state">
          No hay productos por debajo del mínimo.
        </div>
      `;
  }

  if ($("recentMovements")) {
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
      : `
        <div class="empty-state">
          Aún no hay movimientos disponibles.
        </div>
      `;
  }
}

/* =========================================
   VISTA DE PRODUCTOS
========================================= */

function renderProducts() {
  const body = $("productsBody");
  if (!body) return;

  const term = $("productSearch")
    ? $("productSearch").value.trim().toLocaleLowerCase("es-MX")
    : "";

  const status = $("productStatus")
    ? $("productStatus").value
    : "all";

  const rows = state.products.filter(p => {
    if (status === "active" && p.estado !== "activo") {
      return false;
    }

    if (status === "low") {
      const current = Number(p.existencia_actual || 0);
      const minimum = Number(p.existencia_minima || 0);

      if (current > minimum) return false;
    }

    return [
      p.nombre,
      p.sku,
      p.codigo_barras,
      p.descripcion
    ].some(value =>
      String(value || "")
        .toLocaleLowerCase("es-MX")
        .includes(term)
    );
  });

  body.innerHTML = rows.length
    ? rows.map(p => {
        const category =
          state.categories.find(c => c.id === p.categoria_id);

        const low =
          Number(p.existencia_actual || 0) <=
          Number(p.existencia_minima || 0);

        return `
          <tr>
            <td>
              <strong>${safe(p.nombre)}</strong>
              <br>
              <span class="muted">
                ${safe(p.descripcion || "")}
              </span>
            </td>
            <td>${safe(p.sku || "—")}</td>
            <td>${safe(category?.nombre || "—")}</td>
            <td>${money(p.precio)}</td>
            <td>
              ${safe(p.existencia_actual ?? "—")}
              ${safe(p.unidad_medida || "")}
            </td>
            <td>
              <span class="pill ${
                p.estado !== "activo"
                  ? "bad"
                  : low
                    ? "warn"
                    : "good"
              }">
                ${
                  p.estado !== "activo"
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
                  state.permissions["inventario.editar"]
                    ? `
                      <button
                        class="small-action"
                        data-action="edit-product"
                        data-id="${safe(p.id)}"
                      >Editar</button>
                    `
                    : ""
                }
                ${
                  state.permissions["inventario.movimientos"]
                    ? `
                      <button
                        class="small-action"
                        data-action="move-product"
                        data-id="${safe(p.id)}"
                      >Mover</button>
                    `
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
          <div class="empty-state">
            No hay productos cargados o disponibles para esta cuenta.
          </div>
        </td>
      </tr>
    `;
}

/* =========================================
   CATEGORÍAS
========================================= */

function renderCategories() {
  const list = $("categoriesList");
  if (!list) return;

  list.innerHTML = state.categories.length
    ? state.categories.map(c => `
      <article class="category-card">
        <strong>${safe(c.nombre)}</strong>
        <p>${safe(c.descripcion || "Sin descripción")}</p>
        <span class="pill ${
          c.estado === "activo" ? "good" : "bad"
        }">
          ${c.estado === "activo" ? "Activa" : "Inactiva"}
        </span>
        ${
          state.permissions["inventario.editar"]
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
    : `
      <div class="empty-state">
        Todavía no hay categorías cargadas.
      </div>
    `;
}

/* =========================================
   MOVIMIENTOS
========================================= */

function renderMovements() {
  const body = $("movementsBody");
  if (!body) return;

  const term = $("movementSearch")
    ? $("movementSearch").value.trim().toLocaleLowerCase("es-MX")
    : "";

  const rows = state.movements.filter(m =>
    [
      m.producto?.nombre,
      m.referencia,
      m.motivo
    ].some(value =>
      String(value || "")
        .toLocaleLowerCase("es-MX")
        .includes(term)
    )
  );

  body.innerHTML = rows.length
    ? rows.map(m => `
      <tr>
        <td>${dateTime(m.creado_en)}</td>
        <td>
          <strong>${safe(m.producto?.nombre || "Producto")}</strong>
        </td>
        <td>
          <span class="pill ${
            m.tipo === "entrada"
              ? "good"
              : m.tipo === "salida"
                ? "warn"
                : ""
          }">
            ${safe(m.tipo)}
          </span>
        </td>
        <td>${safe(m.cantidad)}</td>
        <td>${safe(m.existencia_anterior ?? "—")}</td>
        <td>${safe(m.existencia_nueva ?? "—")}</td>
        <td>${safe(m.referencia || "—")}</td>
      </tr>
    `).join("")
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            No hay movimientos para mostrar.
          </div>
        </td>
      </tr>
    `;
}

/* =========================================
   ACTIVIDAD
========================================= */

function renderActivities() {
  const list = $("activityList");
  if (!list) return;

  list.innerHTML = state.activities.length
    ? state.activities.map(a => `
      <article class="activity-item">
        <span class="activity-mark"></span>
        <div>
          <strong>${safe(a.accion || "Actividad")}</strong>
          <p>${safe(a.descripcion || "Acción registrada")}</p>
          <small>${dateTime(a.creado_en)}</small>
        </div>
      </article>
    `).join("")
    : `
      <div class="empty-state">
        No hay actividad disponible.
      </div>
    `;
}

/* =========================================
   EMPLEADOS
========================================= */

function renderMembers() {
  const body = $("usersBody");
  if (!body) return;

  body.innerHTML = state.members.length
    ? state.members.map(m => `
      <tr>
        <td>
          <strong>${safe(m.nombre || m.usuario_id)}</strong>
        </td>
        <td>${safe(m.puesto || "—")}</td>
        <td>${safe(m.codigo_personal || "—")}</td>
        <td>
          <span class="pill ${
            m.estado_personal === "activo" ? "good" : "bad"
          }">
            ${safe(m.estado_personal || "—")}
          </span>
        </td>
        <td>${safe(m.estado_membresia || "—")}</td>
        <td>
          ${
            state.permissions["empleados.editar"]
              ? `
                <button
                  class="small-action"
                  data-action="toggle-member"
                  data-id="${safe(m.usuario_id)}"
                  data-state="${safe(m.estado_personal)}"
                >Cambiar estado</button>
              `
              : "Solo lectura"
          }
        </td>
      </tr>
    `).join("")
    : `
      <tr>
        <td colspan="6">
          <div class="empty-state">
            No hay empleados disponibles.
          </div>
        </td>
      </tr>
    `;
}

/* =========================================
   RENDER GENERAL
========================================= */

function renderAll() {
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
  businesses: ["PLATAFORMA", "Negocios"],
  "tenant-catalog": ["CATÁLOGOS", "Catálogo y promociones"]
};

function openView(name, options = {}) {
  if (!viewTitles[name]) return;

  const permissionByView = {
    products: ["inventario.ver", "inventario.editar", "inventario.movimientos"],
    categories: ["inventario.editar"],
    movements: ["inventario.ver", "inventario.movimientos"],
    activity: [],
    users: ["empleados.ver", "empleados.crear", "empleados.editar", "empleados.asignar_roles"],
    businesses: [],
    "tenant-catalog": ["catalogos.ver", "catalogos.editar", "promociones.ver", "promociones.gestionar"]
  };

  if (name === "activity") {
    notify("La auditoría general aún no tiene una consulta autorizada conectada.", true);
    return;
  }

  const required = permissionByView[name];

  if (
    required?.length &&
    !state.isPlatformAdmin &&
    !required.some(key => state.permissions[key] === true)
  ) {
    notify("No tienes permiso para abrir esta sección.", true);
    return;
  }

  if (!options.fromHistory) {
    const historyState = {
      ...(window.history.state || {}),
      bdApp: true,
      bdView: name
    };

    if (options.replaceHistory || !window.history.state?.bdApp) {
      window.history.replaceState(historyState, "", window.location.href);
    } else if (state.currentView !== name) {
      window.history.pushState(historyState, "", window.location.href);
    }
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

  if ($("pageEyebrow")) {
    $("pageEyebrow").textContent = viewTitles[name][0];
  }

  if ($("pageTitle")) {
    $("pageTitle").textContent = viewTitles[name][1];
  }

  const backButton = $("appBackBtn");
  if (backButton) backButton.hidden = name === "dashboard";

  closeSidebarMenu();

  if (name === "tenant-catalog") {
    tenantCatalogLoad().catch(error => {
      notify(error.message || "No fue posible cargar el catálogo.", true);
    });
  }
}

/* =========================================
   CAMPOS Y MODALES
========================================= */

function field(name, label, type = "text", value = "", options = {}) {
  const full = options.full ? " field-full" : "";
  const required = options.required ? "required" : "";
  const min = options.min !== undefined
    ? `min="${options.min}"`
    : "";

  const step = options.step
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
        <label for="f-${name}">${safe(label)}</label>
        <select id="f-${name}" name="${name}" ${required}>
          ${opts}
        </select>
      </div>
    `;
  }

  if (type === "textarea") {
    return `
      <div class="${full}">
        <label for="f-${name}">${safe(label)}</label>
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
        ${safe(label)}
      </label>
    `;
  }

  return `
    <div class="${full}">
      <label for="f-${name}">${safe(label)}</label>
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

function openModal(title, fieldsHTML, onSave, submitText = "Guardar") {
  const modal = $("modal");

  if (!modal) {
    notify("No se encontró el formulario de edición.", true);
    return;
  }

  $("modalTitle").textContent = title;
  $("modalFields").innerHTML = fieldsHTML;
  $("modalMessage").textContent = "";
  $("modalSubmit").textContent = submitText;

  modal.showModal();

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
      modal.close();

      await refreshAll();

      notify("Cambios guardados correctamente.");
    } catch (error) {
      showError("modalMessage", error);
    } finally {
      $("modalSubmit").disabled = false;
    }
  };
}

/* =========================================
   PRODUCTOS
========================================= */

async function saveProduct(values, productId = null) {
  const datos = {
    nombre: String(values.nombre || "").trim(),
    descripcion: String(values.descripcion || "").trim(),
    sku: String(values.sku || "").trim(),
    codigo_barras: String(values.codigo_barras || "").trim(),
    categoria_id: values.categoria_id || null,
    unidad_medida: String(values.unidad_medida || "pieza").trim(),
    precio: Number(values.precio || 0),
    precio_mayoreo: values.precio_mayoreo === "" ? null : Number(values.precio_mayoreo || 0),
    minimo_mayoreo: values.minimo_mayoreo === "" ? null : Number(values.minimo_mayoreo || 0)
  };

  const { data, error } = await bdSupabase.rpc("bd_guardar_producto", {
    p_negocio_id: requireBusiness(),
    p_producto_id: productId,
    p_datos: datos
  });

  if (error) throw error;
  if (!data) throw new Error("El servidor no confirmó el guardado del producto.");
}

function newProduct() {
  requirePermission("inventario.editar");

  const fields = [
    field("nombre", "Nombre del producto", "text", "", {
      required: true,
      full: true
    }),
    field("sku", "SKU", "text", ""),
    field("codigo_barras", "Código de barras", "text", ""),
    field("categoria_id", "Categoría", "select", "", {
      choices: [
        { value: "", label: "Sin categoría" },
        ...state.categories.map(c => ({
          value: c.id,
          label: c.nombre
        }))
      ]
    }),
    field("unidad_medida", "Unidad de medida", "text", "pieza"),
    field("precio", "Precio", "number", 0, {
      min: 0,
      step: "0.01"
    }),
    field("precio_mayoreo", "Precio mayoreo", "number", 0, {
      min: 0,
      step: "0.01"
    }),
    field("minimo_mayoreo", "Mínimo mayoreo", "number", 0, {
      min: 0
    }),
    field("descripcion", "Descripción", "textarea", "", {
      full: true
    })
  ].join("");

  openModal(
    "Nuevo producto",
    fields,
    async values => {
      await saveProduct(values, null);
    }
  );
}

function editProduct(product) {
  requirePermission("inventario.editar");

  if (!product) return;

  const fields = [
    field("nombre", "Nombre del producto", "text", product.nombre, {
      required: true,
      full: true
    }),
    field("sku", "SKU", "text", product.sku || ""),
    field("codigo_barras", "Código de barras", "text", product.codigo_barras || ""),
    field("categoria_id", "Categoría", "select", product.categoria_id || "", {
      choices: [
        { value: "", label: "Sin categoría" },
        ...state.categories.map(c => ({
          value: c.id,
          label: c.nombre
        }))
      ]
    }),
    field("unidad_medida", "Unidad de medida", "text", product.unidad_medida || "pieza"),
    field("precio", "Precio", "number", product.precio ?? 0, {
      min: 0,
      step: "0.01"
    }),
    field("precio_mayoreo", "Precio mayoreo", "number", product.precio_mayoreo ?? 0, {
      min: 0,
      step: "0.01"
    }),
    field("minimo_mayoreo", "Mínimo mayoreo", "number", product.minimo_mayoreo ?? 0, {
      min: 0
    }),
    field("descripcion", "Descripción", "textarea", product.descripcion || "", {
      full: true
    })
  ].join("");

  openModal(
    "Editar producto",
    fields,
    async values => {
      await saveProduct(values, product.id);
    }
  );
}

/* =========================================
   CATEGORÍAS
========================================= */

async function saveCategory(values, categoryId = null) {
  const datos = {
    nombre: String(values.nombre || "").trim(),
    descripcion: String(values.descripcion || "").trim(),
    orden: Number(values.orden || 0)
  };

  const { data, error } = await bdSupabase.rpc("bd_guardar_categoria", {
    p_negocio_id: requireBusiness(),
    p_categoria_id: categoryId,
    p_datos: datos
  });

  if (error) throw error;
  if (!data) throw new Error("El servidor no confirmó el guardado de la categoría.");
}

function newCategory(category = null) {
  requirePermission("inventario.editar");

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
    })
  ].join("");

  openModal(
    category ? "Editar categoría" : "Nueva categoría",
    fields,
    async values => {
      await saveCategory(values, category?.id || null);
    }
  );
}

/* =========================================
   MOVIMIENTOS
========================================= */

function newMovement(product = null) {
  requirePermission("inventario.movimientos");

  const products = state.products.map(p => ({
    value: p.id,
    label: p.nombre
  }));

  const fields = [
    field("producto_id", "Producto", "select", product?.id || "", {
      choices: products,
      required: true,
      full: true
    }),
    field("tipo", "Tipo de movimiento", "select", "entrada", {
      choices: [
        { value: "entrada", label: "Entrada" },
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
    field("motivo", "Motivo", "textarea", "", {
      full: true
    })
  ].join("");

  openModal(
    "Registrar movimiento",
    fields,
    async values => {
      const { data, error } = await bdSupabase.rpc(
        "bd_registrar_movimiento_inventario",
        {
          p_negocio_id: requireBusiness(),
          p_producto_id: values.producto_id,
          p_tipo: values.tipo,
          p_cantidad: Number(values.cantidad),
          p_motivo: String(values.motivo || "").trim() || null,
          p_referencia: String(values.referencia || "").trim() || null
        }
      );

      if (error) throw error;
      if (!data?.id) throw new Error("El servidor no confirmó el movimiento.");
    },
    "Registrar"
  );
}

/* =========================================
   EMPLEADOS
========================================= */

async function newUser() {
  requirePermission("empleados.crear");
  requirePermission("empleados.asignar_roles");

  const { data: roles, error: rolesError } = await bdSupabase.rpc(
    "bd_listar_roles_disponibles",
    { p_negocio_id: requireBusiness() }
  );
  if (rolesError) throw rolesError;
  if (!Array.isArray(roles) || !roles.length) {
    throw new Error("No hay roles que puedas asignar con tus permisos actuales.");
  }

  const fields = [
    field("usuario_id", "ID del usuario ya registrado", "text", "", {
      required: true,
      full: true
    }),
    field("codigo_personal", "Código de personal", "text", "", {
      required: true
    }),
    field("puesto", "Puesto", "text", ""),
    field("rol_id", "Rol del empleado", "select", "", {
      required: true,
      full: true,
      choices: roles.map(role => ({
        value: role.id,
        label: `${role.nombre} · ${role.permisos} permisos`
      }))
    })
  ].join("");

  openModal(
    "Vincular empleado",
    fields,
    async values => {
      const { data, error } = await bdSupabase.rpc(
        "bd_crear_empleado",
        {
          p_negocio_id: requireBusiness(),
          p_usuario_id: String(values.usuario_id || "").trim(),
          p_codigo_personal: String(values.codigo_personal || "").trim(),
          p_puesto: String(values.puesto || "").trim() || null,
          p_rol_id: String(values.rol_id || "").trim()
        }
      );

      if (error) throw error;
      if (data === false) throw new Error("El servidor no confirmó el alta del empleado.");
      await refreshAll();
    },
    "Vincular empleado"
  );
}

async function toggleMember(userId, currentState) {
  requirePermission("empleados.editar");

  const nextState = String(currentState || "").toLowerCase() === "activo"
    ? "inactivo"
    : "activo";

  const { error } = await bdSupabase.rpc(
    "bd_cambiar_estado_empleado",
    {
      p_negocio_id: requireBusiness(),
      p_usuario_id: userId,
      p_estado: nextState
    }
  );

  if (error) throw error;
  await refreshAll();
}

/* =========================================
   NEGOCIOS
========================================= */

function newBusiness() {
  notify("El alta de negocios se gestiona desde la administración central.", true);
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

  if ($("businessSelect")) {
    $("businessSelect").value = id;
  }

  await refreshAll();
  openView("dashboard", { replaceHistory: true });
}

/* =========================================
   INICIO DE SESIÓN
========================================= */

async function startApp() {
  state.user = await bdUsuarioActual();

  if (!state.user) return false;

  /* Identificación de cuenta maestra validada exclusivamente por RPC privada. */
  const { data: isMaster, error: masterError } = await bdSupabase.rpc("bd_admin_es_cuenta_maestra");
  if (masterError) throw masterError;
  if (isMaster === true) {
    state.isPlatformAdmin = true;
    await bdIniciarFlujoMaestro();
    return true;
  }

  state.isPlatformAdmin = false;

  if ($("userEmail")) {
    $("userEmail").textContent =
      state.user.email || state.user.id;
  }

  if ($("userInitials")) {
    $("userInitials").textContent =
      initials(state.user.email || state.user.id);
  }

  if ($("userRole")) {
    $("userRole").textContent =
      "Administración de negocio";
  }

  document.querySelectorAll(".platform-only").forEach(el => {
    el.hidden = true;
  });

  await loadBusinesses();

  if ($("portalView")) $("portalView").hidden = true;
  if ($("platformAdminView")) $("platformAdminView").hidden = true;
  if ($("platformCatalogsView")) $("platformCatalogsView").hidden = true;
  if ($("view-expedientes")) $("view-expedientes").hidden = true;
  if ($("loginView")) $("loginView").hidden = true;
  if ($("appView")) $("appView").hidden = false;

  if (!state.business) {
    openView("dashboard", { replaceHistory: true });
    state.products = [];
    state.categories = [];
    state.movements = [];
    state.activities = [];
    state.members = [];

    renderAll();

    if (state.businesses.length > 1) {
      notify("Selecciona un negocio en el selector superior para continuar.");
    } else {
      notify("La sesión está activa, pero no hay negocios asignados a esta cuenta.", true);
    }

    return true;
  }

  await refreshAll();
  openView("dashboard", { replaceHistory: true });

  return true;
}

/* =========================================
   ACCESO
========================================= */

$("loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  $("loginMessage").textContent = "";

  const button = event.currentTarget.querySelector(
    'button[type="submit"]'
  );

  button.disabled = true;

  try {
    await bdIniciarSesion(
      $("loginEmail").value.trim(),
      $("loginPassword").value
    );

    await startApp();
  } catch (error) {
    showError("loginMessage", error);
  } finally {
    button.disabled = false;
  }
});

/* =========================================
   MOSTRAR / OCULTAR CONTRASEÑA
========================================= */

$("togglePassword")?.addEventListener("click", () => {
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

$("logoutBtn")?.addEventListener("click", async () => {
  try {
    await bdCerrarSesion();
  } catch (error) {
    notify(error.message, true);
  }

  location.reload();
});

/* =========================================
   EVENTOS GENERALES
========================================= */

$("businessSelect")?.addEventListener("change", event => {
  selectBusiness(event.target.value)
    .catch(error => notify(error.message, true));
});

/* Menú lateral desplegable en computadora y celular. */
function closeSidebarMenu() {
  $("sidebar")?.classList.remove("open");
  $("sidebarBackdrop")?.classList.remove("visible");
  document.body.classList.remove("sidebar-menu-open");
  $("menuToggle")?.setAttribute("aria-expanded", "false");
}

function openSidebarMenu() {
  $("sidebar")?.classList.add("open");
  $("sidebarBackdrop")?.classList.add("visible");
  document.body.classList.add("sidebar-menu-open");
  $("menuToggle")?.setAttribute("aria-expanded", "true");
}

function installSidebarMenu() {
  const sidebar = $("sidebar");
  const toggle = $("menuToggle");
  if (!sidebar || !toggle) return;

  toggle.setAttribute("aria-controls", "sidebar");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-label", "Abrir menú");

  let backdrop = $("sidebarBackdrop");
  if (!backdrop) {
    backdrop = document.createElement("button");
    backdrop.type = "button";
    backdrop.id = "sidebarBackdrop";
    backdrop.className = "sidebar-backdrop";
    backdrop.setAttribute("aria-label", "Cerrar menú");
    sidebar.parentNode.insertBefore(backdrop, sidebar);
  }
  backdrop.addEventListener("click", closeSidebarMenu);

  if (!$("sidebarClose")) {
    const close = document.createElement("button");
    close.type = "button";
    close.id = "sidebarClose";
    close.className = "sidebar-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Cerrar menú");
    close.addEventListener("click", closeSidebarMenu);
    sidebar.appendChild(close);
  }

  if (!$("appBackBtn")) {
    const back = document.createElement("button");
    back.type = "button";
    back.id = "appBackBtn";
    back.className = "app-back-button";
    back.textContent = "← Regresar";
    back.hidden = true;
    back.addEventListener("click", () => {
      if (state.currentView !== "dashboard" && window.history.state?.bdApp) {
        window.history.back();
      } else {
        openView("dashboard");
      }
    });
    toggle.insertAdjacentElement("afterend", back);
  }

  toggle.addEventListener("click", () => {
    if (sidebar.classList.contains("open")) closeSidebarMenu();
    else openSidebarMenu();
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeSidebarMenu();
  });

  window.addEventListener("popstate", event => {
    if (!$("appView") || $("appView").hidden) return;
    const target = event.state?.bdApp && viewTitles[event.state.bdView]
      ? event.state.bdView
      : "dashboard";
    openView(target, { fromHistory: true });
  });

  closeSidebarMenu();
}

installSidebarMenu();

$("modalClose")?.addEventListener("click", () => {
  $("modal")?.close();
});

$("modalCancel")?.addEventListener("click", () => {
  $("modal")?.close();
});

$("productSearch")?.addEventListener("input", renderProducts);
$("productStatus")?.addEventListener("change", renderProducts);
$("movementSearch")?.addEventListener("input", renderMovements);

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
      newProduct();
    }

    if (action === "edit-product") {
      editProduct(
        state.products.find(p => p.id === id)
      );
    }

    if (action === "move-product") {
      newMovement(
        state.products.find(p => p.id === id)
      );
    }

    if (action === "new-category") {
      newCategory();
    }

    if (action === "edit-category") {
      newCategory(
        state.categories.find(c => c.id === id)
      );
    }

    if (action === "new-movement") {
      newMovement();
    }

    if (action === "new-user") {
      await newUser();
    }

    if (action === "new-business") {
      newBusiness();
    }

    if (action === "toggle-member") {
      await toggleMember(
        id,
        button.dataset.state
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
   PORTAL PRINCIPAL
========================================= */

let bdMasterVerified = false;
let bdMasterIdentityVerified = false;
let bdMasterDestination = "admin";
let bdMasterDestinationFromHistory = false;
let expedienteData = null;
let expedienteCurrentBusiness = null;

function hidePlatformAdminView() {
  const root = $("platformAdminView");
  if (root) root.hidden = true;
  const catalogRoot = $("platformCatalogsView");
  if (catalogRoot) catalogRoot.hidden = true;
}

function showMainPortal(options = {}) {
  bdMasterVerified = false;
  bdMasterIdentityVerified = false;
  bdMasterDestination = "admin";
  bdMasterDestinationFromHistory = false;
  if (!options.fromHistory) {
    const portalState = {
      ...(window.history.state || {}),
      bdPortal: true,
      bdModule: "portal"
    };

    if (options.replaceHistory || window.history.state?.bdModule === "admin") {
      window.history.replaceState(portalState, "", window.location.href);
    } else if (window.history.state?.bdPortal) {
      window.history.pushState(portalState, "", window.location.href);
    }
  }

  if ($("portalView")) $("portalView").hidden = false;
  if ($("loginView")) $("loginView").hidden = true;
  if ($("appView")) $("appView").hidden = true;
  if ($("view-expedientes")) $("view-expedientes").hidden = true;
  hidePlatformAdminView();
  if ($("bdMasterGate")) $("bdMasterGate").hidden = true;

  const returnButton = $("returnPortalBtn");
  if (returnButton) returnButton.hidden = true;
}

function showExpedientes(options = {}) {
  if (!bdMasterVerified && options.authorized !== true) {
    bdMasterDestination = "expedientes";
    bdMasterDestinationFromHistory = options.fromHistory === true;
    bdIniciarAccesoMaestro().catch(error => {
      notify(error.message || "No fue posible validar la cuenta maestra.", true);
    });
    return;
  }

  if (!options.fromHistory) {
    window.history.pushState({
      ...(window.history.state || {}),
      bdPortal: true,
      bdModule: "expedientes"
    }, "", window.location.href);
  }

  if ($("portalView")) $("portalView").hidden = true;
  if ($("loginView")) $("loginView").hidden = true;
  if ($("appView")) $("appView").hidden = true;
  if ($("view-expedientes")) $("view-expedientes").hidden = false;
  if ($("expedienteDetail")) $("expedienteDetail").hidden = true;
  if ($("expedientesBusinessList")) $("expedientesBusinessList").hidden = false;
  hidePlatformAdminView();
  loadExpedientes().catch(error => {
    const content = $("expedientesBusinessList");
    if (content) content.innerHTML = `<p class="empty-state">${safe(error.message || "No fue posible cargar los expedientes.")}</p>`;
  });
}

async function expedienteCall(section) {
  const { data, error } = await bdSupabase.rpc(
    "bd_admin_obtener_expediente",
    { p_seccion: section }
  );
  if (error) {
    if (error.code === "42501") {
      bdMasterVerified = false;
      bdMasterDestination = "expedientes";
      bdMasterDestinationFromHistory = window.history.state?.bdModule === "expedientes";
      bdIniciarAccesoMaestro().catch(authError => {
        notify(authError.message || "La verificación maestra venció.", true);
      });
    }
    throw error;
  }
  if (!data?.ok) throw new Error("El servidor no confirmó la consulta del expediente.");
  return data.datos || {};
}

function expedienteValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function expedienteInfoGrid(entries) {
  return `<div class="expediente-info-grid">${entries.map(([label, value]) => `
    <article class="expediente-info-item"><small>${safe(label)}</small><strong>${safe(expedienteValue(value))}</strong></article>
  `).join("")}</div>`;
}

function renderExpedientesList() {
  const list = $("expedientesBusinessList");
  if (!list) return;
  const businesses = expedienteData?.negocios || [];
  const term = ($("expedientesSearch")?.value || "").trim().toLocaleLowerCase("es-MX");
  const filtered = businesses.filter(b => [b.nombre_comercial, b.id, b.giro_comercial, b.responsable]
    .some(value => String(value || "").toLocaleLowerCase("es-MX").includes(term)));

  if ($("expedientesCount")) $("expedientesCount").textContent = businesses.length;
  if ($("expedientesPending")) {
    $("expedientesPending").textContent = businesses.filter(b =>
      !b.propietario_usuario_id || !(b.modulos || []).some(m => m.habilitado)
    ).length;
  }

  list.innerHTML = filtered.length ? filtered.map(b => `
    <button class="expediente-business-card" type="button" data-expediente-business="${safe(b.id)}">
      <strong>${safe(b.nombre_comercial || "Negocio sin nombre")}</strong>
      <p>${safe(b.giro_comercial || "Giro no especificado")} · ${safe(b.responsable || "Sin responsable")}</p>
      <p>Estado: ${safe(b.estado || "—")} · Espacio: ${safe(b.espacio_codigo || "Pendiente")}</p>
      <span class="muted">${(b.modulos || []).filter(m => m.habilitado).length} módulos habilitados · ${safe(b.membresias || 0)} membresías</span>
    </button>
  `).join("") : `<p class="empty-state">${businesses.length ? "No hay negocios que coincidan con la búsqueda." : "Todavía no hay negocios registrados. Cuando registres el primero desde Administración central, su expediente aparecerá aquí."}</p>`;
}

function showExpedienteBusiness(businessId) {
  const business = (expedienteData?.negocios || []).find(item => item.id === businessId);
  if (!business) return;
  expedienteCurrentBusiness = business;
  if ($("expedientesBusinessList")) $("expedientesBusinessList").hidden = true;
  if ($("expedienteDetail")) $("expedienteDetail").hidden = false;
  if ($("expedienteBusinessName")) $("expedienteBusinessName").textContent = business.nombre_comercial || "Ficha del negocio";
  if ($("expedienteBusinessMeta")) $("expedienteBusinessMeta").textContent = `${business.giro_comercial || "Giro no especificado"} · ${business.estado || "Estado sin definir"} · ID ${business.id}`;
  const firstTab = document.querySelector('[data-expediente-tab="datos"]');
  if (firstTab) firstTab.click();
  else loadExpedienteTab("datos");
}

function renderExpedienteSection(section, data) {
  const content = $("expedienteTabContent");
  if (!content) return;
  const businessId = expedienteCurrentBusiness?.id;

  if (section === "datos") {
    const b = (data.negocios || []).find(item => item.id === businessId) || expedienteCurrentBusiness;
    if (!b) { content.innerHTML = `<p class="empty-state">No se encontró el negocio seleccionado.</p>`; return; }
    content.innerHTML = expedienteInfoGrid([
      ["Nombre comercial", b.nombre_comercial], ["Razón social", b.razon_social],
      ["RFC", b.rfc], ["Giro", b.giro_comercial], ["Responsable", b.responsable],
      ["Correo de contacto", b.correo], ["Teléfono", b.telefono], ["Domicilio", b.domicilio],
      ["Repositorio GitHub", b.repositorio_url],
      ["Estado", b.estado], ["Espacio asignado", b.espacio_codigo],
      ["Estado del espacio", b.espacio_estado], ["ID del propietario", b.propietario_usuario_id],
      ["Membresías", b.membresias], ["Creado", dateTime(b.creado_en)],
      ["Actualizado", dateTime(b.actualizado_en)]
    ]) + `<h3>Módulos habilitados</h3><div class="expediente-chip-list">${(b.modulos || []).length ? b.modulos.map(m => `<span class="pill ${m.habilitado ? "good" : "warn"}">${safe(m.modulo)} · ${m.habilitado ? "Activo" : "Inactivo"}</span>`).join("") : `<p class="empty-state">No hay módulos asignados.</p>`}</div>`;
    return;
  }

  if (section === "documentos") {
    const docs = (data.documentos || []).filter(doc =>
      doc.negocio_id === businessId || doc.negocio_id === null
    );
    content.innerHTML = `
      <form id="expedienteDocumentUpload" class="expediente-document-form">
        <h3>Agregar documento</h3>
        <div class="pa-fields">
          <label class="pa-field">Título
            <input id="expedienteDocumentTitle" required maxlength="160" placeholder="Ej. Contrato de servicio">
          </label>
          <label class="pa-field">Categoría
            <select id="expedienteDocumentCategory">
              <option value="general">General</option>
              <option value="contrato">Contrato</option>
              <option value="identificacion">Identificación</option>
              <option value="fiscal">Fiscal</option>
              <option value="comprobante">Comprobante</option>
              <option value="tecnico">Técnico</option>
              <option value="otro">Otro</option>
            </select>
          </label>
          <label class="pa-field full">Descripción
            <input id="expedienteDocumentDescription" maxlength="500" placeholder="Descripción breve (opcional)">
          </label>
          <label class="pa-field full">Archivo (PDF, imagen, DOCX, XLSX, PPTX, TXT o CSV; máximo 20 MB)
            <input id="expedienteDocumentFile" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.txt,.csv">
          </label>
        </div>
        <div class="expediente-document-actions"><button class="btn btn-primary" type="submit">Guardar documento</button><span class="muted">Almacenamiento privado, visible solo con cuenta maestra y TOTP vigente.</span></div>
        <p id="expedienteDocumentMessage" role="status" class="form-message"></p>
      </form>
      <h3>Documentos del expediente</h3>
      <div class="expediente-document-list">${docs.length ? docs.map(doc => `
        <article class="expediente-document-card">
          <div><strong>${safe(doc.titulo)}</strong><p>${safe(doc.nombre_archivo)} · ${safe(doc.categoria)} · ${(Number(doc.tamano_bytes || 0) / 1024 / 1024).toFixed(2)} MB</p><small>${dateTime(doc.creado_en)}${doc.negocio_id === null ? " · Documento general de plataforma" : ""}</small></div>
          <button class="small-action" type="button" data-document-open="${safe(doc.id)}">Abrir</button>
        </article>
      `).join("") : `<p class="empty-state">No hay documentos guardados para este expediente.</p>`}</div>
    `;

    const form = $("expedienteDocumentUpload");
    if (form) form.addEventListener("submit", uploadExpedienteDocument);
    content.querySelectorAll("[data-document-open]").forEach(button => {
      button.addEventListener("click", () => openExpedienteDocument(button.dataset.documentOpen));
    });
    return;
  }

  if (section === "sql") {
    content.innerHTML = expedienteInfoGrid([
      ["Tablas públicas", data.tablas_publicas], ["Tablas Barrio Digital", data.tablas_bd],
      ["Funciones Barrio Digital", data.funciones_bd], ["Esquemas privados", (data.esquemas_privados || []).map(x => x.esquema).join(", ")]
    ]) + `<p class="pa-note">${safe(data.nota || "Se muestran únicamente metadatos seguros.")}</p>`;
    return;
  }

  if (section === "comprobaciones") {
    const rows = data.tablas || [];
    content.innerHTML = `<p>Políticas RLS encontradas: <strong>${safe(data.politicas_totales ?? 0)}</strong></p><div class="table-wrap"><table><thead><tr><th>Tabla</th><th>RLS</th><th>Forzado</th><th>Políticas</th></tr></thead><tbody>${rows.map(row => `<tr><td>${safe(row.tabla)}</td><td>${row.rls_habilitado ? "Habilitado" : "Deshabilitado"}</td><td>${row.rls_forzado ? "Sí" : "No"}</td><td>${safe(row.politicas)}</td></tr>`).join("")}</tbody></table></div>`;
    return;
  }

  if (section === "historial") {
    const rows = (data.altas || []).filter(row => row.negocio_id === businessId);
    content.innerHTML = rows.length ? `<div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Correo propietario</th><th>Instalación</th><th>Mensualidad</th><th>Pago instalación</th><th>Activado</th></tr></thead><tbody>${rows.map(row => `<tr><td>${dateTime(row.creado_en)}</td><td>${safe(row.correo_propietario)}</td><td>${money(row.cuota_instalacion)}</td><td>${money(row.cuota_mensual)}</td><td>${safe(row.estado_pago_instalacion)}</td><td>${row.negocio_activado_al_registrar ? "Sí" : "No"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty-state">No hay altas auditadas para este negocio.</p>`;
    return;
  }

  if (section === "continuidad") {
    const rows = (data.eventos || []).filter(row => row.negocio_id === businessId);
    content.innerHTML = rows.length ? rows.map(row => `<article class="activity-item"><strong>Evento de emergencia #${safe(row.evento_id)}</strong><p>${safe(row.motivo || "Sin motivo")}</p><small>${dateTime(row.creado_en)} · ${safe(row.nivel_autenticacion || "Nivel no registrado")}</small><p>${safe(JSON.stringify(row.detalles || {}))}</p></article>`).join("") : `<p class="empty-state">No hay eventos de recuperación o continuidad registrados para este negocio.</p>`;
    return;
  }

  if (section === "diagnostico") {
    content.innerHTML = expedienteInfoGrid([
      ["Negocios", data.negocios], ["Usuarios", data.usuarios], ["Membresías", data.membresias],
      ["Espacios", data.espacios], ["Tablas Barrio Digital", data.tablas_bd],
      ["Tablas sin RLS", data.tablas_bd_sin_rls], ["Altas auditadas", data.auditoria_altas],
      ["Eventos de emergencia", data.eventos_emergencia], ["Generado", dateTime(data.generado_en)]
    ]);
    return;
  }
}

async function uploadExpedienteDocument(event) {
  event.preventDefault();
  const message = $("expedienteDocumentMessage");
  const submit = event.currentTarget.querySelector('button[type="submit"]');
  const file = $("expedienteDocumentFile")?.files?.[0];
  const title = $("expedienteDocumentTitle")?.value.trim();
  const allowed = new Set([
    "application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain", "text/csv",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  ]);

  if (!file || !title) return;
  if (file.size <= 0 || file.size > 20 * 1024 * 1024) {
    if (message) message.textContent = "El archivo debe pesar entre 1 byte y 20 MB.";
    return;
  }
  if (!allowed.has(file.type)) {
    if (message) message.textContent = "El formato del archivo no está permitido.";
    return;
  }

  submit.disabled = true;
  if (message) message.textContent = "Subiendo archivo al almacenamiento privado…";
  let storagePath = null;
  try {
    const { data: userData, error: userError } = await bdSupabase.auth.getUser();
    if (userError) throw userError;
    if (!userData?.user) throw new Error("La sesión maestra ya no está disponible.");

    const safeName = file.name.normalize("NFKD").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "documento";
    const scope = expedienteCurrentBusiness?.id || "plataforma";
    storagePath = `${scope}/${crypto.randomUUID()}/${safeName}`;
    const { error: uploadError } = await bdSupabase.storage
      .from("bd-admin-documentos")
      .upload(storagePath, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;

    const { error: insertError } = await bdSupabase
      .from("bd_admin_documentos")
      .insert({
        negocio_id: expedienteCurrentBusiness?.id || null,
        titulo: title,
        categoria: $("expedienteDocumentCategory")?.value || "general",
        descripcion: $("expedienteDocumentDescription")?.value.trim() || null,
        storage_path: storagePath,
        nombre_archivo: file.name,
        mime_type: file.type,
        tamano_bytes: file.size,
        subido_por: userData.user.id
      });
    if (insertError) {
      await bdSupabase.storage.from("bd-admin-documentos").remove([storagePath]);
      storagePath = null;
      throw insertError;
    }

    notify("Documento guardado en el expediente.");
    await loadExpedienteTab("documentos");
  } catch (error) {
    if (message) message.textContent = error.message || "No fue posible guardar el documento.";
  } finally {
    if (submit) submit.disabled = false;
  }
}

async function openExpedienteDocument(documentId) {
  try {
    const { data, error } = await bdSupabase.rpc("bd_admin_obtener_expediente", { p_seccion: "documentos" });
    if (error) throw error;
    const item = (data?.datos?.documentos || []).find(row => row.id === documentId);
    if (!item) throw new Error("El documento ya no está disponible.");
    const { data: signed, error: signedError } = await bdSupabase.storage
      .from("bd-admin-documentos")
      .createSignedUrl(item.storage_path, 120);
    if (signedError) throw signedError;
    window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
  } catch (error) {
    notify(error.message || "No fue posible abrir el documento.", true);
  }
}

async function loadExpedienteTab(section) {
  const content = $("expedienteTabContent");
  if (content) content.innerHTML = `<p class="empty-state">Consultando información segura del servidor…</p>`;
  const rpcSection = section === "sql" ? "sql_configuraciones" : section;
  try {
    const data = await expedienteCall(rpcSection);
    renderExpedienteSection(section, data);
  } catch (error) {
    if (content) content.innerHTML = `<p class="empty-state">${safe(error.message || "No fue posible consultar esta sección.")}</p>`;
  }
}

async function loadExpedientes() {
  const list = $("expedientesBusinessList");
  if (list) list.innerHTML = `<p class="empty-state">Cargando negocios desde Supabase…</p>`;
  const data = await expedienteCall("resumen");
  expedienteData = data;
  renderExpedientesList();
}

function showProjectLogin() {
  if ($("portalView")) {
    $("portalView").hidden = true;
  }

  if ($("loginView")) {
    $("loginView").hidden = false;
  }

  if ($("appView")) {
    $("appView").hidden = true;
  }

  if ($("view-expedientes")) {
    $("view-expedientes").hidden = true;
  }

  hidePlatformAdminView();
  if ($("bdMasterGate")) $("bdMasterGate").hidden = true;

  if ($("loginMessage")) {
    $("loginMessage").textContent = "";
  }

  if ($("loginPassword")) {
    $("loginPassword").value = "";
  }

  const returnButton = $("returnPortalBtn");

  if (returnButton) {
    returnButton.hidden = false;
  }
}

function installExpedienteStyles() {
  if ($("expedienteRuntimeStyles")) return;
  const style = document.createElement("style");
  style.id = "expedienteRuntimeStyles";
  style.textContent = `
    .expediente-info-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
    .expediente-info-item { min-width:0; padding:13px; border:1px solid #315344; border-radius:10px; background:#20372f; overflow-wrap:anywhere; }
    .expediente-info-item small { display:block; margin-bottom:6px; color:#9cb8a8; }
    .expediente-info-item strong { color:#e5f4ec; font-size:14px; }
    .expediente-document-form { padding:16px; margin-bottom:20px; border:1px solid #315344; border-radius:12px; }
    .expediente-document-form .pa-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
    .expediente-document-form .pa-field { display:flex; flex-direction:column; gap:7px; color:#bcd2c5; font-size:13px; }
    .expediente-document-form .pa-field.full { grid-column:1/-1; }
    .expediente-document-form input,.expediente-document-form select { width:100%; min-height:42px; padding:9px 11px; border:1px solid #315344; border-radius:8px; background:#182a25; color:#e5f4ec; font:inherit; }
    .expediente-document-actions { display:flex; align-items:center; flex-wrap:wrap; gap:12px; margin-top:14px; }
    .expediente-document-list { display:grid; gap:10px; }
    .expediente-document-card { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:14px; border:1px solid #315344; border-radius:10px; }
    .expediente-document-card strong { color:#e5f4ec; }
    .expediente-document-card p,.expediente-document-card small { display:block; margin:5px 0 0; color:#9cb8a8; overflow-wrap:anywhere; }
    .expediente-chip-list { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
    .expediente-business-card { width:100%; text-align:left; cursor:pointer; font:inherit; }
    .expediente-business-card:hover { border-color:#7184d7; transform:translateY(-1px); }
    .expediente-business-card:focus-visible { outline:3px solid #9aacef; outline-offset:2px; }
    @media(max-width:700px) { .expediente-info-grid,.expediente-document-form .pa-fields { grid-template-columns:1fr; } }
  `;
  document.head.appendChild(style);
}

function installMainPortal() {
  const portal = $("portalView");
  installExpedienteStyles();

  if (!portal) {
    throw new Error(
      "No se encontró portalView en index.html."
    );
  }

  const menuToggle = $("portalMenuToggle");
  const menu = $("portalMenu");
  const menuBackdrop = $("portalMenuBackdrop");
  const menuClose = $("portalMenuClose");

  const closePortalMenu = () => {
    if (menu) menu.hidden = true;
    if (menuBackdrop) menuBackdrop.hidden = true;
    if (menuToggle) {
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Abrir menú principal");
    }
  };

  if (menuToggle && !menuToggle.dataset.bound) {
    menuToggle.dataset.bound = "true";
    menuToggle.addEventListener("click", () => {
      const opening = menu ? menu.hidden : false;
      if (menu) menu.hidden = !opening;
      if (menuBackdrop) menuBackdrop.hidden = !opening;
      menuToggle.setAttribute("aria-expanded", String(opening));
      menuToggle.setAttribute(
        "aria-label",
        opening ? "Cerrar menú principal" : "Abrir menú principal"
      );
    });
  }

  if (menuBackdrop && !menuBackdrop.dataset.bound) {
    menuBackdrop.dataset.bound = "true";
    menuBackdrop.addEventListener("click", closePortalMenu);
  }

  if (menuClose && !menuClose.dataset.bound) {
    menuClose.dataset.bound = "true";
    menuClose.addEventListener("click", closePortalMenu);
  }

  if (!portal.dataset.escapeBound) {
    portal.dataset.escapeBound = "true";
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") closePortalMenu();
    });
  }

  if (!portal.dataset.bound) {
    portal.dataset.bound = "true";

    portal.addEventListener("click", event => {
      const item = event.target.closest("[data-system]");
      if (!item) return;
      closePortalMenu();

      const system = String(
        item.dataset.system || ""
      ).toLowerCase();

      if (
        [
          "invent",
          "inventario",
          "inventory",
          "catalogos",
          "catálogos"
        ].includes(system)
      ) {
        showProjectLogin();
        return;
      }

      if (
        [
          "admin",
          "administracion",
          "administración"
        ].includes(system)
      ) {
        bdMasterDestination = "admin";
        bdIniciarAccesoMaestro().catch(error => {
          notify(error.message || "No fue posible validar la cuenta maestra.", true);
        });
        return;
      }

      if (system === "expedientes") {
        showExpedientes();
      }
    });
  }

  const returnButton = $("returnPortalBtn");

  if (returnButton && !returnButton.dataset.bound) {
    returnButton.dataset.bound = "true";

    returnButton.addEventListener("click", () => {
      showMainPortal();
    });
  }

  const expedienteReturn = $("expedientesReturnBtn");
  if (expedienteReturn && !expedienteReturn.dataset.bound) {
    expedienteReturn.dataset.bound = "true";
    expedienteReturn.addEventListener("click", () => {
      if (window.history.state?.bdPortal && window.history.state?.bdModule === "expedientes") {
        window.history.back();
      } else {
        showMainPortal();
      }
    });
  }

  const expedienteBack = $("expedienteBackBtn");
  if (expedienteBack && !expedienteBack.dataset.bound) {
    expedienteBack.dataset.bound = "true";
    expedienteBack.addEventListener("click", () => {
      if ($("expedienteDetail")) $("expedienteDetail").hidden = true;
      if ($("expedientesBusinessList")) $("expedientesBusinessList").hidden = false;
    });
  }

  document.querySelectorAll("[data-expediente-tab]").forEach(tab => {
    if (tab.dataset.bound) return;
    tab.dataset.bound = "true";
    tab.addEventListener("click", () => {
      document.querySelectorAll("[data-expediente-tab]").forEach(item => {
        const active = item === tab;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
      });
      loadExpedienteTab(tab.dataset.expedienteTab);
    });
  });

  const expedienteSearch = $("expedientesSearch");
  if (expedienteSearch && !expedienteSearch.dataset.bound) {
    expedienteSearch.dataset.bound = "true";
    expedienteSearch.addEventListener("input", renderExpedientesList);
  }

  const expedienteList = $("expedientesBusinessList");
  if (expedienteList && !expedienteList.dataset.bound) {
    expedienteList.dataset.bound = "true";
    expedienteList.addEventListener("click", event => {
      const card = event.target.closest("[data-expediente-business]");
      if (card) showExpedienteBusiness(card.dataset.expedienteBusiness);
    });
  }

  window.addEventListener("popstate", event => {
    if (!( $("view-expedientes") )) {
      if (event.state?.bdPortal && event.state?.bdModule === "admin") {
        showPlatformAdmin({ fromHistory: true });
      } else if (event.state?.bdPortal && event.state?.bdModule === "portal") {
        showMainPortal({ fromHistory: true });
      }
      return;
    }

    if (event.state?.bdPortal && event.state?.bdModule === "expedientes") {
      showExpedientes({ fromHistory: true });
    } else if (event.state?.bdPortal && event.state?.bdModule === "catalogos") {
      showPlatformCatalogs({ fromHistory: true });
    } else if (event.state?.bdPortal && event.state?.bdModule === "admin") {
      showPlatformAdmin({ fromHistory: true });
    } else if (event.state?.bdPortal && event.state?.bdModule === "portal") {
      showMainPortal({ fromHistory: true });
    }
  });

  window.history.replaceState({
    ...(window.history.state || {}),
    bdPortal: true,
    bdModule: "portal"
  }, "", window.location.href);

  showMainPortal({ fromHistory: true });
}

/* =========================================
   RESTAURACIÓN DE SESIÓN Y ACTIVACIÓN
========================================= */

async function restoreSession() {
  const { data, error } = await bdSupabase.auth.getSession();

  if (error) throw error;

  if (!data.session) return false;

  await startApp();
  return true;
}

/*
 * Los enlaces de invitación y recuperación regresan con una sesión
 * temporal en la URL. Esperamos a que Supabase termine de procesarla
 * antes de decidir si mostramos el formulario de contraseña.
 */
async function processAuthCallback(queryParams, hashParams) {
  const code = queryParams.get("code");
  if (code) {
    const { data, error } = await bdSupabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
    return data.session;
  }

  const tokenHash = queryParams.get("token_hash");
  const type = queryParams.get("type");
  if (tokenHash && ["invite", "recovery", "signup", "email"].includes(type)) {
    const { data, error } = await bdSupabase.auth.verifyOtp({
      token_hash: tokenHash,
      type
    });
    if (error) throw error;
    return data.session;
  }

  const accessToken = hashParams.get("access_token");
  const refreshToken = hashParams.get("refresh_token");
  if (accessToken && refreshToken) {
    const { data, error } = await bdSupabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken
    });
    if (error) throw error;
    return data.session;
  }

  return null;
}

async function waitForAuthCallbackSession(timeoutMs = 20000) {
  let subscription;
  let timer;

  const sessionPromise = new Promise(resolve => {
    const finish = session => {
      if (session) resolve(session);
    };

    const result = bdSupabase.auth.onAuthStateChange((event, session) => {
      if (
        session &&
        ["INITIAL_SESSION", "SIGNED_IN", "PASSWORD_RECOVERY", "TOKEN_REFRESHED"].includes(event)
      ) {
        finish(session);
      }
    });

    subscription = result.data.subscription;
    timer = window.setTimeout(() => resolve(null), timeoutMs);
  });

  try {
    const { data, error } = await bdSupabase.auth.getSession();
    if (error) throw error;
    if (data.session) return data.session;

    return await sessionPromise;
  } finally {
    window.clearTimeout(timer);
    subscription?.unsubscribe();
  }
}

/* =========================================
   INICIALIZACIÓN
========================================= */

(async function init() {
  try {
    const queryParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(
      window.location.hash.replace(/^#/, "")
    );

    const callbackType =
      queryParams.get("type") ||
      hashParams.get("type") ||
      "";

    const hasAuthCallback =
      queryParams.has("code") ||
      queryParams.has("token_hash") ||
      hashParams.has("access_token") ||
      hashParams.has("refresh_token") ||
      hashParams.has("error") ||
      hashParams.has("error_description") ||
      queryParams.has("error_code") ||
      hashParams.has("error_code");

    const accountSetup =
      queryParams.get("bd-recovery") === "1" ||
      ["invite", "recovery", "signup"].includes(callbackType) ||
      hasAuthCallback;

    const callbackErrorCode =
      queryParams.get("error_code") ||
      hashParams.get("error_code") ||
      "";

    const callbackError =
      callbackErrorCode === "otp_expired"
        ? "El enlace venció o ya fue utilizado"
        : queryParams.get("error_description") ||
          hashParams.get("error_description") ||
          queryParams.get("error") ||
          hashParams.get("error");

    if (accountSetup) {
      if ($("portalView")) $("portalView").hidden = true;
      if ($("appView")) $("appView").hidden = true;
      if ($("platformAdminView")) $("platformAdminView").hidden = true;
      if ($("platformCatalogsView")) $("platformCatalogsView").hidden = true;
      if ($("view-expedientes")) $("view-expedientes").hidden = true;
      if ($("loginView")) $("loginView").hidden = false;

      let session = null;

      if (!callbackError) {
        try {
          session = await processAuthCallback(queryParams, hashParams);
        } catch (callbackSessionError) {
          console.error("No se pudo procesar el enlace de acceso:", callbackSessionError);
        }
      }

      // No aceptamos una sesión guardada previamente como prueba de un enlace.
      // La sesión debe proceder del código/token del correo que se está procesando.

      if (session && !callbackError) {
        showRecoveryUpdate();
        $("recoveryUpdateMessage").textContent =
          "Correo validado. Crea o restablece tu contraseña para terminar.";
      } else {
        returnToLogin();
        $("loginMessage").textContent = callbackError
          ? `El enlace de acceso no es válido: ${callbackError}. Solicita un correo nuevo y abre únicamente el más reciente.`
          : "No se pudo validar el enlace de acceso. Solicita un correo nuevo y abre únicamente el más reciente, una sola vez.";
      }

      return;
    }

    installMainPortal();
    await restoreSession();

  } catch (error) {
    console.error("Inicialización:", error);

    if ($("loginView")) $("loginView").hidden = false;
    if ($("appView")) $("appView").hidden = true;
    if ($("portalView")) $("portalView").hidden = true;

    showError("loginMessage", error);
  }
})();

/* Se eliminó el bloque suelto que intentaba leer `system` fuera del evento
   del portal y ejecutaba un return fuera de una función. */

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

/* =========================================
   ADMINISTRACIÓN CENTRAL DE BARRIO DIGITAL
   Alta real protegida por cuenta maestra + TOTP
========================================= */

/* =========================================
   ACCESO MAESTRO + TOTP + RECUPERACIÓN
========================================= */

let bdMasterFactorId = null;

function bdMasterRoot() {
  let root = $("bdMasterGate");
  if (!root) {
    root = document.createElement("main");
    root.id = "bdMasterGate";
    root.style.cssText = "min-height:100vh;padding:28px;background:#f4f6fa;color:#202b3c;font-family:inherit";
    document.body.appendChild(root);
  }
  ["portalView", "loginView", "appView", "platformAdminView", "platformCatalogsView", "view-expedientes"].forEach(id => { if ($(id)) $(id).hidden = true; });
  root.hidden = false;
  return root;
}

async function bdIniciarAccesoMaestro() {
  bdMasterVerified = false;
  const { data: sessionData, error } = await bdSupabase.auth.getSession();
  if (error) throw error;
  if (!sessionData.session) {
    showProjectLogin();
    if ($("loginMessage")) $("loginMessage").textContent = "Inicia sesión con la cuenta maestra para continuar.";
    return;
  }
  const { data: isMaster, error: masterError } = await bdSupabase.rpc("bd_admin_es_cuenta_maestra");
  if (masterError) throw masterError;
  if (isMaster !== true) {
    notify("Esta sección requiere la cuenta maestra autorizada.", true);
    showMainPortal();
    return;
  }

  bdMasterIdentityVerified = true;

  if (bdMasterDestination === "admin") {
    const gate = $("bdMasterGate");
    if (gate) gate.hidden = true;
    showPlatformAdmin();
    return;
  }

  await bdIniciarFlujoMaestro();
}

async function bdIniciarFlujoMaestro() {
  const root = bdMasterRoot();
  root.innerHTML = `<section style="max-width:760px;margin:5vh auto;background:white;padding:28px;border-radius:18px;box-shadow:0 8px 32px #15223818"><h1>Seguridad de administración central</h1><p>Verificación de identidad con autenticación de dos factores (TOTP).</p><div id="bdMasterMessage" role="status">Comprobando autenticación…</div><div id="bdMasterContent"></div><button id="bdMasterLogout" type="button" style="margin-top:20px">Cerrar sesión</button></section>`;
  $("bdMasterLogout").addEventListener("click", async () => { await bdCerrarSesion(); location.reload(); });
  try {
    const { data: factors, error } = await bdSupabase.auth.mfa.listFactors();
    if (error) throw error;
    const verified = (factors?.totp || []).find(f => f.status === "verified");
    if (verified) {
      bdMasterFactorId = verified.id;
      await bdMasterChallenge();
    } else {
      await bdMasterEnroll();
    }
  } catch (error) {
    $("bdMasterMessage").textContent = error.message || String(error);
  }
}

async function bdMasterEnroll() {
  const { data, error } = await bdSupabase.auth.mfa.enroll({ factorType: "totp", issuer: "Barrio Digital", friendlyName: "Administración central" });
  if (error) throw error;
  bdMasterFactorId = data.id;
  const content = $("bdMasterContent");
  content.innerHTML = `<h2>Activar verificación TOTP</h2><p>Escanea el código QR con tu aplicación de autenticación. Si no puedes escanearlo, usa la clave manual.</p><div id="bdMasterQr" style="overflow-wrap:anywhere"></div><p><strong>Clave manual:</strong> <code id="bdMasterSecret"></code></p><form id="bdMasterTotpForm"><label for="bdMasterCode">Código de 6 dígitos</label><input id="bdMasterCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required style="display:block;padding:12px;margin:8px 0 16px;width:100%;max-width:260px"><button type="submit">Verificar y activar</button></form>`;
  $("bdMasterQr").innerHTML = `<img alt="Código QR TOTP" style="width:220px;height:220px" src="${data.totp.qr_code}">`;
  $("bdMasterSecret").textContent = data.totp.secret;
  $("bdMasterTotpForm").addEventListener("submit", async event => {
    event.preventDefault();
    const code = $("bdMasterCode").value.trim();
    try {
      const { data: challenge, error: challengeError } = await bdSupabase.auth.mfa.challenge({ factorId: bdMasterFactorId });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await bdSupabase.auth.mfa.verify({ factorId: bdMasterFactorId, challengeId: challenge.id, code });
      if (verifyError) throw verifyError;
      bdMasterVerified = true;
      await bdMasterShowConsole();
    } catch (error) { $("bdMasterMessage").textContent = error.message || String(error); }
  });
}

async function bdMasterChallenge() {
  const content = $("bdMasterContent");
  content.innerHTML = `<h2>Verificación de dos factores</h2><p>Introduce el código vigente de tu aplicación de autenticación.</p><form id="bdMasterTotpForm"><label for="bdMasterCode">Código de 6 dígitos</label><input id="bdMasterCode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required style="display:block;padding:12px;margin:8px 0 16px;width:100%;max-width:260px"><button type="submit">Verificar acceso</button></form>`;
  $("bdMasterTotpForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const { data: challenge, error } = await bdSupabase.auth.mfa.challenge({ factorId: bdMasterFactorId });
      if (error) throw error;
      const { error: verifyError } = await bdSupabase.auth.mfa.verify({ factorId: bdMasterFactorId, challengeId: challenge.id, code: $("bdMasterCode").value.trim() });
      if (verifyError) throw verifyError;
      bdMasterVerified = true;
      await bdMasterShowConsole();
    } catch (error) { $("bdMasterMessage").textContent = error.message || String(error); }
  });
}

async function bdMasterShowConsole() {
  const { data: aal, error: aalError } =
    await bdSupabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (aalError) throw aalError;

  if (aal.currentLevel !== "aal2") {
    bdMasterVerified = false;
    throw new Error("La sesión aún no alcanza el nivel de seguridad AAL2.");
  }

  bdMasterVerified = true;

  const gate = $("bdMasterGate");
  if (gate) gate.hidden = true;

  if (bdMasterDestination === "expedientes") {
    const fromHistory = bdMasterDestinationFromHistory;
    bdMasterDestination = "admin";
    bdMasterDestinationFromHistory = false;
    showExpedientes({ fromHistory, authorized: true });
    return;
  }

  if (bdMasterDestination === "catalogos") {
    const fromHistory = bdMasterDestinationFromHistory;
    bdMasterDestination = "admin";
    bdMasterDestinationFromHistory = false;
    showPlatformCatalogs({ fromHistory });
    return;
  }

  bdMasterDestination = "admin";
  showPlatformAdmin();
}

async function bdMasterShowEmergencyConsole() {
  const { data: masterAllowed, error: masterError } =
    await bdSupabase.rpc("bd_es_admin_maestro_seguro");

  if (masterError) throw masterError;

  if (masterAllowed !== true) {
    throw new Error(
      "La verificación TOTP ya no está vigente. Vuelve a validar tu cuenta maestra."
    );
  }

  const root = bdMasterRoot();
  $("bdMasterMessage").textContent = "Autenticación TOTP verificada.";
  $("bdMasterContent").innerHTML = `<h2>Recuperación de control de negocio</h2><p>Esta consola está reservada para incidentes. Suspende únicamente la membresía comprometida dentro del negocio indicado, restaura al propietario correcto y registra el evento.</p><form id="bdMasterRecoveryForm"><label>ID del negocio</label><input name="negocio" required placeholder="UUID del negocio" style="display:block;width:100%;padding:10px;margin:6px 0 12px"><label>UUID del propietario correcto</label><input name="propietario" required placeholder="UUID del propietario" style="display:block;width:100%;padding:10px;margin:6px 0 12px"><label>UUID del usuario a retirar</label><input name="retirar" required placeholder="UUID del administrador comprometido" style="display:block;width:100%;padding:10px;margin:6px 0 12px"><label>Motivo documentado</label><textarea name="motivo" required minlength="20" rows="4" style="display:block;width:100%;padding:10px;margin:6px 0 12px" placeholder="Describe el incidente y la razón de la recuperación"></textarea><label><input type="checkbox" name="confirmar" required> Confirmo que los identificadores y la intervención son correctos.</label><button type="submit" style="display:block;margin-top:16px">Ejecutar recuperación</button></form><p id="bdMasterRecoveryMessage" role="status"></p><hr><h2>Historial de emergencias</h2><button type="button" id="bdMasterHistoryBtn">Consultar historial</button><pre id="bdMasterHistory" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre><div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:20px"><button type="button" id="bdMasterAdminReturn">Regresar a administración central</button><button type="button" id="bdMasterExit">Regresar al portal</button></div>`;

  $("bdMasterRecoveryForm").addEventListener("submit", async event => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    if (!confirm("¿Confirmas ejecutar la recuperación de control para este negocio?")) return;
    const out = $("bdMasterRecoveryMessage");
    out.textContent = "Procesando…";
    try {
      const { data, error } = await bdSupabase.rpc(
        "bd_admin_recuperar_control_negocio",
        {
          p_negocio_id: f.get("negocio").trim(),
          p_propietario_correcto_id: f.get("propietario").trim(),
          p_usuario_retirar_id: f.get("retirar").trim(),
          p_motivo: f.get("motivo").trim()
        }
      );
      if (error) throw error;
      out.textContent = "Recuperación ejecutada y registrada.";
    } catch (error) {
      out.textContent = error.message || String(error);
    }
  });

  $("bdMasterHistoryBtn").addEventListener("click", async () => {
    try {
      const { data, error } = await bdSupabase.rpc(
        "bd_admin_listar_historial_emergencias",
        { p_negocio_id: null, p_limite: 50 }
      );
      if (error) throw error;
      $("bdMasterHistory").textContent = JSON.stringify(data || [], null, 2);
    } catch (error) {
      $("bdMasterHistory").textContent = error.message || String(error);
    }
  });

  $("bdMasterAdminReturn").addEventListener("click", () => {
    const gate = $("bdMasterGate");
    if (gate) gate.hidden = true;
    showPlatformAdmin({ fromHistory: true });
  });

  $("bdMasterExit").addEventListener("click", () => {
    showMainPortal({ replaceHistory: true });
  });
}

/* =========================================
   ADMINISTRACIÓN CENTRAL DE CATÁLOGOS
========================================= */

let platformCatalogRows = [];
let platformCatalogSelectedId = null;
let platformCatalogDetail = null;

async function platformCatalogRpc(functionName, args = {}) {
  const { data, error } = await bdSupabase.rpc(functionName, args);

  if (error) {
    if (error.code === "42501") {
      bdMasterVerified = false;
      bdMasterDestination = "catalogos";
      bdMasterDestinationFromHistory = window.history.state?.bdModule === "catalogos";
      bdIniciarAccesoMaestro().catch(authError => {
        notify(authError.message || "La verificación maestra venció.", true);
      });
    }
    throw error;
  }

  return data;
}

function platformCatalogSlugify(value) {
  return String(value || "catalogo")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "catalogo";
}

function platformCatalogCurrency(value, currency = "MXN") {
  try {
    return new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency: currency || "MXN"
    }).format(Number(value || 0));
  } catch (_) {
    return `${Number(value || 0).toFixed(2)} ${safe(currency || "MXN")}`;
  }
}

function platformCatalogNotice(message, isError = false) {
  const node = $("pcNotice");
  if (!node) {
    notify(message, isError);
    return;
  }
  node.textContent = message;
  node.hidden = false;
  node.classList.toggle("pc-notice-error", isError);
}

function installPlatformCatalogStyles() {
  if ($("platformCatalogAdminStyles")) return;

  const style = document.createElement("style");
  style.id = "platformCatalogAdminStyles";
  style.textContent = `
    #platformCatalogsView { min-height:100vh; padding:28px; background:#f4f6fa; color:#202b3c; font-family:inherit; }
    .pc-shell { max-width:1240px; margin:0 auto; }
    .pc-header { display:flex; justify-content:space-between; align-items:flex-start; gap:18px; margin-bottom:24px; }
    .pc-header h1 { margin:0; font-size:27px; }
    .pc-header p { margin:7px 0 0; color:#68758a; line-height:1.5; }
    .pc-header-actions { display:flex; align-items:center; flex-wrap:wrap; gap:9px; }
    .pc-button { min-height:40px; padding:9px 14px; border:1px solid #d8deea; border-radius:9px; background:#fff; color:#34445d; font:inherit; font-weight:650; cursor:pointer; }
    .pc-button.primary { border-color:#4059c7; background:#4059c7; color:#fff; }
    .pc-button.danger { border-color:#efd3d3; color:#a13e3e; background:#fff; }
    .pc-button:disabled { opacity:.45; cursor:not-allowed; }
    .pc-stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px; margin-bottom:20px; }
    .pc-stat { padding:16px; border:1px solid #e0e5ee; border-radius:12px; background:#fff; }
    .pc-stat span { display:block; color:#68758a; font-size:12px; }
    .pc-stat strong { display:block; margin-top:7px; font-size:24px; }
    .pc-panel { padding:20px; border:1px solid #e0e5ee; border-radius:14px; background:#fff; box-shadow:0 5px 22px rgba(30,45,75,.04); }
    .pc-toolbar { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-bottom:15px; }
    .pc-search { width:min(100%,420px); min-height:42px; padding:10px 12px; border:1px solid #d6ddea; border-radius:9px; font:inherit; }
    .pc-list { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
    .pc-business { min-width:0; padding:17px; border:1px solid #e2e7ef; border-radius:12px; background:#fff; }
    .pc-business-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
    .pc-business h3 { margin:0; font-size:17px; overflow-wrap:anywhere; }
    .pc-business p { margin:6px 0; color:#68758a; font-size:13px; }
    .pc-business-meta { display:flex; flex-wrap:wrap; gap:8px; margin:12px 0; }
    .pc-pill { display:inline-flex; align-items:center; padding:5px 9px; border-radius:99px; background:#eef1f6; color:#526077; font-size:11px; font-weight:700; }
    .pc-pill.good { background:#e5f5ec; color:#287349; }
    .pc-pill.warn { background:#fff3d8; color:#8a641b; }
    .pc-pill.bad { background:#fae9e9; color:#a13e3e; }
    .pc-business-foot { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:14px; padding-top:13px; border-top:1px solid #edf0f4; }
    .pc-business-foot small { color:#68758a; }
    .pc-backline { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:18px; }
    .pc-detail-title { margin:0; font-size:22px; }
    .pc-detail-subtitle { margin:6px 0 18px; color:#68758a; overflow-wrap:anywhere; }
    .pc-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
    .pc-field { display:flex; flex-direction:column; gap:6px; min-width:0; color:#34445d; font-size:13px; font-weight:650; }
    .pc-field.full { grid-column:1/-1; }
    .pc-field input,.pc-field select,.pc-field textarea { width:100%; min-height:41px; padding:9px 11px; border:1px solid #d6ddea; border-radius:8px; color:#202b3c; background:#fff; font:inherit; font-weight:400; }
    .pc-field textarea { min-height:76px; resize:vertical; }
    .pc-check { display:flex; align-items:center; gap:9px; color:#34445d; font-size:13px; }
    .pc-section-head { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:25px 0 12px; }
    .pc-section-head h3 { margin:0; font-size:17px; }
    .pc-table-wrap { overflow:auto; border:1px solid #e7ebf1; border-radius:10px; }
    .pc-table { width:100%; min-width:760px; border-collapse:collapse; font-size:13px; }
    .pc-table th,.pc-table td { padding:11px 12px; border-bottom:1px solid #edf0f4; text-align:left; vertical-align:middle; }
    .pc-table th { background:#f7f8fb; color:#68758a; font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
    .pc-table tr:last-child td { border-bottom:0; }
    .pc-row-actions { display:flex; flex-wrap:wrap; gap:6px; }
    .pc-row-actions .pc-button { min-height:32px; padding:6px 9px; font-size:11px; }
    .pc-form { margin-top:14px; padding:17px; border:1px solid #dce3ee; border-radius:11px; background:#f9fafc; }
    .pc-form[hidden] { display:none; }
    .pc-form h4 { margin:0 0 14px; font-size:15px; }
    .pc-form-actions { display:flex; align-items:center; gap:9px; margin-top:14px; }
    .pc-notice { margin:12px 0; padding:10px 12px; border-radius:8px; background:#eef5ff; color:#344e87; font-size:13px; }
    .pc-notice[hidden] { display:none; }
    .pc-notice.pc-notice-error { background:#fff0f0; color:#a13e3e; }
    .pc-empty { padding:24px; text-align:center; color:#68758a; border:1px dashed #d8deea; border-radius:10px; }
    @media(max-width:820px) { .pc-stats { grid-template-columns:repeat(2,minmax(0,1fr)); } .pc-list { grid-template-columns:1fr; } }
    @media(max-width:600px) { #platformCatalogsView { padding:16px; } .pc-header { flex-direction:column; } .pc-header-actions { width:100%; } .pc-grid { grid-template-columns:1fr; } .pc-field.full { grid-column:auto; } .pc-backline { align-items:flex-start; flex-direction:column; } }
  `;
  document.head.appendChild(style);
}

function platformCatalogRoot() {
  let root = $("platformCatalogsView");
  if (root) return root;

  root = document.createElement("main");
  root.id = "platformCatalogsView";
  document.body.appendChild(root);

  root.addEventListener("click", event => {
    const button = event.target.closest("[data-pc-action]");
    if (!button) return;
    platformCatalogHandleAction(button.dataset.pcAction, button.dataset.id || "")
      .catch(error => platformCatalogNotice(error.message || "No se pudo completar la acción.", true));
  });

  root.addEventListener("submit", event => {
    const form = event.target.closest("form[data-pc-form]");
    if (!form) return;
    event.preventDefault();
    platformCatalogHandleSubmit(form)
      .catch(error => platformCatalogNotice(error.message || "No se pudieron guardar los cambios.", true));
  });

  return root;
}

async function platformCatalogLoadList() {
  const data = await platformCatalogRpc("bd_admin_catalogos_listar");
  if (!data?.ok) throw new Error("El servidor no confirmó la lista de catálogos.");
  platformCatalogRows = Array.isArray(data.negocios) ? data.negocios : [];
  platformCatalogSelectedId = null;
  platformCatalogDetail = null;
  renderPlatformCatalogManager();
}

async function platformCatalogLoadDetail(businessId) {
  const data = await platformCatalogRpc("bd_admin_catalogo_detalle", {
    p_negocio_id: businessId
  });
  if (!data?.ok) throw new Error("El servidor no confirmó el detalle del catálogo.");
  platformCatalogSelectedId = businessId;
  platformCatalogDetail = data;
  renderPlatformCatalogManager();
}

function renderPlatformCatalogListCards(term = "") {
  const list = $("pcBusinessList");
  if (!list) return;

  const normalized = term.trim().toLocaleLowerCase("es-MX");
  const rows = platformCatalogRows.filter(row => [
    row.nombre_comercial,
    row.giro_comercial,
    row.negocio_id,
    row.catalogo?.slug
  ].some(value => String(value || "").toLocaleLowerCase("es-MX").includes(normalized)));

  list.innerHTML = rows.length ? rows.map(row => {
    const catalog = row.catalogo;
    const enabled = row.modulo_habilitado === true;
    const status = catalog?.estado || (enabled ? "Sin configurar" : "Módulo desactivado");
    const statusClass = status === "publicado" ? "good" : status === "suspendido" ? "bad" : "warn";
    return `
      <article class="pc-business">
        <div class="pc-business-head">
          <div><h3>${safe(row.nombre_comercial || "Negocio sin nombre")}</h3><p>${safe(row.giro_comercial || "Giro no especificado")}</p></div>
          <span class="pc-pill ${statusClass}">${safe(status)}</span>
        </div>
        <div class="pc-business-meta">
          <span class="pc-pill ${enabled ? "good" : "bad"}">${enabled ? "Catálogos habilitado" : "Catálogos desactivado"}</span>
          <span class="pc-pill">${safe(row.productos_publicados || 0)} publicados / ${safe(row.productos_total || 0)} productos</span>
          <span class="pc-pill">${safe(row.categorias_total || 0)} categorías</span>
        </div>
        <div class="pc-business-foot">
          <small>Negocio: ${safe(row.estado_negocio || "—")}</small>
          <div class="pc-row-actions">
            <button class="pc-button" type="button" data-pc-action="resend-confirmation" data-id="${safe(row.negocio_id)}">Reenviar acceso</button>
            <button class="pc-button ${enabled ? "primary" : ""}" type="button" data-pc-action="open" data-id="${safe(row.negocio_id)}" ${enabled ? "" : "disabled"}>Administrar catálogo</button>
          </div>
        </div>
      </article>
    `;
  }).join("") : `<div class="pc-empty">${platformCatalogRows.length ? "No hay negocios que coincidan con la búsqueda." : "Todavía no hay negocios registrados. Cuando registres un negocio con el módulo Catálogos, aparecerá aquí."}</div>`;
}

function renderPlatformCatalogList() {
  const total = platformCatalogRows.length;
  const enabled = platformCatalogRows.filter(row => row.modulo_habilitado).length;
  const published = platformCatalogRows.filter(row => row.catalogo?.estado === "publicado").length;
  const productCount = platformCatalogRows.reduce((sum, row) => sum + Number(row.productos_publicados || 0), 0);

  const root = $("platformCatalogsView");
  root.innerHTML = `
    <div class="pc-shell">
      <header class="pc-header">
        <div><p class="eyebrow">BARRIO DIGITAL / GESTIÓN CENTRAL</p><h1>Administrar catálogos</h1><p>Configura los catálogos comerciales y revisa sus productos, categorías y publicación por negocio.</p></div>
        <div class="pc-header-actions"><button class="pc-button" type="button" data-pc-action="refresh">Actualizar</button><button class="pc-button" type="button" data-pc-action="back-admin">Volver a Administración central</button></div>
      </header>
      <section class="pc-stats">
        <article class="pc-stat"><span>Negocios registrados</span><strong>${total}</strong></article>
        <article class="pc-stat"><span>Módulo Catálogos habilitado</span><strong>${enabled}</strong></article>
        <article class="pc-stat"><span>Catálogos publicados</span><strong>${published}</strong></article>
        <article class="pc-stat"><span>Productos publicados</span><strong>${productCount}</strong></article>
      </section>
      <section class="pc-panel">
        <div class="pc-toolbar"><div><h2 style="margin:0">Negocios y catálogos</h2><p style="margin:5px 0 0;color:#68758a">Solo se abre la administración del catálogo cuando el módulo está habilitado.</p></div><input id="pcSearch" class="pc-search" type="search" placeholder="Buscar negocio, giro o enlace"></div>
        <div id="pcBusinessList" class="pc-list"></div>
        <div id="pcNotice" class="pc-notice" hidden></div>
      </section>
    </div>
  `;

  renderPlatformCatalogListCards();
  const search = $("pcSearch");
  if (search) search.addEventListener("input", () => renderPlatformCatalogListCards(search.value));
}

function renderPlatformCatalogDetail() {
  const root = $("platformCatalogsView");
  const detail = platformCatalogDetail;
  const business = detail?.negocio;
  if (!business) {
    renderPlatformCatalogList();
    return;
  }

  const catalog = detail.catalogo || {
    nombre: business.nombre_comercial || "",
    slug: `${platformCatalogSlugify(business.nombre_comercial)}-${String(business.id).slice(0, 6)}`,
    descripcion: "",
    moneda: "MXN",
    mostrar_precios: true,
    estado: "borrador"
  };
  const products = detail.productos || [];
  const categories = detail.categorias || [];
  const canImportDonaEstela = business.id === "a88b6a83-34fc-4e34-9dfc-45b878168804" && products.length === 0 && categories.length === 0;
  const published = products.filter(product => product.publicado && product.estado === "activo").length;
  const active = products.filter(product => product.estado === "activo").length;
  const categoryOptions = [
    `<option value="">Sin categoría</option>`,
    ...categories.map(category => `<option value="${safe(category.id)}">${safe(category.nombre)}${category.estado === "inactiva" ? " (inactiva)" : ""}</option>`)
  ].join("");

  root.innerHTML = `
    <div class="pc-shell">
      <header class="pc-header">
        <div><p class="eyebrow">BARRIO DIGITAL / CATÁLOGOS</p><h1>Administrar catálogo</h1><p>Configuración y publicación del catálogo de este negocio.</p></div>
        <div class="pc-header-actions"><button class="pc-button" type="button" data-pc-action="refresh-detail">Actualizar</button>${catalog.estado === "publicado" ? `<a class="pc-button primary" href="./catalogo.html?slug=${safe(catalog.slug)}" target="_blank" rel="noopener">Abrir catálogo público</a>` : ""}<button class="pc-button" type="button" data-pc-action="back-admin">Volver a Administración central</button></div>
      </header>
      <div class="pc-backline"><div><h2 class="pc-detail-title">${safe(business.nombre_comercial)}</h2><p class="pc-detail-subtitle">${safe(business.giro_comercial || "Giro no especificado")} · ${safe(business.estado || "Estado sin definir")} · ${safe(business.id)}</p></div><div class="pc-header-actions"><button class="pc-button primary" type="button" data-pc-action="resend-confirmation" data-id="${safe(business.id)}">Reenviar acceso</button><button class="pc-button" type="button" data-pc-action="back-list">← Volver a negocios</button></div></div>
      <section class="pc-stats">
        <article class="pc-stat"><span>Productos activos</span><strong>${active}</strong></article>
        <article class="pc-stat"><span>Productos publicados</span><strong>${published}</strong></article>
        <article class="pc-stat"><span>Categorías</span><strong>${categories.length}</strong></article>
        <article class="pc-stat"><span>Imágenes de productos</span><strong>${products.reduce((sum, product) => sum + Number(product.imagenes || 0), 0)}</strong></article>
      </section>
      <section class="pc-panel">
        <h2 style="margin:0 0 6px">Configuración del catálogo</h2>
        <p style="margin:0 0 17px;color:#68758a">El catálogo nace como borrador. Esta pantalla administra su configuración y estado de publicación; la vista pública para clientes se conecta en su bloque correspondiente.</p>
        <form id="pcCatalogForm" data-pc-form="catalog">
          <div class="pc-grid">
            <label class="pc-field">Nombre del catálogo<input name="nombre" required maxlength="120" value="${safe(catalog.nombre)}"></label>
            <label class="pc-field">Enlace / slug<input name="slug" required maxlength="100" pattern="[a-z0-9]+(-[a-z0-9]+)*" value="${safe(catalog.slug)}"><small>Usa minúsculas, números y guiones.</small></label>
            <label class="pc-field full">Descripción<textarea name="descripcion" maxlength="1000">${safe(catalog.descripcion || "")}</textarea></label>
            <label class="pc-field">Moneda<select name="moneda"><option value="MXN" ${catalog.moneda === "MXN" ? "selected" : ""}>MXN · Peso mexicano</option><option value="USD" ${catalog.moneda === "USD" ? "selected" : ""}>USD · Dólar estadounidense</option><option value="CAD" ${catalog.moneda === "CAD" ? "selected" : ""}>CAD · Dólar canadiense</option></select></label>
            <label class="pc-field">Estado<select name="estado"><option value="borrador" ${catalog.estado === "borrador" ? "selected" : ""}>Borrador</option><option value="publicado" ${catalog.estado === "publicado" ? "selected" : ""}>Publicado</option><option value="suspendido" ${catalog.estado === "suspendido" ? "selected" : ""}>Suspendido</option></select></label>
            <label class="pc-check full"><input name="mostrar_precios" type="checkbox" ${catalog.mostrar_precios ? "checked" : ""}> Mostrar precios en el catálogo</label>
          </div>
          <div class="pc-form-actions"><button class="pc-button primary" type="submit">Guardar configuración</button></div>
        </form>
        <div id="pcNotice" class="pc-notice" hidden></div>
      </section>
      ${canImportDonaEstela ? `
      <section class="pc-panel" style="margin-top:14px">
        <h3 style="margin:0 0 8px">Preparación inicial de Doña Estela</h3>
        <p style="margin:0 0 14px;color:#68758a">Carga controlada de 6 categorías, 36 productos, 9 mesas y una caja principal. Los productos quedarán ocultos y el catálogo seguirá como borrador. Tres precios permanecerán pendientes de confirmación.</p>
        <button class="pc-button primary" type="button" data-pc-action="import-dona-estela">Importar datos iniciales</button>
      </section>` : ""}

      <div class="pc-section-head"><h3>Productos del catálogo</h3><button class="pc-button primary" type="button" data-pc-action="product-new">Agregar producto</button></div>
      <section class="pc-panel">
        <form id="pcProductForm" class="pc-form" data-pc-form="product" hidden>
          <h4 id="pcProductFormTitle">Nuevo producto</h4>
          <div class="pc-grid">
            <label class="pc-field">Nombre<input name="nombre" required maxlength="180"></label>
            <label class="pc-field">Categoría<select name="categoria_id">${categoryOptions}</select></label>
            <label class="pc-field">SKU<input name="sku" maxlength="80"></label>
            <label class="pc-field">Código de barras<input name="codigo_barras" maxlength="80"></label>
            <label class="pc-field">Unidad de medida<input name="unidad_medida" value="pieza" maxlength="40"></label>
            <label class="pc-field">Precio menudeo<input name="precio" type="number" min="0" step="0.01" value="0" required></label>
            <label class="pc-field">Precio mayoreo<input name="precio_mayoreo" type="number" min="0" step="0.01"></label>
            <label class="pc-field">Mínimo mayoreo<input name="minimo_mayoreo" type="number" min="0" step="1"></label>
            <label class="pc-field full">Descripción<textarea name="descripcion" maxlength="2000"></textarea></label>
          </div>
          <div class="pc-form-actions"><button class="pc-button primary" type="submit">Guardar producto</button><button class="pc-button" type="button" data-pc-action="product-cancel">Cancelar</button></div>
        </form>
        <div class="pc-table-wrap"><table class="pc-table"><thead><tr><th>Producto</th><th>SKU / código</th><th>Categoría</th><th>Precio</th><th>Publicación</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          ${products.length ? products.map(product => `
            <tr>
              <td><strong>${safe(product.nombre)}</strong><br><small>${safe(product.unidad_medida || "pieza")} · ${Number(product.imagenes || 0)} imágenes</small></td>
              <td>${safe(product.sku || "—")}<br><small>${safe(product.codigo_barras || "—")}</small></td>
              <td>${safe(product.categoria_nombre || "—")}</td>
              <td>${platformCatalogCurrency(product.precio, catalog.moneda)}</td>
              <td><span class="pc-pill ${product.publicado ? "good" : "warn"}">${product.publicado ? "Publicado" : "Oculto"}</span></td>
              <td><span class="pc-pill ${product.estado === "activo" ? "good" : "bad"}">${safe(product.estado)}</span></td>
              <td><div class="pc-row-actions">
                <button class="pc-button" type="button" data-pc-action="product-edit" data-id="${safe(product.id)}">Editar</button>
                <button class="pc-button" type="button" data-pc-action="product-publish" data-id="${safe(product.id)}" data-published="${product.publicado ? "true" : "false"}" ${product.estado !== "activo" && !product.publicado ? "disabled" : ""}>${product.publicado ? "Ocultar" : "Publicar"}</button>
                <button class="pc-button ${product.estado === "activo" ? "danger" : ""}" type="button" data-pc-action="product-state" data-id="${safe(product.id)}" data-state="${safe(product.estado)}">${product.estado === "activo" ? "Desactivar" : "Activar"}</button>
              </div></td>
            </tr>
          `).join("") : `<tr><td colspan="7"><div class="pc-empty">Este catálogo todavía no tiene productos.</div></td></tr>`}
        </tbody></table></div>
      </section>

      <div class="pc-section-head"><h3>Categorías</h3><button class="pc-button primary" type="button" data-pc-action="category-new">Agregar categoría</button></div>
      <section class="pc-panel">
        <form id="pcCategoryForm" class="pc-form" data-pc-form="category" hidden>
          <h4 id="pcCategoryFormTitle">Nueva categoría</h4>
          <div class="pc-grid">
            <label class="pc-field">Nombre<input name="nombre" required maxlength="120"></label>
            <label class="pc-field">Orden<input name="orden" type="number" min="0" step="1" value="0"></label>
            <label class="pc-field full">Descripción<textarea name="descripcion" maxlength="500"></textarea></label>
          </div>
          <div class="pc-form-actions"><button class="pc-button primary" type="submit">Guardar categoría</button><button class="pc-button" type="button" data-pc-action="category-cancel">Cancelar</button></div>
        </form>
        <div class="pc-table-wrap"><table class="pc-table"><thead><tr><th>Categoría</th><th>Descripción</th><th>Productos</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          ${categories.length ? categories.map(category => `
            <tr>
              <td><strong>${safe(category.nombre)}</strong></td>
              <td>${safe(category.descripcion || "—")}</td>
              <td>${safe(category.productos || 0)}</td>
              <td><span class="pc-pill ${category.estado === "activa" ? "good" : "bad"}">${safe(category.estado)}</span></td>
              <td><div class="pc-row-actions"><button class="pc-button" type="button" data-pc-action="category-edit" data-id="${safe(category.id)}">Editar</button><button class="pc-button" type="button" data-pc-action="category-state" data-id="${safe(category.id)}" data-state="${safe(category.estado)}">${category.estado === "activa" ? "Desactivar" : "Activar"}</button></div></td>
            </tr>
          `).join("") : `<tr><td colspan="5"><div class="pc-empty">Este catálogo todavía no tiene categorías.</div></td></tr>`}
        </tbody></table></div>
      </section>
    </div>
  `;
}

function renderPlatformCatalogManager() {
  const root = platformCatalogRoot();
  if (platformCatalogSelectedId && platformCatalogDetail) {
    renderPlatformCatalogDetail();
  } else {
    renderPlatformCatalogList();
  }
}

async function showPlatformCatalogs(options = {}) {
  if (!bdMasterVerified) {
    bdMasterDestination = "catalogos";
    bdMasterDestinationFromHistory = options.fromHistory === true;
    bdIniciarAccesoMaestro().catch(error => notify(error.message || "No fue posible validar la cuenta maestra.", true));
    return;
  }

  try {
    const { data: authorized, error } = await bdSupabase.rpc("bd_es_admin_maestro_seguro");
    if (error) throw error;
    if (authorized !== true) {
      bdMasterVerified = false;
      bdMasterDestination = "catalogos";
      bdMasterDestinationFromHistory = options.fromHistory === true;
      bdIniciarAccesoMaestro().catch(authError => notify(authError.message || "No fue posible validar la cuenta maestra.", true));
      return;
    }

    installPlatformCatalogStyles();
    const root = platformCatalogRoot();
    if (!options.fromHistory) {
      window.history.pushState({ ...(window.history.state || {}), bdPortal: true, bdModule: "catalogos" }, "", window.location.href);
    }

    if ($("portalView")) $("portalView").hidden = true;
    if ($("loginView")) $("loginView").hidden = true;
    if ($("appView")) $("appView").hidden = true;
    if ($("view-expedientes")) $("view-expedientes").hidden = true;
    if ($("platformAdminView")) $("platformAdminView").hidden = true;
    if ($("bdMasterGate")) $("bdMasterGate").hidden = true;
    root.hidden = false;
    root.innerHTML = `<div class="pc-shell"><div class="pc-empty">Cargando catálogos y negocios…</div></div>`;
    await platformCatalogLoadList();
  } catch (error) {
    const root = platformCatalogRoot();
    root.hidden = false;
    root.innerHTML = `<div class="pc-shell"><div class="pc-empty">${safe(error.message || "No fue posible abrir la administración de catálogos.")}</div><button class="pc-button" type="button" data-pc-action="back-admin">Volver a Administración central</button></div>`;
  }
}

async function platformCatalogReload() {
  if (platformCatalogSelectedId) {
    await platformCatalogLoadDetail(platformCatalogSelectedId);
    const data = await platformCatalogRpc("bd_admin_catalogos_listar");
    platformCatalogRows = data?.negocios || [];
  } else {
    await platformCatalogLoadList();
  }
}

async function platformCatalogHandleAction(action, id) {
  const root = $("platformCatalogsView");

  if (action === "back-admin") {
    if (window.history.state?.bdModule === "catalogos") {
      window.history.back();
    } else {
      root.hidden = true;
      showPlatformAdmin({ fromHistory: true });
    }
    return;
  }

  if (action === "refresh") {
    root.innerHTML = `<div class="pc-shell"><div class="pc-empty">Actualizando catálogos…</div></div>`;
    await platformCatalogLoadList();
    return;
  }

  if (action === "open") {
    root.innerHTML = `<div class="pc-shell"><div class="pc-empty">Cargando el catálogo…</div></div>`;
    await platformCatalogLoadDetail(id);
    return;
  }

  if (action === "resend-confirmation") {
    const businessRow = platformCatalogRows.find(row => row.negocio_id === id);
    const businessName = businessRow?.nombre_comercial ||
      (platformCatalogDetail?.negocio?.id === id ? platformCatalogDetail.negocio.nombre_comercial : "");
    if (!businessName) throw new Error("No se pudo validar el negocio seleccionado.");
    const button = [...root.querySelectorAll('[data-pc-action="resend-confirmation"]')].find(item => item.dataset.id === id);
    if (!window.confirm(`Se enviará un nuevo enlace de acceso al propietario registrado de ${businessName}. ¿Deseas continuar?`)) return;
    if (button) {
      button.disabled = true;
      button.textContent = "Enviando…";
    }
    try {
      const { data, error } = await bdSupabase.functions.invoke("bd-admin-reenviar-confirmacion", {
        body: { negocio_id: id }
      });
      if (error) {
        let message = error.message || "No se pudo enviar el correo.";
        try {
          const details = await error.context?.json?.();
          if (details?.error) message = details.error;
        } catch (_) {}
        throw new Error(message);
      }
      if (!data?.ok) throw new Error(data?.error || "El servidor no confirmó el envío.");
      platformCatalogNotice(data.message || "Correo enviado correctamente.");
    } finally {
      if (button?.isConnected) {
        button.disabled = false;
        button.textContent = "Reenviar acceso";
      }
    }
    return;
  }

  if (action === "back-list") {
    platformCatalogSelectedId = null;
    platformCatalogDetail = null;
    renderPlatformCatalogManager();
    return;
  }

  if (action === "refresh-detail") {
    await platformCatalogReload();
    return;
  }

  if (action === "import-dona-estela") {
    const expectedBusinessId = "a88b6a83-34fc-4e34-9dfc-45b878168804";
    if (platformCatalogSelectedId !== expectedBusinessId) throw new Error("La importación está reservada exclusivamente para Doña Estela.");
    if ((platformCatalogDetail?.productos || []).length || (platformCatalogDetail?.categorias || []).length) throw new Error("La importación se detuvo porque el catálogo ya contiene productos o categorías.");
    const confirmed = window.confirm("Se cargarán 6 categorías, 36 productos, 9 mesas y una caja principal para Doña Estela. Los 36 productos quedarán ocultos, el catálogo seguirá en borrador y Tres sabores, Pozole y Menudo conservarán precio pendiente. ¿Deseas continuar?");
    if (!confirmed) return;
    const button = root.querySelector('[data-pc-action="import-dona-estela"]');
    if (button) { button.disabled = true; button.textContent = "Importando…"; }
    try {
      const result = await platformCatalogRpc("bd_admin_importar_dona_estela", { p_negocio_id: expectedBusinessId });
      if (result?.ok !== true) throw new Error("El servidor no confirmó la importación.");
      await platformCatalogLoadDetail(expectedBusinessId);
      const listData = await platformCatalogRpc("bd_admin_catalogos_listar");
      platformCatalogRows = listData?.negocios || [];
      const pending = Array.isArray(result.precios_pendientes) ? result.precios_pendientes.join(", ") : "Tres sabores, Pozole y Menudo";
      platformCatalogNotice(`Importación completada: ${result.categorias_creadas} categorías, ${result.productos_creados} productos, ${result.mesas_creadas} mesas y ${result.cajas_creadas} caja. Sin productos publicados. Precios pendientes: ${pending}.`);
    } finally {
      if (button?.isConnected) { button.disabled = false; button.textContent = "Importar datos iniciales"; }
    }
    return;
  }

  if (action === "product-new" || action === "product-edit") {
    const form = $("pcProductForm");
    if (!form) return;
    form.reset();
    form.dataset.id = "";
    form.elements.namedItem("unidad_medida").value = "pieza";
    form.elements.namedItem("precio").value = "0";
    $("pcProductFormTitle").textContent = action === "product-edit" ? "Editar producto" : "Nuevo producto";
    if (action === "product-edit") {
      const product = (platformCatalogDetail?.productos || []).find(item => item.id === id);
      if (!product) throw new Error("No se encontró el producto que deseas editar.");
      form.dataset.id = product.id;
      for (const key of ["nombre","categoria_id","sku","codigo_barras","unidad_medida","precio","precio_mayoreo","minimo_mayoreo","descripcion"]) {
        const input = form.elements.namedItem(key);
        if (input) input.value = product[key] ?? "";
      }
    }
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  if (action === "product-cancel") {
    const form = $("pcProductForm");
    if (form) { form.reset(); form.hidden = true; }
    return;
  }

  if (action === "product-publish") {
    const product = (platformCatalogDetail?.productos || []).find(item => item.id === id);
    if (!product) throw new Error("No se encontró el producto.");
    const publish = product.publicado !== true;
    if (!window.confirm(`${publish ? "¿Publicar" : "¿Ocultar"} ${product.nombre}?`)) return;
    await platformCatalogRpc("bd_admin_catalogo_producto_publicacion", {
      p_negocio_id: platformCatalogSelectedId,
      p_producto_id: id,
      p_publicado: publish
    });
    await platformCatalogReload();
    platformCatalogNotice(publish ? "Producto publicado." : "Producto ocultado.");
    return;
  }

  if (action === "product-state") {
    const product = (platformCatalogDetail?.productos || []).find(item => item.id === id);
    if (!product) throw new Error("No se encontró el producto.");
    const nextState = product.estado === "activo" ? "inactivo" : "activo";
    if (!window.confirm(`${nextState === "inactivo" ? "¿Desactivar" : "¿Activar"} ${product.nombre}?${nextState === "inactivo" ? " También se ocultará del catálogo." : ""}`)) return;
    await platformCatalogRpc("bd_admin_catalogo_producto_estado", {
      p_negocio_id: platformCatalogSelectedId,
      p_producto_id: id,
      p_estado: nextState
    });
    await platformCatalogReload();
    platformCatalogNotice(nextState === "inactivo" ? "Producto desactivado y ocultado." : "Producto activado.");
    return;
  }

  if (action === "category-new" || action === "category-edit") {
    const form = $("pcCategoryForm");
    if (!form) return;
    form.reset();
    form.dataset.id = "";
    form.elements.namedItem("orden").value = "0";
    $("pcCategoryFormTitle").textContent = action === "category-edit" ? "Editar categoría" : "Nueva categoría";
    if (action === "category-edit") {
      const category = (platformCatalogDetail?.categorias || []).find(item => item.id === id);
      if (!category) throw new Error("No se encontró la categoría.");
      form.dataset.id = category.id;
      form.elements.namedItem("nombre").value = category.nombre || "";
      form.elements.namedItem("descripcion").value = category.descripcion || "";
      form.elements.namedItem("orden").value = category.orden ?? 0;
    }
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  if (action === "category-cancel") {
    const form = $("pcCategoryForm");
    if (form) { form.reset(); form.hidden = true; }
    return;
  }

  if (action === "category-state") {
    const category = (platformCatalogDetail?.categorias || []).find(item => item.id === id);
    if (!category) throw new Error("No se encontró la categoría.");
    const nextState = category.estado === "activa" ? "inactiva" : "activa";
    if (!window.confirm(`${nextState === "inactiva" ? "¿Desactivar" : "¿Activar"} la categoría ${category.nombre}?`)) return;
    await platformCatalogRpc("bd_admin_catalogo_categoria_estado", {
      p_negocio_id: platformCatalogSelectedId,
      p_categoria_id: id,
      p_estado: nextState
    });
    await platformCatalogReload();
    platformCatalogNotice(nextState === "inactiva" ? "Categoría desactivada." : "Categoría activada.");
  }
}

async function platformCatalogHandleSubmit(form) {
  const formType = form.dataset.pcForm;
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;

  try {
    const values = Object.fromEntries(new FormData(form).entries());

    if (formType === "catalog") {
      values.mostrar_precios = form.elements.namedItem("mostrar_precios").checked;
      await platformCatalogRpc("bd_admin_catalogo_guardar", {
        p_negocio_id: platformCatalogSelectedId,
        p_datos: values
      });
      await platformCatalogLoadDetail(platformCatalogSelectedId);
      const listData = await platformCatalogRpc("bd_admin_catalogos_listar");
      platformCatalogRows = listData?.negocios || [];
      platformCatalogNotice("Configuración del catálogo guardada.");
      return;
    }

    if (formType === "product") {
      const productId = form.dataset.id || null;
      const datos = {
        nombre: String(values.nombre || "").trim(),
        descripcion: String(values.descripcion || "").trim(),
        sku: String(values.sku || "").trim(),
        codigo_barras: String(values.codigo_barras || "").trim(),
        categoria_id: values.categoria_id || null,
        unidad_medida: String(values.unidad_medida || "pieza").trim(),
        precio: Number(values.precio || 0),
        precio_mayoreo: values.precio_mayoreo === "" ? null : Number(values.precio_mayoreo),
        minimo_mayoreo: values.minimo_mayoreo === "" ? null : Number(values.minimo_mayoreo)
      };
      const { data, error } = await bdSupabase.rpc("bd_guardar_producto", {
        p_negocio_id: platformCatalogSelectedId,
        p_producto_id: productId,
        p_datos: datos
      });
      if (error) {
        if (error.code === "42501") {
          bdMasterVerified = false;
          bdMasterDestination = "catalogos";
          bdMasterDestinationFromHistory = true;
          bdIniciarAccesoMaestro().catch(authError => notify(authError.message, true));
        }
        throw error;
      }
      if (!data) throw new Error("El servidor no confirmó el guardado del producto.");
      await platformCatalogLoadDetail(platformCatalogSelectedId);
      const listData = await platformCatalogRpc("bd_admin_catalogos_listar");
      platformCatalogRows = listData?.negocios || [];
      platformCatalogNotice(productId ? "Producto actualizado." : "Producto agregado. Quedó oculto hasta publicarlo.");
      return;
    }

    if (formType === "category") {
      const categoryId = form.dataset.id || null;
      const datos = {
        nombre: String(values.nombre || "").trim(),
        descripcion: String(values.descripcion || "").trim(),
        orden: Number(values.orden || 0)
      };
      const { data, error } = await bdSupabase.rpc("bd_guardar_categoria", {
        p_negocio_id: platformCatalogSelectedId,
        p_categoria_id: categoryId,
        p_datos: datos
      });
      if (error) {
        if (error.code === "42501") {
          bdMasterVerified = false;
          bdMasterDestination = "catalogos";
          bdMasterDestinationFromHistory = true;
          bdIniciarAccesoMaestro().catch(authError => notify(authError.message, true));
        }
        throw error;
      }
      if (!data) throw new Error("El servidor no confirmó el guardado de la categoría.");
      await platformCatalogLoadDetail(platformCatalogSelectedId);
      const listData = await platformCatalogRpc("bd_admin_catalogos_listar");
      platformCatalogRows = listData?.negocios || [];
      platformCatalogNotice(categoryId ? "Categoría actualizada." : "Categoría agregada.");
    }
  } finally {
    if (submit && submit.isConnected) submit.disabled = false;
  }
}

/* =========================================
   CATÁLOGO DEL NEGOCIO: PROPIETARIO Y ENCARGADOS
========================================= */

let tenantCatalogPanel = null;
let tenantCatalogTab = "products";
let tenantCatalogSearch = "";

function ensureTenantCatalogView() {
  const nav = document.querySelector(".nav-menu");
  const main = document.querySelector(".main-area");
  if (!nav || !main) return null;

  let navButton = $("tenantCatalogNav");
  if (!navButton) {
    navButton = document.createElement("button");
    navButton.id = "tenantCatalogNav";
    navButton.type = "button";
    navButton.className = "nav-item";
    navButton.dataset.view = "tenant-catalog";
    navButton.textContent = "Catálogo y promociones";
    const anchor = nav.querySelector('[data-view="categories"]');
    if (anchor) anchor.insertAdjacentElement("afterend", navButton);
    else nav.appendChild(navButton);
  }

  let view = $("view-tenant-catalog");
  if (!view) {
    view = document.createElement("section");
    view.id = "view-tenant-catalog";
    view.className = "view";
    view.hidden = true;
    main.appendChild(view);
    view.addEventListener("click", event => {
      const tab = event.target.closest("[data-tc-tab]");
      if (tab) {
        tenantCatalogTab = tab.dataset.tcTab;
        renderTenantCatalogView();
        return;
      }
      const action = event.target.closest("[data-tc-action]");
      if (!action) return;
      tenantCatalogHandleAction(action.dataset.tcAction, action.dataset.id || "")
        .catch(error => notify(error.message || "No se pudo completar la operación.", true));
    });
    view.addEventListener("submit", event => {
      const form = event.target.closest("form[data-tc-form]");
      if (!form) return;
      event.preventDefault();
      tenantCatalogHandleSubmit(form)
        .catch(error => notify(error.message || "No se pudieron guardar los cambios.", true));
    });
  }

  return view;
}

function installTenantCatalogStyles() {
  if ($("tenantCatalogStyles")) return;
  const style = document.createElement("style");
  style.id = "tenantCatalogStyles";
  style.textContent = `
    #view-tenant-catalog { color:var(--ink); }
    #sidebar .nav-menu { min-height:0; overflow-y:auto; }
    .tc-wrap { display:grid; gap:16px; }
    .tc-head { display:flex; align-items:flex-start; justify-content:space-between; gap:14px; flex-wrap:wrap; }
    .tc-head h2 { margin:0; font-size:21px; }
    .tc-head p { margin:5px 0 0; color:var(--muted); }
    .tc-tabs { display:flex; flex-wrap:wrap; gap:8px; border-bottom:1px solid var(--line); padding-bottom:10px; }
    .tc-tab { min-height:38px; padding:8px 13px; border:1px solid var(--line); border-radius:8px; background:var(--surface); color:var(--muted); }
    .tc-tab.active { background:#143e4e; border-color:#1b7282; color:#fff; }
    .tc-stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }
    .tc-stat { padding:14px; border:1px solid var(--line); border-radius:11px; background:var(--surface); }
    .tc-stat span { display:block; color:var(--muted); font-size:11px; }
    .tc-stat strong { display:block; margin-top:6px; font-size:22px; }
    .tc-panel { min-width:0; padding:17px; border:1px solid var(--line); border-radius:12px; background:var(--surface); }
    .tc-panel-head { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:13px; }
    .tc-panel-head h3 { margin:0; font-size:16px; }
    .tc-panel-head p { margin:4px 0 0; color:var(--muted); font-size:12px; }
    .tc-button { min-height:36px; padding:8px 12px; border:1px solid var(--line); border-radius:8px; color:var(--ink); background:#202f3b; font:inherit; font-size:12px; font-weight:650; }
    .tc-button.primary { background:#07566a; border-color:#0a7182; color:#fff; }
    .tc-button.danger { color:#ffb4b8; border-color:#694048; background:#321e25; }
    .tc-button:disabled { opacity:.45; cursor:not-allowed; }
    .tc-search { width:min(100%,350px); min-height:38px; padding:8px 11px; border:1px solid var(--line); border-radius:8px; color:var(--ink); background:#111b23; }
    .tc-table-wrap { width:100%; overflow:auto; border:1px solid var(--line); border-radius:9px; }
    .tc-table { width:100%; min-width:760px; border-collapse:collapse; font-size:12px; }
    .tc-table th,.tc-table td { padding:10px 11px; border-bottom:1px solid var(--line); text-align:left; vertical-align:middle; }
    .tc-table th { color:var(--muted); background:#14202a; font-size:10px; text-transform:uppercase; letter-spacing:.06em; }
    .tc-table tr:last-child td { border-bottom:0; }
    .tc-actions { display:flex; flex-wrap:wrap; gap:6px; }
    .tc-actions .tc-button { min-height:30px; padding:5px 8px; font-size:11px; }
    .tc-pill { display:inline-block; padding:4px 8px; border-radius:30px; background:#293744; color:#c8d3df; font-size:10px; font-weight:700; }
    .tc-pill.good { background:#123c32; color:#82d4b3; }
    .tc-pill.warn { background:#46371d; color:#e3bd6f; }
    .tc-pill.bad { background:#48282c; color:#ffb1b6; }
    .tc-form { margin:14px 0; padding:15px; border:1px solid #385064; border-radius:10px; background:#121e28; }
    .tc-form[hidden] { display:none; }
    .tc-form h4 { margin:0 0 13px; font-size:15px; }
    .tc-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
    .tc-field { display:flex; min-width:0; flex-direction:column; gap:6px; color:var(--ink); font-size:12px; font-weight:650; }
    .tc-field.full { grid-column:1/-1; }
    .tc-field input,.tc-field select,.tc-field textarea { width:100%; min-height:38px; padding:8px 10px; border:1px solid #3b4b59; border-radius:7px; color:var(--ink); background:#0e1820; font:inherit; font-weight:400; }
    .tc-field textarea { min-height:72px; resize:vertical; }
    .tc-check { display:flex; align-items:center; gap:8px; color:var(--ink); font-size:12px; }
    .tc-form-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:13px; }
    .tc-photo-grid { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; }
    .tc-photo { position:relative; width:92px; height:92px; overflow:hidden; border:1px solid var(--line); border-radius:8px; background:#0d171f; }
    .tc-photo img { width:100%; height:100%; object-fit:cover; }
    .tc-photo button { position:absolute; top:4px; right:4px; width:24px; height:24px; border:0; border-radius:50%; color:white; background:#8d343b; }
    .tc-photo small { position:absolute; bottom:0; left:0; right:0; padding:3px; background:#000b; color:#fff; font-size:9px; text-align:center; }
    .tc-empty { padding:22px; border:1px dashed #415365; border-radius:9px; color:var(--muted); text-align:center; }
    .tc-help { color:var(--muted); font-size:11px; line-height:1.5; }
    .tc-inline-check { display:flex; align-items:center; gap:8px; margin-top:10px; }
    @media(max-width:780px) { .tc-stats { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media(max-width:600px) { .tc-grid { grid-template-columns:1fr; } .tc-field.full { grid-column:auto; } .tc-panel { padding:13px; } .tc-stats .tc-stat strong { font-size:19px; } }
  `;
  document.head.appendChild(style);
}

function tenantCatalogFormatMoney(value, currency) {
  try {
    return new Intl.NumberFormat("es-MX", { style:"currency", currency:currency || "MXN" }).format(Number(value || 0));
  } catch (_) {
    return `${Number(value || 0).toFixed(2)} ${safe(currency || "MXN")}`;
  }
}

function tenantCatalogSlug(value) {
  return String(value || "catalogo").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "catalogo";
}

function tenantCatalogLocalDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = number => String(number).padStart(2,"0");
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function tenantCatalogHas(permission) {
  return state.permissions[permission] === true;
}

async function tenantCatalogLoad() {
  const view = ensureTenantCatalogView();
  installTenantCatalogStyles();
  if (!state.business?.id) {
    view.innerHTML = `<div class="tc-empty">Selecciona primero un negocio autorizado.</div>`;
    return;
  }

  view.innerHTML = `<div class="tc-empty">Cargando los datos del catálogo de ${safe(state.business.nombre_comercial || "tu negocio")}…</div>`;

  const { data, error } = await bdSupabase.rpc("bd_catalogo_obtener_panel", {
    p_negocio_id: state.business.id
  });
  if (error) throw error;
  if (!data?.ok) throw new Error("El servidor no confirmó los datos del catálogo.");
  tenantCatalogPanel = data;

  const imageJobs = [];
  for (const product of tenantCatalogPanel.productos || []) {
    for (const photo of product.imagenes || []) {
      imageJobs.push((async () => {
        const { data: signed, error: signedError } = await bdSupabase.storage
          .from("bd-catalogos")
          .createSignedUrl(photo.ruta_storage, 3600);
        photo.url = signedError ? "" : signed?.signedUrl || "";
      })());
    }
  }
  await Promise.all(imageJobs);

  const tabs = [];
  if (tenantCatalogHas("catalogos.ver") || tenantCatalogHas("catalogos.editar")) tabs.push("products","categories");
  if (tenantCatalogHas("promociones.ver") || tenantCatalogHas("promociones.gestionar")) tabs.push("promotions");
  if (tenantCatalogHas("catalogos.editar")) tabs.push("settings");
  if (!tabs.includes(tenantCatalogTab)) tenantCatalogTab = tabs[0] || "products";
  renderTenantCatalogView();
}

function renderTenantCatalogView() {
  const view = ensureTenantCatalogView();
  if (!view || !tenantCatalogPanel) return;
  const panel = tenantCatalogPanel;
  const business = panel.negocio || state.business || {};
  const catalog = panel.catalogo || {
    nombre: business.nombre_comercial || "",
    slug: `${tenantCatalogSlug(business.nombre_comercial)}-${String(business.id || "").slice(0,6)}`,
    descripcion: "",
    moneda: "MXN",
    mostrar_precios: true,
    estado: "borrador"
  };
  const products = panel.productos || [];
  const categories = panel.categorias || [];
  const promotions = panel.promociones || [];
  const canEdit = tenantCatalogHas("catalogos.editar");
  const canPublish = tenantCatalogHas("catalogos.publicar");
  const canPromote = tenantCatalogHas("promociones.gestionar");
  const tabs = [];
  if (tenantCatalogHas("catalogos.ver") || canEdit) tabs.push(["products","Productos"],["categories","Categorías"]);
  if (tenantCatalogHas("promociones.ver") || canPromote) tabs.push(["promotions","Promociones"]);
  if (canEdit) tabs.push(["settings","Configuración"]);

  let content = "";
  if (tenantCatalogTab === "products") {
    const query = tenantCatalogSearch.trim().toLocaleLowerCase("es-MX");
    const filtered = products.filter(product => [product.nombre,product.sku,product.codigo_barras,product.descripcion]
      .some(value => String(value || "").toLocaleLowerCase("es-MX").includes(query)));
    content = `
      <section class="tc-panel">
        <div class="tc-panel-head"><div><h3>Productos</h3><p>Precios, descripciones, disponibilidad y fotografías.</p></div>
          <div class="tc-actions"><input id="tcProductSearch" class="tc-search" type="search" placeholder="Buscar producto" value="${safe(tenantCatalogSearch)}">${canEdit ? `<button class="tc-button primary" type="button" data-tc-action="product-new">Agregar producto</button>` : ""}</div>
        </div>
        ${canEdit ? `<form id="tcProductForm" class="tc-form" data-tc-form="product" hidden>
          <h4 id="tcProductFormTitle">Nuevo producto</h4>
          <div class="tc-grid">
            <label class="tc-field">Nombre<input name="nombre" maxlength="180" required></label>
            <label class="tc-field">Categoría<select name="categoria_id"><option value="">Sin categoría</option>${categories.filter(c=>c.estado==="activa").map(c=>`<option value="${safe(c.id)}">${safe(c.nombre)}</option>`).join("")}</select></label>
            <label class="tc-field">Precio menudeo<input name="precio" type="number" min="0" step="0.01" value="0" required></label>
            <label class="tc-field">Precio mayoreo<input name="precio_mayoreo" type="number" min="0" step="0.01"></label>
            <label class="tc-field">Mínimo mayoreo<input name="minimo_mayoreo" type="number" min="1" step="1"></label>
            <label class="tc-field">Unidad de medida<input name="unidad_medida" maxlength="40" value="pieza"></label>
            <label class="tc-field">SKU<input name="sku" maxlength="80"></label>
            <label class="tc-field">Código de barras<input name="codigo_barras" maxlength="80"></label>
            <label class="tc-field full">Descripción<textarea name="descripcion" maxlength="2000"></textarea></label>
            <label class="tc-field full">Fotografías (JPG, PNG o WEBP; máximo 8 MB cada una)<input name="fotos" type="file" accept="image/jpeg,image/png,image/webp" multiple><small class="tc-help">Las fotos se guardan en almacenamiento privado y solo el negocio autorizado puede administrarlas.</small></label>
            <label class="tc-field full">Texto alternativo para las fotos<input name="texto_alternativo" maxlength="180" placeholder="Describe brevemente la fotografía"></label>
          </div>
          <div class="tc-form-actions"><button class="tc-button primary" type="submit">Guardar producto</button><button class="tc-button" type="button" data-tc-action="product-cancel">Cancelar</button></div>
        </form>` : ""}
        <div class="tc-table-wrap"><table class="tc-table"><thead><tr><th>Producto</th><th>Precio</th><th>Mayoreo</th><th>Categoría</th><th>Fotos</th><th>Publicación</th><th>Acciones</th></tr></thead><tbody>
          ${filtered.length ? filtered.map(product => `
            <tr>
              <td><strong>${safe(product.nombre)}</strong><br><small>${safe(product.descripcion || "Sin descripción")}</small><br><small>${safe(product.sku || "Sin SKU")} · ${safe(product.unidad_medida || "pieza")}</small>
                ${(product.imagenes || []).length ? `<div class="tc-photo-grid">${product.imagenes.map(photo=>`<div class="tc-photo">${photo.url ? `<img src="${safe(photo.url)}" alt="${safe(photo.texto_alternativo || product.nombre)}">` : ""}${canEdit ? `<button type="button" data-tc-action="photo-delete" data-id="${safe(photo.id)}" aria-label="Eliminar fotografía">×</button>` : ""}${photo.es_principal ? `<small>Principal</small>` : ""}</div>`).join("")}</div>` : ""}
              </td>
              <td>${String(product.descripcion || "").includes("Precio pendiente de confirmar") ? "Por confirmar" : String(product.descripcion || "").includes("Precio ilustrativo") ? `${tenantCatalogFormatMoney(product.precio,catalog.moneda)} · Muestra` : tenantCatalogFormatMoney(product.precio,catalog.moneda)}</td>
              <td>${product.precio_mayoreo == null ? "—" : `${tenantCatalogFormatMoney(product.precio_mayoreo,catalog.moneda)}<br><small>Desde ${safe(product.minimo_mayoreo || "—")}</small>`}</td>
              <td>${safe(product.categoria_nombre || "—")}</td>
              <td>${(product.imagenes || []).length}</td>
              <td><span class="tc-pill ${product.publicado ? "good" : "warn"}">${product.publicado ? "Publicado" : "Oculto"}</span><br><span class="tc-pill ${product.estado === "activo" ? "good" : "bad"}">${safe(product.estado)}</span></td>
              <td><div class="tc-actions">${canEdit ? `<button class="tc-button" type="button" data-tc-action="product-edit" data-id="${safe(product.id)}">Editar</button><button class="tc-button" type="button" data-tc-action="product-state" data-id="${safe(product.id)}">${product.estado === "activo" ? "Desactivar" : "Activar"}</button>` : ""}${canPublish ? `<button class="tc-button" type="button" data-tc-action="product-publish" data-id="${safe(product.id)}">${product.publicado ? "Ocultar" : "Publicar"}</button>` : ""}</div></td>
            </tr>
          `).join("") : `<tr><td colspan="7"><div class="tc-empty">${products.length ? "No hay productos que coincidan con la búsqueda." : "Todavía no hay productos en el catálogo."}</div></td></tr>`}
        </tbody></table></div>
      </section>`;
  } else if (tenantCatalogTab === "categories") {
    content = `
      <section class="tc-panel">
        <div class="tc-panel-head"><div><h3>Categorías</h3><p>Organiza los productos que aparecen en el menú.</p></div>${canEdit ? `<button class="tc-button primary" type="button" data-tc-action="category-new">Agregar categoría</button>` : ""}</div>
        ${canEdit ? `<form id="tcCategoryForm" class="tc-form" data-tc-form="category" hidden><h4 id="tcCategoryFormTitle">Nueva categoría</h4><div class="tc-grid">
          <label class="tc-field">Nombre<input name="nombre" required maxlength="120"></label>
          <label class="tc-field">Orden<input name="orden" type="number" min="0" step="1" value="0"></label>
          <label class="tc-field full">Descripción<textarea name="descripcion" maxlength="500"></textarea></label>
        </div><div class="tc-form-actions"><button class="tc-button primary" type="submit">Guardar categoría</button><button class="tc-button" type="button" data-tc-action="category-cancel">Cancelar</button></div></form>` : ""}
        <div class="tc-table-wrap"><table class="tc-table"><thead><tr><th>Categoría</th><th>Descripción</th><th>Productos</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          ${categories.length ? categories.map(category=>`<tr><td><strong>${safe(category.nombre)}</strong></td><td>${safe(category.descripcion || "—")}</td><td>${safe(category.productos || 0)}</td><td><span class="tc-pill ${category.estado === "activa" ? "good" : "bad"}">${safe(category.estado)}</span></td><td>${canEdit ? `<div class="tc-actions"><button class="tc-button" type="button" data-tc-action="category-edit" data-id="${safe(category.id)}">Editar</button><button class="tc-button" type="button" data-tc-action="category-state" data-id="${safe(category.id)}">${category.estado === "activa" ? "Desactivar" : "Activar"}</button></div>` : "Solo lectura"}</td></tr>`).join("") : `<tr><td colspan="5"><div class="tc-empty">Todavía no hay categorías.</div></td></tr>`}
        </tbody></table></div>
      </section>`;
  } else if (tenantCatalogTab === "promotions") {
    content = `
      <section class="tc-panel">
        <div class="tc-panel-head"><div><h3>Promociones</h3><p>Crea descuentos, precios especiales y campañas por periodo.</p></div>${canPromote ? `<button class="tc-button primary" type="button" data-tc-action="promo-new">Nueva promoción</button>` : ""}</div>
        ${canPromote ? `<form id="tcPromoForm" class="tc-form" data-tc-form="promotion" hidden><h4 id="tcPromoFormTitle">Nueva promoción</h4><div class="tc-grid">
          <label class="tc-field">Código<input name="codigo" required maxlength="80" placeholder="EJ. VERANO10"></label>
          <label class="tc-field">Nombre<input name="nombre" required maxlength="180"></label>
          <label class="tc-field">Tipo<select name="tipo_promocion"><option value="porcentaje">Descuento porcentual</option><option value="monto_fijo">Descuento de monto fijo</option><option value="precio_especial">Precio especial</option><option value="dos_por_uno">2 por 1</option><option value="paquete">Paquete</option><option value="envio_gratis">Envío gratis</option></select></label>
          <label class="tc-field">Valor<input name="valor" type="number" min="0.01" step="0.01"></label>
          <label class="tc-field">Compra mínima<input name="compra_minima" type="number" min="0" step="0.01" value="0"></label>
          <label class="tc-field">Descuento máximo<input name="descuento_maximo" type="number" min="0.01" step="0.01"></label>
          <label class="tc-field">Fecha y hora de inicio<input name="fecha_inicio" type="datetime-local" required></label>
          <label class="tc-field">Fecha y hora de fin<input name="fecha_fin" type="datetime-local" required></label>
          <label class="tc-field">Límite de usos totales<input name="limite_usos_total" type="number" min="1" step="1"></label>
          <label class="tc-field">Límite por cliente<input name="limite_usos_cliente" type="number" min="1" step="1"></label>
          <label class="tc-field full">Productos incluidos<select name="productos" multiple size="5">${products.map(product=>`<option value="${safe(product.id)}">${safe(product.nombre)}</option>`).join("")}</select><small class="tc-help">Deja vacío para aplicar la promoción a todo el catálogo, según las reglas del punto de venta.</small></label>
          <label class="tc-field full">Descripción<textarea name="descripcion" maxlength="1200"></textarea></label>
          <label class="tc-check"><input name="combinable" type="checkbox"> Se puede combinar con otras promociones</label>
          <label class="tc-field">Estado<select name="estado"><option value="borrador">Borrador</option><option value="programada">Programada</option><option value="activa">Activa</option><option value="pausada">Pausada</option></select></label>
        </div><div class="tc-form-actions"><button class="tc-button primary" type="submit">Guardar promoción</button><button class="tc-button" type="button" data-tc-action="promo-cancel">Cancelar</button></div></form>` : ""}
        <div class="tc-table-wrap"><table class="tc-table"><thead><tr><th>Promoción</th><th>Tipo y valor</th><th>Vigencia</th><th>Usos</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          ${promotions.length ? promotions.map(promo=>`<tr><td><strong>${safe(promo.nombre)}</strong><br><small>${safe(promo.codigo)}</small><br><small>${safe(promo.descripcion || "")}</small></td><td>${safe(promo.tipo_promocion)}<br>${promo.valor == null ? "—" : safe(promo.valor)}</td><td>${dateTime(promo.fecha_inicio)}<br>${dateTime(promo.fecha_fin)}</td><td>${safe(promo.usos_realizados || 0)}${promo.limite_usos_total ? ` / ${safe(promo.limite_usos_total)}` : ""}</td><td><span class="tc-pill ${promo.estado === "activa" ? "good" : promo.estado === "cancelada" ? "bad" : "warn"}">${safe(promo.estado)}</span></td><td>${canPromote ? `<div class="tc-actions"><button class="tc-button" type="button" data-tc-action="promo-edit" data-id="${safe(promo.id)}">Editar</button><button class="tc-button" type="button" data-tc-action="promo-state" data-id="${safe(promo.id)}">${promo.estado === "activa" ? "Pausar" : "Activar"}</button></div>` : "Solo lectura"}</td></tr>`).join("") : `<tr><td colspan="6"><div class="tc-empty">Todavía no hay promociones creadas.</div></td></tr>`}
        </tbody></table></div>
      </section>`;
  } else {
    content = `
      <section class="tc-panel"><div class="tc-panel-head"><div><h3>Configuración del catálogo</h3><p>Información que identifica el catálogo visible para los clientes.</p></div><span class="tc-pill ${catalog.estado === "publicado" ? "good" : "warn"}">${safe(catalog.estado || "borrador")}</span></div>
        <form class="tc-form" data-tc-form="settings"><div class="tc-grid">
          <label class="tc-field">Nombre del catálogo<input name="nombre" maxlength="120" required value="${safe(catalog.nombre)}"></label>
          <label class="tc-field">Enlace / slug<input name="slug" maxlength="100" pattern="[a-z0-9]+(-[a-z0-9]+)*" required value="${safe(catalog.slug)}"></label>
          <label class="tc-field">Moneda<select name="moneda"><option value="MXN" ${catalog.moneda === "MXN" ? "selected" : ""}>MXN · Peso mexicano</option><option value="USD" ${catalog.moneda === "USD" ? "selected" : ""}>USD · Dólar estadounidense</option><option value="CAD" ${catalog.moneda === "CAD" ? "selected" : ""}>CAD · Dólar canadiense</option></select></label>
          ${canPublish ? `<label class="tc-field">Publicación<select name="estado"><option value="borrador" ${catalog.estado === "borrador" ? "selected" : ""}>Borrador</option><option value="publicado" ${catalog.estado === "publicado" ? "selected" : ""}>Publicado</option><option value="suspendido" ${catalog.estado === "suspendido" ? "selected" : ""}>Suspendido</option></select></label>` : `<input name="estado" type="hidden" value="borrador"><p class="tc-help">Tu rol puede editar contenido, pero no cambiar la publicación general del catálogo.</p>`}
          <label class="tc-field full">Descripción<textarea name="descripcion" maxlength="1000">${safe(catalog.descripcion || "")}</textarea></label>
          <label class="tc-check"><input name="mostrar_precios" type="checkbox" ${catalog.mostrar_precios ? "checked" : ""}> Mostrar precios al cliente</label>
        </div><div class="tc-form-actions"><button class="tc-button primary" type="submit">Guardar configuración</button></div></form>
      </section>`;
  }

  const activeProducts = products.filter(p=>p.estado === "activo").length;
  const publishedProducts = products.filter(p=>p.estado === "activo" && p.publicado).length;
  view.innerHTML = `
    <div class="tc-wrap">
      <header class="tc-head"><div><p class="eyebrow">ADMINISTRACIÓN DEL NEGOCIO</p><h2>Catálogo y promociones</h2><p>${safe(business.nombre_comercial || "Negocio")} · Los cambios se guardan en este negocio.</p></div><button class="tc-button" type="button" data-tc-action="refresh">Actualizar datos</button></header>
      <div class="tc-stats"><article class="tc-stat"><span>Productos</span><strong>${products.length}</strong></article><article class="tc-stat"><span>Productos activos</span><strong>${activeProducts}</strong></article><article class="tc-stat"><span>Productos publicados</span><strong>${publishedProducts}</strong></article><article class="tc-stat"><span>Promociones activas</span><strong>${promotions.filter(p=>p.estado === "activa").length}</strong></article></div>
      <nav class="tc-tabs" aria-label="Secciones del catálogo">${tabs.map(([key,label])=>`<button class="tc-tab ${tenantCatalogTab === key ? "active" : ""}" type="button" data-tc-tab="${key}">${label}</button>`).join("")}</nav>
      ${content}
    </div>`;

  const search = $("tcProductSearch");
  if (search) search.addEventListener("input", () => {
    tenantCatalogSearch = search.value;
    const position = search.selectionStart;
    renderTenantCatalogView();
    const next = $("tcProductSearch");
    if (next) { next.focus(); next.setSelectionRange(position,position); }
  });
}

function tenantCatalogSetFormValues(form, object, fields) {
  for (const key of fields) {
    const input = form.elements.namedItem(key);
    if (input) input.value = object[key] ?? "";
  }
}

async function tenantCatalogHandleAction(action, id) {
  const products = tenantCatalogPanel?.productos || [];
  const categories = tenantCatalogPanel?.categorias || [];
  const promotions = tenantCatalogPanel?.promociones || [];

  if (action === "refresh") {
    await tenantCatalogLoad();
    notify("Catálogo actualizado.");
    return;
  }

  if (action === "product-new" || action === "product-edit") {
    const form = $("tcProductForm");
    if (!form) return;
    form.reset(); form.dataset.id = "";
    form.elements.namedItem("unidad_medida").value = "pieza";
    form.elements.namedItem("precio").value = "0";
    $("tcProductFormTitle").textContent = action === "product-edit" ? "Editar producto" : "Nuevo producto";
    if (action === "product-edit") {
      const product = products.find(item=>item.id===id);
      if (!product) throw new Error("No se encontró el producto.");
      form.dataset.id = product.id;
      tenantCatalogSetFormValues(form,product,["nombre","categoria_id","precio","precio_mayoreo","minimo_mayoreo","unidad_medida","sku","codigo_barras","descripcion"]);
    }
    form.hidden = false; form.scrollIntoView({behavior:"smooth",block:"start"});
    return;
  }
  if (action === "product-cancel") { const form=$("tcProductForm"); if(form){form.reset();form.hidden=true;} return; }

  if (action === "product-publish") {
    const product = products.find(item=>item.id===id);
    if (!product) throw new Error("No se encontró el producto.");
    const next = !product.publicado;
    if (!confirm(`${next ? "¿Publicar" : "¿Ocultar"} ${product.nombre}?`)) return;
    const {error} = await bdSupabase.rpc("bd_catalogo_producto_publicacion",{p_negocio_id:state.business.id,p_producto_id:id,p_publicado:next});
    if(error) throw error;
    await tenantCatalogLoad(); notify(next ? "Producto publicado." : "Producto ocultado."); return;
  }
  if (action === "product-state") {
    const product = products.find(item=>item.id===id);
    if (!product) throw new Error("No se encontró el producto.");
    const next = product.estado === "activo" ? "inactivo" : "activo";
    if (!confirm(`${next === "activo" ? "¿Activar" : "¿Desactivar"} ${product.nombre}?${next === "inactivo" ? " Se ocultará del catálogo." : ""}`)) return;
    const {error} = await bdSupabase.rpc("bd_catalogo_producto_estado",{p_negocio_id:state.business.id,p_producto_id:id,p_estado:next});
    if(error) throw error;
    await tenantCatalogLoad(); notify(next === "activo" ? "Producto activado." : "Producto desactivado y ocultado."); return;
  }
  if (action === "photo-delete") {
    if (!confirm("¿Eliminar esta fotografía del producto?")) return;
    const {data:path,error}=await bdSupabase.rpc("bd_catalogo_imagen_eliminar",{p_negocio_id:state.business.id,p_imagen_id:id});
    if(error) throw error;
    if(path){ const {error:storageError}=await bdSupabase.storage.from("bd-catalogos").remove([path]); if(storageError) console.warn("No se pudo retirar el archivo físico:",storageError); }
    await tenantCatalogLoad(); notify("Fotografía retirada."); return;
  }

  if (action === "category-new" || action === "category-edit") {
    const form=$("tcCategoryForm"); if(!form) return;
    form.reset(); form.dataset.id=""; form.elements.namedItem("orden").value="0";
    $("tcCategoryFormTitle").textContent=action === "category-edit" ? "Editar categoría" : "Nueva categoría";
    if(action === "category-edit"){
      const category=categories.find(item=>item.id===id); if(!category) throw new Error("No se encontró la categoría.");
      form.dataset.id=category.id; tenantCatalogSetFormValues(form,category,["nombre","orden","descripcion"]);
    }
    form.hidden=false; form.scrollIntoView({behavior:"smooth",block:"start"}); return;
  }
  if (action === "category-cancel") {const form=$("tcCategoryForm");if(form){form.reset();form.hidden=true;}return;}
  if (action === "category-state") {
    const category=categories.find(item=>item.id===id);if(!category)throw new Error("No se encontró la categoría.");
    const next=category.estado === "activa" ? "inactiva" : "activa";
    if(!confirm(`${next === "activa" ? "¿Activar" : "¿Desactivar"} la categoría ${category.nombre}?`))return;
    const {error}=await bdSupabase.rpc("bd_catalogo_categoria_estado",{p_negocio_id:state.business.id,p_categoria_id:id,p_estado:next});if(error)throw error;
    await tenantCatalogLoad();notify("Estado de categoría actualizado.");return;
  }

  if (action === "promo-new" || action === "promo-edit") {
    const form=$("tcPromoForm");if(!form)return;
    form.reset();form.dataset.id="";
    $("tcPromoFormTitle").textContent=action === "promo-edit" ? "Editar promoción" : "Nueva promoción";
    if(action === "promo-edit"){
      const promo=promotions.find(item=>item.id===id);if(!promo)throw new Error("No se encontró la promoción.");
      form.dataset.id=promo.id;
      for(const key of ["codigo","nombre","tipo_promocion","valor","compra_minima","descuento_maximo","limite_usos_total","limite_usos_cliente","descripcion","estado"]){const input=form.elements.namedItem(key);if(input)input.value=promo[key] ?? "";}
      form.elements.namedItem("fecha_inicio").value=tenantCatalogLocalDate(promo.fecha_inicio);
      form.elements.namedItem("fecha_fin").value=tenantCatalogLocalDate(promo.fecha_fin);
      form.elements.namedItem("combinable").checked=promo.combinable===true;
      const selected=new Set(promo.productos||[]);
      Array.from(form.elements.namedItem("productos").options).forEach(option=>option.selected=selected.has(option.value));
    }
    form.hidden=false;form.scrollIntoView({behavior:"smooth",block:"start"});return;
  }
  if (action === "promo-cancel") {const form=$("tcPromoForm");if(form){form.reset();form.hidden=true;}return;}
  if (action === "promo-state") {
    const promo=promotions.find(item=>item.id===id);if(!promo)throw new Error("No se encontró la promoción.");
    const next=promo.estado === "activa" ? "pausada" : "activa";
    if(!confirm(`${next === "activa" ? "¿Activar" : "¿Pausar"} la promoción ${promo.nombre}?`))return;
    const {error}=await bdSupabase.rpc("bd_catalogo_promocion_estado",{p_negocio_id:state.business.id,p_promocion_id:id,p_estado:next});if(error)throw error;
    await tenantCatalogLoad();notify(next === "activa" ? "Promoción activada." : "Promoción pausada.");return;
  }
}

async function tenantCatalogUploadPhotos(productId, files, altText, alreadyHasMain) {
  const allowed = new Set(["image/jpeg","image/png","image/webp"]);
  let mainAssigned = alreadyHasMain;
  for (const file of Array.from(files || [])) {
    if (!allowed.has(file.type)) throw new Error(`Formato no permitido: ${file.name}`);
    if (file.size <= 0 || file.size > 8 * 1024 * 1024) throw new Error(`La fotografía ${file.name} supera 8 MB o está vacía.`);
    const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const randomId = globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const path = `${state.business.id}/${productId}/${randomId}.${ext}`;
    const {error:uploadError}=await bdSupabase.storage.from("bd-catalogos").upload(path,file,{contentType:file.type,upsert:false});
    if(uploadError)throw uploadError;
    const {error:registerError}=await bdSupabase.rpc("bd_catalogo_imagen_registrar",{
      p_negocio_id:state.business.id,
      p_producto_id:productId,
      p_ruta_storage:path,
      p_texto_alternativo:altText || file.name,
      p_es_principal:!mainAssigned
    });
    if(registerError){await bdSupabase.storage.from("bd-catalogos").remove([path]);throw registerError;}
    mainAssigned=true;
  }
}

async function tenantCatalogHandleSubmit(form) {
  const kind=form.dataset.tcForm;
  const button=form.querySelector('button[type="submit"]');
  if(button)button.disabled=true;
  try {
    const values=Object.fromEntries(new FormData(form).entries());
    const businessId=state.business?.id;
    if(!businessId)throw new Error("No hay un negocio activo.");

    if(kind === "product"){
      const productId=form.dataset.id || null;
      const photos=form.elements.namedItem("fotos").files;
      const datos={
        nombre:String(values.nombre||"").trim(),
        categoria_id:values.categoria_id || null,
        precio:Number(values.precio||0),
        precio_mayoreo:values.precio_mayoreo===""?null:Number(values.precio_mayoreo),
        minimo_mayoreo:values.minimo_mayoreo===""?null:Number(values.minimo_mayoreo),
        unidad_medida:String(values.unidad_medida||"pieza").trim(),
        sku:String(values.sku||"").trim(),
        codigo_barras:String(values.codigo_barras||"").trim(),
        descripcion:String(values.descripcion||"").trim()
      };
      const {data:productIdSaved,error}=await bdSupabase.rpc("bd_catalogo_guardar_producto",{p_negocio_id:businessId,p_producto_id:productId,p_datos:datos});
      if(error)throw error;
      if(!productIdSaved)throw new Error("El servidor no confirmó el producto.");
      if(photos?.length){
        const existing=(tenantCatalogPanel?.productos||[]).find(p=>p.id===productIdSaved)?.imagenes||[];
        await tenantCatalogUploadPhotos(productIdSaved,photos,values.texto_alternativo||"",existing.some(i=>i.es_principal));
      }
      await tenantCatalogLoad();notify(productId?"Producto actualizado.":"Producto agregado.");return;
    }

    if(kind === "category"){
      const {data,error}=await bdSupabase.rpc("bd_catalogo_guardar_categoria",{
        p_negocio_id:businessId,p_categoria_id:form.dataset.id||null,
        p_datos:{nombre:String(values.nombre||"").trim(),descripcion:String(values.descripcion||"").trim(),orden:Number(values.orden||0)}
      });
      if(error)throw error;if(!data)throw new Error("El servidor no confirmó la categoría.");
      await tenantCatalogLoad();notify(form.dataset.id?"Categoría actualizada.":"Categoría agregada.");return;
    }

    if(kind === "settings"){
      values.mostrar_precios=form.elements.namedItem("mostrar_precios").checked;
      const {data,error}=await bdSupabase.rpc("bd_catalogo_guardar_configuracion",{p_negocio_id:businessId,p_datos:values});
      if(error)throw error;if(!data?.ok)throw new Error("El servidor no confirmó la configuración.");
      await tenantCatalogLoad();notify("Configuración del catálogo guardada.");return;
    }

    if(kind === "promotion"){
      const productSelect=form.elements.namedItem("productos");
      const productIds=Array.from(productSelect.selectedOptions).map(option=>option.value);
      const toIso=value=>value?new Date(value).toISOString():null;
      const datos={
        codigo:String(values.codigo||"").trim(),
        nombre:String(values.nombre||"").trim(),
        tipo_promocion:values.tipo_promocion,
        valor:values.valor===""?null:Number(values.valor),
        compra_minima:values.compra_minima===""?0:Number(values.compra_minima),
        descuento_maximo:values.descuento_maximo===""?null:Number(values.descuento_maximo),
        fecha_inicio:toIso(values.fecha_inicio),
        fecha_fin:toIso(values.fecha_fin),
        limite_usos_total:values.limite_usos_total===""?null:Number(values.limite_usos_total),
        limite_usos_cliente:values.limite_usos_cliente===""?null:Number(values.limite_usos_cliente),
        descripcion:String(values.descripcion||"").trim(),
        combinable:form.elements.namedItem("combinable").checked,
        estado:values.estado || "borrador",
        dias_semana:[],
        productos:productIds
      };
      const {data,error}=await bdSupabase.rpc("bd_catalogo_promocion_guardar",{p_negocio_id:businessId,p_promocion_id:form.dataset.id||null,p_datos:datos});
      if(error)throw error;if(!data)throw new Error("El servidor no confirmó la promoción.");
      await tenantCatalogLoad();notify(form.dataset.id?"Promoción actualizada.":"Promoción creada.");return;
    }
  } finally {
    if(button && button.isConnected)button.disabled=false;
  }
}

const platformBurger2Preset =
  new URLSearchParams(window.location.search).get("alta") === "burger2";

const platformDraft = {
  nombre_comercial: platformBurger2Preset ? "LA RUSTI-K BURGER 2" : "",
  razon_social: "",
  rfc: "",
  giro_comercial: platformBurger2Preset ? "Restaurante" : "",
  responsable: platformBurger2Preset ? "Responsable LA RUSTI-K BURGER 2" : "",
  telefono: "",
  correo: platformBurger2Preset ? "rodrigo.maldonado.photographer@gmail.com" : "",
  domicilio: "",
  propietario_correo: platformBurger2Preset ? "rodrigo.maldonado.photographer@gmail.com" : "",
  propietario_nombre: platformBurger2Preset ? "Titular LA RUSTI-K BURGER 2" : "",
  repositorio_url: platformBurger2Preset ? "https://github.com/Ventas-Javier-Maldonado/LA-RUSTI-K-BURGUER2" : "",
  modulos: ["catalogos", "inventario", "caja_ventas", "compras", "mesas_pedidos", "entregas"],
  verificaciones: {}
};

if (platformBurger2Preset) {
  const cleanUrl = new URL(window.location.href);
  cleanUrl.searchParams.delete("alta");
  window.history.replaceState(
    window.history.state,
    "",
    cleanUrl.pathname + cleanUrl.search + cleanUrl.hash
  );
}

let platformStage = 1;
let platformResult = null;
let platformSubmitting = false;
let platformNotice = { message: "", error: false };

function installPlatformAdminStyles() {
  if ($("platformAdminStyles")) return;

  const style = document.createElement("style");
  style.id = "platformAdminStyles";

  style.textContent = `
    #platformAdminView {
      min-height: 100vh;
      padding: 28px;
      background: #f4f6fa;
      color: #202b3c;
      font-family: inherit;
    }

    .pa-shell {
      max-width: 1180px;
      margin: 0 auto;
    }

    .pa-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 30px;
    }

    .pa-top h1 {
      margin: 0;
      font-size: 27px;
    }

    .pa-top p {
      margin: 7px 0 0;
      color: #68758a;
    }

    .pa-top-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
    }

    .pa-back {
      border: 1px solid #d8deea;
      background: #fff;
      color: #34445d;
      border-radius: 9px;
      padding: 11px 16px;
      cursor: pointer;
    }

    .pa-steps {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 22px;
    }

    .pa-step {
      padding: 15px;
      border: 1px solid #dce2ec;
      border-radius: 12px;
      background: #fff;
      color: #68758a;
      text-align: left;
    }

    .pa-step.active {
      border-color: #536bd5;
      background: #eef1ff;
      color: #344bb2;
    }

    .pa-step strong {
      display: block;
      margin-bottom: 5px;
    }

    .pa-card {
      padding: 26px;
      border: 1px solid #e0e5ee;
      border-radius: 15px;
      background: #fff;
      box-shadow: 0 5px 22px rgba(30, 45, 75, .045);
    }

    .pa-card h2 {
      margin: 0 0 8px;
      font-size: 21px;
    }

    .pa-description {
      margin: 0 0 24px;
      color: #68758a;
      line-height: 1.5;
    }

    .pa-fields {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
    }

    .pa-field {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }

    .pa-field.full {
      grid-column: 1 / -1;
    }

    .pa-field label {
      font-size: 13px;
      font-weight: 650;
      color: #34445d;
    }

    .pa-field input,
    .pa-field select,
    .pa-field textarea {
      width: 100%;
      min-height: 43px;
      padding: 10px 12px;
      border: 1px solid #d6ddea;
      border-radius: 8px;
      background: #fff;
      color: #202b3c;
      font: inherit;
    }

    .pa-field textarea {
      min-height: 90px;
      resize: vertical;
    }

    .pa-checks {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .pa-check {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 14px;
      border: 1px solid #e0e5ee;
      border-radius: 9px;
      line-height: 1.4;
    }

    .pa-check input {
      margin-top: 3px;
    }

    .pa-note {
      margin-top: 20px;
      padding: 14px;
      border-radius: 9px;
      background: #f3f5fa;
      color: #59677d;
      font-size: 13px;
      line-height: 1.5;
    }

    .pa-actions {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin-top: 26px;
      padding-top: 20px;
      border-top: 1px solid #e8ebf1;
    }

    .pa-primary,
    .pa-secondary {
      min-height: 43px;
      padding: 10px 18px;
      border: 0;
      border-radius: 8px;
      cursor: pointer;
      font: inherit;
      font-weight: 650;
    }

    .pa-primary {
      background: #4059c7;
      color: #fff;
    }

    .pa-secondary {
      background: #edf0f6;
      color: #34445d;
    }

    .pa-primary:disabled {
      opacity: .5;
      cursor: not-allowed;
    }

    .pa-summary {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }

    .pa-summary-item {
      padding: 13px;
      border: 1px solid #e3e8f0;
      border-radius: 9px;
      overflow-wrap: anywhere;
    }

    .pa-summary-item small {
      display: block;
      margin-bottom: 5px;
      color: #748097;
    }

    .pa-summary-item strong {
      font-size: 14px;
    }

    .pa-feedback {
      margin: 14px 0;
      padding: 12px 14px;
      border: 1px solid #c9dfd1;
      border-radius: 9px;
      background: #eef8f1;
      color: #245b3b;
      font-size: 14px;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }

    .pa-feedback[hidden] {
      display: none;
    }

    .pa-feedback.error {
      border-color: #efcaca;
      background: #fff1f1;
      color: #9d2929;
    }

    .pa-status {
      display: inline-block;
      padding: 6px 10px;
      border-radius: 20px;
      background: #fff3d8;
      color: #8a641b;
      font-size: 12px;
      font-weight: 700;
    }

    @media (max-width: 700px) {
      #platformAdminView {
        padding: 16px;
      }

      .pa-top {
        align-items: flex-start;
        flex-direction: column;
      }

      .pa-steps {
        grid-template-columns: repeat(2, 1fr);
      }

      .pa-fields,
      .pa-checks,
      .pa-summary {
        grid-template-columns: 1fr;
      }

      .pa-card {
        padding: 18px;
      }
    }
  `;

  document.head.appendChild(style);
}

function platformReadFields() {
  const root = $("platformAdminView");
  if (!root) return;

  root.querySelectorAll("[data-pa-field]").forEach(input => {
    platformDraft[input.dataset.paField] = input.value.trim();
  });

  // La aplicación se entrega completa: no se eligen módulos por negocio.
  platformDraft.modulos = ["catalogos", "inventario", "caja_ventas", "compras", "mesas_pedidos", "entregas"];

  /*
   * Las verificaciones también se conservan al cambiar de etapa
   * cuando sus casillas no están presentes en el DOM.
   */
  const checkInputs = root.querySelectorAll("[data-pa-check]");

  if (checkInputs.length) {
    const checks = {};

    checkInputs.forEach(input => {
      checks[input.dataset.paCheck] = input.checked;
    });

    platformDraft.verificaciones = checks;
  }
}

function platformField(key, label, type = "text", full = false) {
  const value = safe(platformDraft[key] || "");
  const required = [
    "nombre_comercial",
    "responsable",
    "correo",
    "propietario_nombre",
    "propietario_correo",
    "repositorio_url"
  ].includes(key);

  return `
    <div class="pa-field ${full ? "full" : ""}">
      <label for="pa-${key}">${label}</label>
      <input
        id="pa-${key}"
        name="${key}"
        type="${type}"
        value="${value}"
        data-pa-field="${key}"
        ${required ? "required" : ""}
      >
    </div>
  `;
}

function platformStageContent() {
  if (platformStage === 1) {
    return `
      <h2>Alta de negocio</h2>
      <p class="pa-description">
        Registra la información general y comercial del negocio.
      </p>

      <div class="pa-fields">
        ${platformField("nombre_comercial", "Nombre comercial")}
        ${platformField("razon_social", "Razón social")}
        ${platformField("rfc", "RFC")}
        <div class="pa-field">
          <label for="pa-giro_comercial">Giro comercial</label>
          <select id="pa-giro_comercial" data-pa-field="giro_comercial" required aria-required="true">
            <option value="">Selecciona el giro</option>
            ${["Alimentos y bebidas", "Comercio", "Servicios", "Restaurante", "Dulcería", "Otro"].map(x =>
              `<option value="${safe(x)}" ${platformDraft.giro_comercial === x ? "selected" : ""}>${safe(x)}</option>`
            ).join("")}
          </select>
        </div>
        ${platformField("responsable", "Responsable del negocio")}
        ${platformField("telefono", "Teléfono", "tel")}
        ${platformField("correo", "Correo de contacto", "email")}
        ${platformField("domicilio", "Domicilio", "text", true)}
      </div>

      <div class="pa-note">
        Al terminar el registro, el negocio quedará activo inmediatamente.
        La instalación y mensualidad se registrarán para seguimiento de cobro.
      </div>
    `;
  }

  if (platformStage === 2) {
    return `
      <h2>Propietario y acceso a la aplicación</h2>
      <p class="pa-description">
        Identifica a la persona responsable que recibirá su acceso personal.
        Todos los negocios reciben la aplicación completa desde el alta.
      </p>

      <div class="pa-fields">
        ${platformField("propietario_nombre", "Nombre del propietario")}
        ${platformField("propietario_correo", "Correo de acceso", "email")}
        ${platformField("repositorio_url", "Repositorio GitHub de la aplicación", "url", true)}
      </div>

      <div class="pa-note">
        Se enviará una invitación al correo del propietario para que establezca
        su acceso. Nunca se solicita ni se almacena su contraseña aquí.
      </div>

      <div class="pa-note">
        El repositorio GitHub quedará guardado en la ficha de este negocio.
        Captura el enlace HTTPS directo al repositorio de la aplicación.
      </div>

      <div class="pa-note">
        Incluye Catálogos, Inventario, Compras, Mesas, Pedidos, Caja,
        Entregas, Finanzas, Clientes, Recetas, Promociones y Reportes.
        Los empleados recibirán permisos individuales dentro de su negocio.
      </div>
    `;
  }

  if (platformStage === 3) {
    const checks = [
      ["espacio", "Espacio único disponible y correctamente identificado"],
      ["propietario", "Propietario identificado y validado"],
      ["membresia", "Membresía del propietario prevista"],
      ["funciones", "Aplicación completa y funciones habilitadas"],
      ["aislamiento", "Aislamiento entre negocios y seguridad RLS revisados"]
    ];

    return `
      <h2>Verificación</h2>
      <p class="pa-description">
        Marca cada revisión únicamente cuando exista evidencia de que fue
        comprobada. Estas marcas son una lista de trabajo, no una validación
        automática de Supabase.
      </p>

      <div class="pa-checks">
        ${checks.map(([key, label]) => `
          <label class="pa-check">
            <input
              type="checkbox"
              data-pa-check="${key}"
              ${platformDraft.verificaciones[key] ? "checked" : ""}
            >
            <span>${label}</span>
          </label>
        `).join("")}
      </div>

      <div class="pa-note">
        La comprobación técnica definitiva requiere consultar las relaciones,
        permisos y políticas reales del servidor.
      </div>
    `;
  }

  const entries = [
    ["Nombre comercial", platformDraft.nombre_comercial],
    ["Razón social", platformDraft.razon_social],
    ["RFC", platformDraft.rfc],
    ["Giro", platformDraft.giro_comercial],
    ["Responsable", platformDraft.responsable],
    ["Teléfono", platformDraft.telefono],
    ["Correo del negocio", platformDraft.correo],
    ["Domicilio", platformDraft.domicilio],
    ["Propietario", platformDraft.propietario_nombre],
    ["Correo de acceso", platformDraft.propietario_correo],
    ["Repositorio GitHub", platformDraft.repositorio_url],
    ["Aplicación incluida", "Todas las funciones disponibles"]
  ];

  return `
    <h2>Revisión final</h2>
    <p class="pa-description">
      Revisa la información antes de conectar las operaciones del servidor.
    </p>

    <div class="pa-summary">
      ${entries.map(([label, value]) => `
        <div class="pa-summary-item">
          <small>${safe(label)}</small>
          <strong>${safe(value || "—")}</strong>
        </div>
      `).join("")}
    </div>

    <div class="pa-note">
      ${platformResult ? `
        <span class="pa-status">Negocio activo</span>
        <p>Registro completado. Espacio privado asignado: <strong>${safe(platformResult.negocio?.espacio_codigo || "—")}</strong>.</p>
        <p>${platformResult.propietario?.invitacion_enviada ? "Invitación enviada a" : "Cuenta existente vinculada:"} <strong>${safe(platformResult.propietario?.correo || "")}</strong>.</p>
        ${platformResult.negocio?.perfil_reactivado ? "<p>El perfil global del titular fue reactivado para esta nueva alta. Las membresías y permisos de otros negocios conservan su estado independiente.</p>" : ""}
        <p>Instalación: $1,350.00 · Mensualidad: $157.00 · Estado de instalación: pendiente de cobro.</p>
        <p>ID del negocio: ${safe(platformResult.negocio?.negocio_id || "—")}</p>
        <button class="pa-secondary" type="button" data-pa-action="new">Registrar otro negocio</button>
      ` : `
        <span class="pa-status">Listo para registrar y activar</span>
        <p>Al confirmar, se creará el negocio, se asignará un espacio, se invitará al propietario, se otorgará el rol administrador y se habilitarán los módulos elegidos.</p>
        <p>El negocio quedará activo desde este registro. El pago de instalación se seguirá por separado.</p>
      `}
    </div>
  `;
}


async function bdMasterVerifyForBusinessRegistration() {
  const { data: factors, error: factorsError } =
    await bdSupabase.auth.mfa.listFactors();

  if (factorsError) throw factorsError;

  const factor = (factors?.totp || []).find(item => item.status === "verified");

  if (!factor) {
    throw new Error(
      "La cuenta maestra no tiene un autenticador TOTP verificado. No se puede registrar el negocio."
    );
  }

  while (true) {
    const { data: challenge, error: challengeError } =
      await bdSupabase.auth.mfa.challenge({ factorId: factor.id });

    if (challengeError) throw challengeError;

    const result = await new Promise(resolve => {
      const overlay = document.createElement("div");
      overlay.id = "bdBusinessMfaOverlay";
      overlay.style.cssText = "position:fixed;inset:0;z-index:100000;display:grid;place-items:center;padding:20px;background:rgba(15,23,42,.62)";
      overlay.innerHTML = `
        <form id="bdBusinessMfaForm" style="width:min(100%,420px);padding:26px;border-radius:16px;background:#fff;color:#202b3c;box-shadow:0 18px 60px rgba(0,0,0,.25)">
          <h2 style="margin:0 0 8px">Confirmación de seguridad</h2>
          <p style="margin:0 0 18px;color:#5b6678">Abre Google Authenticator e introduce el código vigente para autorizar esta alta.</p>
          <label for="bdBusinessMfaCode" style="display:block;margin-bottom:7px;font-weight:600">Código de 6 dígitos</label>
          <input id="bdBusinessMfaCode" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required style="box-sizing:border-box;width:100%;padding:13px;border:1px solid #cbd5e1;border-radius:9px;font:inherit;letter-spacing:.18em">
          <p id="bdBusinessMfaError" role="alert" style="min-height:20px;color:#b42318;font-size:13px"></p>
          <div style="display:flex;justify-content:flex-end;gap:10px">
            <button id="bdBusinessMfaCancel" type="button" style="padding:10px 15px;border:0;border-radius:8px;background:#edf0f6">Cancelar</button>
            <button type="submit" style="padding:10px 15px;border:0;border-radius:8px;background:#4059c7;color:#fff;font-weight:650">Verificar y registrar</button>
          </div>
        </form>
      `;

      document.body.appendChild(overlay);
      const form = overlay.querySelector("#bdBusinessMfaForm");
      const input = overlay.querySelector("#bdBusinessMfaCode");

      overlay.querySelector("#bdBusinessMfaCancel").addEventListener("click", () => {
        overlay.remove();
        resolve(null);
      });

      form.addEventListener("submit", event => {
        event.preventDefault();
        const value = input.value.trim();
        if (!/^[0-9]{6}$/.test(value)) {
          overlay.querySelector("#bdBusinessMfaError").textContent =
            "Escribe los 6 dígitos del autenticador.";
          return;
        }
        resolve({ value, overlay });
      });

      input.focus();
    });

    if (!result) {
      throw new Error("Alta cancelada. No se registró ningún negocio.");
    }

    try {
      const { error: verifyError } = await bdSupabase.auth.mfa.verify({
        factorId: factor.id,
        challengeId: challenge.id,
        code: result.value
      });

      if (verifyError) throw verifyError;

      const { data: assurance, error: assuranceError } =
        await bdSupabase.auth.mfa.getAuthenticatorAssuranceLevel();

      if (assuranceError) throw assuranceError;

      if (assurance.currentLevel !== "aal2") {
        throw new Error("No se confirmó el nivel de seguridad AAL2.");
      }

      result.overlay.remove();
      bdMasterVerified = true;
      return true;
    } catch (error) {
      result.overlay.remove();
      notify(
        error.message || "El código no fue aceptado. Intenta con el código vigente.",
        true
      );
    }
  }
}


async function bdEnsureMasterTotp() {
  let { data: secure, error } =
    await bdSupabase.rpc("bd_es_admin_maestro_seguro");
  if (error) throw error;
  if (secure === true) return true;

  await bdMasterVerifyForBusinessRegistration();

  ({ data: secure, error } =
    await bdSupabase.rpc("bd_es_admin_maestro_seguro"));
  if (error) throw error;
  if (secure !== true) {
    throw new Error("La base de datos no confirmó la verificación TOTP reciente.");
  }
  return true;
}


async function bdMasterCancelTestBusinesses() {
  const targets = [
    {
      id: "92a1f2a5-ee90-4e93-9d24-d6f7cf9cdc32",
      name: "PRUEBA BOVEDA A"
    },
    {
      id: "40cecf0e-8d3f-47ea-a69a-1635e8280d26",
      name: "prueba boveda b"
    }
  ];

  const confirmed = window.confirm(
    "Se cancelarán estos dos negocios de prueba:\n\n" +
    "• PRUEBA BOVEDA A\n" +
    "• prueba boveda b\n\n" +
    "Se conservarán las cuentas de correo, usuarios de Auth y el historial. " +
    "Se desactivarán los negocios, sus membresías y módulos, y se liberarán sus espacios.\n\n" +
    "¿Confirmas la cancelación?"
  );

  if (!confirmed) return;

  const { data: isMaster, error: masterError } =
    await bdSupabase.rpc("bd_admin_es_cuenta_maestra");

  if (masterError) throw masterError;
  if (isMaster !== true) {
    throw new Error("La sesión actual no corresponde a la cuenta maestra.");
  }

  const { data: factors, error: factorsError } =
    await bdSupabase.auth.mfa.listFactors();

  if (factorsError) throw factorsError;

  const factor = (factors?.totp || []).find(item => item.status === "verified");

  if (!factor) {
    throw new Error("No hay un autenticador TOTP verificado en la cuenta maestra.");
  }

  const { data: challenge, error: challengeError } =
    await bdSupabase.auth.mfa.challenge({ factorId: factor.id });

  if (challengeError) throw challengeError;

  const code = window.prompt(
    "Confirma la cancelación con el código vigente de 6 dígitos de tu autenticador."
  );

  if (!code || !/^[0-9]{6}$/.test(code.trim())) {
    throw new Error("Cancelación detenida: el código TOTP no se proporcionó correctamente.");
  }

  const { error: verifyError } = await bdSupabase.auth.mfa.verify({
    factorId: factor.id,
    challengeId: challenge.id,
    code: code.trim()
  });

  if (verifyError) throw verifyError;

  const { data: assurance, error: assuranceError } =
    await bdSupabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (assuranceError) throw assuranceError;

  if (assurance.currentLevel !== "aal2") {
    throw new Error("Supabase no confirmó el nivel de seguridad AAL2.");
  }

  const { data: secureMaster, error: secureError } =
    await bdSupabase.rpc("bd_es_admin_maestro_seguro");

  if (secureError) throw secureError;
  if (secureMaster !== true) {
    throw new Error("La verificación TOTP reciente no fue reconocida por la base de datos.");
  }

  const results = [];

  for (const target of targets) {
    const { data, error } = await bdSupabase.rpc("bd_admin_cancelar_alta", {
      p_negocio_id: target.id,
      p_motivo: "Negocio de prueba retirado por la cuenta maestra. Se conservan íntegramente las cuentas de correo, usuarios de Auth y el historial."
    });

    if (error) {
      const completed = results.map(item => item.name).join(", ");
      throw new Error(
        (completed
          ? "Cancelación parcial. Ya se canceló: " + completed + ". "
          : "No se canceló ningún negocio. ") +
        "No se pudo cancelar " + target.name + ": " + error.message
      );
    }

    if (data?.ok !== true || data?.datos_operativos_conservados !== true) {
      throw new Error("La función no confirmó la conservación de datos para " + target.name + ".");
    }

    results.push(target);
  }

  notify("Los dos negocios de prueba fueron cancelados. Las cuentas de correo y los usuarios de Auth se conservaron.");
  return results;
}

function renderPlatformAdmin() {
  const root = $("platformAdminView");
  if (!root) return;

  const steps = [
    "Alta de negocio",
    "Propietario y módulos",
    "Verificación",
    "Revisión final"
  ];

  root.innerHTML = `
    <div class="pa-shell">
      <header class="pa-top">
        <div>
          <h1>Administración central</h1>
          <p>Control de registros, espacios, permisos y activación de negocios.</p>
        </div>
        <div class="pa-top-actions">
          <button class="pa-secondary" type="button" data-pa-action="catalogs">
            Administrar catálogos
          </button>
          <button class="pa-secondary" type="button" data-pa-action="emergency">
            Consola de emergencias
          </button>
          <button class="pa-secondary" type="button" data-pa-action="cancel-test-businesses">
            Retirar negocios de prueba
          </button>
          <button class="pa-back" type="button" data-pa-action="exit">
            ← Regresar al portal
          </button>
          <button class="pa-secondary" type="button" data-pa-action="logout">
            Cerrar sesión
          </button>
        </div>
      </header>

      <nav class="pa-steps" aria-label="Etapas del alta">
        ${steps.map((label, index) => `
          <div class="pa-step ${platformStage === index + 1 ? "active" : ""}">
            <strong>${index + 1}. ${label}</strong>
            <span>${platformStage > index + 1 ? "Revisada" : platformStage === index + 1 ? "En curso" : "Pendiente"}</span>
          </div>
        `).join("")}
      </nav>

      <p class="pa-feedback ${platformNotice.error ? "error" : ""}" role="status" aria-live="polite" ${platformNotice.message ? "" : "hidden"}>${safe(platformNotice.message)}</p>

      <section class="pa-card">
        ${platformStageContent()}

        <div class="pa-actions">
          <button
            class="pa-secondary"
            type="button"
            data-pa-action="previous"
            ${platformStage === 1 ? "disabled" : ""}
          >Anterior</button>

          ${
            platformStage < 4
              ? `<button class="pa-primary" type="button" data-pa-action="next">Continuar</button>`
              : `<button class="pa-primary" type="button" data-pa-action="finish" ${platformSubmitting || platformResult ? "disabled" : ""}>${platformSubmitting ? "Registrando…" : platformResult ? "Registro completado" : "Registrar y activar negocio"}</button>`
          }
        </div>
      </section>

      <section class="pa-card" style="margin-top:18px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
          <div>
            <h2>Autorizaciones de acceso</h2>
            <p>Revisa y autoriza propietarios de negocios registrados. Cada aprobación requiere tu código TOTP.</p>
          </div>
          <button class="pa-primary" type="button" data-pa-action="load-access-requests">Consultar solicitudes</button>
        </div>
        <div id="bdAccessRequests" style="margin-top:18px">
          <p class="muted">Pulsa “Consultar solicitudes” para revisar las solicitudes pendientes.</p>
        </div>
      </section>
    </div>
  `;

  if (bdMasterVerified) {
    bdRenderAccessRequests(true);
  }
}

async function bdRenderAccessRequests(verified = false) {
  const target = $("bdAccessRequests");
  if (!target) return;
  target.innerHTML = '<p class="muted">Validando cuenta maestra y consultando solicitudes…</p>';
  try {
    if (!verified) await bdEnsureMasterTotp();
    const { data, error } = await bdSupabase.rpc("bd_admin_listar_solicitudes_acceso");
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    if (!rows.length) {
      target.innerHTML = '<p class="muted">No hay solicitudes pendientes.</p>';
      return;
    }
    target.innerHTML = rows.map(row => `
      <article style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:16px 0;border-top:1px solid #dbe2ea">
        <div>
          <strong>${safe(row.nombre_comercial)}</strong>
          <p style="margin:5px 0;color:#64748b">${safe(row.correo_propietario)}</p>
          <small style="color:#64748b">Solicitada: ${safe(dateTime(row.solicitado_en))}</small>
        </div>
        <button class="pa-primary" type="button" data-pa-action="approve-access-request" data-id="${safe(row.solicitud_id)}" data-business="${safe(row.nombre_comercial)}">Autorizar acceso</button>
      </article>
    `).join("");
  } catch (error) {
    target.innerHTML = `<p style="color:#b42318">${safe(error.message || "No fue posible consultar las solicitudes.")}</p>`;
  }
}

function showPlatformAdmin(options = {}) {
  if (!bdMasterIdentityVerified) {
    bdIniciarAccesoMaestro().catch(error => {
      notify(error.message || "No fue posible validar la cuenta maestra.", true);
    });
    return;
  }

  installPlatformAdminStyles();

  let root = $("platformAdminView");

  if (!root) {
    root = document.createElement("main");
    root.id = "platformAdminView";
    document.body.appendChild(root);

    root.addEventListener("click", async event => {
      const button = event.target.closest("[data-pa-action]");
      if (!button) return;

      const action = button.dataset.paAction;

      if (action === "load-access-requests") {
        button.disabled = true;
        try {
          await bdRenderAccessRequests();
        } finally {
          button.disabled = false;
        }
        return;
      }

      if (action === "approve-access-request") {
        const requestId = button.dataset.id;
        const businessName = button.dataset.business || "este negocio";
        if (!requestId || !window.confirm(`¿Autorizar el acceso a ${businessName}?`)) return;
        button.disabled = true;
        button.textContent = "Verificando…";
        try {
          await bdEnsureMasterTotp();
          const { data, error } = await bdSupabase.rpc(
            "bd_admin_aprobar_solicitud_acceso",
            { p_solicitud_id: requestId }
          );
          if (error) throw error;
          if (data?.ok !== true || data?.estado !== "aprobada") {
            throw new Error("El servidor no confirmó la autorización.");
          }
          notify(`Acceso autorizado para ${businessName}.`);
          await bdRenderAccessRequests(true);
        } catch (error) {
          notify(error.message || "No fue posible autorizar el acceso.", true);
          button.disabled = false;
          button.textContent = "Autorizar acceso";
        }
        return;
      }

      if (action === "logout") {
        button.disabled = true;
        button.textContent = "Cerrando sesión…";
        try {
          await bdCerrarSesion();
          window.location.reload();
        } catch (error) {
          button.disabled = false;
          button.textContent = "Cerrar sesión";
          notify(error.message || "No fue posible cerrar la sesión.", true);
        }
        return;
      }

      if (action === "exit") {
        showMainPortal({ replaceHistory: true });
        return;
      }

      if (action === "catalogs") {
        await showPlatformCatalogs();
        return;
      }

      if (action === "emergency") {
        try {
          await bdMasterShowEmergencyConsole();
        } catch (error) {
          notify(error.message || "No fue posible abrir la consola de emergencias.", true);
        }
        return;
      }

      if (action === "cancel-test-businesses") {
        button.disabled = true;
        button.textContent = "Verificando y cancelando…";
        try {
          await bdMasterCancelTestBusinesses();
          button.textContent = "Negocios de prueba retirados";
        } catch (error) {
          notify(error.message || "No fue posible cancelar los negocios de prueba.", true);
          button.disabled = false;
          button.textContent = "Retirar negocios de prueba";
        }
        return;
      }

      if (action === "new") {
        Object.keys(platformDraft).forEach(key => {
          platformDraft[key] = key === "modulos" ? [] : key === "verificaciones" ? {} : "";
        });
        platformResult = null;
        platformSubmitting = false;
        platformNotice = { message: "Formulario nuevo listo. Completa las cuatro etapas para registrar el negocio.", error: false };
        platformStage = 1;
        renderPlatformAdmin();
        return;
      }

      platformReadFields();

      if (action === "previous") {
        platformStage = Math.max(1, platformStage - 1);
        renderPlatformAdmin();
        return;
      }

      if (action === "next") {
        const required = root.querySelectorAll("[required]");
        for (const input of required) {
          if (!input.value.trim() || !input.checkValidity()) {
            input.reportValidity();
            return;
          }
        }

        // Las casillas de verificación son una lista de trabajo informativa.
        // No bloquean la navegación ni sustituyen las validaciones del servidor.

        platformStage = Math.min(4, platformStage + 1);
        renderPlatformAdmin();
        return;
      }

      if (action === "finish") {
        if (platformSubmitting || platformResult) return;

        const requiredFields = [
          "nombre_comercial",
          "responsable",
          "correo",
          "giro_comercial",
          "propietario_nombre",
          "propietario_correo",
          "repositorio_url"
        ];

        const missing = requiredFields.find(key => !String(platformDraft[key] || "").trim());
        if (missing) {
          notify("Falta completar un dato obligatorio del alta.", true);
          platformStage = missing.startsWith("propietario_") ? 2 : 1;
          renderPlatformAdmin();
          return;
        }

        const confirmText = `Se registrará y ACTIVARÁ ${platformDraft.nombre_comercial}.\n\nPropietario: ${platformDraft.propietario_correo}.\nRepositorio GitHub: ${platformDraft.repositorio_url}.\n\nInstalación: $1,350.00 (pendiente de cobro).\nMensualidad: $157.00.\n\n¿Confirmas el alta?`;
        if (!window.confirm(confirmText)) {
          platformNotice = { message: "Alta cancelada. No se creó ningún negocio.", error: false };
          renderPlatformAdmin();
          return;
        }

        platformSubmitting = true;
        platformNotice = { message: "Solicitud iniciada. Esperando tu confirmación de seguridad TOTP…", error: false };
        renderPlatformAdmin();

        try {
          await bdMasterVerifyForBusinessRegistration();

          const { data, error } = await bdSupabase.functions.invoke(
            "bd-admin-registrar-negocio",
            {
              body: {
                ...platformDraft,
                modulos: platformDraft.modulos
              }
            }
          );

          if (error) {
            let message = error.message || "No fue posible registrar el negocio.";
            try {
              const details = await error.context?.json();
              if (details?.error) message = details.error;
            } catch (_) {}
            throw new Error(message);
          }

          if (!data?.ok) {
            throw new Error(data?.error || "El servidor no confirmó el registro.");
          }

          platformResult = data;
          platformSubmitting = false;
          platformNotice = { message: `REGISTRO CONFIRMADO. Negocio: ${data.negocio?.nombre_comercial || platformDraft.nombre_comercial}. ID: ${data.negocio?.negocio_id || "no devuelto"}.`, error: false };
          notify("Negocio registrado y activado correctamente.");
          renderPlatformAdmin();
        } catch (error) {
          const message = error.message || "No se pudo completar el alta.";
          platformNotice = { message: `NO SE REGISTRÓ EL NEGOCIO: ${message}`, error: true };
          notify(message, true);
          platformSubmitting = false;
          renderPlatformAdmin();
        } finally {
          platformSubmitting = false;
        }
      }
    });
  }

  if (!options.fromHistory) {
    window.history.pushState({
      ...(window.history.state || {}),
      bdPortal: true,
      bdModule: "admin"
    }, "", window.location.href);
  }

  if ($("portalView")) $("portalView").hidden = true;
  if ($("loginView")) $("loginView").hidden = true;
  if ($("appView")) $("appView").hidden = true;
  if ($("view-expedientes")) $("view-expedientes").hidden = true;
  if ($("platformCatalogsView")) $("platformCatalogsView").hidden = true;
  root.hidden = false;

  renderPlatformAdmin();
}
