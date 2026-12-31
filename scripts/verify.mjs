import { access, readFile } from "node:fs/promises";

const assets = ["styles.css", "guided.css", "sonify.js", "hunt.js", "listen.js", "guided.js", "app.js"];
const required = ["index.html", ...assets];
await Promise.all(required.map((file) => access(file)));

const html = await readFile("index.html", "utf8");
for (const asset of assets) {
  if (!html.includes(asset)) throw new Error(`index.html does not reference ${asset}`);
}

console.log("Static study site verified.");
