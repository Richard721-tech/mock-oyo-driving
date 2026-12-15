// Login and password messages for every error code, including the ones only the live
// Firebase project sends (the local test system sends the older codes).
// Run: node tests/messages.test.mjs
import { loginMessage, signupMessage, resetRequestMessage, linkMessage, newPasswordMessage, looksLikeEmail, INVALID_LOGIN, lockedMessage, deviceBlockedMessage } from "../driving-cbt/js/auth-messages.js";

let bad = 0;
const eq = (name, got, want) => {
    const ok = got === want;
    if (!ok) bad++;
    console.log(`${ok ? "pass" : "FAIL"}  ${name.padEnd(58)} ${JSON.stringify(got)}${ok ? "" : `  want ${JSON.stringify(want)}`}`);
};

for (const code of ["auth/invalid-credential", "auth/invalid-login-credentials", "auth/wrong-password", "auth/user-not-found", "auth/invalid-email", "auth/missing-password", "auth/missing-email"])
    eq(`login: ${code}`, loginMessage(code), INVALID_LOGIN);
eq("login: too many tries", loginMessage("auth/too-many-requests"), "Too many attempts. Please wait a few minutes before trying again.");
eq("login: no internet", loginMessage("auth/network-request-failed"), "No internet connection. Check your network and try again.");
eq("login: anything else never shows Firebase text", loginMessage("auth/internal-error"), "Could not log in. Please try again.");
eq("login: no code at all", loginMessage(undefined), "Could not log in. Please try again.");
eq("sign-up: email taken", signupMessage("auth/email-already-in-use"), "An account with this email already exists.");
eq("sign-up: mistyped email", signupMessage("auth/invalid-email"), "Enter a valid email address.");
eq("sign-up: anything else", signupMessage("auth/internal-error"), "Could not create the account. Please try again.");
eq("reset request: mistyped email", resetRequestMessage("auth/invalid-email"), "Enter a valid email address.");
eq("reset request: anything else", resetRequestMessage("auth/internal-error"), "Could not send the reset link. Please try again.");
eq("link: expired", linkMessage("auth/expired-action-code"), "This link has expired or has already been used.");
eq("link: used or made up", linkMessage("auth/invalid-action-code"), "This link has expired or has already been used.");
eq("new password: too weak", newPasswordMessage("auth/weak-password"), "Password should be at least 6 characters.");
eq("new password: link expired meanwhile", newPasswordMessage("auth/expired-action-code"), "This link has expired or has already been used. Ask for a new one below.");
for (const [s, want] of [["ada@test.local", true], ["a@b.ng", true], ["adatest.local", false], ["ada@test", false], ["ada @test.local", false], ["", false]])
    eq(`email check: ${JSON.stringify(s)}`, String(looksLikeEmail(s)), String(want));

// The lock message gives the end in Nigerian time (UTC+1), and says "tomorrow" when it
// ends after midnight there.
const at = (iso) => new Date(iso);
const unlock = 'To unlock it now, set a new password with "Forgot password?".';
eq("lock ending this evening", lockedMessage(at("2026-12-14T19:00:00Z"), at("2026-12-14T13:00:00Z")),
    `Too many wrong passwords. Logging in with this email is locked until 8:00 pm. ${unlock}`);
eq("lock ending after midnight in Nigeria", lockedMessage(at("2026-12-14T23:30:00Z"), at("2026-12-14T17:30:00Z")),
    `Too many wrong passwords. Logging in with this email is locked until 12:30 am tomorrow. ${unlock}`);
eq("UTC still the same day but Nigeria already tomorrow", lockedMessage(at("2026-12-14T23:10:00Z"), at("2026-12-14T22:50:00Z")),
    `Too many wrong passwords. Logging in with this email is locked until 12:10 am tomorrow. ${unlock}`);
eq("lock started just after midnight in Nigeria", lockedMessage(at("2026-12-15T05:05:00Z"), at("2026-12-14T23:05:00Z")),
    `Too many wrong passwords. Logging in with this email is locked until 6:05 am. ${unlock}`);

eq("device block ending the same day", deviceBlockedMessage(at("2026-12-15T17:00:00Z"), at("2026-12-15T07:00:00Z")),
    "Too many failed logins for different accounts on this device. Logging in from this device is blocked until 6:00 pm.");
eq("device block ending the next day in Nigeria", deviceBlockedMessage(at("2026-12-16T05:30:00Z"), at("2026-12-15T19:30:00Z")),
    "Too many failed logins for different accounts on this device. Logging in from this device is blocked until 6:30 am tomorrow.");

console.log(bad ? `${bad} FAILED` : "all message cases pass");
process.exitCode = bad ? 1 : 0;
