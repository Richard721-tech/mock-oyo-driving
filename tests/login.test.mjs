// Login messages, "Forgot password?", the reset-password page and the test-mode email
// links, in Edge against the local emulators.
// Run: npm run test:login   (starts the emulators, runs this, stops them)
// or, while start-local.cmd is running: node tests/login.test.mjs
// It only adds and removes its own throwaway accounts.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { serve } from "./serve.mjs";

const require = createRequire("C:/Users/USER/Documents/aide/package.json");
const { chromium } = require("playwright");

const AUTH = "http://127.0.0.1:9099", P = "demo-oyo", BASE = "http://localhost:5500";
const tag = Date.now().toString(36);
const A = { email: `forgot.${tag}@test.local`, pass: "first123" };       // resets a password
const B = { email: `verify.${tag}@test.local`, pass: "verify123" };      // verifies through the reset page
const C = { email: `Signup.${tag}@test.local`, pass: "signup123" };      // signs up through the page
const L = { email: `locked.${tag}@test.local`, pass: "lock1234" };       // gets locked by wrong passwords
const L2 = { email: `oldlock.${tag}@test.local`, pass: "lock1234" };     // locks that are almost / just over
const M = { email: `other.${tag}@test.local`, pass: "other123" };        // a second email, never locked
const D = { email: `limit.${tag}@test.local`, pass: "limit123" };        // uses up its reset links
const INVALID = "Invalid email or password.";
const LOCKED = /^Too many wrong passwords\. Logging in with this email is locked until \d{1,2}:\d{2} [ap]m( tomorrow)?\. To unlock it now, set a new password with "Forgot password\?"\.$/;
const LIMITED = "Too many reset requests for this email. You can ask for 3 links in 24 hours. Please use the newest email we sent, or try again later.";

// The limit records in the database, read and written past the rules (as the owner would in the console).
const FS = `http://127.0.0.1:8080/v1/projects/${P}/databases/(default)/documents`;
const code = (email) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const hoursAgo = (h) => ({ timestampValue: new Date(Date.now() - h * 3600000).toISOString() });
const owner = { authorization: "Bearer owner", "content-type": "application/json" };
const putRecord = (path, fields) => fetch(`${FS}/${path}`, { method: "PATCH", headers: owner, body: JSON.stringify({ fields }) });
const getRecord = async (path) => { const r = await fetch(`${FS}/${path}`, { headers: owner }); return r.status === 200 ? (await r.json()).fields : null; };
const usedEmails = new Set();

