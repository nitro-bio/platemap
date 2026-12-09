// Pack the library exactly as npm would publish it, install the tarball into
// a fixture app, and build that app once against React 18 and once against
// React 19.
import { execFileSync } from "node:child_process";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = join(root, ".packed-test");
const fixture = join(output, "consumer");
const packagePath = join(fixture, "node_modules/@nitro-bio/platemap");

await rm(output, { recursive: true, force: true });
await mkdir(packagePath, { recursive: true });

const [packed] = JSON.parse(
  execFileSync(
    "npm",
    ["pack", "--ignore-scripts", "--json", "--pack-destination", output],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, NPM_CONFIG_CACHE: join(output, "npm-cache") },
    },
  ),
);
const tarball = join(output, packed.filename);
console.log(`Packed ${packed.filename} (${packed.files.length} files)`);
const unexpected = packed.files
  .map((file) => file.path)
  .filter(
    (path) =>
      !["package.json", "README.md", "LICENSE", "CHANGELOG.md"].includes(
        path,
      ) && !path.startsWith("dist/"),
  );
if (unexpected.length) throw new Error(`Unexpected files: ${unexpected}`);

execFileSync("tar", [
  "-xzf",
  tarball,
  "--strip-components=1",
  "-C",
  packagePath,
]);
for (const file of ["consumer.tsx", "index.html", "host.css"]) {
  await cp(
    join(root, "e2e", file),
    join(fixture, file === "consumer.tsx" ? "main.tsx" : file),
  );
}
await writeFile(
  join(fixture, "package.json"),
  JSON.stringify({ private: true, type: "module" }),
);

// Type-check the consumer against the packed declarations.
execFileSync(
  process.execPath,
  [
    require.resolve("typescript/bin/tsc"),
    "--noEmit",
    "--strict",
    "--skipLibCheck",
    "false",
    "--jsx",
    "react-jsx",
    "--module",
    "ESNext",
    "--moduleResolution",
    "Bundler",
    "--target",
    "ES2022",
    "--types",
    "react,react-dom",
    join(fixture, "main.tsx"),
  ],
  { cwd: fixture, stdio: "inherit" },
);

const react18 = join(root, "e2e/react18");
for (const major of [18, 19]) {
  const alias =
    major === 19
      ? []
      : ["react", "react-dom"].map((name) => ({
          find: new RegExp(`^${name}(?=/|$)`),
          replacement: dirname(
            require.resolve(`${name}/package.json`, { paths: [react18] }),
          ),
        }));
  await build({
    configFile: false,
    logLevel: "warn",
    root: fixture,
    base: `/react${major}/`,
    plugins: [react()],
    resolve: { alias },
    build: {
      outDir: join(output, "dist", `react${major}`),
      emptyOutDir: true,
    },
  });
}
console.log(`Packed consumer ready: ${tarball}`);
