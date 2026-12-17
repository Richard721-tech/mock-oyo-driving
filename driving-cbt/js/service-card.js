// The service box shown on the home page and the services page: icon, name, a line
// about it, the price and an arrow. The whole box opens that service. No Firebase here,
// so the pages can also be written out with these boxes already in them.
import { quote, naira } from "./pricing.js";
import { esc } from "./esc.js";
import { icon, serviceIcon } from "./icons.js";

/** The short price line for a service. */
export function fromPrice(s) {
    if (s.kind === "guide") return "Free guide";
    if (s.kind === "quote") return s.serviceFee != null && s.serviceFee !== "" ? `Our fee from ${naira(s.serviceFee)}` : "Price on request";
    if (s.kind === "matrix") return "Price depends on your vehicle";
    const q = quote(s, { addons: [] });
    return q.complete ? `${naira(q.total)}${q.stageTotals.length > 1 ? ` in ${q.stageTotals.length} stages` : ""}` : "Price on request";
}

/** Active services in the owner's order. */
export const activeServices = (prices) =>
    prices.services.filter((s) => s.active !== false).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

/** One service box. With priced = false the price shows as a placeholder (still loading). */
export function serviceCard(s, priced = true) {
    return `<a class="service-card" href="services.html#${esc(s.id)}" data-service="${esc(s.id)}">
        ${serviceIcon(s)}
        <h3>${esc(s.title)}</h3>
        <p>${esc(s.summary ?? "")}</p>
        <div class="svc-foot">
            ${priced ? `<p class="price-from">${esc(fromPrice(s))}</p>` : `<span class="price-loading" aria-label="Loading the price"></span>`}
            <span class="svc-go">${icon("arrow", "")}</span>
        </div>
    </a>`;
}
