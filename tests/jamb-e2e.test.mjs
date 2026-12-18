// The JAMB UTME mock page in a real browser (Edge) against the local Firebase emulators:
// practice without an account, the full mock behind a free account, answering by mouse and
// keyboard, the score out of 400, the review, carrying on after a reload, and the clock.
// Run: npm run test:jamb-e2e   (starts the emulators, runs this, stops them)
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { serve } from "./serve.mjs";

const require = createRequire("C:/Users/USER/Documents/aide/package.json");
const { chromium } = require("playwright");

const P = "demo-oyo", AUTH = "http://127.0.0.1:9099", FS = "http://127.0.0.1:8080";
const SITE = "http://localhost:5500";
let bad = 0;
const ok = (name, cond, detail = "") => { if (!cond) bad++; console.log(`${cond ? "pass" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`); };
mkdirSync("tests/out", { recursive: true });

await fetch(`${FS}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: "DELETE" });
await fetch(`${AUTH}/emulator/v1/projects/${P}/accounts`, { method: "DELETE" });
{
    const r = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "tolu@example.com", password: "secret123", displayName: "Tolu Ade", returnSecureToken: true }) })).json();
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts:update`, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer owner" }, body: JSON.stringify({ localId: r.localId, emailVerified: true }) });
}

const server = await serve(5500);
const browser = await chromium.launch({ channel: "msedge", headless: true });
const errors = [];
const SAVED = "sorted9ja-jamb-attempt";

// What the page shows now, read from the screen.
const text = (p, sel) => p.$eval(sel, (e) => e.textContent.replace(/\s+/g, " ").trim());
const tabs = (p) => p.$$eval(".subject-tab", (b) => b.map((x) => x.textContent.replace(/\s+/g, " ").trim()));
const meta = (p) => text(p, "#j-meta");
const answeredCount = (p) => p.evaluate((k) => Object.keys(JSON.parse(localStorage.getItem(k))?.answers ?? {}).length, SAVED);

// The letter of the right answer to the question on screen, worked out from the saved attempt
// and the question bank, plus whether that letter's button shows the bank's right answer.
const right = (p) => p.evaluate(async (key) => {
    const a = JSON.parse(localStorage.getItem(key));
    const s = [...document.querySelectorAll(".subject-tab")].findIndex((b) => b.classList.contains("active"));
    const i = Number(/Question (\d+) of/.exec(document.getElementById("j-meta").textContent)[1]) - 1;
    const sec = a.sections[s];
    const { subject } = await import("./js/jamb-core.js");
    const bank = (await import(`./js/jamb-bank/${subject(sec.subject).file}.js`)).default;
    const q = bank.find((x) => x.id === sec.ids[i]);
    const k = sec.orders[i].indexOf(q.answer);
    const button = document.querySelectorAll("#j-options .option-btn")[k];
    const shownText = button.textContent.slice(1).replace(/\s+/g, " ").trim();
    return { letter: "ABCD"[k], wrong: "ABCD"[(k + 1) % 4], matches: shownText === q.options[q.answer].replace(/\*\*/g, "").replace(/\s+/g, " ").trim() };
}, SAVED);

async function choosePractice(p, subjectId, size = 20) {
    await p.click('label.radio-card:has(input[name="mode"][value="practice"])');
    await p.click(`label.pick:has(input[name="practice-subject"][value="${subjectId}"])`);
    await p.click(`label.pick:has(input[name="practice-size"][value="${size}"])`);
}
async function start(p) {
    await p.click("#j-start");
    await p.waitForSelector("#exam-screen.active #j-options .option-btn");
}
// Sets the saved attempt's end time (the clock is the computer's clock, so this is what a
// student coming back after some time would find).
const endIn = (p, ms) => p.evaluate(([k, ms]) => { const a = JSON.parse(localStorage.getItem(k)); a.endsAt = Date.now() + ms; localStorage.setItem(k, JSON.stringify(a)); }, [SAVED, ms]);

