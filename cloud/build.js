import { build } from "esbuild";
import fs from "node:fs";
const assets = {};
const types = {
  js: "text/javascript",
  html: "text/html; charset=utf-8",
  css: "text/css",
  svg: "image/svg+xml",
  png: "image/png",
  woff2: "font/woff2",
  txt: "text/plain",
};
for (const f of fs.readdirSync("client", { recursive: true })) {
  const type = types[f.split(".").pop()];
  if (type)
    assets["/" + f.replaceAll("\\", "/")] = [
      type,
      fs.readFileSync("client/" + f).toString("base64"),
    ];
}
const excel = await build({
  entryPoints: ["excel.js"],
  write: false,
  bundle: true,
  format: "esm",
  platform: "browser",
  minify: true,
});
assets["/excel.js"] = [
  types.js,
  Buffer.from(excel.outputFiles[0].contents).toString("base64"),
];
fs.mkdirSync("dist/server", { recursive: true });
fs.mkdirSync("dist/.openai", { recursive: true });
fs.copyFileSync(".openai/hosting.json", "dist/.openai/hosting.json");
await build({
  entryPoints: ["worker.js"],
  bundle: true,
  platform: "neutral",
  format: "esm",
  banner: { js: "const assets=" + JSON.stringify(assets) + ";" },
  outfile: "dist/server/index.js",
});
