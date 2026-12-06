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

function unavailableOperation(operation) {
  throw new Error(
    `La operación "${operation}" todavía no tiene una función de servidor autorizada. No se realizó ningún cambio.`
  );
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
  state.businesses = [];
  state.business = null;

  /*
    La consulta directa a bd_negocios no se ejecuta aquí:
    el esquema de seguridad tiene bloqueado el CRUD directo.
    La lista debe llegar mediante una función RPC autorizada.
    No se inventa el nombre ni los argumentos de esa función.
  */

  const select = $("businessSelect");

  if (select) {
    select.innerHTML =
      "<option value=''>Negocios disponibles mediante autorización</option>";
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
            La lista de negocios requiere la función de servidor autorizada.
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

  if (state.isPlatformAdmin) {
    state.permissions = {
      "empleados.ver": true,
      "empleados.editar": true,
      "empleados.asignar_roles": true,
      ver_inventario: true,
      gestionar_productos: true,
      registrar_movimientos: true,
      ver_historial: true,
      gestionar_usuarios: true,
      gestionar_configuracion: true
    };
  } else {
    const keys = [
      "empleados.ver",
      "empleados.editar",
      "empleados.asignar_roles"
    ];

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
      keys.map((key, index) => [
        key,
        results[index] === true
      ])
    );

    /*
      Las claves reales de inventario, productos, movimientos,
      historial y configuración aún no están confirmadas en el
      diagnóstico recibido. Se mantienen deshabilitadas para no
      conceder permisos con nombres supuestos.
    */
    state.permissions.ver_inventario = false;
    state.permissions.gestionar_productos = false;
    state.permissions.registrar_movimientos = false;
    state.permissions.ver_historial = false;
    state.permissions.gestionar_configuracion = false;
    state.permissions.gestionar_usuarios =
      state.permissions["empleados.ver"] === true;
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

  setHidden(
    '[data-view="products"]',
    !(
      state.permissions.ver_inventario ||
      state.permissions.gestionar_productos
    )
  );

  setHidden(
    '[data-view="categories"]',
    !state.permissions.gestionar_productos
  );

  setHidden(
    '[data-view="movements"]',
    !(
      state.permissions.ver_historial ||
      state.permissions.registrar_movimientos
    )
  );

  setHidden(
    '[data-view="activity"]',
    !state.permissions.ver_historial
  );

  setHidden('[data-view="users"]', !canSeeEmployees);

  setHidden(
    '[data-action="new-product"]',
    !state.permissions.gestionar_productos
  );

  setHidden(
    '[data-action="new-category"]',
    !state.permissions.gestionar_productos
  );

  setHidden(
    '[data-action="new-movement"]',
    !state.permissions.registrar_movimientos
  );

  setHidden(
    '[data-action="new-user"]',
    !state.permissions["empleados.asignar_roles"]
  );
}

/* =========================================
   PRODUCTOS E INVENTARIO
========================================= */

async function loadProducts() {
  state.products = [];

  if (!state.business?.id) return;

  if (
    !state.permissions.ver_inventario &&
    !state.permissions.gestionar_productos
  ) {
    return;
  }

  /*
    No se consulta bd_productos directamente porque el CRUD
    directo está bloqueado por la configuración de seguridad.
    Falta confirmar una RPC autorizada para listar productos.
  */
}

async function loadCategories() {
  state.categories = [];

  if (!state.business?.id) return;

  if (
    !state.permissions.gestionar_productos &&
    !state.permissions.ver_inventario
  ) {
    return;
  }

  /* Falta confirmar una RPC autorizada para listar categorías. */
}

async function loadMovements() {
  state.movements = [];

  if (
    !state.business?.id ||
    !state.permissions.ver_historial
  ) {
    return;
  }

  /* Falta confirmar una RPC autorizada para listar movimientos. */
}

async function loadActivities() {
  state.activities = [];

  if (
    !state.business?.id ||
    !state.permissions.ver_historial
  ) {
    return;
  }

  /* Falta confirmar una RPC autorizada para consultar actividad. */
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
  requirePermission("gestionar_productos");
  unavailableOperation("guardar producto del catálogo");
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
                  state.permissions.gestionar_productos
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
                  state.permissions.registrar_movimientos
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

function openView(name) {
  if (!viewTitles[name]) return;

  const permissionByView = {
    products: [
      "ver_inventario",
      "gestionar_productos"
    ],
    categories: [
      "gestionar_productos"
    ],
    movements: [
      "ver_historial",
      "registrar_movimientos"
    ],
    activity: [
      "ver_historial"
    ],
    users: [
      "empleados.ver",
      "empleados.editar",
      "empleados.asignar_roles"
    ],
    businesses: []
  };

  const required = permissionByView[name];

  if (
    required?.length &&
    !state.isPlatformAdmin &&
    !required.some(key => state.permissions[key] === true)
  ) {
    notify("No tienes permiso para abrir esta sección.", true);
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

  if ($("pageEyebrow")) {
    $("pageEyebrow").textContent = viewTitles[name][0];
  }

  if ($("pageTitle")) {
    $("pageTitle").textContent = viewTitles[name][1];
  }

  $("sidebar")?.classList.remove("open");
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

function newProduct() {
  requirePermission("gestionar_productos");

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
    async () => {
      unavailableOperation("crear producto: falta confirmar la RPC autorizada");
    }
  );
}

function editProduct(product) {
  requirePermission("gestionar_productos");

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
    async () => {
      unavailableOperation("editar producto: falta confirmar la RPC autorizada");
    }
  );
}

/* =========================================
   CATEGORÍAS
========================================= */

function newCategory(category = null) {
  requirePermission("gestionar_productos");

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
    async () => {
      unavailableOperation(
        category
          ? "editar categoría: falta confirmar la RPC autorizada"
          : "crear categoría: falta confirmar la RPC autorizada"
      );
    }
  );
}

/* =========================================
   MOVIMIENTOS
========================================= */

function newMovement(product = null) {
  requirePermission("registrar_movimientos");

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
    async () => {
      unavailableOperation(
        "registrar movimiento de inventario: falta confirmar la RPC autorizada"
      );
    },
    "Registrar"
  );
}

