// The admin page: overview numbers, requests, reminders and the price sheet.
// Only an account listed in the "admins" collection gets past watchUser below, and
// the database rules refuse everyone else's reads and writes anyway.
import { loadPrices, savePrices, allRequests, updateRequest, allReminders, visitsSince, countUsers, today } from "./data.js";
import { quote, totals, check, naira, defaultSteps, LINE_TYPES } from "./pricing.js";
import { CATEGORIES } from "./default-prices.js";
import { quoteHtml } from "./quote-view.js";
import { esc, watchUser, lagosDate, flash, waNumber } from "./ui.js";

const $ = (id) => document.getElementById(id);
let user = null, prices = null, draft = null, requests = [], reminders = [];
const dayMinus = (n) => today(new Date(Date.now() - n * 86_400_000));
const STATUS = { new: "New", active: "In progress", completed: "Completed", cancelled: "Cancelled" };
const PAGES = { home: "Home", cbt: "CBT practice test", jamb: "JAMB mock", "road-signs": "Road signs guide", services: "Services", account: "My account" };

// ---------- tabs ----------
document.querySelectorAll(".tab[data-tab]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".tab[data-tab]").forEach((x) => x.classList.toggle("active", x === b));
    document.querySelectorAll(".tab-panel").forEach((p) => { p.hidden = p.id !== `tab-${b.dataset.tab}`; });
}));
$("refresh").addEventListener("click", () => loadAll());

// ---------- overview ----------
async function renderOverview() {
    const [allVisits, users] = await Promise.all([visitsSince(dayMinus(29)), countUsers().catch(() => null)]);
    // "site" rows count each browser once a day for the whole site; the others are per page.
    const visits = allVisits.filter((v) => v.page === "site");
    const pageVisits = allVisits.filter((v) => v.page !== "site");
    const sum = (rows, f) => rows.reduce((n, r) => n + (Number(r[f]) || 0), 0);
    const since = (d) => visits.filter((v) => v.day >= d);
    const paidRequests = requests.filter((r) => (r.payments ?? []).length);
    const allPay = requests.flatMap((r) => r.payments ?? []);
    const month = today().slice(0, 7);
    const monthPay = allPay.filter((p) => today(new Date(p.at)).startsWith(month));
    const soon = reminders.filter((r) => r.expiresOn <= dayMinus(-30));
    const cards = [
        ["Visitors today", sum(since(today()), "visitors")],
        ["Visitors, last 7 days", sum(since(dayMinus(6)), "visitors")],
        ["Visitors, last 30 days", sum(visits, "visitors")],
        ["Page views, last 30 days", sum(visits, "views")],
        ["Registered users", users ?? "–"],
        ["New requests", requests.filter((r) => r.status === "new").length, requests.some((r) => r.status === "new") ? "attention" : ""],
        ["In progress", requests.filter((r) => r.status === "active").length],
        ["Completed", requests.filter((r) => r.status === "completed").length],
        ["Paying customers", new Set(paidRequests.map((r) => r.uid)).size],
        ["Money received (all)", naira(sum(allPay, "amount"))],
        ["Our earnings (all)", naira(sum(allPay, "service")), "money"],
        ["Our earnings this month", naira(sum(monthPay, "service")), "money"],
        ["Papers expiring in 30 days", soon.length, soon.length ? "attention" : ""],
    ];
    $("stats").innerHTML = cards.map(([label, value, cls]) => `<div class="stat-card ${cls ?? ""}"><div class="stat-value">${esc(value)}</div><div class="stat-label">${esc(label)}</div></div>`).join("");

    const days = Array.from({ length: 14 }, (_, i) => dayMinus(13 - i));
    const perDay = days.map((d) => sum(visits.filter((v) => v.day === d), "visitors"));
    const max = Math.max(1, ...perDay);
    $("bars").innerHTML = days.map((d, i) => `<div class="bar" title="${esc(d)}: ${perDay[i]} visitors"><span style="height:${Math.round((perDay[i] / max) * 100)}%"></span><em>${perDay[i]}</em><small>${esc(d.slice(8))}</small></div>`).join("");

    const byPage = Object.keys(PAGES).map((p) => [PAGES[p], sum(pageVisits.filter((v) => v.page === p), "views"), sum(pageVisits.filter((v) => v.page === p), "visitors")]);
    $("pages").innerHTML = `<table class="admin-table"><tr><th>Page</th><th>Views</th><th>Visitors</th></tr>${byPage.map(([n, v, u]) => `<tr><td>${esc(n)}</td><td>${v}</td><td>${u}</td></tr>`).join("")}</table>
        <p class="muted small">A visitor is one browser on one day; the same person on two days counts twice.</p>`;
}

