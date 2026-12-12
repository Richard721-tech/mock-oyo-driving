const fs = require("fs"), { execSync } = require("child_process");
const orig = fs.readFileSync("firestore.rules", "utf8");
const M = [
  ["requests may arrive already paid", "&& request.resource.data.payments == [] && request.resource.data.adminNote == ''", "&& request.resource.data.adminNote == ''"],
  ["customer may change anything while new", "&& changed().hasOnly(['status', 'updatedAt']) && request.resource.data.status == 'cancelled'", ""],
  ["visits may jump by any amount", "&& request.resource.data.views == resource.data.views + 1", ""],
  ["unverified accounts may send requests", "allow create: if verified()\n        && onlyKeys(['uid', 'email', 'name'", "allow create: if signedIn()\n        && onlyKeys(['uid', 'email', 'name'"],
];
for (const [name, a, b] of M) {
  if (!orig.includes(a)) { console.log("ANCHOR MISSING", name); continue; }
  fs.writeFileSync("firestore.rules", orig.replace(a, b));
  let out = "";
  try { out = execSync('npx firebase emulators:exec --only firestore --project demo-oyo "node tests/rules.test.mjs"', { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { out = String(e.stdout); }
  const fails = out.split("\n").filter((l) => l.startsWith("FAIL"));
  console.log(`${fails.length ? "caught " : "MISSED "} ${name.padEnd(42)} ${fails.map((l) => l.slice(6)).join(" | ")}`);
}
fs.writeFileSync("firestore.rules", orig);
