import assert from "node:assert/strict";
import fs from "node:fs";
import { unzipSync } from "fflate";
for (const key of [
  "DATABASE_URL",
  "STAFF_JSON",
  "SMTP_URL",
  "ORIGIN",
  "PROXY_HOPS",
])
  delete process.env[key];
Object.assign(process.env, {
  NODE_ENV: "test",
  PORT: "38219",
  ABSTRACT_FIELDS: '[{"label":"Concept","limit":150}]',
  MAX_SCORE: "10",
});
await import("./server.js");
const credentials = JSON.parse(fs.readFileSync("test-data/staff.json"));
async function call(path, data, cookie = "", status = 200) {
  const r = await fetch("http://127.0.0.1:38219/api/" + path, {
    headers: { cookie, "content-type": "application/json" },
    method: data ? "POST" : "GET",
    body: JSON.stringify(data),
  });
  assert.equal(r.status, status, path + " returned " + r.status);
  if (path === "login") return r.headers.get("set-cookie").split(";")[0];
  if (path === "excel" && r.ok)
    return Object.values(unzipSync(new Uint8Array(await r.arrayBuffer())))
      .map((b) => Buffer.from(b).toString())
      .join("");
  return r.json();
}
const login = (user) => call("login", { user, password: credentials[user] });
const verify = async (email) => ({
  email,
  code: (await call("code", { email })).preview,
});
await call("excel", undefined, "", 401);
const members = [2, 3, 4].map((year, i) => ({
  name: "Student " + i,
  year,
  roll: "A" + i,
}));
for (const invalid of [
  members.slice(0, 2),
  members.map((m) => ({ ...m, year: 2 })),
  members.concat(members),
])
  await call(
    "register",
    {
      ...(await verify("bad@example.org")),
      name: "Bad",
      domain: 0,
      members: invalid,
    },
    "",
    400,
  );
for (let domain = 0; domain < 5; domain++) {
  const email = "l" + domain + "@example.org";
  const data = {
    name: "Team" + domain,
    members: members.map((m) => ({ ...m, roll: m.roll + domain })),
    domain,
    ...(await verify(email)),
  };
  await call("register", data);
  await call("abstract", { ...data, answers: ["reused code"] }, "", 400);
  await call("abstract", {
    ...(await verify(email)),
    answers: ["idea" + domain],
  });
}
for (let d = 0; d < 5; d++) {
  const cookie = await login("faculty" + (d + 1));
  const { rows } = await call("teams", undefined, cookie);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].domain, d);
  assert(!rows[0].leader);
  await call("score", { id: ((d + 1) % 5) + 1, score: 9 }, cookie, 403);
  await call("score", { id: d + 1, score: 11 }, cookie, 400);
  await call("score", { id: d + 1, score: 8 }, cookie);
  const excel = await call("excel", undefined, cookie);
  assert(
    excel.includes("idea" + d) &&
      !excel.includes("idea" + ((d + 1) % 5)) &&
      !excel.includes("@example.org"),
  );
  await call("logout", {}, cookie);
  await call("teams", undefined, cookie, 401);
}
const admin = await login("coordinator");
const { rows } = await call("teams", undefined, admin);
assert.equal(rows.length, 5);
assert(rows.every((r) => Number(r.score) === 8));
const excel = await call("excel", undefined, admin);
assert(rows.every((r) => excel.includes(r.leader) && excel.includes(r.name)));
console.log(
  "Passed registration, verification, all five domain boundaries, scoring, coordinator, Excel and logout",
);
process.exit();
