import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

const candidates = [
  resolve(root, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"),
  resolve(root, "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs"),
];

const src = candidates.find((p) => existsSync(p));
if (src) {
  const destDir = resolve(root, "public");
  mkdirSync(destDir, { recursive: true });
  copyFileSync(src, resolve(destDir, "pdf.worker.min.mjs"));
}
