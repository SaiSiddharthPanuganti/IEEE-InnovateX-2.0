import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
mkdirSync("docs/icons", { recursive: true });
const source = (file) => readFileSync("public/" + file, "utf8");
const write = (file, content) => writeFileSync("docs/" + file, content);
const html = source("index.html")
  .replaceAll('="/', '="./')
  .replaceAll("Register your team", "Preview registration")
  .replaceAll("Submit abstract", "Abstract details")
  .replace("Registration open", "Registration coming soon")
  .replace("Open now", "Coming soon")
  .replace("Admin login", "Staff access");
write("preview.html", html);
write("style.css", source("style.css").replaceAll("url(/", "url(./"));
for (const name of ["poster.png", "students.png", "thread.js", "config.js"])
  copyFileSync("public/" + name, "docs/" + name);
const packages = {
  main: "@fontsource-variable/space-grotesk",
  bold: "@fontsource/archivo-black",
  pixel: "@fontsource/silkscreen",
  icons: "lucide-static",
};
for (const [key, pkg] of Object.entries(packages)) {
  const root = "node_modules/" + pkg + "/";
  copyFileSync(root + "LICENSE", "docs/" + key + "-license.txt");
  if (key !== "icons")
    copyFileSync(
      root +
        "files/" +
        pkg.split("/")[1] +
        "-latin-" +
        (key === "main" ? "wght" : "400") +
        "-normal.woff2",
      "docs/" + key + ".woff2",
    );
}
for (const name of [
  ...Array.from(html.matchAll(/icons\/([a-z-]+).svg/g), (m) => m[1]),
  "shield-check",
  "brain-circuit",
  "chart-no-axes-combined",
  "sprout",
  "atom",
])
  copyFileSync(
    "node_modules/lucide-static/icons/" + name + ".svg",
    "docs/icons/" + name + ".svg",
  );
const app = source("app.js");
const from = (a, b) => app.slice(app.indexOf(a), app.indexOf(b));
write(
  "app.js",
  from("import { domains", "async function api") +
    from("const menu =", "function form(") +
    from(
      '$("#cards").innerHTML',
      'document.querySelectorAll("[data-abstract]")',
    )
      .replaceAll('src="/icons/', 'src="./icons/')
      .replace("Register for ", "Preview registration for ") +
    readFileSync("preview.js", "utf8"),
);
write(".nojekyll", "");

