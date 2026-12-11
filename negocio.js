/* Barrio Digital | Administrador operativo del negocio */
"use strict";

const SUPABASE_URL = "https://ujcdbtxsdqzteterqgzx.supabase.co";
const SUPABASE_KEY = "sb_publishable_EaTIwSrBCov2hLpj-7uCGA_qD-6tu82";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: "implicit"
  }
});

const $ = id => document.getElementById(id);
document.querySelectorAll("[data-password-toggle]").forEach(toggle => {
  toggle.addEventListener("click", () => {
    const input = $(toggle.dataset.passwordToggle);
    if (!input) return;
    const reveal = input.type === "password";
    input.type = reveal ? "text" : "password";
    toggle.textContent = reveal ? "Ocultar" : "Mostrar";
    toggle.setAttribute("aria-pressed", reveal ? "true" : "false");
  });
});
const uuid = () => crypto.randomUUID();
const state = {
  user: null,
  subscription: null,
  businesses: [],
  business: null,
  identity: null,
  permissions: [],
  products: [],
  categories: [],
  movements: [],
  tables: [],
  cash: null,
  openOrders: [],
  employees: [],
  roles: [],
  permissionCatalog: [],
  insumos: [],
  promotions: [],
  suppliers: [],
  purchases: [],
  deliveries: [],
  drivers: [],
  financeAccounts: [],
  financeMovements: [],
  clients: [],
  recipes: [],
  currentView: "home"
};

const money = value => new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN"
}).format(Number(value || 0));

const dateTime = value => value ? new Date(value).toLocaleString("es-MX", {
  dateStyle: "short",
  timeStyle: "short"
}) : "—";

const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));



async function rpc(name, args = {}) {
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}

function can(permission) {
  return state.permissions.includes(permission);
}

function notify(message, error = false) {
  const el = $("notice");
  el.textContent = message;
  el.classList.toggle("error", error);
  el.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { el.hidden = true; }, 5500);
}

function showAuthMessage(message, error = true) {
  $("authMessage").textContent = message;
  $("authMessage").style.color = error ? "#b53c43" : "#16845e";
}

function requireBusiness() {
  if (!state.business?.negocio_id) throw new Error("No hay un negocio seleccionado.");
  return state.business.negocio_id;
}

function setView(view) {
  state.currentView = view;
  document.querySelectorAll(".view").forEach(el => {
    el.hidden = el.id !== "view-" + view;
  });
  document.querySelectorAll(".nav-button").forEach(el => {
    el.classList.toggle("active", el.dataset.view === view);
  });
  const labels = {
    home: "Resumen",
    catalog: "Catálogo",
    inventory: "Inventario",
    purchases: "Compras",
    tables: "Mesas y consumo",
    deliveries: "Entregas",
    orders: "Pedidos",
    clients: "Clientes",
    cash: "Caja y ventas",
    finance: "Finanzas",
    staff: "Empleados",
    promotions: "Promociones",
    reports: "Reportes"
  };
  $("pageTitle").textContent = labels[view] || "Mi negocio";
  $("sidebar").classList.remove("open");
}

function applyPermissions() {
  const navMap = {
    catalog: ["catalogos.ver", "catalogos.editar", "catalogos.publicar"],
    inventory: ["inventario.ver", "inventario.editar", "inventario.movimientos"],
    purchases: ["compras.ver", "compras.crear"],
    tables: ["mesas.ver", "mesas.gestionar", "pedidos.gestionar"],
    deliveries: ["entregas.ver", "entregas.actualizar", "entregas.asignar"],
    orders: ["pedidos.ver", "pedidos.gestionar", "ventas.crear"],
    clients: ["pedidos.ver", "pedidos.gestionar"],
    cash: ["caja.ver", "caja.abrir", "caja.movimientos", "caja.cerrar"],
    finance: ["finanzas.ver", "finanzas.gestionar"],
    staff: ["empleados.ver", "empleados.crear", "empleados.editar", "empleados.asignar_roles"],
    promotions: ["promociones.ver", "promociones.gestionar"],
    reports: ["reportes.ver"]
  };
  Object.entries(navMap).forEach(([view, keys]) => {
    const button = document.querySelector('[data-view="' + view + '"]');
    if (button) button.hidden = !keys.some(can);
  });
  $("newProduct").hidden = !can("catalogos.editar");
  $("newCategory").hidden = !can("catalogos.editar");
  $("newStockMovement").hidden = !can("inventario.movimientos");
  $("newInsumo").hidden = !can("inventario.editar");
  $("newRecipe").hidden = !can("inventario.editar");
  $("newClient").hidden = !can("pedidos.gestionar");
  $("newSupplier").hidden = !can("compras.crear");
  $("newPurchase").hidden = !can("compras.crear");
  $("enableDriver").hidden = !(can("entregas.asignar") && can("empleados.ver"));
  $("newFinanceAccount").hidden = !can("finanzas.gestionar");
  $("newFinanceMovement").hidden = !can("finanzas.gestionar");
  $("addTable").hidden = !can("mesas.gestionar");
  $("newOrder").hidden = !can("pedidos.gestionar");
  $("cashOpen").hidden = !can("caja.abrir");
  $("cashMovement").hidden = !can("caja.movimientos");
  $("inviteEmployee").hidden = !(can("empleados.crear") && can("empleados.asignar_roles"));
  $("newPromotion").hidden = !can("promociones.gestionar");
}

async function loadBusinesses() {
  state.subscription = await rpc("bd_mi_suscripcion");
  state.businesses = await rpc("bd_mis_negocios");
  if (!Array.isArray(state.businesses)) state.businesses = [];

  if (!state.businesses.length) {
    $("workspace").hidden = true;
    $("authScreen").hidden = true;
    $("noBusinessScreen").hidden = false;
    const active = state.subscription?.tiene_suscripcion === true;
    $("emptyTitle").textContent = active
      ? "Tu suscripción está activa"
      : "Todavía no hay un negocio asignado";
    $("emptyDescription").textContent = active
      ? "Tu cuenta ya tiene acceso a Barrio Digital. El espacio del negocio aparecerá cuando se vincule a tu suscripción."
      : "Esta cuenta no tiene una suscripción activa ni un negocio asignado. Solicita al administrador de Barrio Digital que vincule tu cuenta.";
    return false;
  }

  const previous = state.business?.negocio_id;
  state.business = state.businesses.find(b => b.negocio_id === previous) || state.businesses[0];

  $("businessSelect").innerHTML = state.businesses.map(b =>
    '<option value="' + esc(b.negocio_id) + '">' + esc(b.nombre_comercial) + '</option>'
  ).join("");
  $("businessSelect").value = state.business.negocio_id;
  $("businessSelect").disabled = state.businesses.length < 2;
  return true;
}

async function loadIdentity() {
  state.identity = await rpc("bd_negocio_identidad", { p_negocio_id: requireBusiness() });
  state.permissions = Array.isArray(state.identity?.permissions) ? state.identity.permissions : [];
  $("userRole").textContent = state.identity?.role || "Usuario autorizado";
  applyPermissions();
}

async function loadCatalog() {
  const permitted = can("catalogos.ver") || can("catalogos.editar") ||
    can("catalogos.publicar") || can("promociones.ver") || can("promociones.gestionar");
  if (!permitted) return;

  const panel = await rpc("bd_catalogo_obtener_panel", { p_negocio_id: requireBusiness() });
  state.promotions = Array.isArray(panel?.promociones) ? panel.promociones : [];
  const catalogProducts = Array.isArray(panel?.productos) ? panel.productos : [];
  const catalogCategories = Array.isArray(panel?.categorias) ? panel.categorias : [];
  if (catalogProducts.length || !state.products.length) {
    state.products = catalogProducts;
  }
  if (catalogCategories.length || !state.categories.length) {
    state.categories = catalogCategories;
  }
}

async function loadInventory() {
  if (!(can("inventario.ver") || can("inventario.editar") || can("inventario.movimientos"))) return;
  const tasks = [];
  if (can("inventario.ver") || can("inventario.editar")) {
    tasks.push(rpc("bd_listar_productos", { p_negocio_id: requireBusiness() }).then(data => {
      const catalog = new Map(state.products.map(p => [p.id, p]));
      state.products = (data || []).map(p => ({ ...(catalog.get(p.id) || {}), ...p }));
    }));
    tasks.push(rpc("bd_listar_categorias", { p_negocio_id: requireBusiness() }).then(data => {
      state.categories = data || [];
    }));
  }
  if (can("inventario.ver") || can("inventario.movimientos")) {
    tasks.push(rpc("bd_listar_movimientos_inventario", { p_negocio_id: requireBusiness() }).then(data => {
      state.movements = data || [];
    }));
  }
  if (can("inventario.editar")) {
    tasks.push(rpc("bd_insumos_listar", { p_negocio_id: requireBusiness() }).then(data => {
      state.insumos = Array.isArray(data?.insumos) ? data.insumos : Array.isArray(data) ? data : [];
    }).catch(() => { state.insumos = []; }));
  }
  if (can("inventario.ver") || can("inventario.editar")) {
    tasks.push(rpc("bd_recetas_listar", { p_negocio_id: requireBusiness() }).then(data => {
      state.recipes = Array.isArray(data) ? data : [];
    }).catch(() => { state.recipes = []; }));
  }
  await Promise.allSettled(tasks);
}

async function loadTables() {
  if (!(can("mesas.ver") || can("mesas.gestionar") || can("pedidos.gestionar"))) return;
  state.tables = await rpc("bd_mesas_listar", { p_negocio_id: requireBusiness() });
  if (!Array.isArray(state.tables)) state.tables = [];
}

async function loadCash() {
  if (!(can("caja.ver") || can("caja.abrir") || can("caja.movimientos") || can("caja.cerrar"))) return;
  const tasks = [];
  if (can("caja.ver")) {
    tasks.push(rpc("bd_caja_estado", { p_negocio_id: requireBusiness() }).then(data => { state.cash = data; }));
    tasks.push(rpc("bd_caja_cuentas_abiertas", { p_negocio_id: requireBusiness() }).then(data => {
      state.openOrders = Array.isArray(data) ? data : [];
    }));
  }
  await Promise.allSettled(tasks);
}

async function loadPurchases() {
  if (!(can("compras.ver") || can("compras.crear"))) return;
  const tasks = [
    rpc("bd_proveedores_listar", { p_negocio_id: requireBusiness() }),
    rpc("bd_compras_listar", { p_negocio_id: requireBusiness() })
  ];
  if (!state.products.length) {
    tasks.push(rpc("bd_listar_productos", { p_negocio_id: requireBusiness() }));
  }
  const [suppliers, purchases, products] = await Promise.all(tasks);
  state.suppliers = Array.isArray(suppliers) ? suppliers : [];
  state.purchases = Array.isArray(purchases) ? purchases : [];
  if (Array.isArray(products)) state.products = products;
}

async function loadDeliveries() {
  if (!(can("entregas.ver") || can("entregas.actualizar") || can("entregas.asignar"))) return;
  const tasks = [rpc("bd_entregas_listar", { p_negocio_id: requireBusiness() })];
  if (can("entregas.asignar")) tasks.push(rpc("bd_repartidores_listar", { p_negocio_id: requireBusiness() }));
  const results = await Promise.all(tasks);
  state.deliveries = Array.isArray(results[0]) ? results[0] : [];
  state.drivers = Array.isArray(results[1]) ? results[1] : [];
}

