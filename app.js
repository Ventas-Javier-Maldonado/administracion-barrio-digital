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

```javascript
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

```javascript
    categoria_id: values.categoria_id || null,
    precio: Number(values.precio || 0),
    existencia_minima: Number(values.existencia_minima || 0),
    unidad_medida: String(values.unidad_medida || "pieza").trim(),
    estado: values.estado || "activo"
  };

  if (!datos.nombre) {
    throw new Error("Escribe el nombre del producto.");
  }

  if (productId) {
    const { error } = await bdSupabase.rpc("bd_actualizar_producto", {
      p_producto_id: productId,
      p_datos: datos
    });

    if (error) throw error;
  } else {
    const { error } = await bdSupabase.rpc("bd_crear_producto", {
      p_negocio_id: requireBusiness(),
      p_datos: datos
    });

    if (error) throw error;
  }
}

function newProduct() {
  requirePermission("inventario.editar");

  const categories = state.categories
    .filter(c => c.estado === "activo")
    .map(c => ({
      value: c.id,
      label: c.nombre
    }));

  openModal(
    "Nuevo producto",
    [
      field("nombre", "Nombre del producto", "text", "", {
        required: true,
        full: true
      }),
      field("descripcion", "Descripción", "textarea", "", {
        full: true
      }),
      field("sku", "SKU"),
      field("codigo_barras", "Código de barras"),
      field("categoria_id", "Categoría", "select", "", {
        choices: [
          { value: "", label: "Sin categoría" },
          ...categories
        ]
      }),
      field("precio", "Precio", "number", "0", {
        min: 0,
        step: "0.01"
      }),
      field("existencia_minima", "Existencia mínima", "number", "0", {
        min: 0,
        step: "0.01"
      }),
      field("unidad_medida", "Unidad de medida", "text", "pieza"),
      field("estado", "Estado", "select", "activo", {
        choices: [
          { value: "activo", label: "Activo" },
          { value: "inactivo", label: "Inactivo" }
        ]
      })
    ].join(""),
    values => saveProduct(values)
  );
}

function editProduct(productId) {
  requirePermission("inventario.editar");

  const product = state.products.find(p => p.id === productId);

  if (!product) {
    notify("No se encontró el producto.", true);
    return;
  }

  const categories = state.categories.map(c => ({
    value: c.id,
    label: c.nombre
  }));

  openModal(
    "Editar producto",
    [
      field("nombre", "Nombre del producto", "text", product.nombre, {
        required: true,
        full: true
      }),
      field("descripcion", "Descripción", "textarea", product.descripcion || "", {
        full: true
      }),
      field("sku", "SKU", "text", product.sku || ""),
      field("codigo_barras", "Código de barras", "text", product.codigo_barras || ""),
      field("categoria_id", "Categoría", "select", product.categoria_id || "", {
        choices: [
          { value: "", label: "Sin categoría" },
          ...categories
        ]
      }),
      field("precio", "Precio", "number", product.precio || 0, {
        min: 0,
        step: "0.01"
      }),
      field("existencia_minima", "Existencia mínima", "number", product.existencia_minima || 0, {
        min: 0,
        step: "0.01"
      }),
      field("unidad_medida", "Unidad de medida", "text", product.unidad_medida || "pieza"),
      field("estado", "Estado", "select", product.estado || "activo", {
        choices: [
          { value: "activo", label: "Activo" },
          { value: "inactivo", label: "Inactivo" }
        ]
      })
    ].join(""),
    values => saveProduct(values, productId)
  );
}

/* =========================================
   CATEGORÍAS
========================================= */

async function saveCategory(values, categoryId = null) {
  const datos = {
    nombre: String(values.nombre || "").trim(),
    descripcion: String(values.descripcion || "").trim(),
    estado: values.estado || "activo"
  };

  if (!datos.nombre) {
    throw new Error("Escribe el nombre de la categoría.");
  }

  if (categoryId) {
    const { error } = await bdSupabase.rpc("bd_actualizar_categoria", {
      p_categoria_id: categoryId,
      p_datos: datos
    });

    if (error) throw error;
  } else {
    const { error } = await bdSupabase.rpc("bd_crear_categoria", {
      p_negocio_id: requireBusiness(),
      p_datos: datos
    });

    if (error) throw error;
  }
}

