/* Shared helpers used by every other script */

// When the page is opened by double-click, talk to the local backend directly.
// When the backend serves the page (http://localhost:8000), use relative URLs.
const API = location.protocol === "file:" ? "http://localhost:8000" : "";
const JSON_HEADERS = { "Content-Type": "application/json" };

const $ = (selector, root = document) => root.querySelector(selector);
const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
const clamp = (n, min, max) => Math.min(Math.max(Math.floor(n) || 0, min), max);

// Escape text before putting it into innerHTML (file contents and form text are untrusted)
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ESCAPES[c]);

// The login token lives in sessionStorage, so closing the tab signs the employee out
const TOKEN_KEY = "dbi_token";
const NAME_KEY = "dbi_name";
const getToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
const getUserName = () => { try { return sessionStorage.getItem(NAME_KEY) || ""; } catch { return ""; } };
function saveLogin(token, name) {
  try {
    if (token) { sessionStorage.setItem(TOKEN_KEY, token); sessionStorage.setItem(NAME_KEY, name); }
    else { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(NAME_KEY); }
  } catch { /* storage blocked: the employee will simply have to sign in again */ }
}

// Calls the backend and returns the JSON, or throws an error with a readable message
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (getToken()) headers.Authorization = "Bearer " + getToken();

  let res;
  try {
    res = await fetch(API + path, { ...options, headers });
  } catch {
    throw new Error("Cannot reach the server. Start it with: uvicorn api:app --reload");
  }
  const data = await res.json().catch(() => ({}));

  if (res.status === 401 && path !== "/login") {            // token missing, expired or logged out elsewhere
    saveLogin("");
    emit("sessionExpired");
  }
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed");
  return data;
}

const openModal = id => $("#" + id).classList.add("open");
const closeModal = id => $("#" + id).classList.remove("open");

/* ---- Amount in words, Indian style: crore / lakh / thousand ---- */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

const below100 = n => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""));
const below1000 = n => (n > 99 ? ONES[Math.floor(n / 100)] + " Hundred " : "") + below100(n % 100);

function amountInWords(n) {
  if (!n) return "";
  const parts = [
    [Math.floor(n / 1e7), "Crore"],
    [Math.floor((n % 1e7) / 1e5), "Lakh"],
    [Math.floor((n % 1e5) / 1e3), "Thousand"],
    [n % 1e3, ""],
  ];
  const text = parts.filter(([value]) => value).map(([value, unit]) => (below1000(value).trim() + " " + unit).trim());
  return "Rupees " + text.join(" ") + " only";
}
