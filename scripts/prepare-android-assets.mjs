import { copyFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(projectRoot, "assets", "icon-512.png");
const destination = path.join(projectRoot, "assets", "icon.png");

await stat(source);
await copyFile(source, destination);

console.log("Icono principal preparado desde assets/icon-512.png.");
