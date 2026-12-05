/* Employee login, logout and session handling */

const loginError = $("#loginError");

function showLoginError(message) {
  loginError.textContent = message;
  loginError.hidden = !message;
}

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  showLoginError("");
  try {
    const { token, name } = await api("/login", {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({ username: $("#loginUser").value, password: $("#loginPass").value }),
    });
    saveLogin(token, name);
    $("#loginPass").value = "";
    showScreen("employee");
  } catch (error) {
    showLoginError(error.message);
  }
});

$("#logoutBtn").addEventListener("click", async () => {
  try { await api("/logout", { method: "POST" }); } catch { /* already signed out */ }
  saveLogin("");
  emit("logout");                           // every tab clears what it was showing
  showScreen("landing");
});

on("employee", () => { $("#whoName").textContent = getUserName(); });
on("login", () => $("#loginUser").focus());

on("sessionExpired", () => {                // the server said 401 while we were using an employee page
  emit("logout");
  showScreen("login");
  showLoginError("Your session ended. Please sign in again.");
});
