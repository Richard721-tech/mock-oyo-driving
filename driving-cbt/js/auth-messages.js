// Plain-language messages for login and password problems, used by the login page and
// the reset-password page. Every way of getting the email or the password wrong gives
// the same message, so the site never shows which emails have an account.

export const INVALID_LOGIN = "Invalid email or password.";

const WRONG_LOGIN = new Set([
    "auth/invalid-credential",         // the live site (wrong email and wrong password look alike)
    "auth/invalid-login-credentials",
    "auth/wrong-password",             // older projects and the local test system
    "auth/user-not-found",
    "auth/invalid-email",
    "auth/missing-password",
    "auth/missing-email",
]);

// Problems that are not about what was typed.
function general(code) {
    switch (code) {
        case "auth/too-many-requests": return "Too many attempts. Please wait a few minutes before trying again.";
        case "auth/network-request-failed": return "No internet connection. Check your network and try again.";
        case "auth/user-disabled": return "This account has been turned off. Please contact us.";
        default: return null;
    }
}

export function loginMessage(code) {
    if (WRONG_LOGIN.has(code)) return INVALID_LOGIN;
    return general(code) ?? "Could not log in. Please try again.";
}

export function signupMessage(code) {
    switch (code) {
        case "auth/email-already-in-use": return "An account with this email already exists.";
        case "auth/weak-password": return "Password should be at least 6 characters.";
        case "auth/invalid-email": return "Enter a valid email address.";
        default: return general(code) ?? "Could not create the account. Please try again.";
    }
}

// Asking for a reset link. An unknown email is answered like a known one.
export function resetRequestMessage(code) {
    if (code === "auth/invalid-email" || code === "auth/missing-email") return "Enter a valid email address.";
    return general(code) ?? "Could not send the reset link. Please try again.";
}

// Opening a link from an email (reset password or verify email).
export function linkMessage(code) {
    if (code === "auth/expired-action-code" || code === "auth/invalid-action-code")
        return "This link has expired or has already been used.";
    return general(code) ?? "This link could not be opened. Please try again.";
}

// Saving the new password.
export function newPasswordMessage(code) {
    if (code === "auth/weak-password") return "Password should be at least 6 characters.";
    if (code === "auth/expired-action-code" || code === "auth/invalid-action-code")
        return "This link has expired or has already been used. Ask for a new one below.";
    return general(code) ?? "Could not change the password. Please try again.";
}

// When a lock or block ends, in Nigerian time: "8:00 pm", or "8:00 pm tomorrow".
function endTime(until, now) {
    const zone = { timeZone: "Africa/Lagos" };
    const time = until.toLocaleTimeString("en-GB", { ...zone, hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s/g, " ");
    const sameDay = until.toLocaleDateString("en-CA", zone) === now.toLocaleDateString("en-CA", zone);
    return `${time}${sameDay ? "" : " tomorrow"}`;
}

// Logging in with one email is locked after too many wrong passwords for it.
export function lockedMessage(until, now = new Date()) {
    return `Too many wrong passwords. Logging in with this email is locked until ${endTime(until, now)}. ` +
        'To unlock it now, set a new password with "Forgot password?".';
}

// Logging in from this device is blocked after wrong passwords for several emails.
export function deviceBlockedMessage(until, now = new Date()) {
    return "Too many failed logins for different accounts on this device. " +
        `Logging in from this device is blocked until ${endTime(until, now)}.`;
}

// The same email check for every form: something@something.something, no spaces.
export const looksLikeEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
