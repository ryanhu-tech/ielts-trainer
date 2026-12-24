import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";

const publicFiles = (dir = "public") =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? publicFiles(join(dir, e.name)) : [relative("public", join(dir, e.name))]);

// Emit sw.js with a precache list; its version changes whenever any file changes
const serviceWorker = () => ({
  name: "service-worker",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const digest = data => createHash("sha256").update(data).digest("hex").slice(0, 12);
    const precache = [
      ...Object.keys(bundle).sort().map(f => [f === "index.html" ? "./" : f, bundle[f].code ?? bundle[f].source]),
      ...publicFiles().sort().map(f => [f, readFileSync(join("public", f))]),
    ].map(([file, data]) => `${file}?v=${digest(data)}`);
    const template = readFileSync("src/sw.template.js", "utf8");
    this.emitFile({
      type: "asset",
      fileName: "sw.js",
      source: template
        .replace("__VERSION__", digest(template + precache.join()))
        .replace("__FILES__", JSON.stringify(precache)),
    });
  },
});

export default defineConfig({
  base: "./",
  // Commit time, shown on the home page to tell which version a phone runs
  define: { __BUILT__: JSON.stringify(execFileSync("git", ["log", "-1", "--format=%cI"], { encoding: "utf8" }).trim()) },
  plugins: [serviceWorker()],
  test: { include: ["tests/unit/**/*.test.ts"] },
});
