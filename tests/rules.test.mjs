// Database rules, run against the real Firestore emulator.
// Run: npm run test:rules   (starts the emulator, runs this, stops it)
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where, serverTimestamp, increment, Timestamp } from "firebase/firestore";
import { createHash } from "node:crypto";

// The emulator started by `firebase emulators:exec` (its address is passed in), else the usual one.
const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");

const env = await initializeTestEnvironment({
    projectId: "demo-oyo",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: fsHost, port: Number(fsPort) },
});
await env.clearFirestore();

// People: the owner (admin), two verified customers, one unverified, and a stranger.
const admin = env.authenticatedContext("owner", { email: "owner@example.com", email_verified: true }).firestore();
const ada = env.authenticatedContext("ada", { email: "ada@example.com", email_verified: true }).firestore();
const bayo = env.authenticatedContext("bayo", { email: "bayo@example.com", email_verified: true }).firestore();
const unverified = env.authenticatedContext("new", { email: "new@example.com", email_verified: false }).firestore();
const stranger = env.unauthenticatedContext().firestore();
await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), "admins", "owner"), { note: "set in the console" });
    await setDoc(doc(c.firestore(), "config", "prices"), { services: [] });
});

let bad = 0;
const t = async (name, p) => {
    try { await p; console.log(`pass  ${name}`); }
    catch (e) { bad++; console.log(`FAIL  ${name}\n      ${String(e.message ?? e).split("\n")[0]}`); }
};
const request = (uid, over = {}) => ({
    uid, email: `${uid}@example.com`, name: "Ada Bello", phone: "08031234567", note: "",
    serviceId: "renew-licence-3yr", serviceTitle: "Renewal", kind: "stages", choices: {},
    quote: { total: 22000 }, steps: ["Request received", "Payment received"],
    status: "new", step: 0, payments: [], adminNote: "",
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over,
});

// Prices
await t("anyone reads the prices", assertSucceeds(getDoc(doc(stranger, "config", "prices"))));
await t("a customer cannot change prices", assertFails(setDoc(doc(ada, "config", "prices"), { services: [] })));
await t("a stranger cannot change prices", assertFails(setDoc(doc(stranger, "config", "prices"), { services: [] })));
await t("the admin changes prices", assertSucceeds(setDoc(doc(admin, "config", "prices"), { services: [{ id: "x" }] })));

// Admin list
await t("nobody can make themself admin", assertFails(setDoc(doc(ada, "admins", "ada"), {})));
await t("the admin cannot add admins from the site either", assertFails(setDoc(doc(admin, "admins", "ada"), {})));
await t("a customer can check they are not admin", assertSucceeds(getDoc(doc(ada, "admins", "ada"))));
await t("a customer cannot read the admin's entry", assertFails(getDoc(doc(ada, "admins", "owner"))));

// Profiles
const profile = { name: "Ada", email: "ada@example.com", phone: "", lastSeen: serverTimestamp(), createdAt: serverTimestamp() };
await t("a customer creates their own profile", assertSucceeds(setDoc(doc(ada, "users", "ada"), profile)));
await t("a customer cannot write someone else's profile", assertFails(setDoc(doc(ada, "users", "bayo"), profile)));
await t("a customer cannot read someone else's profile", assertFails(getDoc(doc(bayo, "users", "ada"))));
await t("the admin reads profiles", assertSucceeds(getDoc(doc(admin, "users", "ada"))));
await t("a profile cannot carry extra fields (role)", assertFails(updateDoc(doc(ada, "users", "ada"), { role: "admin" })));
await t("a customer updates their phone", assertSucceeds(updateDoc(doc(ada, "users", "ada"), { phone: "08030000000" })));

