// Bundles everything (code, styles, fonts, icons) into one HTML file that runs offline.
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const font = (pkg, w) =>
  readFileSync(`node_modules/@fontsource/${pkg}/files/${pkg}-latin-${w}-normal.woff2`).toString("base64");
const face = (family, pkg, w, range = w) =>
  `@font-face{font-family:"${family}";font-weight:${range};src:url(data:font/woff2;base64,${font(pkg, w)}) format("woff2")}`;
const fonts = [
  face("Barlow", "barlow", 500, "100 500"), face("Barlow", "barlow", 700, "600 900"),
  face("Barlow Condensed", "barlow-condensed", 500, "100 500"), face("Barlow Condensed", "barlow-condensed", 700, "600 900"),
  face("JetBrains Mono", "jetbrains-mono", 500, "100 500"), face("JetBrains Mono", "jetbrains-mono", 700, "600 900"),
  face("Zilla Slab", "zilla-slab", 500, "100 500"), face("Zilla Slab", "zilla-slab", 700, "600 900"),
].join("\n");
// The complete Material Design Icons set: "name|other search words|path"
const mdi = await import("@mdi/js");
const meta = JSON.parse(readFileSync("node_modules/@mdi/svg/meta.json", "utf8"));
const pascal = (n) => "mdi" + n.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
const all = meta.filter((m) => mdi[pascal(m.name)] && !m.deprecated).map((m) => `${m.name}|${[...m.aliases, ...m.tags].join(" ").toLowerCase().replace(/[|\n]/g, " ")}|${mdi[pascal(m.name)]}`);
writeFileSync("src/all-icons.json", JSON.stringify(all));
console.log(`${all.length} icons`);
const out = await build({ entryPoints: ["src/app.js"], bundle: true, minify: true, format: "iife", target: "chrome110", write: false, charset: "utf8" });
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const licenses = ["LICENSE", "THIRD_PARTY_NOTICES.md"].map((f) => readFileSync(`../${f}`, "utf8")).join("\n\n");
if (/<\/?script|<!--/i.test(licenses)) throw new Error("license text would break the page");
const html = readFileSync("src/index.html", "utf8")
  .replace("/*LICENSES*/", () => licenses)
  .replace("/*FONTS*/", () => fonts)
  .replace("/*CSS*/", () => readFileSync("src/style.css", "utf8"))
  .replace("/*JS*/", () => js);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/LabelNook.html", html);
console.log(`dist/LabelNook.html  ${(html.length / 1024).toFixed(0)} KB`);
