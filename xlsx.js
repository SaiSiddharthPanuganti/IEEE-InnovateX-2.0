import write from "write-excel-file/node";
import { domains } from "./public/config.js";
function tab(sheet, headers, rows) {
  return {
    sheet,
    stickyRowsCount: 1,
    columns: headers.map((h) => ({
      width: h === "Response" ? 80 : h === "ID" ? 10 : 30,
    })),
    data: [
      headers.map((value) => ({
        value,
        fontWeight: "bold",
        backgroundColor: "#372563",
        color: "#FFFFFF",
      })),
      ...rows.map((row) =>
        row.map((value) => ({ value: value ?? "", wrap: true })),
      ),
    ],
  };
}
export function workbook(rows, admin) {
  const sheets = [
    tab(
      "Evaluation",
      ["ID", "Team", "Domain", "Submitted (UTC)", "Reviewer", "Score"],
      rows.map((r) => [
        r.id,
        r.name,
        domains[r.domain],
        r.submitted?.toISOString(),
        r.reviewer,
        r.score == null ? "" : Number(r.score),
      ]),
    ),
    tab(
      "Abstracts",
      ["ID", "Team", "Field", "Response"],
      rows.flatMap((r) =>
        (r.abstract || []).map(([k, v]) => [r.id, r.name, k, v]),
      ),
    ),
  ];
  if (admin)
    sheets.unshift(
      tab(
        "Registrations",
        [
          "ID",
          "Team",
          "Domain",
          "Registered (UTC)",
          "Leader email",
          "Role",
          "Student",
          "Roll number",
          "Year",
        ],
        rows.flatMap((r) =>
          r.members.map((m, i) => [
            r.id,
            r.name,
            domains[r.domain],
            r.created.toISOString(),
            r.leader,
            i ? "Member" : "Leader",
            m.name,
            m.roll,
            m.year,
          ]),
        ),
      ),
    );
  return write(sheets).toBuffer();
}
