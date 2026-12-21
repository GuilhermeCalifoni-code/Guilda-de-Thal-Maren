import { defineConfig } from "vite";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
// v7.9.6 package exports point to dist/development even for a production
// Vite build. Select the package's own ESM production entry only during build.
export default defineConfig(({ command, mode }) => {
  const production = command === "build" && mode === "production";
  const routerRoot = dirname(require.resolve("react-router/package.json"));
  return {
    // Permit only the standalone, data-free UI showcase on Vercel previews.
    // Real authentication and development fixtures retain their existing guard.
    define: {
      __LANTERNA_PREVIEW__: JSON.stringify(process.env.VERCEL_ENV === "preview"),
    },
    resolve: {
      alias: production
        ? [
            {
              find: /^react-router$/,
              replacement: join(routerRoot, "dist/production/index.mjs"),
            },
          ]
        : [],
    },
    plugins: production
      ? [
          {
            name: "verify-production-router",
            generateBundle(_, bundle) {
              const modules = Object.values(bundle).flatMap((chunk) =>
                chunk.type === "chunk" ? chunk.moduleIds : [],
              );
              const router = modules.filter((id) => /react-router[\\/]dist[\\/]/.test(id));
              if (!router.length || router.some((id) => !/dist[\\/]production[\\/]/.test(id))) {
                this.error("React Router was not bundled exclusively from dist/production.");
              }
              this.info("Verified React Router production modules: " + router.length);
            },
          },
        ]
      : [],
  };
});
