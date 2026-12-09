// The stylesheet is plain CSS, so the build only copies it into dist.
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
await mkdir(join(root, "dist"), { recursive: true });
await copyFile(
  join(root, "src/platemap.css"),
  join(root, "dist/nitro-platemap.css"),
);
