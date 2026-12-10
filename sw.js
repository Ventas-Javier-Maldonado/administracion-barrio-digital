"use strict";

const CACHE_NAME = "barrio-administracion-v19";

const CORE = [
  "./",
  "./index.html",
  "./styles.css",
  "./supabase.js",
  "./app.js",
  "./negocio.html",
  "./negocio.css",
  "./negocio.js",
  "./suscripciones.html",
  "./suscripciones.css",
  "./suscripciones.js",
  "./manifest.webmanifest",
  "./catalogo.html",
  "./catalogo-publico.css",
  "./catalogo-publico.js",
  "./assets/icon-192.png",
  "./assets/icon-512.png"
];

const INDEX_URL = new URL("./index.html", self.location.href).href;

const STATIC_PATHS = new Set(
  CORE
    .filter(resource => resource !== "./")
    .map(resource => new URL(resource, self.location.href).pathname)
);

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      for (const resource of CORE) {
        try {
          await cache.add(resource);
        } catch (error) {
          console.error("No se pudo guardar en caché:", resource, error);
        }
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(key =>
            key.startsWith("barrio-administracion-") &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  /*
   * Las navegaciones reciben el HTML de la aplicación.
   * Solo se guarda con la ruta fija index.html, nunca con parámetros
   * de URL que puedan acompañar enlaces de recuperación o acceso.
   */
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);

          if (response && response.ok) {
            const requestedPath = new URL(request.url).pathname;
            const applicationPath = new URL("./", self.location.href).pathname;
            const indexPath = new URL("./index.html", self.location.href).pathname;

            if (requestedPath === applicationPath || requestedPath === indexPath) {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(INDEX_URL, response.clone());
            }
          }

          return response;
        } catch (error) {
          const cachedPage = await caches.match(INDEX_URL);

          if (cachedPage) return cachedPage;

          return new Response(
            "Sin conexión. Revisa tu conexión a internet.",
            {
              status: 503,
              headers: {
                "Content-Type": "text/plain; charset=utf-8"
              }
            }
          );
        }
      })()
    );

    return;
  }

  /* Solo se almacenan archivos estáticos expresamente autorizados. */
  if (url.search || !STATIC_PATHS.has(url.pathname)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);

      if (cached) return cached;

      try {
        const response = await fetch(request);

        if (response && response.ok) {
          await cache.put(request, response.clone());
        }

        return response;
      } catch (error) {
        return new Response(
          "Recurso no disponible sin conexión.",
          {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          }
        );
      }
    })()
  );
});
