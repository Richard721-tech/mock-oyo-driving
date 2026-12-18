// Prices: every total the owner gave, the price limit, blanks, and bad input.
// Run: node tests/pricing.test.mjs
import { quote, check, totals, naira } from "../driving-cbt/js/pricing.js";
import { DEFAULT_PRICES } from "../driving-cbt/js/default-prices.js";

const S = Object.fromEntries(DEFAULT_PRICES.services.map((s) => [s.id, s]));
const clone = (x) => JSON.parse(JSON.stringify(x));
let bad = 0;
const eq = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) bad++;
    console.log(`${ok ? "pass" : "FAIL"}  ${name.padEnd(62)} got ${JSON.stringify(got)}${ok ? "" : "  want " + JSON.stringify(want)}`);
};

// The owner's own figures.
eq("fresh 5-year licence totals ₦50,000", quote(S["fresh-licence-5yr"]).total, 50000);
eq("fresh 5-year: stage 1 ₦15,000, stage 2 ₦35,000", quote(S["fresh-licence-5yr"]).stages.map((s) => s.lines.reduce((n, l) => n + l.amount, 0)), [15000, 35000]);
eq("fresh 5-year: official + school ₦39,300, service ₦10,700", (() => { const q = quote(S["fresh-licence-5yr"]); return [q.official + q.third, q.service]; })(), [39300, 10700]);
eq("fresh 3-year: licence fee ₦17,000 instead of ₦22,500", quote(S["fresh-licence-3yr"]).total, 50000 - 22500 + 17000);
eq("3-year renewal without capture", quote(S["renew-licence-3yr"]).total, 22000);
eq("3-year renewal with capture stays at the ₦25,000 limit", quote(S["renew-licence-3yr"], { addons: ["capture"] }).total, 25000);
eq("capture adds ₦1,000 official and ₦2,000 service", (() => { const a = quote(S["renew-licence-3yr"]), b = quote(S["renew-licence-3yr"], { addons: ["capture"] }); return [b.official - a.official, b.service - a.service]; })(), [1000, 2000]);
eq("5-year renewal: ₦22,500 licence", quote(S["renew-licence-5yr"]).official, 22500);
eq("add-ons land on the last stage", quote(S["renew-licence-3yr"], { addons: ["capture"] }).stages.at(-1).lines.map((l) => l.label).slice(-2), ["Capture fee", "Capture handling"]);
eq("an unknown add-on id changes nothing", quote(S["renew-licence-3yr"], { addons: ["nope"] }).total, 22000);
eq("default price table has no problems", DEFAULT_PRICES.services.flatMap(check), []);

// The ₦25,000 limit on the 3-year renewal.
const dear = clone(S["renew-licence-3yr"]);
dear.stages[0].items[1].amount = 7000;
eq("service fee ₦7,000 + capture goes over ₦25,000: refused", check(dear).length, 1);
eq("...and the message names the add-on and the limit", /with Fresh capture .* is ₦27,000, above your limit of ₦25,000/.test(check(dear)[0] ?? ""), true);
eq("...the quote itself is flagged over the limit", quote(dear, { addons: ["capture"] }).overCap, true);
dear.cap = null;
eq("removing the limit allows it", check(dear), []);
const exact = clone(S["renew-licence-3yr"]); exact.stages[0].items[1].amount = 5000;
eq("exactly at the limit is allowed", check(exact), []);

// Blanks and bad input.
eq("vehicle papers with nothing filled in: total unknown", (() => { const q = quote(S["vehicle-papers"], { row: "private-small", columns: ["vehicle-licence", "insurance"] }); return [q.complete, q.unknown.length]; })(), [false, 3]);
const v = clone(S["vehicle-papers"]); v.cells["private-small|vehicle-licence"] = 3000; v.cells["private-small|insurance"] = 5000; v.serviceFee = 2000;
eq("vehicle papers filled in: only the ticked papers count", quote(v, { row: "private-small", columns: ["vehicle-licence", "insurance"] }).total, 10000);
eq("vehicle papers: another engine size is still unknown", quote(v, { row: "private-mid", columns: ["vehicle-licence"] }).complete, false);
// One payment covers road worthiness and proof of ownership, so they are one paper with one price.
eq("vehicle papers: road worthiness and proof of ownership are one paper", S["vehicle-papers"].columns.filter((c) => /road worthiness|ownership/i.test(c.label)).map((c) => c.id), ["roadworthiness"]);
eq("...whose name says it includes proof of ownership", /road worthiness/i.test(S["vehicle-papers"].columns.find((c) => c.id === "roadworthiness").label) && /proof of ownership/i.test(S["vehicle-papers"].columns.find((c) => c.id === "roadworthiness").label), true);
v.cells["private-small|roadworthiness"] = 4000;
eq("...and is charged once: ₦3,000 + ₦4,000 + ₦5,000 + ₦2,000 fee", quote(v, { row: "private-small", columns: ["vehicle-licence", "roadworthiness", "insurance"] }).total, 14000);
eq("quote-only service is never complete", quote(S["nin-print"]).complete, false);
const neg = clone(S["renew-licence-5yr"]); neg.stages[0].items[0].amount = -5;
eq("a negative amount is refused", check(neg).length, 1);
const txt = clone(S["renew-licence-5yr"]); txt.stages[0].items[0].amount = "abc";
eq("text in an amount is refused", check(txt).length, 1);
const empty = clone(S["renew-licence-5yr"]); empty.stages[0].items[0].amount = "";
eq("an emptied amount becomes 'to be confirmed'", quote(empty).complete, false);
const noname = clone(S["nin-print"]); noname.title = "  ";
eq("a service with no name is refused", check(noname), ["The service needs a name."]);
eq("naira formatting", [naira(50000), naira(null), naira(0)], ["₦50,000", "to be confirmed", "₦0"]);
eq("totals of no stages", totals([]).total, 0);

console.log(bad ? `${bad} FAILED` : "all price cases pass");
process.exit(bad ? 1 : 0);