/* =========================================
   EMPLEADOS
========================================= */

function newUser() {
  requirePermission("empleados.asignar_roles");

  unavailableOperation(
    "asignar empleado: falta confirmar la función RPC y sus argumentos"
  );
}

async function toggleMember(userId, currentState) {
  requirePermission("empleados.editar");

  unavailableOperation(
    "cambiar estado del empleado: falta confirmar la función RPC y sus argumentos"
  );
}

/* =========================================
   NEGOCIOS
========================================= */

function newBusiness() {
  if (!state.isPlatformAdmin) {
    notify("Esta operación está reservada a la administración de plataforma.", true);
    return;
  }

  unavailableOperation(
    "crear negocio: falta confirmar la función RPC autorizada"
  );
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
  openView("dashboard");
}

/* =========================================
   INICIO DE SESIÓN
========================================= */

async function startApp() {
  state.user = await bdUsuarioActual();

  if (!state.user) return false;

  state.isPlatformAdmin = await bdEsAdminPlataforma();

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
      state.isPlatformAdmin
        ? "Administración de plataforma"
        : "Cuenta de negocio";
  }

  document.querySelectorAll(".platform-only").forEach(el => {
    el.hidden = !state.isPlatformAdmin;
  });

  await loadBusinesses();

  $("loginView").hidden = true;
  $("appView").hidden = false;

  if (!state.business) {
    state.products = [];
    state.categories = [];
    state.movements = [];
    state.activities = [];
    state.members = [];

    renderAll();

    notify(
      "La sesión está activa. La lista de negocios requiere la función autorizada del servidor.",
      true
    );

    return true;
  }

  await refreshAll();
  openView("dashboard");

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

$("menuToggle")?.addEventListener("click", () => {
  $("sidebar")?.classList.toggle("open");
});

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

function showMainPortal() {
  if ($("portalView")) {
    $("portalView").hidden = false;
  }

  if ($("loginView")) {
    $("loginView").hidden = true;
  }

  if ($("appView")) {
    $("appView").hidden = true;
  }

  const returnButton = $("returnPortalBtn");

  if (returnButton) {
    returnButton.hidden = true;
  }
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

  if (!portal.dataset.bound) {
    portal.dataset.bound = "true";

    portal.addEventListener("click", event => {
      const item = event.target.closest("[data-system]");
      if (!item) return;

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
        notify(
          "Expedientes estará disponible cuando se integre su almacenamiento privado y sus permisos."
        );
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

  showMainPortal();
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
