/* Employee tab 3: customer enquiries saved in MySQL */

function enquiryHtml(e) {
  return `<div class="enquiry">
    <b>${esc(e.name)}</b> · ${esc(e.phone)}<br>
    Planning ${inr(e.amount)} for ${esc(e.years)} years ${esc(e.months)} months<br>
    ${esc(e.message)}
    <div class="note">${esc(e.time)}</div>
  </div>`;
}

async function loadEnquiries() {
  const list = $("#enquiryList");
  try {
    const enquiries = await api("/enquiries");
    list.innerHTML = enquiries.length
      ? enquiries.map(enquiryHtml).join("")
      : '<div class="enquiry">No enquiries yet. Requests sent from the customer page appear here.</div>';
  } catch {
    list.innerHTML = '<div class="enquiry error">Cannot reach the server or database.</div>';
  }
}

on("tab:enquiries", loadEnquiries);          // reload every time the tab is opened
on("logout", () => { $("#enquiryList").innerHTML = ""; });
