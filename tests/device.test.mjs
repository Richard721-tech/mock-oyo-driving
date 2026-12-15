// The block on one device after wrong passwords for several emails, on a pretend
// browser storage and clock (so the 10-hour edges are exact).
// Run: node tests/device.test.mjs
import { deviceBlock, countDeviceFail, forgetDeviceFails, DEVICE_EMAILS, DEVICE_HOURS } from "../driving-cbt/js/device-guard.js";

let bad = 0;
const ok = (name, cond, extra = "") => {
    if (!cond) bad++;
    console.log(`${cond ? "pass" : "FAIL"}  ${name}${extra ? `  ${extra}` : ""}`);
};
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };
const H = 3600000, T = Date.parse("2026-12-15T09:00:00Z");
const A = "a".repeat(64), B = "b".repeat(64), C = "c".repeat(64), D = "d".repeat(64);

ok("the numbers are 3 emails and 10 hours", DEVICE_EMAILS === 3 && DEVICE_HOURS === 10);

let s = store();
ok("a new device is not blocked", deviceBlock(s, T) === null);
ok("a wrong password for one email does not block", countDeviceFail(s, A, T) === null);
ok("...nor for a second email", countDeviceFail(s, B, T + 1000) === null);
ok("...nor more wrong ones for those two", countDeviceFail(s, A, T + 2000) === null && countDeviceFail(s, B, T + 3000) === null);
ok("...and the device is still not blocked", deviceBlock(s, T + 3000) === null);
const until = countDeviceFail(s, C, T + 4000);
ok("a wrong password for a third email blocks the device", until?.getTime() === T + 4000 + 10 * H, String(until?.toISOString()));
ok("9.9 hours later it is still blocked", deviceBlock(s, T + 4000 + 9.9 * H)?.getTime() === T + 4000 + 10 * H);
ok("one moment before the end it is still blocked", deviceBlock(s, T + 4000 + 10 * H - 1) !== null);
ok("at 10 hours it is free again", deviceBlock(s, T + 4000 + 10 * H) === null);
ok("...and starts counting from nothing", countDeviceFail(s, D, T + 4000 + 10 * H) === null && countDeviceFail(s, A, T + 4001 + 10 * H) === null);

s = store();
countDeviceFail(s, A, T);
countDeviceFail(s, B, T + 0.1 * H);
ok("two emails 9.9 hours before a third still count", countDeviceFail(s, C, T + 9.9 * H) !== null);
s = store();
countDeviceFail(s, A, T);
countDeviceFail(s, B, T + 0.5 * H);
ok("a wrong password more than 10 hours old is forgotten", countDeviceFail(s, C, T + 10.1 * H) === null);
ok("...but the newer one still counts", countDeviceFail(s, D, T + 10.2 * H) !== null);

s = store();
countDeviceFail(s, A, T);
countDeviceFail(s, B, T + 1000);
forgetDeviceFails(s, A);
ok("a right password forgets that email's wrong ones", countDeviceFail(s, C, T + 2000) === null);
ok("...but not the other emails'", countDeviceFail(s, D, T + 3000) !== null);

s = store();
countDeviceFail(s, A, T);
countDeviceFail(s, A, T + 1000);
forgetDeviceFails(s, B);
ok("a right password for another email forgets nothing", (countDeviceFail(s, B, T + 2000) === null) && countDeviceFail(s, C, T + 3000) !== null);

s = store();
for (const k of [A, B, C]) countDeviceFail(s, k, T);
ok("the device record holds only codes and times", [...s.m.values()].every((v) => !v.includes("@")) && /^\{"fails":\[\],"until":\d+\}$/.test([...s.m.values()][0]), [...s.m.values()][0]);

s = store();
s.setItem("oyoLoginGuard", "{not json");
ok("an unreadable record counts as a new device", deviceBlock(s, T) === null && countDeviceFail(s, A, T) === null);
s.setItem("oyoLoginGuard", JSON.stringify({ fails: [{ k: B, t: T }, { k: 5 }, null], until: "soon" }));
ok("...and broken entries in it are ignored", countDeviceFail(s, A, T) === null && countDeviceFail(s, C, T) !== null);
const refusing = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
ok("a browser that refuses storage is never blocked and never fails",
    [A, B, C, D].every((k) => countDeviceFail(refusing, k, T) === null) && deviceBlock(refusing, T) === null);
ok("...nor without any storage at all", countDeviceFail(null, A, T) === null && deviceBlock(null, T) === null);

console.log(bad ? `${bad} FAILED` : "all device cases pass");
process.exitCode = bad ? 1 : 0;
