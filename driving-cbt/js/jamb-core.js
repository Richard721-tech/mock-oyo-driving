// The JAMB UTME mock's rules: subjects, how many questions, the time allowed and the
// scoring. Kept apart from the page so the tests can check them directly.
//
// The real UTME: Use of English (60 questions) plus three other subjects (40 each),
// 180 questions in 2 hours, each subject scored out of 100 (400 in all).

export const SUBJECTS = [
    { id: "english", name: "Use of English", file: "english" },
    { id: "mathematics", name: "Mathematics", file: "mathematics" },
    { id: "physics", name: "Physics", file: "physics" },
    { id: "chemistry", name: "Chemistry", file: "chemistry" },
    { id: "biology", name: "Biology", file: "biology" },
    { id: "economics", name: "Economics", file: "economics" },
];
export const ENGLISH = "english";
export const MOCK = { minutes: 120, english: 60, other: 40, others: 3 };
export const SECONDS_PER_QUESTION = 40; // the UTME's pace: 2 hours for 180 questions
export const PRACTICE_SIZES = [20, 40];

export const subject = (id) => SUBJECTS.find((s) => s.id === id);

/** A copy of the list in random order. */
export function shuffle(list, rand = Math.random) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/** Why a choice cannot start, or null when it can. */
export function choiceProblem(choice) {
    if (choice?.mode === "mock") {
        const others = choice.subjects ?? [];
        const valid = others.filter((id) => id !== ENGLISH && subject(id));
        if (new Set(valid).size !== others.length || others.length !== MOCK.others) {
            return `Choose exactly ${MOCK.others} subjects to go with Use of English.`;
        }
        return null;
    }
    if (choice?.mode === "practice") {
        if (!subject(choice.subject)) return "Choose a subject to practise.";
        if (!PRACTICE_SIZES.includes(choice.size)) return "Choose how many questions.";
        return null;
    }
    return "Choose a full mock or one subject.";
}

/**
 * Picks n questions from a bank. Questions on the same reading passage stay together,
 * in order, and come first (as in the UTME); passages take at most a quarter of the
 * questions. The rest are picked at random.
 */
export function pickQuestions(bank, n, rand = Math.random) {
    const groups = new Map();
    const singles = [];
    for (const q of bank) {
        if (q.passage) groups.set(q.passage, [...(groups.get(q.passage) ?? []), q]);
        else singles.push(q);
    }
    const chosen = [];
    for (const g of shuffle([...groups.values()], rand)) {
        if (chosen.length + g.length <= Math.floor(n / 4)) chosen.push(...g);
    }
    const rest = n - chosen.length;
    if (singles.length < rest) throw new Error(`Not enough questions: need ${rest}, have ${singles.length}`);
    return [...chosen, ...shuffle(singles, rand).slice(0, rest)];
}

/** Minutes allowed: 2 hours for the full mock, the UTME's pace for practice. */
export const minutesFor = (choice) =>
    choice.mode === "mock" ? MOCK.minutes : Math.ceil((choice.size * SECONDS_PER_QUESTION) / 60);

/**
 * Builds a new attempt from a valid choice. banks: { subjectId: [questions] }.
 * Each question's options are shown in a random order; `orders` keeps that order so
 * a saved attempt shows the same thing after a reload.
 */
export function buildAttempt(choice, banks, rand = Math.random, now = Date.now()) {
    const problem = choiceProblem(choice);
    if (problem) throw new Error(problem);
    const plan = choice.mode === "mock"
        ? [[ENGLISH, MOCK.english], ...choice.subjects.map((id) => [id, MOCK.other])]
        : [[choice.subject, choice.size]];
    const sections = plan.map(([id, n]) => {
        const qs = pickQuestions(banks[id] ?? [], n, rand);
        return { subject: id, ids: qs.map((q) => q.id), orders: qs.map(() => shuffle([0, 1, 2, 3], rand)) };
    });
    return { mode: choice.mode, startedAt: now, endsAt: now + minutesFor(choice) * 60000, sections, answers: {} };
}

/** The question as shown: options in the attempt's order, and which shown option is right. */
export function shown(q, order) {
    return { ...q, options: order.map((i) => q.options[i]), answer: order.indexOf(q.answer) };
}

/** Looks up an attempt's questions in the banks; null when any of them is gone. */
export function questionsOf(attempt, banks) {
    const out = [];
    for (const s of attempt?.sections ?? []) {
        const byId = new Map((banks[s.subject] ?? []).map((q) => [q.id, q]));
        const qs = s.ids.map((id, i) => byId.get(id) && shown(byId.get(id), s.orders[i]));
        if (qs.some((q) => !q)) return null;
        out.push({ subject: s.subject, questions: qs });
    }
    return out;
}

/** Records an answer (the shown option's position, 0 to 3), unless time is up. */
export function answer(attempt, id, choice, now = Date.now()) {
    if (now >= attempt.endsAt || attempt.finishedAt) return false;
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) return false;
    attempt.answers[id] = choice;
    return true;
}

export const timeLeft = (attempt, now = Date.now()) => Math.max(0, attempt.endsAt - now);

/**
 * Scores an attempt: each subject out of 100 (rounded), and the total of those scores
 * (out of 400 for a full mock, out of 100 for one subject).
 */
export function score(attempt, banks) {
    const sections = questionsOf(attempt, banks);
    if (!sections) return null;
    const parts = sections.map(({ subject: id, questions }) => {
        let correct = 0, answered = 0;
        for (const q of questions) {
            const a = attempt.answers[q.id];
            if (a === undefined) continue;
            answered++;
            if (a === q.answer) correct++;
        }
        return { subject: id, name: subject(id)?.name ?? id, correct, answered, total: questions.length, score: Math.round((correct * 100) / questions.length) };
    });
    return { parts, total: parts.reduce((n, p) => n + p.score, 0), outOf: parts.length * 100 };
}
