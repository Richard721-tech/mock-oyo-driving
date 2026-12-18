// The JAMB UTME mock: its rules (subjects, counts, time, scoring) and its question banks.
// Run: node tests/jamb.test.mjs
import { readdirSync } from "node:fs";
import { SUBJECTS, ENGLISH, MOCK, PRACTICE_SIZES, choiceProblem, pickQuestions, minutesFor, buildAttempt, shown, questionsOf, answer, timeLeft, score, shuffle } from "../driving-cbt/js/jamb-core.js";

let bad = 0;
const ok = (name, cond, info = "") => {
    if (!cond) bad++;
    console.log(`${cond ? "pass" : "FAIL"}  ${name}${info !== "" ? `  (${info})` : ""}`);
};
// A repeatable random source, so a failure can be reproduced.
const seeded = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---------- Made-up banks, so the rules are tested apart from the real questions ----------
const make = (prefix, n, extra = () => ({})) => Array.from({ length: n }, (_, i) => ({
    id: `${prefix}-${String(i + 1).padStart(3, "0")}`, topic: "T", q: `${prefix} question ${i + 1}`,
    options: [`${prefix}${i}-a`, `${prefix}${i}-b`, `${prefix}${i}-c`, `${prefix}${i}-d`], answer: i % 4, explain: "because", ...extra(i),
}));
const fake = {
    english: [...make("eng", 10, (i) => ({ passage: i < 5 ? "p1" : "p2" })), ...make("enx", 70)],
    mathematics: make("mth", 60), physics: make("phy", 60), chemistry: make("chm", 60), biology: make("bio", 60), economics: make("eco", 60),
};
fake.english.forEach((q, i) => { q.id = `eng-${String(i + 1).padStart(3, "0")}`; });

// ---------- Choosing ----------
ok("a full mock with three other subjects can start", choiceProblem({ mode: "mock", subjects: ["mathematics", "physics", "chemistry"] }) === null);
for (const [why, subjects] of [["two subjects", ["physics", "chemistry"]], ["four subjects", ["physics", "chemistry", "biology", "economics"]],
    ["English counted as one of the three", ["english", "physics", "chemistry"]], ["the same subject twice", ["physics", "physics", "chemistry"]],
    ["a subject we do not have", ["physics", "chemistry", "yoruba"]], ["no subjects", undefined]]) {
    ok(`a full mock with ${why} cannot start`, typeof choiceProblem({ mode: "mock", subjects }) === "string");
}
ok("one subject, 20 or 40 questions, can start", PRACTICE_SIZES.every((size) => choiceProblem({ mode: "practice", subject: "biology", size }) === null) && PRACTICE_SIZES.join() === "20,40");
ok("practice needs a subject we have and an allowed size", [{ subject: "yoruba", size: 20 }, { subject: "biology", size: 30 }, { subject: "biology" }].every((c) => typeof choiceProblem({ mode: "practice", ...c }) === "string"));
ok("English can be practised on its own", choiceProblem({ mode: "practice", subject: ENGLISH, size: 40 }) === null);
ok("nothing chosen cannot start", typeof choiceProblem({}) === "string");

// ---------- The full mock: the UTME's shape ----------
const choice = { mode: "mock", subjects: ["biology", "chemistry", "physics"] };
const t0 = Date.UTC(2027, 3, 20, 8, 0, 0);
const mock = buildAttempt(choice, fake, seeded(1), t0);
ok("subjects in order: Use of English first, then the three chosen", mock.sections.map((s) => s.subject).join() === "english,biology,chemistry,physics");
ok("60 English questions and 40 in each other subject: 180 in all", mock.sections.map((s) => s.ids.length).join() === "60,40,40,40");
ok("2 hours on the clock", mock.endsAt - mock.startedAt === 120 * 60000 && MOCK.minutes === 120 && minutesFor(choice) === 120);
ok("each subject's questions come from that subject, none twice", mock.sections.every((s) => new Set(s.ids).size === s.ids.length && s.ids.every((id) => fake[s.subject].some((q) => q.id === id))));
ok("each question's options are shown in a shuffled order of all four", mock.sections.every((s) => s.orders.every((o) => [...o].sort().join() === "0,1,2,3")));
ok("the option order differs between questions", new Set(mock.sections.flatMap((s) => s.orders.map((o) => o.join()))).size > 1);
ok("a new attempt has no answers and is not finished", Object.keys(mock.answers).length === 0 && !mock.finishedAt);

