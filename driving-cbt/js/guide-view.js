// A "guide" service: we do not do it and show no price. The page explains the steps
// and sends the person to the official, verified source. The guide text itself is in
// js/guides.js. No Firebase here, so the tests run it directly.
import { esc } from "./esc.js";
import { icon } from "./icons.js";

/** Only official government addresses are linked from a guide. */
export const officialUrl = (u) => {
    try {
        const url = new URL(u);
        return url.protocol === "https:" && /(^|\.)gov\.ng$/.test(url.hostname);
    } catch { return false; }
};

const list = (tag, items, cls) => (items?.length ? `<${tag} class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</${tag}>` : "");

/** The guide shown in place of the price and the request form. */
export function guideHtml(g) {
    const links = (g.links ?? []).filter((l) => officialUrl(l.url));
    const main = links[0];
    return `<div class="guide" data-guide>
        <p class="guide-note">${icon("shield")}<span>We do not handle this service or charge for it. We refer you to the official, verified source: <strong>${esc(g.source)}</strong>. This guide is based on it.</span></p>
        <h3>How to get it done yourself</h3>
        ${list("ol", g.steps, "guide-steps")}
        ${g.documents?.length ? `<h3>What you will need</h3>${list("ul", g.documents, "guide-list")}` : ""}
        ${g.notes?.length ? `<h3>Good to know</h3>${list("ul", g.notes, "guide-list")}` : ""}
        ${g.warnings?.length ? `<div class="guide-warn"><strong>Stay safe</strong>${list("ul", g.warnings, "guide-list")}</div>` : ""}
        ${main ? `<a class="primary-btn as-link guide-go" href="${esc(main.url)}" target="_blank" rel="noopener noreferrer" data-official>${esc(main.label)} ${icon("arrow")}</a>` : ""}
        ${links.length > 1 ? `<p class="guide-more">Also official: ${links.slice(1).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" data-official>${esc(l.label)}</a>`).join(" · ")}</p>` : ""}
        <p class="muted small">Checked against the official site on ${esc(g.checkedOn)}. Fees and steps can change; the official site is always right.</p>
    </div>`;
}
