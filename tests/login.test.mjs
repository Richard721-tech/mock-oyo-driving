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
const D = { email: `limit.${tag}@test.local`, pass: "limit123" };        // asks for many reset links
const L3 = { email: `elsewhere.${tag}@test.local`, pass: "lock1234" };   // locked, then resets on Firebase's own page
const L4 = { email: `before.${tag}@test.local`, pass: "lock1234" };      // changes the password before the lock starts
const INVALID = "Invalid email or password.";
const DEVICE = /^Too many failed logins for different accounts on this device\. Logging in from this device is blocked until \d{1,2}:\d{2} [ap]m( tomorrow)?\.$/;
const LOCKED = /^Too many wrong passwords\. Logging in with this email is locked until \d{1,2}:\d{2} [ap]m( tomorrow)?\. To unlock it now, set a new password with "Forgot password\?"\.$/;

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
// A password reset done away from this website, as on Firebase's own reset page: ask for
// the email, then use the code from its link directly.
async function resetElsewhere(email, newPassword) {
    await post("accounts:sendOobCode?key=x", { requestType: "PASSWORD_RESET", email });
    const r = await post("accounts:resetPassword?key=x", { oobCode: (await mails(email, "PASSWORD_RESET")).at(-1)?.oobCode, newPassword });
    if (!r.email) throw new Error(`could not reset ${email}: ${JSON.stringify(r)}`);
}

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

// Logged in: the page says so and then leaves for the home page, sometimes before the
// welcome can be seen, so either one counts.
function loggedIn(p = page, timeout = 15000) {
    const seen = p.locator("#welcome-screen.active").waitFor({ timeout });
    const left = p.waitForURL((u) => u.pathname.endsWith("/index.html"), { timeout });
    seen.catch(() => {}); left.catch(() => {});
    return Promise.any([seen, left]);
}
// Wait for a message under the login form, or for the page to log in (which a locked
// email or a blocked device must never do), and return the message.
async function answer(p) {
    const said = p.locator("#login-error:not(:empty)").waitFor({ timeout: 10000 }).then(() => "message");
    said.catch(() => {});
    if ((await Promise.any([said, loggedIn(p, 10000).then(() => "in")])) === "in") { await logOut(p); return "(logged in)"; }
    return (await p.textContent("#login-error")).trim();
}
// Type into the login form of tab p and return the message it shows.
async function tryLogin(p, email, pass) {
    usedEmails.add(email);
    await p.evaluate(() => { document.getElementById("login-error").textContent = ""; });
    await p.fill("#login-email", email);
    await p.fill("#login-password", pass);
    await p.click("#login-form button[type=submit]");
    return answer(p);
}
// The same in the main tab, which first forgets its device record so the tests of each
// email's lock are not held up by the block on this device (those tests use tabs of
// their own).
async function loginMessage(email, pass) {
    await page.evaluate(() => localStorage.removeItem("oyoLoginGuard"));
    return tryLogin(page, email, pass);
}
// Use "Resend it" with an email and password typed in the login form of tab p.
async function resendMessage(p, email, pass) {
    usedEmails.add(email);
    await p.evaluate(() => { document.getElementById("resend-row").classList.remove("hidden"); document.getElementById("login-error").textContent = ""; });
    await p.fill("#login-email", email);
    await p.fill("#login-password", pass);
    await p.click("#resend-verification");
    return answer(p);
}
// Logging in leaves for the home page: log out there and come back to the login page.
async function logOut(p = page) {
    await p.waitForURL((u) => u.pathname.endsWith("/index.html"), { timeout: 15000 });
    await p.locator("[data-logout-link]:not(.hidden)").waitFor({ timeout: 10000 });
    const reloaded = p.waitForEvent("load");
    await p.click("[data-logout-link]");
    await reloaded;
    await p.goto(`${BASE}/login.html?emulator=1`);
    await p.locator("#login-screen.active").waitFor({ timeout: 10000 });
}

