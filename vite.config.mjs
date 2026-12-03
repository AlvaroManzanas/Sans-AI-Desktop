import { defineConfig } from "vite";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  base: "./",
  root: resolve(root, "src"),
  publicDir: resolve(root, "public"),
  build: {
    outDir: resolve(root, "dist"),
    emptyOutDir: true,
    target: "chrome140",
    sourcemap: false,
    rollupOptions: {
      input: {
        index: resolve(root, "src/index.html"),
        help: resolve(root, "src/help.html"),
        about: resolve(root, "src/about.html")
      }
    }
  },
  worker: {
    format: "es"
  }
});
