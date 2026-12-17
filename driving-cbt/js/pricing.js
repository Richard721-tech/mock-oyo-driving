// Prices and quotes. Pure functions only (no page, no database), so the same code
// runs in the browser and in the tests.
//
// A service in the price table has one of four kinds:
//   "stages"  a fixed price paid in one or more stages (driver's licence, renewal)
//   "matrix"  a price that depends on a row (vehicle type and engine) and the
//             papers ticked (vehicle licence, road worthiness, insurance...)
//   "quote"   no fixed price yet: the customer asks, the owner quotes
//   "guide"   not a service we do: no price and no request, only the steps and the
//             official source to do it yourself (js/guides.js)
// Every amount line has a type:
//   "official" a government fee, "third" a fee paid to someone else (the driving
//   school), "service" the business's own fee.
// An amount of null means "not filled in yet": the quote shows it as
// "to be confirmed" and the owner confirms the price before anyone pays.

export const LINE_TYPES = {
    official: "Official fee",
    third: "Paid to partner",
    service: "Our service fee",
};

export function naira(n) {
    if (n === null || n === undefined || Number.isNaN(Number(n))) return "to be confirmed";
    return "₦" + Math.round(Number(n)).toLocaleString("en-NG");
}

const num = (v) => (v === null || v === undefined || v === "" ? null : Number(v));

/** Totals of a list of stages: per stage and overall, split by line type. */
export function totals(stages) {
    const out = { official: 0, third: 0, service: 0, total: 0, unknown: [], stageTotals: [] };
    for (const st of stages) {
        let stageTotal = 0;
        const stageUnknown = [];
        for (const line of st.lines) {
            const a = num(line.amount);
            if (a === null) { stageUnknown.push(line.label); out.unknown.push(line.label); continue; }
            out[line.type] = (out[line.type] ?? 0) + a;
            stageTotal += a;
        }
        out.stageTotals.push({ name: st.name, total: stageTotal, complete: stageUnknown.length === 0 });
    }
    out.total = out.official + out.third + out.service;
    out.complete = out.unknown.length === 0;
    return out;
}

/**
 * The quote for one service and the customer's choices.
 * choices: { addons: [addonId...], row: rowId, columns: [columnId...] }
 * Returns { stages: [{ name, when, lines: [{label, amount, type}] }], ...totals, cap, overCap }.
 */
export function quote(service, choices = {}) {
    const picked = new Set(choices.addons ?? []);
    let stages = [];
    if (service.kind === "stages") {
        stages = (service.stages ?? []).map((st) => ({ name: st.name, when: st.when ?? "", lines: (st.items ?? []).map((i) => ({ label: i.label, amount: num(i.amount), type: i.type })) }));
        const extra = (service.addons ?? []).filter((a) => picked.has(a.id)).flatMap((a) => (a.items ?? []).map((i) => ({ label: i.label, amount: num(i.amount), type: i.type })));
        if (extra.length && stages.length) stages[stages.length - 1].lines.push(...extra);
    } else if (service.kind === "matrix") {
        const row = (service.rows ?? []).find((r) => r.id === choices.row);
        const cols = (service.columns ?? []).filter((c) => (choices.columns ?? []).includes(c.id));
        const lines = cols.map((c) => ({ label: c.label, amount: row ? num(service.cells?.[`${row.id}|${c.id}`]) : null, type: "official" }));
        lines.push({ label: "Our service fee", amount: num(service.serviceFee), type: "service" });
        stages = [{ name: row ? row.label : "Vehicle papers", when: "", lines }];
    } else {
        stages = [{ name: service.title, when: "", lines: [
            { label: "Official and partner fees", amount: null, type: "official" },
            { label: "Our service fee", amount: num(service.serviceFee), type: "service" },
        ] }];
    }
    const t = totals(stages);
    const cap = num(service.cap);
    return { stages, ...t, cap, overCap: cap !== null && t.total > cap };
}

/** Every combination of add-ons, so a price limit is checked against the dearest one. */
function addonSets(service) {
    const ids = (service.addons ?? []).map((a) => a.id);
    const sets = [[]];
    for (const id of ids) for (const s of [...sets]) sets.push([...s, id]);
    return sets;
}

/** Problems with one service's prices, in plain words (empty when it is fine). */
export function check(service) {
    const problems = [];
    if (!service.title || !String(service.title).trim()) problems.push("The service needs a name.");
    const amounts = [];
    for (const st of service.stages ?? []) for (const i of st.items ?? []) amounts.push([i.label, i.amount]);
    for (const a of service.addons ?? []) for (const i of a.items ?? []) amounts.push([i.label, i.amount]);
    for (const [k, v] of Object.entries(service.cells ?? {})) amounts.push([k, v]);
    amounts.push(["service fee", service.serviceFee]);
    for (const [label, v] of amounts) {
        const a = num(v);
        if (a !== null && (!Number.isFinite(a) || a < 0)) problems.push(`"${label}" must be a number of naira, 0 or more.`);
    }
    if (service.kind === "stages") {
        for (const set of addonSets(service)) {
            const q = quote(service, { addons: set });
            if (q.overCap) {
                const names = set.map((id) => service.addons.find((a) => a.id === id)?.label).filter(Boolean);
                problems.push(`The total ${names.length ? "with " + names.join(" and ") + " " : ""}is ${naira(q.total)}, above your limit of ${naira(q.cap)}. Lower the service fee.`);
            }
        }
    }
    return problems;
}

/** Progress steps shown to the customer, by kind of service. */
export function defaultSteps(service) {
    if (service.steps?.length) return service.steps;
    if (service.kind === "matrix") return ["Request received", "Price confirmed", "Payment received", "Papers being processed", "Papers ready"];
    if (service.kind === "quote") return ["Request received", "Price confirmed", "Payment received", "In progress", "Completed"];
    return ["Request received", "Payment received", "In progress", "Completed"];
}
