// Everything the pages read and write in the database. Who may do what is enforced
// by the database rules (firestore.rules), not by this file: a customer can only
// ever reach their own requests and reminders, and only the owner (an account
// listed in the "admins" collection) can change prices or see everyone's data.
//
// Collections:
//   config/prices          the price table (everyone reads, admin writes)
//   admins/{uid}           who is an admin (set once in the Firebase console)
//   users/{uid}            name, email, phone, when they joined (owner + admin)
//   requests/{id}          a customer's request: service, choices, quote, progress, payments
//   reminders/{id}         a customer's document and its expiry date
//   visits/{day}__{page}   page views and visitors per day and page (anyone adds 1)
import { db } from "./firebase.js";
import { DEFAULT_PRICES } from "./default-prices.js";
import {
    doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, collection, query, where, orderBy, limit,
    getDocs, serverTimestamp, increment, getCountFromServer,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

export const today = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });

// ---- prices ----
export async function loadPrices() {
    try {
        const s = await getDoc(doc(db, "config", "prices"));
        if (s.exists() && Array.isArray(s.data().services)) return s.data();
    } catch (e) { console.warn("prices: using the built-in table", e.code ?? e.message); }
    return JSON.parse(JSON.stringify(DEFAULT_PRICES));
}
export async function savePrices(prices, uid) {
    const clean = JSON.parse(JSON.stringify(prices));
    await setDoc(doc(db, "config", "prices"), { ...clean, updatedAt: serverTimestamp(), updatedBy: uid });
}

// ---- people ----
export async function isAdmin(uid) {
    try { return (await getDoc(doc(db, "admins", uid))).exists(); } catch { return false; }
}
export async function saveProfile(user, extra = {}) {
    const ref = doc(db, "users", user.uid);
    const s = await getDoc(ref).catch(() => null);
    const base = { name: user.displayName ?? "", email: user.email ?? "", lastSeen: serverTimestamp(), ...extra };
    if (s && s.exists()) await updateDoc(ref, base);
    else await setDoc(ref, { ...base, phone: extra.phone ?? "", createdAt: serverTimestamp() });
}
export async function getProfile(uid) {
    const s = await getDoc(doc(db, "users", uid)).catch(() => null);
    return s && s.exists() ? s.data() : null;
}

// ---- requests ----
export async function createRequest(user, r) {
    return addDoc(collection(db, "requests"), {
        uid: user.uid, email: user.email ?? "",
        name: r.name, phone: r.phone, note: r.note ?? "",
        serviceId: r.service.id, serviceTitle: r.service.title, kind: r.service.kind,
        choices: r.choices ?? {}, quote: r.quote, steps: r.steps,
        status: "new", step: 0, payments: [], adminNote: "",
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
}
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
export async function myRequests(uid) {
    // No orderBy here: sorting on the page means the database needs no extra index.
    const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
    return rows(await getDocs(query(collection(db, "requests"), where("uid", "==", uid)))).sort((x, y) => ms(y.createdAt) - ms(x.createdAt));
}
export async function cancelMyRequest(id) {
    await updateDoc(doc(db, "requests", id), { status: "cancelled", updatedAt: serverTimestamp() });
}
export async function allRequests(max = 300) {
    return rows(await getDocs(query(collection(db, "requests"), orderBy("createdAt", "desc"), limit(max))));
}
export async function updateRequest(id, patch) {
    await updateDoc(doc(db, "requests", id), { ...patch, updatedAt: serverTimestamp() });
}

// ---- reminders ----
export async function addReminder(user, r) {
    return addDoc(collection(db, "reminders"), { uid: user.uid, email: user.email ?? "", docType: r.docType, label: r.label ?? "", expiresOn: r.expiresOn, createdAt: serverTimestamp() });
}
export async function myReminders(uid) {
    return rows(await getDocs(query(collection(db, "reminders"), where("uid", "==", uid)))).sort((x, y) => String(x.expiresOn).localeCompare(String(y.expiresOn)));
}
export async function deleteReminder(id) { await deleteDoc(doc(db, "reminders", id)); }
export async function allReminders(max = 500) {
    return rows(await getDocs(query(collection(db, "reminders"), orderBy("expiresOn"), limit(max))));
}

// ---- visits ----
/**
 * Count one page view: for the page, and for the whole site ("site"). A visitor is
 * counted the first time this browser comes that day, once for the page and once
 * for the site, so one person opening three pages is one site visitor, not three.
 */
export async function trackVisit(page) {
    const day = today();
    const firstTime = (key) => {
        try { const seen = localStorage.getItem(key); localStorage.setItem(key, "1"); return !seen; } catch { return false; }
    };
    const count = (p, first) => setDoc(doc(db, "visits", `${day}__${p}`), { day, page: p, views: increment(1), visitors: increment(first ? 1 : 0) }, { merge: true });
    await Promise.all([count(page, firstTime(`seen-${day}-${page}`)), count("site", firstTime(`seen-${day}-site`))]);
}
export async function visitsSince(day) {
    return rows(await getDocs(query(collection(db, "visits"), where("day", ">=", day))));
}
export async function countUsers() {
    return (await getCountFromServer(collection(db, "users"))).data().count;
}
