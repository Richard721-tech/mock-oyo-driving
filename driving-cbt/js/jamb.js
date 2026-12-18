// The JAMB UTME mock page: choose a full mock or one subject, sit it against the clock,
// then see the score and every answer explained.
// The attempt is saved in this browser after every answer, so a reload or a closed tab
// carries on where it stopped; the clock keeps running meanwhile, as in the real exam.
// A full mock needs a free account; practising one subject does not.
import { watchUser, loginHref, esc } from "./ui.js";
import { icon } from "./icons.js";
import { SUBJECTS, ENGLISH, MOCK, PRACTICE_SIZES, subject, choiceProblem, minutesFor, buildAttempt, questionsOf, answer, timeLeft, score } from "./jamb-core.js";

const $ = (id) => document.getElementById(id);
const SAVED = "sorted9ja-jamb-attempt", HISTORY = "sorted9ja-jamb-history";
const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: nothing kept */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
};

// ---------- Question banks (each subject's file is loaded only when needed) ----------
const banks = {}, passages = {};
async function loadBanks(ids) {
    await Promise.all(ids.filter((id) => !banks[id] && subject(id)).map(async (id) => {
        const m = await import(`./jamb-bank/${subject(id).file}.js`);
        banks[id] = m.default;
        passages[id] = m.passages ?? {};
    }));
}
const subjectsOf = (attempt) => attempt.sections.map((s) => s.subject);

// Text from the banks: escaped, with **word** shown underlined (as JAMB underlines it).
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<u><strong>$1</strong></u>");
const paragraphs = (s) => s.split(/\n\s*\n/).map((p) => `<p>${rich(p.trim())}</p>`).join("");
const LETTERS = ["A", "B", "C", "D"];

// A new screen opens at its top. "instant": the site scrolls smoothly, and a smooth scroll
// that starts low on a long page ends part way down once the screens are swapped.
function show(screen) {
    for (const id of ["landing-screen", "exam-screen", "result-screen"]) $(id).classList.toggle("active", id === screen);
    window.scrollTo({ top: 0, behavior: "instant" });
}

// ---------- Choosing ----------
const others = SUBJECTS.filter((s) => s.id !== ENGLISH);
$("mock-subjects").innerHTML = `<label class="pick fixed"><input type="checkbox" checked disabled> Use of English</label>`
    + others.map((s) => `<label class="pick"><input type="checkbox" name="mock-subject" value="${s.id}"> ${esc(s.name)}</label>`).join("");
$("practice-subjects").innerHTML = SUBJECTS.map((s, i) => `<label class="pick"><input type="radio" name="practice-subject" value="${s.id}" ${i === 0 ? "checked" : ""}> ${esc(s.name)}</label>`).join("");
$("practice-sizes").innerHTML = PRACTICE_SIZES.map((n, i) => `<label class="pick"><input type="radio" name="practice-size" value="${n}" ${i === 0 ? "checked" : ""}> ${n} questions</label>`).join("");

const checked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((x) => x.value);
function currentChoice() {
    const mode = checked("mode")[0];
    return mode === "mock"
        ? { mode, subjects: checked("mock-subject") }
        : { mode, subject: checked("practice-subject")[0], size: Number(checked("practice-size")[0]) };
}

let user = null, known = false, waiting = false;
function refreshChoice() {
    const c = currentChoice();
    $("mock-opts").classList.toggle("hidden", c.mode !== "mock");
    $("practice-opts").classList.toggle("hidden", c.mode !== "practice");
    // Three subjects at most: the rest wait until one is unticked.
    const full = checked("mock-subject").length >= MOCK.others;
    for (const box of document.querySelectorAll('input[name="mock-subject"]')) box.disabled = full && !box.checked;
    const n = c.mode === "mock" ? MOCK.english + MOCK.others * MOCK.other : c.size;
    const mins = minutesFor(c);
    const time = mins >= 60 && mins % 60 === 0 ? `${mins / 60} hours` : `${mins} minutes`;
    $("j-info").innerHTML = [
        [icon("list", ""), `${n} questions`],
        [icon("clock", ""), time],
        [icon("target", ""), c.mode === "mock" ? "Scored out of 400" : "Scored out of 100"],
    ].map(([i, t]) => `<p>${i}${t}</p>`).join("");
    const problem = choiceProblem(c);
    $("j-note").classList.remove("error");
    $("j-note").textContent = problem && c.mode === "mock" ? `Choose ${MOCK.others} subjects (${checked("mock-subject").length} chosen so far).`
        : c.mode === "mock" && known && !user ? "You will log in or create a free account first."
        : `The ${time} start when you press Start.`;
}
document.querySelector(".choice-panel").addEventListener("change", refreshChoice);

