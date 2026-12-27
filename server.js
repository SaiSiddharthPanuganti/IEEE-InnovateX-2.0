import { confirmation } from "./cloud/confirmation.js";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import mail from "nodemailer";
import fs from "node:fs";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { domains } from "./public/config.js";
import { workbook } from "./xlsx.js";

const env = process.env,
  prod = env.NODE_ENV === "production",
  dir = env.NODE_ENV === "test" ? "test-data" : "private";
const random = () => randomBytes(24).toString("hex");
const fields = JSON.parse(env.ABSTRACT_FIELDS || "[]"),
  max = Number(env.MAX_SCORE) || 0;
if (
  prod &&
  (!env.DATABASE_URL ||
    !env.SMTP_URL ||
    !env.MAIL_FROM ||
    !env.STAFF_JSON ||
    !env.ORIGIN?.startsWith("https://"))
)
  throw Error("Missing production configuration");
fs.mkdirSync(dir, { recursive: true });
const accounts = ["coordinator", ...domains.map((_, i) => "faculty" + (i + 1))];
const path = dir + "/staff.json";
if (!env.STAFF_JSON && !fs.existsSync(path))
  fs.writeFileSync(
    path,
    JSON.stringify(
      Object.fromEntries(accounts.map((a) => [a, random().slice(0, 24)])),
      null,
      2,
    ),
    { mode: 0o600 },
  );
const staff = JSON.parse(env.STAFF_JSON || fs.readFileSync(path));
if (
  accounts.some((a) => typeof staff[a] !== "string" || staff[a].length < 16) ||
  new Set(accounts.map((a) => staff[a])).size !== 6
)
  throw Error("Provide six distinct passwords of 16+ characters");
const db = env.DATABASE_URL
  ? new pg.Pool({ connectionString: env.DATABASE_URL })
  : new PGlite(env.NODE_ENV === "test" ? "memory://" : dir + "/db");
const query = async (sql, params = []) => (await db.query(sql, params)).rows;
await query(
  "CREATE TABLE IF NOT EXISTS teams(id serial primary key, name text not null, domain int not null, leader text unique not null, members jsonb not null, created timestamptz default now(), abstract jsonb, submitted timestamptz, score numeric, reviewer text)",
);
const smtp = env.SMTP_URL && mail.createTransport(env.SMTP_URL);
const app = express();
if (env.PROXY_HOPS) app.set("trust proxy", Number(env.PROXY_HOPS));
app.use(
  helmet({
    strictTransportSecurity: prod ? undefined : false,
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: prod ? [] : null },
    },
  }),
);
app.use(express.static("public"));
app.get("/icons/:name.svg", (req, res, next) =>
  /^[a-z-]+$/.test(req.params.name)
    ? res.sendFile(
        process.cwd() +
          "/node_modules/lucide-static/icons/" +
          req.params.name +
          ".svg",
      )
    : next(),
);
for (const [name, file] of Object.entries({
  main: "-variable/space-grotesk/files/space-grotesk-latin-wght-normal",
  bold: "/archivo-black/files/archivo-black-latin-400-normal",
  pixel: "/silkscreen/files/silkscreen-latin-400-normal",
}))
  app.get("/" + name + ".woff2", (_, res) =>
    res.sendFile(process.cwd() + "/node_modules/@fontsource" + file + ".woff2"),
  );
const codes = new Map(),
  sessions = new Map();
setInterval(() => {
  for (const map of [codes, sessions])
    for (const [key, item] of map) if (item.until < Date.now()) map.delete(key);
}, 60000).unref();
app.use(
  "/api",
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!prod && !["localhost", "127.0.0.1"].includes(req.hostname))
      return res.sendStatus(403);
    if (
      req.method === "POST" &&
      (!req.is("application/json") ||
        (req.headers.origin &&
          req.headers.origin !== (env.ORIGIN || "http://" + req.headers.host)))
    )
      return res.sendStatus(403);
    next();
  },
  express.json({ limit: "64kb" }),
);
const limit = (n) =>
  rateLimit({
    windowMs: 600000,
    limit: n,
    message: { error: "Too many attempts. Try again in 10 minutes." },
  });
