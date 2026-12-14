// Sample data for trying the site on this computer (local emulators only, never the
// real project). Run while `npm run emulators` is running:  node tests/seed-demo.mjs
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, Timestamp } from "firebase/firestore";
import { DEFAULT_PRICES } from "../driving-cbt/js/default-prices.js";
import { quote, defaultSteps } from "../driving-cbt/js/pricing.js";

const P = "demo-oyo", AUTH = "http://127.0.0.1:9099";
async function makeUser(email, password, name) {
    const r = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password, displayName: name, returnSecureToken: true }) })).json();
    if (!r.localId) throw new Error(`could not create ${email}: ${JSON.stringify(r)}`);
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts:update`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: r.localId, emailVerified: true, displayName: name }) });
    return r.localId;
}

await fetch(`${AUTH}/emulator/v1/projects/${P}/accounts`, { method: "DELETE" });
const env = await initializeTestEnvironment({ projectId: P, firestore: { host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();

const owner = await makeUser("owner@test.local", "owner123", "Richy Owner");
const ada = await makeUser("ada@test.local", "ada12345", "Ada Bello");
const bayo = await makeUser("bayo@test.local", "bayo12345", "Bayo Adeyemi");

const day = (n) => new Date(Date.now() - n * 86400000);
const lagos = (d) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
const S = Object.fromEntries(DEFAULT_PRICES.services.map((s) => [s.id, s]));
const snap = (q) => JSON.parse(JSON.stringify(q));

await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "admins", owner), { note: "owner" });
    for (const [uid, name, email, phone, ago] of [[owner, "Richy Owner", "owner@test.local", "", 30], [ada, "Ada Bello", "ada@test.local", "08031234567", 3], [bayo, "Bayo Adeyemi", "bayo@test.local", "08129876543", 12]])
        await setDoc(doc(db, "users", uid), { name, email, phone, createdAt: Timestamp.fromDate(day(ago)), lastSeen: Timestamp.fromDate(day(0)) });

    const renew = S["renew-licence-3yr"], fresh = S["fresh-licence-5yr"];
    await setDoc(doc(db, "requests", "demo-ada"), {
        uid: ada, email: "ada@test.local", name: "Ada Bello", phone: "08031234567", note: "My licence expired last month. I live in Ogbomoso.",
        serviceId: renew.id, serviceTitle: renew.title, kind: renew.kind, choices: { addons: ["capture"] },
        quote: snap(quote(renew, { addons: ["capture"] })), steps: defaultSteps(renew),
        status: "new", step: 0, payments: [], adminNote: "", createdAt: Timestamp.fromDate(day(0.1)), updatedAt: Timestamp.fromDate(day(0.1)),
    });
    await setDoc(doc(db, "requests", "demo-bayo"), {
        uid: bayo, email: "bayo@test.local", name: "Bayo Adeyemi", phone: "08129876543", note: "",
        serviceId: fresh.id, serviceTitle: fresh.title, kind: fresh.kind, choices: { addons: [] },
        quote: snap(quote(fresh, {})), steps: defaultSteps(fresh),
        status: "active", step: 2, customerMessage: "You are enrolled at the driving school. Classes start Monday.",
        payments: [{ stage: 0, label: "Stage 1: Enrolment", amount: 15000, service: 4000, method: "Bank transfer", at: day(5).toISOString(), by: owner }],
        adminNote: "School: Ace Driving, Bodija.", createdAt: Timestamp.fromDate(day(6)), updatedAt: Timestamp.fromDate(day(5)),
    });
    await setDoc(doc(db, "reminders", "demo-1"), { uid: ada, email: "ada@test.local", docType: "Vehicle licence", label: "My Corolla", expiresOn: lagos(day(-20)), createdAt: Timestamp.fromDate(day(1)) });
    await setDoc(doc(db, "reminders", "demo-2"), { uid: bayo, email: "bayo@test.local", docType: "Third-party insurance", label: "", expiresOn: lagos(day(3)), createdAt: Timestamp.fromDate(day(10)) });
    await setDoc(doc(db, "reminders", "demo-3"), { uid: bayo, email: "bayo@test.local", docType: "Driver's licence", label: "", expiresOn: lagos(day(-120)), createdAt: Timestamp.fromDate(day(10)) });

    // Two weeks of made-up visits so the chart has something to show.
    for (let i = 13; i >= 1; i--) {
        const d = lagos(day(i)), people = 3 + ((i * 7) % 9);
        await setDoc(doc(db, "visits", `${d}__site`), { day: d, page: "site", views: people * 3, visitors: people });
        await setDoc(doc(db, "visits", `${d}__home`), { day: d, page: "home", views: people * 2, visitors: people });
        await setDoc(doc(db, "visits", `${d}__road-signs`), { day: d, page: "road-signs", views: Math.ceil(people / 2), visitors: Math.ceil(people / 3) });
        await setDoc(doc(db, "visits", `${d}__services`), { day: d, page: "services", views: Math.ceil(people / 2), visitors: Math.ceil(people / 2) });
    }
});
await env.cleanup();
console.log("sample data ready:\n  owner (admin)  owner@test.local / owner123\n  customer       ada@test.local / ada12345\n  customer       bayo@test.local / bayo12345");