// Passages: kept together, in order, first, and at most a quarter of the questions.
const eng = mock.sections[0].ids.map((id) => fake.english.find((q) => q.id === id));
const firstSingle = eng.findIndex((q) => !q.passage);
ok("comprehension questions come before the others", eng.slice(firstSingle).every((q) => !q.passage) && firstSingle > 0, `first other at ${firstSingle}`);
ok("a passage's questions stay together, in the bank's order", ["p1", "p2"].every((p) => {
    const at = eng.map((q, i) => (q.passage === p ? i : -1)).filter((i) => i >= 0);
    return !at.length || (at.length === 5 && at[4] - at[0] === 4 && at.every((i, k) => k === 0 || eng[i].id > eng[at[k - 1]].id));
}));
ok("60 English questions take both 5-question passages (10 is within a quarter)", eng.filter((q) => q.passage).length === 10);
const p20 = pickQuestions(fake.english, 20, seeded(3));
ok("20 English questions take one passage at most (a quarter is 5)", p20.filter((q) => q.passage).length === 5 && new Set(p20.filter((q) => q.passage).map((q) => q.passage)).size === 1);
ok("not enough questions in a bank is an error, not a short test", (() => { try { pickQuestions(fake.mathematics, 61); return false; } catch { return true; } })());
const other = buildAttempt(choice, fake, seeded(2), t0);
ok("another attempt picks other questions", other.sections[1].ids.join() !== mock.sections[1].ids.join());
ok("the same random source picks the same questions (repeatable)", buildAttempt(choice, fake, seeded(1), t0).sections[1].ids.join() === mock.sections[1].ids.join());

// ---------- One subject ----------
for (const size of PRACTICE_SIZES) {
    const p = buildAttempt({ mode: "practice", subject: "economics", size }, fake, seeded(size), t0);
    ok(`practice, ${size} questions: one subject, ${size} questions, the UTME's pace of 40 seconds each`,
        p.sections.length === 1 && p.sections[0].subject === "economics" && p.sections[0].ids.length === size && p.endsAt - t0 === Math.ceil(size * 40 / 60) * 60000, `${(p.endsAt - t0) / 60000} min`);
}

// ---------- Showing a question ----------
const q0 = fake.mathematics[5];
for (const order of [[0, 1, 2, 3], [3, 2, 1, 0], [2, 0, 3, 1]]) {
    const s = shown(q0, order);
    ok(`shuffled options [${order}] still mark the same option text right`, s.options[s.answer] === q0.options[q0.answer] && s.options.join() === order.map((i) => q0.options[i]).join());
}
ok("showing a question leaves the bank untouched", fake.mathematics[5].options[0] === "mth5-a" && fake.mathematics[5].answer === 1);

// ---------- Answering ----------
const a = buildAttempt({ mode: "practice", subject: "physics", size: 20 }, fake, seeded(9), t0);
const [first] = questionsOf(a, fake)[0].questions;
ok("an answer is recorded while time is left", answer(a, first.id, 2, t0 + 1000) && a.answers[first.id] === 2);
ok("an answer can be changed", answer(a, first.id, 3, t0 + 2000) && a.answers[first.id] === 3);
ok("only A to D can be chosen", [-1, 4, 1.5, "2", null].every((x) => !answer(a, first.id, x, t0 + 3000)) && a.answers[first.id] === 3);
ok("no answer once the time is up", !answer(a, first.id, 0, a.endsAt) && a.answers[first.id] === 3);
ok("time left counts down and stops at zero", timeLeft(a, t0) === a.endsAt - t0 && timeLeft(a, a.endsAt + 5000) === 0);
const done = { ...a, answers: { ...a.answers }, finishedAt: t0 + 5000 };
ok("no answer once the attempt is submitted", !answer(done, first.id, 1, t0 + 6000));

// ---------- Scoring: each subject out of 100, a full mock out of 400 ----------
const allRight = buildAttempt(choice, fake, seeded(4), t0);
for (const sec of questionsOf(allRight, fake)) for (const q of sec.questions) answer(allRight, q.id, q.answer, t0);
const top = score(allRight, fake);
ok("every answer right: 100 in each subject, 400 in all", top.parts.every((p) => p.score === 100) && top.total === 400 && top.outOf === 400);
ok("nothing answered: 0 of 400", score(buildAttempt(choice, fake, seeded(5), t0), fake).total === 0);
const mixed = buildAttempt(choice, fake, seeded(6), t0);
const secs = questionsOf(mixed, fake);
secs[0].questions.slice(0, 30).forEach((q) => answer(mixed, q.id, q.answer, t0));            // English 30 of 60 right
secs[0].questions.slice(30, 40).forEach((q) => answer(mixed, q.id, (q.answer + 1) % 4, t0)); // 10 wrong
secs[1].questions.slice(0, 1).forEach((q) => answer(mixed, q.id, q.answer, t0));             // Biology 1 of 40
secs[3].questions.forEach((q) => answer(mixed, q.id, q.answer, t0));                          // Physics 40 of 40
const m = score(mixed, fake);
ok("English 30 of 60 right scores 50", m.parts[0].score === 50 && m.parts[0].correct === 30 && m.parts[0].answered === 40);
ok("Biology 1 of 40 scores 3 (2.5 rounded)", m.parts[1].score === 3);
ok("Physics 40 of 40 scores 100; total is the sum of the subjects", m.parts[3].score === 100 && m.total === 50 + 3 + 0 + 100);
const shuffledRight = buildAttempt({ mode: "practice", subject: "biology", size: 20 }, fake, seeded(7), t0);
for (const q of questionsOf(shuffledRight, fake)[0].questions) answer(shuffledRight, q.id, q.answer, t0);
const raw = buildAttempt({ mode: "practice", subject: "biology", size: 20 }, fake, seeded(7), t0);
for (const [i, id] of raw.sections[0].ids.entries()) answer(raw, id, fake.biology.find((q) => q.id === id).answer, t0);
ok("scoring follows the shown order, not the bank's order", score(shuffledRight, fake).total === 100 && score(raw, fake).total < 100, `bank-order answers score ${score(raw, fake).total}`);
ok("one subject is scored out of 100", score(shuffledRight, fake).outOf === 100);

