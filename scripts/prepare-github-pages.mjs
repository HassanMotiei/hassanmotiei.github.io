import { copyFile, access } from "node:fs/promises";
import { join } from "node:path";

const output = join(process.cwd(), ".output", "public");
const exists = async (path) => access(path).then(() => true, () => false);
const index = join(output, "index.html");
const shell = join(output, "_shell.html");

if (!(await exists(index))) {
  if (!(await exists(shell))) {
    throw new Error("TanStack build did not produce index.html or _shell.html in .output/public");
  }
  await copyFile(shell, index);
}

// GitHub Pages serves 404.html for unknown paths. Reusing the SPA shell lets
// TanStack Router resolve direct links and browser refreshes on client routes.
await copyFile(index, join(output, "404.html"));
console.log("GitHub Pages files prepared: index.html and 404.html are present.");
