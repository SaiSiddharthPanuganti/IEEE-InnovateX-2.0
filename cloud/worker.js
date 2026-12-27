import { domains } from "./client/config.js";
import { confirmation } from "./confirmation.js";
const clean = (v) => (typeof v === "string" ? v.trim() : "");
const digest = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
const token = () => crypto.randomUUID().replaceAll("-", "");
const response = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
const fail = (error, status = 400) => response({ error }, status);
const accounts = [
  "coordinator",
  "faculty1",
  "faculty2",
  "faculty3",
  "faculty4",
  "faculty5",
];
async function handle(req, env) {
  const url = new URL(req.url),
    p = url.pathname;
  if (!p.startsWith("/api/")) {
    const file = assets[p === "/" ? "/index.html" : p];
    if (!file) return new Response("Not found", { status: 404 });
    return new Response(
      Uint8Array.from(atob(file[1]), (c) => c.charCodeAt(0)),
      {
        headers: {
          "Content-Type": file[0],
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": p === "/" ? "no-cache" : "public,max-age=300",
          "Referrer-Policy": "same-origin",
          "Content-Security-Policy":
            "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:",
        },
      },
    );
  }
  const db = env.DB,
    now = Date.now();
  const sql = (q, ...args) =>
    args.length ? db.prepare(q).bind(...args) : db.prepare(q);
  const active = () =>
    sql("SELECT payload FROM mail WHERE id='active'").first();
  if (req.method === "GET" && p === "/api/config")
    return response({ fields: [], max: 0, open: !!(await active()) });
  const valid = (email) =>
    email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const key = () =>
    crypto.subtle.importKey(
      "raw",
      Uint8Array.from(atob(env.MAIL_KEY), (c) => c.charCodeAt(0)),
      "AES-GCM",
      false,
      ["encrypt", "decrypt"],
    );
  async function seal(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await key(),
      new TextEncoder().encode(JSON.stringify(obj)),
    );
    return btoa(String.fromCharCode(...iv, ...new Uint8Array(bytes)));
  }
  async function open(payload) {
    const b = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    return JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: b.slice(0, 12) },
          await key(),
          b.slice(12),
        ),
      ),
    );
  }
  async function reserveEmail() {
    const quota = await sql(
      "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count",
      "daily" + Math.floor(now / 86400000),
      now + 86400000,
    ).first();
    return quota.count <= 300;
  }
  async function deliver(email, config, message) {
    const result = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: { "content-type": "application/json", "api-key": config.secret },
      body: JSON.stringify({
        sender: { name: "Innovate-X 2.0", email: config.sender },
        to: [{ email }],
        ...message,
      }),
    });
    return result.ok;
  }
  async function send(email, config, setup = false) {
    const id = setup ? "setup" : await digest(email);
    const code = String(
      100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
    );
    const hash = await digest(env.MAIL_KEY + id + code);
    const row = await sql(
      "INSERT INTO otp VALUES(?,?,?,5) ON CONFLICT(id) DO UPDATE SET hash=excluded.hash,expires=excluded.expires,tries=5 WHERE otp.expires<=? RETURNING id",
      id,
      hash,
      now + 600000,
      now + 540000,
    ).first();
    if (!row)
      return fail("Wait one minute before requesting another code.", 429);
    if (!(await reserveEmail()))
      return fail("Daily email limit reached. Please try tomorrow.", 429);
    const accepted = await deliver(email, config, {
      subject: setup
        ? "Confirm Innovate-X email setup"
        : "Innovate-X registration code",
      textContent:
        "Your Innovate-X 2.0 code is " +
        code +
        ". It expires in 10 minutes. Do not share this code. If you did not request it, ignore this message.",
    }).catch(() => false);
    if (!accepted) {
      await sql("DELETE FROM otp WHERE id=? AND hash=?", id, hash).run();
      return fail(
        setup
          ? "Brevo rejected the test. Check the API key, verified sender and transactional mail access."
          : "Unable to send email. Try again later.",
        503,
      );
    }
    if (setup)
      await sql(
        "INSERT OR REPLACE INTO mail VALUES('pending',?)",
        await seal({ ...config, hash }),
      ).run();
    return response({ sent: true });
  }
  async function verify(id, code) {
    const hash = await digest(env.MAIL_KEY + id + clean(code));
    const hit = await sql(
      "DELETE FROM otp WHERE id=? AND hash=? AND tries>0 AND expires>? RETURNING id",
      id,
      hash,
      now,
    ).first();
    if (!hit)
      await sql(
        "UPDATE otp SET tries=tries-1 WHERE id=? AND tries>0",
        id,
      ).run();
    return hit ? hash : null;
  }
  let data = {};
  if (req.method === "POST") {
    if (
      req.headers.get("Origin") !== url.origin ||
      !req.headers.get("Content-Type")?.startsWith("application/json")
    )
      return fail("Invalid request.", 403);
    if (Number(req.headers.get("Content-Length")) > 12000)
      return fail("Request too large.", 413);
    try {
      data = await req.json();
    } catch {
      return fail("Invalid data.");
    }
    if (!data || typeof data !== "object") return fail("Invalid data.");
    if (
      ["/api/register", "/api/login", "/api/code", "/api/setup"].includes(p)
    ) {
      const bucket = await digest(
        p +
          ":" +
          (req.headers.get("cf-connecting-ip") || "shared") +
          ":" +
          Math.floor(now / 600000),
      );
      const { count } = await sql(
        "INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count",
        bucket,
        now + 600000,
      ).first();
      if (count > (p === "/api/login" ? 30 : p === "/api/code" ? 40 : 150))
        return fail("Try again in 10 minutes.", 429);
      if (count === 1)
        await db.batch([
          sql("DELETE FROM limits WHERE expires<?", now),
          sql("DELETE FROM sessions WHERE expires<?", now),
          sql("DELETE FROM otp WHERE expires<?", now),
        ]);
    }
    if (p === "/api/code") {
      const email = clean(data.email).toLowerCase();
      if (!valid(email)) return fail("Enter a valid email.");
      const mail = await active();
      if (!mail) return fail("Registration is not open yet.", 403);
      return send(email, await open(mail.payload));
    }
    if (p === "/api/register") {
      const name = clean(data.name),
        leader = clean(data.email).toLowerCase(),
        { domain, members } = data;
      if (
        !name ||
        name.length > 80 ||
        !Number.isInteger(domain) ||
        domain < 0 ||
        domain > 4 ||
        !Array.isArray(members) ||
        members.length < 3 ||
        members.length > 5
      )
        return fail("Select a team name, a domain and 3–5 students.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leader) || leader.length > 254)
        return fail("Enter a valid leader email.");
      const team = members.map((m) => ({
        name: clean(m?.name),
        roll: clean(m?.roll).toUpperCase(),
        year: m?.year,
      }));
      if (
        team.some(
          (m) =>
            !m.name ||
            !m.roll ||
            m.name.length > 100 ||
            m.roll.length > 50 ||
            ![1, 2, 3, 4].includes(m.year),
        ) ||
        new Set(team.map((m) => m.roll)).size !== team.length ||
        ![2, 3].every((y) => team.some((m) => m.year === y))
      )
        return fail(
          "Use distinct roll numbers and include second and third years.",
        );
      const mail = await active();
      if (!mail) return fail("Registration is not open yet.", 403);
      if (!(await verify(await digest(leader), data.code)))
        return fail(
          "Incorrect or expired code. Request a new one after five unsuccessful attempts.",
        );
      // Start an empty roster at IX-1 even after a test registration was removed.
      // Let D1 allocate later IDs. Skip duplicate leaders before allocating an ID.
      const row = await sql(
        `INSERT INTO teams(id,name,domain,leader,members,created)
           SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM teams) THEN 1 ELSE NULL END,
                  ?,?,?,?,?
           WHERE NOT EXISTS (SELECT 1 FROM teams WHERE leader = ?)
           RETURNING id`,
        name,
        domain,
        leader,
        JSON.stringify(team),
        new Date().toISOString(),
        leader,
      ).first();
      if (!row) return fail("This leader email is already registered.", 409);
      // An email outage must never turn a committed registration into a failed request.
      let confirmationSent = false;
      try {
        if (await reserveEmail()) {
          const { subject, text, html } = confirmation({
            id: row.id,
            name,
            domain: domains[domain],
            leader,
            members: team,
          });
          confirmationSent = await deliver(leader, await open(mail.payload), {
            subject,
            textContent: text,
            htmlContent: html,
          });
        }
      } catch {
        confirmationSent = false;
      }
      if (!confirmationSent)
        console.warn("Confirmation not accepted for IX-" + row.id);
      return response({ ...row, confirmationSent });
    }
    if (p === "/api/login") {
      const user = clean(data.user);
      if (
        !accounts.includes(user) ||
        (await digest(clean(data.password))) !==
          JSON.parse(env.STAFF_HASHES)[user]
      )
        return fail("Incorrect username or password.", 401);
      const sid = token();
      await sql(
        "INSERT INTO sessions VALUES(?,?,?)",
        await digest(sid),
        user,
        now + 14400000,
      ).run();
      return response(
        {},
        200,
        "__Host-ix=" +
          sid +
          "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=14400",
      );
    }
  }
  const sid = req.headers
    .get("cookie")
    ?.match(/(?:^|;\s*)__Host-ix=([a-f0-9]{32})/)?.[1];
  if (!sid) return fail("Sign in again.", 401);
  const hash = await digest(sid);
  const session = await sql(
    "SELECT username FROM sessions WHERE token=? AND expires>?",
    hash,
    now,
  ).first();
  if (!session || !accounts.includes(session.username))
    return fail("Sign in again.", 401);
  if (
    req.method === "POST" &&
    session.username === "coordinator" &&
    p === "/api/setup"
  ) {
    if (data.code) {
      const pending = await sql(
        "SELECT payload FROM mail WHERE id='pending'",
      ).first();
      if (!pending) return fail("Send a test first.");
      const config = await open(pending.payload);
      if ((await verify("setup", data.code)) !== config.hash)
        return fail("Invalid or expired test code.");
      await db.batch([
        sql("INSERT OR REPLACE INTO mail VALUES('active',?)", pending.payload),
        sql("DELETE FROM mail WHERE id='pending'"),
      ]);
      return response({ open: true });
    }
    const sender = clean(data.sender).toLowerCase(),
      secret = clean(data.secret);
    if (!valid(sender) || secret.length < 16 || secret.length > 500)
      return fail("Check the Brevo sender and API key.");
    return send(sender, { sender, secret }, true);
  }
  if (req.method === "POST" && p === "/api/logout") {
    await sql("DELETE FROM sessions WHERE token=?", hash).run();
    return response(
      {},
      200,
      "__Host-ix=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0",
    );
  }
  if (req.method === "GET" && p === "/api/teams") {
    const domain = accounts.indexOf(session.username) - 1;
    const { results } = await (
      domain === -1
        ? sql(
            "SELECT id,name,domain,leader,members,created,abstract,submitted,score,reviewer FROM teams ORDER BY id",
          )
        : sql(
            "SELECT id,name,domain,abstract,submitted,score,reviewer FROM teams WHERE domain=? AND abstract IS NOT NULL ORDER BY id",
            domain,
          )
    ).all();
    return response({
      domain,
      rows: results.map((r) => ({
        ...r,
        members: r.members ? JSON.parse(r.members) : undefined,
        abstract: r.abstract ? JSON.parse(r.abstract) : null,
      })),
    });
  }
  return fail("This phase is closed.", 403);
}
export default {
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch {
      return fail("Service unavailable. Please try again.", 503);
    }
  },
};
