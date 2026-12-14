// Limits that protect accounts. They are kept in the database (and enforced by
// firestore.rules), so they hold whichever browser or phone is used:
//  - at most RESET_LIMIT password reset links per email address in RESET_HOURS hours
//  - LOCK_AFTER wrong passwords within LOCK_HOURS hours lock logging in with that email
//    for LOCK_HOURS hours; setting a new password through "Forgot password?" unlocks it
// The same numbers are in firestore.rules; change both together.
// Each email address is stored only as a one-way code (SHA-256), never as the address.
import { db } from "./firebase.js";
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc, increment, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

export const RESET_LIMIT = 3, RESET_HOURS = 24, LOCK_AFTER = 5, LOCK_HOURS = 6;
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

// Count one request for a reset link. False when this email has used up its links.
// If the database cannot be reached the request is allowed (the limit is a guard
// against misuse, not a reason to stop someone resetting their password).
export async function countResetRequest(email) {
    const ref = doc(db, "resetLimits", await emailCode(email));
    try {
        await soon(setDoc(ref, { windowStart: serverTimestamp(), count: 1 }));   // first one, or the last window is over
        return true;
    } catch (e) {
        if (!denied(e)) return true;
    }
    try {
        await soon(updateDoc(ref, { count: increment(1) }));                     // another one inside the window
        return true;
    } catch (e) {
        return !denied(e);
    }
}

const lockEnd = (d) => (d?.lockedAt ? new Date(d.lockedAt.toMillis() + LOCK_HOURS * HOUR) : null);

// The login lock for this email: { until: Date or null, known: whether a record exists }.
export async function loginLock(email) {
    try {
        const snap = await soon(getDoc(doc(db, "loginLocks", await emailCode(email))));
        const until = lockEnd(snap.data());
        return { until: until && until > new Date() ? until : null, known: snap.exists() };
    } catch {
        return { until: null, known: false };   // cannot check: Firebase's own protection still applies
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
