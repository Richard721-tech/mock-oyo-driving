// A guard on this device (this browser): wrong passwords for DEVICE_EMAILS different
// email addresses within DEVICE_HOURS hours block logging in from it for DEVICE_HOURS
// hours. A right password shows that email's wrong ones were typing mistakes.
// It lives in the browser's own storage, so it holds back someone trying accounts by
// hand on this website. A website without a server cannot see IP addresses, and a bot
// that skips the website, a private window or cleared browser data gets past it;
// Firebase's own protection covers those.
// Emails are kept only as their one-way code (see limits.js), never as the address.
export const DEVICE_EMAILS = 3, DEVICE_HOURS = 10;
const KEY = "oyoLoginGuard", SPAN = DEVICE_HOURS * 3600000;

function read(store) {
    try {
        const v = JSON.parse(store.getItem(KEY) || "{}");
        const fails = Array.isArray(v.fails) ? v.fails.filter((f) => typeof f?.k === "string" && Number.isFinite(f?.t)) : [];
        return { fails, until: Number.isFinite(v.until) ? v.until : 0 };
    } catch {
        return { fails: [], until: 0 };   // no storage, or something unreadable in it
    }
}
function write(store, state) {
    try { store.setItem(KEY, JSON.stringify(state)); } catch { /* storage blocked: nothing kept */ }
}

// When the block on this device ends (a Date), or null when it is not blocked.
export function deviceBlock(store, now = Date.now()) {
    const { until } = read(store);
    return until > now ? new Date(until) : null;
}

// Count a wrong password for the email with this code. Returns when the block ends if
// this one blocked the device, else null.
export function countDeviceFail(store, code, now = Date.now()) {
    const state = read(store);
    state.fails = state.fails.filter((f) => f.k !== code && now - f.t < SPAN);
    state.fails.push({ k: code, t: now });
    if (state.fails.length >= DEVICE_EMAILS) {
        state.fails = [];
        state.until = now + SPAN;
    }
    write(store, state);
    return state.until > now ? new Date(state.until) : null;
}

// A right password for the email with this code.
export function forgetDeviceFails(store, code) {
    const state = read(store);
    state.fails = state.fails.filter((f) => f.k !== code);
    write(store, state);
}