// Requests
let adaReq;
await t("a verified customer sends a request", (async () => { adaReq = await assertSucceeds(addDoc(collection(ada, "requests"), request("ada"))); })());
await t("an unverified account cannot send a request", assertFails(addDoc(collection(unverified, "requests"), request("new"))));
await t("a stranger cannot send a request", assertFails(addDoc(collection(stranger, "requests"), request("ada"))));
await t("a request cannot be filed for someone else", assertFails(addDoc(collection(ada, "requests"), request("bayo"))));
await t("a request cannot arrive already paid", assertFails(addDoc(collection(ada, "requests"), request("ada", { payments: [{ amount: 22000 }] }))));
await t("a request cannot arrive already completed", assertFails(addDoc(collection(ada, "requests"), request("ada", { status: "completed" }))));
await t("a request cannot skip ahead in progress", assertFails(addDoc(collection(ada, "requests"), request("ada", { step: 3 }))));
await t("a request needs a phone number", assertFails(addDoc(collection(ada, "requests"), request("ada", { phone: "" }))));
await t("a request cannot carry unknown fields", assertFails(addDoc(collection(ada, "requests"), request("ada", { discount: 100 }))));
await t("a request cannot fake its date", assertFails(addDoc(collection(ada, "requests"), request("ada", { createdAt: new Date(2020, 0, 1) }))));
await t("the customer reads their request", assertSucceeds(getDoc(adaReq)));
await t("another customer cannot read it", assertFails(getDoc(doc(bayo, "requests", adaReq.id))));
await t("a stranger cannot read it", assertFails(getDoc(doc(stranger, "requests", adaReq.id))));
await t("a customer lists only their own requests", assertSucceeds(getDocs(query(collection(ada, "requests"), where("uid", "==", "ada")))));
await t("a customer cannot list everyone's requests", assertFails(getDocs(collection(ada, "requests"))));
await t("the admin lists all requests", assertSucceeds(getDocs(collection(admin, "requests"))));
await t("a customer cannot mark their own request paid", assertFails(updateDoc(doc(ada, "requests", adaReq.id), { payments: [{ amount: 1 }] })));
await t("a customer cannot move their own progress", assertFails(updateDoc(doc(ada, "requests", adaReq.id), { step: 2 })));
await t("a customer cannot lower their quote", assertFails(updateDoc(doc(ada, "requests", adaReq.id), { quote: { total: 1 } })));
await t("another customer cannot cancel it", assertFails(updateDoc(doc(bayo, "requests", adaReq.id), { status: "cancelled", updatedAt: serverTimestamp() })));
await t("the admin records a payment and moves progress", assertSucceeds(updateDoc(doc(admin, "requests", adaReq.id), { step: 1, status: "active", payments: [{ amount: 22000, service: 5000 }] })));
await t("once it is active, the customer cannot cancel it", assertFails(updateDoc(doc(ada, "requests", adaReq.id), { status: "cancelled", updatedAt: serverTimestamp() })));
let adaReq2;
await t("a second request", (async () => { adaReq2 = await assertSucceeds(addDoc(collection(ada, "requests"), request("ada"))); })());
await t("the customer cancels a request that is still new", assertSucceeds(updateDoc(doc(ada, "requests", adaReq2.id), { status: "cancelled", updatedAt: serverTimestamp() })));
await t("cancelling cannot also change the quote", assertFails(updateDoc(doc(ada, "requests", adaReq2.id), { status: "cancelled", quote: {} })));
await t("a customer cannot delete a request", assertFails(deleteDoc(doc(ada, "requests", adaReq.id))));

// Reminders
const reminder = (uid, over = {}) => ({ uid, email: `${uid}@example.com`, docType: "Driver's licence", label: "", expiresOn: "2027-03-01", createdAt: serverTimestamp(), ...over });
let rem;
await t("a customer saves a reminder", (async () => { rem = await assertSucceeds(addDoc(collection(ada, "reminders"), reminder("ada"))); })());
await t("a reminder for someone else is refused", assertFails(addDoc(collection(ada, "reminders"), reminder("bayo"))));
await t("a reminder needs a real date", assertFails(addDoc(collection(ada, "reminders"), reminder("ada", { expiresOn: "next year" }))));
await t("a reminder cannot carry a NIN or other extra data", assertFails(addDoc(collection(ada, "reminders"), reminder("ada", { nin: "12345678901" }))));
await t("another customer cannot read it", assertFails(getDoc(doc(bayo, "reminders", rem.id))));
await t("the admin reads reminders", assertSucceeds(getDocs(collection(admin, "reminders"))));
await t("another customer cannot delete it", assertFails(deleteDoc(doc(bayo, "reminders", rem.id))));
await t("the customer deletes their reminder", assertSucceeds(deleteDoc(doc(ada, "reminders", rem.id))));