const post = async (path, body, admin = false) => (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/${path}`, {
    method: "POST", headers: { "content-type": "application/json", ...(admin ? { authorization: "Bearer owner" } : {}) }, body: JSON.stringify(body),
})).json();
async function makeUser({ email, pass }, verified) {
    const r = await post("accounts:signUp?key=x", { email, password: pass, returnSecureToken: true });
    if (!r.localId) throw new Error(`could not create ${email}: ${JSON.stringify(r)}`);
    if (verified) await post(`projects/${P}/accounts:update`, { localId: r.localId, emailVerified: true }, true);
    return r;
}
const lookup = async (email) => ((await post(`projects/${P}/accounts:query`, {}, true)).userInfo ?? []).find((u) => u.email === email.toLowerCase());
const mails = async (email, type) => ((await (await fetch(`${AUTH}/emulator/v1/projects/${P}/oobCodes`)).json()).oobCodes ?? [])
    .filter((c) => c.email === email.toLowerCase() && c.requestType === type);

let bad = 0;
const ok = (name, cond, extra = "") => {
    if (!cond) bad++;
    console.log(`${cond ? "pass" : "FAIL"}  ${name}${extra ? `  ${extra}` : ""}`);
};

let server = null;
try { await fetch(`${BASE}/index.html`); } catch { server = await serve(); }
const browser = await chromium.launch({ channel: "msedge", headless: true });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

// Type into the login form and return the message it shows.
async function loginMessage(email, pass) {
    usedEmails.add(email);
    await page.evaluate(() => { document.getElementById("login-error").textContent = ""; });
    await page.fill("#login-email", email);
    await page.fill("#login-password", pass);
    await page.click("#login-form button[type=submit]");
    // Wait for a message, or for the page to log in (which a locked email must never do).
    await page.waitForFunction(() => document.getElementById("login-error").textContent.trim() !== ""
        || document.querySelector("#landing-screen.active"), null, { timeout: 10000 });
    if (await page.locator("#landing-screen.active").count()) { await logOut(); return "(logged in)"; }
    return (await page.textContent("#login-error")).trim();
}
async function logOut() {
    await page.click("#logout-btn");
    await page.locator("#login-screen.active").waitFor({ timeout: 10000 });
}

try {
    await makeUser(A, true);

    // --- Wrong logins all read the same -------------------------------------------
    await page.goto(`${BASE}/index.html?emulator=1`);
    ok("wrong password", (await loginMessage(A.email, "not-it-1")) === INVALID);
    ok("email with no account", (await loginMessage(`nobody.${tag}@test.local`, A.pass)) === INVALID);
    ok("mistyped email (no @)", (await loginMessage(`forgot.${tag}test.local`, A.pass)) === INVALID);
    ok("right email in capitals, wrong password", (await loginMessage(A.email.toUpperCase(), "not-it-1")) === INVALID);
    ok("empty fields ask for both", (await loginMessage("", "")) === "Please enter email and password.");
    ok("no Firebase error text is ever shown", !/firebase|auth\//i.test(await page.textContent("#login-error")));

    // --- Forgot password: from the login page -------------------------------------
    await page.fill("#login-email", A.email);
    await page.click("#forgot-link");
    await page.waitForURL((u) => u.pathname.endsWith("/reset-password.html"));
    ok("Forgot password? opens the reset page", true);
    ok("...with the typed email filled in", (await page.inputValue("#reset-email")) === A.email);

    // Asking for a link.
    await page.fill("#reset-email", "not-an-email");
    await page.click("#request-form button[type=submit]");
    ok("a mistyped email is refused", (await page.textContent("#request-msg")).trim() === "Enter a valid email address.");

    const ask = async (email) => {
        usedEmails.add(email);
        await page.evaluate(() => { document.getElementById("request-msg").textContent = ""; document.getElementById("test-mail")?.remove(); });
        await page.fill("#reset-email", email);
        await page.click("#request-form button[type=submit]");
        await page.locator("#test-mail").waitFor({ timeout: 10000 });
        return { msg: (await page.textContent("#request-msg")).trim(), box: (await page.textContent("#test-mail")).trim() };
    };
    const unknown = await ask(`nobody.${tag}@test.local`);
    const known = await ask(A.email);
    ok("an unknown email gets the same answer as a known one",
        unknown.msg.replace(`nobody.${tag}@test.local`, "X") === known.msg.replace(A.email, "X"), JSON.stringify(known.msg));
    ok("...and no reset email exists for it", (await mails(`nobody.${tag}@test.local`, "PASSWORD_RESET")).length === 0);
    ok("a known email gets one reset email", (await mails(A.email, "PASSWORD_RESET")).length === 1);
    ok("test mode shows the link", /Open the reset link/.test(known.box), JSON.stringify(known.box));
    const link = await page.getAttribute("#test-mail a", "href");

    // --- Choosing a new password --------------------------------------------------
    await page.click("#test-mail a");
    await page.locator("#password-step:not(.hidden)").waitFor({ timeout: 10000 });
    ok("the link opens the new-password step", true);
    ok("...for the right account", (await page.textContent("#reset-for")).trim() === A.email);
    ok("...and the one-time code is taken out of the address bar", !page.url().includes("oobCode"), page.url());

    const choose = async (p1, p2) => {
        await page.evaluate(() => { document.getElementById("password-msg").textContent = ""; });
        await page.fill("#new-password", p1);
        await page.fill("#confirm-password", p2);
        await page.click("#password-form button[type=submit]");
        await page.waitForFunction(() => document.getElementById("password-msg").textContent.trim() !== ""
            || !document.getElementById("done-step").classList.contains("hidden"), null, { timeout: 10000 });
        return (await page.textContent("#password-msg")).trim();
    };
    ok("a short password is refused", (await choose("12345", "12345")) === "Password should be at least 6 characters.");
    ok("two different passwords are refused", (await choose("second123", "second124")) === "Passwords differ! Please correct the password.");
    ok("the password is unchanged so far", !!(await post("accounts:signInWithPassword?key=x", { email: A.email, password: A.pass })).idToken);
    await choose("second123", "second123");
    ok("saving shows Password changed", (await page.textContent("#done-title")).trim() === "Password changed");

    await page.click("#done-login");
    await page.waitForURL((u) => u.pathname.endsWith("/index.html"));
    ok("Go to log in fills in the email", (await page.inputValue("#login-email")) === A.email);
    ok("the old password no longer works", (await loginMessage(A.email, A.pass)) === INVALID);
    await page.fill("#login-password", "second123");
    await page.click("#login-form button[type=submit]");
    await page.locator("#landing-screen.active").waitFor({ timeout: 10000 });
    ok("the new password logs in", true);
    await logOut();

    // A used link, and a made-up one.
    await page.goto(`${BASE}/${link}`);
    await page.waitForFunction(() => document.getElementById("request-msg").textContent.trim() !== "", null, { timeout: 10000 });
    ok("a used link says so and offers a new one", /expired or has already been used\. Ask for a new one below\./.test(await page.textContent("#request-msg")));
    ok("...and shows the request form", await page.isVisible("#request-form"));
    await page.goto(`${BASE}/reset-password.html?mode=resetPassword&oobCode=made-up`);
    await page.waitForFunction(() => document.getElementById("request-msg").textContent.trim() !== "", null, { timeout: 10000 });
    ok("a made-up link says the same", /expired or has already been used/.test(await page.textContent("#request-msg")));

    // --- Verifying an email through the same page ---------------------------------
    const b = await makeUser(B, false);
    await post("accounts:sendOobCode?key=x", { requestType: "VERIFY_EMAIL", idToken: b.idToken });
    const vcode = (await mails(B.email, "VERIFY_EMAIL")).at(-1)?.oobCode;
    ok("a verification email exists", !!vcode);
    await page.goto(`${BASE}/reset-password.html?mode=verifyEmail&oobCode=${encodeURIComponent(vcode)}`);
    await page.locator("#done-step:not(.hidden)").waitFor({ timeout: 10000 });
    ok("the page confirms the email", (await page.textContent("#done-title")).trim() === "Email verified");
    ok("...and the account is now verified", (await lookup(B.email))?.emailVerified === true);
    await page.goto(`${BASE}/reset-password.html?mode=verifyEmail&oobCode=${encodeURIComponent(vcode)}`);
    await page.locator("#done-step:not(.hidden)").waitFor({ timeout: 10000 });
    ok("the same verification link a second time is refused", (await page.textContent("#done-title")).trim() === "Link not valid");

    // --- Wrong-password lock: 5 within 6 hours lock the email for 6 hours ---------
    for (const who of [L, L2, M, D]) await makeUser(who, true);
    await page.goto(`${BASE}/index.html?emulator=1`);
    for (let i = 1; i <= 4; i++) ok(`wrong password ${i} of 5 still says only "${INVALID}"`, (await loginMessage(L.email, `wrong-${i}`)) === INVALID);
    const fifth = await loginMessage(L.email, "wrong-5");
    ok("the 5th wrong password locks the email", LOCKED.test(fifth), JSON.stringify(fifth));
    const rec = await getRecord(`loginLocks/${code(L.email)}`);
    ok("the lock record holds only the window, the count and the lock time (no address)",
        JSON.stringify(Object.keys(rec ?? {}).sort()) === '["fails","lockedAt","windowStart"]', JSON.stringify(rec));
    const lockedFor = rec?.lockedAt?.timestampValue ? Date.now() - Date.parse(rec.lockedAt.timestampValue) : NaN;
    ok("...locked just now", lockedFor >= 0 && lockedFor < 60000, `${lockedFor} ms ago`);
    const rightWhileLocked = await loginMessage(L.email, L.pass);
    ok("even the right password is refused while locked", LOCKED.test(rightWhileLocked), JSON.stringify(rightWhileLocked));
    ok("...and nobody is logged in", (await page.locator("#landing-screen.active").count()) === 0);
    ok("the same email in capitals is locked too", LOCKED.test(await loginMessage(L.email.toUpperCase(), L.pass)));
    await page.evaluate(() => { document.getElementById("resend-row").classList.remove("hidden"); document.getElementById("login-error").textContent = ""; });
    await page.fill("#login-email", L.email);
    await page.fill("#login-password", L.pass);
    await page.click("#resend-verification");
    await page.waitForFunction(() => document.getElementById("login-error").textContent.trim() !== ""
        || document.querySelector("#landing-screen.active"), null, { timeout: 10000 });
    const viaResend = (await page.locator("#landing-screen.active").count()) ? "(logged in)" : (await page.textContent("#login-error")).trim();
    ok('"Resend it" cannot be used to get past the lock', LOCKED.test(viaResend), JSON.stringify(viaResend));
    if (viaResend === "(logged in)") await logOut();
    await page.fill("#login-email", M.email);
    await page.fill("#login-password", M.pass);
    await page.click("#login-form button[type=submit]");
    await page.locator("#landing-screen.active").waitFor({ timeout: 10000 });
    ok("another email still logs in", true);
    await logOut();
    const nobody = `nolock.${tag}@test.local`;
    for (let i = 1; i <= 4; i++) await loginMessage(nobody, `wrong-${i}`);
    ok("an email with no account locks the same way (nothing given away)", LOCKED.test(await loginMessage(nobody, "wrong-5")));

    // A right password clears earlier wrong ones.
    for (let i = 1; i <= 3; i++) await loginMessage(M.email, `wrong-${i}`);
    await page.fill("#login-password", M.pass);
    await page.click("#login-form button[type=submit]");
    await page.locator("#landing-screen.active").waitFor({ timeout: 10000 });
    ok("after 3 wrong passwords the right one still logs in", true);
    ok("...and the wrong ones are forgotten", (await getRecord(`loginLocks/${code(M.email)}`)) === null);
    await logOut();
    const after = [];
    for (let i = 1; i <= 4; i++) after.push(await loginMessage(M.email, `again-${i}`));
    ok("so 4 new wrong ones do not lock it (the count started again)", after.every((m) => m === INVALID), JSON.stringify(after));

    // The edges of the 6 hours (the records are set back in time, as if the clock had run).
    await putRecord(`loginLocks/${code(L2.email)}`, { windowStart: hoursAgo(5.9), fails: { integerValue: "5" }, lockedAt: hoursAgo(5.9) });
    ok("5.9 hours into a lock the right password is still refused", LOCKED.test(await loginMessage(L2.email, L2.pass)));
    await putRecord(`loginLocks/${code(L2.email)}`, { windowStart: hoursAgo(6.1), fails: { integerValue: "5" }, lockedAt: hoursAgo(6.1) });
    await page.fill("#login-password", L2.pass);
    await page.click("#login-form button[type=submit]");
    await page.locator("#landing-screen.active").waitFor({ timeout: 10000 });
    ok("after 6 hours the right password logs in", true);
    ok("...and the old lock is removed", (await getRecord(`loginLocks/${code(L2.email)}`)) === null);
    await logOut();
    await putRecord(`loginLocks/${code(L2.email)}`, { windowStart: hoursAgo(6.1), fails: { integerValue: "4" }, lockedAt: { nullValue: null } });
    ok("4 wrong passwords more than 6 hours ago do not lock on the next one", (await loginMessage(L2.email, "wrong-again")) === INVALID);
    ok("...the count starts again at 1", (await getRecord(`loginLocks/${code(L2.email)}`))?.fails?.integerValue === "1");

    // "Forgot password?" unlocks.
    await page.goto(`${BASE}/reset-password.html?emulator=1&email=${encodeURIComponent(L.email)}`);
    await ask(L.email);
    await page.click("#test-mail a");
    await page.locator("#password-step:not(.hidden)").waitFor({ timeout: 10000 });
    await page.fill("#new-password", "unlocked1");
    await page.fill("#confirm-password", "unlocked1");
    await page.click("#password-form button[type=submit]");
    await page.locator("#done-step:not(.hidden)").waitFor({ timeout: 10000 });
    ok("a locked email can still set a new password", (await page.textContent("#done-title")).trim() === "Password changed");
    ok("...which removes the lock", (await getRecord(`loginLocks/${code(L.email)}`)) === null);
    await page.click("#done-login");
    await page.waitForURL((u) => u.pathname.endsWith("/index.html"));
    await page.fill("#login-password", "unlocked1");
    await page.click("#login-form button[type=submit]");
    await page.locator("#landing-screen.active").waitFor({ timeout: 10000 });
    ok("...and the new password logs in at once", true);
    await logOut();

    // --- Reset links: 3 per email address in 24 hours ------------------------------
    await page.goto(`${BASE}/reset-password.html?emulator=1`);
    const askLimited = async (email) => {
        usedEmails.add(email);
        await page.evaluate(() => { document.getElementById("request-msg").textContent = ""; });
        await page.fill("#reset-email", email);
        await page.click("#request-form button[type=submit]");
        await page.waitForFunction(() => document.getElementById("request-msg").textContent.trim() !== "", null, { timeout: 10000 });
        return { msg: (await page.textContent("#request-msg")).trim(), box: await page.locator("#test-mail").count() };
    };
    for (let i = 1; i <= 3; i++) ok(`reset request ${i} of 3 is sent`, /^If an account uses/.test((await ask(D.email)).msg));
    ok("3 reset emails exist", (await mails(D.email, "PASSWORD_RESET")).length === 3);
    const fourth = await askLimited(D.email);
    ok("the 4th within 24 hours is refused", fourth.msg === LIMITED, JSON.stringify(fourth.msg));
    ok("...no 4th email is sent", (await mails(D.email, "PASSWORD_RESET")).length === 3);
    ok("...and no test link is shown", fourth.box === 0);
    ok("the same email in capitals is refused too", (await askLimited(D.email.toUpperCase())).msg === LIMITED);
    const stranger = `nolimit.${tag}@test.local`;
    for (let i = 1; i <= 3; i++) await ask(stranger);
    ok("an email with no account hits the same limit (nothing given away)", (await askLimited(stranger)).msg === LIMITED);
    ok("another email still gets a link", /^If an account uses/.test((await ask(M.email)).msg));
    await putRecord(`resetLimits/${code(D.email)}`, { windowStart: hoursAgo(23.9), count: { integerValue: "3" } });
    ok("23.9 hours after the first link the limit still holds", (await askLimited(D.email)).msg === LIMITED);
    await putRecord(`resetLimits/${code(D.email)}`, { windowStart: hoursAgo(24.1), count: { integerValue: "3" } });
    ok("after 24 hours a new link can be sent", /^If an account uses/.test((await ask(D.email)).msg));
    ok("...and it is sent", (await mails(D.email, "PASSWORD_RESET")).length === 4);
    ok("the reset count holds no address", JSON.stringify(Object.keys((await getRecord(`resetLimits/${code(D.email)}`)) ?? {}).sort()) === '["count","windowStart"]');

    // --- Sign-up in test mode: the verify link replaces the email -----------------
    await page.goto(`${BASE}/index.html?emulator=1`);
    await page.click("#go-to-signup");
    await page.fill("#signup-name", "Signup Check");
    await page.fill("#signup-email", C.email);
    await page.fill("#signup-password", C.pass);
    await page.fill("#signup-confirm-password", C.pass);
    await page.click("#signup-form button[type=submit]");
    await page.locator("#test-mail a").waitFor({ timeout: 10000 });
    ok("after sign-up the test box offers a verify link", true);
    ok("logging in before verifying is refused", /verify/i.test(await loginMessage(C.email, C.pass)));
    await page.locator("#test-mail a").click();
    await page.locator("#test-mail", { hasText: "Email verified" }).waitFor({ timeout: 10000 });
    await page.click("#login-form button[type=submit]");
    await page.locator("#landing-screen.active").waitFor({ timeout: 10000 });
    ok("after verifying, login works", true);
    ok("the test box is gone after login", (await page.locator("#test-mail").count()) === 0);
    const eyes = await page.$$eval(".toggle-password", (els) => els.map((x) => x.textContent));
    ok("every show-password eye still shows its icon", eyes.every((t) => t === "👁️"), JSON.stringify(eyes));
    await logOut();
} catch (e) {
    bad++;
    console.log(`FAIL  ${String(e.message ?? e).split("\n")[0]}`);
} finally {
    ok("no page errors", errors.length === 0, errors.join(" | "));
    await browser.close();
    if (server) await new Promise((r) => server.close(r));
    for (const who of [A, B, C, L, L2, M, D]) {
        usedEmails.add(who.email);
        const u = await lookup(who.email).catch(() => null);
        if (u) await post(`projects/${P}/accounts:delete`, { localId: u.localId }, true);
    }
    for (const email of usedEmails)
        for (const kind of ["loginLocks", "resetLimits"])
            await fetch(`${FS}/${kind}/${code(email)}`, { method: "DELETE", headers: owner }).catch(() => {});
    console.log(bad ? `${bad} FAILED` : "all login cases pass");
    process.exitCode = bad ? 1 : 0;
}