// Back from logging in (jamb.html#mock-physics-chemistry-biology): keep the subjects chosen.
// Letters and dashes only, because the login page sends people back only to such links.
const fromLink = /^#mock-([a-z]+(?:-[a-z]+)*)$/.exec(location.hash);
if (fromLink) {
    const wanted = fromLink[1].split("-");
    for (const box of document.querySelectorAll('input[name="mock-subject"]')) box.checked = wanted.includes(box.value);
    history.replaceState(null, "", location.pathname);
}
refreshChoice();

watchUser((u) => {
    user = u;
    known = true;
    refreshChoice();
    if (waiting) { waiting = false; startChosen(); }
});

let attempt = null, view = null, at = { s: 0, i: 0 }, ticker = null, lastChoice = null;

async function startChosen() {
    const c = currentChoice();
    const problem = choiceProblem(c);
    if (problem) { $("j-note").textContent = problem; $("j-note").classList.add("error"); return; }
    if (c.mode === "mock" && !user) {
        if (!known) { waiting = true; $("j-note").textContent = "Checking your account…"; return; }
        location.href = loginHref(`jamb.html#mock-${c.subjects.join("-")}`);
        return;
    }
    $("j-start").disabled = true;
    try {
        await loadBanks(c.mode === "mock" ? [ENGLISH, ...c.subjects] : [c.subject]);
        lastChoice = c;
        begin(buildAttempt(c, banks));
    } catch (err) {
        console.error(err);
        $("j-note").textContent = "Could not load the questions. Check your connection and try again.";
        $("j-note").classList.add("error");
    } finally {
        $("j-start").disabled = false;
    }
}
$("j-start").addEventListener("click", startChosen);

// ---------- Sitting the exam ----------
function begin(a) {
    attempt = a;
    view = questionsOf(attempt, banks);
    at = { s: 0, i: 0 };
    store.set(SAVED, attempt);
    $("resume").classList.add("hidden");
    show("exam-screen");
    render();
    clearInterval(ticker);
    ticker = setInterval(tick, 1000);
    tick();
}