function newCategory() {
  requirePermission("inventario.editar");

  openModal(
    "Nueva categoría",
    [
      field("nombre", "Nombre", "text", "", {
        required: true,
        full: true
      }),
      field("descripcion", "Descripción", "textarea", "", {
        full: true
      }),
      field("estado", "Estado", "select", "activo", {
        choices: [
          { value: "activo", label: "Activa" },
          { value: "inactivo", label: "Inactiva" }
        ]
      })
    ].join(""),
    values => saveCategory(values)
  );
}

function editCategory(categoryId) {
  requirePermission("inventario.editar");

  const category = state.categories.find(c => c.id === categoryId);

  if (!category) {
    notify("No se encontró la categoría.", true);
    return;
  }

  openModal(
    "Editar categoría",
    [
      field("nombre", "Nombre", "text", category.nombre, {
        required: true,
        full: true
      }),
      field("descripcion", "Descripción", "textarea", category.descripcion || "", {
        full: true
      }),
      field("estado", "Estado", "select", category.estado || "activo", {
        choices: [
          { value: "activo", label: "Activa" },
          { value: "inactivo", label: "Inactiva" }
        ]
      })
    ].join(""),
    values => saveCategory(values, categoryId)
  );
}

/* =========================================
   MOVIMIENTOS DE INVENTARIO
========================================= */

async function saveMovement(values) {
  requirePermission("inventario.movimientos");

  const productId = values.producto_id;
  const type = values.tipo;
  const quantity = Number(values.cantidad || 0);

  if (!productId) {
    throw new Error("Selecciona un producto.");
  }

  if (!["entrada", "salida", "ajuste"].includes(type)) {
    throw new Error("Selecciona un tipo de movimiento válido.");
  }

  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error("La cantidad debe ser mayor que cero.");
  }

  const { error } = await bdSupabase.rpc("bd_registrar_movimiento_inventario", {
    p_negocio_id: requireBusiness(),
    p_producto_id: productId,
    p_tipo: type,
    p_cantidad: quantity,
    p_motivo: String(values.motivo || "").trim(),
    p_referencia: String(values.referencia || "").trim()
  });

  if (error) throw error;
}

function newMovement(productId = "") {
  requirePermission("inventario.movimientos");

  const products = state.products
    .filter(p => p.estado === "activo")
    .map(p => ({
      value: p.id,
      label: p.nombre
    }));

  if (!products.length) {
    notify("Primero necesitas tener productos activos.", true);
    return;
  }

  openModal(
    "Registrar movimiento",
    [
      field("producto_id", "Producto", "select", productId, {
        required: true,
        full: true,
        choices: [
          { value: "", label: "Selecciona un producto" },
          ...products
        ]
      }),
      field("tipo", "Tipo de movimiento", "select", "entrada", {
        required: true,
        choices: [
          { value: "entrada", label: "Entrada" },
          { value: "salida", label: "Salida" },
          { value: "ajuste", label: "Ajuste" }
        ]
      }),
      field("cantidad", "Cantidad", "number", "1", {
        required: true,
        min: 0.01,
        step: "0.01"
      }),
      field("motivo", "Motivo", "text", ""),
      field("referencia", "Referencia", "text", "")
    ].join(""),
    values => saveMovement(values)
  );
}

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

function hidePlatformAdminView() {
  const root = $("platformAdminView");
  if (root) root.hidden = true;
}

function showMainPortal(options = {}) {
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
        bdIniciarAccesoMaestro();
        return;
      }

      if (system === "expedientes") {
        showExpedientes();
      }
    });
  }
}

installMainPortal();