// ---------- A saved attempt after the questions have changed ----------
const gone = { ...fake, biology: fake.biology.slice(1) };
const withFirst = buildAttempt({ mode: "practice", subject: "biology", size: 40 }, { ...fake, biology: [fake.biology[0], ...shuffle(fake.biology.slice(1), seeded(8)).slice(0, 39)] }, seeded(8), t0);
ok("a saved attempt whose question was removed cannot be shown or scored", questionsOf(withFirst, gone) === null && score(withFirst, gone) === null);
ok("a saved attempt survives being stored as text", (() => { const back = JSON.parse(JSON.stringify(mock)); return questionsOf(back, fake)?.[2].questions[7].q === questionsOf(mock, fake)[2].questions[7].q; })());

// ---------- The real question banks ----------
const files = readdirSync(new URL("../driving-cbt/js/jamb-bank/", import.meta.url)).filter((f) => f.endsWith(".js"));
ok("every subject has a question bank file", SUBJECTS.every((s) => files.includes(`${s.file}.js`)), files.join(" "));
const real = {}, realPassages = {};
for (const s of SUBJECTS) {
    const mod = await import(`../driving-cbt/js/jamb-bank/${s.file}.js`);
    real[s.id] = mod.default; realPassages[s.id] = mod.passages ?? {};
}
const prefixes = { english: "eng", mathematics: "mth", physics: "phy", chemistry: "chm", biology: "bio", economics: "eco" };
const allIds = new Set();
for (const s of SUBJECTS) {
    const bank = real[s.id];
    const need = s.id === ENGLISH ? 80 : 60;
    const problems = [];
    for (const q of bank) {
        if (!new RegExp(`^${prefixes[s.id]}-\\d{3}$`).test(q.id)) problems.push(`${q.id}: id`);
        if (allIds.has(q.id)) problems.push(`${q.id}: id used twice`);
        allIds.add(q.id);
        if (!(typeof q.q === "string" && q.q.trim().length >= 8)) problems.push(`${q.id}: question`);
        if (!(Array.isArray(q.options) && q.options.length === 4 && new Set(q.options.map((o) => o.trim().toLowerCase())).size === 4)) problems.push(`${q.id}: options`);
        if (!(Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3)) problems.push(`${q.id}: answer`);
        if (!(typeof q.explain === "string" && q.explain.trim().length >= 15)) problems.push(`${q.id}: explanation`);
        if (q.options?.some((o) => /\b(all|none) of the above\b/i.test(o))) problems.push(`${q.id}: "of the above" option (options are shuffled)`);
        if (q.passage !== undefined && typeof realPassages[s.id][q.passage] !== "string") problems.push(`${q.id}: passage missing`);
    }
    ok(`${s.name}: at least ${need} well-formed questions`, bank.length >= need && !problems.length, `${bank.length} questions${problems.length ? "; " + problems.slice(0, 4).join("; ") : ""}`);
    const sizes = s.id === ENGLISH ? [MOCK.english, ...PRACTICE_SIZES] : [MOCK.other, ...PRACTICE_SIZES];
    ok(`${s.name}: enough questions for a mock and for practice`, sizes.every((n) => { try { return pickQuestions(bank, n, seeded(n)).length === n; } catch { return false; } }));
}
ok("English has reading passages, each with its questions", Object.keys(realPassages.english).length >= 2 && Object.keys(realPassages.english).every((p) => real.english.filter((q) => q.passage === p).length >= 3));
const fullReal = buildAttempt({ mode: "mock", subjects: ["mathematics", "physics", "economics"] }, real, seeded(11), t0);
ok("a full mock builds from the real banks: 180 questions", questionsOf(fullReal, real).reduce((n, s) => n + s.questions.length, 0) === 180);

console.log(bad ? `${bad} FAILED` : "all JAMB cases pass");
process.exit(bad ? 1 : 0);
