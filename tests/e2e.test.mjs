// End to end in a real browser (Edge) against the local Firebase emulators.
// Run: npm run test:e2e   (starts the emulators, runs this, stops them)
import { createRequire } from "node:module";
import { serve } from "./serve.mjs";

const require = createRequire("C:/Users/USER/Documents/aide/package.json");
const { chromium } = require("playwright");

const P = "demo-oyo", AUTH = "http://127.0.0.1:9099", FS = "http://127.0.0.1:8080";
const SITE = "http://localhost:5500";
let bad = 0;
const ok = (name, cond, detail = "") => { if (!cond) bad++; console.log(`${cond ? "pass" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`); };

// --- people, created straight in the emulators ---
async function makeUser(email, name) {
    const r = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "secret123", displayName: name, returnSecureToken: true }) })).json();
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts:update`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: r.localId, emailVerified: true, displayName: name }) });
    return r.localId;
}
await fetch(`${FS}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`${AUTH}/emulator/v1/projects/${P}/accounts`, { method: "DELETE" });
const ownerUid = await makeUser("owner@example.com", "Richy Owner");
await makeUser("ada@example.com", "Ada Bello");
await fetch(`${FS}/v1/projects/${P}/databases/(default)/documents/admins/${ownerUid}`, { method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ fields: { note: { stringValue: "owner" } } }) });

const server = await serve(5500);
const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
async function login(page, email, next) {
    await page.goto(`${SITE}/login.html?emulator=1&next=${encodeURIComponent(next)}`);
    await page.fill("#login-email", email);
    await page.fill("#login-password", "secret123");
    await page.click("#login-form button[type=submit]");
    await page.waitForURL((u) => u.pathname.endsWith("/" + next.split("#")[0]), { timeout: 20000 });
}

