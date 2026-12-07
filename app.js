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

  $("loginView").hidden = true;
  $("appView").hidden = false;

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

function showMainPortal(options = {}) {
  if (!options.fromHistory) {
    const portalState = {
      ...(window.history.state || {}),
      bdPortal: true,
      bdModule: "portal"
    };

    if (options.replaceHistory) {
      window.history.replaceState(portalState, "", window.location.href);
    } else if (window.history.state?.bdPortal) {
      window.history.pushState(portalState, "", window.location.href);
    }
  }

  if ($("portalView")) $("portalView").hidden = false;
  if ($("loginView")) $("loginView").hidden = true;
  if ($("appView")) $("appView").hidden = true;
  if ($("view-expedientes")) $("view-expedientes").hidden = true;

  const returnButton = $("returnPortalBtn");
  if (returnButton) returnButton.hidden = true;
}

function showExpedientes(options = {}) {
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

function installMainPortal() {
  const portal = $("portalView");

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
        notify(
          "El panel central se encuentra en integración."
        );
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
      $("expedienteDetail").hidden = true;
      $("expedientesBusinessList").hidden = false;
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
      const labels = {
        datos: "Datos del negocio",
        documentos: "Documentos",
        sql: "SQL y configuraciones",
        comprobaciones: "Comprobaciones",
        historial: "Historial",
        continuidad: "Continuidad del proyecto",
        diagnostico: "Diagnóstico"
      };
      $("expedienteTabContent").innerHTML =
        `<p class="empty-state">La sección <strong>${safe(labels[tab.dataset.expedienteTab] || "Expediente")}</strong> está diseñada. Su información se conectará después de validar las consultas y permisos correspondientes.</p>`;
    });
  });

  window.addEventListener("popstate", event => {
    if (!( $("view-expedientes") )) return;
    if (event.state?.bdPortal && event.state?.bdModule === "expedientes") {
      showExpedientes({ fromHistory: true });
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

    showError("loginMessage", error);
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
