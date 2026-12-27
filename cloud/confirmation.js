// The caller supplies only validated, persisted registration fields.
export function confirmation({ id, name, domain, leader, members }) {
  const plain = (value) => String(value).replace(/[\r\n\t]+/g, " ");
  const html = (value) =>
    plain(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const teamId = "IX-" + id;
  const title = "Innovate-X 2.0 registration confirmed · " + teamId;
  const roster = members.map((m, i) => [
    i === 0 ? "Team leader" : "Member " + (i + 1),
    plain(m.name),
    plain(m.roll),
    "Year " + m.year,
  ]);
  const next =
    "Save your team ID. When abstract submissions open, use this email address to submit your team’s abstract.";
  const text = [
    "Your team is registered for Innovate-X 2.0.",
    "",
    "Team ID: " + teamId,
    "Team name: " + plain(name),
    "Domain: " + domain,
    "Leader email: " + leader,
    "",
    "Team members",
    ...roster.map(
      ([role, student, roll, year]) =>
        role + " · " + student + " · Roll number " + roll + " · " + year,
    ),
    "",
    next,
    "",
    "Vasavi College of Engineering, Hyderabad",
    "Department of Information Technology",
  ].join("\n");
  const rows = roster
    .map(
      ([role, student, roll, year]) =>
        '<tr><td style="padding:12px 0;border-bottom:1px solid #ded8ec"><strong>' +
        html(student) +
        "</strong> · " +
        role +
        "<br>Roll number " +
        html(roll) +
        " · " +
        year +
        "</td></tr>",
    )
    .join("");
  const body = `<div style="max-width:560px;margin:auto;color:#231947;font:16px/1.5 Arial,sans-serif">
    <div style="background:#e9e0ff;padding:24px;border-radius:12px">
      <strong>Innovate-X 2.0</strong>
      <h1 style="font-size:25px;margin:12px 0">Your team is registered</h1>
      <strong style="background:#ffdc65;padding:4px 8px">Team ID: ${teamId}</strong>
    </div>
    <div style="padding:12px 20px;overflow-wrap:anywhere">
      <p><strong>Team name:</strong> ${html(name)}<br><strong>Domain:</strong> ${html(domain)}<br><strong>Leader email:</strong> ${html(leader)}</p>
      <h2 style="font-size:19px;margin-bottom:0">Team members</h2>
      <table role="presentation" width="100%" cellspacing="0">${rows}</table>
      <p>${next}</p>
      <p style="font-size:14px;color:#584b75">Vasavi College of Engineering, Hyderabad<br>Department of Information Technology</p>
    </div></div>`;
  return { subject: title, text, html: body };
}
