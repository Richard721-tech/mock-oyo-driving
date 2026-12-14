// Runs the whole site on this computer for testing: the test database (Firebase
// emulators), the web server on http://localhost:5500 and the sample accounts, then
// opens the browser. Start it by double-clicking start-local.cmd. Keep that window
// open while testing; closing it stops everything (and the test data is cleared).
import { spawn } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const JAVA = "C:\\Users\\USER\\tools\\jdk-21.0.13.1+2-jre\\bin"; // the emulators need Java
const AUTH = "http://127.0.0.1:9099/", STORE = "http://127.0.0.1:8080/", SITE = "http://127.0.0.1:5500/";
const START = "http://localhost:5500/index.html?emulator=1";

const up = async (url) => {
    try { await fetch(url, { signal: AbortSignal.timeout(1500) }); return true; } catch { return false; }
};
async function waitFor(url, seconds) {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 500)))
        if (await up(url)) return true;
    return false;
}

if ((await up(AUTH)) && (await up(STORE))) {
    console.log("The test database is already running, so its accounts and data are kept.");
} else {
    console.log("Starting the test database (this can take up to a minute)...");
    // Windows spells it "Path"; a copied environment keeps that exact spelling.
    const env = { ...process.env };
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    if (existsSync(JAVA)) env[pathKey] = `${JAVA};${env[pathKey] ?? ""}`;
    const log = openSync(path.join(repo, "tests", "emulators.log"), "w");
    const emu = spawn("npx firebase emulators:start --only firestore,auth --project demo-oyo", { cwd: repo, env, shell: true, stdio: ["ignore", log, log] });
    emu.on("exit", (code) => {
        console.log(`\nThe test database stopped (code ${code}). Details are in tests\\emulators.log.`);
        process.exit(1);
    });
    if (!(await waitFor(AUTH, 150)) || !(await waitFor(STORE, 60))) {
        console.log("The test database did not start. Details are in tests\\emulators.log.");
        process.exit(1);
    }
    console.log("Adding the sample accounts and data...");
    const seed = spawn(process.execPath, [path.join("tests", "seed-demo.mjs")], { cwd: repo, stdio: "inherit" });
    if ((await new Promise((r) => seed.on("exit", r))) !== 0) console.log("The sample data could not be added; the site still works.");
}

if (await up(SITE)) console.log("The website is already running.");
else await serve();

spawn("cmd", ["/c", "start", "", START], { stdio: "ignore", detached: true }).unref();
console.log(`
The site is running on this computer: ${START}

  Your admin login:  owner@test.local / owner123
  Customers:         ada@test.local / ada12345,  bayo@test.local / bayo12345

  New sign-ups: no email is sent here. The login page shows a yellow
  "Verify ... now" link instead.

Keep this window open while you test. Close it to stop the site.`);
