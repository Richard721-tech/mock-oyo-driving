// The reset-password page.
//  - With no link code: ask for an email and send a password reset link to it.
//  - Opened from the reset email (?mode=resetPassword&oobCode=...): choose a new password.
//  - Opened from a verification email (?mode=verifyEmail&oobCode=...): confirm the
//    address. Firebase sends both kinds of email to this page once the owner sets it
//    as the email action link (see SETUP.md); until then Firebase's own page is used.
import { auth } from "./firebase.js";
import {
    sendPasswordResetEmail, verifyPasswordResetCode, confirmPasswordReset, applyActionCode,
    signInWithEmailAndPassword, signOut,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { resetRequestMessage, linkMessage, newPasswordMessage, looksLikeEmail, resetLimitMessage } from "./auth-messages.js";
import { latestTestMail, testBox } from "./test-mail.js";
import { countResetRequest, clearLoginLock, RESET_LIMIT, RESET_HOURS } from "./limits.js";

const $ = (id) => document.getElementById(id);
const steps = { request: $("request-step"), password: $("password-step"), done: $("done-step") };
function show(step) {
    for (const [name, el] of Object.entries(steps)) el.classList.toggle("hidden", name !== step);
    $("back-to-login").parentElement.classList.toggle("hidden", step === "done");
}
// Messages stay on screen until the next action (they are the answer to what was just done).
function say(el, text, ok = false) {
    el.textContent = text;
    el.classList.remove("hidden");
    el.style.color = ok ? "#059669" : "";
    el.style.backgroundColor = ok ? "rgba(16, 185, 129, 0.1)" : "";
}
function finish(title, text, email) {
    $("done-title").textContent = title;
    $("done-text").textContent = text;
    $("done-login").href = "index.html" + (email ? `?email=${encodeURIComponent(email)}` : "");
    show("done");
}

document.querySelectorAll(".toggle-password").forEach((button) => {
    button.addEventListener("click", () => {
        const input = $(button.dataset.target);
        const hidden = input.type === "password";
        input.type = hidden ? "text" : "password";
        button.textContent = hidden ? "🙈" : "👁️";
    });
});

// The link from an email carries a one-time code. Take it out of the address bar so it
// does not stay in the browser history.
const params = new URLSearchParams(location.search);
const mode = params.get("mode");
const code = params.get("oobCode");
if (code) history.replaceState(null, "", location.pathname);
if (params.get("email")) $("reset-email").value = params.get("email");

// 1. Ask for a reset link.
$("request-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("request-msg");
    const email = $("reset-email").value.trim();
    if (!looksLikeEmail(email)) return say(msg, "Enter a valid email address.");
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Sending...";
    document.getElementById("test-mail")?.remove();
    try {
        // Every request counts, for any email, so the limit says nothing about who has an account.
        if (!(await countResetRequest(email))) {
            say(msg, resetLimitMessage(RESET_LIMIT, RESET_HOURS));
            return;
        }
        await sendResetLink(email);
        sent(email);
    } catch (error) {
        // An email with no account gets the same answer as one with an account,
        // so nobody can use this page to find out who is registered.
        if (error.code === "auth/user-not-found") sent(email);
        else say(msg, resetRequestMessage(error.code));
    } finally {
        btn.disabled = false;
        btn.textContent = "Send reset link";
    }
});

// The email's "continue" button brings people back to the login page. If this site's
// address is not on the project's approved list yet, send the link without it.
async function sendResetLink(email) {
    try {
        await sendPasswordResetEmail(auth, email, { url: new URL("index.html", location.href).href });
    } catch (error) {
        if (!/continue-uri|unauthorized-domain/.test(error.code ?? "")) throw error;
        await sendPasswordResetEmail(auth, email);
    }
}

async function sent(email) {
    say($("request-msg"), `If an account uses ${email}, we have sent it a link to reset the password. ` +
        "Check your inbox and spam folder. The link works once.", true);
    // Test mode on this computer only: show the link the email would have carried.
    const mail = await latestTestMail(email, "PASSWORD_RESET");
    const box = testBox($("request-msg"));
    if (!box) return;
    if (!mail) { box.textContent = "Test mode: no account uses this email, so no link was made."; return; }
    box.textContent = "Test mode: no email is sent on this computer. ";
    const link = document.createElement("a");
    link.href = `reset-password.html?mode=resetPassword&oobCode=${encodeURIComponent(mail.oobCode)}`;
    link.textContent = "Open the reset link";
    box.append(link);
}

// 2. Choose a new password.
let resetEmail = "";
$("password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("password-msg");
    const p1 = $("new-password").value, p2 = $("confirm-password").value;
    if (p1.length < 6) return say(msg, "Password should be at least 6 characters.");
    if (p1 !== p2) return say(msg, "Passwords differ! Please correct the password.");
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Saving...";
    try {
        await confirmPasswordReset(auth, code, p1);
        await unlock(resetEmail, p1);
        finish("Password changed", "Your password has been changed. You can now log in with your new password.", resetEmail);
    } catch (error) {
        if (error.code === "auth/expired-action-code" || error.code === "auth/invalid-action-code") {
            show("request");
            $("reset-email").value = resetEmail;
            say($("request-msg"), newPasswordMessage(error.code));
        } else {
            say(msg, newPasswordMessage(error.code));
        }
    } finally {
        btn.disabled = false;
        btn.textContent = "Save new password";
    }
});

// A new password ends any wrong-password lock on this email. The database lets only
// someone signed in with that email clear it, so sign in with the new password, clear
// it, and sign out again. If this fails the lock simply runs out on its own.
async function unlock(email, password) {
    try {
        await signInWithEmailAndPassword(auth, email, password);
        await clearLoginLock(email);
    } catch {
        /* see above */
    } finally {
        await signOut(auth).catch(() => {});
    }
}

// Which step to show first.
if (code && mode === "resetPassword") {
    try {
        resetEmail = await verifyPasswordResetCode(auth, code);
        $("reset-for").textContent = resetEmail;
        show("password");
        $("new-password").focus();
    } catch (error) {
        show("request");
        say($("request-msg"), `${linkMessage(error.code)} Ask for a new one below.`);
    }
} else if (code && mode === "verifyEmail") {
    try {
        await applyActionCode(auth, code);
        finish("Email verified", "Your email address is verified. You can now log in.");
    } catch (error) {
        finish("Link not valid", `${linkMessage(error.code)} Log in and click "Resend it" to get a new verification email.`);
    }
} else if (code) {
    finish("Link not valid", "This link is not used on this site. Please log in.");
} else {
    show("request");
}
