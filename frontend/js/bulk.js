/* Employee tab 2: upload a CSV / Excel file and get customers ranked by probability */

const PROB_COLUMN = "call_probability_%";
const TOP_ROWS = 100;
const SAMPLE_CSV = `name,age,job,marital,education,default,loan,duration,campaign,pdays,previous,poutcome
Asha,35,technician,married,university.degree,no,no,320,2,-1,0,nonexistent
Ravi,52,retired,single,basic,no,yes,700,1,5,1,success
Meena,29,student,single,high.school,no,no,45,6,-1,0,nonexistent
`;

function csvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename, text) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\ufeff" + text], { type: "text/csv" }));   // BOM so Excel reads it correctly
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

const barColor = percent => (percent >= 50 ? "#2bb5a0" : percent >= 20 ? "#f2b134" : "#e4572e");

function cellHtml(column, value) {
  if (column !== PROB_COLUMN) return esc(value);
  if (value == null) return '<span class="note">not scored</span>';
  return `<div class="pbar"><i style="width:${value}%;background:${barColor(value)}"></i><span>${value}%</span></div>`;
}

// Draws a ranked table (summary, table and download button) inside `container`.
// Used for a fresh upload and for opening a saved list.
function renderRanked(container, data) {
  const { columns, rows, scored, skipped, name } = data;
  const head = columns.map(c => `<th>${c === PROB_COLUMN ? "Chance to subscribe" : esc(c)}</th>`).join("");
  const body = rows.slice(0, TOP_ROWS)
    .map(row => `<tr>${columns.map(c => `<td>${cellHtml(c, row[c])}</td>`).join("")}</tr>`)
    .join("");

  container.innerHTML = `
    <div class="summary">
      <span><b>${scored}</b> customers ranked</span>
      ${skipped ? `<span class="warn"><b>${skipped}</b> skipped (unrecognised values)</span>` : ""}
      <button class="btn download">Download ranked list (CSV)</button>
    </div>
    <div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    ${rows.length > TOP_ROWS ? `<p class="note">Showing the top ${TOP_ROWS} of ${rows.length}. The download has the full list.</p>` : ""}`;

  container.querySelector(".download").addEventListener("click", () => {
    const lines = [columns.map(csvCell).join(",")];
    rows.forEach(row => lines.push(columns.map(c => csvCell(row[c])).join(",")));
    downloadCsv("ranked_" + (name || "call_list").replace(/\.[^.]+$/, "") + ".csv", lines.join("\n"));
  });
}

async function handleFile(file) {
  if (!file) return;
  const status = $("#bulkStatus");
  status.className = "";
  status.textContent = "Scoring customers…";
  $("#bulkResult").innerHTML = "";

  const body = new FormData();
  body.append("file", file);
  try {
    const data = await api("/predict-file", { method: "POST", body });
    status.className = "note";
    status.textContent = `Saved to your lists as “${data.saved.name}”.`;
    renderRanked($("#bulkResult"), { ...data, name: data.saved.name });
  } catch (error) {
    status.className = "error";
    status.textContent = error.message;
  }
}

/* ---- events ---- */
$("#fileInput").addEventListener("change", e => {
  handleFile(e.target.files[0]);
  e.target.value = "";                       // lets you choose the same file again
});

const dropZone = $("#dropZone");
dropZone.addEventListener("dragover", e => { e.preventDefault(); dropZone.classList.add("over"); });
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("over"));
dropZone.addEventListener("drop", e => {
  e.preventDefault();
  dropZone.classList.remove("over");
  handleFile(e.dataTransfer.files[0]);
});

$("#sampleBtn").addEventListener("click", () => downloadCsv("sample_customers.csv", SAMPLE_CSV));

on("logout", () => {
  $("#bulkResult").innerHTML = "";
  $("#bulkStatus").textContent = "";
});
