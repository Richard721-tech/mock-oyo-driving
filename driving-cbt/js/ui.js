// Small helpers shared by the pages: the header (Log in / Log out, Admin, greeting) and
// formatting.
import { auth } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { isAdmin, saveProfile } from "./data.js";

export { esc } from "./esc.js";

export const lagosDate = (t) => {
    const d = t?.toDate ? t.toDate() : t ? new Date(t) : null;
    return d ? d.toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
};

/** A login link that brings the person back here afterwards. */
export const loginHref = (next) => `login.html?next=${encodeURIComponent(next)}`;

/**
 * Calls back with the signed-in, email-verified user (or null), and keeps the
 * navigation bar in step: Log in / Log out, and the Admin link for the owner.
 */
export function watchUser(cb) {
    onAuthStateChanged(auth, async (user) => {
        const ok = user && user.emailVerified ? user : null;
        const admin = ok ? await isAdmin(ok.uid) : false;
        // Make sure every signed-in person has a profile (once per browser session).
        try {
            if (ok && sessionStorage.getItem("profile") !== ok.uid) {
                saveProfile(ok).then(() => sessionStorage.setItem("profile", ok.uid)).catch(() => {});
            }
        } catch { /* storage blocked */ }
        document.querySelectorAll("[data-admin-link]").forEach((a) => a.classList.toggle("hidden", !admin));
        document.querySelectorAll("[data-login-link]").forEach((a) => {
            a.classList.toggle("hidden", !!ok);
            a.setAttribute("href", loginHref(location.pathname.split("/").pop() + location.hash));
        });
        document.querySelectorAll("[data-logout-link]").forEach((a) => a.classList.toggle("hidden", !ok));
        const first = (ok?.displayName || "").trim().split(/\s+/)[0];
        document.querySelectorAll("[data-greeting]").forEach((el) => {
            el.textContent = ok && first ? `Hi, ${first}` : "";
            el.classList.toggle("hidden", !(ok && first));
        });
        cb(ok, admin);
    });
    document.querySelectorAll("[data-logout-link]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); signOut(auth).then(() => location.reload()); }));
}


/** Message at the top of an element. kind: "ok" | "error". "ok" fades after 8 s; an
 *  error stays until the next message replaces it, so it cannot vanish unread. */
export function flash(el, text, kind = "ok") {
    el.textContent = text;
    el.className = `flash ${kind}`;
    el.hidden = false;
    clearTimeout(el._t);
    if (kind !== "error") el._t = setTimeout(() => { el.hidden = true; }, 8000);
}

/** Nigerian phone number for a WhatsApp link (0803... -> 234803...). */
export function waNumber(phone) {
    const d = String(phone ?? "").replace(/\D/g, "");
    if (d.startsWith("234")) return d;
    if (d.startsWith("0")) return "234" + d.slice(1);
    return d;
}
