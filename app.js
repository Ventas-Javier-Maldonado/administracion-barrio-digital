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

  /* No existe todavía una RPC/permiso de auditoría general confirmado. */
  setHidden('[data-view="activity"]', true);
  setHidden('[data-view="users"]', !canSeeEmployees);
  setHidden('[data-view="businesses"]', state.businesses.length === 0);

  setHidden('[data-action="new-product"]', !state.permissions["inventario.editar"]);
  setHidden('[data-action="new-category"]', !state.permissions["inventario.editar"]);
  setHidden('[data-action="new-movement"]', !state.permissions["inventario.movimientos"]);
  setHidden('[data-action="new-user"]', !state.permissions["empleados.asignar_roles"]);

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
  businesses: ["PLATAFORMA", "Negocios"]
};

function openView(name, options = {}) {
  if (!viewTitles[name]) return;

  const permissionByView = {
    products: ["inventario.ver", "inventario.editar", "inventario.movimientos"],
    categories: ["inventario.editar"],
    movements: ["inventario.ver", "inventario.movimientos"],
    activity: [],
    users: ["empleados.ver", "empleados.editar", "empleados.asignar_roles"],
    businesses: []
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

function newUser() {
  requirePermission("empleados.asignar_roles");

  const fields = [
    field("usuario_id", "ID del usuario ya registrado", "text", "", {
      required: true,
      full: true
    }),
    field("codigo_personal", "Código de personal", "text", "", {
      required: true
    }),
    field("puesto", "Puesto", "text", ""),
    field("rol_id", "ID del rol existente", "text", "", {
      required: true,
      full: true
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
      newUser();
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
let bdMasterDestination = "admin";
let bdMasterDestinationFromHistory = false;
let expedienteData = null;
let expedienteCurrentBusiness = null;

function hidePlatformAdminView() {
  const root = $("platformAdminView");
  if (root) root.hidden = true;
}

function showMainPortal(options = {}) {
  bdMasterVerified = false;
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
   RESTAURACIÓN DE SESIÓN
========================================= */

async function restoreSession() {
  const { data, error } = await bdSupabase.auth.getSession();

  if (error) throw error;

  if (!data.session) {
    showMainPortal();
    return;
  }

  await startApp();
}

/* =========================================
   INICIALIZACIÓN
========================================= */

(async function init() {
  try {
    const params = new URLSearchParams(
      window.location.search
    );

    const recovery = params.get("bd-recovery") === "1";

    if (recovery) {
      if ($("portalView")) {
        $("portalView").hidden = true;
      }

      if ($("appView")) {
        $("appView").hidden = true;
      }

      if ($("platformAdminView")) {
        $("platformAdminView").hidden = true;
      }

      if ($("loginView")) {
        $("loginView").hidden = false;
      }

      const { data, error } =
        await bdSupabase.auth.getSession();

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

    installMainPortal();
    await restoreSession();

  } catch (error) {
    console.error("Inicialización:", error);

    if ($("loginView")) {
      $("loginView").hidden = false;
    }

    if ($("appView")) {
      $("appView").hidden = true;
    }

    if ($("portalView")) {
      $("portalView").hidden = true;
    }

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
  ["portalView", "loginView", "appView", "platformAdminView", "view-expedientes"].forEach(id => { if ($(id)) $(id).hidden = true; });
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

const platformDraft = {
  nombre_comercial: "",
  razon_social: "",
  rfc: "",
  giro_comercial: "",
  responsable: "",
  telefono: "",
  correo: "",
  domicilio: "",
  propietario_correo: "",
  propietario_nombre: "",
  modulos: [],
  verificaciones: {}
};

let platformStage = 1;
let platformResult = null;
let platformSubmitting = false;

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

  const modules = [];

  root.querySelectorAll("[data-pa-module]:checked").forEach(input => {
    modules.push(input.value);
  });

  platformDraft.modulos = modules;

  const checks = {};

  root.querySelectorAll("[data-pa-check]").forEach(input => {
    checks[input.dataset.paCheck] = input.checked;
  });

  platformDraft.verificaciones = checks;
}

function platformField(key, label, type = "text", full = false) {
  const value = safe(platformDraft[key] || "");
  const required = [
    "nombre_comercial",
    "responsable",
    "correo",
    "propietario_nombre",
    "propietario_correo"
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
      <h2>Propietario y módulos solicitados</h2>
      <p class="pa-description">
        Identifica a la persona responsable que recibirá el acceso inicial
        de administración de su negocio. La selección de módulos es preliminar.
      </p>

      <div class="pa-fields">
        ${platformField("propietario_nombre", "Nombre del propietario")}
        ${platformField("propietario_correo", "Correo de acceso", "email")}
      </div>

      <div class="pa-note">
        Se enviará una invitación al correo del propietario para que establezca
        su acceso. Nunca se solicita ni se almacena su contraseña aquí.
      </div>

      <h3>Módulos solicitados</h3>
      <div class="pa-checks">
        ${[
          ["catalogos", "Catálogos"],
          ["inventario", "Inventario"],
          ["caja_ventas", "Caja y ventas"],
          ["compras", "Compras"],
          ["mesas_pedidos", "Mesas y pedidos"],
          ["entregas", "Entregas"]
        ].map(([value, label]) => `
          <label class="pa-check">
            <input
              type="checkbox"
              data-pa-module
              value="${value}"
              ${platformDraft.modulos.includes(value) ? "checked" : ""}
            >
            <span>${label}</span>
          </label>
        `).join("")}
      </div>

      <div class="pa-note">
        Los módulos seleccionados se guardarán como habilitados para este negocio.
        Cada negocio conservará sus propios datos y permisos.
      </div>
    `;
  }

  if (platformStage === 3) {
    const checks = [
      ["espacio", "Espacio único disponible y correctamente identificado"],
      ["propietario", "Propietario identificado y validado"],
      ["membresia", "Membresía del propietario prevista"],
      ["modulos", "Módulos solicitados y permisos revisados"],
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
    ["Módulos solicitados", platformDraft.modulos.join(", ") || "Pendientes de definir"]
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
        <p>Registro completado. Espacio asignado: <strong>${safe(platformResult.negocio?.espacio_codigo || "—")}</strong>.</p>
        <p>Invitación enviada a <strong>${safe(platformResult.propietario?.correo || "")}</strong>.</p>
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
          <button class="pa-secondary" type="button" data-pa-action="emergency">
            Consola de emergencias
          </button>
          <button class="pa-back" type="button" data-pa-action="exit">
            ← Regresar al portal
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
    </div>
  `;
}

function showPlatformAdmin(options = {}) {
  if (!bdMasterVerified) {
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

      if (action === "exit") {
        showMainPortal({ replaceHistory: true });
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

      if (action === "new") {
        Object.keys(platformDraft).forEach(key => {
          platformDraft[key] = key === "modulos" ? [] : key === "verificaciones" ? {} : "";
        });
        platformResult = null;
        platformSubmitting = false;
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
          "propietario_correo"
        ];

        const missing = requiredFields.find(key => !String(platformDraft[key] || "").trim());
        if (missing) {
          notify("Falta completar un dato obligatorio del alta.", true);
          platformStage = missing.startsWith("propietario_") ? 2 : 1;
          renderPlatformAdmin();
          return;
        }

        if (!platformDraft.modulos.length) {
          notify("Selecciona al menos un módulo.", true);
          platformStage = 2;
          renderPlatformAdmin();
          return;
        }

        const confirmText = `Se registrará y ACTIVARÁ ${platformDraft.nombre_comercial}.\n\nSe enviará invitación a ${platformDraft.propietario_correo}.\n\nInstalación: $1,350.00 (pendiente de cobro).\nMensualidad: $157.00.\n\n¿Confirmas el alta?`;
        if (!window.confirm(confirmText)) return;

        platformSubmitting = true;
        renderPlatformAdmin();

        try {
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
          notify("Negocio registrado y activado correctamente.");
          renderPlatformAdmin();
        } catch (error) {
          notify(error.message || "No se pudo completar el alta.", true);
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
  root.hidden = false;

  renderPlatformAdmin();
}
