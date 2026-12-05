/* Employee tab 4: the ranked lists this employee has uploaded before */

async function loadSaved() {
  const list = $("#savedList");
  $("#savedView").innerHTML = "";
  try {
    const lists = await api("/saved-lists");
    if (!lists.length) {
      list.innerHTML = '<div class="enquiry">Nothing saved yet. Upload a file in “Call list (upload)” and it is saved here automatically.</div>';
      return;
    }
    list.innerHTML = `<div class="table-wrap"><table>
      <thead><tr><th>File</th><th>Saved on</th><th>Customers ranked</th><th></th></tr></thead>
      <tbody>${lists.map(l => `<tr>
        <td>${esc(l.name)}</td><td>${esc(l.time)}</td><td>${esc(l.scored)} of ${esc(l.total)}</td>
        <td class="saved-actions">
          <button class="btn-outline small" data-open="${l.id}">Open</button>
          <button class="btn-outline small" data-delete="${l.id}">Delete</button>
        </td></tr>`).join("")}</tbody></table></div>`;
  } catch (error) {
    list.innerHTML = `<div class="enquiry error">${esc(error.message)}</div>`;
  }
}

$("#tab-saved").addEventListener("click", async e => {
  const open = e.target.closest("[data-open]");
  const del = e.target.closest("[data-delete]");
  try {
    if (open) renderRanked($("#savedView"), await api("/saved-lists/" + open.dataset.open));
    if (del && confirm("Delete this saved list?")) {
      await api("/saved-lists/" + del.dataset.delete, { method: "DELETE" });
      loadSaved();
    }
  } catch (error) {
    $("#savedView").innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
});

on("tab:saved", loadSaved);                  // reload every time the tab is opened
on("logout", () => { $("#savedList").innerHTML = ""; $("#savedView").innerHTML = ""; });