try {
    await makeUser(A, true);

    // --- Wrong logins all read the same -------------------------------------------
    await page.goto(`${BASE}/login.html?emulator=1`);
    ok("wrong password", (await loginMessage(A.email, "not-it-1")) === INVALID);
    // It once vanished after 6 s, which on a slow connection read as "nothing happened".
    await page.waitForTimeout(7000);
    ok("...and the message is still showing 7 s later", (await page.isVisible("#login-error"))
        && (await page.textContent("#login-error")).trim() === INVALID);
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
    await page.waitForURL((u) => u.pathname.endsWith("/login.html"));
    ok("Go to log in fills in the email", (await page.inputValue("#login-email")) === A.email);
    ok("the old password no longer works", (await loginMessage(A.email, A.pass)) === INVALID);
    await page.fill("#login-password", "second123");
    await page.click("#login-form button[type=submit]");
    await loggedIn();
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
    for (const who of [L, L2, L3, L4, M, D]) await makeUser(who, true);
    await page.goto(`${BASE}/login.html?emulator=1`);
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
    ok("...and nobody is logged in", (await page.locator("#welcome-screen.active").count()) === 0 && page.url().includes("/login.html"));
    ok("the same email in capitals is locked too", LOCKED.test(await loginMessage(L.email.toUpperCase(), L.pass)));
    const viaResend = await resendMessage(page, L.email, L.pass);
    ok('"Resend it" cannot be used to get past the lock', LOCKED.test(viaResend), JSON.stringify(viaResend));
    await page.fill("#login-email", M.email);
    await page.fill("#login-password", M.pass);
    await page.click("#login-form button[type=submit]");
    await loggedIn();
    ok("another email still logs in", true);
    await logOut();
    const nobody = `nolock.${tag}@test.local`;
    for (let i = 1; i <= 4; i++) await loginMessage(nobody, `wrong-${i}`);
    ok("an email with no account locks the same way (nothing given away)", LOCKED.test(await loginMessage(nobody, "wrong-5")));
    await makeUser({ email: nobody, pass: "nobody123" }, true);
    ok("...and whoever opens an account with it afterwards can log in", (await loginMessage(nobody, "nobody123")) === "(logged in)");

    // A right password clears earlier wrong ones.
    for (let i = 1; i <= 3; i++) await loginMessage(M.email, `wrong-${i}`);
    await page.fill("#login-password", M.pass);
    await page.click("#login-form button[type=submit]");
    await loggedIn();
    ok("after 3 wrong passwords the right one still logs in", true);
    ok("...and the wrong ones are forgotten", (await getRecord(`loginLocks/${code(M.email)}`)) === null);
    await logOut();
    const after = [];
    for (let i = 1; i <= 4; i++) after.push(await loginMessage(M.email, `again-${i}`));
    ok("so 4 new wrong ones do not lock it (the count started again)", after.every((m) => m === INVALID), JSON.stringify(after));

    // The edges of the 6 hours (the records are set back in time, as if the clock had run).
    // The account's password is newer than these made-up locks, so a wrong password probes them.
    await putRecord(`loginLocks/${code(L2.email)}`, { windowStart: hoursAgo(5.9), fails: { integerValue: "5" }, lockedAt: hoursAgo(5.9) });
    ok("5.9 hours into a lock a wrong password still gets the lock message", LOCKED.test(await loginMessage(L2.email, "wrong-6")));
    ok("...and is not counted", (await getRecord(`loginLocks/${code(L2.email)}`))?.fails?.integerValue === "5");
    await putRecord(`loginLocks/${code(L2.email)}`, { windowStart: hoursAgo(6.1), fails: { integerValue: "5" }, lockedAt: hoursAgo(6.1) });
    await page.fill("#login-password", L2.pass);
    await page.click("#login-form button[type=submit]");
    await loggedIn();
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
    await page.waitForURL((u) => u.pathname.endsWith("/login.html"));
    await page.fill("#login-password", "unlocked1");
    await page.click("#login-form button[type=submit]");
    await loggedIn();
    ok("...and the new password logs in at once", true);
    await logOut();

    // A new password set on Firebase's own reset page unlocks too.
    for (let i = 1; i <= 4; i++) await loginMessage(L3.email, `wrong-${i}`);
    ok("a third email is locked", LOCKED.test(await loginMessage(L3.email, "wrong-5")));
    await resetElsewhere(L3.email, "elsewhere1");
    ok("after a reset on Firebase's own page the old password gets the lock message", LOCKED.test(await loginMessage(L3.email, L3.pass)));
    ok("...a wrong one too", LOCKED.test(await loginMessage(L3.email, "wrong-6")));
    ok("...and neither is counted", (await getRecord(`loginLocks/${code(L3.email)}`))?.fails?.integerValue === "5");
    ok("the new password logs in", (await loginMessage(L3.email, "elsewhere1")) === "(logged in)");
    ok("...and removes the lock", (await getRecord(`loginLocks/${code(L3.email)}`)) === null);

    // A password changed before the lock began does not unlock it.
    for (let i = 1; i <= 2; i++) await loginMessage(L4.email, `wrong-${i}`);
    await resetElsewhere(L4.email, "before123");
    for (let i = 3; i <= 4; i++) await loginMessage(L4.email, `wrong-${i}`);
    ok("5 wrong passwords lock even with a reset in between", LOCKED.test(await loginMessage(L4.email, "wrong-5")));
    ok("a password set before the lock began is refused while locked", LOCKED.test(await loginMessage(L4.email, "before123")));
    ok("...and nobody is logged in", (await page.locator("#welcome-screen.active").count()) === 0 && page.url().includes("/login.html"));

    // --- One device trying several emails: 3 emails with wrong passwords in 10 hours ---
    const newDevice = async () => {
        const p = await (await browser.newContext()).newPage();
        p.on("pageerror", (e) => errors.push(e.message));
        await p.goto(`${BASE}/login.html?emulator=1`);
        return p;
    };
    const guard = async (p) => JSON.parse((await p.evaluate(() => localStorage.getItem("oyoLoginGuard"))) ?? "null");
    const g = (n) => `guess${n}.${tag}@test.local`;
    const dev = await newDevice();
    ok("one device: a wrong password for a first email", (await tryLogin(dev, g(1), "guess-1")) === INVALID);
    ok("...for a second email", (await tryLogin(dev, D.email, "guess-1")) === INVALID);
    const again = [await tryLogin(dev, g(1), "guess-2"), await tryLogin(dev, D.email, "guess-2")];
    ok("...more for those two still read only as wrong", again.every((m) => m === INVALID), JSON.stringify(again));
    const third = await tryLogin(dev, g(2), "guess-1");
    ok("a wrong password for a third email blocks the device", DEVICE.test(third), JSON.stringify(third));
    ok("...and still counts towards that email's own lock", (await getRecord(`loginLocks/${code(g(2))}`))?.fails?.integerValue === "1");
    const left = (await guard(dev))?.until - Date.now();
    ok("...for 10 hours", Math.abs(left - 10 * 3600000) < 120000, `${(left / 3600000).toFixed(3)} h`);
    ok("...and the device record holds no email address", !JSON.stringify(await guard(dev)).includes("@"));
    ok("while blocked, the right password of another account is refused", DEVICE.test(await tryLogin(dev, M.email, M.pass)));
    ok("...and nobody is logged in", (await dev.locator("#welcome-screen.active").count()) === 0 && dev.url().includes("/login.html"));
    ok('...and "Resend it" is refused too', DEVICE.test(await resendMessage(dev, M.email, M.pass)));
    ok("a wrong password for a fourth email is refused the same way", DEVICE.test(await tryLogin(dev, g(6), "guess-1")));
    ok("...without even being tried (nothing is counted for it)", (await getRecord(`loginLocks/${code(g(6))}`)) === null);
    const other = await newDevice();
    ok("another device still logs in with that account", (await tryLogin(other, M.email, M.pass)) === "(logged in)");
    await other.context().close();
    await dev.evaluate(() => {
        const g = JSON.parse(localStorage.getItem("oyoLoginGuard"));
        localStorage.setItem("oyoLoginGuard", JSON.stringify({ ...g, until: Date.now() - 1000 }));
    });
    ok("when the 10 hours are over the blocked device logs in again", (await tryLogin(dev, M.email, M.pass)) === "(logged in)");
    await dev.context().close();
    const dev2 = await newDevice();
    const typos = [await tryLogin(dev2, `typo1.${tag}`, "x1"), await tryLogin(dev2, `typo2.${tag}`, "x2"), await tryLogin(dev2, `typo3.${tag}`, "x3")];
    ok("three mistyped addresses (no @) do not block the device", typos.every((m) => m === INVALID), JSON.stringify(typos));
    await tryLogin(dev2, g(3), "guess-1");
    await tryLogin(dev2, D.email, "guess-3");
    ok("a right password after wrong ones logs in", (await tryLogin(dev2, D.email, D.pass)) === "(logged in)");
    ok("...and that email no longer counts towards the device block", (await tryLogin(dev2, g(4), "guess-1")) === INVALID);
    ok("...while the other email still does", DEVICE.test(await tryLogin(dev2, g(5), "guess-1")));
    await dev2.context().close();

    // --- Reset links are not limited ------------------------------------------------
    await page.goto(`${BASE}/reset-password.html?emulator=1`);
    for (let i = 1; i <= 5; i++) ok(`reset request ${i} for the same email is sent`, /^If an account uses/.test((await ask(D.email)).msg));
    ok("...and 5 reset emails exist", (await mails(D.email, "PASSWORD_RESET")).length === 5);
    ok("nothing about the requests is stored", (await getRecord(`resetLimits/${code(D.email)}`)) === null);

    // --- Sign-up in test mode: the verify link replaces the email -----------------
    await page.goto(`${BASE}/login.html?emulator=1`);
    const eyes = await page.$$eval(".toggle-password", (els) => els.map((x) => x.textContent));
    ok("every show-password eye shows its icon", eyes.length === 3 && eyes.every((t) => t === "👁️"), JSON.stringify(eyes));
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
    await loggedIn();
    ok("after verifying, login works", true);
    await page.waitForURL((u) => u.pathname.endsWith("/index.html"), { timeout: 15000 });
    ok("...and with no page to go back to, it goes to the home page", true);
    await logOut();
} catch (e) {
    bad++;
    console.log(`FAIL  ${String(e.message ?? e).split("\n")[0]}`);
} finally {
    ok("no page errors", errors.length === 0, errors.join(" | "));
    await browser.close();
    if (server) await new Promise((r) => server.close(r));
    for (const who of [A, B, C, L, L2, L3, L4, M, D]) usedEmails.add(who.email);
    for (const email of usedEmails) {
        const u = await lookup(email).catch(() => null);
        if (u) await post(`projects/${P}/accounts:delete`, { localId: u.localId }, true);
        await fetch(`${FS}/loginLocks/${code(email)}`, { method: "DELETE", headers: owner }).catch(() => {});
    }
    console.log(bad ? `${bad} FAILED` : "all login cases pass");
    process.exitCode = bad ? 1 : 0;
}