async function loadClients() {
  if (!(can("pedidos.ver") || can("pedidos.gestionar"))) return;
  const data = await rpc("bd_clientes_listar", { p_negocio_id: requireBusiness() });
  state.clients = Array.isArray(data) ? data : [];
}

async function loadFinance() {
  if (!(can("finanzas.ver") || can("finanzas.gestionar"))) return;
  const [accounts, movements] = await Promise.all([
    rpc("bd_finanzas_cuentas_listar", { p_negocio_id: requireBusiness() }),
    rpc("bd_finanzas_movimientos_listar", { p_negocio_id: requireBusiness() })
  ]);
  state.financeAccounts = Array.isArray(accounts) ? accounts : [];
  state.financeMovements = Array.isArray(movements) ? movements : [];
}

async function loadEmployees() {
  if (!(can("empleados.ver") || can("empleados.editar") || can("empleados.asignar_roles"))) return;
  const employees = await rpc("bd_listar_empleados", {
    p_negocio_id: requireBusiness(),
    p_incluir_inactivos: true
  });
  state.employees = employees || [];
  if (can("empleados.ver") || can("empleados.crear") || can("empleados.asignar_roles")) {
    const catalog = await rpc("bd_empleados_catalogos", { p_negocio_id: requireBusiness() });
    state.roles = Array.isArray(catalog?.roles) ? catalog.roles : [];
    state.permissionCatalog = Array.isArray(catalog?.permissions) ? catalog.permissions : [];
  } else {
    state.roles = [];
    state.permissionCatalog = [];
  }
}

async function refreshAll() {
  await loadIdentity();
  await Promise.allSettled([
    loadCatalog(), loadInventory(), loadTables(), loadCash(),
    loadEmployees(), loadPurchases(), loadDeliveries(), loadFinance(), loadClients()
  ]);
  renderAll();
}

async function signedImage(path) {
  if (!path) return "";
  const { data, error } = await sb.storage.from("bd-catalogos").createSignedUrl(path, 3600);
  return error ? "" : data?.signedUrl || "";
}

async function renderProducts() {
  const body = $("productsBody");
  if (!body) return;
  const term = $("productSearch").value.trim().toLowerCase();
  const filter = $("productFilter").value;
  const rows = state.products.filter(p => {
    if (filter === "active" && p.estado !== "activo") return false;
    if (filter === "inactive" && p.estado === "activo") return false;
    if (filter === "unpublished" && p.publicado === true) return false;
    return [p.nombre, p.sku, p.codigo_barras, p.descripcion].some(v =>
      String(v || "").toLowerCase().includes(term)
    );
  });
  const html = await Promise.all(rows.map(async p => {
    const mainImage = (p.imagenes || []).find(i => i.es_principal) || (p.imagenes || [])[0];
    const imageUrl = await signedImage(mainImage?.ruta_storage);
    const category = state.categories.find(c => c.id === p.categoria_id);
    return '<tr>' +
      '<td><div class="product-cell">' +
      (imageUrl ? '<img class="product-image" src="' + esc(imageUrl) + '" alt="">' : '<div class="product-image"></div>') +
      '<div><strong>' + esc(p.nombre) + '</strong><small>' + esc(p.sku || p.descripcion || "Sin código") + '</small></div></div></td>' +
      '<td>' + esc(category?.nombre || p.categoria_nombre || "—") + '</td>' +
      '<td>' + money(p.precio) + '</td>' +
      '<td>' + esc(p.existencia_actual ?? 0) + ' ' + esc(p.unidad_medida || "") + '</td>' +
      '<td><span class="pill ' + (p.publicado ? "good" : "warn") + '">' + (p.publicado ? "Publicado" : "Borrador") + '</span></td>' +
      '<td><span class="pill ' + (p.estado === "activo" ? "good" : "bad") + '">' + esc(p.estado) + '</span></td>' +
      '<td><div class="row-actions">' +
      (can("catalogos.editar") ? '<button class="small-action" data-action="edit-product" data-id="' + esc(p.id) + '">Editar</button>' : '') +
      (can("catalogos.editar") ? '<button class="small-action" data-action="toggle-product" data-id="' + esc(p.id) + '">' + (p.estado === "activo" ? "Ocultar" : "Activar") + '</button>' : '') +
      (can("catalogos.publicar") ? '<button class="small-action" data-action="publish-product" data-id="' + esc(p.id) + '">' + (p.publicado ? "Retirar" : "Publicar") + '</button>' : '') +
      '</div></td></tr>';
  }));
  body.innerHTML = html.join("") || '<tr><td colspan="7"><div class="empty-state">No hay productos registrados.</div></td></tr>';
}

function renderCategories() {
  $("categoriesList").innerHTML = state.categories.map(c =>
    '<article class="category-card"><strong>' + esc(c.nombre) + '</strong><p>' + esc(c.descripcion || "Sin descripción") + '</p><span class="pill ' + (c.estado === "activa" || c.estado === "activo" ? "good" : "bad") + '">' + esc(c.estado) + '</span>' +
    (can("catalogos.editar") ? '<div class="row-actions" style="margin-top:10px"><button class="small-action" data-action="edit-category" data-id="' + esc(c.id) + '">Editar</button><button class="small-action" data-action="toggle-category" data-id="' + esc(c.id) + '">' + ((c.estado === "activa" || c.estado === "activo") ? "Desactivar" : "Activar") + '</button></div>' : '') +
    '</article>'
  ).join("") || '<div class="empty-state">Todavía no hay categorías.</div>';
}

function renderInventory() {
  $("stockBody").innerHTML = state.products.map(p => {
    const low = Number(p.existencia_actual || 0) <= Number(p.existencia_minima || 0);
    return '<tr><td><strong>' + esc(p.nombre) + '</strong></td><td>' + esc(p.existencia_actual ?? 0) + '</td><td>' + esc(p.existencia_minima ?? 0) + '</td><td>' + esc(p.unidad_medida || "") + '</td><td><span class="pill ' + (low ? "warn" : "good") + '">' + (low ? "Revisar" : "Correcto") + '</span></td></tr>';
  }).join("") || '<tr><td colspan="5"><div class="empty-state">No hay productos.</div></td></tr>';

  $("movementBody").innerHTML = state.movements.map(m =>
    '<tr><td>' + dateTime(m.creado_en) + '</td><td>' + esc(m.producto_nombre || m.nombre_producto || "Producto") + '</td><td>' + esc(m.tipo) + '</td><td>' + esc(m.cantidad) + '</td><td>' + esc(m.existencia_anterior ?? "—") + '</td><td>' + esc(m.existencia_nueva ?? "—") + '</td><td>' + esc(m.motivo || m.referencia || "—") + '</td></tr>'
  ).join("") || '<tr><td colspan="7"><div class="empty-state">No hay movimientos.</div></td></tr>';

  $("insumosList").innerHTML = state.insumos.map(i =>
    '<article class="category-card"><strong>' + esc(i.nombre) + '</strong><p>' + esc(i.stock_actual ?? i.existencia_actual ?? 0) + ' ' + esc(i.unidad_base || "") + ' · mínimo ' + esc(i.stock_minimo ?? 0) + '</p><button class="small-action" data-action="move-insumo" data-id="' + esc(i.id) + '">Registrar movimiento</button></article>'
  ).join("") || '<div class="empty-state">No hay insumos registrados.</div>';
}

function renderTables() {
  $("tablesGrid").innerHTML = state.tables.map(t => {
    const items = Array.isArray(t.items) ? t.items : [];
    return '<article class="table-card"><div style="display:flex;justify-content:space-between;gap:8px"><h3>' + esc(t.nombre || ("Mesa " + t.numero)) + '</h3><span class="pill ' + (t.abierta ? "warn" : "good") + '">' + (t.abierta ? "Abierta" : "Disponible") + '</span></div>' +
      '<p>' + (t.abierta ? "Abierta " + dateTime(t.abierta_en) : "Sin cuenta abierta") + '</p>' +
      '<div class="table-items">' + (items.length ? items.map(i => '<div><span>' + esc(i.name) + ' × ' + esc(i.qty) + '</span><strong>' + money(Number(i.price) * Number(i.qty)) + '</strong></div>').join("") : '<span class="muted">Sin consumo registrado.</span>') + '</div>' +
      '<div class="row-actions">' +
      (!t.abierta && can("mesas.gestionar") ? '<button class="small-action" data-action="open-table" data-number="' + esc(t.numero) + '">Abrir mesa</button>' : '') +
      (can("pedidos.gestionar") ? '<button class="small-action" data-action="add-table-item" data-number="' + esc(t.numero) + '">Agregar consumo</button>' : '') +
      (t.abierta && can("mesas.ver") ? '<button class="small-action" data-action="request-bill" data-number="' + esc(t.numero) + '" data-account="' + esc(t.cuenta_id) + '">Solicitar cuenta</button>' : '') +
      '</div></article>';
  }).join("") || '<div class="empty-state">No hay mesas. Agrega la primera mesa para comenzar.</div>';
}

function renderCash() {
  const boxes = Array.isArray(state.cash?.cajas) ? state.cash.cajas : [];
  const totals = boxes.reduce((acc, box) => {
    const s = box.summary || {};
    ["cash_sales","card_sales","transfer_sales","expected_cash"].forEach(key => {
      acc[key] += Number(s[key] || 0);
    });
    return acc;
  }, {cash_sales:0,card_sales:0,transfer_sales:0,expected_cash:0});

  $("cashPanel").innerHTML = boxes.map(box => {
    const session = box.session;
    const summary = box.summary || {};
    return '<article class="panel cash-box-card">' +
      '<div class="panel-heading"><div><h3>' + esc(box.name) +
      (box.is_main ? ' <span class="pill good">Principal</span>' : '') +
      '</h3><p class="muted">' + esc(box.codigo) + (box.location ? ' · ' + esc(box.location) : '') +
      '</p></div><span class="pill ' + (session ? 'good' : 'warn') + '">' +
      (session ? 'Abierta' : 'Cerrada') + '</span></div>' +
      (session
        ? '<p>Inicio: ' + dateTime(session.opened_at) + ' · Fondo: ' + money(session.opening_cash) + '</p>' +
          '<div class="stats-grid inner">' +
          '<article class="stat-card"><span>Efectivo vendido</span><strong>' + money(summary.cash_sales) + '</strong></article>' +
          '<article class="stat-card"><span>Tarjeta</span><strong>' + money(summary.card_sales) + '</strong></article>' +
          '<article class="stat-card"><span>Transferencias</span><strong>' + money(summary.transfer_sales) + '</strong></article>' +
          '<article class="stat-card"><span>Efectivo esperado</span><strong>' + money(summary.expected_cash) + '</strong></article>' +
          '</div>' +
          '<div class="toolbar-actions">' +
          (can("caja.movimientos") ? '<button class="btn secondary" data-action="cash-movement" data-session="' + esc(session.id) + '">Movimiento</button>' : '') +
          (can("caja.cerrar") ? '<button class="btn secondary" data-action="cash-close" data-session="' + esc(session.id) + '">Realizar corte</button>' : '') +
          '</div>'
        : '<p class="muted">Esta caja no tiene una sesión abierta.</p>' +
          (can("caja.abrir") && box.status === "activa"
            ? '<button class="btn primary" data-action="cash-open" data-box="' + esc(box.id) + '">Abrir esta caja</button>'
            : '')) +
      '</article>';
  }).join("") || '<div class="empty-state">No hay cajas configuradas.</div>';

  const cards = [
    ["Ventas efectivo",totals.cash_sales],
    ["Tarjeta",totals.card_sales],
    ["Transferencias",totals.transfer_sales],
    ["Efectivo esperado",totals.expected_cash]
  ];
  $("cashSummary").innerHTML = cards.map(([label,value]) =>
    '<article class="stat-card"><span>' + label + '</span><strong>' + money(value) + '</strong></article>'
  ).join("");
  $("cashOpen").hidden = !can("caja.abrir") || !boxes.some(box => !box.session && box.status === "activa");
  $("cashMovement").hidden = !can("caja.movimientos") || !boxes.some(box => !!box.session);
}

