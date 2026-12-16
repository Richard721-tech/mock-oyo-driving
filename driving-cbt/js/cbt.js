// The CBT practice page: choose a class, then start. Starting needs an account, so a
// signed-out person logs in first and comes back here with the same class chosen.
import { watchUser, loginHref } from "./ui.js";

const CLASSES = ["car", "trailer"];
const radios = [...document.querySelectorAll('input[name="category"]')];
const note = document.getElementById("start-note");
const chosen = () => radios.find((r) => r.checked)?.value ?? "car";

// Back from logging in (cbt.html#trailer): keep the class they chose.
const fromLink = location.hash.slice(1);
if (CLASSES.includes(fromLink)) radios.forEach((r) => { r.checked = r.value === fromLink; });

let user = null, known = false, waiting = false;
watchUser((u) => {
    user = u;
    known = true;
    note.textContent = u ? "The 30 minutes start when you press Start test." : "You will log in or create a free account first.";
    if (waiting) { waiting = false; document.getElementById("start-btn").click(); }
});

// This runs before the test's own Start handler (app.js) and stops it when nobody is
// logged in. While the account is still being checked, the click waits for the answer.
document.addEventListener("click", (e) => {
    if (!e.target.closest?.("#start-btn") || (known && user)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (!known) { waiting = true; note.textContent = "Checking your account…"; return; }
    location.href = loginHref(`cbt.html#${chosen()}`);
}, true);
