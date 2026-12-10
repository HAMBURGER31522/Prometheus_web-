import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const katexDist = fileURLToPath(new URL("./node_modules/katex/dist", import.meta.url));

export default defineConfig({
  root: "src/web",
  plugins: [
    react(),
    {
      name: "prometheus-katex-dev",
      configureServer(server) {
        server.middlewares.use("/katex", async (req, res, next) => {
          const clean = (req.url ?? "").split("?", 1)[0].replace(/^\/+/, "");
          if (!clean || clean.includes("..")) return next();
          try {
            const data = await readFile(join(katexDist, clean));
            res.setHeader(
              "Content-Type",
              clean.endsWith(".css") ? "text/css; charset=utf-8" : "font/woff2",
            );
            res.end(data);
          } catch {
            next();
          }
        });
      },
    },
  ],
  build: { outDir: "../../dist-web", emptyOutDir: true },
});