try {
    // ===== The rest of the site points to it =====
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push("practice: " + e.message));
    await p.goto(`${SITE}/index.html?emulator=1`);
    ok("the home page has a JAMB mock card", (await p.$$('a.feature-card[href="jamb.html"]')).length === 1);
    ok("the home menu links to the JAMB mock", (await p.$$('nav a[href="jamb.html"], header a[href="jamb.html"]')).length >= 1);
    await p.goto(`${SITE}/services.html?emulator=1`);
    const practiceCards = await p.$$eval("#exam-practice [data-practice]", (els) => els.map((e) => e.dataset.practice + " " + e.getAttribute("href") + " " + e.querySelector(".price-from").textContent.trim()));
    ok("services page lists JAMB and driving CBT practice, both free", practiceCards.join("|") === "jamb jamb.html Free|cbt cbt.html Free", practiceCards.join("|"));

    // ===== One subject, no account needed =====
    await p.goto(`${SITE}/jamb.html?emulator=1`);
    await p.waitForSelector("#j-info p");
    ok("the JAMB page is marked as the current page in the menu", (await p.$$('a.current[href="jamb.html"], a[aria-current="page"][href="jamb.html"]')).length >= 1);
    ok("the full mock offers Use of English (fixed) and five subjects", (await p.$$("#mock-subjects .pick.fixed input:checked:disabled")).length === 1 && (await p.$$('input[name="mock-subject"]')).length === 5);
    await choosePractice(p, "physics", 20);
    ok("practice shows its own choices and hides the mock's", await p.isVisible("#practice-opts") && !(await p.isVisible("#mock-opts")));
    const pInfo = await text(p, "#j-info");
    ok("20 physics questions take 14 minutes, scored out of 100", /20 questions/.test(pInfo) && /14 minutes/.test(pInfo) && /out of 100/.test(pInfo), pInfo);
    await start(p);
    ok("practice starts without logging in", new URL(p.url()).pathname.endsWith("/jamb.html"));
    ok("one subject tab: Physics 0/20", (await tabs(p)).join("|") === "Physics 0/20", (await tabs(p)).join("|"));
    ok("the clock starts at 14 minutes", /^1[34]:\d\d$/.test(await text(p, "#j-timer")), await text(p, "#j-timer"));
    ok("Previous is off on the first question", await p.isDisabled("#j-prev"));

    let allMatch = true;
    for (let i = 0; i < 20; i++) {
        const r = await right(p);
        allMatch &&= r.matches;
        if (i % 2) { await p.keyboard.press(r.letter.toLowerCase()); await p.keyboard.press(i % 4 === 1 ? "n" : "ArrowRight"); }
        else { await p.click(`#j-options [data-opt="${"ABCD".indexOf(r.letter)}"]`); if (i < 19) await p.click("#j-next"); }
    }
    ok("each right answer is shown under the letter the page marks right (options are shuffled)", allMatch);
    ok("all 20 answered (mouse and keyboard)", (await tabs(p))[0] === "Physics 20/20" && await answeredCount(p) === 20, (await tabs(p))[0]);
    ok("Next is off on the last question", await p.isDisabled("#j-next"));
    await p.keyboard.press("p");
    ok("P goes back a question", (await meta(p)).includes("Question 19 of 20"), await meta(p));
    await p.keyboard.press("s");
    await p.waitForSelector("#j-confirm[open]");
    ok("submitting asks first, saying all are answered", (await text(p, "#j-confirm-text")) === "You have answered all 20 questions. Submit now?", await text(p, "#j-confirm-text"));
    await p.click("#j-confirm-yes");
    await p.waitForSelector("#result-screen.active");
    ok("all right scores 100 / 100", (await text(p, "#r-total")) === "100" && (await text(p, "#r-outof")) === "/ 100");
    ok("the subject line reads Physics, 20 of 20, 100", (await text(p, "#r-parts")).replace(/\s/g, "") === "Physics20of20100", await text(p, "#r-parts"));
    ok("practice result does not quote university cut-offs", !(await text(p, "#r-message")).includes("LAUTECH"));
    ok("only-wrong review says all correct", (await p.$$("#r-review .review-question")).length === 0 && (await text(p, "#r-review")).includes("All correct."), await text(p, "#r-review"));
    await p.click("#r-only-wrong");
    ok("the full review lists all 20 with the right answer and an explanation", (await p.$$("#r-review .review-question")).length === 20 && (await p.$$("#r-review .rq-answer.correct")).length === 20 && (await p.$$("#r-review .rq-explain")).length === 20);
    ok("the finished attempt is no longer saved", await p.evaluate((k) => localStorage.getItem(k), SAVED) === null);
    await p.click("#r-back");
    ok("earlier scores are listed", /Physics\s*100 \/ 100/.test(await text(p, "#history-list")), await text(p, "#history-list"));

    // ===== Carrying on after a reload =====
    await choosePractice(p, "chemistry", 20);
    await start(p);
    const c1 = await right(p);
    await p.keyboard.press(c1.letter.toLowerCase());
    await p.keyboard.press("n");
    const c2 = await right(p);
    await p.keyboard.press(c2.wrong.toLowerCase());
    await p.reload();
    await p.waitForSelector("#resume:not(.hidden)");
    const resumeText = await text(p, "#resume-text");
    ok("after a reload the page offers to carry on", /Chemistry practice in progress, with 1[34] minutes left/.test(resumeText), resumeText);
    await p.click("#resume-btn");
    await p.waitForSelector("#exam-screen.active #j-options .option-btn");
    ok("carrying on keeps both answers", (await tabs(p))[0] === "Chemistry 2/20" && (await p.$$("#j-palette .nav-btn.answered")).length === 2, (await tabs(p))[0]);
    ok("the first answer is still selected", (await p.$$("#j-options .option-btn.selected")).length === 1 && (await p.$eval("#j-options .option-btn.selected .option-marker", (e) => e.textContent)) === c1.letter);
    await p.click("#j-submit");
    await p.waitForSelector("#j-confirm[open]");
    ok("the confirm counts what is still unanswered", (await text(p, "#j-confirm-text")).startsWith("You have answered 2 of 20 questions."), await text(p, "#j-confirm-text"));
    await p.click("#j-confirm-no");
    await p.keyboard.press("c");
    ok("keys still work after closing the confirm, and an answer can be changed", await answeredCount(p) === 2 && (await p.$eval("#j-options .option-btn.selected .option-marker", (e) => e.textContent)) === "C");
    await p.keyboard.press(c1.letter.toLowerCase());
    await p.keyboard.press("s");
    await p.waitForSelector("#j-confirm[open]");
    await p.keyboard.press(c1.wrong.toLowerCase());
    ok("answer keys do nothing while the confirm is open", await answeredCount(p) === 2 && (await p.$eval("#j-options .option-btn.selected .option-marker", (e) => e.textContent)) === c1.letter);
    await p.click("#j-confirm-yes");
    await p.waitForSelector("#result-screen.active");
    ok("1 right of 20 scores 5 / 100", (await text(p, "#r-total")) === "5", await text(p, "#r-total"));
    ok("only-wrong review shows the wrong one and the 18 skipped", (await p.$$("#r-review .review-question")).length === 19
        && (await p.$$eval("#r-review .rq-answer.wrong", (e) => e.map((x) => x.textContent))).filter((t) => t === "You did not answer.").length === 18
        && (await p.$$eval("#r-review .rq-answer.wrong", (e) => e.map((x) => x.textContent))).filter((t) => t.startsWith("Your answer:")).length === 1);
    await p.click("#r-back");

    // ===== Starting again throws the unfinished attempt away =====
    await choosePractice(p, "economics", 20);
    await start(p);
    await p.keyboard.press("a");
    await p.reload();
    await p.waitForSelector("#resume:not(.hidden)");
    await p.click("#discard-btn");
    ok("Start again forgets the unfinished attempt", await p.isHidden("#resume") && await p.evaluate((k) => localStorage.getItem(k), SAVED) === null);
    await p.reload();
    await p.waitForSelector("#j-info p");
    ok("and it is not offered again", await p.isHidden("#resume"));

    // ===== The clock =====
    await choosePractice(p, "biology", 20);
    await start(p);
    const b1 = await right(p);
    await p.keyboard.press(b1.letter.toLowerCase());
    await endIn(p, -1000);
    await p.reload();
    await p.waitForSelector("#result-screen.active");
    ok("time that ran out while away ends the attempt", (await text(p, "#r-title")) === "Your time ran out while you were away");
    ok("and it is scored with the answers given (1 right: 5 / 100)", (await text(p, "#r-total")) === "5");
    await p.click("#r-back");

    await choosePractice(p, "economics", 20);
    await start(p);
    await endIn(p, 4 * 60000);
    await p.reload();
    await p.waitForSelector("#resume:not(.hidden)");
    await p.click("#resume-btn");
    await p.waitForSelector("#exam-screen.active");
    ok("under 5 minutes left the clock warns", await p.$eval("#j-timer-box", (e) => e.classList.contains("warning")) && /^[34]:\d\d$/.test(await text(p, "#j-timer")), await text(p, "#j-timer"));
    await endIn(p, 8000);
    await p.reload();
    await p.waitForSelector("#resume:not(.hidden)");
    ok("one minute left reads as one minute (an Economics practice)", (await text(p, "#resume-text")).startsWith("You have an Economics practice in progress, with 1 minute left."), await text(p, "#resume-text"));
    await p.click("#resume-btn");
    await p.waitForSelector("#result-screen.active", { timeout: 20000 });
    ok("at zero the test hands itself in", (await text(p, "#r-title")) === "Time is up" && (await text(p, "#r-outof")) === "/ 100");
    await p.click("#r-back");
    await ctx.close();

    // ===== The full mock needs a free account =====
    const mctx = await browser.newContext();
    const m = await mctx.newPage();
    m.on("pageerror", (e) => errors.push("mock: " + e.message));
    await m.goto(`${SITE}/jamb.html?emulator=1`);
    await m.waitForSelector("#j-info p");
    const tick = (id) => m.click(`label.pick:has(input[name="mock-subject"][value="${id}"])`);
    await tick("physics");
    await tick("chemistry");
    ok("two subjects: asks for a third", (await text(m, "#j-note")) === "Choose 3 subjects (2 chosen so far).", await text(m, "#j-note"));
    await m.click("#j-start");
    ok("starting with two subjects is refused", await m.isVisible("#landing-screen") && /3/.test(await text(m, "#j-note")) && new URL(m.url()).pathname.endsWith("/jamb.html"));
    await tick("biology");
    const disabled = await m.$$eval('input[name="mock-subject"]:disabled', (e) => e.map((x) => x.value).sort().join(","));
    ok("with three ticked the other two wait", disabled === "economics,mathematics", disabled);
    const mInfo = await text(m, "#j-info");
    ok("the mock is 180 questions in 2 hours, out of 400", /180 questions/.test(mInfo) && /2 hours/.test(mInfo) && /out of 400/.test(mInfo), mInfo);
    await m.waitForFunction(() => document.getElementById("j-note").textContent.includes("log in"));
    await m.click("#j-start");
    await m.waitForURL((u) => u.pathname.endsWith("/login.html"));
    ok("the mock sends a visitor to log in, coming back to the same subjects", new URL(m.url()).searchParams.get("next") === "jamb.html#mock-physics-chemistry-biology", new URL(m.url()).searchParams.get("next"));
    await m.fill("#login-email", "tolu@example.com");
    await m.fill("#login-password", "secret123");
    await m.click("#login-form button[type=submit]");
    await m.waitForURL((u) => u.pathname.endsWith("/jamb.html"), { timeout: 20000 });
    await m.waitForSelector("#j-info p");
    const back = await m.$$eval('input[name="mock-subject"]:checked', (e) => e.map((x) => x.value).sort().join(","));
    ok("after logging in the three subjects are still ticked", back === "biology,chemistry,physics", back);
    await m.waitForFunction(() => document.getElementById("j-note").textContent.includes("start when"));
    await start(m);
    ok("four subject tabs, English first: 60 + 40 + 40 + 40", (await tabs(m)).join("|") === "Use of English 0/60|Physics 0/40|Chemistry 0/40|Biology 0/40", (await tabs(m)).join("|"));
    ok("the clock starts at 2 hours", /^(2:00:00|1:59:\d\d)$/.test(await text(m, "#j-timer")), await text(m, "#j-timer"));
    ok("English opens on a comprehension passage", await m.isVisible("#j-passage") && (await text(m, "#j-passage-text")).split(" ").length > 120);

    // Underlined words: find an English question marked **word** and look at it.
    const marked = await m.evaluate(async (k) => {
        const a = JSON.parse(localStorage.getItem(k));
        const bank = (await import("./js/jamb-bank/english.js")).default;
        return a.sections[0].ids.findIndex((id) => bank.find((q) => q.id === id).q.includes("**"));
    }, SAVED);
    if (marked >= 0) {
        await m.click(`#j-palette [data-q="${marked}"]`);
        ok("a word marked in the bank is shown underlined", (await m.$$("#j-question u strong")).length >= 1 && !(await text(m, "#j-question")).includes("**"));
        await m.click('#j-palette [data-q="0"]');
    } else ok("the English section has an underlined-word question", false);

    for (let i = 0; i < 3; i++) { const r = await right(m); await m.keyboard.press(r.letter.toLowerCase()); await m.keyboard.press("n"); }
    const e4 = await right(m);
    await m.keyboard.press(e4.wrong.toLowerCase());
    await m.click('.subject-tab[data-sec="1"]');
    ok("the Physics tab opens Physics question 1", (await meta(m)) === "Physics · Question 1 of 40", await meta(m));
    const p1 = await right(m);
    await m.click(`#j-options [data-opt="${"ABCD".indexOf(p1.letter)}"]`);
    await m.keyboard.press("ArrowLeft");
    ok("going back from Physics 1 lands on English 60", (await meta(m)) === "Use of English · Question 60 of 60" && (await text(m, "#j-next")) === "Next subject", await meta(m));
    await m.keyboard.press("ArrowRight");
    ok("and forward again to Physics 1", (await meta(m)) === "Physics · Question 1 of 40");
    ok("tabs count answers per subject", (await tabs(m)).join("|") === "Use of English 4/60|Physics 1/40|Chemistry 0/40|Biology 0/40", (await tabs(m)).join("|"));
    await m.keyboard.press("s");
    await m.waitForSelector("#j-confirm[open]");
    ok("the confirm counts 5 of 180", (await text(m, "#j-confirm-text")).startsWith("You have answered 5 of 180 questions."), await text(m, "#j-confirm-text"));
    await m.click("#j-confirm-yes");
    await m.waitForSelector("#result-screen.active");
    // English 3 of 60 = 5, Physics 1 of 40 = 2.5 -> 3, the rest 0: 8 of 400.
    ok("the mock is scored per subject out of 100 and added up to 400", (await text(m, "#r-total")) === "8" && (await text(m, "#r-outof")) === "/ 400", (await text(m, "#r-total")) + " " + (await text(m, "#r-outof")));
    const rows = await m.$$eval("#r-parts tr", (r) => r.map((x) => [...x.cells].map((c) => c.textContent.trim()).join(" | ")));
    ok("each subject's line", rows.join(" / ") === "Use of English | 3 of 60 | 5 / Physics | 1 of 40 | 3 / Chemistry | 0 of 40 | 0 / Biology | 0 of 40 | 0", rows.join(" / "));
    ok("the mock result gives the 2025 screening marks", (await text(m, "#r-message")).includes("UI screened candidates with 200 or more and LAUTECH with 170 or more"));
    ok("the review is grouped by subject", (await m.$$eval("#r-review .rq-subject", (h) => h.map((x) => x.textContent).join("|"))) === "Use of English|Physics|Chemistry|Biology");
    await m.click("#r-back");
    ok("the history names the mock's subjects", /Full mock \(Physics, Chemistry, Biology\)\s*8 \/ 400/.test(await text(m, "#history-list")), await text(m, "#history-list"));

    // ===== On a phone =====
    const phone = await browser.newPage({ viewport: { width: 375, height: 760 }, deviceScaleFactor: 2 });
    phone.on("pageerror", (e) => errors.push("phone: " + e.message));
    await phone.goto(`${SITE}/jamb.html?emulator=1`);
    await phone.waitForSelector("#j-info p");
    const wide = () => phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok("the choice screen fits a phone", await wide() <= 0, `${await wide()}px too wide`);
    await phone.screenshot({ path: "tests/out/jamb-choose-phone.png", fullPage: true });
    await choosePractice(phone, "english", 20);
    await start(phone);
    ok("the exam fits a phone, passage included", await wide() <= 0 && await phone.isVisible("#j-passage"), `${await wide()}px too wide`);
    // Where the page sits once any scrolling has stopped: the exam opens at its top, and after
    // Next (at the bottom of a long question) the next question starts on screen, below the bar.
    const settle = () => phone.waitForFunction(() => new Promise((res) => { const y = scrollY; requestAnimationFrame(() => requestAnimationFrame(() => res(scrollY === y))); }), null, { polling: 50 });
    const place = async () => { await settle(); return phone.evaluate(() => {
        const top = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top);
        return { y: Math.round(scrollY), bar: Math.round(document.querySelector(".site-header").getBoundingClientRect().bottom), clock: top("#j-timer-box"), question: top("#j-meta"), screen: innerHeight };
    }); };
    const opened = await place();
    ok("on a phone the exam opens at its top, clock in view", opened.y === 0 && opened.clock >= opened.bar && opened.clock < opened.screen, JSON.stringify(opened));
    for (let k = 0; k < 3; k++) {
        await phone.click("#j-next");
        const next = await place();
        ok(`on a phone, after Next (${k + 2}) the question starts on screen below the menu bar`, next.question >= next.bar && next.question < next.screen - 100, JSON.stringify(next));
    }
    await phone.click('#j-palette [data-q="0"]');
    const first = await place();
    ok("on a phone, question 1 from the numbers starts on screen below the menu bar", first.question >= first.bar && first.question < first.screen - 100, JSON.stringify(first));
    // Last: a full-page screenshot scrolls the page back to the top.
    await phone.screenshot({ path: "tests/out/jamb-exam-phone.png", fullPage: true });
    await phone.keyboard.press("a");
    await phone.keyboard.press("s");
    await phone.waitForSelector("#j-confirm[open]");
    await phone.click("#j-confirm-yes");
    await phone.waitForSelector("#result-screen.active");
    ok("the result fits a phone", await wide() <= 0, `${await wide()}px too wide`);
    await phone.screenshot({ path: "tests/out/jamb-result-phone.png", fullPage: true });
    await m.setViewportSize({ width: 1280, height: 900 });
    await m.screenshot({ path: "tests/out/jamb-result-desktop.png", fullPage: true });

    // ===== Visits =====
    const visits = await (await fetch(`${FS}/v1/projects/${P}/databases/(default)/documents/visits`, { headers: { authorization: "Bearer owner" } })).json();
    const jambVisits = (visits.documents ?? []).filter((d) => d.name.endsWith("__jamb"));
    ok("visits to the JAMB page are counted", jambVisits.length === 1 && Number(jambVisits[0].fields.views.integerValue) >= 3, JSON.stringify(jambVisits.map((d) => d.fields.views)));
} catch (e) {
    bad++;
    console.log("FAIL  test stopped: " + e.message.split("\n")[0]);
} finally {
    ok("no script errors in the pages", errors.length === 0, errors.join(" | ").slice(0, 300));
    await browser.close();
    server.close();
}
console.log(bad ? `${bad} FAILED` : "all JAMB browser cases pass");
process.exit(bad ? 1 : 0);
