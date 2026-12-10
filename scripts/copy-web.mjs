import { cp, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDirectory = path.join(projectRoot, "www");

const requiredFiles = [
  "index.html",
  "styles.css",
  "supabase.js",
  "app.js",
  "manifest.webmanifest",
  "sw.js",
  "catalogo.html",
  "catalogo-publico.css",
  "catalogo-publico.js",
  "negocio.html",
  "negocio.css",
  "negocio.js",
  "suscripciones.html",
  "suscripciones.css",
  "suscripciones.js"
];

for (const file of requiredFiles) {
  const source = path.join(projectRoot, file);

  try {
    await stat(source);
  } catch {
    throw new Error(`Falta el archivo requerido para Android: ${file}`);
  }
}

await rm(webDirectory, { recursive: true, force: true });
await mkdir(webDirectory, { recursive: true });

for (const file of requiredFiles) {
  await cp(
    path.join(projectRoot, file),
    path.join(webDirectory, file)
  );
}

await cp(
  path.join(projectRoot, "assets"),
  path.join(webDirectory, "assets"),
  { recursive: true }
);

console.log("Archivos web preparados correctamente en /www.");