// ---------- requests ----------
function stageServicePart(st) { return st.lines.filter((l) => l.type === "service").reduce((n, l) => n + (Number(l.amount) || 0), 0); }

function priceCheck(r) {
    if (r.quote?.confirmed) return "";
    const s = prices.services.find((x) => x.id === r.serviceId);
    if (!s) return "";
    const now = quote(s, r.choices ?? {});
    if (now.complete && r.quote?.complete && now.total !== r.quote.total) return `<p class="warn">Today's price for these choices is ${esc(naira(now.total))}, but the customer's estimate says ${esc(naira(r.quote.total))}. Confirm the price before they pay.</p>`;
    return "";
}

function requestCard(r) {
    const steps = r.steps?.length ? r.steps : defaultSteps({ kind: r.kind });
    const paid = (r.payments ?? []).reduce((n, p) => n + (Number(p.amount) || 0), 0);
    const stages = r.quote?.stages ?? [];
    const wa = waNumber(r.phone);
    const choiceText = [...(r.choices?.addons ?? []), r.choices?.row, ...(r.choices?.columns ?? [])].filter(Boolean).join(", ");
    return `<article class="req-card admin-req" data-id="${esc(r.id)}">
        <div class="req-head"><h3>${esc(r.serviceTitle)}</h3><span class="badge ${esc(r.status)}">${esc(STATUS[r.status] ?? r.status)}</span></div>
        <p><strong>${esc(r.name)}</strong> · <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a>${wa ? ` · <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""} · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a></p>
        <p class="muted small">Sent ${esc(lagosDate(r.createdAt))}${choiceText ? ` · Choices: ${esc(choiceText)}` : ""}</p>
        ${r.note ? `<p class="message">Customer wrote: ${esc(r.note)}</p>` : ""}
        ${priceCheck(r)}
        <details><summary>${r.quote?.confirmed ? "Confirmed price" : "Estimate"}${r.quote?.complete ? `: ${esc(naira(r.quote.total))}` : " (not complete)"} · paid ${esc(naira(paid))}</summary>
            ${r.quote ? quoteHtml(r.quote) : ""}
            <div class="confirm-price">
                <p class="small"><strong>Confirm the price</strong> (change any amount, then save):</p>
                ${stages.map((st, si) => st.lines.map((l, li) => `<label class="line-edit"><span>${esc(st.name)}: ${esc(l.label)} <em>${esc(LINE_TYPES[l.type] ?? l.type)}</em></span><input inputmode="numeric" data-line="${si}|${li}" value="${l.amount ?? ""}" placeholder="amount"></label>`).join("")).join("")}
                <button type="button" class="secondary-btn small" data-act="confirm">Save confirmed price</button>
            </div>
        </details>
        <div class="admin-row">
            <label>Progress <select data-act="step">${steps.map((s, i) => `<option value="${i}" ${i === r.step ? "selected" : ""}>${i + 1}. ${esc(s)}</option>`).join("")}</select></label>
            <label>Status <select data-act="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === r.status ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        </div>
        <div class="admin-row pay-row">
            <label>Payment for <select data-pay="stage">${stages.map((st, i) => `<option value="${i}">${esc(st.name)}</option>`).join("")}<option value="-1">Other</option></select></label>
            <label>Amount ₦ <input data-pay="amount" inputmode="numeric" value="${stages[0] ? r.quote.stageTotals?.[0]?.total ?? "" : ""}"></label>
            <label>Our fee in it ₦ <input data-pay="service" inputmode="numeric" value="${stages[0] ? stageServicePart(stages[0]) : ""}"></label>
            <label>Paid by <select data-pay="method"><option>Bank transfer</option><option>Cash</option><option>POS</option><option>Card</option></select></label>
            <button type="button" class="secondary-btn small" data-act="pay">Record payment</button>
        </div>
        ${(r.payments ?? []).length ? `<ul class="pay-list">${r.payments.map((p) => `<li>${esc(naira(p.amount))} (our fee ${esc(naira(p.service))}) · ${esc(p.label ?? "")} · ${esc(p.method ?? "")} · ${esc(lagosDate(p.at))}</li>`).join("")}</ul><button type="button" class="link-btn danger" data-act="unpay">Remove the last payment (if recorded by mistake)</button>` : ""}
        <div class="form-group"><label>Message the customer sees</label><textarea data-field="customerMessage" rows="2" maxlength="500">${esc(r.customerMessage ?? "")}</textarea></div>
        <div class="form-group"><label>Private note (only you see this)</label><textarea data-field="adminNote" rows="2" maxlength="1000">${esc(r.adminNote ?? "")}</textarea></div>
        <button type="button" class="secondary-btn small" data-act="notes">Save messages</button>
        <p class="flash" hidden></p>
    </article>`;
}

function renderRequests() {
    const f = $("req-filter").value;
    const list = requests.filter((r) => f === "all" || (f === "open" ? ["new", "active"].includes(r.status) : r.status === f));
    // Keep anything typed but not yet saved (messages, payment amounts, price
    // edits, open sections) across the redraw that follows every save.
    const active = document.activeElement;
    const focus = active?.closest?.(".admin-req") ? { id: active.closest(".admin-req").dataset.id, key: active.dataset.field ?? active.dataset.pay ?? active.dataset.line } : null;
    const typed = [...$("req-list").querySelectorAll(".admin-req")].map((card) => ({
        id: card.dataset.id,
        open: card.querySelector("details")?.open,
        values: [...card.querySelectorAll("textarea, input, [data-pay]")].map((el) => [el.dataset.field ?? el.dataset.pay ?? el.dataset.line, el.value]),
    }));
    $("req-list").innerHTML = list.length ? list.map(requestCard).join("") : `<p class="muted">Nothing here.</p>`;
    for (const t of typed) {
        const card = $("req-list").querySelector(`.admin-req[data-id="${CSS.escape(t.id)}"]`);
        if (!card) continue;
        if (t.open) card.querySelector("details").open = true;
        for (const [key, value] of t.values) {
            const el = card.querySelector(`[data-field="${key}"], [data-pay="${key}"], [data-line="${key}"]`);
            if (el && el.value !== value) el.value = value;
        }
    }
    if (focus?.key) {
        const el = $("req-list").querySelector(`.admin-req[data-id="${CSS.escape(focus.id)}"] [data-field="${focus.key}"], .admin-req[data-id="${CSS.escape(focus.id)}"] [data-pay="${focus.key}"], .admin-req[data-id="${CSS.escape(focus.id)}"] [data-line="${focus.key}"]`);
        if (el) { el.focus(); if (typeof el.setSelectionRange === "function" && el.type !== "number") { try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* not a text field */ } } }
    }
    const n = requests.filter((r) => r.status === "new").length;
    $("new-count").hidden = !n; $("new-count").textContent = n;
}
$("req-filter").addEventListener("change", renderRequests);

$("req-list").addEventListener("change", (e) => {
    const card = e.target.closest(".admin-req");
    if (!card || e.target.dataset.pay !== "stage") return;
    const r = requests.find((x) => x.id === card.dataset.id);
    const i = Number(e.target.value), st = r.quote?.stages?.[i];
    card.querySelector('[data-pay="amount"]').value = st ? r.quote.stageTotals?.[i]?.total ?? "" : "";
    card.querySelector('[data-pay="service"]').value = st ? stageServicePart(st) : "";
});

$("req-list").addEventListener("click", async (e) => {
    const act = e.target.dataset.act;
    const card = e.target.closest(".admin-req");
    if (!act || !card || ["step", "status"].includes(act)) return;
    const r = requests.find((x) => x.id === card.dataset.id);
    const msg = card.querySelector(".flash");
    const amount = (v) => (String(v).trim() === "" ? null : Number(String(v).replace(/[₦,\s]/g, "")));
    try {
        if (act === "pay") {
            const a = amount(card.querySelector('[data-pay="amount"]').value), s = amount(card.querySelector('[data-pay="service"]').value) ?? 0;
            if (!(a > 0) || !(s >= 0) || s > a) { flash(msg, "Enter the amount paid, and our fee (not more than the amount).", "error"); return; }
            const stage = Number(card.querySelector('[data-pay="stage"]').value);
            const p = { stage, label: r.quote?.stages?.[stage]?.name ?? "Other", amount: a, service: s, method: card.querySelector('[data-pay="method"]').value, at: new Date().toISOString(), by: user.uid };
            await save(r, { payments: [...(r.payments ?? []), p], status: r.status === "new" ? "active" : r.status }, `Payment of ${naira(a)} recorded.`);
        } else if (act === "unpay") {
            if (!confirm("Remove the last payment from this request?")) return;
            await save(r, { payments: (r.payments ?? []).slice(0, -1) }, "Last payment removed.");
        } else if (act === "confirm") {
            const stages = JSON.parse(JSON.stringify(r.quote.stages));
            card.querySelectorAll("[data-line]").forEach((inp) => { const [si, li] = inp.dataset.line.split("|").map(Number); stages[si].lines[li].amount = amount(inp.value); });
            const t = totals(stages);
            if (!t.complete) { flash(msg, "Fill in every amount before confirming the price.", "error"); return; }
            await save(r, { quote: { ...r.quote, stages, ...t, overCap: false, confirmed: true, confirmedAt: new Date().toISOString() } }, `Price confirmed: ${naira(t.total)}.`);
        } else if (act === "notes") {
            await save(r, { customerMessage: card.querySelector('[data-field="customerMessage"]').value.trim(), adminNote: card.querySelector('[data-field="adminNote"]').value.trim() }, "Messages saved.");
        }
    } catch (err) { console.error(err); flash(msg, "Could not save: " + (err.code ?? err.message), "error"); }
});

$("req-list").addEventListener("change", async (e) => {
    const act = e.target.dataset.act;
    if (!["step", "status"].includes(act)) return;
    const card = e.target.closest(".admin-req");
    const r = requests.find((x) => x.id === card.dataset.id);
    try {
        if (act === "step") { const step = Number(e.target.value); await save(r, { step, status: r.status === "new" && step > 0 ? "active" : r.status }, "Progress updated."); }
        else await save(r, { status: e.target.value }, "Status updated.");
    } catch (err) { console.error(err); flash(card.querySelector(".flash"), "Could not save: " + (err.code ?? err.message), "error"); }
});

// Saves, redraws the list, and shows the confirmation on the redrawn card (the old
// card element is gone after the redraw).
async function save(r, patch, done = "Saved.") {
    await updateRequest(r.id, patch);
    const statusChanged = patch.status && patch.status !== r.status;
    Object.assign(r, patch);
    // Progress and messages change nothing else on the card: update in place, so a
    // person typing elsewhere on the page is not interrupted. Payments, prices and
    // status changes redraw (the card's contents or its place in the list change).
    if (!statusChanged && !patch.payments && !patch.quote) {
        const card = document.querySelector(`.admin-req[data-id="${CSS.escape(r.id)}"]`);
        if (card) { flash(card.querySelector(".flash"), done); return; }
    }
    renderRequests();
    renderOverview().catch(() => {});
    const card = document.querySelector(`.admin-req[data-id="${CSS.escape(r.id)}"]`);
    if (!card) return;
    if (patch.quote) card.querySelector("details").open = true;
    flash(card.querySelector(".flash"), done);
}

// ---------- reminders ----------
function renderReminders() {
    const f = $("rem-filter").value;
    const limit = f === "all" ? "9999-12-31" : dayMinus(-Number(f));
    const list = reminders.filter((r) => r.expiresOn <= limit);
    if (!list.length) { $("rem-list").innerHTML = `<p class="muted">Nothing due.</p>`; return; }
    $("rem-list").innerHTML = `<table class="admin-table"><tr><th>Customer</th><th>Document</th><th>Expires</th><th>Days left</th><th></th></tr>${list.map((r) => {
        const d = Math.round((Date.parse(r.expiresOn) - Date.parse(today())) / 86_400_000);
        const subject = encodeURIComponent(`Your ${r.docType} expires on ${r.expiresOn}`);
        const body = encodeURIComponent(`Hello,\n\nYour ${r.docType}${r.label ? ` (${r.label})` : ""} expires on ${r.expiresOn}. Reply to this email or reach us on the website and we will renew it for you before it runs out.\n\nThank you.`);
        return `<tr class="${d < 0 ? "expired" : d <= 30 ? "soon" : ""}"><td>${esc(r.email)}</td><td>${esc(r.docType)}${r.label ? ` (${esc(r.label)})` : ""}</td><td>${esc(r.expiresOn)}</td><td>${d < 0 ? `expired ${-d} d ago` : d}</td><td><a href="mailto:${esc(r.email)}?subject=${subject}&body=${body}">Email reminder</a></td></tr>`;
    }).join("")}</table>`;
}
$("rem-filter").addEventListener("change", renderReminders);

// ---------- price sheet ----------
const amountVal = (v) => (String(v).trim() === "" ? null : Number(String(v).replace(/[₦,\s]/g, "")));
const inp = (path, value, attrs = "") => `<input data-path="${path}" value="${esc(value ?? "")}" ${attrs}>`;
const amt = (path, value) => inp(path, value, `inputmode="numeric" class="amount" data-amount placeholder="empty = to be confirmed"`);

function lineRows(base, items) {
    return items.map((it, i) => `<tr>
        <td>${inp(`${base}.${i}.label`, it.label)}</td>
        <td><select data-path="${base}.${i}.type">${Object.entries(LINE_TYPES).map(([k, v]) => `<option value="${k}" ${it.type === k ? "selected" : ""}>${v}</option>`).join("")}</select></td>
        <td>${amt(`${base}.${i}.amount`, it.amount)}</td>
        <td><button type="button" class="link-btn danger" data-del="${base}.${i}">Remove</button></td></tr>`).join("");
}

function serviceEditor(s, si) {
    const p = `services.${si}`;
    let body = "";
    if (s.kind === "stages") {
        body = (s.stages ?? []).map((st, ti) => `<div class="stage-edit">
            <div class="admin-row"><label>Stage name ${inp(`${p}.stages.${ti}.name`, st.name)}</label><label>When to pay ${inp(`${p}.stages.${ti}.when`, st.when)}</label>${s.stages.length > 1 ? `<button type="button" class="link-btn danger" data-del="${p}.stages.${ti}">Remove stage</button>` : ""}</div>
            <table class="edit-table"><tr><th>What</th><th>Type</th><th>Amount ₦</th><th></th></tr>${lineRows(`${p}.stages.${ti}.items`, st.items ?? [])}</table>
            <button type="button" class="link-btn" data-add-line="${p}.stages.${ti}.items">+ Add a line</button></div>`).join("")
            + `<button type="button" class="link-btn" data-add-stage="${p}">+ Add a stage</button>`
            + `<h4>Optional extras the customer can tick</h4>`
            + (s.addons ?? []).map((a, ai) => `<div class="stage-edit"><div class="admin-row"><label>Extra ${inp(`${p}.addons.${ai}.label`, a.label)}</label><button type="button" class="link-btn danger" data-del="${p}.addons.${ai}">Remove extra</button></div>
                <table class="edit-table"><tr><th>What</th><th>Type</th><th>Amount ₦</th><th></th></tr>${lineRows(`${p}.addons.${ai}.items`, a.items ?? [])}</table>
                <button type="button" class="link-btn" data-add-line="${p}.addons.${ai}.items">+ Add a line</button></div>`).join("")
            + `<button type="button" class="link-btn" data-add-addon="${p}">+ Add an extra</button>`
            + `<div class="admin-row"><label>Limit: the most a customer may pay in total ₦ ${amt(`${p}.cap`, s.cap)}</label></div>`;
    } else if (s.kind === "matrix") {
        body = `<p class="small muted">Official fee for each vehicle type (rows) and paper (columns). Leave empty what you do not know yet.</p>
            <div class="matrix-wrap"><table class="edit-table matrix"><tr><th>Vehicle</th>${(s.columns ?? []).map((c, ci) => `<th>${inp(`${p}.columns.${ci}.label`, c.label)}<button type="button" class="link-btn danger" data-del-col="${si}|${ci}">×</button></th>`).join("")}</tr>
            ${(s.rows ?? []).map((r, ri) => `<tr><td>${inp(`${p}.rows.${ri}.label`, r.label)}<button type="button" class="link-btn danger" data-del-row="${si}|${ri}">×</button></td>${(s.columns ?? []).map((c) => `<td><input class="amount" inputmode="numeric" data-cell="${si}|${esc(r.id)}|${esc(c.id)}" value="${esc(s.cells?.[`${r.id}|${c.id}`] ?? "")}"></td>`).join("")}</tr>`).join("")}
            </table></div>
            <button type="button" class="link-btn" data-add-row="${si}">+ Add a vehicle type</button> <button type="button" class="link-btn" data-add-col="${si}">+ Add a paper</button>
            <div class="admin-row"><label>Our service fee ₦ ${amt(`${p}.serviceFee`, s.serviceFee)}</label></div>`;
    } else if (s.kind === "guide") {
        body = `<p class="small muted">A guide only: the website shows the steps and the link to the official source, with no price and no request form. The guide text is in js/guides.js.</p>`;
    } else {
        body = `<div class="admin-row"><label>Our service fee ₦ (empty = quote each customer) ${amt(`${p}.serviceFee`, s.serviceFee)}</label></div>`;
    }
    return `<details class="svc-edit" data-si="${si}">
        <summary><strong>${esc(s.title || "(new service)")}</strong> <span class="muted small">${esc(CATEGORIES[s.category] ?? "")}${s.active === false ? " · hidden" : ""}</span> <span class="svc-problems" data-problems="${si}"></span></summary>
        <div class="admin-row">
            <label>Name ${inp(`${p}.title`, s.title)}</label>
            <label>Section <select data-path="${p}.category">${Object.entries(CATEGORIES).map(([k, v]) => `<option value="${k}" ${s.category === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
            <label class="check"><input type="checkbox" data-path="${p}.active" ${s.active !== false ? "checked" : ""}> Show on the website</label>
        </div>
        <div class="form-group"><label>Short description</label><textarea data-path="${p}.summary" rows="2">${esc(s.summary ?? "")}</textarea></div>
        ${body}
        <div class="preview" data-preview="${si}"></div>
    </details>`;
}

function getPath(obj, path) { return path.split(".").reduce((o, k) => o?.[k], obj); }
function setPath(obj, path, val) { const ks = path.split("."); const last = ks.pop(); getPath(obj, ks.join("."))[last] = val; }

function refreshChecks() {
    const all = [];
    draft.services.forEach((s, si) => {
        const probs = check(s);
        all.push(...probs.map((p) => `${s.title}: ${p}`));
        const el = document.querySelector(`[data-problems="${si}"]`);
        if (el) el.textContent = probs.length ? `⚠ ${probs.length} to fix` : "";
        const pv = document.querySelector(`[data-preview="${si}"]`);
        if (pv) {
            if (s.kind === "stages") {
                const sets = [[], ...(s.addons ?? []).map((a) => [a.id])];
                pv.innerHTML = `<p class="small">Customer pays: ${sets.map((set) => { const q = quote(s, { addons: set }); return `${set.length ? "with " + esc(s.addons.find((a) => a.id === set[0])?.label ?? "") : "basic"} <strong>${q.complete ? esc(naira(q.total)) : "to be confirmed"}</strong>`; }).join(" · ")}</p>${probs.map((x) => `<p class="warn">${esc(x)}</p>`).join("")}`;
            } else pv.innerHTML = probs.map((x) => `<p class="warn">${esc(x)}</p>`).join("");
        }
    });
    $("price-problems").textContent = all.length ? `${all.length} problem${all.length > 1 ? "s" : ""} to fix before saving` : "";
    $("save-prices").disabled = all.length > 0;
    return all;
}

function renderPrices() {
    const open = new Set([...document.querySelectorAll(".svc-edit[open]")].map((d) => d.dataset.si));
    $("price-editor").innerHTML = draft.services.map(serviceEditor).join("");
    open.forEach((si) => { const d = document.querySelector(`.svc-edit[data-si="${si}"]`); if (d) d.open = true; });
    refreshChecks();
}

const newId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
$("price-editor").addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.cell) {
        const [si, row, col] = t.dataset.cell.split("|");
        const s = draft.services[Number(si)];
        s.cells = s.cells ?? {};
        const v = amountVal(t.value);
        if (v === null) delete s.cells[`${row}|${col}`]; else s.cells[`${row}|${col}`] = v;
    } else if (t.dataset.path) {
        const v = t.type === "checkbox" ? t.checked : t.dataset.amount !== undefined ? amountVal(t.value) : t.value;
        setPath(draft, t.dataset.path, v);
    } else return;
    refreshChecks();
});
$("price-editor").addEventListener("change", (e) => { if (e.target.tagName === "SELECT" || e.target.type === "checkbox") { e.target.dispatchEvent(new Event("input", { bubbles: true })); } });
$("price-editor").addEventListener("click", (e) => {
    const d = e.target.dataset;
    if (d.addLine) getPath(draft, d.addLine).push({ label: "", amount: null, type: "official" });
    else if (d.addStage) getPath(draft, d.addStage).stages.push({ name: "New stage", when: "", items: [{ label: "Our service fee", amount: null, type: "service" }] });
    else if (d.addAddon) { const s = getPath(draft, d.addAddon); s.addons = s.addons ?? []; s.addons.push({ id: newId("extra"), label: "New extra", items: [{ label: "", amount: null, type: "official" }] }); }
    else if (d.del) { const ks = d.del.split("."); const i = Number(ks.pop()); getPath(draft, ks.join(".")).splice(i, 1); }
    else if (d.addRow) { const s = draft.services[Number(d.addRow)]; s.rows.push({ id: newId("vehicle"), label: "New vehicle type" }); }
    else if (d.addCol) { const s = draft.services[Number(d.addCol)]; s.columns.push({ id: newId("paper"), label: "New paper" }); }
    else if (d.delRow || d.delCol) {
        const [si, i] = (d.delRow || d.delCol).split("|").map(Number);
        const s = draft.services[si];
        const list = d.delRow ? s.rows : s.columns;
        const [gone] = list.splice(i, 1);
        for (const k of Object.keys(s.cells ?? {})) { const [r, c] = k.split("|"); if ((d.delRow ? r : c) === gone.id) delete s.cells[k]; }
    } else return;
    renderPrices();
});
$("add-service").addEventListener("click", () => {
    draft.services.push({ id: newId("service"), category: "papers", order: draft.services.length + 1, active: false, kind: "quote", title: "", summary: "", serviceFee: null });
    renderPrices();
    const last = document.querySelector(`.svc-edit[data-si="${draft.services.length - 1}"]`);
    if (last) { last.open = true; last.scrollIntoView({ behavior: "smooth" }); }
});
$("save-prices").addEventListener("click", async () => {
    if (refreshChecks().length) return;
    const btn = $("save-prices");
    btn.disabled = true; btn.textContent = "Saving…";
    try {
        draft.checkedOn = today();
        await savePrices(draft, user.uid);
        prices = JSON.parse(JSON.stringify(draft));
        flash($("price-flash"), "Prices saved. The website shows them now.");
    } catch (err) { console.error(err); flash($("price-flash"), "Could not save: " + (err.code ?? err.message), "error"); }
    finally { btn.textContent = "Save prices"; refreshChecks(); }
});

// ---------- start ----------
async function loadAll() {
    [prices, requests, reminders] = await Promise.all([loadPrices(), allRequests(), allReminders()]);
    if (!draft) draft = JSON.parse(JSON.stringify(prices));
    renderRequests();
    renderReminders();
    renderPrices();
    await renderOverview();
}

watchUser(async (u, admin) => {
    user = u;
    if (!u) { $("locked-msg").innerHTML = `Log in with the owner's account to use this page. <a href="login.html?next=admin.html">Log in</a>`; return; }
    if (!admin) { $("locked-msg").textContent = "This account is not an admin. If this is the owner's account, follow the setup steps in SETUP.md to add it."; return; }
    $("locked").hidden = true;
    $("admin").hidden = false;
    try { await loadAll(); } catch (err) { console.error(err); $("stats").innerHTML = `<p class="warn">Could not load the data: ${esc(err.code ?? err.message)}</p>`; }
});
