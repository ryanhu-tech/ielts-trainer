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
    const hash = createHash("sha256");
    for (const name of Object.keys(bundle).sort()) hash.update(name).update(bundle[name].code ?? bundle[name].source);
    const files = publicFiles().sort();
    for (const f of files) hash.update(f).update(readFileSync(join("public", f)));
    const template = readFileSync("src/sw.template.js", "utf8");
    hash.update(template);
    const precache = ["./", ...Object.keys(bundle).filter(f => f !== "index.html"), ...files];
    this.emitFile({
      type: "asset",
      fileName: "sw.js",
      source: template
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", JSON.stringify(precache)),
    });
  },
});

export default defineConfig({
  base: "./",
  // Commit time, shown on the records page to tell which version a phone runs
  define: { __BUILT__: JSON.stringify(execFileSync("git", ["log", "-1", "--format=%cI"], { encoding: "utf8" }).trim()) },
  plugins: [serviceWorker()],
  test: { include: ["tests/unit/**/*.test.ts"] },
});
