import { access, readFile } from "node:fs/promises";

const required = ["index.html", "styles.css", "app.js"];
await Promise.all(required.map((file) => access(file)));

const html = await readFile("index.html", "utf8");
for (const asset of ["styles.css", "app.js"]) {
  if (!html.includes(asset)) throw new Error(`index.html does not reference ${asset}`);
}

console.log("Static study site verified.");
