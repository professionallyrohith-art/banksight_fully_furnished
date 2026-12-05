/* Customer page: interest calculator, rate table, gold and silver, contact form */

// [label, yearly rate %, years and months set when the row is clicked]
const TENURES = [
  ["Under 1 year", 5.5, 0, 6],
  ["1 to under 2 years", 6.8, 1, 0],
  ["2 to under 3 years", 7.0, 2, 0],
  ["3 to under 5 years", 7.1, 3, 0],
  ["5 years and above", 6.9, 5, 0],
];
const SENIOR_BONUS = 0.5;
const tenureIndex = years => (years < 1 ? 0 : years < 2 ? 1 : years < 3 ? 2 : years < 5 ? 3 : 4);

const amountInput = $("#amount");
const yearsInput = $("#years");
const monthsInput = $("#months");
const seniorInput = $("#senior");

const readAmount = () => Math.min(Number(amountInput.value.replace(/\D/g, "")) || 0, 9999999999);
const readYears = () => Number(yearsInput.value) || 0;
const readMonths = () => Number(monthsInput.value) || 0;

function updateCustomer() {
  const amount = readAmount();
  const time = readYears() + readMonths() / 12;
  const index = tenureIndex(time);
  const rate = TENURES[index][1] + (seniorInput.checked ? SENIOR_BONUS : 0);
  const total = amount * Math.pow(1 + rate / 400, 4 * time);      // compounded quarterly

  $("#amountWords").textContent = amountInWords(amount);
  $("#rate").textContent = rate.toFixed(2) + "%";
  $("#total").textContent = inr(total);
  $("#invested").textContent = "Invested " + inr(amount);
  $("#interest").textContent = "Interest " + inr(total - amount);
  $("#bar").style.width = (total ? (amount / total) * 100 : 0) + "%";

  document.querySelectorAll("#rateRows tr").forEach((row, i) => row.classList.toggle("pick", i === index));
}

/* ---- inputs ---- */
amountInput.addEventListener("input", () => {
  const n = readAmount();
  amountInput.value = n ? n.toLocaleString("en-IN") : "";
  updateCustomer();
});

function fixTime() {
  const years = clamp(readYears(), 0, 10);
  yearsInput.value = years;
  monthsInput.value = years === 10 ? 0 : clamp(readMonths(), 0, 11);
  updateCustomer();
}
yearsInput.addEventListener("input", updateCustomer);
monthsInput.addEventListener("input", updateCustomer);
yearsInput.addEventListener("change", fixTime);
monthsInput.addEventListener("change", fixTime);
seniorInput.addEventListener("change", updateCustomer);

/* ---- rate table (click a row to use that tenure) ---- */
$("#rateRows").innerHTML = TENURES
  .map(([label, rate]) => `<tr><td>${label}</td><td>${rate.toFixed(2)}%</td></tr>`)
  .join("");

$("#rateRows").addEventListener("click", e => {
  const row = e.target.closest("tr");
  if (!row) return;
  const [, , years, months] = TENURES[row.sectionRowIndex];
  yearsInput.value = years;
  monthsInput.value = months;
  updateCustomer();
});
//  #@!
/* ---- gold and silver rates from BankSight backend ---- */

function showMetals(goldPerGram, silverPerGram) {
  $("#goldPrice").textContent = inr(goldPerGram) + " / gram";
  $("#goldPer10").textContent = inr(goldPerGram * 10) + " per 10 grams";
  $("#silverPrice").textContent = inr(silverPerGram) + " / gram";
  $("#silverPerKg").textContent = inr(silverPerGram * 1000) + " per kg";
}

async function loadMetals() {
  $("#metalsNote").textContent = "Loading rates...";

  try {
    const data = await api("/metals-rate");

    showMetals(data.gold_per_gram, data.silver_per_gram);

    $("#metalsNote").textContent =
      "International spot rates in INR. Excludes GST and jewellery charges.";

  } catch (error) {
    $("#metalsNote").textContent =
      "Unable to fetch current rates. Please try again.";
  }
}

$("#refreshMetals").addEventListener("click", loadMetals);

let metalsLoaded = false;

on("customer", () => {
  if (!metalsLoaded) {
    metalsLoaded = true;
    loadMetals();
  }
});
// #@!
/* ---- contact form (saved in MySQL through the backend) ---- */
$("#openContact").addEventListener("click", () => {
  $("#contactStatus").textContent = "";
  openModal("contactModal");
});

$("#sendContact").addEventListener("click", async () => {
  const name = $("#contactName").value.trim();
  const phone = $("#contactPhone").value.trim();
  const status = $("#contactStatus");
  if (!name || !phone) { status.textContent = "Enter your name and phone number."; return; }

  try {
    await api("/enquiries", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ name, phone, message: $("#contactMsg").value.trim(), amount: readAmount(), years: readYears(), months: readMonths() }),
    });
    status.textContent = "Request sent. The bank will call you.";
    ["#contactName", "#contactPhone", "#contactMsg"].forEach(id => { $(id).value = ""; });
    setTimeout(() => closeModal("contactModal"), 1200);
  } catch {
    status.textContent = "Could not send. Please try again.";
  }
});

updateCustomer();
