/* Pop-up calculator with an expression line (for example "12 + 5 =") */

const CALC_OPS = {
  "+": (a, b) => a + b,
  "−": (a, b) => a - b,
  "×": (a, b) => a * b,
  "÷": (a, b) => a / b,
};
const CALC_KEYS = ["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "±", "0", ".", "="];
const CALC_START = { current: "0", stored: null, op: null, fresh: true, expr: "" };

let calc = { ...CALC_START };

const formatNumber = n => (isFinite(n) ? String(+n.toPrecision(12)) : "Error");

function pressKey(key) {
  const { current, stored, op, fresh } = calc;

  if (key === "C") { calc = { ...CALC_START }; return draw(); }
  if (current === "Error") return;

  if (key === "⌫") {
    if (!fresh) {
      const shorter = current.slice(0, -1);
      calc.current = shorter === "" || shorter === "-" ? "0" : shorter;
    }
  } else if (key === "±") {
    if (current !== "0") calc.current = current[0] === "-" ? current.slice(1) : "-" + current;
  } else if (key === "%") {
    calc.current = formatNumber(current / 100);
    calc.fresh = true;
  } else if (CALC_OPS[key]) {
    const value = op && !fresh ? CALC_OPS[op](stored, +current) : +current;   // chain: 2 + 3 + ...
    if (!isFinite(value)) calc = { ...CALC_START, current: "Error" };
    else calc = { current: formatNumber(value), stored: value, op: key, fresh: true, expr: formatNumber(value) + " " + key };
  } else if (key === "=") {
    if (op) {
      const result = CALC_OPS[op](stored, +current);
      calc = { current: formatNumber(result), stored: null, op: null, fresh: true, expr: `${formatNumber(stored)} ${op} ${formatNumber(+current)} =` };
    }
  } else if (fresh) {                                                         // digit or "." starts a new number
    calc.current = key === "." ? "0." : key;
    calc.fresh = false;
    if (!op) calc.expr = "";
  } else if (!(key === "." && current.includes("."))) {
    calc.current = current === "0" && key !== "." ? key : current + key;
  }
  draw();
}

function draw() {
  $("#calcDisplay").textContent = calc.current;
  $("#calcExpr").textContent = calc.expr;
}

$("#calcKeys").innerHTML = CALC_KEYS
  .map(k => `<button data-key="${k}" class="${CALC_OPS[k] ? "op" : k === "=" ? "eq" : ""}" aria-label="${k}">${k}</button>`)
  .join("");

$("#calcKeys").addEventListener("click", e => {
  const button = e.target.closest("button");
  if (button) pressKey(button.dataset.key);
});

$("#openCalc").addEventListener("click", () => openModal("calcModal"));
