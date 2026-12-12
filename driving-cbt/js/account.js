// My account: profile phone, my requests with their progress, my document reminders.
import { myRequests, cancelMyRequest, myReminders, addReminder, deleteReminder, saveProfile, getProfile, today } from "./data.js";
import { naira } from "./pricing.js";
import { quoteHtml } from "./quote-view.js";
import { esc, watchUser, lagosDate, flash } from "./ui.js";

const $ = (id) => document.getElementById(id);
let user = null;

const STATUS = { new: "Received", active: "In progress", completed: "Completed", cancelled: "Cancelled" };
// Which service renews which document (for the "Renew with us" link).
const RENEW = { "Driver's licence": "services.html#renew-licence-3yr", "Vehicle licence": "services.html#vehicle-papers", "Road worthiness certificate": "services.html#vehicle-papers", "Third-party insurance": "services.html#vehicle-papers", "Hackney permit": "services.html#vehicle-papers", "International passport": "services.html#passport" };

export function daysLeft(expiresOn, from = today()) {
    return Math.round((Date.parse(expiresOn + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000);
}

function stepsHtml(r) {
    const steps = r.steps ?? [];
    return `<ol class="steps">${steps.map((s, i) => {
        const cls = r.status === "cancelled" ? "" : i < r.step || (r.status === "completed") ? "done" : i === r.step ? "now" : "";
        return `<li class="${cls}">${esc(s)}</li>`;
    }).join("")}</ol>`;
}

async function loadRequests() {
    const list = await myRequests(user.uid);
    if (!list.length) { $("requests").innerHTML = `<p class="muted">No requests yet.</p>`; return; }
    $("requests").innerHTML = list.map((r) => {
        const paid = (r.payments ?? []).reduce((n, p) => n + (Number(p.amount) || 0), 0);
        return `<article class="req-card">
            <div class="req-head"><h3>${esc(r.serviceTitle)}</h3><span class="badge ${esc(r.status)}">${esc(STATUS[r.status] ?? r.status)}</span></div>
            <p class="muted small">Sent ${esc(lagosDate(r.createdAt))}</p>
            ${r.customerMessage ? `<p class="message">Message from us: ${esc(r.customerMessage)}</p>` : ""}
            ${stepsHtml(r)}
            <details><summary>${r.quote?.confirmed ? "Confirmed price" : "Estimated price"}${r.quote?.complete ? `: ${esc(naira(r.quote.total))}` : ""}</summary>${r.quote ? quoteHtml(r.quote) : ""}</details>
            ${paid ? `<p class="small">Paid so far: <strong>${esc(naira(paid))}</strong></p>` : ""}
            ${r.status === "new" ? `<button type="button" class="link-btn danger" data-cancel="${esc(r.id)}">Cancel this request</button>` : ""}
        </article>`;
    }).join("");
    $("requests").querySelectorAll("[data-cancel]").forEach((b) => b.addEventListener("click", async () => {
        if (!confirm("Cancel this request?")) return;
        await cancelMyRequest(b.dataset.cancel);
        loadRequests();
    }));
}

async function loadReminders() {
    const list = await myReminders(user.uid);
    if (!list.length) { $("reminders").innerHTML = `<p class="muted">No documents saved yet.</p>`; return; }
    $("reminders").innerHTML = `<table class="rem-table">${list.map((r) => {
        const d = daysLeft(r.expiresOn);
        const cls = d < 0 ? "expired" : d <= 30 ? "soon" : "ok";
        const when = d < 0 ? `expired ${-d} day${d === -1 ? "" : "s"} ago` : d === 0 ? "expires today" : `${d} day${d === 1 ? "" : "s"} left`;
        const renew = RENEW[r.docType];
        return `<tr class="${cls}"><td><strong>${esc(r.docType)}</strong>${r.label ? ` <span class="muted">(${esc(r.label)})</span>` : ""}</td>
            <td>${esc(new Date(r.expiresOn + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }))}</td>
            <td class="days">${esc(when)}</td>
            <td>${renew && d <= 60 ? `<a href="${renew}">Renew with us</a>` : ""}</td>
            <td><button type="button" class="link-btn danger" data-del="${esc(r.id)}">Remove</button></td></tr>`;
    }).join("")}</table>`;
    $("reminders").querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => { await deleteReminder(b.dataset.del); loadReminders(); }));
}

$("rem-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const expiresOn = $("rem-date").value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) { flash($("rem-flash"), "Choose the expiry date.", "error"); return; }
    try {
        await addReminder(user, { docType: $("rem-type").value, label: $("rem-label").value.trim(), expiresOn });
        e.target.reset();
        flash($("rem-flash"), "Saved. We will remind you before it expires.");
        loadReminders();
    } catch (err) { console.error(err); flash($("rem-flash"), "Could not save. Please try again.", "error"); }
});

$("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await saveProfile(user, { phone: $("p-phone").value.trim() }); flash($("p-flash"), "Saved."); }
    catch (err) { console.error(err); flash($("p-flash"), "Could not save. Please try again.", "error"); }
});

watchUser(async (u) => {
    user = u;
    $("signed-out").hidden = !!u;
    $("signed-in").hidden = !u;
    if (!u) return;
    $("hello").textContent = `Hello, ${(u.displayName || "there").split(" ")[0]}`;
    const p = await getProfile(u.uid);
    $("p-phone").value = p?.phone ?? "";
    await Promise.all([loadRequests(), loadReminders()]);
});
