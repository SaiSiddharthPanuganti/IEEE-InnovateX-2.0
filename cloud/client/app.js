import { domains } from "./config.js";
const $ = (s) => document.querySelector(s),
  dialog = $("dialog"),
  content = $("#content"),
  dash = $("#dashboard");
const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
async function api(path, data) {
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Request failed");
  return result;
}
const menu = $("#menu");
menu.onclick = () =>
  menu.setAttribute("aria-expanded", $(".links").classList.toggle("open"));
$(".links").onclick = () => {
  if ($(".links").classList.contains("open")) menu.click();
};
$(".close").onclick = () => dialog.close();
function modal(title, html) {
  content.innerHTML = "<h2>" + title + "</h2>" + html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function form(title, html, button, callback) {
  modal(
    title,
    "<form>" +
      html +
      '<p role="alert" class="error"></p><button class="btn primary">' +
      button +
      "</button></form>",
  );
  const f = $("dialog form");
  f.onsubmit = async (e) => {
    e.preventDefault();
    e.submitter.disabled = true;
    try {
      await callback(Object.fromEntries(new FormData(f)), f);
    } catch (err) {
      f.querySelector(".error").textContent = err.message;
    } finally {
      e.submitter.disabled = false;
    }
  };
}
const verify =
  '<div class="row"><label>Team leader email<input required type="email" name="email" maxlength="254"></label><button class="btn" type="button" id="send">Send code</button></div><div role="status" id="status"></div><label>Verification code<input name="code" inputmode="numeric" autocomplete="one-time-code" required pattern="[0-9]{6}" placeholder="6 digits"></label>';
function code() {
  const btn = $("#send"),
    status = $("#status"),
    email = $("[name=email]");
  btn.onclick = async () => {
    if (!email.reportValidity()) return;
    btn.disabled = true;
    try {
      const r = await api("code", { email: email.value });
      status.textContent = r.preview
        ? "Local preview only · Use code " + r.preview
        : "Check your email. The code expires in 10 minutes.";
    } catch (e) {
      status.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  };
}
async function register(index = -1) {
  if (!(await registrationStatus()))
    return modal(
      "Registration",
      "<p>Registration will open after the organizers verify email delivery. No team details are being collected yet.</p>",
    );
  form(
    "Register your team",
    '<p>Free entry · Include at least one second-year and one third-year student.</p><label>Team name<input required name="name" maxlength="80"></label><label>Domain<select required name="domain"><option value="">Choose a domain</option>' +
      domains
        .map(
          (d, i) =>
            '<option value="' +
            i +
            '" ' +
            (i === index ? "selected" : "") +
            ">" +
            d +
            "</option>",
        )
        .join("") +
      '</select></label><label>Team size<select id="size"><option>3</option><option>4</option><option>5</option></select></label><div id="members"></div>' +
      verify,
    "Confirm registration",
    async (data, f) => {
      const members = [...f.querySelectorAll("fieldset")].map((group) => ({
        name: group.querySelector("input").value,
        roll: group.querySelectorAll("input")[1].value,
        year: Number(group.querySelector("select").value),
      }));
      if (![2, 3].every((y) => members.some((m) => m.year === y)))
        throw Error(
          "Include at least one second-year and one third-year student.",
        );
      if (
        new Set(members.map((m) => m.roll.trim().toUpperCase())).size !==
        members.length
      )
        throw Error("Each student needs a different roll number.");
      const r = await api("register", {
        ...data,
        domain: Number(data.domain),
        members,
      });
      modal(
        "Team registered",
        "<p><strong>" +
          esc(data.name) +
          " · IX-" +
          r.id +
          "</strong></p><p>" +
          (r.confirmationSent
            ? "Check the leader’s inbox for your registration confirmation and team roster."
            : "Your registration is saved, but we couldn’t confirm email delivery. Keep this team ID. You don’t need to register again.") +
          "</p><p>Use " +
          esc(data.email) +
          " when abstract submission opens.</p>",
      );
    },
  );
  const box = $("#members"),
    size = $("#size");
  size.onchange = () => {
    while (box.children.length > Number(size.value)) box.lastChild.remove();
    while (box.children.length < Number(size.value)) {
      let n = box.children.length + 1;
      box.insertAdjacentHTML(
        "beforeend",
        "<fieldset><legend>" +
          (n === 1 ? "Team leader" : "Member " + n) +
          '</legend><label>Full name<input required maxlength="100"></label><label>Roll number<input required maxlength="50"></label><label>Year<select required><option value="">Year</option><option>1</option><option>2</option><option>3</option><option>4</option></select></label></fieldset>',
      );
    }
  };
  size.onchange();
  code();
}
$("#cards").innerHTML = domains
  .map(
    (d, i) =>
      '<button aria-label="Register for ' +
      d +
      '"><img src="/icons/' +
      [
        "shield-check",
        "brain-circuit",
        "chart-no-axes-combined",
        "sprout",
        "atom",
      ][i] +
      '.svg" alt="">' +
      d +
      "</button>",
  )
  .join("");
document
  .querySelectorAll("#cards button")
  .forEach((el, i) => (el.onclick = () => register(i)));
document
  .querySelectorAll("[data-register]")
  .forEach((el) => (el.onclick = () => register()));
document.querySelectorAll("[data-abstract]").forEach(
  (el) =>
    (el.onclick = async () => {
      try {
        const { fields } = await api("config");
        if (!fields.length)
          return modal(
            "Abstract submission",
            "<p>Submissions haven’t opened yet. The required format will appear here. Only the team leader can submit, using their registered email.</p>",
          );
        form(
          "Submit abstract",
          fields
            .map(
              (f) =>
                "<label>" +
                esc(f.label) +
                " (up to " +
                Number(f.limit) +
                ' characters)<textarea required rows="5" maxlength="' +
                Number(f.limit) +
                '"></textarea></label>',
            )
            .join("") +
            verify +
            "<p>You can submit only once. Check your answers before sending.</p>",
          "Submit final abstract",
          async (data, f) => {
            const r = await api("abstract", {
              ...data,
              answers: [...f.querySelectorAll("textarea")].map((t) => t.value),
            });
            modal(
              "Abstract received",
              "<p>Your submission for IX-" +
                r.id +
                " is ready for faculty review.</p>",
            );
          },
        );
        code();
      } catch (e) {
        modal("Submission unavailable", esc(e.message));
      }
    }),
);
$("#login").onclick = () =>
  form(
    "Admin login",
    '<p>For faculty reviewers and the overall coordinator.</p><label>Username<input required name="user" autocomplete="username"></label><label>Password<input type="password" required name="password" autocomplete="current-password"></label>',
    "Sign in",
    async (data) => {
      await api("login", data);
      await dashboard();
      dialog.close();
    },
  );
async function dashboard() {
  const { domain, rows } = await api("teams"),
    { max } = await api("config"),
    admin = domain === -1;
  $("main").hidden = true;
  $("header").hidden = true;
  dash.hidden = false;
  dash.innerHTML =
    "<h2>" +
    (admin ? "Coordinator dashboard" : domains[domain]) +
    '</h2><div class="actions"><button class="btn primary" id="export">Download Excel</button><button id="logout" class="btn">Sign out</button></div><p>' +
    rows.length +
    (admin ? " teams registered" : " abstracts assigned") +
    " · " +
    rows.filter((r) => r.abstract).length +
    " submitted · " +
    rows.filter((r) => r.score != null).length +
    " scored</p>" +
    (!max ? "<p>Scoring is closed.</p>" : "") +
    rows
      .map(
        (r) =>
          "<details><summary>IX-" +
          r.id +
          " · " +
          esc(r.name) +
          " · " +
          domains[r.domain] +
          " · " +
          (r.score != null
            ? "Score " + Number(r.score)
            : r.abstract
              ? "Submitted"
              : "Awaiting abstract") +
          "</summary>" +
          (admin
            ? "<p>" +
              esc(r.leader) +
              "</p>" +
              r.members
                .map(
                  (m, i) =>
                    "<p>" +
                    (i ? "Member" : "Leader") +
                    " · " +
                    esc(m.name) +
                    " · " +
                    esc(m.roll) +
                    " · Year " +
                    m.year +
                    "</p>",
                )
                .join("")
            : "") +
          (r.abstract || [])
            .map(
              ([k, v]) =>
                "<strong>" + esc(k) + "</strong><p>" + esc(v) + "</p>",
            )
            .join("") +
          (admin && r.reviewer
            ? "<p>Reviewed by " + esc(r.reviewer) + "</p>"
            : "") +
          (!admin && max
            ? '<form data-id="' +
              r.id +
              '"><label>Score out of ' +
              max +
              '<input required type="number" min="0" step="any" max="' +
              max +
              '" value="' +
              (r.score ?? "") +
              '"></label><button class="btn">Save score</button><p role="status"></p></form>'
            : "") +
          "</details>",
      )
      .join("");
  $("#export").onclick = async () => {
    try {
      const { workbook } = await import("/excel.js");
      await workbook((await api("teams")).rows, admin);
    } catch {
      modal("Export failed", "Sign in again and retry.");
    }
  };
  if (admin) {
    const setup = document.createElement("button");
    setup.className = "btn";
    setup.textContent = "Configure email OTP";
    setup.onclick = setupEmail;
    $("#logout").before(setup);
  }
  $("#logout").onclick = async () => {
    await api("logout", {});
    location.reload();
  };
  dash.querySelectorAll("form").forEach(
    (f) =>
      (f.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await api("score", {
            id: Number(f.dataset.id),
            score: Number(f.querySelector("input").value),
          });
          await dashboard();
          modal(
            "Score saved",
            "<p>Team IX-" + f.dataset.id + " has been evaluated.</p>",
          );
        } catch (err) {
          f.querySelector("p").textContent = err.message;
        }
      }),
  );
  scrollTo(0, 0);
}

async function registrationStatus() {
  try {
    const { open } = await api("config");
    if (open) {
      $(".flag").innerHTML = "<i></i>Registration open";
      $(".schedule strong").textContent = "Open now";
      document
        .querySelectorAll("[data-register]")
        .forEach((el) => (el.firstChild.textContent = "Register your team "));
    }
    return open;
  } catch {
    return false;
  }
}
registrationStatus();
function setupEmail() {
  form(
    "Set up email OTP",
    '<p>Use the free Brevo plan and a verified sender. The test goes to that address. Registration opens only after you enter the test code.</p><label>Verified sender email<input type="email" name="sender" required></label><label>Brevo API key<input type="password" name="secret" required autocomplete="off"></label>',
    "Send test email",
    async (data) => {
      await api("setup", data);
      form(
        "Confirm email delivery",
        '<p>Check your inbox for a six-digit code. It expires in 10 minutes.</p><label>Test code<input name="code" required pattern="[0-9]{6}" inputmode="numeric"></label>',
        "Verify and open registration",
        async (data) => {
          await api("setup", data);
          modal(
            "Registration is open",
            "Team leaders can now request verification codes.",
          );
        },
      );
    },
  );
}
