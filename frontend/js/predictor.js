/* Employee tab 1: one customer's form, sent to the model, shown as a circular graph */

/* ---- form options (keys match the dataset column names) ---- */
const JOBS = [["admin.", "Admin"], ["unknown", "Unknown"], ["unemployed", "Unemployed"], ["management", "Management"], ["housemaid", "Housemaid"], ["entrepreneur", "Entrepreneur"], ["student", "Student"], ["blue-collar", "Blue-collar"], ["self-employed", "Self-employed"], ["retired", "Retired"], ["technician", "Technician"], ["services", "Services"]];
const MARITAL = [["married", "Married"], ["single", "Single"], ["divorced", "Divorced / Widowed"]];
const EDUCATION = [["illiterate", "Illiterate"], ["basic", "Basic"], ["high.school", "High school"], ["university.degree", "University degree"], ["professional.course", "Professional course"]];
const YES_NO = [["yes", "Yes"], ["no", "No"]];
const OUTCOME = [["success", "Success"], ["failure", "Failure"], ["nonexistent", "No earlier campaign"]];

const DEFAULTS = {
  age: 40, job: "management", marital: "married", education: "university.degree",
  default: "no", loan: "no", duration: 260,
  campaign: 2, pdays: -1, previous: 0, poutcome: "nonexistent",
};

/* ---- form layout: each field is a slider or a group of chips ---- */
const minutesSeconds = s => `${Math.floor(s / 60)}m ${s % 60}s`;

const SECTIONS = [
  { icon: "👤", title: "Customer profile", fields: [
    { key: "age", label: "Age", type: "slider", min: 18, max: 95, show: v => `${v} years` },
    { key: "marital", label: "Marital status", type: "chips", options: MARITAL },
    { key: "job", label: "Occupation", type: "chips", options: JOBS, wide: true },
    { key: "education", label: "Education level", type: "chips", options: EDUCATION, wide: true },
  ] },
  { icon: "💳", title: "Credit status", fields: [
    { key: "default", label: "Credit in default?", type: "chips", options: YES_NO },
    { key: "loan", label: "Any loan? (housing or personal)", type: "chips", options: YES_NO },
  ] },
  { icon: "📞", title: "Campaign history", fields: [
    { key: "duration", label: "Last call duration", type: "slider", min: 0, max: 1800, step: 5, show: minutesSeconds, wide: true },
    { key: "campaign", label: "Contacts in this campaign", type: "slider", min: 1, max: 30, show: v => v, hint: "Includes the last contact" },
    { key: "previous", label: "Contacts before this campaign", type: "slider", min: 0, max: 20, show: v => v },
    { key: "pdays", label: "Days since last contact (earlier campaign)", type: "slider", min: -1, max: 27, show: v => (v < 0 ? "Never contacted" : `${v} days`) },
    { key: "poutcome", label: "Outcome of earlier campaign", type: "chips", options: OUTCOME },
  ] },
];

const FIELDS = Object.fromEntries(SECTIONS.flatMap(s => s.fields).map(f => [f.key, f]));
let form = { ...DEFAULTS };

function fieldHtml(f) {
  const control = f.type === "chips"
    ? `<div class="chips" data-key="${f.key}">${f.options.map(([value, label]) =>
        `<button type="button" class="chip${value === form[f.key] ? " on" : ""}" data-value="${value}">${label}</button>`).join("")}</div>`
    : `<input type="range" data-key="${f.key}" min="${f.min}" max="${f.max}" step="${f.step || 1}" value="${form[f.key]}">`;

  return `<div class="field${f.wide ? " wide" : ""}">
    <div class="field-label"><span>${f.label}</span>${f.show ? `<b data-value-of="${f.key}">${f.show(form[f.key])}</b>` : ""}</div>
    ${control}${f.hint ? `<small>${f.hint}</small>` : ""}
  </div>`;
}

function renderForm() {
  $("#predictForm").innerHTML = SECTIONS.map(s =>
    `<section class="card"><h3><span>${s.icon}</span>${s.title}</h3><div class="fields">${s.fields.map(fieldHtml).join("")}</div></section>`
  ).join("");
}

/* ---- form events ---- */
$("#predictForm").addEventListener("input", e => {
  if (e.target.type !== "range") return;
  const key = e.target.dataset.key;
  form[key] = Number(e.target.value);
  $(`[data-value-of="${key}"]`).textContent = FIELDS[key].show(form[key]);
  schedulePredict();
});

$("#predictForm").addEventListener("click", e => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  const group = chip.parentElement;
  form[group.dataset.key] = chip.dataset.value;
  group.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c === chip));
  schedulePredict();
});

$("#resetForm").addEventListener("click", () => {
  form = { ...DEFAULTS };
  renderForm();
  schedulePredict();
});

/* ---- ask the model (short delay so dragging a slider doesn't send hundreds of requests) ---- */
let predictTimer;
function schedulePredict() {
  clearTimeout(predictTimer);
  predictTimer = setTimeout(runPredict, 250);
}

async function runPredict() {
  try {
    const { probability } = await api("/predict", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(form) });
    $("#predictError").hidden = true;
    setGauge(Math.round(probability * 100));
  } catch (error) {
    $("#predictError").textContent = error.message;
    $("#predictError").hidden = false;
  }
}

/* ---- circular graph ---- */
const RING_LENGTH = 2 * Math.PI * 80;
const BANDS = {
  high: { color: "#2bb5a0", title: "Strong prospect", text: "Worth a follow-up call." },
  mid:  { color: "#f2b134", title: "Possible",        text: "A good offer could tip it." },
  low:  { color: "#e4572e", title: "Unlikely",        text: "Low priority for now." },
};

const ring = $("#gaugeRing");
ring.style.strokeDasharray = RING_LENGTH;
ring.style.strokeDashoffset = RING_LENGTH;

let shownPercent = 0;
let tweenFrame;

function setGauge(percent) {
  const band = BANDS[percent >= 50 ? "high" : percent >= 20 ? "mid" : "low"];
  ring.style.strokeDashoffset = RING_LENGTH * (1 - percent / 100);
  ring.style.stroke = band.color;
  ring.style.filter = `drop-shadow(0 0 6px ${band.color})`;
  $("#gaugeTitle").textContent = band.title;
  $("#gaugeTitle").style.color = band.color;
  $("#gaugeText").textContent = band.text;

  // count the number up (or down) to the new value
  cancelAnimationFrame(tweenFrame);
  const from = shownPercent, start = performance.now();
  const step = now => {
    const progress = Math.min((now - start) / 600, 1);
    shownPercent = from + (percent - from) * progress;
    $("#gaugeNum").textContent = Math.round(shownPercent);
    if (progress < 1) tweenFrame = requestAnimationFrame(step);
  };
  tweenFrame = requestAnimationFrame(step);
}

let predictorReady = false;
on("employee", () => {
  if (!predictorReady) { predictorReady = true; renderForm(); }
  schedulePredict();
});

on("logout", () => {                       // the next employee starts with a clean form
  form = { ...DEFAULTS };
  if (predictorReady) renderForm();
});