function renderOrders() {
  $("openOrdersBody").innerHTML = state.openOrders.map(o =>
    '<tr><td><strong>' + esc(o.folio) + '</strong></td><td>' + esc(o.name || "Cliente") + '</td><td>' + esc(o.tipo || o.service || "") + '</td><td>' + money(o.total) + '</td><td>' + dateTime(o.opened_at) + '</td><td><button class="small-action" data-action="pay-order" data-id="' + esc(o.id) + '">Cobrar</button></td></tr>'
  ).join("") || '<tr><td colspan="6"><div class="empty-state">No hay pedidos pendientes de cobro.</div></td></tr>';
}

function renderPurchases() {
  $("suppliersBody").innerHTML = state.suppliers.map(s =>
    '<tr><td><strong>' + esc(s.nombre) + '</strong><small>' + esc(s.razon_social || s.rfc || "") + '</small></td><td>' + esc(s.contacto || "—") + '</td><td>' + esc(s.telefono || "—") + '</td><td>' + esc(s.correo || "—") + '</td><td><span class="pill ' + (s.estado === "activo" ? "good" : "bad") + '">' + esc(s.estado) + '</span></td><td>' +
    (can("compras.crear") ? '<button class="small-action" data-action="edit-supplier" data-id="' + esc(s.id) + '">Editar</button>' : '') + '</td></tr>'
  ).join("") || '<tr><td colspan="6"><div class="empty-state">No hay proveedores registrados.</div></td></tr>';
  $("purchasesBody").innerHTML = state.purchases.map(p => {
    const remaining = (p.detalles || []).some(d => Number(d.cantidad_recibida) < Number(d.cantidad_solicitada));
    return '<tr><td><strong>' + esc(p.folio) + '</strong></td><td>' + esc(p.proveedor || "—") + '</td><td>' + dateTime(p.fecha_compra) + '</td><td><span class="pill ' + (p.estado === "recibida" ? "good" : "warn") + '">' + esc(p.estado) + '</span></td><td>' + money(p.total) + '</td><td>' + money(p.pagado) + '</td><td>' + (p.detalles || []).length + '</td><td><div class="row-actions">' +
    (can("compras.crear") && remaining && p.estado !== "cancelada" ? '<button class="small-action" data-action="receive-purchase" data-id="' + esc(p.id) + '">Recibir</button>' : '') +
    (can("compras.crear") && Number(p.pagado || 0) < Number(p.total || 0) && p.estado !== "cancelada" ? '<button class="small-action" data-action="pay-purchase" data-id="' + esc(p.id) + '">Registrar pago</button>' : '') +
    '</div></td></tr>';
  }).join("") || '<tr><td colspan="8"><div class="empty-state">Todavía no hay compras.</div></td></tr>';
}

function renderDeliveries() {
  $("deliveriesBody").innerHTML = state.deliveries.map(d =>
    '<tr><td><strong>' + esc(d.codigo) + '</strong><small>' + esc(d.pedido_folio || "") + '</small></td><td>' + esc(d.destinatario || "Cliente") + '<small>' + esc(d.telefono || "") + '</small></td><td>' + esc(d.direccion || "—") + '</td><td>' + esc(d.repartidor || "Sin asignar") + '</td><td><span class="pill ' + (d.estado === "entregada" ? "good" : "warn") + '">' + esc(d.estado) + '</span></td><td><div class="row-actions">' +
    (can("entregas.asignar") && d.estado !== "entregada" && d.estado !== "cancelada" ? '<button class="small-action" data-action="assign-delivery" data-id="' + esc(d.id) + '">Asignar</button>' : '') +
    (can("entregas.actualizar") && d.estado !== "entregada" && d.estado !== "cancelada" ? '<button class="small-action" data-action="update-delivery" data-id="' + esc(d.id) + '">Actualizar estado</button>' : '') +
    '</div></td></tr>'
  ).join("") || '<tr><td colspan="6"><div class="empty-state">No hay entregas pendientes.</div></td></tr>';
}

function renderFinance() {
  $("financeAccounts").innerHTML = state.financeAccounts.map(a =>
    '<article class="category-card"><strong>' + esc(a.nombre) + '</strong><p>' + esc(a.codigo) + ' · ' + esc(a.tipo) + (a.institucion ? ' · ' + esc(a.institucion) : '') + '</p><strong>' + money(a.saldo) + '</strong><p>Saldo actual</p></article>'
  ).join("") || '<div class="empty-state">No hay cuentas financieras. Crea la primera.</div>';
  $("financeMovementsBody").innerHTML = state.financeMovements.map(m =>
    '<tr><td>' + dateTime(m.fecha) + '</td><td>' + esc(m.tipo) + '</td><td><strong>' + esc(m.concepto) + '</strong><small>' + esc(m.descripcion || "") + '</small></td><td>' + esc(m.cuenta || "—") + '</td><td>' + esc(m.cuenta_destino || "—") + '</td><td>' + money(m.monto) + '</td><td><span class="pill ' + (m.estado === "registrado" ? "good" : "warn") + '">' + esc(m.estado) + '</span></td></tr>'
  ).join("") || '<tr><td colspan="7"><div class="empty-state">No hay movimientos financieros.</div></td></tr>';
}

function renderClients() {
  const term = $("clientSearch")?.value.trim().toLowerCase() || "";
  const rows = state.clients.filter(c =>
    [c.nombre,c.apellido,c.telefono,c.correo,c.razon_social].some(v => String(v || "").toLowerCase().includes(term))
  );
  $("clientsBody").innerHTML = rows.map(c =>
    '<tr><td><strong>' + esc(c.nombre + (c.apellido ? " " + c.apellido : "")) + '</strong><small>' + esc(c.razon_social || c.rfc || "") + '</small></td><td>' + esc(c.tipo_cliente) + '</td><td>' + esc(c.telefono || "—") + '</td><td>' + esc(c.correo || "—") + '</td><td>' + esc(c.domicilio || "—") + '</td><td><span class="pill ' + (c.estado === "activo" ? "good" : "bad") + '">' + esc(c.estado) + '</span></td><td>' +
    (can("pedidos.gestionar") ? '<button class="small-action" data-action="edit-client" data-id="' + esc(c.id) + '">Editar</button>' : '') + '</td></tr>'
  ).join("") || '<tr><td colspan="7"><div class="empty-state">No hay clientes registrados.</div></td></tr>';
}

function renderRecipes() {
  $("recipesList").innerHTML = state.recipes.map(r =>
    '<article class="category-card"><strong>' + esc(r.producto) + '</strong><p>' +
    (r.insumos || []).map(i => esc(i.insumo) + ': ' + esc(i.cantidad) + ' ' + esc(i.unidad)).join(" · ") +
    '</p><p>' + esc(r.notas || "Sin notas") + '</p>' +
    (can("inventario.editar") ? '<button class="small-action" data-action="edit-recipe" data-id="' + esc(r.id) + '">Editar receta</button>' : '') +
    '</article>'
  ).join("") || '<div class="empty-state">No hay recetas configuradas.</div>';
}

function renderStaff() {
  $("staffBody").innerHTML = state.employees.map(e =>
    '<tr><td><strong>' + esc(e.nombre || e.usuario_id) + '</strong><small>' + esc(e.usuario_id) + '</small></td><td>' + esc(e.codigo_personal || "—") + '</td><td>' + esc(e.puesto || "—") + '</td><td><span class="pill ' + (e.estado_personal === "activo" ? "good" : "bad") + '">' + esc(e.estado_personal) + '</span></td><td><div class="row-actions">' +
    (can("empleados.editar") ? '<button class="small-action" data-action="edit-employee" data-id="' + esc(e.usuario_id) + '">Editar ficha</button>' : '') +
    (can("empleados.asignar_roles") ? '<button class="small-action" data-action="employee-permissions" data-id="' + esc(e.usuario_id) + '">Permisos y roles</button>' : '') +
    (can("empleados.editar") ? '<button class="small-action" data-action="toggle-employee" data-id="' + esc(e.usuario_id) + '" data-state="' + esc(e.estado_personal) + '">' + (e.estado_personal === "activo" ? "Suspender" : "Reactivar") + '</button>' : '') +
    '</div></td></tr>'
  ).join("") || '<tr><td colspan="5"><div class="empty-state">No hay empleados asignados.</div></td></tr>';
}

function renderPromotions() {
  $("promotionsList").innerHTML = state.promotions.map(p =>
    '<article class="promotion-card"><strong>' + esc(p.nombre) + '</strong><p>' + esc(p.codigo) + ' · ' + esc(p.tipo_promocion) + ' · ' + esc(p.valor ?? "") + '</p><p>' + dateTime(p.fecha_inicio) + ' — ' + dateTime(p.fecha_fin) + '</p><span class="pill ' + (p.estado === "activa" ? "good" : "warn") + '">' + esc(p.estado) + '</span><div class="row-actions" style="margin-top:10px">' +
    (can("promociones.gestionar") ? '<button class="small-action" data-action="edit-promotion" data-id="' + esc(p.id) + '">Editar</button>' : '') +
    (can("promociones.gestionar") ? '<button class="small-action" data-action="toggle-promotion" data-id="' + esc(p.id) + '" data-state="' + esc(p.estado) + '">' + (p.estado === "activa" ? "Pausar" : "Activar") + '</button>' : '') +
    '</div></article>'
  ).join("") || '<div class="empty-state">No hay promociones registradas.</div>';
}

