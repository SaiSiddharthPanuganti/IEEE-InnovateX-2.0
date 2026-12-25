function register(index = -1) {
  modal(
    "Registration preview",
    "<p>Registration is coming soon. Try a sample team below. No data is collected.</p>" +
      '<label>Domain<select id="domain">' +
      domains
        .map(
          (name, i) =>
            "<option " +
            (i === index ? "selected" : "") +
            ">" +
            name +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      '<label>Team size<select id="size"><option>3</option><option>4</option><option>5</option></select></label>' +
      '<div id="roster"></div><p role="status" id="eligibility"></p>',
  );
  const size = $("#size"),
    roster = $("#roster");
  const check = () => {
    const years = Array.from(
      roster.querySelectorAll("select"),
      (el) => el.value,
    );
    $("#eligibility").textContent =
      years.includes("2") && years.includes("3")
        ? "This sample team meets the year requirements."
        : "Include at least one second-year and one third-year student.";
  };
  size.onchange = () => {
    roster.innerHTML = Array.from(
      { length: Number(size.value) },
      (_, i) =>
        "<label>" +
        (i ? "Member " + (i + 1) : "Team leader") +
        " · Year<select>" +
        [1, 2, 3, 4]
          .map(
            (y) =>
              "<option " +
              (y === (i % 2) + 2 ? "selected" : "") +
              ">" +
              y +
              "</option>",
          )
          .join("") +
        "</select></label>",
    ).join("");
    check();
  };
  roster.onchange = check;
  size.onchange();
}
document
  .querySelectorAll("[data-abstract]")
  .forEach(
    (el) =>
      (el.onclick = () =>
        modal(
          "Abstract submission",
          "<p>Only the registered team leader can submit an abstract. The template and deadline will be announced here.</p>",
        )),
  );
$("#login").onclick = () =>
  modal(
    "Staff access",
    "<p>Faculty and coordinator sign-in is unavailable in this public preview.</p>",
  );
