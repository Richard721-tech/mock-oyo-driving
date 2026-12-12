// The services page: the catalogue, a live price for the customer's choices, and
// the request form.
import { loadPrices, createRequest, getProfile, saveProfile } from "./data.js";
import { quote, naira, defaultSteps } from "./pricing.js";
import { quoteHtml } from "./quote-view.js";
import { CATEGORIES } from "./default-prices.js";
import { esc, watchUser, loginHref, flash } from "./ui.js";

const $ = (id) => document.getElementById(id);
let prices = null, user = null, current = null;
const choices = { addons: [], row: "", columns: [] };

function fromPrice(s) {
    if (s.kind === "quote") return s.serviceFee != null && s.serviceFee !== "" ? `Our fee from ${naira(s.serviceFee)}` : "Price on request";
    if (s.kind === "matrix") return "Price depends on your vehicle";
    const q = quote(s, { addons: [] });
    return q.complete ? `${naira(q.total)}${q.stageTotals.length > 1 ? ` in ${q.stageTotals.length} stages` : ""}` : "Price on request";
}

function renderCatalogue() {
    const list = prices.services.filter((s) => s.active !== false).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    const groups = Object.entries(CATEGORIES).map(([cat, name]) => [name, list.filter((s) => (s.category ?? "papers") === cat)]).filter(([, l]) => l.length);
    $("catalogue").innerHTML = groups.map(([name, l]) => `
        <h2 class="cat-title">${esc(name)}</h2>
        <div class="service-grid">${l.map((s) => `
            <article class="service-card">
                <h3>${esc(s.title)}</h3>
                <p class="muted">${esc(s.summary ?? "")}</p>
                <p class="price-from">${esc(fromPrice(s))}</p>
                <a class="secondary-btn as-link" href="#${esc(s.id)}">See price and request</a>
            </article>`).join("")}
        </div>`).join("");
}

function renderOptions(s) {
    let html = "";
    if (s.kind === "stages" && s.addons?.length) {
        html = s.addons.map((a) => `<label class="check"><input type="checkbox" data-addon="${esc(a.id)}" ${choices.addons.includes(a.id) ? "checked" : ""}> ${esc(a.label)}</label>`).join("");
    } else if (s.kind === "matrix") {
        html = `<div class="form-group"><label for="o-row">Your vehicle</label>
            <select id="o-row"><option value="">Choose your vehicle type and engine size</option>
            ${s.rows.map((r) => `<option value="${esc(r.id)}" ${choices.row === r.id ? "selected" : ""}>${esc(r.label)}</option>`).join("")}</select></div>
            <p class="muted small">Which papers do you need?</p>
            ${s.columns.map((c) => `<label class="check"><input type="checkbox" data-col="${esc(c.id)}" ${choices.columns.includes(c.id) ? "checked" : ""}> ${esc(c.label)}</label>`).join("")}`;
    }
    $("d-options").innerHTML = html;
    $("d-options").querySelectorAll("[data-addon]").forEach((el) => el.addEventListener("change", () => {
        choices.addons = [...$("d-options").querySelectorAll("[data-addon]:checked")].map((x) => x.dataset.addon); renderQuote(s);
    }));
    $("d-options").querySelectorAll("[data-col]").forEach((el) => el.addEventListener("change", () => {
        choices.columns = [...$("d-options").querySelectorAll("[data-col]:checked")].map((x) => x.dataset.col); renderQuote(s);
    }));
    $("o-row")?.addEventListener("change", (e) => { choices.row = e.target.value; renderQuote(s); });
}

function renderQuote(s) {
    const q = quote(s, choices);
    const notes = [];
    if (q.stages.length > 1) notes.push("You pay stage by stage. Official fees can change; each stage is charged at the official fee in force when you reach it.");
    notes.push("This is an estimate. We confirm the final price with you before you pay anything.");
    if (s.kind === "matrix" && !choices.row) notes.unshift("Choose your vehicle and the papers you need to see a price.");
    $("d-quote").innerHTML = quoteHtml(q) + notes.map((n) => `<p class="muted small">${esc(n)}</p>`).join("");
}

function open(id) {
    const s = prices.services.find((x) => x.id === id && x.active !== false);
    if (!s) { $("detail").hidden = true; $("catalogue").closest("main").hidden = false; return; }
    current = s;
    choices.addons = []; choices.row = ""; choices.columns = s.kind === "matrix" ? s.columns.map((c) => c.id).filter((c) => c !== "hackney") : [];
    $("d-title").textContent = s.title;
    $("d-summary").textContent = s.summary ?? "";
    renderOptions(s);
    renderQuote(s);
    $("catalogue").closest("main").hidden = true;
    $("detail").hidden = false;
    $("d-login-link").href = loginHref(`services.html#${s.id}`);
    window.scrollTo({ top: 0 });
}

$("back").addEventListener("click", () => { history.pushState("", "", location.pathname); $("detail").hidden = true; $("catalogue").closest("main").hidden = false; });
window.addEventListener("hashchange", () => open(location.hash.slice(1)));

$("d-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!user || !current) return;
    const btn = e.target.querySelector("button[type=submit]");
    const name = $("r-name").value.trim(), phone = $("r-phone").value.trim();
    if (phone.replace(/\D/g, "").length < 7) { flash($("r-flash"), "Please enter a phone number we can reach you on.", "error"); return; }
    if (current.kind === "matrix" && (!choices.row || !choices.columns.length)) { flash($("r-flash"), "Choose your vehicle and at least one paper first.", "error"); return; }
    btn.disabled = true; btn.textContent = "Sending…";
    try {
        const q = quote(current, choices);
        await createRequest(user, { name, phone, note: $("r-note").value.trim(), service: current, choices: { ...choices }, quote: JSON.parse(JSON.stringify(q)), steps: defaultSteps(current) });
        // Remember the phone number on the profile if it is not there yet (awaited, so
        // leaving the page straight after cannot cut the save short).
        await getProfile(user.uid).then((p) => { if (!p?.phone) return saveProfile(user, { phone }); }).catch(() => {});
        e.target.reset();
        $("r-name").value = name; $("r-phone").value = phone;
        flash($("r-flash"), "Request sent. We will contact you soon. You can follow its progress under My account.", "ok");
    } catch (err) {
        console.error(err);
        flash($("r-flash"), "Sorry, the request could not be sent. Please try again.", "error");
    } finally { btn.disabled = false; btn.textContent = "Send request"; }
});

watchUser(async (u) => {
    user = u;
    $("d-login").classList.toggle("hidden", !!u);
    $("d-form").classList.toggle("hidden", !u);
    if (u) {
        const p = await getProfile(u.uid);
        if (!$("r-name").value) $("r-name").value = p?.name || u.displayName || "";
        if (!$("r-phone").value) $("r-phone").value = p?.phone || "";
    }
});

prices = await loadPrices();
renderCatalogue();
if (location.hash.length > 1) open(location.hash.slice(1));