function renderHome() {
  const active = state.products.filter(p => p.estado === "activo");
  const low = active.filter(p => Number(p.existencia_actual || 0) <= Number(p.existencia_minima || 0));
  $("businessTitle").textContent = state.business?.nombre_comercial || "Mi negocio";
  $("statProducts").textContent = active.length;
  $("statStock").textContent = active.reduce((sum,p) => sum + Number(p.existencia_actual || 0),0).toLocaleString("es-MX");
  $("statLow").textContent = low.length;
  const openCashBoxes = (state.cash?.cajas || []).filter(box => !!box.session);
  $("statCash").textContent = openCashBoxes.length ? openCashBoxes.length + (openCashBoxes.length === 1 ? " abierta" : " abiertas") : "Cerrada";
  $("statCashDetail").textContent = openCashBoxes.length
    ? openCashBoxes.map(box => box.name).join(", ")
    : "Sin sesiones abiertas";
  $("lowStockList").innerHTML = low.slice(0,6).map(p =>
    '<div class="simple-row"><div><strong>' + esc(p.nombre) + '</strong><small>Existencia mínima: ' + esc(p.existencia_minima ?? 0) + '</small></div><span class="pill warn">' + esc(p.existencia_actual ?? 0) + '</span></div>'
  ).join("") || '<div class="empty-state">No hay productos por debajo del mínimo.</div>';
  $("recentMovements").innerHTML = state.movements.slice(0,6).map(m =>
    '<div class="simple-row"><div><strong>' + esc(m.producto_nombre || "Producto") + '</strong><small>' + esc(m.tipo) + ' · ' + dateTime(m.creado_en) + '</small></div><span>' + esc(m.cantidad) + '</span></div>'
  ).join("") || '<div class="empty-state">Sin movimientos recientes.</div>';
}

function renderAll() {
  renderHome();
  renderProducts();
  renderCategories();
  renderInventory();
  renderTables();
  renderCash();
  renderOrders();
  renderPurchases();
  renderDeliveries();
  renderFinance();
  renderClients();
  renderRecipes();
  renderStaff();
  renderPromotions();
}

function field(name, label, type = "text", value = "", options = {}) {
  const required = options.required ? "required" : "";
  const full = options.full ? "full" : "";
  if (type === "select") {
    const choices = (options.choices || []).map(o =>
      '<option value="' + esc(o.value) + '" ' + (String(o.value) === String(value) ? "selected" : "") + '>' + esc(o.label) + '</option>'
    ).join("");
    return '<div class="' + full + '"><label>' + esc(label) + '</label><select name="' + esc(name) + '" ' + required + '>' + choices + '</select></div>';
  }
  if (type === "textarea") {
    return '<div class="' + full + '"><label>' + esc(label) + '</label><textarea name="' + esc(name) + '" ' + required + '>' + esc(value) + '</textarea></div>';
  }
  if (type === "file") {
    return '<div class="' + full + '"><label>' + esc(label) + '</label><input name="' + esc(name) + '" type="file" accept="image/jpeg,image/png,image/webp"></div>';
  }
  return '<div class="' + full + '"><label>' + esc(label) + '</label><input name="' + esc(name) + '" type="' + type + '" value="' + esc(value) + '" ' + required + ' ' + (options.step ? 'step="' + options.step + '"' : '') + ' ' + (options.min !== undefined ? 'min="' + options.min + '"' : '') + '></div>';
}

function openModal(title, fields, onSave, saveText = "Guardar") {
  $("modalTitle").textContent = title;
  $("modalFields").innerHTML = fields;
  $("modalMessage").textContent = "";
  $("modalSave").textContent = saveText;
  $("modal").showModal();
  $("modalForm").onsubmit = async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    $("modalSave").disabled = true;
    try {
      await onSave(values, form);
      $("modal").close();
      await refreshAll();
      notify("Operación guardada correctamente.");
    } catch (error) {
      $("modalMessage").textContent = error.message || String(error);
    } finally {
      $("modalSave").disabled = false;
    }
  };
}

function productForm(product = null) {
  const choices = [{value:"",label:"Sin categoría"}, ...state.categories.map(c => ({value:c.id,label:c.nombre}))];
  const fields = [
    field("nombre","Nombre","text",product?.nombre || "",{required:true,full:true}),
    field("categoria_id","Categoría","select",product?.categoria_id || "",{choices}),
    field("precio","Precio de venta","number",product?.precio ?? 0,{step:"0.01",min:0,required:true}),
    field("sku","Código / SKU","text",product?.sku || ""),
    field("unidad_medida","Unidad","text",product?.unidad_medida || "pieza"),
    field("precio_mayoreo","Precio mayoreo","number",product?.precio_mayoreo ?? "",{step:"0.01",min:0}),
    field("minimo_mayoreo","Mínimo mayoreo","number",product?.minimo_mayoreo ?? "",{step:"0.01",min:0}),
    field("descripcion","Descripción","textarea",product?.descripcion || "",{full:true}),
    field("imagen","Fotografía del producto","file","",{full:true})
  ].join("");
  openModal(product ? "Editar producto" : "Agregar producto", fields, async (values, form) => {
    const datos = {
      nombre: values.nombre.trim(),
      categoria_id: values.categoria_id || null,
      precio: Number(values.precio || 0),
      sku: values.sku || null,
      unidad_medida: values.unidad_medida || "pieza",
      precio_mayoreo: values.precio_mayoreo === "" ? null : Number(values.precio_mayoreo),
      minimo_mayoreo: values.minimo_mayoreo === "" ? null : Number(values.minimo_mayoreo),
      descripcion: values.descripcion || null
    };
    const productId = await rpc("bd_catalogo_guardar_producto", {
      p_negocio_id: requireBusiness(),
      p_producto_id: product?.id || null,
      p_datos: datos
    });
    const file = form.get("imagen");
    if (file && file.size > 0) {
      const ext = file.name.split(".").pop().toLowerCase();
      const path = requireBusiness() + "/" + productId + "/" + Date.now() + "." + ext;
      const { error } = await sb.storage.from("bd-catalogos").upload(path,file,{
        contentType:file.type,
        upsert:false
      });
      if (error) throw error;
      await rpc("bd_catalogo_imagen_registrar",{
        p_negocio_id:requireBusiness(),
        p_producto_id:productId,
        p_ruta_storage:path,
        p_texto_alternativo:datos.nombre,
        p_es_principal:true
      });
    }
  });
}

function categoryForm(category = null) {
  openModal(category ? "Editar categoría" : "Nueva categoría", [
    field("nombre","Nombre","text",category?.nombre || "",{required:true,full:true}),
    field("descripcion","Descripción","textarea",category?.descripcion || "",{full:true}),
    field("orden","Orden","number",category?.orden ?? 0,{min:0})
  ].join(""), async values => {
    await rpc("bd_catalogo_guardar_categoria",{
      p_negocio_id:requireBusiness(),
      p_categoria_id:category?.id || null,
      p_datos:{nombre:values.nombre,descripcion:values.descripcion,orden:Number(values.orden || 0)}
    });
  });
}

function stockMovementForm(product = null) {
  const choices = state.products.map(p => ({value:p.id,label:p.nombre}));
  openModal("Registrar movimiento de inventario",[
    field("producto_id","Producto","select",product?.id || "",{choices,required:true,full:true}),
    field("tipo","Movimiento","select","entrada",{choices:[
      {value:"entrada",label:"Entrada"},
      {value:"salida",label:"Salida"},
      {value:"ajuste",label:"Ajuste de existencia"}
    ]}),
    field("cantidad","Cantidad","number",1,{min:0,step:"0.01",required:true}),
    field("referencia","Referencia","text",""),
    field("motivo","Observaciones","textarea","",{full:true})
  ].join(""), async values => {
    await rpc("bd_registrar_movimiento_inventario",{
      p_negocio_id:requireBusiness(),
      p_producto_id:values.producto_id,
      p_tipo:values.tipo,
      p_cantidad:Number(values.cantidad),
      p_motivo:values.motivo || null,
      p_referencia:values.referencia || null
    });
  },"Registrar");
}

function insumoForm() {
  openModal("Agregar insumo",[
    field("nombre","Nombre","text","",{required:true,full:true}),
    field("categoria","Categoría","text",""),
    field("unidad_base","Unidad base","select","pieza",{choices:[
      {value:"g",label:"Gramos"},
      {value:"ml",label:"Mililitros"},
      {value:"pieza",label:"Piezas"}
    ]}),
    field("stock_minimo","Stock mínimo","number",0,{min:0,step:"0.01"}),
    field("costo_por_unidad","Costo por unidad","number","",{min:0,step:"0.0001"})
  ].join(""), async values => {
    await rpc("bd_insumo_guardar",{
      p_negocio_id:requireBusiness(),
      p_insumo_id:null,
      p_datos:{
        nombre:values.nombre,
        categoria:values.categoria,
        unidad_base:values.unidad_base,
        stock_minimo:Number(values.stock_minimo || 0),
        costo_por_unidad:values.costo_por_unidad === "" ? null : Number(values.costo_por_unidad)
      }
    });
  });
}

function insumoMovementForm(insumoId) {
  openModal("Movimiento de insumo",[
    field("tipo","Tipo","select","entrada",{choices:[
      {value:"entrada",label:"Entrada"},
      {value:"salida",label:"Salida"},
      {value:"ajuste",label:"Ajuste"}
    ]}),
    field("cantidad","Cantidad","number",1,{min:0.01,step:"0.01",required:true}),
    field("referencia","Referencia","text",""),
    field("motivo","Motivo","textarea","",{full:true})
  ].join(""), async values => {
    await rpc("bd_insumo_movimiento",{
      p_negocio_id:requireBusiness(),
      p_insumo_id:insumoId,
      p_tipo:values.tipo,
      p_cantidad:Number(values.cantidad),
      p_motivo:values.motivo || null,
      p_referencia:values.referencia || null
    });
  },"Registrar");
}

function tableItemForm(number) {
  const choices = state.products.filter(p => p.estado === "activo").map(p => ({value:p.id,label:p.nombre + " · " + money(p.precio)}));
  openModal("Agregar consumo a mesa " + number,[
    field("producto_id","Producto","select","",{choices,required:true,full:true}),
    field("cantidad","Cantidad","number",1,{min:0.01,step:"0.01",required:true}),
    field("observaciones","Observaciones","text","",{full:true})
  ].join(""), async values => {
    await rpc("bd_mesa_abrir",{p_negocio_id:requireBusiness(),p_numero:Number(number)});
    await rpc("bd_mesa_pedido_agregar",{
      p_negocio_id:requireBusiness(),
      p_numero:Number(number),
      p_items:[{id:values.producto_id,qty:Number(values.cantidad),obs:values.observaciones || ""}],
      p_operacion_id:uuid()
    });
  },"Agregar");
}

