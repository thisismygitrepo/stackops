import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/assets/bundle/",
  build: {
    outDir: "../src/stackops/scripts/python/helpers/helpers_webui/web_assets/bundle",
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      external: /^\/vendor\//,
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: "react", test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: "core", test: /src\/scripts\/(theme|state|dom|DomNode)\./ },
          ],
        },
      },
    },
  },
});