// Visits
const v = (c, page, first) => setDoc(doc(c, "visits", `2026-12-12__${page}`), { day: "2026-12-12", page, views: increment(1), visitors: increment(first ? 1 : 0) }, { merge: true });
await t("a stranger's visit is counted", assertSucceeds(v(stranger, "home", true)));
await t("a second view from the same browser", assertSucceeds(v(stranger, "home", false)));
await t("another visitor", assertSucceeds(v(ada, "home", true)));
await t("nobody can add 100 views at once", assertFails(setDoc(doc(stranger, "visits", "2026-12-12__home"), { views: increment(100) }, { merge: true })));
await t("nobody can reset the counter", assertFails(setDoc(doc(stranger, "visits", "2026-12-12__home"), { day: "2026-12-12", page: "home", views: 1, visitors: 1 })));
await t("an unknown page name is refused", assertFails(v(stranger, "admin", true)));
await t("the whole-site counter is accepted", assertSucceeds(v(stranger, "site", true)));
await t("a stranger cannot read the visit counts", assertFails(getDoc(doc(stranger, "visits", "2026-12-12__home"))));
await t("the admin reads the visit counts", (async () => {
    const s = await assertSucceeds(getDoc(doc(admin, "visits", "2026-12-12__home")));
    if (s.data().views !== 3 || s.data().visitors !== 2) throw new Error(`counts ${JSON.stringify(s.data())}`);
})());

// Limits are kept under a one-way code of the email address, never the address.
const code = (email) => createHash("sha256").update(email.toLowerCase()).digest("hex");
const ago = (hours) => Timestamp.fromMillis(Date.now() - hours * 3600000);
const prefill = (path, data) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), ...path), data));

// Password reset links: 3 per email address in 24 hours
const rl = (c, key) => doc(c, "resetLimits", key);
const fresh = () => ({ windowStart: serverTimestamp(), count: 1 });
const r1 = code("ada@example.com"), r2 = code("bayo@example.com");
await t("the first reset request is counted", assertSucceeds(setDoc(rl(stranger, r1), fresh())));
await t("a second reset request", assertSucceeds(updateDoc(rl(stranger, r1), { count: increment(1) })));
await t("a third reset request", assertSucceeds(updateDoc(rl(stranger, r1), { count: increment(1) })));
await t("a fourth within 24 hours is refused", assertFails(updateDoc(rl(stranger, r1), { count: increment(1) })));
await t("...and so is starting the count again early", assertFails(setDoc(rl(stranger, r1), fresh())));
await t("another email has its own count", assertSucceeds(setDoc(rl(stranger, r2), fresh())));
await t("the count cannot be lowered", assertFails(updateDoc(rl(stranger, r2), { count: 0 })));
await t("the count cannot jump by two", assertFails(updateDoc(rl(stranger, r2), { count: increment(2) })));
await t("the window cannot be moved", assertFails(updateDoc(rl(stranger, r2), { count: increment(1), windowStart: Timestamp.fromMillis(Date.now() + 86400000) })));
await t("a count cannot start at 0", assertFails(setDoc(rl(stranger, code("c@example.com")), { windowStart: serverTimestamp(), count: 0 })));
await t("a count cannot start in the past", assertFails(setDoc(rl(stranger, code("c@example.com")), { windowStart: ago(30), count: 1 })));
await t("no other data (such as the address) can be stored", assertFails(setDoc(rl(stranger, code("c@example.com")), { ...fresh(), email: "c@example.com" })));
await t("a record must be named by a code, not the address", assertFails(setDoc(rl(stranger, "ada@example.com"), fresh())));
await t("nobody can read the reset counts", assertFails(getDoc(rl(stranger, r1))));
await t("not even the admin", assertFails(getDoc(rl(admin, r1))));
await t("nobody can delete a reset count", assertFails(deleteDoc(rl(admin, r1))));
await prefill(["resetLimits", r1], { windowStart: ago(23.9), count: 3 });
await t("23.9 hours after the first link the limit still holds", assertFails(setDoc(rl(stranger, r1), fresh())));
await prefill(["resetLimits", r1], { windowStart: ago(24.1), count: 3 });
await t("an old window cannot be added to", assertFails(updateDoc(rl(stranger, r1), { count: increment(1) })));
await t("after 24 hours the count starts again", assertSucceeds(setDoc(rl(stranger, r1), fresh())));