function payForm(accountId, label) {
  const isMesa = String(label || "").toLowerCase().startsWith("mesa ");
  const openBoxes = (state.cash?.cajas || []).filter(box => box.session);
  if (!isMesa && !openBoxes.length) {
    return notify("Abre una caja antes de cobrar este pedido.",true);
  }
  const fiscalFields = [
    field("rfc","RFC","text",""),
    field("razon_social","Nombre o razón social","text",""),
    field("regimen_fiscal","Régimen fiscal (clave SAT)","text",""),
    field("codigo_postal","Código postal fiscal","text",""),
    field("uso_cfdi","Uso de CFDI (clave SAT)","text",""),
    field("correo_factura","Correo para factura","email","")
  ].join("");
  openModal("Cobrar " + label,[
    ...(!isMesa ? [field("sesion_id","Cobrar en caja","select",openBoxes[0].session.id,{
      required:true,full:true,choices:openBoxes.map(box=>({
        value:box.session.id,
        label:box.name + (box.is_main ? " · Principal" : " · " + box.codigo)
      }))
    })] : []),
    field("metodo","Método de pago","select","efectivo",{choices:[
      {value:"efectivo",label:"Efectivo"},
      {value:"tarjeta",label:"Tarjeta"},
      {value:"transferencia",label:"Transferencia"},
      {value:"otro",label:"Otro"}
    ]}),
    field("referencia","Referencia","text",""),
    field("solicitar_factura","¿El cliente solicita factura?","select","no",{
      choices:[{value:"no",label:"No"},{value:"si",label:"Sí, capturar datos fiscales"}],
      full:true
    }),
    fiscalFields
  ].join(""), async values => {
    const factura = values.solicitar_factura === "si" ? {
      rfc:values.rfc,
      razon_social:values.razon_social,
      regimen_fiscal:values.regimen_fiscal,
      codigo_postal:values.codigo_postal,
      uso_cfdi:values.uso_cfdi,
      correo:values.correo_factura || null
    } : null;
    await rpc("bd_cuenta_cobrar",{
      p_negocio_id:requireBusiness(),
      p_cuenta_id:accountId,
      p_metodo:values.metodo,
      p_operacion_id:uuid(),
      p_referencia:values.referencia || null,
      p_sesion_id:isMesa ? null : values.sesion_id,
      p_factura:factura
    });
  },"Cobrar");
}

function orderForm() {
  const choices = state.products.filter(p => p.estado === "activo").map(p => ({value:p.id,label:p.nombre + " · " + money(p.precio)}));
  openModal("Crear pedido",[
    field("tipo","Tipo de pedido","select","mostrador",{choices:[
      {value:"mostrador",label:"Mostrador"},
      {value:"recoger",label:"Para recoger"},
      {value:"domicilio",label:"Domicilio"}
    ]}),
    field("producto_id","Producto","select","",{choices,required:true,full:true}),
    field("cantidad","Cantidad","number",1,{min:0.01,step:"0.01",required:true}),
    field("nombre_cliente","Cliente","text",""),
    field("telefono","Teléfono","text",""),
    field("direccion","Dirección","text","",{full:true}),
    field("notas","Notas","textarea","",{full:true})
  ].join(""), async values => {
    await rpc("bd_pedido_crear",{
      p_negocio_id:requireBusiness(),
      p_tipo:values.tipo,
      p_nombre_cliente:values.nombre_cliente || null,
      p_telefono:values.telefono || null,
      p_direccion:values.direccion || null,
      p_notas:values.notas || null,
      p_items:[{id:values.producto_id,qty:Number(values.cantidad),obs:""}],
      p_operacion_id:uuid()
    });
  },"Crear pedido");
}

function openCashForm(boxId) {
  const boxes = (state.cash?.cajas || []).filter(box => !box.session && box.status === "activa");
  if (!boxes.length) return notify("No hay cajas disponibles para abrir.",true);
  const selected = boxId || boxes[0].id;
  openModal("Abrir caja",[
    field("caja_id","Caja","select",selected,{
      required:true,full:true,
      choices:boxes.map(box=>({value:box.id,label:box.name + (box.is_main ? " · Principal" : " · " + box.codigo)}))
    }),
    field("fondo","Fondo inicial","number",0,{min:0,step:"0.01",required:true})
  ].join(""), async values => {
    await rpc("bd_caja_abrir",{
      p_negocio_id:requireBusiness(),
      p_caja_id:values.caja_id,
      p_fondo:Number(values.fondo || 0),
      p_operacion_id:uuid()
    });
    await refreshAll();
  },"Abrir caja");
}

function createCashBoxForm() {
  openModal("Agregar caja secundaria",[
    field("nombre","Nombre de la caja","text","",{required:true,full:true}),
    field("ubicacion","Puesto o ubicación","text","",{full:true})
  ].join(""),async values=>{
    await rpc("bd_caja_crear",{
      p_negocio_id:requireBusiness(),
      p_nombre:values.nombre,
      p_ubicacion:values.ubicacion || null
    });
    await refreshAll();
  },"Crear caja");
}

function cashMovementForm(sessionId) {
  const sessions = (state.cash?.cajas || []).filter(box => box.session);
  if (!sessions.length) return notify("Primero abre una caja.",true);
  const selected = sessions.find(box=>box.session.id===sessionId) || sessions[0];
  openModal("Movimiento de caja · " + selected.name,[
    field("tipo","Tipo","select","ingreso",{choices:[
      {value:"ingreso",label:"Ingreso"},
      {value:"retiro",label:"Retiro"},
      {value:"gasto",label:"Gasto"}
    ]}),
    field("monto","Importe","number",0,{min:0.01,step:"0.01",required:true}),
    field("concepto","Concepto","text","",{required:true,full:true})
  ].join(""), async values => {
    await rpc("bd_caja_movimiento",{
      p_negocio_id:requireBusiness(),
      p_caja_id:selected.session.id,
      p_tipo:values.tipo,
      p_monto:Number(values.monto),
      p_concepto:values.concepto,
      p_operacion_id:uuid()
    });
    await refreshAll();
  },"Registrar");
}

function closeCashForm(sessionId) {
  const box = (state.cash?.cajas || []).find(item=>item.session?.id===sessionId);
  if (!box?.session) return notify("La caja seleccionada no tiene una sesión abierta.",true);
  openModal("Corte · " + box.name,[
    field("contado","Efectivo contado","number",0,{min:0,step:"0.01",required:true})
  ].join(""), async values => {
    const result = await rpc("bd_caja_cortar",{
      p_negocio_id:requireBusiness(),
      p_caja_id:box.session.id,
      p_efectivo_contado:Number(values.contado),
      p_operacion_id:uuid()
    });
    notify("Corte realizado en " + box.name + ". Diferencia: " + money(result?.difference || 0));
    await refreshAll();
  },"Realizar corte");
}

async function inviteForm() {
  const roles = await rpc("bd_listar_roles_disponibles",{p_negocio_id:requireBusiness()});
  const choices = (roles || []).map(r => ({value:r.id,label:r.nombre + " · " + r.permisos + " permisos"}));
  openModal("Invitar empleado",[
    field("nombre","Nombre completo","text","",{required:true,full:true}),
    field("correo","Correo de acceso","email","",{required:true,full:true}),
    field("telefono","Teléfono","tel",""),
    field("puesto","Puesto","text",""),
    field("codigo_personal","Código de empleado","text","",{required:true}),
    field("rol_id","Rol","select","",{choices,required:true,full:true})
  ].join(""), async values => {
    const { data, error } = await sb.functions.invoke("bd-negocio-invitar-empleado",{
      body:{
        negocio_id:requireBusiness(),
        nombre:values.nombre,
        correo:values.correo,
        telefono:values.telefono,
        puesto:values.puesto,
        codigo_personal:values.codigo_personal,
        rol_id:values.rol_id
      }
    });
    if (error) throw error;
    if (!data?.ok) throw new Error(data?.error || "No se pudo enviar la invitación.");
  },"Enviar invitación");
}

function promotionForm(promotion = null) {
  const now = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 30);
  const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,16);
  const selected = new Set(promotion?.productos || []);
  const productFields = state.products.map(p =>
    '<label class="recipe-row"><input type="checkbox" name="promo_product_' + esc(p.id) + '" ' +
    (selected.has(p.id) ? "checked" : "") + '><span><strong>' + esc(p.nombre) + '</strong><small>' + money(p.precio) + '</small></span></label>'
  ).join("");
  const fields = [
    field("codigo","Código","text",promotion?.codigo || ("PROMO-" + Math.random().toString(36).slice(2,7).toUpperCase()),{required:true}),
    field("nombre","Nombre","text",promotion?.nombre || "",{required:true}),
    field("tipo_promocion","Tipo","select",promotion?.tipo_promocion || "porcentaje",{choices:[
      {value:"porcentaje",label:"Porcentaje"},
      {value:"monto_fijo",label:"Monto fijo"},
      {value:"precio_especial",label:"Precio especial"},
      {value:"dos_por_uno",label:"Dos por uno"},
      {value:"paquete",label:"Paquete"},
      {value:"envio_gratis",label:"Envío gratis"}
    ]}),
    field("valor","Valor","number",promotion?.valor ?? 10,{min:0,step:"0.01"}),
    field("compra_minima","Compra mínima","number",promotion?.compra_minima ?? 0,{min:0,step:"0.01"}),
    field("descuento_maximo","Descuento máximo","number",promotion?.descuento_maximo ?? "",{min:0,step:"0.01"}),
    field("fecha_inicio","Inicio","datetime-local",promotion?.fecha_inicio ? local(new Date(promotion.fecha_inicio)) : local(now),{required:true}),
    field("fecha_fin","Fin","datetime-local",promotion?.fecha_fin ? local(new Date(promotion.fecha_fin)) : local(end),{required:true}),
    field("limite_usos_total","Límite de usos","number",promotion?.limite_usos_total ?? "",{min:1}),
    field("limite_usos_cliente","Usos por cliente","number",promotion?.limite_usos_cliente ?? "",{min:1}),
    field("descripcion","Descripción","textarea",promotion?.descripcion || "",{full:true}),
    field("estado","Estado","select",promotion?.estado || "borrador",{choices:[
      {value:"borrador",label:"Borrador"},{value:"programada",label:"Programada"},
      {value:"activa",label:"Activa"},{value:"pausada",label:"Pausada"},
      {value:"finalizada",label:"Finalizada"},{value:"cancelada",label:"Cancelada"}
    ]}),
    '<div class="full"><label>Productos incluidos</label><div class="recipe-list">' +
      (productFields || '<p class="muted">No hay productos registrados.</p>') +
    '</div></div>'
  ].join("");
  openModal(promotion ? "Editar promoción" : "Crear promoción",fields,async (values) => {
    const checks=$("modalFields").querySelectorAll('input[type="checkbox"][name^="promo_product_"]');
    const products=Array.from(checks).filter(c=>c.checked).map(c=>c.name.replace("promo_product_",""));
    await rpc("bd_catalogo_promocion_guardar",{
      p_negocio_id:requireBusiness(),
      p_promocion_id:promotion?.id || null,
      p_datos:{
        codigo:values.codigo,
        nombre:values.nombre,
        tipo_promocion:values.tipo_promocion,
        valor:values.valor === "" ? null : Number(values.valor),
        compra_minima:Number(values.compra_minima || 0),
        descuento_maximo:values.descuento_maximo === "" ? null : Number(values.descuento_maximo),
        fecha_inicio:new Date(values.fecha_inicio).toISOString(),
        fecha_fin:new Date(values.fecha_fin).toISOString(),
        limite_usos_total:values.limite_usos_total === "" ? null : Number(values.limite_usos_total),
        limite_usos_cliente:values.limite_usos_cliente === "" ? null : Number(values.limite_usos_cliente),
        descripcion:values.descripcion || null,
        estado:values.estado,
        productos,
        dias_semana:promotion?.dias_semana || [],
        combinable:promotion?.combinable || false
      }
    });
  },promotion ? "Guardar cambios" : "Crear promoción");
}
async function loadReports() {
  const result = await rpc("bd_reportes_resumen",{p_negocio_id:requireBusiness()});
  const payments = Array.isArray(result.pagos) ? result.pagos : [];
  const top = Array.isArray(result.mas_vendidos) ? result.mas_vendidos : [];
  $("reportsContent").innerHTML =
    '<div class="stats-grid inner">' +
    '<article class="stat-card"><span>Ventas</span><strong>' + esc(result.ventas || 0) + '</strong></article>' +
    '<article class="stat-card"><span>Total vendido</span><strong>' + money(result.total) + '</strong></article>' +
    '<article class="stat-card"><span>Ticket promedio</span><strong>' + money(result.ticket_promedio) + '</strong></article>' +
    '<article class="stat-card"><span>Periodo</span><strong style="font-size:13px">' + esc(result.desde) + ' — ' + esc(result.hasta) + '</strong></article></div>' +
    '<h3>Pagos por método</h3><div class="category-list">' + payments.map(p => '<article class="category-card"><strong>' + esc(p.metodo) + '</strong><p>' + money(p.total) + ' · ' + esc(p.operaciones) + ' operaciones</p></article>').join("") + '</div>' +
    '<h3 style="margin-top:20px">Productos más vendidos</h3><div class="table-wrap"><table><thead><tr><th>Producto</th><th>Cantidad</th><th>Total</th></tr></thead><tbody>' +
    top.map(p => '<tr><td>' + esc(p.producto) + '</td><td>' + esc(p.cantidad) + '</td><td>' + money(p.total) + '</td></tr>').join("") +
    '</tbody></table></div>';
}

