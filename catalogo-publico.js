"use strict";

const API_URL = "https://ujcdbtxsdqzteterqgzx.supabase.co/functions/v1/bd-catalogo-publico";
const state = { catalog: null, products: [], categories: [], promotions: [], category: "all", search: "" };
const $ = id => document.getElementById(id);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[char]);
}

function money(value, currency) {
  if (value == null || value === "") return "";
  try {
    return new Intl.NumberFormat("es-MX", { style: "currency", currency: currency || "MXN" }).format(Number(value));
  } catch {
    return "$" + Number(value).toFixed(2);
  }
}

function showMessage(message) {
  $("catalogMessage").textContent = message;
  $("catalogMessage").hidden = false;
  $("productsSection").hidden = true;
  $("promotionSection").hidden = true;
}

function renderPromotions() {
  const items = state.promotions;
  if (!items.length) {
    $("promotionSection").hidden = true;
    return;
  }
  $("promotionList").innerHTML = items.map(item => {
    let tag = "Promoción";
    if (item.tipo_promocion === "porcentaje") tag = Number(item.valor) + "% de descuento";
    else if (item.tipo_promocion === "monto_fijo") tag = money(item.valor, state.catalog.moneda) + " de descuento";
    else if (item.tipo_promocion === "dos_por_uno") tag = "2 por 1";
    else if (item.tipo_promocion === "envio_gratis") tag = "Envío gratis";
    else if (item.tipo_promocion === "precio_especial") tag = "Precio especial";
    else if (item.tipo_promocion === "paquete") tag = "Paquete especial";
    return '<article class="promotion-card"><span class="promotion-tag">' + escapeHtml(tag) + '</span><strong>' + escapeHtml(item.nombre) + '</strong><p>' + escapeHtml(item.descripcion || "Consulta esta promoción en el negocio.") + '</p></article>';
  }).join("");
  $("promotionSection").hidden = false;
}

function renderCategories() {
  const buttons = [{ id: "all", nombre: "Todos" }].concat(state.categories);
  $("categoryFilters").innerHTML = buttons.map(item =>
    '<button class="category-filter' + (state.category === item.id ? " active" : "") + '" type="button" data-category="' + escapeHtml(item.id) + '">' + escapeHtml(item.nombre) + '</button>'
  ).join("");
}

function renderProducts() {
  const term = state.search.trim().toLocaleLowerCase("es-MX");
  const filtered = state.products.filter(product => {
    const categoryMatch = state.category === "all" || product.categoria_id === state.category;
    const categoryName = state.categories.find(category => category.id === product.categoria_id)?.nombre || product.categoria_nombre || "Producto";
    const textMatch = [product.nombre, product.descripcion, categoryName]
      .some(value => String(value || "").toLocaleLowerCase("es-MX").includes(term));
    return categoryMatch && textMatch;
  });
  $("productGrid").innerHTML = filtered.length ? filtered.map(product => {
    const photo = (product.imagenes || []).find(item => item.es_principal) || (product.imagenes || [])[0];
    const image = photo && photo.url
      ? '<img loading="lazy" src="' + escapeHtml(photo.url) + '" alt="' + escapeHtml(photo.texto_alternativo || product.nombre) + '">'
      : '<span class="image-placeholder">Sin fotografía</span>';
    const price = state.catalog.mostrar_precios ? '<div class="product-price">' + escapeHtml(money(product.precio, state.catalog.moneda)) + '</div>' : "";
    const wholesale = state.catalog.mostrar_precios && product.precio_mayoreo != null
      ? '<div class="product-wholesale">Mayoreo: ' + escapeHtml(money(product.precio_mayoreo, state.catalog.moneda)) + ' · Desde ' + escapeHtml(product.minimo_mayoreo || "—") + '</div>'
      : "";
    return '<article class="product-card"><div class="product-image">' + image + '</div><div class="product-info"><p class="product-category">' + escapeHtml(state.categories.find(category => category.id === product.categoria_id)?.nombre || product.categoria_nombre || "Producto") + '</p><h3>' + escapeHtml(product.nombre) + '</h3><p class="product-description">' + escapeHtml(product.descripcion || "") + '</p>' + price + wholesale + '</div></article>';
  }).join("") : '<div class="message-card">No encontramos productos con esa búsqueda.</div>';
}

function renderCatalog(data) {
  state.catalog = data.catalogo || {};
  state.products = data.productos || [];
  state.categories = data.categorias || [];
  state.promotions = data.promociones || [];
  document.title = (state.catalog.nombre || data.negocio?.nombre || "Catálogo") + " | Barrio Digital";
  $("catalogIntro").innerHTML = '<p class="eyebrow">CATÁLOGO DIGITAL</p><h1>' + escapeHtml(state.catalog.nombre || data.negocio?.nombre || "Catálogo") + '</h1><p>' + escapeHtml(state.catalog.descripcion || "Conoce nuestros productos y promociones.") + '</p>';
  $("shareCatalog").hidden = false;
  $("productsSection").hidden = false;
  $("catalogMessage").hidden = true;
  renderPromotions();
  renderCategories();
  renderProducts();
}

async function loadCatalog() {
  const slug = new URLSearchParams(window.location.search).get("slug") || "";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 100) {
    showMessage("El enlace del catálogo no es válido.");
    return;
  }
  try {
    const response = await fetch(API_URL + "?slug=" + encodeURIComponent(slug), {
      method: "GET",
      headers: { "Accept": "application/json" },
      cache: "no-store"
    });
    const data = await response.json();
    if (!response.ok || data.ok !== true) {
      showMessage(data.error || "Este catálogo no está disponible.");
      return;
    }
    renderCatalog(data);
  } catch (error) {
    showMessage("No fue posible conectar con el catálogo. Revisa tu conexión e inténtalo de nuevo.");
  }
}

$("productSearch").addEventListener("input", event => {
  state.search = event.target.value;
  renderProducts();
});

$("categoryFilters").addEventListener("click", event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  state.category = button.dataset.category;
  renderCategories();
  renderProducts();
});

$("shareCatalog").addEventListener("click", async () => {
  const shareData = { title: document.title, url: window.location.href };
  try {
    if (navigator.share) await navigator.share(shareData);
    else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(window.location.href);
      $("shareCatalog").textContent = "Enlace copiado";
    }
  } catch (error) {
    if (error.name !== "AbortError") $("shareCatalog").textContent = "No se pudo compartir";
  }
});

loadCatalog();