// Wrong passwords: 5 within 6 hours lock the email for 6 hours
const ll = (c, key) => doc(c, "loginLocks", key);
const firstFail = () => ({ windowStart: serverTimestamp(), fails: 1, lockedAt: null });
const l1 = code("ada@example.com"), l2 = code("bayo@example.com");
await t("a first wrong password is counted", assertSucceeds(setDoc(ll(stranger, l1), firstFail())));
for (const n of [2, 3, 4]) await t(`wrong password ${n} is counted`, assertSucceeds(updateDoc(ll(stranger, l1), { fails: n, lockedAt: null })));
await t("the 5th wrong password locks it", assertSucceeds(updateDoc(ll(stranger, l1), { fails: 5, lockedAt: serverTimestamp() })));
await t("anyone can check whether an email is locked", assertSucceeds(getDoc(ll(stranger, l1))));
await t("nobody can list the locks", assertFails(getDocs(collection(stranger, "loginLocks"))));
await t("a locked email cannot be counted further", assertFails(updateDoc(ll(stranger, l1), { fails: 6, lockedAt: serverTimestamp() })));
await t("a lock cannot be undone by starting over", assertFails(setDoc(ll(stranger, l1), firstFail())));
await t("a lock cannot be cleared by setting it to null", assertFails(updateDoc(ll(stranger, l1), { lockedAt: null })));
await t("a stranger cannot remove a lock", assertFails(deleteDoc(ll(stranger, l1))));
await t("another customer cannot remove it", assertFails(deleteDoc(ll(bayo, l1))));
await t("the owner of the email removes it once signed in", assertSucceeds(deleteDoc(ll(ada, l1))));
await t("capitals in the signed-in email do not matter",
    (async () => { await prefill(["loginLocks", l1], { windowStart: ago(1), fails: 5, lockedAt: ago(1) });
        await assertSucceeds(deleteDoc(ll(env.authenticatedContext("ada-caps", { email: "Ada@Example.com" }).firestore(), l1))); })());
await t("another email is counted on its own", assertSucceeds(setDoc(ll(stranger, l2), firstFail())));
await t("wrong passwords cannot jump by two", assertFails(updateDoc(ll(stranger, l2), { fails: 3, lockedAt: null })));
await t("the count cannot be lowered", assertFails(updateDoc(ll(stranger, l2), { fails: 0, lockedAt: null })));
await t("a lock cannot be set before the 5th", assertFails(updateDoc(ll(stranger, l2), { fails: 2, lockedAt: serverTimestamp() })));
await t("the window cannot be moved", assertFails(updateDoc(ll(stranger, l2), { fails: 2, lockedAt: null, windowStart: serverTimestamp() })));
await prefill(["loginLocks", l2], { windowStart: ago(1), fails: 4, lockedAt: null });
await t("the 5th must lock (it cannot skip the lock)", assertFails(updateDoc(ll(stranger, l2), { fails: 5, lockedAt: null })));
await t("the lock must start now, not earlier", assertFails(updateDoc(ll(stranger, l2), { fails: 5, lockedAt: ago(5) })));
await t("a first count cannot arrive already locked", assertFails(setDoc(ll(stranger, code("d@example.com")), { windowStart: serverTimestamp(), fails: 1, lockedAt: serverTimestamp() })));
await t("a first count cannot start at 5", assertFails(setDoc(ll(stranger, code("d@example.com")), { windowStart: serverTimestamp(), fails: 5, lockedAt: serverTimestamp() })));
await t("no other data (such as the address) can be stored", assertFails(setDoc(ll(stranger, code("d@example.com")), { ...firstFail(), email: "d@example.com" })));
await t("a lock must be named by a code, not the address", assertFails(setDoc(ll(stranger, "d@example.com"), firstFail())));
await prefill(["loginLocks", l2], { windowStart: ago(5.9), fails: 5, lockedAt: ago(5.9) });
await t("5.9 hours into a lock it still holds", assertFails(setDoc(ll(stranger, l2), firstFail())));
await prefill(["loginLocks", l2], { windowStart: ago(6.1), fails: 5, lockedAt: ago(6.1) });
await t("after 6 hours the lock is over and counting starts again", assertSucceeds(setDoc(ll(stranger, l2), firstFail())));
await prefill(["loginLocks", l2], { windowStart: ago(6.1), fails: 4, lockedAt: null });
await t("4 wrong passwords more than 6 hours ago do not lock on the next one", assertFails(updateDoc(ll(stranger, l2), { fails: 5, lockedAt: serverTimestamp() })));
await t("...the count starts again instead", assertSucceeds(setDoc(ll(stranger, l2), firstFail())));

await env.cleanup();
console.log(bad ? `${bad} FAILED` : "all rules cases pass");
process.exit(bad ? 1 : 0);