async function editEmployeeForm(employee) {
  if (!can("empleados.editar")) throw new Error("No tienes permiso para editar empleados.");
  openModal("Editar ficha del empleado", [
    field("puesto", "Puesto", "text", employee.puesto || ""),
    field("notas", "Notas internas", "textarea", employee.notas || "", { full: true })
  ].join(""), async values => {
    await rpc("bd_editar_ficha_empleado", {
      p_negocio_id: requireBusiness(),
      p_usuario_id: employee.usuario_id,
      p_nombre: null,
      p_telefono: null,
      p_puesto: values.puesto || null,
      p_notas: values.notas || null
    });
  });
}

async function employeePermissionsForm(employee) {
  if (!can("empleados.asignar_roles")) throw new Error("No tienes permiso para modificar roles.");
  const rows = await rpc("bd_consultar_permisos_empleado", {
    p_negocio_id: requireBusiness(),
    p_usuario_id: employee.usuario_id
  });
  const active = employee.estado_personal === "activo" && employee.estado_membresia === "activa";
  const permissionFields = (rows || []).map(p =>
    '<label class="permission-row"><input type="checkbox" name="permission_' + esc(p.permiso_id) + '" value="1" ' +
    (p.permitido ? "checked" : "") + ' data-initial="' + (p.permitido ? "true" : "false") + '"' + (active ? "" : " disabled") + '><span><strong>' +
    esc(p.permiso_clave) + '</strong><small>' + esc(p.descripcion || (p.modulo + " · " + p.accion)) +
    ' · ' + esc(p.origen) + '</small></span></label>'
  ).join("");
  const roleChoices = [{ value: "", label: "No cambiar rol" }, ...state.roles.map(r => ({ value: r.id, label: r.nombre }))];
  const roleFields = '<div class="permission-role full"><label>Rol</label><select name="role_id">' +
    roleChoices.map(r => '<option value="' + esc(r.value) + '">' + esc(r.label) + '</option>').join("") +
    '</select><select name="role_action"><option value="assign">Asignar rol adicional</option><option value="remove">Retirar rol</option></select></div>';
  openModal("Permisos de " + (employee.nombre || employee.usuario_id), roleFields +
    '<div class="permission-list full">' + permissionFields + '</div>', async values => {
      if (values.role_id) {
        await rpc("bd_cambiar_rol_empleado", {
          p_negocio_id: requireBusiness(),
          p_usuario_id: employee.usuario_id,
          p_rol_id: values.role_id,
          p_asignar: values.role_action === "assign"
        });
      }
      const checks = $("modalFields").querySelectorAll('input[type="checkbox"][name^="permission_"]');
      for (const check of checks) {
        if (check.disabled || check.checked === (check.dataset.initial === "true")) continue;
        await rpc("bd_cambiar_permiso_empleado", {
          p_negocio_id: requireBusiness(),
          p_usuario_id: employee.usuario_id,
          p_permiso_id: check.name.replace("permission_", ""),
          p_conceder: check.checked
        });
      }
    }, "Guardar permisos");
}

function clientForm(client = null) {
  openModal(client ? "Editar cliente" : "Agregar cliente", [
    field("nombre", "Nombre", "text", client?.nombre || "", { required: true }),
    field("apellido", "Apellidos", "text", client?.apellido || ""),
    field("tipo_cliente", "Tipo de cliente", "select", client?.tipo_cliente || "persona", { choices: [
      { value: "persona", label: "Persona" }, { value: "empresa", label: "Empresa" }
    ] }),
    field("razon_social", "Razón social", "text", client?.razon_social || ""),
    field("rfc", "RFC", "text", client?.rfc || ""),
    field("telefono", "Teléfono", "tel", client?.telefono || ""),
    field("telefono_alternativo", "Teléfono alternativo", "tel", client?.telefono_alternativo || ""),
    field("correo", "Correo", "email", client?.correo || ""),
    field("domicilio", "Domicilio", "text", client?.domicilio || "", { full: true }),
    field("codigo_postal", "Código postal", "text", client?.codigo_postal || ""),
    field("ciudad", "Ciudad", "text", client?.ciudad || ""),
    field("estado_provincia", "Estado", "text", client?.estado_provincia || ""),
    field("pais", "País", "text", client?.pais || "México"),
    field("notas", "Notas", "textarea", client?.notas || "", { full: true })
  ].join(""), async values => {
    await rpc("bd_cliente_guardar", {
      p_negocio_id: requireBusiness(),
      p_cliente_id: client?.id || null,
      p_datos: values
    });
  });
}

function recipeForm(recipe = null) {
  const productChoices = state.products.map(p => ({ value: p.id, label: p.nombre }));
  const existing = new Map((recipe?.insumos || []).map(i => [i.insumo_id, Number(i.cantidad)]));
  const ingredients = state.insumos.map(i =>
    '<label class="recipe-row"><input type="checkbox" name="recipe_' + esc(i.id) + '" ' +
    (existing.has(i.id) ? "checked" : "") + '><span><strong>' + esc(i.nombre) + '</strong><small>' +
    esc(i.unidad_base) + ' · disponible ' + esc(i.stock_actual) + '</small></span><input type="number" name="qty_' +
    esc(i.id) + '" min="0.001" step="0.001" value="' + esc(existing.get(i.id) || "") + '" placeholder="Cantidad"></label>'
  ).join("");
  const fields = field("producto_id", "Producto del catálogo", "select", recipe?.producto_id || "", {
    choices: productChoices, required: true, full: true
  }) + field("notas", "Notas de preparación", "textarea", recipe?.notas || "", { full: true }) +
  '<div class="full"><label>Insumos por porción</label><div class="recipe-list">' +
  (ingredients || '<p class="muted">Primero registra insumos.</p>') + '</div></div>';
  openModal(recipe ? "Editar receta" : "Crear receta", fields, async values => {
    const checks = $("modalFields").querySelectorAll('input[type="checkbox"][name^="recipe_"]');
    const items = [];
    for (const check of checks) {
      if (!check.checked) continue;
      const insumoId = check.name.replace("recipe_", "");
      const qty = Number($("modalFields").querySelector('[name="qty_' + insumoId + '"]').value || 0);
      if (qty <= 0) throw new Error("Indica una cantidad válida para cada insumo seleccionado.");
      items.push({ insumo_id: insumoId, cantidad: qty });
    }
    await rpc("bd_receta_guardar", {
      p_negocio_id: requireBusiness(),
      p_receta_id: recipe?.id || null,
      p_producto_id: values.producto_id,
      p_notas: values.notas || null,
      p_items: items
    });
  }, "Guardar receta");
}

function supplierForm(supplier = null) {
  openModal(supplier ? "Editar proveedor" : "Agregar proveedor", [
    field("nombre", "Nombre", "text", supplier?.nombre || "", { required: true, full: true }),
    field("razon_social", "Razón social", "text", supplier?.razon_social || ""),
    field("rfc", "RFC", "text", supplier?.rfc || ""),
    field("contacto", "Persona de contacto", "text", supplier?.contacto || ""),
    field("telefono", "Teléfono", "tel", supplier?.telefono || ""),
    field("correo", "Correo", "email", supplier?.correo || ""),
    field("domicilio", "Domicilio", "text", supplier?.domicilio || "", { full: true }),
    field("notas", "Notas", "textarea", supplier?.notas || "", { full: true })
  ].join(""), async values => {
    await rpc("bd_proveedor_guardar", {
      p_negocio_id: requireBusiness(),
      p_proveedor_id: supplier?.id || null,
      p_datos: values
    });
  });
}

function purchaseForm() {
  if (!state.suppliers.length) return notify("Primero registra un proveedor.", true);
  if (!state.products.length) return notify("Primero registra productos en el catálogo.", true);
  const productFields = state.products.map(p =>
    '<div class="purchase-row"><label><input type="checkbox" name="purchase_' + esc(p.id) + '"><span><strong>' + esc(p.nombre) + '</strong><small>' + money(p.precio) + ' precio de venta</small></span></label>' +
    '<input type="number" name="qty_' + esc(p.id) + '" min="0.01" step="0.01" value="1" aria-label="Cantidad">' +
    '<input type="number" name="cost_' + esc(p.id) + '" min="0" step="0.01" value="0" aria-label="Costo unitario">' +
    '<input type="number" name="tax_' + esc(p.id) + '" min="0" step="0.01" value="0" aria-label="Impuesto total"></div>'
  ).join("");
  const fields = field("proveedor_id", "Proveedor", "select", "", {
    required: true, full: true, choices: state.suppliers.filter(s => s.estado === "activo").map(s => ({ value: s.id, label: s.nombre }))
  }) +
  '<div class="full"><label>Artículos de la compra</label><div class="purchase-list"><div class="purchase-head"><span>Producto</span><span>Cantidad</span><span>Costo unitario</span><span>Impuesto total</span></div>' +
  productFields + '</div></div>' +
  field("notas", "Notas", "textarea", "", { full: true });
  openModal("Registrar compra", fields, async values => {
    const checks = $("modalFields").querySelectorAll('input[type="checkbox"][name^="purchase_"]');
    const items = [];
    for (const check of checks) {
      if (!check.checked) continue;
      const productId = check.name.replace("purchase_", "");
      const qty = Number($("modalFields").querySelector('[name="qty_' + productId + '"]').value || 0);
      const cost = Number($("modalFields").querySelector('[name="cost_' + productId + '"]').value || 0);
      const tax = Number($("modalFields").querySelector('[name="tax_' + productId + '"]').value || 0);
      if (qty <= 0 || cost < 0 || tax < 0) throw new Error("Revisa cantidad, costo e impuesto de los artículos seleccionados.");
      items.push({ producto_id: productId, cantidad: qty, costo_unitario: cost, descuento: 0, impuesto: tax });
    }
    if (!items.length) throw new Error("Selecciona al menos un producto para la compra.");
    await rpc("bd_compra_crear", {
      p_negocio_id: requireBusiness(),
      p_proveedor_id: values.proveedor_id,
      p_items: items,
      p_notas: values.notas || null,
      p_operacion_id: uuid()
    });
  }, "Crear compra");
}
function receivePurchase(purchase) {
  const pending = (purchase.detalles || []).filter(d => Number(d.cantidad_solicitada) > Number(d.cantidad_recibida));
  if (!pending.length) return notify("Esta compra ya está recibida.", true);
  const fields = pending.map(d => field("qty_" + d.id, d.producto + " · pendiente " + (Number(d.cantidad_solicitada) - Number(d.cantidad_recibida)), "number",
    Number(d.cantidad_solicitada) - Number(d.cantidad_recibida), { min: 0, step: "0.01" })).join("");
  openModal("Recibir compra " + purchase.folio, fields, async values => {
    const items = pending.map(d => ({
      detalle_id: d.id,
      cantidad: Number(values["qty_" + d.id] || 0)
    })).filter(d => d.cantidad > 0);
    if (!items.length) throw new Error("Indica al menos una cantidad recibida.");
    await rpc("bd_compra_recibir", {
      p_negocio_id: requireBusiness(),
      p_compra_id: purchase.id,
      p_items: items,
      p_operacion_id: uuid()
    });
  }, "Confirmar recepción");
}

