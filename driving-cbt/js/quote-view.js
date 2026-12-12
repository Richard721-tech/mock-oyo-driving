// The price breakdown table (stages, line types, totals), shared by the services,
// account and admin pages.
import { naira, LINE_TYPES } from "./pricing.js";
import { esc } from "./ui.js";

export function quoteHtml(q) {
    const stages = q.stages.map((st, i) => `
        <div class="stage-block">
            <div class="stage-head"><strong>${esc(st.name)}</strong>${st.when ? `<span class="muted small">${esc(st.when)}</span>` : ""}</div>
            <table class="quote-table">${st.lines.map((l) => `
                <tr><td>${esc(l.label)} <span class="tag ${esc(l.type)}">${esc(LINE_TYPES[l.type] ?? l.type)}</span></td><td class="amt">${esc(naira(l.amount))}</td></tr>`).join("")}
                <tr class="sum"><td>${q.stages.length > 1 ? "Pay at this stage" : "Total"}</td><td class="amt">${q.stageTotals[i].complete ? esc(naira(q.stageTotals[i].total)) : "to be confirmed"}</td></tr>
            </table>
        </div>`).join("");
    const sum = q.complete
        ? `<p class="grand">Total: <strong>${esc(naira(q.total))}</strong> <span class="muted small">(official and partner fees ${esc(naira(q.official + q.third))}, our service fee ${esc(naira(q.service))})</span></p>`
        : `<p class="grand">Some amounts are not fixed yet. Send your request and we will confirm the exact price before you pay.</p>`;
    return stages + sum;
}