const clock = (ms) => {
    const t = Math.ceil(ms / 1000), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`;
};
function tick() {
    if (!attempt) return;
    const left = timeLeft(attempt);
    $("j-timer").textContent = clock(left);
    $("j-timer-box").classList.toggle("warning", left < 5 * 60000);
    if (left <= 0) finish(true);
}

function render() {
    const sec = view[at.s], q = sec.questions[at.i];
    $("j-tabs").innerHTML = view.map((v, si) => {
        const done = v.questions.filter((x) => attempt.answers[x.id] !== undefined).length;
        return `<button type="button" role="tab" class="subject-tab ${si === at.s ? "active" : ""}" aria-selected="${si === at.s}" data-sec="${si}">${esc(subject(v.subject).name)} <small>${done}/${v.questions.length}</small></button>`;
    }).join("");
    $("j-palette").innerHTML = sec.questions.map((x, i) =>
        `<button type="button" class="nav-btn ${attempt.answers[x.id] !== undefined ? "answered" : ""} ${i === at.i ? "active" : ""}" data-q="${i}" aria-label="Question ${i + 1}">${i + 1}</button>`).join("");
    const text = q.passage ? passages[sec.subject]?.[q.passage] : null;
    $("j-passage").classList.toggle("hidden", !text);
    if (text && $("j-passage").dataset.key !== `${sec.subject}/${q.passage}`) {
        $("j-passage-text").innerHTML = paragraphs(text);
        $("j-passage").dataset.key = `${sec.subject}/${q.passage}`;
        $("j-passage").open = true;
    }
    $("j-meta").textContent = `${subject(sec.subject).name} · Question ${at.i + 1} of ${sec.questions.length}`;
    $("j-question").innerHTML = rich(q.q);
    $("j-options").innerHTML = q.options.map((o, k) =>
        `<button type="button" class="option-btn ${attempt.answers[q.id] === k ? "selected" : ""}" data-opt="${k}"><span class="option-marker">${LETTERS[k]}</span>${rich(o)}</button>`).join("");
    const first = at.s === 0 && at.i === 0, last = at.s === view.length - 1 && at.i === sec.questions.length - 1;
    $("j-prev").disabled = first;
    $("j-next").disabled = last;
    $("j-next").textContent = at.i === sec.questions.length - 1 && !last ? "Next subject" : "Next";
}

function pick(k) {
    const q = view[at.s].questions[at.i];
    if (answer(attempt, q.id, k)) { store.set(SAVED, attempt); render(); }
}
// Shows another question. On a phone its start can end up above the screen (Next sits at the
// bottom) or under the menu bar, so it is brought to just below the bar: the passage first
// when a new one opens. Nothing moves when the start is already in view.
function goTo(s, i) {
    const before = $("j-passage").dataset.key;
    at = { s, i };
    render();
    const newPassage = !$("j-passage").classList.contains("hidden") && $("j-passage").dataset.key !== before;
    const el = newPassage ? $("j-passage") : $("j-meta");
    const bar = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
    const top = el.getBoundingClientRect().top;
    if (top >= bar && top <= window.innerHeight - 160) return;
    window.scrollTo({ top: Math.max(0, window.scrollY + top - bar - 12), behavior: "instant" });
}
function move(step) {
    let { s, i } = at;
    i += step;
    if (i >= view[s].questions.length) { if (s === view.length - 1) return; s++; i = 0; }
    if (i < 0) { if (s === 0) return; s--; i = view[s].questions.length - 1; }
    goTo(s, i);
}

$("j-options").addEventListener("click", (e) => { const b = e.target.closest("[data-opt]"); if (b) pick(Number(b.dataset.opt)); });
$("j-palette").addEventListener("click", (e) => { const b = e.target.closest("[data-q]"); if (b) goTo(at.s, Number(b.dataset.q)); });
$("j-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-sec]"); if (b) goTo(Number(b.dataset.sec), 0); });
$("j-prev").addEventListener("click", () => move(-1));
$("j-next").addEventListener("click", () => move(1));

function askSubmit() {
    const total = view.reduce((n, v) => n + v.questions.length, 0);
    const done = Object.keys(attempt.answers).length;
    $("j-confirm-text").textContent = done < total
        ? `You have answered ${done} of ${total} questions. Submit now? Unanswered questions score nothing.`
        : `You have answered all ${total} questions. Submit now?`;
    $("j-confirm").showModal();
}
$("j-submit").addEventListener("click", askSubmit);
$("j-confirm-no").addEventListener("click", () => $("j-confirm").close());
$("j-confirm-yes").addEventListener("click", () => { $("j-confirm").close(); finish(false); });

document.addEventListener("keydown", (e) => {
    if (!attempt || !$("exam-screen").classList.contains("active") || $("j-confirm").open) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
    const k = e.key.toLowerCase();
    if (LETTERS.map((l) => l.toLowerCase()).includes(k)) pick(LETTERS.indexOf(k.toUpperCase()));
    else if (k === "n" || k === "arrowright") move(1);
    else if (k === "p" || k === "arrowleft") move(-1);
    else if (k === "s") askSubmit();
    else return;
    e.preventDefault();
});

// ---------- Result ----------
function finish(timeUp, away = false) {
    clearInterval(ticker);
    attempt.finishedAt = Math.min(Date.now(), attempt.endsAt);
    const result = score(attempt, banks);
    store.del(SAVED);
    const history = store.get(HISTORY) ?? [];
    history.unshift({ mode: attempt.mode, at: attempt.finishedAt, subjects: subjectsOf(attempt), total: result.total, outOf: result.outOf });
    store.set(HISTORY, history.slice(0, 10));
    showResult(result, timeUp, away);
}

function showResult(result, timeUp, away) {
    $("r-title").textContent = away ? "Your time ran out while you were away" : timeUp ? "Time is up" : "Your result";
    $("r-total").textContent = result.total;
    $("r-outof").textContent = `/ ${result.outOf}`;
    const share = result.total / result.outOf;
    $("r-message").textContent = (share >= 0.7 ? "Excellent. Keep it up." : share >= 0.5 ? "Good. Read the explanations below, then try again." : "Keep practising: read the explanations below, then try again.")
        + (attempt.mode === "mock" ? " For 2025 admission, UI screened candidates with 200 or more and LAUTECH with 170 or more." : "");
    $("r-parts").innerHTML = result.parts.map((p) => `<tr><td>${esc(p.name)}</td><td>${p.correct} of ${p.total}</td><td><strong>${p.score}</strong></td></tr>`).join("");
    renderReview();
    show("result-screen");
}

function renderReview() {
    const onlyWrong = $("r-only-wrong").checked;
    $("r-review").innerHTML = view.map((v) => {
        const items = v.questions.map((q, i) => ({ q, i, mine: attempt.answers[q.id] }))
            .filter(({ q, mine }) => !onlyWrong || mine !== q.answer)
            .map(({ q, i, mine }) => `<div class="review-question">
                <div class="rq-number">Question ${i + 1}${q.passage ? " · on the passage" : ""}</div>
                <div class="rq-text">${rich(q.q)}</div>
                ${mine === undefined ? `<div class="rq-answer wrong">You did not answer.</div>`
                    : mine !== q.answer ? `<div class="rq-answer wrong">Your answer: ${rich(q.options[mine])}</div>` : ""}
                <div class="rq-answer correct">Correct answer: ${rich(q.options[q.answer])}</div>
                <p class="rq-explain">${rich(q.explain)}</p>
            </div>`).join("");
        return `<h4 class="rq-subject">${esc(subject(v.subject).name)}</h4>${items || `<p class="muted small">All correct.</p>`}`;
    }).join("");
}
$("r-only-wrong").addEventListener("change", renderReview);
$("r-back").addEventListener("click", () => { attempt = null; showHistory(); show("landing-screen"); });
$("r-again").addEventListener("click", () => {
    if (lastChoice) begin(buildAttempt(lastChoice, banks));
    else { attempt = null; showHistory(); show("landing-screen"); }
});

// ---------- Earlier scores, and an attempt left unfinished ----------
const day = (t) => new Date(t).toLocaleDateString("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });
function showHistory() {
    const list = (store.get(HISTORY) ?? []).slice(0, 5);
    $("history").classList.toggle("hidden", !list.length);
    $("history-list").innerHTML = list.map((h) => {
        const names = h.subjects.filter((id) => h.mode !== "mock" || id !== ENGLISH).map((id) => subject(id)?.name ?? id).join(", ");
        return `<li><span>${day(h.at)} · ${h.mode === "mock" ? `Full mock (${esc(names)})` : esc(names)}</span><strong>${h.total} / ${h.outOf}</strong></li>`;
    }).join("");
}
showHistory();

(async () => {
    const saved = store.get(SAVED);
    if (!saved?.sections?.length || saved.finishedAt) { store.del(SAVED); return; }
    try { await loadBanks(subjectsOf(saved)); } catch { return; }
    if (!questionsOf(saved, banks)) { store.del(SAVED); return; }
    if (timeLeft(saved) <= 0) {
        attempt = saved;
        view = questionsOf(saved, banks);
        finish(true, true);
        return;
    }
    const what = saved.mode === "mock" ? "full JAMB mock" : `${subject(saved.sections[0].subject).name} practice`;
    const mins = Math.ceil(timeLeft(saved) / 60000);
    $("resume-text").textContent = `You have ${/^[aeiou]/i.test(what) ? "an" : "a"} ${what} in progress, with ${mins} minute${mins === 1 ? "" : "s"} left. The clock keeps running, as in the real exam.`;
    $("resume").classList.remove("hidden");
    $("resume-btn").onclick = () => {
        attempt = saved;
        view = questionsOf(saved, banks);
        lastChoice = saved.mode === "mock"
            ? { mode: "mock", subjects: subjectsOf(saved).filter((id) => id !== ENGLISH) }
            : { mode: "practice", subject: saved.sections[0].subject, size: saved.sections[0].ids.length };
        show("exam-screen");
        render();
        clearInterval(ticker);
        ticker = setInterval(tick, 1000);
        tick();
        $("resume").classList.add("hidden");
    };
    $("discard-btn").onclick = () => { store.del(SAVED); $("resume").classList.add("hidden"); };
})();