function purchasePaymentForm(purchase) {
  const due = Math.max(0, Number(purchase.total || 0) - Number(purchase.pagado || 0));
  openModal("Registrar pago · " + purchase.folio, [
    field("monto", "Importe (saldo " + money(due) + ")", "number", due, { min: 0.01, max: due, step: "0.01", required: true }),
    field("metodo", "Método de pago", "select", "efectivo", { choices: [
      { value: "efectivo", label: "Efectivo" }, { value: "transferencia", label: "Transferencia" },
      { value: "tarjeta", label: "Tarjeta" }, { value: "cheque", label: "Cheque" }, { value: "otro", label: "Otro" }
    ] }),
    field("referencia", "Referencia", "text", ""),
    field("notas", "Notas", "text", "")
  ].join(""), async values => {
    await rpc("bd_compra_pago_registrar", {
      p_negocio_id: requireBusiness(),
      p_compra_id: purchase.id,
      p_monto: Number(values.monto),
      p_metodo_pago: values.metodo,
      p_referencia: values.referencia || null,
      p_notas: values.notas || null,
      p_operacion_id: uuid()
    });
  }, "Registrar pago");
}

function driverForm() {
  const choices = state.employees.filter(e => e.estado_personal === "activo").map(e => ({ value: e.usuario_id, label: e.nombre || e.codigo_personal }));
  if (!choices.length) return notify("Primero invita y activa al empleado que será repartidor.", true);
  openModal("Habilitar repartidor", [
    field("usuario_id", "Empleado", "select", "", { choices, required: true, full: true }),
    field("vehiculo", "Tipo de vehículo", "select", "motocicleta", { choices: [
      { value: "motocicleta", label: "Motocicleta" }, { value: "automovil", label: "Automóvil" },
      { value: "bicicleta", label: "Bicicleta" }, { value: "otro", label: "Otro" }
    ] }),
    field("identificador", "Identificador del vehículo", "text", ""),
    field("notas", "Notas", "textarea", "", { full: true })
  ].join(""), async values => {
    await rpc("bd_repartidor_guardar", {
      p_negocio_id: requireBusiness(),
      p_usuario_id: values.usuario_id,
      p_tipo_vehiculo: values.vehiculo,
      p_identificador_vehiculo: values.identificador || null,
      p_notas: values.notas || null
    });
  }, "Habilitar");
}

function assignDeliveryForm(delivery) {
  const choices = state.drivers.map(d => ({ value: d.id, label: d.nombre + (d.tipo_vehiculo ? " · " + d.tipo_vehiculo : "") }));
  if (!choices.length) return notify("Primero habilita un empleado como repartidor.", true);
  openModal("Asignar entrega " + delivery.codigo, [
    field("repartidor_id", "Repartidor", "select", "", { choices, required: true, full: true }),
    field("motivo", "Indicaciones", "textarea", "", { full: true })
  ].join(""), async values => {
    await rpc("bd_entrega_asignar", {
      p_negocio_id: requireBusiness(),
      p_entrega_id: delivery.id,
      p_repartidor_id: values.repartidor_id,
      p_motivo: values.motivo || null
    });
  }, "Asignar");
}

function updateDeliveryForm(delivery) {
  openModal("Actualizar entrega " + delivery.codigo, [
    field("estado", "Nuevo estado", "select", delivery.estado, { choices: [
      { value: "preparando", label: "Preparando" }, { value: "en_camino", label: "En camino" },
      { value: "llegada", label: "Llegada al domicilio" }, { value: "entregada", label: "Entregada" },
      { value: "fallida", label: "Entrega fallida" }, { value: "devuelta", label: "Devuelta" },
      { value: "cancelada", label: "Cancelada" }
    ] }),
    field("descripcion", "Observaciones", "textarea", "", { full: true })
  ].join(""), async values => {
    await rpc("bd_entrega_actualizar", {
      p_negocio_id: requireBusiness(),
      p_entrega_id: delivery.id,
      p_estado: values.estado,
      p_descripcion: values.descripcion || null
    });
  }, "Actualizar");
}

function financeAccountForm() {
  openModal("Nueva cuenta financiera", [
    field("codigo", "Código", "text", "", { required: true }),
    field("nombre", "Nombre de cuenta", "text", "", { required: true }),
    field("tipo", "Tipo", "select", "banco", { choices: [
      { value: "efectivo", label: "Efectivo" }, { value: "banco", label: "Banco" },
      { value: "tarjeta", label: "Tarjeta" }, { value: "digital", label: "Digital" }, { value: "otro", label: "Otro" }
    ] }),
    field("institucion", "Institución", "text", ""),
    field("referencia", "Referencia", "text", ""),
    field("saldo_inicial", "Saldo inicial", "number", 0, { min: 0, step: "0.01" })
  ].join(""), async values => {
    await rpc("bd_finanzas_cuenta_guardar", {
      p_negocio_id: requireBusiness(), p_cuenta_id: null, p_datos: values
    });
  });
}

function financeMovementForm() {
  if (!state.financeAccounts.length) return notify("Primero crea una cuenta financiera.", true);
  openModal("Registrar movimiento financiero", [
    field("tipo", "Tipo", "select", "ingreso", { choices: [
      { value: "ingreso", label: "Ingreso" }, { value: "egreso", label: "Egreso" },
      { value: "transferencia", label: "Transferencia entre cuentas" }
    ] }),
    field("cuenta_id", "Cuenta de origen", "select", "", { required: true, choices: state.financeAccounts.map(a => ({ value: a.id, label: a.nombre + " · " + money(a.saldo) })) }),
    field("cuenta_destino_id", "Cuenta destino (solo transferencia)", "select", "", { choices: [{ value: "", label: "No aplica" }, ...state.financeAccounts.map(a => ({ value: a.id, label: a.nombre }))] }),
    field("concepto", "Concepto", "text", "", { required: true, full: true }),
    field("monto", "Importe", "number", 0, { min: 0.01, step: "0.01", required: true }),
    field("descripcion", "Descripción", "textarea", "", { full: true }),
    field("referencia", "Referencia", "text", "")
  ].join(""), async values => {
    await rpc("bd_finanzas_movimiento_registrar", {
      p_negocio_id: requireBusiness(),
      p_cuenta_id: values.cuenta_id,
      p_cuenta_destino_id: values.tipo === "transferencia" ? values.cuenta_destino_id : null,
      p_tipo: values.tipo,
      p_concepto: values.concepto,
      p_monto: Number(values.monto),
      p_descripcion: values.descripcion || null,
      p_referencia: values.referencia || null,
      p_operacion_id: uuid()
    });
  }, "Registrar movimiento");
}

async function handleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;
  const product = state.products.find(p => p.id === id);
  const category = state.categories.find(c => c.id === id);

  if (action === "edit-product") return productForm(product);
  if (action === "toggle-product") {
    await rpc("bd_catalogo_producto_estado",{
      p_negocio_id:requireBusiness(),p_producto_id:id,p_estado:product.estado === "activo" ? "inactivo" : "activo"
    });
    await refreshAll();
    return;
  }
  if (action === "publish-product") {
    await rpc("bd_catalogo_producto_publicacion",{
      p_negocio_id:requireBusiness(),p_producto_id:id,p_publicado:product.publicado !== true
    });
    await refreshAll();
    return;
  }
  if (action === "edit-category") return categoryForm(category);
  if (action === "toggle-category") {
    const active = category.estado === "activa" || category.estado === "activo";
    await rpc("bd_catalogo_categoria_estado",{
      p_negocio_id:requireBusiness(),p_categoria_id:id,p_estado:active ? "inactiva" : "activa"
    });
    await refreshAll();
    return;
  }
  if (action === "move-insumo") return insumoMovementForm(id);
  if (action === "open-table") {
    await rpc("bd_mesa_abrir",{p_negocio_id:requireBusiness(),p_numero:Number(button.dataset.number)});
    await refreshAll();
    return;
  }
  if (action === "add-table-item") return tableItemForm(button.dataset.number);
  if (action === "request-bill") {
    const result = await rpc("bd_mesa_solicitar_cuenta",{p_negocio_id:requireBusiness(),p_numero:Number(button.dataset.number)});
    if (confirm("La cuenta de la mesa es " + money(result.total) + ". ¿Deseas cobrarla ahora?")) {
      return payForm(button.dataset.account,"mesa " + button.dataset.number);
    }
    await refreshAll();
    return;
  }
  if (action === "pay-order") return payForm(id,"pedido");
  if (action === "cash-open") return openCashForm(button.dataset.box);
  if (action === "cash-movement") return cashMovementForm(button.dataset.session);
  if (action === "cash-close") return closeCashForm(button.dataset.session);
  if (action === "cash-add") return createCashBoxForm();
  if (action === "edit-client") {
    const client = state.clients.find(c => c.id === id);
    if (client) return clientForm(client);
  }
  if (action === "edit-recipe") {
    const recipe = state.recipes.find(r => r.id === id);
    if (recipe) return recipeForm(recipe);
  }
  if (action === "edit-supplier") {
    const supplier = state.suppliers.find(s => s.id === id);
    if (supplier) return supplierForm(supplier);
  }
  if (action === "receive-purchase") {
    const purchase = state.purchases.find(p => p.id === id);
    if (purchase) return receivePurchase(purchase);
  }
  if (action === "pay-purchase") {
    const purchase = state.purchases.find(p => p.id === id);
    if (purchase) return purchasePaymentForm(purchase);
  }
  if (action === "assign-delivery") {
    const delivery = state.deliveries.find(d => d.id === id);
    if (delivery) return assignDeliveryForm(delivery);
  }
  if (action === "update-delivery") {
    const delivery = state.deliveries.find(d => d.id === id);
    if (delivery) return updateDeliveryForm(delivery);
  }
  if (action === "edit-employee") {
    const employee = state.employees.find(e => e.usuario_id === id);
    if (employee) return editEmployeeForm(employee);
  }
  if (action === "employee-permissions") {
    const employee = state.employees.find(e => e.usuario_id === id);
    if (employee) return employeePermissionsForm(employee);
  }
  if (action === "toggle-employee") {
    await rpc("bd_cambiar_estado_empleado",{
      p_negocio_id:requireBusiness(),
      p_usuario_id:id,
      p_estado:button.dataset.state === "activo" ? "inactivo" : "activo"
    });
    await refreshAll();
    return;
  }
  if (action === "edit-promotion") {
    const promotion = state.promotions.find(p => p.id === id);
    if (promotion) return promotionForm(promotion);
  }
  if (action === "toggle-promotion") {
    const next = button.dataset.state === "activa" ? "pausada" : "activa";
    await rpc("bd_catalogo_promocion_estado",{
      p_negocio_id:requireBusiness(),p_promocion_id:id,p_estado:next
    });
    await refreshAll();
  }
}

