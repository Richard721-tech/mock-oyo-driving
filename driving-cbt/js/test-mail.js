// Test mode on this computer only (?emulator=1 on localhost). The local login system
// never sends email; it keeps each message it would have sent. This finds the newest
// one of a kind for an address so the page can show its link instead.
// On the live site EMULATOR is always false and this returns nothing.
import { app, EMULATOR } from "./firebase.js";

export async function latestTestMail(email, type) {
    if (!EMULATOR || !email) return null;
    try {
        const res = await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${app.options.projectId}/oobCodes`);
        const codes = (await res.json()).oobCodes || [];
        return codes.filter((c) => c.requestType === type && c.email === email.toLowerCase()).at(-1) ?? null;
    } catch {
        return null;
    }
}

// The yellow test-mode box, placed right after `anchor`. Returns it (or null on the live site).
export function testBox(anchor) {
    if (!EMULATOR || !anchor) return null;
    let box = document.getElementById("test-mail");
    if (!box) {
        box = document.createElement("div");
        box.id = "test-mail";
        box.className = "test-verify";
    }
    anchor.after(box);
    box.textContent = "";
    return box;
}
