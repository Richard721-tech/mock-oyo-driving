// The official-source guides (passport, Oyo tax clearance): no price, no request, only
// the steps and official gov.ng links. No emulator needed.
// Run: node tests/guides.test.mjs
import { guideHtml, officialUrl } from "../driving-cbt/js/guide-view.js";
import { GUIDES } from "../driving-cbt/js/guides.js";
import { DEFAULT_PRICES } from "../driving-cbt/js/default-prices.js";
import { fromPrice } from "../driving-cbt/js/service-card.js";

let bad = 0;
const eq = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) bad++;
    console.log(`${ok ? "pass" : "FAIL"}  ${name}${ok ? "" : `\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`}`);
};

// ---- guides: no price, no request, only the official source ------------------------------
const guideServices = DEFAULT_PRICES.services.filter((s) => s.kind === "guide");
eq("the passport and the Oyo tax clearance are guides", guideServices.map((s) => s.id).sort(), ["passport", "tax-clearance"]);
eq("a guide's box says Free guide, not a price", guideServices.map(fromPrice), guideServices.map(() => "Free guide"));
eq("guides carry no fee and no progress steps", guideServices.map((s) => [s.serviceFee ?? null, s.steps ?? null]), guideServices.map(() => [null, null]));
for (const s of guideServices) {
    const g = GUIDES[s.id];
    eq(`${s.id}: has a guide with steps, a source and a check date`, !!g && g.steps?.length >= 3 && !!g.source && /^\d{1,2} [A-Z][a-z]+ 20\d\d$/.test(g.checkedOn ?? ""), true);
    eq(`${s.id}: every link is an official https gov.ng address`, (g?.links ?? []).length > 0 && g.links.every((l) => officialUrl(l.url)), true);
    const html = guideHtml(g ?? {});
    eq(`${s.id}: the guide says we do not handle it and links the official site`, html.includes("We do not handle this service") && html.includes(`href="${g?.links?.[0]?.url}"`), true);
    eq(`${s.id}: no naira amount anywhere in the guide`, /₦|naira|\bN\d/i.test(JSON.stringify(g)), false);
}
eq("official means https and a gov.ng address", ["https://immigration.gov.ng/", "https://passport.immigration.gov.ng/x", "http://immigration.gov.ng/", "https://immigration.gov.ng.evil.com/", "https://evilgov.ng/", "https://gov.ng.example/", "not a url"].map(officialUrl),
    [true, true, false, false, false, false, false]);
const sneaky = guideHtml({ source: "<b>x</b>", steps: ["<img src=x onerror=alert(1)>"], links: [{ label: "Go", url: "https://immigration.gov.ng/" }, { label: "bad", url: "https://evil.example/" }], checkedOn: "1 January 2027" });
eq("guide text is shown as text, never as page code", sneaky.includes("<img") || sneaky.includes("<b>x"), false);
eq("a link that is not official is left out", sneaky.includes("evil.example"), false);

console.log(bad ? `${bad} FAILED` : "all guide cases pass");
process.exit(bad ? 1 : 0);