const fail = (res, error, status = 400) => res.status(status).json({ error });
const clean = (s) => (typeof s === "string" ? s.trim() : "");
const email = (s) => clean(s).toLowerCase();
const valid = (s) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
app.get("/api/config", (_, res) => res.json({ fields, max, local: !smtp }));
app.post("/api/code", limit(30), async (req, res) => {
  const to = email(req.body.email);
  if (!valid(to)) return fail(res, "Enter a valid leader email.");
  if (smtp && codes.get(to)?.until > Date.now() + 540000)
    return fail(res, "Wait a minute before requesting another code.");
  const code = String(randomInt(100000, 1000000));
  codes.set(to, { code, until: Date.now() + 600000, tries: 5 });
  if (smtp)
    await smtp.sendMail({
      from: env.MAIL_FROM,
      to,
      subject: "Innovate-X 2.0 verification",
      text:
        "Your verification code is " +
        code +
        ". It expires in 10 minutes. Do not share it.",
    });
  res.json(smtp ? {} : { preview: code });
});
function verify(req, res, next) {
  const to = email(req.body.email),
    c = codes.get(to);
  if (!c || c.until < Date.now() || c.tries-- <= 0 || c.code !== req.body.code)
    return fail(
      res,
      "Invalid or expired code. Check the email address or request a new code.",
    );
  codes.delete(to);
  req.leader = to;
  next();
}
app.post("/api/register", limit(100), verify, async (req, res) => {
  const { domain, members } = req.body,
    name = clean(req.body.name);
  if (
    !name ||
    name.length > 80 ||
    !Number.isInteger(domain) ||
    !domains[domain] ||
    !Array.isArray(members) ||
    members.length < 3 ||
    members.length > 5
  )
    return fail(res, "Choose a team name, a domain and 3–5 students.");
  const team = members.map((m) => ({
    name: clean(m?.name),
    roll: clean(m?.roll).toUpperCase(),
    year: Number(m?.year),
  }));
  if (
    team.some(
      (m) =>
        !m.name ||
        !m.roll ||
        m.roll.length > 50 ||
        m.name.length > 100 ||
        ![1, 2, 3, 4].includes(m.year),
    ) ||
    new Set(team.map((m) => m.roll)).size !== team.length ||
    ![2, 3].every((y) => team.some((m) => m.year === y))
  )
    return fail(
      res,
      "Use distinct roll numbers and include both second and third years.",
    );
  const [row] = await query(
    "INSERT INTO teams(name,domain,leader,members) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id",
    [name, domain, req.leader, JSON.stringify(team)],
  );
  if (!row)
    return fail(res, "This leader email has already registered a team.");
  let confirmationSent = false;
  if (smtp) {
    try {
      const message = confirmation({ id: row.id, name, domain: domains[domain], leader: req.leader, members: team });
      const receipt = await smtp.sendMail({ from: env.MAIL_FROM, to: req.leader, ...message });
      confirmationSent = receipt.accepted.length > 0;
    } catch {
      console.warn("Confirmation unavailable for IX-" + row.id);
    }
  }
  res.json({ ...row, confirmationSent });
});
app.post("/api/abstract", limit(100), verify, async (req, res) => {
  const a = req.body.answers;
  if (
    !fields.length ||
    !Array.isArray(a) ||
    a.length !== fields.length ||
    fields.some((f, i) => !clean(a[i]) || a[i].length > f.limit)
  )
    return fail(res, "Check the abstract format and limits.");
  const [row] = await query(
    "UPDATE teams SET abstract=$1,submitted=now() WHERE leader=$2 AND abstract IS NULL RETURNING id",
    [JSON.stringify(fields.map((f, i) => [f.label, a[i].trim()])), req.leader],
  );
  if (!row) return fail(res, "No pending submission for this leader email.");
  res.json(row);
});
app.post("/api/login", limit(25), (req, res) => {
  const { user, password } = req.body;
  const index = accounts.indexOf(user),
    buf = Buffer.from(clean(password));
  if (
    index < 0 ||
    buf.length !== Buffer.byteLength(staff[user]) ||
    !timingSafeEqual(buf, Buffer.from(staff[user]))
  )
    return fail(res, "Incorrect username or password.", 401);
  const token = random();
  sessions.set(token, {
    user,
    domain: index - 1,
    until: Date.now() + 4 * 3600000,
  });
  res
    .cookie("sid", token, {
      httpOnly: true,
      sameSite: "strict",
      secure: prod,
      maxAge: 4 * 3600000,
    })
    .json({});
});
app.use("/api", (req, res, next) => {
  req.token = req.headers.cookie?.match(/(?:^|;\s*)sid=([a-f0-9]+)/)?.[1];
  req.staff = sessions.get(req.token);
  if (!req.staff || req.staff.until < Date.now())
    return fail(res, "Please sign in again.", 401);
  next();
});
app.post("/api/logout", (req, res) => {
  sessions.delete(req.token);
  res.clearCookie("sid").json({});
});
app.get(["/api/teams", "/api/excel"], async (req, res) => {
  const { domain } = req.staff;
  const rows =
    domain === -1
      ? await query("SELECT * FROM teams ORDER BY id")
      : await query(
          "SELECT id,name,domain,abstract,submitted,score,reviewer FROM teams WHERE domain=$1 AND abstract IS NOT NULL ORDER BY id",
          [domain],
        );
  if (req.path === "/api/excel")
    return res
      .attachment("Innovate-X.xlsx")
      .send(await workbook(rows, domain === -1));
  res.json({ domain, rows });
});
app.post("/api/score", async (req, res) => {
  const { score, id } = req.body;
  if (
    !max ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > max ||
    !Number.isInteger(id)
  )
    return fail(res, "Invalid score or scoring is closed.");
  const rows = await query(
    "UPDATE teams SET score=$1, reviewer=$2 WHERE domain=$3 AND id=$4 AND abstract IS NOT NULL RETURNING id",
    [score, req.staff.user, req.staff.domain, id],
  );
  if (!rows.length) return fail(res, "Outside your assigned domain.", 403);
  res.json({});
});
app.use((err, req, res, next) => {
  console.error(err.code || err.name);
  fail(res, "Request failed. Please try again.", err.status || 500);
});
app.listen(env.PORT || 3000, prod ? "0.0.0.0" : "127.0.0.1", () =>
  console.log("Innovate-X ready", env.PORT || 3000),
);