let pendingMfaFactorId = null;
let pendingMfaChallengeId = null;

async function requireAal2() {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  if (data.currentLevel === "aal2") return true;
  if (data.nextLevel !== "aal2") return true;

  const { data: factorsData, error: factorsError } = await sb.auth.mfa.listFactors();
  if (factorsError) throw factorsError;
  const verifiedTotp = (factorsData.totp || []).find(factor => factor.status === "verified");
  if (!verifiedTotp) {
    throw new Error("Esta cuenta requiere verificación en dos pasos, pero no tiene un factor TOTP verificado. No se modificó la seguridad de la cuenta.");
  }

  const { data: challengeData, error: challengeError } = await sb.auth.mfa.challenge({
    factorId: verifiedTotp.id
  });
  if (challengeError) throw challengeError;

  pendingMfaFactorId = verifiedTotp.id;
  pendingMfaChallengeId = challengeData.id;
  $("loginForm").hidden = true;
  $("inviteForm").hidden = true;
  $("mfaForm").hidden = false;
  $("mfaCode").value = "";
  $("authMessage").textContent = "";
  $("mfaMessage").textContent = "Escribe el código de 6 dígitos de tu aplicación autenticadora.";
  $("authScreen").hidden = false;
  $("workspace").hidden = true;
  $("noBusinessScreen").hidden = true;
  $("mfaCode").focus();
  return false;
}

async function startSession() {
  const { data, error } = await sb.auth.getUser();
  if (error) throw error;
  state.user = data.user;
  if (!state.user) return false;
  $("userEmail").textContent = state.user.email || "Cuenta activa";
  $("userInitials").textContent = String(state.user.email || "BD").slice(0,2).toUpperCase();
  const ok = await loadBusinesses();
  if (!ok) return true;
  $("noBusinessScreen").hidden = true;
  $("authScreen").hidden = true;
  $("workspace").hidden = false;
  await refreshAll();
  setView("home");
  return true;
}

$("loginForm").addEventListener("submit",async event => {
  event.preventDefault();
  showAuthMessage("Validando acceso…",false);
  const button = event.currentTarget.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await sb.auth.signInWithPassword({
      email:$("email").value.trim(),
      password:$("password").value
    });
    if (error) throw error;
    await startSession();
  } catch (error) {
    showAuthMessage(error.message || String(error));
  } finally {
    button.disabled = false;
  }
});

$("mfaForm").addEventListener("submit",async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button[type="submit"]');
  const code = $("mfaCode").value.replace(/\\s/g,"");
  if (!/^\\d{6}$/.test(code)) {
    $("mfaMessage").textContent = "Escribe los 6 dígitos del código.";
    return;
  }
  button.disabled = true;
  $("mfaMessage").textContent = "Verificando segundo factor…";
  try {
    if (!pendingMfaFactorId || !pendingMfaChallengeId) {
      throw new Error("La verificación expiró. Inicia sesión nuevamente.");
    }
    const { error } = await sb.auth.mfa.verify({
      factorId: pendingMfaFactorId,
      challengeId: pendingMfaChallengeId,
      code
    });
    if (error) throw error;
    const { data: assurance, error: assuranceError } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.currentLevel !== "aal2") {
      throw new Error("No se pudo confirmar el nivel de seguridad AAL2. Intenta nuevamente.");
    }
    pendingMfaFactorId = null;
    pendingMfaChallengeId = null;
    $("mfaForm").hidden = true;
    $("mfaMessage").textContent = "";
    await startSession();
  } catch (error) {
    $("mfaMessage").textContent = error.message || String(error);
    $("mfaCode").value = "";
    $("mfaCode").focus();
  } finally {
    button.disabled = false;
  }
});

$("inviteForm").addEventListener("submit",async event => {
  event.preventDefault();
  const password = $("invitePassword").value;
  const confirmation = $("invitePassword2").value;
  if (password.length < 8 || password !== confirmation) {
    $("inviteMessage").textContent = "Las contraseñas deben coincidir y tener al menos 8 caracteres.";
    return;
  }

  const button = $("inviteForm").querySelector('button[type="submit"]');
  button.disabled = true;
  $("inviteMessage").textContent = "Guardando tu contraseña…";
  try {
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      throw new Error("La invitación no tiene una sesión válida. El enlace pudo vencer; solicita que Administración reenvíe la invitación.");
    }

    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;

    $("invitePassword").value = "";
    $("invitePassword2").value = "";
    history.replaceState({},document.title,location.pathname);
    $("inviteForm").hidden = true;
    $("loginForm").hidden = false;
    $("password").value = "";
    showAuthMessage("Contraseña creada correctamente. Inicia sesión con tu correo y la nueva contraseña.",false);
  } catch (error) {
    $("inviteMessage").textContent = error.message || String(error);
  } finally {
    button.disabled = false;
  }
});

$("forgotPassword").addEventListener("click",async () => {
  const email = $("email").value.trim();
  if (!email) return showAuthMessage("Escribe tu correo para enviar el enlace.");
  try {
    const redirectTo = new URL("./negocio.html?auth=invite",location.href).toString();
    const { error } = await sb.auth.resetPasswordForEmail(email,{redirectTo});
    if (error) throw error;
    showAuthMessage("Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.",false);
  } catch (error) {
    showAuthMessage(error.message || String(error));
  }
});

$("emptyLogout").addEventListener("click",async () => {
  await sb.auth.signOut();
  location.reload();
});
$("logoutButton").addEventListener("click",async () => {
  await sb.auth.signOut();
  location.reload();
});
$("businessSelect").addEventListener("change",async event => {
  state.business = state.businesses.find(b => b.negocio_id === event.target.value);
  try {
    await refreshAll();
    setView("home");
  } catch (error) {
    notify(error.message || String(error),true);
  }
});
$("mainNav").addEventListener("click",event => {
  const button = event.target.closest("[data-view]");
  if (button) setView(button.dataset.view);
});
$("workspace").addEventListener("click",async event => {
  const action = event.target.closest("[data-action]");
  const go = event.target.closest("[data-go]");
  if (go) return setView(go.dataset.go);
  if (!action) return;
  try {
    await handleAction(action);
  } catch (error) {
    notify(error.message || String(error),true);
  }
});
$("mobileMenu").addEventListener("click",() => $("sidebar").classList.toggle("open"));
$("newProduct").addEventListener("click",() => productForm());
$("newCategory").addEventListener("click",() => categoryForm());
$("newStockMovement").addEventListener("click",() => stockMovementForm());
$("newInsumo").addEventListener("click",() => insumoForm());
$("newRecipe").addEventListener("click",() => recipeForm());
$("newClient").addEventListener("click",() => clientForm());
$("clientSearch").addEventListener("input",() => renderClients());
$("newSupplier").addEventListener("click",() => supplierForm());
$("newPurchase").addEventListener("click",() => purchaseForm());
$("enableDriver").addEventListener("click",() => driverForm());
$("newFinanceAccount").addEventListener("click",() => financeAccountForm());
$("newFinanceMovement").addEventListener("click",() => financeMovementForm());
$("addTable").addEventListener("click",() => openModal("Agregar mesa",field("nombre","Nombre de mesa","text","",{full:true}),async values => {
  await rpc("bd_mesa_agregar",{p_negocio_id:requireBusiness(),p_nombre:values.nombre || null});
}));
$("newOrder").addEventListener("click",() => orderForm());
$("cashOpen").addEventListener("click",() => openCashForm());
$("cashAdd").addEventListener("click",() => createCashBoxForm());
$("cashMovement").addEventListener("click",() => cashMovementForm());
$("inviteEmployee").addEventListener("click",() => inviteForm().catch(error => notify(error.message,true)));
$("newPromotion").addEventListener("click",() => promotionForm());
$("refreshReports").addEventListener("click",() => loadReports().catch(error => notify(error.message,true)));
$("productSearch").addEventListener("input",() => renderProducts());
$("productFilter").addEventListener("change",() => renderProducts());
$("modalClose").addEventListener("click",() => $("modal").close());
$("modalCancel").addEventListener("click",() => $("modal").close());

function isBusinessInviteUrl() {
  const params = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  return params.get("auth") === "invite" ||
    params.get("bd-recovery") === "1" ||
    hash.get("type") === "invite" ||
    hash.get("type") === "recovery";
}

function showInviteActivation(message = "La invitación fue validada. Crea la contraseña de tu cuenta.") {
  $("loginForm").hidden = true;
  $("mfaForm").hidden = true;
  $("inviteForm").hidden = false;
  $("authScreen").hidden = false;
  $("workspace").hidden = true;
  $("noBusinessScreen").hidden = true;
  $("inviteMessage").textContent = message;
  $("invitePassword").focus();
}

sb.auth.onAuthStateChange((event, session) => {
  if ((event === "SIGNED_IN" || event === "PASSWORD_RECOVERY") &&
      isBusinessInviteUrl() && session) {
    showInviteActivation();
  }
});

(async function init() {
  try {
    const params = new URLSearchParams(location.search);
    const code = params.get("code");
    if (code) {
      const { error: exchangeError } = await sb.auth.exchangeCodeForSession(code);
      if (exchangeError) throw exchangeError;
    }

    const { data, error } = await sb.auth.getSession();
    if (error) throw error;

    if (isBusinessInviteUrl()) {
      if (data.session) {
        showInviteActivation();
      } else {
        showInviteActivation("El enlace llegó a la pantalla de activación, pero Supabase no entregó una sesión válida. El enlace pudo vencer o no completó su verificación. No escribas una contraseña todavía; solicita un enlace nuevo desde Administración.");
        $("invitePassword").disabled = true;
        $("invitePassword2").disabled = true;
        $("inviteForm").querySelector('button[type="submit"]').disabled = true;
      }
      return;
    }

    if (data.session) await startSession();
  } catch (error) {
    if (isBusinessInviteUrl()) {
      showInviteActivation("No se pudo validar el enlace: " + (error.message || String(error)));
    } else {
      showAuthMessage(error.message || String(error));
    }
  }
})();
