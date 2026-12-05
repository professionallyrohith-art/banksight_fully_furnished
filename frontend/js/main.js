/* Screen and tab switching, plus a tiny event system (on / emit) the other scripts use */

const listeners = {};
const on = (event, fn) => (listeners[event] ||= []).push(fn);
const emit = event => (listeners[event] || []).forEach(fn => fn());

function showScreen(name) {
  if (name === "employee" && !getToken()) name = "login";      // employees must sign in first
  document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === name));
  window.scrollTo(0, 0);
  emit(name);
}

function showTab(name) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === "tab-" + name));
  emit("tab:" + name);
}

document.addEventListener("click", e => {
  const go = e.target.closest("[data-go]");
  if (go) showScreen(go.dataset.go);

  const tab = e.target.closest("[data-tab]");
  if (tab) showTab(tab.dataset.tab);

  const close = e.target.closest("[data-close]");
  if (close) closeModal(close.dataset.close);

  if (e.target.classList.contains("modal")) e.target.classList.remove("open");   // click on the dark backdrop
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") document.querySelectorAll(".modal.open").forEach(m => m.classList.remove("open"));
});
