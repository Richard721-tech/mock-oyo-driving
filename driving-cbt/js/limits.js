// The login lock that protects accounts. It is kept in the database (and enforced by
// firestore.rules), so it holds whichever browser or phone is used: LOCK_AFTER wrong
// passwords within LOCK_HOURS hours lock logging in with that email for LOCK_HOURS
// hours; setting a new password through "Forgot password?" unlocks it.
// The same numbers are in firestore.rules; change both together.
// Each email address is stored only as a one-way code (SHA-256), never as the address.
import { db, auth, appCheck } from "./firebase.js";
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { getToken } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app-check.js";

export const LOCK_AFTER = 5, LOCK_HOURS = 6;
const HOUR = 3600000;

// Wrong-password answers from Firebase (the live site sends the first; the local test
// system and older projects send the others). Typing mistakes such as a missing @ are
// not counted.
export const WRONG_PASSWORD = new Set([
    "auth/invalid-credential", "auth/invalid-login-credentials", "auth/wrong-password", "auth/user-not-found",
]);

export async function emailCode(email) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
    return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Without a connection the database would keep a write waiting; give up instead.
function soon(promise, ms = 8000) {
    return Promise.race([promise, new Promise((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error("no answer"), { code: "unavailable" })), ms))]);
}
const denied = (e) => e?.code === "permission-denied";

const lockEnd = (d) => (d?.lockedAt ? new Date(d.lockedAt.toMillis() + LOCK_HOURS * HOUR) : null);

// The login lock for this email: { until, since: when the lock ends and began (Dates,
// both null while not locked), known: whether a record exists }.
export async function loginLock(email) {
    try {
        const snap = await soon(getDoc(doc(db, "loginLocks", await emailCode(email))));
        const d = snap.data(), until = lockEnd(d), on = !!until && until > new Date();
        return { until: on ? until : null, since: on ? d.lockedAt.toDate() : null, known: snap.exists() };
    } catch {
        return { until: null, since: null, known: false };   // cannot check: Firebase's own protection still applies
    }
}

// Whether this signed-in account's password was set after `since`. Firebase records
// when a password was last set, wherever it was set: this site's reset page or
// Firebase's own page, which the reset email opens unless the owner changed it.
export async function passwordChangedSince(user, since) {
    try {
        const emu = auth.emulatorConfig;   // the local test system, when testing on this computer
        const host = emu ? `${emu.protocol}://${emu.host}:${emu.port}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
        // This call goes to Firebase directly, so it carries the App Check pass itself
        // (see firebase.js); without it Firebase refuses it once App Check is enforced.
        const headers = { "content-type": "application/json" };
        const pass = appCheck && await soon(getToken(appCheck)).then((t) => t.token, () => null);
        if (pass) headers["X-Firebase-AppCheck"] = pass;
        const res = await soon(fetch(`${host}/v1/accounts:lookup?key=${auth.app.options.apiKey}`, {
            method: "POST", headers,
            body: JSON.stringify({ idToken: await user.getIdToken() }),
        }));
        const setAt = Number((await res.json()).users?.[0]?.passwordUpdatedAt);
        return Number.isFinite(setAt) && setAt > since.getTime();
    } catch {
        return false;   // cannot tell: the lock stays
    }
}

// Count one wrong password. Returns when the lock ends if this one locked the email.
export async function countWrongPassword(email) {
    const ref = doc(db, "loginLocks", await emailCode(email));
    for (let attempt = 0; attempt < 2; attempt++) {           // a second try if another tab counted at the same time
        try {
            const snap = await soon(getDoc(ref));
            const d = snap.data(), now = Date.now();
            const over = !d || (d.lockedAt ? now >= lockEnd(d).getTime() : now >= d.windowStart.toMillis() + LOCK_HOURS * HOUR);
            if (over) {
                await soon(setDoc(ref, { windowStart: serverTimestamp(), fails: 1, lockedAt: null }));
                return null;
            }
            if (d.lockedAt) return lockEnd(d);
            const fails = d.fails + 1, locks = fails >= LOCK_AFTER;
            await soon(updateDoc(ref, { fails, lockedAt: locks ? serverTimestamp() : null }));
            return locks ? new Date(now + LOCK_HOURS * HOUR) : null;
        } catch (e) {
            if (!denied(e)) return null;
        }
    }
    return null;
}

// After a right password or a password reset, while signed in with this email.
export async function clearLoginLock(email) {
    try { await soon(deleteDoc(doc(db, "loginLocks", await emailCode(email)))); } catch { /* nothing to clear */ }
}
