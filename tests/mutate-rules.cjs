// Plants one wrong version of the rules at a time and checks the rules test notices.
// Run: node tests/mutate-rules.cjs
// To use a test database on other ports (for example while start-local.cmd is running):
//   EMU_CONFIG=path/to/firebase.json node tests/mutate-rules.cjs
const fs = require("fs"), { execSync } = require("child_process");
const orig = fs.readFileSync("firestore.rules", "utf8");
const norm = orig.replace(/\r\n/g, "\n");
const config = process.env.EMU_CONFIG ? `--config "${process.env.EMU_CONFIG}" ` : "";
const M = [
  ["requests may arrive already paid", "&& request.resource.data.payments == [] && request.resource.data.adminNote == ''", "&& request.resource.data.adminNote == ''"],
  ["customer may change anything while new", "&& changed().hasOnly(['status', 'updatedAt']) && request.resource.data.status == 'cancelled'", ""],
  ["the CBT page is not counted", "'site', 'home', 'cbt', 'road-signs'", "'site', 'home', 'road-signs'"],
  ["visits may jump by any amount", "&& request.resource.data.views == resource.data.views + 1", ""],
  ["unverified accounts may send requests", "allow create: if verified()\n        && onlyKeys(['uid', 'email', 'name'", "allow create: if signedIn()\n        && onlyKeys(['uid', 'email', 'name'"],
  ["the 5th wrong password need not lock", "(n == 5 && request.resource.data.lockedAt == request.time)", "(n == 5)"],
  ["a lock may be undone by starting over", "|| (resource.data.lockedAt != null && request.time >= resource.data.lockedAt + lockTime());", "|| (resource.data.lockedAt != null);"],
  ["a lock lasts 5 hours instead of 6", "function lockTime() { return duration.value(6, 'h'); }", "function lockTime() { return duration.value(5, 'h'); }"],
  ["anyone signed in may remove any lock", "allow delete: if ownEmail();", "allow delete: if signedIn();"],
  ["the lock list is readable", "allow list: if false;", "allow list: if true;"],
  ["a lock may store the email address", "function firstFail() {\n        return onlyKeys(['windowStart', 'fails', 'lockedAt'])\n          &&", "function firstFail() {\n        return true\n          &&"],
];
try {
  for (const [name, a, b] of M) {
    if (!norm.includes(a)) { console.log("ANCHOR MISSING", name); continue; }
    fs.writeFileSync("firestore.rules", norm.replace(a, () => b));
    let out = "";
    try { out = execSync(`npx firebase ${config}emulators:exec --only firestore --project demo-oyo "node tests/rules.test.mjs"`, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { out = String(e.stdout); }
    const fails = out.split("\n").filter((l) => l.startsWith("FAIL"));
    console.log(`${fails.length ? "caught " : "MISSED "} ${name.padEnd(42)} ${fails.map((l) => l.slice(6)).join(" | ")}`);
  }
} finally {
  fs.writeFileSync("firestore.rules", orig);
}
