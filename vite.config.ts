import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import dts from "vite-plugin-dts";

import packageJson from "./package.json" with { type: "json" };

// Never bundle runtime dependencies: React (including react/jsx-runtime) must
// come from the consumer so React 18 and 19 both work, and zod is shared.
const externalPackages = [
  ...Object.keys(packageJson.peerDependencies),
  ...Object.keys(packageJson.dependencies),
];
const isExternal = (id: string) =>
  externalPackages.some((name) => id === name || id.startsWith(`${name}/`));

export default defineConfig({
  cacheDir: ".vite-cache",
  plugins: [
    react(),
    dts({
      insertTypesEntry: true,
      rollupTypes: false,
      tsconfigPath: "./tsconfig.app.json",
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.test.tsx",
        "src/main.tsx",
        "src/demo/**",
      ],
    }),
  ],
  build: {
    sourcemap: true,
    lib: {
      entry: path.resolve(__dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "nitro-platemap.es.js",
    },
    rollupOptions: {
      external: isExternal,
    },
  },
  test: {
    environment: "jsdom",
    exclude: ["e2e/**", "node_modules/**", ".packed-test/**"],
  },
});