try {
    // ===== customer =====
    const cctx = await browser.newContext();
    const c = await cctx.newPage();
    c.on("pageerror", (e) => errors.push("customer: " + e.message));
    await c.goto(`${SITE}/index.html?emulator=1`);
    await c.waitForSelector("#home-services:not([aria-busy])");
    await c.goto(`${SITE}/services.html?emulator=1`);
    await c.waitForSelector("#catalogue .price-from");
    const cards = await c.$$eval("#catalogue .service-card", (els) => els.map((e) => e.querySelector("h3").textContent + " | " + e.querySelector(".price-from").textContent));
    ok("services page lists the services", cards.length === 11, `${cards.length} cards`);
    ok("fresh 5-year licence shows ₦50,000 in 2 stages", cards.some((x) => x.includes("(5 years)") && x.includes("₦50,000 in 2 stages")));
    ok("3-year renewal shows ₦22,000", cards.some((x) => x.includes("renewal (3 years)") && x.includes("₦22,000")));
    ok("passport and Oyo tax clearance are free guides, with no price", ["International passport", "Oyo State tax clearance"].every((t) => cards.some((x) => x.startsWith(t) && x.endsWith("| Free guide"))));
    await c.goto(`${SITE}/services.html#fresh-licence-5yr`);
    await c.waitForSelector("#detail:not([hidden]) .stage-block");
    const stagesText = await c.$$eval(".stage-block .sum .amt", (e) => e.map((x) => x.textContent));
    ok("fresh 5-year: stage totals ₦15,000 and ₦35,000", JSON.stringify(stagesText) === JSON.stringify(["₦15,000", "₦35,000"]), stagesText.join(", "));
    ok("not logged in: asked to log in before sending", await c.isVisible("#d-login") && !(await c.isVisible("#d-form")));

    await login(c, "ada@example.com", "services.html#renew-licence-3yr");
    await c.waitForSelector("#d-form:not(.hidden)", { timeout: 15000 });
    ok("after login the customer is back on the renewal", (await c.textContent("#d-title")).includes("renewal (3 years)"));
    await c.check('[data-addon="capture"]');
    const grand = await c.textContent(".grand");
    ok("with fresh capture the total is ₦25,000", grand.includes("₦25,000"), grand.trim().slice(0, 80));
    ok("our fee is shown separately (₦7,000)", grand.includes("our service fee ₦7,000"));
    ok("name is filled in from the account", (await c.inputValue("#r-name")) === "Ada Bello");
    await c.fill("#r-phone", "0803 123 4567");
    await c.fill("#r-note", "I live in Ogbomoso");
    await c.click("#d-form button[type=submit]");
    await c.waitForSelector("#r-flash.ok", { timeout: 15000 });
    ok("request sent", (await c.textContent("#r-flash")).includes("Request sent"));

    // Guides: we do not do these, so no price and no request form, even when logged in.
    for (const [id, host] of [["passport", "immigration.gov.ng"], ["tax-clearance", ".gov.ng"]]) {
        await c.goto(`${SITE}/services.html#${id}`);
        await c.waitForSelector("#d-guide:not([hidden]) [data-official]", { timeout: 15000 });
        const href = await c.getAttribute("#d-guide [data-official]", "href");
        ok(`${id}: a guide that sends people to the official site`, href.startsWith("https://") && new URL(href).hostname.endsWith(host) && (await c.textContent("#d-guide")).includes("We do not handle this service"), href);
        ok(`${id}: ...with no price and no request form`, (await c.isHidden("#d-request")) && (await c.$$("#d-quote *")).length === 0 && (await c.$$("#d-options *")).length === 0);
    }
    await c.goto(`${SITE}/services.html#renew-licence-3yr`);
    await c.waitForSelector("#d-form:not(.hidden)", { timeout: 15000 });
    ok("after a guide, a normal service shows its price and request form again", (await c.isVisible("#d-request")) && (await c.isHidden("#d-guide")) && (await c.$$("#d-quote .stage-block")).length > 0);

    await c.goto(`${SITE}/account.html`);
    await c.waitForSelector(".req-card");
    ok("My account shows the request as received", (await c.textContent(".req-card")).includes("Received"));
    ok("its first step is current", (await c.textContent(".steps li.now")) === "Request received");
    await c.waitForFunction(() => document.getElementById("p-phone").value !== "", null, { timeout: 5000 }).catch(() => {});
    ok("the phone from the request is remembered on the account", (await c.inputValue("#p-phone")) === "0803 123 4567");
    // An error message must stay until something replaces it (it used to vanish after 8 s).
    // The browser itself stops an empty date, so send the form past that check.
    await c.evaluate(() => document.getElementById("rem-form").dispatchEvent(new Event("submit", { cancelable: true })));
    await c.waitForSelector("#rem-flash.error");
    await c.waitForTimeout(9000);
    ok("an error message is still showing 9 s later", (await c.isVisible("#rem-flash.error"))
        && (await c.textContent("#rem-flash")) === "Choose the expiry date.");
    const in20 = new Date(Date.now() + 20 * 86400000).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
    await c.selectOption("#rem-type", "Vehicle licence");
    await c.fill("#rem-label", "My Corolla");
    await c.fill("#rem-date", in20);
    await c.click("#rem-form button[type=submit]");
    await c.waitForSelector(".rem-table tr");
    const rem = await c.textContent(".rem-table");
    ok("reminder saved with days left", /2[01] days left/.test(rem), rem.replace(/\s+/g, " ").trim().slice(0, 90));
    ok("reminder offers 'Renew with us' when close", rem.includes("Renew with us"));
    await c.goto(`${SITE}/admin.html`);
    await c.waitForFunction(() => document.getElementById("locked-msg").textContent.includes("not an admin"));
    ok("a customer cannot open the admin page", await c.isHidden("#admin"));

    // ===== owner =====
    const octx = await browser.newContext();
    const o = await octx.newPage();
    o.on("pageerror", (e) => errors.push("owner: " + e.message));
    await o.goto(`${SITE}/index.html?emulator=1`);
    await o.waitForSelector("#home-services:not([aria-busy])");
    await login(o, "owner@example.com", "admin.html");
    await o.waitForSelector("#admin:not([hidden]) .stat-card", { timeout: 20000 });
    const stats = Object.fromEntries(await o.$$eval(".stat-card", (els) => els.map((e) => [e.querySelector(".stat-label").textContent, e.querySelector(".stat-value").textContent])));
    ok("overview: 2 registered users", stats["Registered users"] === "2", stats["Registered users"]);
    ok("overview: 1 new request", stats["New requests"] === "1");
    ok("overview: 2 visitors today (each browser once, however many pages)", stats["Visitors today"] === "2", stats["Visitors today"]);
    // Counted loads so far: the customer's home, services, services#vehicle-papers (a new
    // address), the return to services after logging in and My account; the owner's home.
    // The login and admin pages count none.
    ok("overview: every page view counted (6)", stats["Page views, last 30 days"] === "6", stats["Page views, last 30 days"]);
    ok("overview: 1 paper expiring within 30 days", stats["Papers expiring in 30 days"] === "1");
    ok("overview: no earnings yet", stats["Our earnings (all)"] === "₦0");

    await o.click('.tab[data-tab="requests"]');
    await o.waitForSelector(".admin-req");
    const reqText = await o.textContent(".admin-req");
    ok("admin sees the customer's name, phone and note", reqText.includes("Ada Bello") && reqText.includes("0803 123 4567") && reqText.includes("Ogbomoso"));
    ok("WhatsApp link uses +234", (await o.getAttribute('.admin-req a[href^="https://wa.me/"]', "href")) === "https://wa.me/2348031234567");
    ok("payment form is prefilled with the stage total and our fee", (await o.inputValue('[data-pay="amount"]')) === "25000" && (await o.inputValue('[data-pay="service"]')) === "7000");
    await o.click('[data-act="pay"]');
    await o.waitForFunction(() => document.querySelector(".admin-req .badge")?.textContent === "In progress");
    ok("recording a payment moves the request to In progress", true);
    await o.selectOption('[data-act="step"]', "2");
    // Type the message straight away, while the progress save is still on its way:
    // the redraw that follows the save must not wipe it.
    await o.fill('[data-field="customerMessage"]', "Your renewal has been submitted. Capture on Monday at Ibadan.");
    await o.waitForFunction(() => document.querySelector(".admin-req .flash.ok")?.textContent === "Progress updated.");
    ok("typed text survives the redraw after a save", (await o.inputValue('[data-field="customerMessage"]')).includes("Capture on Monday"));
    await o.click('[data-act="notes"]');
    await o.waitForFunction(() => document.querySelector(".admin-req .flash.ok")?.textContent === "Messages saved.");

    await o.click('.tab[data-tab="overview"]');
    await o.waitForFunction(() => [...document.querySelectorAll(".stat-card")].some((e) => e.textContent.includes("Our earnings (all)") && e.textContent.includes("₦7,000")));
    ok("overview: earnings ₦7,000 and 1 paying customer", (await o.textContent("#stats")).includes("1Paying customers"));

    await o.click('.tab[data-tab="reminders"]');
    ok("reminders tab lists the customer's vehicle licence", (await o.textContent("#rem-list")).includes("ada@example.com") && (await o.textContent("#rem-list")).includes("Vehicle licence"));

    // Price sheet: the ₦25,000 limit, and filling a vehicle price.
    await o.click('.tab[data-tab="prices"]');
    const renew = o.locator('.svc-edit', { hasText: "Driver's licence renewal (3 years)" });
    await renew.locator("summary").click();
    const fee = renew.locator('input[data-path="services.2.stages.0.items.1.amount"]');
    await fee.fill("7000");
    await o.waitForFunction(() => document.getElementById("save-prices").disabled);
    ok("a service fee that breaks the ₦25,000 limit cannot be saved", (await o.textContent("#price-problems")).includes("problem"), await o.textContent("#price-problems"));
    ok("...and the reason is shown", (await renew.textContent()).includes("above your limit of ₦25,000"));
    await fee.fill("5000");
    await o.waitForFunction(() => !document.getElementById("save-prices").disabled);
    const veh = o.locator('.svc-edit', { hasText: "Vehicle papers renewal" });
    await veh.locator("summary").click();
    const paperCols = await veh.locator('th input[data-path^="services.4.columns."]').evaluateAll((els) => els.map((e) => e.value));
    ok("road worthiness and proof of ownership are one column on the price sheet", paperCols.filter((l) => /road worthiness/i.test(l)).length === 1 && paperCols.filter((l) => /proof of ownership/i.test(l)).length === 1 && paperCols.some((l) => /road worthiness/i.test(l) && /proof of ownership/i.test(l)), paperCols.join(" / "));
    await veh.locator('[data-cell="4|private-small|vehicle-licence"]').fill("3,000");
    await veh.locator('[data-cell="4|private-small|roadworthiness"]').fill("4000");
    await veh.locator('[data-cell="4|private-small|insurance"]').fill("5000");
    await veh.locator('input[data-path="services.4.serviceFee"]').fill("2000");
    await o.click("#save-prices");
    await o.waitForSelector("#price-flash.ok");
    ok("prices saved", true);

    // ===== customer again =====
    await c.goto(`${SITE}/account.html`);
    await c.waitForSelector(".req-card .message");
    const card = await c.textContent(".req-card");
    ok("customer sees In progress and the owner's message", card.includes("In progress") && card.includes("Capture on Monday"));
    ok("customer sees the payment", card.includes("Paid so far: ₦25,000"));
    ok("customer progress is on step 3", (await c.textContent(".steps li.now")) === "Renewal submitted");
    await c.goto(`${SITE}/services.html#vehicle-papers`);
    await c.waitForSelector("#o-row");
    await c.selectOption("#o-row", "private-small");
    const ticks = await c.$$eval("[data-col]", (els) => els.map((e) => e.closest("label").textContent.trim()));
    ok("the customer ticks road worthiness and proof of ownership as one paper", ticks.filter((t) => /road worthiness/i.test(t) && /proof of ownership/i.test(t)).length === 1 && ticks.filter((t) => /ownership/i.test(t)).length === 1, ticks.join(" | "));
    const both = await c.textContent("#d-quote");
    ok("...priced once: licence 3,000 + road worthiness and ownership 4,000 + insurance 5,000 + fee 2,000 = ₦14,000", (await c.textContent(".grand")).includes("₦14,000") && both.split("proof of ownership").length === 2, (await c.textContent(".grand")).trim().slice(0, 60));
    await c.uncheck('[data-col="roadworthiness"]');
    const vq = await c.textContent(".grand");
    ok("new vehicle prices reach the services page: ₦10,000", vq.includes("₦10,000"), vq.trim().slice(0, 60));
    await c.selectOption("#o-row", "private-mid");
    ok("an engine size with no price yet says it will be confirmed", (await c.textContent(".grand")).includes("confirm the exact price"));

    // The home page shows the same service boxes, with the same live prices.
    await c.goto(`${SITE}/index.html`);
    await c.waitForSelector("#home-services:not([aria-busy]) .price-from");
    const homeCards = await c.$$eval("#home-services .service-card", (els) => els.map((e) => e.querySelector("h3").textContent + " | " + e.querySelector(".price-from").textContent));
    ok("the home page shows every service box with its live price", JSON.stringify(homeCards.slice().sort()) === JSON.stringify(cards.slice().sort()), `${homeCards.length} boxes`);
    await c.waitForSelector("#hero-hello:not([hidden])");
    ok("...and greets the signed-in customer", (await c.textContent("#hero-hello-name")) === "Welcome back, Ada.");
    await c.click('#home-services [data-service="renew-licence-3yr"]');
    await c.waitForSelector("#detail:not([hidden]) .stage-block");
    ok("a service box opens that service", (await c.textContent("#d-title")) === "Driver's licence renewal (3 years)");

    // The CBT test still works for a logged-in user.
    await c.goto(`${SITE}/cbt.html`);
    await c.waitForFunction(() => document.getElementById("start-note").textContent.includes("30 minutes"), null, { timeout: 15000 });
    await c.click("#start-btn");
    await c.waitForSelector("#test-screen.active #options-container button, #test-screen.active .option-btn", { timeout: 10000 });
    ok("the CBT mock test still starts and shows a question", (await c.textContent("#question-text")).length > 10 && (await c.$$("#options-container button, .option-btn")).length >= 2);

    // Signed out: the home page is open to everyone, and starting the CBT asks for a
    // login first, then comes back with the chosen class.
    const sctx = await browser.newContext();
    const s = await sctx.newPage();
    s.on("pageerror", (e) => errors.push("signed out: " + e.message));
    await s.goto(`${SITE}/index.html?emulator=1`);
    await s.waitForSelector("#home-services:not([aria-busy]) .price-from");
    await s.locator("[data-login-link]:not(.hidden)").waitFor();
    ok("signed out, the home page still shows the services", (await s.$$("#home-services .service-card")).length === 11);
    ok("...with a Log in button and no greeting", (await s.isHidden("#hero-hello")) && (await s.isHidden("[data-logout-link]")));
    await s.goto(`${SITE}/cbt.html`);
    await s.waitForFunction(() => document.getElementById("start-note").textContent.includes("log in"));
    await s.click('label.radio-card:has(input[value="trailer"])');
    await s.click("#start-btn");
    const wentToLogin = await s.waitForURL((u) => u.pathname.endsWith("/login.html"), { timeout: 15000 }).then(() => true, () => false);
    ok("signed out, Start test goes to log in first (the test does not start)", wentToLogin);
    if (!wentToLogin) throw new Error("Start test did not go to log in");
    ok("...remembering the class", new URL(s.url()).searchParams.get("next") === "cbt.html#trailer", s.url());
    await s.fill("#login-email", "ada@example.com");
    await s.fill("#login-password", "secret123");
    await s.click("#login-form button[type=submit]");
    await s.waitForURL((u) => u.pathname.endsWith("/cbt.html") && u.hash === "#trailer", { timeout: 20000 });
    ok("after logging in it comes back with Truck (Class G) chosen", await s.isChecked('input[value="trailer"]'));
    await s.waitForFunction(() => document.getElementById("start-note").textContent.includes("30 minutes"));
    await s.click("#start-btn");
    await s.waitForSelector("#test-screen.active .option-btn");
    const asked = [];
    for (let i = 0; i < 40; i++) {
        asked.push(await s.textContent("#question-text"));
        if (i < 39) await s.click("#next-btn");
    }
    const pools = await s.evaluate(() => ({ car: carQuestions.map((q) => q.question), trailer: trailerQuestions.map((q) => q.question) }));
    ok("...and the test is the Class G one", asked.every((q) => pools.trailer.includes(q)) && asked.filter((q) => !pools.car.includes(q)).length === 24,
        `${asked.filter((q) => !pools.car.includes(q)).length} of 40 only in the truck questions`);
    await sctx.close();

    // Screenshots for a visual check (tests/out, not committed).
    const { mkdirSync } = await import("node:fs");
    mkdirSync("tests/out", { recursive: true });
    await c.goto(`${SITE}/services.html`); await c.waitForSelector("#catalogue .price-from");
    await c.screenshot({ path: "tests/out/services.png", fullPage: true });
    await c.goto(`${SITE}/services.html#fresh-licence-5yr`); await c.waitForSelector("#detail:not([hidden]) .stage-block");
    await c.screenshot({ path: "tests/out/fresh-licence.png", fullPage: true });
    await o.click('.tab[data-tab="overview"]'); await o.waitForTimeout(500);
    await o.screenshot({ path: "tests/out/admin-overview.png", fullPage: true });
    await o.click('.tab[data-tab="requests"]'); await o.waitForSelector(".admin-req");
    await o.screenshot({ path: "tests/out/admin-requests.png", fullPage: true });
    const phone = await cctx.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${SITE}/account.html?emulator=1`); await phone.waitForSelector(".req-card");
    await phone.screenshot({ path: "tests/out/account-phone.png", fullPage: true });
    await c.goto(`${SITE}/services.html#passport`); await c.waitForSelector("#d-guide:not([hidden]) [data-official]");
    await c.evaluate(() => window.scrollTo(0, 0));
    await c.screenshot({ path: "tests/out/guide-passport.png", fullPage: true });
    await phone.goto(`${SITE}/services.html?emulator=1#tax-clearance`); await phone.waitForSelector("#d-guide:not([hidden]) [data-official]");
    await phone.evaluate(() => window.scrollTo(0, 0));
    await phone.screenshot({ path: "tests/out/guide-tax-phone.png", fullPage: true });
} catch (e) {
    bad++;
    console.log("FAIL  test stopped: " + e.message.split("\n")[0]);
} finally {
    ok("no script errors in the pages", errors.length === 0, errors.join(" | ").slice(0, 300));
    await browser.close();
    server.close();
}
console.log(bad ? `${bad} FAILED` : "all browser cases pass");
process.exit(bad ? 1 : 0);
